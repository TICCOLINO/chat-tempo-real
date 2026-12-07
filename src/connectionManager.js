'use strict';

const { WebSocketServer, WebSocket } = require('ws');

const MAX_USERNAME_LENGTH = 20;
const MAX_TEXT_LENGTH = 500;
const HISTORY_SIZE = 50;
const HEARTBEAT_MS = 30000;
const RATE_LIMIT_WINDOW_MS = 3000;
const RATE_LIMIT_MAX = 5;

/**
 * Gerencia as conexões WebSocket: entrada e saída de usuários,
 * recebimento de mensagens e transmissão (broadcast) para todos.
 *
 * Protocolo (JSON):
 *   cliente -> servidor: { type: 'join', username }
 *                        { type: 'message', text }
 *   servidor -> cliente: { type: 'joined', username }
 *                        { type: 'history', messages }
 *                        { type: 'message', message }
 *                        { type: 'system', text }
 *                        { type: 'users', users }
 *                        { type: 'error', message }
 */
class ConnectionManager {
  constructor(httpServer, store) {
    this.store = store;
    this.clients = new Map(); // WebSocket -> { username, recent: number[] }

    this.wss = new WebSocketServer({
      server: httpServer,
      path: '/ws',
      maxPayload: 8 * 1024,
    });

    this.wss.on('connection', (ws) => this._onConnection(ws));
    this.heartbeat = setInterval(() => this._checkAlive(), HEARTBEAT_MS);
  }

  get onlineCount() {
    return this.clients.size;
  }

  _onConnection(ws) {
    ws.isAlive = true;
    ws.on('pong', () => {
      ws.isAlive = true;
    });
    ws.on('message', (raw) => this._onMessage(ws, raw));
    ws.on('close', () => this._onClose(ws));
    ws.on('error', (err) => console.error('[ws] Erro na conexão:', err.message));
  }

  _onMessage(ws, raw) {
    let data;
    try {
      data = JSON.parse(raw.toString());
    } catch {
      return this._send(ws, { type: 'error', message: 'Mensagem inválida.' });
    }
    if (!data || typeof data !== 'object') return;

    if (data.type === 'join') return this._handleJoin(ws, data);
    if (data.type === 'message') return this._handleChatMessage(ws, data);
  }

  _handleJoin(ws, data) {
    if (this.clients.has(ws)) return; // já entrou

    const username = String(data.username ?? '')
      .replace(/[\u0000-\u001f\u007f]/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (!username || username.length > MAX_USERNAME_LENGTH) {
      return this._send(ws, {
        type: 'error',
        message: `O nome deve ter de 1 a ${MAX_USERNAME_LENGTH} caracteres.`,
      });
    }

    const taken = [...this.clients.values()].some(
      (c) => c.username.toLowerCase() === username.toLowerCase()
    );
    if (taken) {
      return this._send(ws, { type: 'error', message: 'Esse nome já está em uso. Escolha outro.' });
    }

    this.clients.set(ws, { username, recent: [] });

    this._send(ws, { type: 'joined', username });
    this._send(ws, { type: 'history', messages: this.store.getRecent(HISTORY_SIZE) });
    this._broadcast({ type: 'system', text: `${username} entrou no chat.` });
    this._broadcastUsers();
  }

  _handleChatMessage(ws, data) {
    const client = this.clients.get(ws);
    if (!client) {
      return this._send(ws, { type: 'error', message: 'Entre no chat antes de enviar mensagens.' });
    }

    const text = String(data.text ?? '').trim().slice(0, MAX_TEXT_LENGTH);
    if (!text) return;

    const now = Date.now();
    client.recent = client.recent.filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
    if (client.recent.length >= RATE_LIMIT_MAX) {
      return this._send(ws, {
        type: 'error',
        message: 'Você está enviando mensagens rápido demais. Aguarde um instante.',
      });
    }
    client.recent.push(now);

    const message = this.store.add({ username: client.username, text });
    this._broadcast({ type: 'message', message });
  }

  _onClose(ws) {
    const client = this.clients.get(ws);
    if (!client) return;
    this.clients.delete(ws);
    this._broadcast({ type: 'system', text: `${client.username} saiu do chat.` });
    this._broadcastUsers();
  }

  _broadcastUsers() {
    const users = [...this.clients.values()]
      .map((c) => c.username)
      .sort((a, b) => a.localeCompare(b, 'pt-BR'));
    this._broadcast({ type: 'users', users });
  }

  /** Envia o payload para todos os usuários que já entraram no chat. */
  _broadcast(payload) {
    const json = JSON.stringify(payload);
    for (const ws of this.clients.keys()) {
      if (ws.readyState === WebSocket.OPEN) ws.send(json);
    }
  }

  _send(ws, payload) {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(payload));
  }

  /** Encerra conexões que não responderam ao último ping. */
  _checkAlive() {
    for (const ws of this.wss.clients) {
      if (!ws.isAlive) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      ws.ping();
    }
  }

  close() {
    clearInterval(this.heartbeat);
    for (const ws of this.wss.clients) ws.close(1001, 'Servidor encerrando');
    this.wss.close();
  }
}

module.exports = ConnectionManager;
