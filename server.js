// Server i lojës Tik Tak Toe Online (LAN / Internet)
// Node.js + ws — dhoma me kod 4-shifror, logjika e lojës në server (autoritative)

const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');

// ---------- Shërbimi i skedarëve statikë (faqja e lojës) ----------
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/manifest+json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

const server = http.createServer((req, res) => {
  let filePath = path.join(PUBLIC_DIR, req.url === '/' ? 'index.html' : req.url);
  if (!filePath.startsWith(PUBLIC_DIR)) { res.writeHead(403); res.end(); return; }
  fs.readFile(filePath, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('404 — Nuk u gjet'); return; }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream',
      // Ndalo cache-në e shfletuesit që faqja gjithmonë të jetë versioni i fundit
      'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
      'Pragma': 'no-cache',
      'Expires': '0',
    });
    res.end(data);
  });
});

// ---------- Logjika e lojës ----------
const WIN_LINES = [
  [0,1,2],[3,4,5],[6,7,8],
  [0,3,6],[1,4,7],[2,5,8],
  [0,4,8],[2,4,6]
];

const rooms = new Map(); // kodi -> dhoma

function makeCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // pa 0/O/1/I (të ngatërrueshme)
  let code;
  do {
    code = Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  } while (rooms.has(code));
  return code;
}

function checkWin(board) {
  for (const line of WIN_LINES) {
    const [a, b, c] = line;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) return line;
  }
  return null;
}

function newRoom(code) {
  return {
    code,
    players: { X: null, O: null },
    names: { X: 'Lojtari 1', O: 'Lojtari 2' },
    board: Array(9).fill(null),
    turn: 'X',
    starter: 'X',      // kush e filloi këtë raund (alternohet)
    result: null,       // null | 'X' | 'O' | 'draw'
    winLine: null,
    scores: { X: 0, O: 0, D: 0 },
  };
}

function send(ws, obj) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj));
}

function broadcast(room, obj) {
  send(room.players.X, obj);
  send(room.players.O, obj);
}

function statePayload(room) {
  return {
    type: 'state',
    board: room.board,
    turn: room.turn,
    result: room.result,
    winLine: room.winLine,
    scores: room.scores,
    names: room.names,
    code: room.code,
  };
}

function opponentSymbol(sym) { return sym === 'X' ? 'O' : 'X'; }

// ---------- WebSocket ----------
const wss = new WebSocketServer({ server });

wss.on('connection', (ws) => {
  ws.room = null;
  ws.symbol = null;

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }

    switch (msg.type) {

      // --- Krijo një dhomë të re (bëhesh X) ---
      case 'create': {
        if (ws.room) return;
        const code = makeCode();
        const room = newRoom(code);
        room.players.X = ws;
        room.names.X = String(msg.name || 'Lojtari 1').slice(0, 20);
        rooms.set(code, room);
        ws.room = room;
        ws.symbol = 'X';
        send(ws, { type: 'created', code, symbol: 'X', name: room.names.X });
        break;
      }

      // --- Bashkohu në një dhomë ekzistuese (bëhesh O) ---
      case 'join': {
        if (ws.room) return;
        const code = String(msg.code || '').trim().toUpperCase();
        const room = rooms.get(code);
        if (!room) { send(ws, { type: 'error', message: '❌ Dhoma nuk u gjet. Kontrollo kodin!' }); return; }
        if (room.players.O) { send(ws, { type: 'error', message: '⛔ Dhoma është plot — dy lojtarë janë tashmë brenda.' }); return; }

        room.players.O = ws;
        room.names.O = String(msg.name || 'Lojtari 2').slice(0, 20);
        ws.room = room;
        ws.symbol = 'O';

        send(ws, { ...statePayload(room), type: 'joined', symbol: 'O' });
        send(room.players.X, { type: 'opponent_joined', opponent: room.names.O });
        broadcast(room, statePayload(room));
        break;
      }

      // --- Bëj një lëvizje ---
      case 'move': {
        const room = ws.room;
        if (!room || ws.symbol !== room.turn || room.result) return;
        const i = Number(msg.index);
        if (!Number.isInteger(i) || i < 0 || i > 8 || room.board[i]) return;

        room.board[i] = ws.symbol;
        const winLine = checkWin(room.board);

        if (winLine) {
          room.result = ws.symbol;
          room.winLine = winLine;
          room.scores[ws.symbol]++;
        } else if (room.board.every(c => c !== null)) {
          room.result = 'draw';
          room.scores.D++;
        } else {
          room.turn = opponentSymbol(ws.symbol);
        }
        broadcast(room, statePayload(room));
        break;
      }

      // --- Raund i ri (pasi ka përfunduar loja) ---
      case 'restart': {
        const room = ws.room;
        if (!room || !room.result || !room.players.X || !room.players.O) return;
        room.starter = opponentSymbol(room.starter); // alternon ai që fillon
        room.board = Array(9).fill(null);
        room.turn = room.starter;
        room.result = null;
        room.winLine = null;
        broadcast(room, { type: 'restarted', starter: room.starter });
        broadcast(room, statePayload(room));
        break;
      }

      // --- Bisedë (chat) mes lojtarëve ---
      case 'chat': {
        const room = ws.room;
        if (!room) return;
        const text = String(msg.text || '').trim().slice(0, 200);
        if (!text) return;
        broadcast(room, { type: 'chat', from: room.names[ws.symbol], symbol: ws.symbol, text });
        break;
      }

      // --- Largohu nga dhoma ---
      case 'leave': {
        leaveRoom(ws);
        break;
      }
    }
  });

  ws.on('close', () => leaveRoom(ws));
});

function leaveRoom(ws) {
  const room = ws.room;
  if (!room) return;
  const opp = room.players[opponentSymbol(ws.symbol)];
  if (opp) send(opp, { type: 'opponent_left', name: room.names[ws.symbol] });
  rooms.delete(room.code);
  ws.room = null;
  ws.symbol = null;
}

server.listen(PORT, '0.0.0.0', () => {
  console.log('==============================================');
  console.log('  🎮 Tik Tak Toe Online — serveri u nis!');
  console.log(`  ➜ Në këtë kompjuter:  http://localhost:${PORT}`);
  console.log('  ➜ Në LAN:  hap http://<IP-i-këtij-kompjuteri>:3000');
  console.log('==============================================');
});
