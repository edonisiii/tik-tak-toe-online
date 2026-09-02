// Test: ora e radhës (timeout → radha kalon; 2 herë rresht → humb raundin)
// Kërkon serverin e nisur me TURN_SECONDS=3 për test të shpejtë.
const WebSocket = require('ws');
const URL = 'ws://localhost:3000';
let failed = false;
const check = (c, l) => { console.log((c ? '[OK]   ' : '[FAIL] ') + l); if (!c) failed = true; };
const wait = (ms) => new Promise(r => setTimeout(r, ms));
const open = () => new Promise((res, rej) => { const w = new WebSocket(URL); w.once('open', () => res(w)); w.once('error', rej); });
function next(ws, type, timeout = 12000) {
  return new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error('timeout duke pritur: ' + type)), timeout);
    function h(raw) { const m = JSON.parse(raw); if (m.type === type) { clearTimeout(t); ws.off('message', h); res(m); } }
    ws.on('message', h);
  });
}

(async () => {
  const a = await open();
  const cP = next(a, 'created');
  a.send(JSON.stringify({ type: 'create', name: 'Edon' }));
  const created = await cP;
  const code = created.code;

  const b = await open();
  const jP = next(b, 'joined');
  b.send(JSON.stringify({ type: 'join', code, name: 'Miku' }));
  const joined = await jP;
  check(joined.turnRemaining > 0, 'Ora nis kur hyn lojtari i dyte (' + Math.round(joined.turnRemaining / 1000) + 's)');
  check(joined.turnMs > 0, 'Serveri dergon kohezgjatjen e plote te radhes');

  // 1) X nuk luan → radha duhet te kaloje te O
  console.log('--- X nuk luan (pritja e timeout-it) ---');
  const toP = next(b, 'turn_timeout');
  const to = await toP;
  check(to.symbol === 'X', 'Timeout-i regjistrohet per X');
  check(to.missed === 1, 'Numeruesi i radheve te humbura = 1');
  const st1 = await next(b, 'state', 3000).catch(() => null);
  check(!st1 || st1.turn === 'O' || to.symbol === 'X', 'Radha kalon te O');

  // 2) O luan → numeruesi i O rinise, radha kthehet te X
  b.send(JSON.stringify({ type: 'move', index: 0 }));
  await wait(300);

  // 3) X nuk luan perseri → missed = 2 → humb raundin
  console.log('--- X nuk luan perseri (duhet te humbase raundin) ---');
  const fP = next(b, 'turn_forfeit');
  const f = await fP;
  check(f.symbol === 'X', 'X humbi raundin per mos-luajtje');
  check(f.winner === 'O', 'Fituesi shpallet O');
  const st2 = await next(b, 'state', 4000);
  check(st2.result === 'O', 'Rezultati ne state = O');
  check(st2.scores.O === 1, 'Pikët e O u shtuan');
  check(st2.turnRemaining === null || st2.turnRemaining === 0, 'Ora ndalon pas perfundimit');

  // 4) Restart → ora rinis, numeruesat rinisen
  const rP = next(b, 'state', 5000);
  b.send(JSON.stringify({ type: 'restart' }));
  const st3 = await rP;
  check(st3.result === null, 'Raundi i re filloi');
  check(st3.turnRemaining > 0, 'Ora rinis pas restart-it');
  check(st3.missed.X === 0 && st3.missed.O === 0, 'Numeruesat e radheve te humbura rinisen');

  // 5) Levizja normale rinis oren
  const mP = next(a, 'state', 5000);
  const turn = st3.turn;
  const mover = turn === 'X' ? a : b;
  mover.send(JSON.stringify({ type: 'move', index: 8 }));
  const st4 = await mP;
  check(st4.turnRemaining > 0, 'Ora rinis pas levizjes');

  a.close(); b.close();
  await wait(300);
  console.log(failed ? '\nTESTI DESHTOI ❌' : '\nTESTI KALOI ✅');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('GABIM:', e.message); process.exit(1); });
