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
  function render(data){
    if(data.status === 'completed'){ status('Entrega concluída. Este link não está mais ativo.'); return; }
    status(data.status === 'active' ? 'Entrega em andamento' : 'Aguardando início do rastreamento');
    detailsEl.innerHTML = '<strong>Destino:</strong> ' + escapeHtml(data.destination || 'Informado pelo cliente');
    if(!data.lat || !data.lng){ updatedEl.textContent = 'A localização aparecerá assim que o rastreamento for iniciado.'; return; }
    if(!map){
      document.getElementById('map').innerHTML = '';
      map = L.map('map', {zoomControl:true}).setView([data.lat, data.lng], 15);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {maxZoom:19, attribution:'© OpenStreetMap'}).addTo(map);
      marker = L.marker([data.lat, data.lng]).addTo(map);
    }else{ marker.setLatLng([data.lat, data.lng]); map.setView([data.lat, data.lng]); }
    updatedEl.textContent = 'Última atualização: ' + new Date(data.updated_at).toLocaleString('pt-BR');
  }
  function escapeHtml(value){ return String(value).replace(/[&<>'"]/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]; }); }
  function load(){
    if(!db || !token){ status('Link de rastreamento inválido.', true); return; }
    db.rpc('get_public_tracking', {p_token:token}).then(function(response){
      if(response.error) throw response.error;
      if(!response.data || !response.data.length) throw new Error('Link expirado ou entrega encerrada.');
      render(response.data[0]);
    }).catch(function(error){ status(error.message || 'Link expirado.', true); detailsEl.textContent='Solicite um novo link ao responsável pela entrega.'; });
  }
  load();
  window.setInterval(load, 10000);
})();
