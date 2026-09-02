// Server i lojës Tik Tak Toe Online (LAN / Internet) + Panel Administratori
// Node.js + ws — dhoma me kod 4-shifror, logjika në server, statistika, ban-IP

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_FILE = path.join(__dirname, 'data.json');

// ============================================================
//  🔐 ADMINISTRATORI — fjalëkalimi
//  Prioriteti: i ndryshuar nga paneli > ADMIN_PASSWORD (env) > i gjeneruar
// ============================================================
const ADMIN_FILE = path.join(__dirname, 'admin-config.json');

function saveAdminPassword(pwd, source) {
  try { fs.writeFileSync(ADMIN_FILE, JSON.stringify({ password: pwd, source: source || 'auto' })); } catch (e) {}
}
function loadAdminConfig() {
  try {
    if (fs.existsSync(ADMIN_FILE)) {
      const saved = JSON.parse(fs.readFileSync(ADMIN_FILE, 'utf8'));
      if (saved && saved.password) return { password: saved.password, source: saved.source || 'auto' };
    }
  } catch (e) {}
  return null;
}

let ADMIN_PASSWORD;
const savedAdmin = loadAdminConfig();
if (savedAdmin && savedAdmin.source === 'panel') {
  // Ndryshim i qëllimshëm nga paneli → ka përparësi
  ADMIN_PASSWORD = savedAdmin.password;
  console.log('🔐 Fjalëkalimi i admin-it: i ndryshuar nga paneli (i ruajtur).');
} else if (process.env.ADMIN_PASSWORD) {
  ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
  console.log('🔐 Fjalëkalimi i admin-it: nga ADMIN_PASSWORD (environment).');
} else if (savedAdmin) {
  ADMIN_PASSWORD = savedAdmin.password;
  console.log('🔐 Fjalëkalimi i admin-it (i gjeneruar më parë):', ADMIN_PASSWORD);
} else {
  ADMIN_PASSWORD = crypto.randomBytes(6).toString('base64url');
  saveAdminPassword(ADMIN_PASSWORD, 'auto');
  console.log('==============================================');
  console.log('⚠️  ADMIN_PASSWORD nuk është vendosur.');
  console.log('    FJALËKALIMI I ADMIN-IT:', ADMIN_PASSWORD);
  console.log('    Hyr te /admin me këtë, ose vendos ADMIN_PASSWORD te hosti.');
  console.log('==============================================');
}

const adminTokens = new Map(); // token -> skadenca
function createAdminToken() {
  const token = crypto.randomBytes(32).toString('base64url');
  adminTokens.set(token, Date.now() + 24 * 60 * 60 * 1000); // 24 orë
  return token;
}
function isValidToken(token) {
  const exp = adminTokens.get(token);
  if (!exp) return false;
  if (Date.now() > exp) { adminTokens.delete(token); return false; }
  return true;
}

// ============================================================
//  📊 STATISTIKAT + ruajtja në disk
// ============================================================
const stats = {
  startedAt: Date.now(),
  totalConnections: 0,
  totalGames: 0,      // raunde të përfunduara (fitore ose barazim)
  winsX: 0, winsO: 0, draws: 0,
  chatMessages: 0,
  uniqueIPs: {},      // ip -> { country, code, flag, connections, firstSeen, lastSeen, names[] }
  uniqueNames: [],    // emrat unikë të të gjithë lojtarëve që kanë luajtur
  playersLog: [],     // historik: çdo lojtar që është futur në një dhomë { name, ip, symbol, roomCode, time }
  gamesLog: [],       // historik: çdo lojë e përfunduar { time, roomCode, nameX, nameO, ipX, ipO, winner }
  bannedIPs: [],      // [{ ip, reason, bannedAt }]
};

// Regjistron një lojtar (emër + IP) kur hyn në një dhomë — si krijues ashtu edhe si bashkues
function recordPlayer(ip, name, symbol, roomCode) {
  if (!name) return;
  stats.playersLog.push({ name, ip, symbol, roomCode, time: Date.now() });
  if (stats.playersLog.length > 300) stats.playersLog.shift();
  if (!stats.uniqueNames.includes(name)) stats.uniqueNames.push(name);
  if (stats.uniqueNames.length > 500) stats.uniqueNames.shift();
}

