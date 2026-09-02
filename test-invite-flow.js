// Test: skenari i sakte i userit — krijon dhome, minimizon per te derguar linkun, kthehet
const WebSocket = require('ws');
const URL = 'ws://localhost:3000';
let failed = false;
const check = (c, l) => { console.log((c ? '[OK]   ' : '[FAIL] ') + l); if (!c) failed = true; };
const wait = (ms) => new Promise(r => setTimeout(r, ms));
const open = () => new Promise((res, rej) => { const w = new WebSocket(URL); w.once('open', () => res(w)); w.once('error', rej); });
function next(ws, type, timeout = 6000) {
  return new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error('timeout: ' + type)), timeout);
    function h(raw) { const m = JSON.parse(raw); if (m.type === type) { clearTimeout(t); ws.off('message', h); res(m); } }
    ws.on('message', h);
  });
}

(async () => {
  // 1) Edoni krijon dhomen dhe merr linkun
  const a = await open();
  const cP = next(a, 'created');
  a.send(JSON.stringify({ type: 'create', name: 'Edon' }));
  const created = await cP;
  const code = created.code;
  console.log('--- Dhoma u krijua: ' + code + ' (Edoni po pret) ---');

  // 2) Edoni hap Viberin → faqja minimizohet, lidhja bie
  console.log('--- Edoni hap Viberin (lidhja bie) ---');
  a.terminate();
  await wait(2500); // sa duhet per te derguar mesazhin

  // 3) Edoni kthehet ne loje → resume
  const a2 = await open();
  const rP = next(a2, 'resumed');
  a2.send(JSON.stringify({ type: 'resume', code, symbol: 'X', token: created.token }));
  const r = await rP;
  check(r.code === code, 'Dhoma ' + code + ' EDHE ekziston pas kthimit (nuk u mbyll!)');
  check(r.waiting === true, 'Edoni kthehet ne ekranin e pritjes (miku s\'ka ardhur ende)');

  // 4) Miku hyn me linkun e derguar
  const b = await open();
  const jP = next(b, 'joined');
  const oppP = next(a2, 'opponent_joined');
  b.send(JSON.stringify({ type: 'join', code, name: 'Miku' }));
  const j = await jP;
  check(j.code === code, 'Miku u bashkua me sukses me linkun e derguar');
  await oppP;
  check(true, 'Edoni informohet se miku hyri — loja fillon');

  a2.close(); b.close();
  await wait(300);
  console.log(failed ? '\nTESTI DESHTOI ❌' : '\nTESTI KALOI ✅');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('GABIM:', e.message); process.exit(1); });
