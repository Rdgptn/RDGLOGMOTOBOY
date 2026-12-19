(function(){
  var db = window.RDG_SUPABASE;
  var current = null;
  var watchId = null;
  var result = document.getElementById('tracking-result');
  var controls = document.getElementById('tracking-controls');
  var createBtn = document.getElementById('tracking-create-btn');
  var startBtn = document.getElementById('tracking-start-btn');
  var stopBtn = document.getElementById('tracking-stop-btn');

  function show(text, error){ result.textContent = text; result.className = 'tracking-result' + (error ? ' error' : ' show'); }
  function setDisabled(value){ createBtn.disabled = value; startBtn.disabled = value; stopBtn.disabled = value; }
  function requireDb(){ if(!db) throw new Error('Supabase não está configurado.'); return db.auth.getUser(); }

  function sendLocation(position){
    if(!current || !db) return;
    db.from('tracking_locations').insert({
      delivery_id:current.id,
      lat:position.coords.latitude,
      lng:position.coords.longitude,
      accuracy:position.coords.accuracy
    }).then(function(response){
      if(response.error) show(response.error.message, true);
    });
  }

  function startLocation(){
    if(!navigator.geolocation){ show('Este celular não oferece localização pelo navegador.', true); return; }
    if(watchId !== null) navigator.geolocation.clearWatch(watchId);
    watchId = navigator.geolocation.watchPosition(sendLocation, function(){ show('Permita o acesso à localização para iniciar o rastreamento.', true); }, {enableHighAccuracy:true, maximumAge:10000, timeout:15000});
  }

  createBtn.addEventListener('click', function(){
    var phone = document.getElementById('tracking-phone').value.trim();
    var origin = document.getElementById('tracking-origin').value.trim();
    var destination = document.getElementById('tracking-destination').value.trim();
    if(!phone || !destination){ show('Informe o número do cliente e o endereço de entrega.', true); return; }
    setDisabled(true);
    requireDb().then(function(userResult){
      if(userResult.error || !userResult.data.user) throw new Error('Sessão administrativa expirada. Entre novamente.');
      return db.from('deliveries').insert({created_by:userResult.data.user.id, customer_phone:phone, origin:origin, destination:destination}).select('id,public_token,status,destination').single();
    }).then(function(response){
      if(response.error) throw response.error;
      current = response.data;
      var base = window.location.origin + window.location.pathname.replace(/\/[^/]*$/, '/');
      current.trackingUrl = base + 'rastrear.html?token=' + encodeURIComponent(current.public_token);
      controls.classList.remove('is-hidden');
      var message = 'Olá! Sua entrega foi confirmada. Acompanhe o trajeto em tempo real: ' + current.trackingUrl;
      var wa = 'https://wa.me/' + phone.replace(/\D/g,'') + '?text=' + encodeURIComponent(message);
      result.innerHTML = '<strong>Link gerado:</strong> <a href="' + current.trackingUrl + '" target="_blank" rel="noopener">' + current.trackingUrl + '</a><br><a class="btn btn-ghost btn-sm" href="' + wa + '" target="_blank" rel="noopener">Abrir WhatsApp para enviar</a>';
      result.className = 'tracking-result show';
    }).catch(function(error){ show(error.message || 'Não foi possível criar a entrega.', true); }).finally(function(){ setDisabled(false); });
  });

  startBtn.addEventListener('click', function(){
    if(!current) return;
    setDisabled(true);
    db.from('deliveries').update({status:'active',started_at:new Date().toISOString()}).eq('id',current.id).then(function(response){
      if(response.error) throw response.error;
      startLocation(); show('Rastreamento ativo. Permita o GPS e mantenha o navegador disponível durante o trajeto.');
    }).catch(function(error){ show(error.message || 'Não foi possível iniciar a entrega.', true); }).finally(function(){ setDisabled(false); });
  });

  stopBtn.addEventListener('click', function(){
    if(!current) return;
    setDisabled(true);
    if(watchId !== null){ navigator.geolocation.clearWatch(watchId); watchId = null; }
    db.from('deliveries').update({status:'completed',completed_at:new Date().toISOString()}).eq('id',current.id).then(function(response){
      if(response.error) throw response.error;
      show('Entrega encerrada. O link do cliente foi invalidado.'); current = null; controls.classList.add('is-hidden');
    }).catch(function(error){ show(error.message || 'Não foi possível encerrar a entrega.', true); }).finally(function(){ setDisabled(false); });
  });
})();