// Regjistron një lojë të përfunduar me të gjitha detajet
function recordCompletedGame(room) {
  stats.gamesLog.push({
    time: Date.now(),
    roomCode: room.code,
    nameX: room.names.X,
    nameO: room.names.O,
    ipX: room.players.X ? (room.players.X.ip || '') : '',
    ipO: room.players.O ? (room.players.O.ip || '') : '',
    winner: room.result, // 'X' | 'O' | 'draw'
  });
  if (stats.gamesLog.length > 300) stats.gamesLog.shift();
}

function saveStats() {
  try { fs.writeFileSync(DATA_FILE, JSON.stringify(stats, null, 2)); } catch (e) {}
}
function loadStats() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const saved = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
      Object.assign(stats, saved);
    }
  } catch (e) {}
  stats.startedAt = Date.now(); // uptime-i rinis çdo sesion
}
loadStats();
setInterval(saveStats, 30000);
process.on('SIGTERM', () => { saveStats(); process.exit(0); });
process.on('SIGINT', () => { saveStats(); process.exit(0); });

// ============================================================
//  🌍 GJELOKACIONI i IP-ve (falas, pa çelës API)
// ============================================================
function isPrivateIP(ip) {
  return /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.|0\.0\.0\.0|::1$|localhost)/.test(ip);
}
async function geolocateIP(ip) {
  const info = stats.uniqueIPs[ip];
  if (!info || info.country) return; // tashmë e gjetur
  if (isPrivateIP(ip)) { info.country = 'Lokal'; info.code = 'LL'; info.flag = '🏠'; return; }
  if (typeof fetch !== 'function') return; // Node i vjetër pa fetch
  try {
    const res = await fetch(`https://ipwho.is/${encodeURIComponent(ip)}`);
    if (!res.ok) return;
    const data = await res.json();
    if (data.success) {
      info.country = data.country || 'Unknown';
      info.code = data.country_code || '';
      info.flag = (data.flag && data.flag.emoji) || '';
    } else {
      info.country = 'Unknown';
    }
    saveStats();
  } catch (e) { /* rrjeti dështoi — do provohet më vonë */ }
}

function getClientIP(request) {
  let ip = request.headers['x-forwarded-for'];
  if (ip) ip = ip.split(',')[0].trim();
  else ip = (request.socket && request.socket.remoteAddress) || '';
  return ip.replace(/^::ffff:/, '');
}

function trackConnection(ip) {
  stats.totalConnections++;
  if (!stats.uniqueIPs[ip]) {
    stats.uniqueIPs[ip] = { country: null, code: '', flag: '', connections: 0, firstSeen: Date.now(), lastSeen: Date.now(), names: [] };
  }
  const info = stats.uniqueIPs[ip];
  info.connections++;
  info.lastSeen = Date.now();
}

function recordPlayerName(ip, name) {
  const info = stats.uniqueIPs[ip];
  if (info && name && !info.names.includes(name)) {
    info.names.push(name);
    if (info.names.length > 10) info.names.shift();
  }
}

function isBanned(ip) { return stats.bannedIPs.some(b => b.ip === ip); }
function banIP(ip, reason) {
  if (!ip || isBanned(ip)) return;
  stats.bannedIPs.push({ ip, reason: String(reason || '').slice(0, 100), bannedAt: Date.now() });
  for (const client of wss.clients) {
    if (client.ip === ip) { send(client, { type: 'error', message: '⛔ Kjo adresë IP është e bllokuar.' }); client.close(); }
  }
  saveStats();
}
function unbanIP(ip) {
  stats.bannedIPs = stats.bannedIPs.filter(b => b.ip !== ip);
  saveStats();
}

// ============================================================
//  🎮 LOGJIKA E LOJËS (e pandryshuar)
// ============================================================
const WIN_LINES = [
  [0,1,2],[3,4,5],[6,7,8],
  [0,3,6],[1,4,7],[2,5,8],
  [0,4,8],[2,4,6]
];
const rooms = new Map();

function makeCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code;
  do { code = Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join(''); }
  while (rooms.has(code));
  return code;
}
function checkWin(board) {
  for (const line of WIN_LINES) {
    const [a, b, c] = line;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) return line;
  }
  return null;
}
// Sa kohë mbetet dhoma gjallë kur një lojtar shkëputet (minimizon, humb rrjetin)
const GRACE_MS = 3 * 60 * 1000; // 3 minuta
// ⏱️ Sa kohë ka çdo lojtar për një lëvizje
const TURN_MS = Math.max(3000, Number(process.env.TURN_SECONDS || 30) * 1000); // 30 sekonda si parazgjedhje
const MAX_MISSED = 2;           // 2 radhë të humbura rresht → humb raundin
function makeToken() { return crypto.randomBytes(16).toString('base64url'); }

function newRoom(code) {
  return {
    code, players: { X: null, O: null }, names: { X: 'Lojtari 1', O: 'Lojtari 2' },
    board: Array(9).fill(null), turn: 'X', starter: 'X', result: null, winLine: null,
    scores: { X: 0, O: 0, D: 0 },
    tokens: { X: null, O: null }, // çelësat për t'u rikthyer në të njëjtin vend
    graceTimer: null,             // afati kur njëri shkëputet përkohësisht
    turnTimer: null,              // ⏱️ afati i radhës aktuale
    turnEndsAt: 0,                // kur skadon radha (epoch ms)
    missed: { X: 0, O: 0 },       // radhë të humbura rresht
  };
}
function send(ws, obj) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj)); }
function broadcast(room, obj) { send(room.players.X, obj); send(room.players.O, obj); }
function statePayload(room) {
  // Dërgojmë kohën e mbetur (jo afatin absolut) → pa problem nga ora e telefonit
  const remaining = room.turnEndsAt ? Math.max(0, room.turnEndsAt - Date.now()) : null;
  return {
    type: 'state', board: room.board, turn: room.turn, result: room.result,
    winLine: room.winLine, scores: room.scores, names: room.names, code: room.code,
    turnRemaining: remaining, turnMs: TURN_MS, missed: room.missed,
  };
}
function opponentSymbol(sym) { return sym === 'X' ? 'O' : 'X'; }

// ---------- ⏱️ Ora e radhës ----------
function stopTurnTimer(room) {
  if (room.turnTimer) { clearTimeout(room.turnTimer); room.turnTimer = null; }
  room.turnEndsAt = 0;
}

function startTurnTimer(room) {
  stopTurnTimer(room);
  // Ora punon vetëm kur loja është aktive dhe të dy lojtarët janë lidhur
  const bothHere = room.players.X && room.players.X.readyState === 1 &&
                   room.players.O && room.players.O.readyState === 1;
  if (room.result || !bothHere) return;
  room.turnEndsAt = Date.now() + TURN_MS;
  room.turnTimer = setTimeout(() => onTurnTimeout(room), TURN_MS);
}

function onTurnTimeout(room) {
  room.turnTimer = null;
  room.turnEndsAt = 0;
  if (room.result) return;
  const late = room.turn;
  const other = opponentSymbol(late);
  room.missed[late]++;

  if (room.missed[late] >= MAX_MISSED) {
    // Humbi raundin sepse nuk luajti dy herë rresht
    room.result = other;
    room.winLine = null;
    room.scores[other]++;
    stats.totalGames++;
    if (other === 'X') stats.winsX++; else stats.winsO++;
    recordCompletedGame(room);
    broadcast(room, { type: 'turn_forfeit', symbol: late, name: room.names[late], winner: other, winnerName: room.names[other] });
    broadcast(room, statePayload(room));
    return;
  }

  // Radha kalon te kundërshtari
  room.turn = other;
  broadcast(room, { type: 'turn_timeout', symbol: late, name: room.names[late], missed: room.missed[late], max: MAX_MISSED });
  startTurnTimer(room);
  broadcast(room, statePayload(room));
}

// ============================================================
//  🌐 HTTP SERVER — skedarë statikë + API admin
// ============================================================
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/manifest+json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function serveFile(res, filePath) {
  fs.readFile(filePath, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('404 — Nuk u gjet'); return; }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream',
      'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
      'Pragma': 'no-cache', 'Expires': '0',
    });
    res.end(data);
  });
}
function json(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}
function readBody(req) {
  return new Promise((resolve) => {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 1e6) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(body || '{}')); } catch { resolve({}); } });
  });
}

