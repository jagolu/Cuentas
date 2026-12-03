// Genera los iconos PNG de la PWA en public/ sin dependencias externas.
// Uso: node scripts/generar-iconos.mjs
// El diseño (tres barras ascendentes sobre fondo verde) coincide con public/favicon.svg.
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const BG = [0x1f, 0x6f, 0x5c];
const FG = [0xff, 0xff, 0xff];

// Barras en coordenadas unitarias [0,1]: x, ancho, alto, base común.
const BASE = 0.73;
const BARS = [
  { x: 0.25, w: 0.12, h: 0.22 },
  { x: 0.44, w: 0.12, h: 0.34 },
  { x: 0.63, w: 0.12, h: 0.46 },
];
const BAR_RADIUS = 0.03;

function inRoundRect(px, py, x0, y0, x1, y1, r) {
  if (px < x0 || px > x1 || py < y0 || py > y1) return false;
  const cx = Math.min(Math.max(px, x0 + r), x1 - r);
  const cy = Math.min(Math.max(py, y0 + r), y1 - r);
  return (px - cx) ** 2 + (py - cy) ** 2 <= r * r;
}

/** Devuelve [r,g,b,a] para un punto unitario. */
function sample(u, v, { maskable }) {
  // Fondo: cuadrado redondeado (icono normal) o a sangre (maskable / apple).
  const bgRadius = maskable ? 0 : 0.2;
  if (!inRoundRect(u, v, 0, 0, 1, 1, bgRadius)) return [0, 0, 0, 0];
  // En maskable el contenido se reduce al 80 % para quedar en la zona segura.
  const s = maskable ? 0.8 : 1;
  const x = (u - 0.5) / s + 0.5;
  const y = (v - 0.5) / s + 0.5;
  for (const b of BARS) {
    if (inRoundRect(x, y, b.x, BASE - b.h, b.x + b.w, BASE, BAR_RADIUS)) return [...FG, 255];
  }
  return [...BG, 255];
}

function render(size, opts) {
  const SS = 4; // supermuestreo para suavizar bordes
  const raw = Buffer.alloc(size * (size * 4 + 1));
  let o = 0;
  for (let py = 0; py < size; py++) {
    raw[o++] = 0; // filtro "none"
    for (let px = 0; px < size; px++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const c = sample((px + (sx + 0.5) / SS) / size, (py + (sy + 0.5) / SS) / size, opts);
          r += c[0] * c[3];
          g += c[1] * c[3];
          b += c[2] * c[3];
          a += c[3];
        }
      }
      const n = SS * SS;
      raw[o++] = a ? Math.round(r / a) : 0;
      raw[o++] = a ? Math.round(g / a) : 0;
      raw[o++] = a ? Math.round(b / a) : 0;
      raw[o++] = Math.round(a / n);
    }
  }
  return encodePng(size, raw);
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function encodePng(size, raw) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bits por canal
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const out = [
  ['public/pwa-192x192.png', 192, { maskable: false }],
  ['public/pwa-512x512.png', 512, { maskable: false }],
  ['public/maskable-512x512.png', 512, { maskable: true }],
  ['public/apple-touch-icon.png', 180, { maskable: true }],
];
for (const [file, size, opts] of out) {
  writeFileSync(file, render(size, opts));
  console.log(`✓ ${file}`);
}
