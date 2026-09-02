// Test: rikthimi në dhomë pas shkëputjes së përkohshme (minimizim)
const WebSocket = require('ws');
const URL = 'ws://localhost:3000';

const log = (...a) => console.log(...a);
let failed = false;
function check(cond, label) {
  log((cond ? '[OK]   ' : '[FAIL] ') + label);
  if (!cond) failed = true;
}
const wait = (ms) => new Promise(r => setTimeout(r, ms));
function open(url) {
  return new Promise((res, rej) => {
    const ws = new WebSocket(url);
    ws.once('open', () => res(ws));
    ws.once('error', rej);
  });
}
function next(ws, type, timeout = 5000) {
  return new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error('timeout duke pritur ' + type)), timeout);
    function h(raw) {
      const m = JSON.parse(raw);
      if (m.type === type) { clearTimeout(t); ws.off('message', h); res(m); }
    }
    ws.on('message', h);
  });
}

(async () => {
  // 1) X krijon dhomën
  const a = await open(URL);
  const createdP = next(a, 'created');
  a.send(JSON.stringify({ type: 'create', name: 'Edon' }));
  const created = await createdP;
  check(!!created.token, 'X marr token per rikthim');
  const code = created.code;

  // 2) O bashkohet
  const b = await open(URL);
  const joinedP = next(b, 'joined');
  const pausedP = next(b, 'opponent_paused', 8000);
  b.send(JSON.stringify({ type: 'join', code, name: 'Miku' }));
  const joined = await joinedP;
  check(!!joined.token, 'O marr token per rikthim');

  // 3) X luan një lëvizje (që të kemi tabelë me përmbajtje)
  a.send(JSON.stringify({ type: 'move', index: 4 }));
  await wait(200);

  // 4) X "minimizon" → lidhja bie pa dëshirë
  log('--- X shkeputet pa dashje (si minimizim) ---');
  a.terminate();

  // 5) O duhet të marrë opponent_paused, JO opponent_left
  const paused = await pausedP;
  check(paused.type === 'opponent_paused', 'O informohet se X u shkeput perkohesisht (dhoma NUK u mbyll)');

  // 6) X kthehet me resume
  await wait(500);
  const a2 = await open(URL);
  const resumedP = next(a2, 'resumed');
  const oppResumedP = next(b, 'opponent_resumed', 5000);
  a2.send(JSON.stringify({ type: 'resume', code, symbol: 'X', token: created.token }));
  const resumed = await resumedP;
  check(resumed.code === code, 'X u rikthye ne te njejten dhome ' + code);
  check(resumed.board[4] === 'X', 'Tabela u ruajt (levizja e X ne qendren mbeti)');
  check(resumed.waiting === false, 'Loja vazhdon (dy lojtare brenda)');
  const oppResumed = await oppResumedP;
  check(oppResumed.type === 'opponent_resumed', 'O informohet se X u rikthye');

  // 7) Loja vazhdon normalisht
  const stateP = next(b, 'state');
  b.send(JSON.stringify({ type: 'move', index: 0 }));
  const st = await stateP;
  check(st.board[0] === 'O' && st.board[4] === 'X', 'Levizjet vazhdojne pas rikthimit');

  // 8) Token i gabuar duhet refuzohet
  const c = await open(URL);
  const failP = next(c, 'resume_failed');
  c.send(JSON.stringify({ type: 'resume', code, symbol: 'O', token: 'token-i-gabuar' }));
  const f = await failP;
  check(f.type === 'resume_failed', 'Token i gabuar refuzohet (siguri)');

  a2.close(); b.close(); c.close();
  await wait(300);
  log(failed ? '\nTESTI DESHTOI ❌' : '\nTESTI KALOI ✅');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('GABIM:', e.message); process.exit(1); });