function countryOf(ip) {
  const info = stats.uniqueIPs[ip];
  return info && info.country ? { country: info.country, flag: info.flag } : { country: '', flag: '' };
}

function buildOverview() {
  const activeRooms = [];
  let activePlayers = 0;
  for (const room of rooms.values()) {
    const px = room.players.X && room.players.X.readyState === 1;
    const po = room.players.O && room.players.O.readyState === 1;
    const count = (px ? 1 : 0) + (po ? 1 : 0);
    activePlayers += count;
    activeRooms.push({
      code: room.code, players: count, names: room.names,
      turn: room.turn, result: room.result, scores: room.scores,
      paused: !!room.graceTimer && count < 2, // pritet rikthimi i njërit
    });
  }
  const countries = {};
  for (const ip in stats.uniqueIPs) {
    const info = stats.uniqueIPs[ip];
    const c = info.country || 'Duke u ngarkuar…';
    if (!countries[c]) countries[c] = { country: c, code: info.code, flag: info.flag, players: 0, connections: 0 };
    countries[c].players++;
    countries[c].connections += info.connections;
  }
  // --- Lojtarët e agreguar sipas EMRIT (jo vetëm IP) ---
  const byName = {};
  for (const p of stats.playersLog) {
    if (!byName[p.name]) byName[p.name] = { name: p.name, ip: p.ip, games: 0, lastSeen: 0 };
    byName[p.name].games++;
    byName[p.name].ip = p.ip;
    if (p.time > byName[p.name].lastSeen) byName[p.name].lastSeen = p.time;
  }
  const players = Object.values(byName)
    .map(p => ({ ...p, ...countryOf(p.ip) }))
    .sort((a, b) => b.lastSeen - a.lastSeen)
    .slice(0, 100);

  // --- Lojërat e përfunduara (historik, më të rejat në krye) ---
  const games = stats.gamesLog
    .map(g => ({ ...g, countryX: countryOf(g.ipX).country, countryO: countryOf(g.ipO).country }))
    .slice(-100)
    .reverse();

  return {
    uptime: Date.now() - stats.startedAt,
    // LIVE
    activePlayers,
    activeRooms: activeRooms.length,
    rooms: activeRooms,
    // STATISTIKA TË PËRGJITHSHME
    totalConnections: stats.totalConnections,
    uniquePlayers: stats.uniqueNames.length,
    uniqueIPs: Object.keys(stats.uniqueIPs).length,
    totalGames: stats.totalGames,
    winsX: stats.winsX, winsO: stats.winsO, draws: stats.draws,
    chatMessages: stats.chatMessages,
    // HISTORIK
    countries: Object.values(countries).sort((a, b) => b.players - a.players),
    players,
    games,
    bannedIPs: stats.bannedIPs,
  };
}

async function handleAdminLogin(req, res) {
  const body = await readBody(req);
  if (body.password === ADMIN_PASSWORD) json(res, 200, { token: createAdminToken() });
  else json(res, 401, { error: 'Fjalëkalim i gabuar' });
}
async function handleAdminAPI(req, res, url) {
  const token = (req.headers['authorization'] || '').replace(/^Bearer\s+/i, '');
  if (!isValidToken(token)) { json(res, 401, { error: 'I paautorizuar' }); return; }
  if (url === '/admin/api/overview' && req.method === 'GET') return json(res, 200, buildOverview());
  if (url === '/admin/api/ban' && req.method === 'POST') { const b = await readBody(req); banIP(String(b.ip || '').trim(), b.reason); return json(res, 200, { ok: true }); }
  if (url === '/admin/api/unban' && req.method === 'POST') { const b = await readBody(req); unbanIP(String(b.ip || '').trim()); return json(res, 200, { ok: true }); }
  if (url === '/admin/api/change-password' && req.method === 'POST') return handleChangePassword(req, res, token);
  json(res, 404, { error: 'Not found' });
}

