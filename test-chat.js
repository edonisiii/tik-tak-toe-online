// Test i bisedës: dy lojtarë bashkohen dhe shkëmbejnë mesazhe
const WebSocket = require('ws');
const URL = 'ws://localhost:3000';

const a = new WebSocket(URL);
const b = new WebSocket(URL);
let code = null;
let aOpen = false, bOpen = false;

function whenBothOpen() {
  if (aOpen && bOpen) a.send(JSON.stringify({ type: 'create', name: 'Arben' }));
}

a.on('open', () => { aOpen = true; whenBothOpen(); });
b.on('open', () => { bOpen = true; whenBothOpen(); });

a.on('message', (raw) => {
  const m = JSON.parse(raw);
  if (m.type === 'created') {
    code = m.code;
    console.log(`[OK] Dhomë u krijua: ${code}`);
    b.send(JSON.stringify({ type: 'join', code, name: 'Besa' }));
  }
  if (m.type === 'chat') {
    console.log(`[OK] A mori bisedën nga ${m.from}: "${m.text}"`);
    if (m.text === 'Përshëndetje! 😂') {
      console.log('TEST BISEDA KALOI ✅');
      process.exit(0);
    }
  }
});

b.on('message', (raw) => {
  const m = JSON.parse(raw);
  if (m.type === 'joined') {
    console.log('[OK] B u bashkua — tani dërgon bisedë');
    b.send(JSON.stringify({ type: 'chat', text: 'Përshëndetje! 😂' }));
  }
});

setTimeout(() => { console.log('TEST DËSHTOI ❌ (timeout)'); process.exit(1); }, 5000);
