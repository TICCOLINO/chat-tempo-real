(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const joinView = $('join');
  const chatView = $('chat');
  const joinForm = $('join-form');
  const nameInput = $('name-input');
  const joinError = $('join-error');
  const chatError = $('chat-error');
  const messagesEl = $('messages');
  const composer = $('composer');
  const textInput = $('text-input');
  const usersEl = $('users');
  const countEl = $('count');
  const statusEl = $('status');

  let ws = null;
  let username = null; // nome confirmado pelo servidor (ou tentado, antes da confirmação)
  let joined = false;
  let retries = 0;
  let reconnectTimer = null;

  /* ---------- Conexão ---------- */

  function connect() {
    const protocol = location.protocol === 'https:' ? 'wss' : 'ws';
    ws = new WebSocket(`${protocol}://${location.host}/ws`);

    ws.addEventListener('open', () => {
      retries = 0;
      setStatus('Conectado', false);
      if (username) sendJoin(username); // reentrada automática após queda
    });

    ws.addEventListener('message', (event) => {
      let data;
      try {
        data = JSON.parse(event.data);
      } catch {
        return;
      }
      handle(data);
    });

    ws.addEventListener('close', () => {
      joined = false;
      setStatus('Reconectando…', true);
      const delay = Math.min(1000 * 2 ** retries, 10000);
      retries += 1;
      clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(connect, delay);
    });
  }

  function send(payload) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }

  function sendJoin(name) {
    send({ type: 'join', username: name });
  }

  function setStatus(text, offline) {
    statusEl.textContent = text;
    statusEl.classList.toggle('offline', offline);
  }

  /* ---------- Mensagens do servidor ---------- */

  function handle(data) {
    switch (data.type) {
      case 'joined':
        username = data.username;
        joined = true;
        joinError.hidden = true;
        chatError.hidden = true;
        joinView.hidden = true;
        chatView.hidden = false;
        textInput.focus();
        break;
      case 'history':
        messagesEl.replaceChildren();
        data.messages.forEach(addMessage);
        scrollToBottom(true);
        break;
      case 'message':
        addMessage(data.message);
        break;
      case 'system':
        addSystem(data.text);
        break;
      case 'users':
        renderUsers(data.users);
        break;
      case 'error':
        showError(data.message);
        break;
    }
  }

  function showError(message) {
    if (!joined) {
      // Falha ao entrar: volta para a tela de nome.
      username = null;
      chatView.hidden = true;
      joinView.hidden = false;
      joinError.textContent = message;
      joinError.hidden = false;
      nameInput.focus();
    } else {
      chatError.textContent = message;
      chatError.hidden = false;
      setTimeout(() => { chatError.hidden = true; }, 4000);
    }
  }

  /* ---------- Renderização (sempre com textContent) ---------- */

  function hueFor(name) {
    let hash = 0;
    for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) % 360;
    return `hsl(${hash} 55% 32%)`;
  }

  function isNearBottom() {
    return messagesEl.scrollHeight - messagesEl.scrollTop - messagesEl.clientHeight < 80;
  }

  function scrollToBottom(force) {
    if (force || isNearBottom()) messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  function addMessage(msg) {
    const stick = isNearBottom();
    const mine = msg.username === username;

    const li = document.createElement('li');
    li.className = `msg${mine ? ' mine' : ''}`;

    const meta = document.createElement('div');
    meta.className = 'meta';

    const author = document.createElement('span');
    author.className = 'author';
    author.textContent = msg.username;
    author.style.setProperty('--hue', hueFor(msg.username));

    const time = document.createElement('time');
    time.dateTime = msg.timestamp;
    time.textContent = new Date(msg.timestamp).toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
    });

    meta.append(author, time);

    const text = document.createElement('div');
    text.className = 'text';
    text.textContent = msg.text;

    li.append(meta, text);
    messagesEl.append(li);
    if (stick || mine) scrollToBottom(true);
  }

  function addSystem(text) {
    const stick = isNearBottom();
    const li = document.createElement('li');
    li.className = 'sys';
    li.textContent = text;
    messagesEl.append(li);
    if (stick) scrollToBottom(true);
  }

  function renderUsers(users) {
    countEl.textContent = users.length;
    usersEl.replaceChildren(
      ...users.map((name) => {
        const li = document.createElement('li');
        li.textContent = name;
        if (name === username) li.classList.add('me');
        return li;
      })
    );
  }

  /* ---------- Eventos da interface ---------- */

  joinForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const name = nameInput.value.trim();
    if (!name) return;
    username = name;
    joinError.hidden = true;
    if (!send({ type: 'join', username: name })) {
      joinError.textContent = 'Sem conexão com o servidor. Tentando reconectar…';
      joinError.hidden = false;
    }
  });

  composer.addEventListener('submit', (event) => {
    event.preventDefault();
    const text = textInput.value.trim();
    if (!text || !joined) return;
    if (send({ type: 'message', text })) textInput.value = '';
  });

  connect();
})();
