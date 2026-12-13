import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

/**
 * Gera build/icon.png (256x256) e build/icon.ico sem dependências externas.
 * Usado pelo electron-builder e pelo atalho do app.
 */

const SIZE = 256;

const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const typeBuffer = Buffer.from(type, 'ascii');
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function encodePng(rgba, width, height) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function mix(a, b, t) {
  return a + (b - a) * t;
}

function insideRoundRect(x, y, size, radius) {
  const r = radius;
  const cx = Math.max(r, Math.min(size - r, x));
  const cy = Math.max(r, Math.min(size - r, y));
  return (x - cx) ** 2 + (y - cy) ** 2 <= r ** 2;
}

function droplet(x, y) {
  // Círculo da gota + ponta superior.
  const dx = x - 128;
  const dy = y - 132;
  if (dx * dx + dy * dy <= 62 * 62) return true;
  if (y < 132) {
    const t = (132 - y) / 86;
    return Math.abs(dx) <= 62 * t * 0.92;
  }
  return false;
}

const rgba = Buffer.alloc(SIZE * SIZE * 4);
for (let y = 0; y < SIZE; y += 1) {
  for (let x = 0; x < SIZE; x += 1) {
    const index = (y * SIZE + x) * 4;
    if (!insideRoundRect(x, y, SIZE, 56)) {
      rgba[index + 3] = 0;
      continue;
    }
    const t = (x / SIZE + y / SIZE) / 2;
    let r = mix(14, 34, t);
    let g = mix(165, 211, t);
    let b = mix(233, 238, t);
    let a = 255;

    // Brilho diagonal sutil.
    const shine = Math.max(0, 1 - Math.hypot(x - 70, y - 60) / 180) * 26;
    r = Math.min(255, r + shine);
    g = Math.min(255, g + shine);
    b = Math.min(255, b + shine);

    if (droplet(x, y)) {
      r = 255;
      g = 255;
      b = 255;
    } else if (Math.hypot(x - 128, y - 140) < 30) {
      // Reflexo interno azul claro.
      r = mix(r, 14, 0.18);
      g = mix(g, 165, 0.18);
      b = mix(b, 233, 0.18);
    }

    rgba[index] = Math.round(r);
    rgba[index + 1] = Math.round(g);
    rgba[index + 2] = Math.round(b);
    rgba[index + 3] = a;
  }
}

const png = encodePng(rgba, SIZE, SIZE);

const icoHeader = Buffer.alloc(6);
icoHeader.writeUInt16LE(0, 0);
icoHeader.writeUInt16LE(1, 2);
icoHeader.writeUInt16LE(1, 4);

const entry = Buffer.alloc(16);
entry[0] = 0; // 256
entry[1] = 0; // 256
entry[2] = 0;
entry[3] = 0;
entry.writeUInt16LE(1, 4);
entry.writeUInt16LE(32, 6);
entry.writeUInt32LE(png.length, 8);
entry.writeUInt32LE(6 + 16, 12);

const ico = Buffer.concat([icoHeader, entry, png]);

const outPng = resolve(process.argv[2] ?? 'build/icon.png');
const outIco = resolve(process.argv[3] ?? 'build/icon.ico');
mkdirSync(dirname(outPng), { recursive: true });
mkdirSync(dirname(outIco), { recursive: true });
writeFileSync(outPng, png);
writeFileSync(outIco, ico);
console.log(`PNG: ${outPng} (${png.length} bytes)`);
console.log(`ICO: ${outIco} (${ico.length} bytes)`);
