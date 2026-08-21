# 🎮 Tik Tak Toe Online (Shqip)

Lojë Tik Tak Toe online për dy lojtarë — me dhoma private (kod 4-shkronjësh), bisedë në kohë reale dhe emoji ngacmimi. Ndërtuar me Node.js + WebSocket (`ws`).

## 💻 Ekzekutimi lokal (në kompjuterin tënd)

Kërkon [Node.js](https://nodejs.org) version 18 ose më të ri.

```bash
cd tik-tak-toe-online
npm install
npm start
```

Pastaj hap shfletuesin te **http://localhost:3000**.

Për të luajtur në rrjet lokal (LAN), lojtarët e tjerë hapin `http://<IP-i-kompjuterit>:3000`
(p.sh. `http://192.168.10.35:3000`). Nëse nuk lidhen, lejo portën 3000 në Windows Firewall.

## 🌍 Publikimi në internet (falas, me Render)

1. Krijo llogari në [GitHub](https://github.com) dhe ngarko kodin në një repository.
2. Krijo llogari në [Render.com](https://render.com) (lidhu me GitHub).
3. Kliko **New → Web Service** dhe zgjidh repository-n e lojës.
4. Vendos:
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Instance Type:** Free
5. Kliko **Deploy**. Pas 1–2 minutash merr një adresë publike si
   `https://emri-i-lojes.onrender.com` — ndaje me miqtë!

> Shënim: plani falas i Render e vendos serverin në gjumë pas ~15 minutash pa aktivitet;
> kërkesa e parë pas gjumit zgjat pak më gjatë, pastaj loja punon normalisht.

Alternativa të tjera: Railway, Koyeb, Glitch, Fly.io — të gjitha e mbështesin WebSocket.

## 📁 Struktura

- `server.js` — serveri HTTP + WebSocket (dhoma, lojtarë, bisedë, logjikë autoritative)
- `public/index.html` — faqja e lojës (lobby, tabela, biseda, emoji-të)
- `test.js` / `test-chat.js` — teste automatike

## 🧪 Testet

```bash
node test.js        # test i lojës (dy lojtarë, fitore e X)
node test-chat.js   # test i bisedës
```
