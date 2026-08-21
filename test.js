// Test realist: lojtarët presin radhën e tyre bazuar në 'state'
const WebSocket = require('ws');
const URL = 'ws://localhost:3000';

const a = new WebSocket(URL); // do bëhet X
const b = new WebSocket(URL); // do bëhet O
let code = null;

// Plani: X luan 0,1,2 (fiton rreshtin e sipërm) — O luan 3,4
const plan = { X: [0, 1, 2], O: [3, 4] };
const played = { X: 0, O: 0 };

function tryMove(sym, ws) {
  const idx = plan[sym][played[sym]];
  if (idx === undefined) return;
  played[sym]++;
  ws.send(JSON.stringify({ type: 'move', index: idx }));
}

function handle(ws, sym) {
  ws.on('message', (raw) => {
    const m = JSON.parse(raw);
    console.log(`[msg ${sym}]`, m.type, m.message || '');
    if (m.type === 'created') {
      code = m.code;
      console.log(`[OK] Dhomë u krijua: ${code}`);
      b.send(JSON.stringify({ type: 'join', code, name: 'TestB' }));
    }
    if (m.type === 'joined') {
      console.log('[OK] B u bashkua në dhomë');
      // VERIFIKIM I RREGULLIMIT: mesazhi 'joined' duhet të ketë type='joined' dhe symbol='O'
      if (m.type !== 'joined' || m.symbol !== 'O') {
        console.log('TEST DËSHTOI ❌ — mesazhi joined është i gabuar:', JSON.stringify({ type: m.type, symbol: m.symbol }));
        process.exit(1);
      }
      console.log('[OK] Mesazhi joined ka type=joined dhe symbol=O ✅');
    }
    if (m.type === 'state') {
      if (m.result === 'X') {
        console.log('[OK] X fitoi — rezultati:', JSON.stringify(m.scores));
        console.log('TEST KALOI ✅');
        process.exit(0);
      }
      // Secili lojtar luan VETËM në radhën e tij (si në lojën reale)
      if (!m.result && m.turn === sym) tryMove(sym, ws);
    }
  });
}

handle(a, 'X');
handle(b, 'O');

let aOpen = false, bOpen = false;
function whenBothOpen() {
  if (aOpen && bOpen) a.send(JSON.stringify({ type: 'create', name: 'TestA' }));
}
a.on('open', () => { aOpen = true; whenBothOpen(); });
b.on('open', () => { bOpen = true; whenBothOpen(); });

setTimeout(() => { console.log('TEST DËSHTOI ❌ (timeout)'); process.exit(1); }, 6000);
