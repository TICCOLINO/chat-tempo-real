'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');

const MessageStore = require('./src/messageStore');
const ConnectionManager = require('./src/connectionManager');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const PUBLIC_DIR = path.join(__dirname, 'public');
const MESSAGES_FILE = process.env.MESSAGES_FILE || path.join(__dirname, 'data', 'messages.json');
const MAX_MESSAGES = Number(process.env.MAX_MESSAGES) || 1000;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

const store = new MessageStore(MESSAGES_FILE, { maxMessages: MAX_MESSAGES });

/** Serve os arquivos da pasta public/ com proteção contra path traversal. */
function serveStatic(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' });
    return res.end();
  }

  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch {
    res.writeHead(400);
    return res.end('Requisição inválida');
  }
  if (pathname.includes('\0')) {
    res.writeHead(400);
    return res.end('Requisição inválida');
  }
  if (pathname === '/') pathname = '/index.html';

  const filePath = path.join(PUBLIC_DIR, pathname);
  if (!filePath.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403);
    return res.end('Acesso negado');
  }

  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Página não encontrada');
    }
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
      'Content-Length': stat.size,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(filePath)
      .on('error', () => res.destroy())
      .pipe(res);
  });
}

const server = http.createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ status: 'ok', online: manager.onlineCount }));
  }
  serveStatic(req, res);
});

const manager = new ConnectionManager(server, store);

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`A porta ${PORT} já está em uso. Use outra: PORT=4000 npm start`);
  } else {
    console.error('Erro no servidor:', err);
  }
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  console.log(`Chat rodando em http://localhost:${PORT}`);
  console.log(`Mensagens salvas em ${MESSAGES_FILE}`);
});

async function shutdown(signal) {
  console.log(`\n${signal} recebido. Salvando mensagens e encerrando...`);
  manager.close();
  server.close();
  await store.flush();
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
