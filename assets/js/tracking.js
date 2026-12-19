(function(){
  var db = window.RDG_SUPABASE;
  var params = new URLSearchParams(window.location.search);
  var token = params.get('token');
  var statusEl = document.getElementById('status');
  var detailsEl = document.getElementById('details');
  var updatedEl = document.getElementById('updated');
  var map = null;
  var marker = null;

  function status(text, error){ statusEl.textContent = text; statusEl.className = 'status' + (error ? ' error' : ''); }
  function clearMap(text){ if(map){map.remove();map=null;marker=null;} var el=document.getElementById('map'); el.innerHTML='<div class="loading">'+escapeHtml(text)+'</div>'; }
  function render(data){
    var state = data.gps_state || (data.status === 'active' ? 'waiting' : data.status);
    var ref = data.public_reference ? ' · ' + escapeHtml(data.public_reference) : '';
    var customer = data.customer_name ? '<strong>Cliente:</strong> ' + escapeHtml(data.customer_name) + '<br>' : '';
    var dest = '<strong>Destino:</strong> ' + escapeHtml(data.destination || 'Informado pelo responsável');
    var desc = data.description ? '<br><strong>Entrega:</strong> ' + escapeHtml(data.description) : '';
    detailsEl.innerHTML = customer + '<strong>Entrega:</strong> ' + escapeHtml(data.public_reference || 'Acompanhamento') + '<br>' + dest + desc;
    if(data.status === 'completed'){
      status('Entrega concluída. O compartilhamento da localização foi encerrado.' + ref);
      clearMap('Entrega finalizada.');
      updatedEl.textContent=''; return;
    }
    if(data.status === 'cancelled'){
      status('Entrega cancelada. O link de rastreamento foi encerrado.', true);
      clearMap('Rastreamento encerrado.');
      updatedEl.textContent=''; return;
    }
    if(data.status !== 'active'){
      status('Aguardando início da entrega' + ref);
      updatedEl.textContent='O mapa será ativado quando o responsável iniciar a entrega.';
      clearMap('Aguardando o início.'); return;
    }
    if(state === 'stale'){
      clearMap('Localização indisponível até chegar uma nova posição.');
      status('GPS sem atualização recente' + ref, true);
      updatedEl.textContent=data.updated_at ? 'Última posição recebida: ' + new Date(data.updated_at).toLocaleString('pt-BR') + '. A posição antiga foi ocultada.' : 'Ainda não chegou uma posição GPS.';
      return;
    }
    if(state === 'waiting' || data.lat === null || data.lng === null || data.lat === undefined || data.lng === undefined){
      clearMap('Aguardando uma localização recente do GPS.');
      status('Entrega em andamento · aguardando sinal GPS' + ref);
      updatedEl.textContent='O Traccar ainda não enviou uma localização recente.';
      return;
    }
    status('GPS conectado · entrega em andamento' + ref);
    if(!map){
      document.getElementById('map').innerHTML='';
      map = L.map('map', {zoomControl:true}).setView([data.lat, data.lng], 15);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {maxZoom:19, attribution:'© OpenStreetMap'}).addTo(map);
      marker = L.marker([data.lat, data.lng]).addTo(map);
      window.setTimeout(function(){ if(map) map.invalidateSize(); }, 100);
    }else{ marker.setLatLng([data.lat, data.lng]); map.setView([data.lat, data.lng]); }
    updatedEl.textContent='Última atualização GPS: ' + (data.updated_at ? new Date(data.updated_at).toLocaleString('pt-BR') : 'agora') + (data.accuracy ? ' · precisão aproximada ' + Math.round(data.accuracy) + ' m' : '');
  }
  function escapeHtml(value){ return String(value).replace(/[&<>'"]/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]; }); }
  function load(){
    if(!db || !token){ status('Link de rastreamento inválido.', true); return; }
    db.rpc('get_public_tracking', {p_token:token}).then(function(response){
      if(response.error) throw response.error;
      if(!response.data || !response.data.length) throw new Error('Link expirado ou entrega encerrada.');
      render(response.data[0]);
    }).catch(function(error){ clearMap('Localização indisponível.'); updatedEl.textContent=''; status(error.message || 'Link expirado.', true); detailsEl.textContent='Solicite um novo link ao responsável pela entrega.'; });
  }
  load();
  window.setInterval(load, 10000);
})();