// Ndryshon fjalëkalimin e admin-it (kërkon token të vlefshëm) dhe e ruan atë
async function handleChangePassword(req, res, token) {
  const b = await readBody(req);
  const newPassword = String(b.newPassword || '').trim();
  if (newPassword.length < 4) { json(res, 400, { error: 'Fjalëkalimi duhet të ketë të paktën 4 karaktere' }); return; }
  ADMIN_PASSWORD = newPassword;
  saveAdminPassword(ADMIN_PASSWORD, 'panel');
  // Pastro sesionet e tjera (mbaj vetëm këtë sesion aktiv)
  for (const t of Array.from(adminTokens.keys())) {
    if (t !== token) adminTokens.delete(t);
  }
  json(res, 200, { ok: true });
}

const server = http.createServer(async (req, res) => {
  const url = req.url.split('?')[0];
  if (url === '/admin/api/login' && req.method === 'POST') return handleAdminLogin(req, res);
  if (url.startsWith('/admin/api/')) return handleAdminAPI(req, res, url);
  if (url === '/admin' || url === '/admin/') return serveFile(res, path.join(PUBLIC_DIR, 'admin.html'));

  let filePath = path.join(PUBLIC_DIR, url === '/' ? 'index.html' : url);
  if (!filePath.startsWith(PUBLIC_DIR)) { res.writeHead(403); res.end(); return; }
  serveFile(res, filePath);
});

// ============================================================
//  🔌 WEBSOCKET — lidhjet e lojtarëve + gjurmimi
// ============================================================
const wss = new WebSocketServer({ server });

wss.on('connection', (ws, request) => {
  const ip = getClientIP(request);
  ws.ip = ip;
  ws.room = null;
  ws.symbol = null;

  if (isBanned(ip)) {
    send(ws, { type: 'error', message: '⛔ Kjo adresë IP është e bllokuar.' });
    ws.close();
    return;
  }

  trackConnection(ip);
  geolocateIP(ip); // async, pa bllokuar

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }

    switch (msg.type) {
      case 'create': {
        if (ws.room) return;
        const code = makeCode();
        const room = newRoom(code);
        room.players.X = ws;
        room.names.X = String(msg.name || 'Lojtari 1').slice(0, 20);
        rooms.set(code, room);
        ws.room = room;
        ws.symbol = 'X';
        recordPlayerName(ip, room.names.X);
        recordPlayer(ip, room.names.X, 'X', code);
        room.tokens.X = makeToken();
        send(ws, { type: 'created', code, symbol: 'X', name: room.names.X, token: room.tokens.X });
        break;
      }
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
        recordPlayerName(ip, room.names.O);
        recordPlayer(ip, room.names.O, 'O', code);
        room.tokens.O = makeToken();
        startTurnTimer(room); // ⏱️ ora fillon kur mbërrin lojtari i dytë (para dërgimit)
        send(ws, { ...statePayload(room), type: 'joined', symbol: 'O', token: room.tokens.O });
        send(room.players.X, { type: 'opponent_joined', opponent: room.names.O });
        broadcast(room, statePayload(room));
        break;
      }
      case 'move': {
        const room = ws.room;
        if (!room || ws.symbol !== room.turn || room.result) return;
        const i = Number(msg.index);
        if (!Number.isInteger(i) || i < 0 || i > 8 || room.board[i]) return;
        room.board[i] = ws.symbol;
        room.missed[ws.symbol] = 0; // luajti → numëruesi i radhëve të humbura rinisë
        const winLine = checkWin(room.board);
        if (winLine) {
          room.result = ws.symbol;
          room.winLine = winLine;
          room.scores[ws.symbol]++;
          stats.totalGames++;
          if (ws.symbol === 'X') stats.winsX++; else stats.winsO++;
          recordCompletedGame(room);
          stopTurnTimer(room);
        } else if (room.board.every(c => c !== null)) {
          room.result = 'draw';
          room.scores.D++;
          stats.totalGames++;
          stats.draws++;
          recordCompletedGame(room);
          stopTurnTimer(room);
        } else {
          room.turn = opponentSymbol(ws.symbol);
          startTurnTimer(room); // ⏱️ rinis orën për kundërshtarin
        }
        broadcast(room, statePayload(room));
        break;
      }
      case 'restart': {
        const room = ws.room;
        if (!room || !room.result || !room.players.X || !room.players.O) return;
        room.starter = opponentSymbol(room.starter);
        room.board = Array(9).fill(null);
        room.turn = room.starter;
        room.result = null;
        room.winLine = null;
        room.missed = { X: 0, O: 0 };
        startTurnTimer(room);
        broadcast(room, { type: 'restarted', starter: room.starter });
        broadcast(room, statePayload(room));
        break;
      }
      case 'chat': {
        const room = ws.room;
        if (!room) return;
        const text = String(msg.text || '').trim().slice(0, 200);
        if (!text) return;
        stats.chatMessages++;
        broadcast(room, { type: 'chat', from: room.names[ws.symbol], symbol: ws.symbol, text });
        break;
      }
      case 'leave': { leaveRoom(ws, true); break; }

      // Rikthim në dhomë pas shkëputjes së përkohshme (minimizim etc.)
      case 'resume': {
        if (ws.room) return;
        const code = String(msg.code || '').trim().toUpperCase();
        const room = rooms.get(code);
        if (!room) { send(ws, { type: 'resume_failed', message: '❌ Dhoma nuk ekziston më.' }); return; }
        const sym = msg.symbol === 'O' ? 'O' : 'X';
        if (!msg.token || room.tokens[sym] !== msg.token) { send(ws, { type: 'resume_failed', message: '❌ Rikthimi dështoi.' }); return; }
        // Mbyll lidhjen e vjetër nëse ka mbetur hapur
        const old = room.players[sym];
        if (old && old !== ws && old.readyState === 1) { old.room = null; old.symbol = null; try { old.close(); } catch (e) {} }
        room.players[sym] = ws;
        ws.room = room;
        ws.symbol = sym;
        if (room.graceTimer) { clearTimeout(room.graceTimer); room.graceTimer = null; }
        startTurnTimer(room); // ⏱️ rinis orën (kishte ndalur kur ai u shkëput)
        send(ws, { ...statePayload(room), type: 'resumed', symbol: sym, token: msg.token, waiting: !(room.players.X && room.players.O) });
        const opp = room.players[opponentSymbol(sym)];
        if (opp) { send(opp, { type: 'opponent_resumed', name: room.names[sym] }); send(opp, statePayload(room)); }
        break;
      }
    }
  });

  ws.on('close', () => leaveRoom(ws, false));
});

