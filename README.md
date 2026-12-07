# Chat em tempo real com Node.js e WebSockets

Aplicação web de chat em que vários usuários se conectam ao mesmo tempo e trocam mensagens instantaneamente. A comunicação usa WebSockets (biblioteca [`ws`](https://github.com/websockets/ws)) e as mensagens ficam salvas em um arquivo JSON, então o histórico sobrevive a reinicializações do servidor.

## Requisitos

- [Node.js](https://nodejs.org/) versão 18 ou superior (inclui o `npm`)

Para conferir o que você tem instalado:

```bash
node --version
npm --version
```

## Como instalar as dependências

Na pasta do projeto (onde está o `package.json`), execute:

```bash
npm install
```

Isso instala a única dependência do projeto, a biblioteca `ws`, na pasta `node_modules/`.

## Como executar o servidor

```bash
npm start
```

Você deve ver no terminal:

```
Chat rodando em http://localhost:3000
Mensagens salvas em .../data/messages.json
```

Para parar o servidor, pressione `Ctrl + C`. As mensagens pendentes são gravadas antes de encerrar.

Opcional: `npm run dev` reinicia o servidor automaticamente quando você altera o código (Node.js 18.11+).

## Como acessar a aplicação no navegador

1. Com o servidor rodando, abra **http://localhost:3000**.
2. Digite um nome (até 20 caracteres) e clique em **Entrar no chat**.
3. Para ver o tempo real funcionando, abra uma segunda aba (ou outro navegador), entre com **outro nome** e troque mensagens entre as duas.

### Acessando de outro dispositivo da mesma rede

Descubra o IP do computador que está rodando o servidor (por exemplo, `192.168.0.15`) e abra `http://192.168.0.15:3000` no outro dispositivo. Se não carregar, verifique se o firewall permite conexões na porta 3000.

## Configuração (variáveis de ambiente)

| Variável        | Padrão                | Descrição                                  |
|-----------------|-----------------------|--------------------------------------------|
| `PORT`          | `3000`                | Porta do servidor                          |
| `HOST`          | `0.0.0.0`             | Endereço em que o servidor escuta          |
| `MESSAGES_FILE` | `data/messages.json`  | Caminho do arquivo JSON das mensagens      |
| `MAX_MESSAGES`  | `1000`                | Máximo de mensagens mantidas no histórico  |

Exemplo, usando outra porta:

```bash
# Linux / macOS
PORT=4000 npm start

# Windows (PowerShell)
$env:PORT=4000; npm start
```

## Estrutura do projeto

```
chat-websocket/
├── server.js                  # Servidor HTTP: serve a interface e inicia o WebSocket
├── src/
│   ├── connectionManager.js   # Gerencia conexões WebSocket, usuários e broadcast
│   └── messageStore.js        # Guarda as mensagens e persiste em arquivo JSON
├── public/
│   ├── index.html             # Interface do usuário
│   ├── style.css
│   └── app.js                 # Cliente WebSocket no navegador
├── data/
│   └── messages.json          # Histórico de mensagens (criado/atualizado automaticamente)
└── package.json
```

## Como funciona

**Servidor HTTP (`server.js`)** entrega os arquivos da pasta `public/` e expõe `/health`, que retorna o número de usuários online. O WebSocket é atendido no mesmo servidor e na mesma porta, no caminho `/ws`.

**Gerenciador de conexões (`src/connectionManager.js`)** controla quem está online, valida nomes (únicos, sem diferenciar maiúsculas de minúsculas) e mensagens (máximo de 500 caracteres), limita o envio a 5 mensagens a cada 3 segundos por usuário e retransmite cada mensagem para todos os conectados. Também faz ping periódico para derrubar conexões mortas.

**Armazenamento (`src/messageStore.js`)** mantém as mensagens em memória e grava o arquivo JSON com um pequeno atraso, agrupando escritas próximas. A gravação é atômica (arquivo temporário + renomeação). Se o JSON estiver corrompido ao iniciar, o arquivo é preservado como backup e o chat começa vazio.

### Protocolo das mensagens (JSON)

| Direção             | Mensagem                                |
|---------------------|-----------------------------------------|
| cliente → servidor  | `{ "type": "join", "username": "Ana" }` |
| cliente → servidor  | `{ "type": "message", "text": "Olá!" }` |
| servidor → cliente  | `{ "type": "joined", "username": "Ana" }` |
| servidor → cliente  | `{ "type": "history", "messages": [...] }` |
| servidor → cliente  | `{ "type": "message", "message": {...} }` |
| servidor → cliente  | `{ "type": "system", "text": "Ana entrou no chat." }` |
| servidor → cliente  | `{ "type": "users", "users": ["Ana", "Bia"] }` |
| servidor → cliente  | `{ "type": "error", "message": "..." }` |

### Formato do arquivo `data/messages.json`

```json
[
  {
    "id": "b1c4e0a2-6f3d-4a7e-9c55-2d1f0e8a7b11",
    "username": "Ana",
    "text": "Olá, pessoal!",
    "timestamp": "2026-11-30T15:04:05.123Z"
  }
]
```

Para limpar o histórico, pare o servidor e substitua o conteúdo do arquivo por `[]`.

## Solução de problemas

- **`Cannot find module 'ws'`**: rode `npm install` na pasta do projeto.
- **`A porta 3000 já está em uso`**: encerre o outro programa ou use outra porta (`PORT=4000 npm start`).
- **Status "Reconectando…" no chat**: o servidor foi parado ou a conexão caiu. O navegador tenta reconectar sozinho e você volta a entrar com o mesmo nome.
- **"Esse nome já está em uso"**: outro usuário conectado já usa esse nome; escolha outro.

## Limitações e próximos passos

Este projeto é didático: não há autenticação, salas separadas nem HTTPS. Em produção, coloque-o atrás de um proxy com HTTPS (o cliente já usa `wss://` automaticamente nesse caso) e considere trocar o arquivo JSON por um banco de dados se o volume de mensagens crescer.
