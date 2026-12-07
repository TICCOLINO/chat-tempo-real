'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

/**
 * Armazenamento de mensagens em memória, com persistência em arquivo JSON.
 *
 * - As mensagens são carregadas do arquivo ao iniciar.
 * - Novas mensagens são gravadas com um pequeno atraso (debounce), agrupando
 *   várias mensagens seguidas em uma única escrita.
 * - A gravação é atômica: escreve em um arquivo temporário e depois renomeia,
 *   evitando que o JSON fique corrompido se o processo for interrompido.
 */
class MessageStore {
  constructor(filePath, { maxMessages = 1000, saveDelayMs = 200 } = {}) {
    this.filePath = filePath;
    this.maxMessages = maxMessages;
    this.saveDelayMs = saveDelayMs;
    this.messages = [];
    this.timer = null;
    this.writeChain = Promise.resolve();
    this._load();
  }

  _load() {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });

    let raw;
    try {
      raw = fs.readFileSync(this.filePath, 'utf8');
    } catch (err) {
      if (err.code === 'ENOENT') return; // primeiro uso: começa vazio
      throw err;
    }

    try {
      const data = JSON.parse(raw);
      if (!Array.isArray(data)) throw new Error('O arquivo não contém uma lista');
      this.messages = data
        .filter((m) => m && typeof m.username === 'string' && typeof m.text === 'string')
        .slice(-this.maxMessages);
    } catch (err) {
      // Preserva o arquivo problemático em vez de sobrescrevê-lo.
      const backup = `${this.filePath}.corrompido-${Date.now()}`;
      fs.renameSync(this.filePath, backup);
      console.warn(`[store] JSON inválido (${err.message}). Backup salvo em ${backup}`);
    }
  }

  /** Cria e guarda uma nova mensagem. Retorna a mensagem criada. */
  add({ username, text }) {
    const message = {
      id: crypto.randomUUID(),
      username,
      text,
      timestamp: new Date().toISOString(),
    };
    this.messages.push(message);
    if (this.messages.length > this.maxMessages) {
      this.messages.splice(0, this.messages.length - this.maxMessages);
    }
    this._schedulePersist();
    return message;
  }

  /** Retorna as últimas `limit` mensagens. */
  getRecent(limit = 50) {
    return this.messages.slice(-limit);
  }

  _schedulePersist() {
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this._enqueueWrite();
    }, this.saveDelayMs);
  }

  _enqueueWrite() {
    this.writeChain = this.writeChain
      .then(() => this._write())
      .catch((err) => console.error('[store] Falha ao salvar mensagens:', err.message));
    return this.writeChain;
  }

  async _write() {
    const tmp = `${this.filePath}.tmp`;
    const json = JSON.stringify(this.messages, null, 2);
    await fs.promises.writeFile(tmp, json, 'utf8');
    await fs.promises.rename(tmp, this.filePath);
  }

  /** Grava imediatamente o que estiver pendente (usado no encerramento). */
  async flush() {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    await this._enqueueWrite();
  }
}

module.exports = MessageStore;