function leaveRoom(ws, permanent = false) {
  const room = ws.room;
  if (!room) return;
  const sym = ws.symbol;
  ws.room = null;
  ws.symbol = null;
  if (room.players[sym] !== ws) return; // lidhje e vjetër, e zëvendësuar

  room.players[sym] = null;
  const opp = room.players[opponentSymbol(sym)];
  stopTurnTimer(room); // ⏱️ ora ndalon kur mbetet një lojtar

  // Dalje me dëshirë (butoni "Dil") → mbylle dhomën menjëherë
  if (permanent) {
    if (opp) send(opp, { type: 'opponent_left', name: room.names[sym] });
    if (room.graceTimer) clearTimeout(room.graceTimer);
    rooms.delete(room.code);
    return;
  }

  // Shkëputje e papritur (minimizoi, humbi rrjetin) → ruaj dhomën për GRACE_MS
  // Kjo vlen EDHE kur dhoma mbetet bosh: krijuesi shpesh minimizon për t'i dërguar linkun mikut.
  if (opp) {
    send(opp, { type: 'opponent_paused', name: room.names[sym], seconds: Math.floor(GRACE_MS / 1000) });
    send(opp, statePayload(room)); // ora shfaqet e ndalur
  }
  if (room.graceTimer) clearTimeout(room.graceTimer);
  room.graceTimer = setTimeout(() => {
    // Pas afatit: fshije vetëm nëse dhoma është ende e paplotë
    if (room.players.X && room.players.O) return;
    const other = room.players.X || room.players.O;
    if (other) send(other, { type: 'opponent_left', name: room.names[sym] });
    rooms.delete(room.code);
  }, GRACE_MS);
}

server.listen(PORT, '0.0.0.0', () => {
  console.log('==============================================');
  console.log('  🎮 Tik Tak Toe Online — serveri u nis!');
  console.log(`  ➜ Loja:        http://localhost:${PORT}`);
  console.log(`  ➜ Admin:       http://localhost:${PORT}/admin`);
  console.log('==============================================');
});
