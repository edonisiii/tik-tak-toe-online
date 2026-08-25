// Gjeneron ikonat PNG për PWA (192x192 dhe 512x512) — pa librari të jashtme
const zlib = require('zlib');
const fs = require('fs');
const path = require('path');

// ---------- CRC32 (i nevojshëm për PNG) ----------
let crcTable = null;
function crc32(buf) {
  if (!crcTable) {
    crcTable = [];
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      crcTable[n] = c >>> 0;
    }
  }
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) crc = crcTable[(crc ^ buf[i]) & 0xFF] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4); crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

const lerp = (a, b, t) => a + (b - a) * t;

function distToSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  let t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

// ---------- Dizajni i ikonës (koordinata normale 0..1) ----------
function pixel(u, v) {
  // 1) Maskë këndesh të rrumbullakosura
  const r = 0.20;
  const ix = Math.max(r, Math.min(1 - r, u));
  const iy = Math.max(r, Math.min(1 - r, v));
  const ddx = u - ix, ddy = v - iy;
  if (ddx * ddx + ddy * ddy > r * r) return [0, 0, 0, 0];

  // 2) Sfond gradient (errët, si loja)
  const t = (u + v) / 2;
  let R = lerp(26, 15, t), G = lerp(26, 52, t), B = lerp(46, 96, t);

  // 3) Rrjeta 3x3 (e bardhë)
  const B0 = 0.16, B1 = 0.84, cell = (B1 - B0) / 3, lw = 0.017;
  if (u >= B0 && u <= B1 && v >= B0 && v <= B1) {
    for (const g of [B0 + cell, B0 + 2 * cell]) {
      if (Math.abs(u - g) < lw || Math.abs(v - g) < lw) { R = 240; G = 240; B = 245; }
    }
  }

  // 4) X në kutinë lart-majtas (e kuqe)
  {
    const x0 = B0, x1 = B0 + cell, y0 = B0, y1 = B0 + cell, p = 0.052, xt = 0.026;
    if (u >= x0 && u <= x1 && v >= y0 && v <= y1) {
      const d1 = distToSeg(u, v, x0 + p, y0 + p, x1 - p, y1 - p);
      const d2 = distToSeg(u, v, x1 - p, y0 + p, x0 + p, y1 - p);
      if (Math.min(d1, d2) < xt) { R = 233; G = 69; B = 96; }
    }
  }

  // 5) O në kutinë e mesit (jeshile)
  {
    const cx = B0 + 1.5 * cell, cy = B0 + 1.5 * cell, Rad = cell * 0.30, ot = 0.027;
    if (Math.abs(Math.hypot(u - cx, v - cy) - Rad) < ot) { R = 78; G = 204; B = 163; }
  }

  return [Math.round(R), Math.round(G), Math.round(B), 255];
}

// ---------- Ndërtimi i PNG me supersampling (anti-aliasing) ----------
function makePNG(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const ss = [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]];
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0; // filter: none
    for (let x = 0; x < size; x++) {
      let R = 0, G = 0, B = 0, A = 0;
      for (const [sx, sy] of ss) {
        const [r, g, b, a] = pixel((x + sx) / size, (y + sy) / size);
        R += r; G += g; B += b; A += a;
      }
      const off = y * (size * 4 + 1) + 1 + x * 4;
      raw[off] = R >> 2; raw[off + 1] = G >> 2; raw[off + 2] = B >> 2; raw[off + 3] = A >> 2;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8-bit, RGBA
  const sig = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const outDir = path.join(__dirname, 'public');
for (const size of [192, 512]) {
  const file = path.join(outDir, `icon-${size}.png`);
  fs.writeFileSync(file, makePNG(size));
  console.log(`[OK] U krijua ${file} (${size}x${size})`);
}
console.log('Ikonat u gjeneruan!');
