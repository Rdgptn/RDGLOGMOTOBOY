(function () {
  'use strict';

  var db = window.RDG_SUPABASE;
  var authCard = document.getElementById('tracking-auth-card');
  var workspace = document.getElementById('tracking-workspace');
  var loginForm = document.getElementById('tracking-login-form');
  var loginMsg = document.getElementById('login-message');
  var deliveryMsg = document.getElementById('delivery-message');
  var listMsg = document.getElementById('list-message');
  var listEl = document.getElementById('delivery-list');
  var createdEl = document.getElementById('created-delivery');
  var form = document.getElementById('delivery-form');
  var refreshTimer = null;
  var allRows = [];
  var statuses = {
    created: 'Aguardando início',
    active: 'Em deslocamento',
    completed: 'Finalizada',
    cancelled: 'Cancelada',
    expired: 'Expirada'
  };

  function message(el, text, error) {
    el.textContent = text || '';
    el.classList.toggle('error', !!error);
  }

  function setBusy(button, busy, label) {
    button.disabled = busy;
    if (busy) button.dataset.originalLabel = button.textContent;
    button.textContent = busy ? 'Aguarde…' : (label || button.dataset.originalLabel || button.textContent);
  }

  function escapeHtml(value) {
    return String(value || '').replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function safeGlympseUrl(value) {
    try {
      var url = new URL(String(value || '').trim());
      if (url.protocol !== 'https:' || !/(^|\.)glympse\.com$/i.test(url.hostname)) return '';
      return url.href;
    } catch (_error) {
      return '';
    }
  }

  function formatDate(value) {
    if (!value) return '—';
    var date = new Date(value);
    return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('pt-BR');
  }

  function normalizePhone(value) {
    var digits = String(value || '').replace(/\D/g, '');
    if (digits.length === 10 || digits.length === 11) digits = '55' + digits;
    return digits;
  }

  function whatsappHref(phone, name, trackingLink, alreadyActive) {
    var customer = name || 'cliente';
    var statusLine = alreadyActive
      ? 'Sua entrega com Rodrigo Motoboy já está em andamento.'
      : 'Sua entrega com Rodrigo Motoboy foi registrada.';
    var text = 'Olá, ' + customer + '!\n\n' + statusLine + '\n\nAcompanhe a localização pelo link temporário do Glympse:\n\n' + trackingLink + '\n\nObrigado pela preferência!';
    return 'https://wa.me/' + normalizePhone(phone) + '?text=' + encodeURIComponent(text);
  }

  function currentUser() {
    return db.auth.getUser().then(function (result) {
      if (result.error) throw result.error;
      if (!result.data.user) throw new Error('Sessão encerrada. Entre novamente.');
      return result.data.user;
    });
  }

  function basePath() {
    return window.location.origin + window.location.pathname.replace(/[^/]*$/, '');
  }

  function trackingUrl(token) {
    return basePath() + 'rastrear.html?token=' + encodeURIComponent(token);
  }

  function deliveryUrl(row) {
    return safeGlympseUrl(row.glympse_url) || trackingUrl(row.public_token);
  }

  function showCreated(row) {
    var url = safeGlympseUrl(row.glympse_url);
    if (!url) {
      createdEl.innerHTML = '<strong>Link do Glympse inválido</strong><p>Confira o link https://glympse.com e tente novamente.</p>';
      createdEl.classList.remove('is-hidden');
      return;
    }

    createdEl.innerHTML = '<strong>Entrega registrada · link Glympse salvo</strong>' +
      '<a target="_blank" rel="noopener noreferrer" href="' + escapeHtml(url) + '">' + escapeHtml(url) + '</a>' +
      '<div class="delivery-actions"><button type="button" class="btn btn-ghost btn-sm" id="copy-created-link">Copiar link Glympse</button>' +
      '<a class="btn btn-primary btn-sm" id="share-created-link" target="_blank" rel="noopener noreferrer">Abrir WhatsApp</a></div>' +
      '<small>O WhatsApp abrirá com a mensagem preenchida. Confira e toque em Enviar.</small>';

    document.getElementById('share-created-link').href = whatsappHref(row.customer_phone, row.customer_name, url, true);
    document.getElementById('copy-created-link').addEventListener('click', function () {
      navigator.clipboard.writeText(url).then(function () {
        message(deliveryMsg, 'Link Glympse copiado.');
      }).catch(function () {
        message(deliveryMsg, 'Não foi possível copiar automaticamente. Selecione o link acima.', true);
      });
    });
    createdEl.classList.remove('is-hidden');
  }

  function renderHistory(rows) {
    var history = document.getElementById('delivery-history');
    if (!rows || !rows.length) {
      history.innerHTML = '<p class="muted">Ainda não há mudanças de status registradas.</p>';
      return;
    }
    history.innerHTML = rows.slice(0, 30).map(function (item) {
      return '<div class="history-row"><strong>' + escapeHtml(item.public_reference || 'Entrega') + ' · ' +
        escapeHtml(statuses[item.new_status] || item.new_status) + '</strong><small>' +
        escapeHtml(item.customer_name || 'Cliente') + ' · ' + escapeHtml(formatDate(item.changed_at)) + '</small></div>';
    }).join('');
  }

  function renderList(rows) {
    allRows = rows || [];
    var count = { created: 0, active: 0, completed: 0, cancelled: 0, glympse: 0 };
    allRows.forEach(function (row) {
      if (count[row.status] !== undefined) count[row.status]++;
      if (row.status === 'active' && safeGlympseUrl(row.glympse_url)) count.glympse++;
    });
    document.getElementById('metric-active').textContent = count.active;
    document.getElementById('metric-created').textContent = count.created;
    document.getElementById('metric-completed').textContent = count.completed;
    document.getElementById('metric-cancelled').textContent = count.cancelled;
    document.getElementById('metric-glympse').textContent = count.glympse;

    var statusFilter = document.getElementById('filter-status').value;
    var from = document.getElementById('filter-from').value;
    var to = document.getElementById('filter-to').value;
    var filtered = allRows.filter(function (row) {
      if (statusFilter !== 'all' && row.status !== statusFilter) return false;
      var date = new Date(row.scheduled_for || row.created_at);
      if (from && date < new Date(from + 'T00:00:00')) return false;
      if (to && date > new Date(to + 'T23:59:59')) return false;
      return true;
    });

    if (!filtered.length) {
      listEl.innerHTML = '<p class="muted">Nenhuma corrida corresponde aos filtros.</p>';
      return;
    }

    listEl.innerHTML = filtered.map(function (row) {
      var url = deliveryUrl(row);
      var external = !!safeGlympseUrl(row.glympse_url);
      var active = row.status === 'active';
      var linkLabel = external ? 'Abrir mapa Glympse' : 'Ver rastreamento do site';
      var linkNote = external
        ? (active ? 'Link externo salvo; confirme o compartilhamento no app Glympse.' : 'Compartilhamento externo: confira/encerre no app Glympse.')
        : (active ? 'GPS externo não verificado pelo painel' : 'Sem link Glympse');
      var destination = row.destination || 'Destino não informado';
      var actions = '<a class="btn btn-ghost btn-sm" href="' + escapeHtml(url) + '" target="_blank" rel="noopener noreferrer">' + linkLabel + '</a>';

      if (row.status === 'created') {
        actions += '<button class="btn btn-primary btn-sm" data-action="start" data-id="' + escapeHtml(row.id) + '">Iniciar entrega</button>';
      }
      if (active) {
        actions += '<button class="btn btn-ghost btn-sm" data-action="share" data-id="' + escapeHtml(row.id) + '" data-phone="' + escapeHtml(row.customer_phone) + '" data-name="' + escapeHtml(row.customer_name) + '" data-link="' + escapeHtml(url) + '" data-external="' + (external ? '1' : '0') + '">WhatsApp</button>' +
          '<button class="btn btn-ghost btn-sm" data-action="finish" data-id="' + escapeHtml(row.id) + '" data-external="' + (external ? '1' : '0') + '">Finalizar</button>' +
          '<button class="btn btn-ghost btn-sm" data-action="cancel" data-id="' + escapeHtml(row.id) + '" data-external="' + (external ? '1' : '0') + '">Cancelar</button>';
      }

      return '<article class="delivery-item" data-delivery="' + escapeHtml(row.id) + '"><div class="delivery-item-top"><div><h3>' +
        escapeHtml(row.customer_name || 'Cliente') + '</h3><p>' + escapeHtml(destination) + '</p><p>' +
        escapeHtml(row.public_reference || '') + ' · ' + escapeHtml(formatDate(row.scheduled_for || row.created_at)) + '</p></div><span class="delivery-status ' +
        (active ? 'active' : '') + '">' + escapeHtml(statuses[row.status] || row.status) + '</span></div><p>' + escapeHtml(linkNote) +
        '</p><div class="delivery-actions">' + actions + '</div></article>';
    }).join('');
  }

  function loadDeliveries() {
    if (!db) return Promise.reject(new Error('Supabase não está configurado.'));
    return currentUser().then(function (user) {
      return db.from('deliveries')
        .select('id,public_reference,public_token,glympse_url,customer_name,customer_phone,origin,destination,description,notes,status,scheduled_for,created_at,started_at,completed_at,traccar_device_id')
        .eq('created_by', user.id)
        .order('created_at', { ascending: false })
        .limit(100);
    }).then(function (result) {
      if (result.error) throw result.error;
      var rows = result.data || [];
      if (!rows.length) {
        renderList(rows);
        renderHistory([]);
        return;
      }
      var ids = rows.map(function (row) { return row.id; });
      return db.from('delivery_status_history')
        .select('delivery_id,new_status,changed_at')
        .in('delivery_id', ids)
        .order('changed_at', { ascending: false })
        .limit(100)
        .then(function (historyResult) {
          if (historyResult.error) throw historyResult.error;
          var byId = {};
          rows.forEach(function (row) { byId[row.id] = row; });
          var history = (historyResult.data || []).map(function (item) {
            return Object.assign({}, item, {
              public_reference: byId[item.delivery_id] && byId[item.delivery_id].public_reference,
              customer_name: byId[item.delivery_id] && byId[item.delivery_id].customer_name
            });
          });
          renderList(rows);
          renderHistory(history);
        });
    });
  }

  function enter(user) {
    authCard.classList.add('is-hidden');
    workspace.classList.remove('is-hidden');
    document.getElementById('session-email').textContent = user.email || 'Administrador autenticado';
    message(loginMsg, '');
    loadDeliveries().catch(function (error) {
      message(listMsg, error.message || 'Não foi possível carregar as entregas.', true);
    });
    if (refreshTimer) clearInterval(refreshTimer);
    refreshTimer = setInterval(function () {
      loadDeliveries().catch(function () {});
    }, 20000);
  }

  function checkSession() {
    if (!db) {
      message(loginMsg, 'Supabase não está configurado.', true);
      return;
    }
    db.auth.getSession().then(function (result) {
      if (result.error) throw result.error;
      if (result.data.session) enter(result.data.session.user);
    }).catch(function (error) {
      message(loginMsg, error.message || 'Não foi possível verificar a sessão.', true);
    });
  }

  loginForm.addEventListener('submit', function (event) {
    event.preventDefault();
    if (!db) {
      message(loginMsg, 'Supabase não está configurado.', true);
      return;
    }
    var button = document.getElementById('login-button');
    setBusy(button, true);
    message(loginMsg, '');
    db.auth.signInWithPassword({
      email: document.getElementById('login-email').value.trim(),
      password: document.getElementById('login-password').value
    }).then(function (result) {
      if (result.error) throw result.error;
      enter(result.data.user);
    }).catch(function (error) {
      message(loginMsg, error.message === 'Invalid login credentials'
        ? 'E-mail ou senha incorretos.'
        : (error.message || 'Não foi possível entrar.'), true);
    }).finally(function () {
      setBusy(button, false, 'Entrar no rastreamento');
    });
  });

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    message(deliveryMsg, '');
    createdEl.classList.add('is-hidden');

    var button = document.getElementById('create-delivery-button');
    var phone = document.getElementById('customer-phone').value.trim();
    var phoneDigits = normalizePhone(phone);
    var destination = document.getElementById('delivery-destination').value.trim();
    var glympseUrl = safeGlympseUrl(document.getElementById('glympse-url').value.trim());
    if (!phone || phoneDigits.length < 12 || phoneDigits.length > 15) {
      message(deliveryMsg, 'Informe um WhatsApp válido com DDD (e código do país, se não for Brasil).', true);
      return;
    }
    if (!destination || !glympseUrl) {
      message(deliveryMsg, 'Informe o destino e um link HTTPS válido do Glympse (glympse.com).', true);
      return;
    }

    setBusy(button, true);
    currentUser().then(function (user) {
      return db.from('deliveries').insert({
        created_by: user.id,
        customer_name: document.getElementById('customer-name').value.trim(),
        customer_phone: phoneDigits,
        glympse_url: glympseUrl,
        origin: document.getElementById('delivery-origin').value.trim(),
        destination: destination,
        description: document.getElementById('delivery-description').value.trim(),
        notes: document.getElementById('delivery-notes').value.trim(),
        scheduled_for: document.getElementById('delivery-date').value
          ? new Date(document.getElementById('delivery-date').value).toISOString()
          : null,
        status: 'active',
        started_at: new Date().toISOString(),
        traccar_device_id: null
      }).select('id,public_reference,public_token,glympse_url,customer_name,customer_phone,destination,status,created_at').single();
    }).then(function (result) {
      if (result.error) throw result.error;
      showCreated(result.data);
      message(deliveryMsg, 'Entrega registrada como em andamento. Confira o link e envie a mensagem pelo WhatsApp.');
      form.reset();
      return loadDeliveries();
    }).catch(function (error) {
      var details = error.message || 'Não foi possível registrar a entrega.';
      if (/glympse_url/i.test(details) && /column|schema cache|field/i.test(details)) {
        details = 'Falta aplicar a migração supabase/glympse-integration.sql no projeto Supabase.';
      }
      message(deliveryMsg, details, true);
    }).finally(function () {
      setBusy(button, false, 'Registrar entrega e preparar WhatsApp');
    });
  });

  listEl.addEventListener('click', function (event) {
    var button = event.target.closest('button[data-action]');
    if (!button) return;
    var action = button.dataset.action;
    var id = button.dataset.id;
    var now = new Date().toISOString();

    if (action === 'share') {
      var link = button.dataset.link || '';
      var href = whatsappHref(button.dataset.phone, button.dataset.name, link, true);
      window.open(href, '_blank', 'noopener');
      return;
    }

    var patch = action === 'start'
      ? { status: 'active', started_at: now }
      : action === 'finish'
        ? { status: 'completed', completed_at: now }
        : action === 'cancel'
          ? { status: 'cancelled', cancelled_at: now }
          : null;
    if (!patch) return;

    if (action === 'finish' || action === 'cancel') {
      var external = button.dataset.external === '1';
      var prompt = external
        ? 'Antes de continuar, encerre o compartilhamento no app Glympse. O painel não consegue desligar nem invalidar o link externo. Já encerrou ou deseja continuar mesmo assim?'
        : (action === 'finish' ? 'Finalizar esta entrega e encerrar o link do site?' : 'Cancelar esta entrega e encerrar o link do site?');
      if (!window.confirm(prompt)) return;
    }

    button.disabled = true;
    db.from('deliveries').update(patch).eq('id', id).then(function (result) {
      if (result.error) throw result.error;
      message(listMsg, action === 'start'
        ? 'Entrega iniciada.'
        : (button.dataset.external === '1'
          ? 'Status atualizado. Lembre-se: o link externo do Glympse precisa ser encerrado no aplicativo.'
          : 'Entrega encerrada; o link público do site não exibirá mais a localização.'));
      return loadDeliveries();
    }).catch(function (error) {
      message(listMsg, error.message || 'Não foi possível alterar a entrega.', true);
    }).finally(function () {
      button.disabled = false;
    });
  });

  ['filter-status', 'filter-from', 'filter-to'].forEach(function (id) {
    document.getElementById(id).addEventListener('change', function () {
      renderList(allRows);
    });
  });

  document.getElementById('refresh-deliveries').addEventListener('click', function () {
    loadDeliveries().catch(function (error) {
      message(listMsg, error.message || 'Falha ao atualizar.', true);
    });
  });

  document.getElementById('logout-button').addEventListener('click', function () {
    if (refreshTimer) clearInterval(refreshTimer);
    db.auth.signOut().then(function () { window.location.reload(); });
  });

  checkSession();
})();
