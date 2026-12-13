import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

/**
 * Gera os assets nativos do Android sem dependências externas:
 * - ícone de notificação monocromático (ic_stat_hidrate)
 * - ícones de launcher (legado + foreground adaptativo)
 * - splash screens nas densidades do Capacitor
 *
 * Uso: node scripts/generate-android-assets.mjs
 */

const resRoot = resolve('android/app/src/main/res');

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
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 6 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function mix(a, b, t) {
  return a + (b - a) * t;
}

function insideRoundRect(x, y, size, radius) {
  const cx = Math.max(radius, Math.min(size - radius, x));
  const cy = Math.max(radius, Math.min(size - radius, y));
  return (x - cx) ** 2 + (y - cy) ** 2 <= radius ** 2;
}

/** Gota estilizada: círculo inferior + ponta superior. */
function droplet(x, y, cx, cy, radius) {
  const dx = x - cx;
  const dy = y - cy;
  if (dx * dx + dy * dy <= radius * radius) return true;
  if (y < cy) {
    const t = (cy - y) / (radius * 1.45);
    return Math.abs(dx) <= radius * t * 0.92;
  }
  return false;
}

function brandGradient(x, y, width, height) {
  const t = (x / width + y / height) / 2;
  return {
    r: mix(14, 34, t),
    g: mix(165, 211, t),
    b: mix(233, 238, t),
  };
}

/** Ícone completo com fundo arredondado azul e gota branca. */
function launcherIcon(size, round) {
  const rgba = Buffer.alloc(size * size * 4);
  const radius = round ? size / 2 : size * 0.22;
  const cx = size / 2;
  const cy = size * 0.52;
  const dropRadius = size * 0.26;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const index = (y * size + x) * 4;
      if (!insideRoundRect(x, y, size, radius)) {
        rgba[index + 3] = 0;
        continue;
      }
      const color = brandGradient(x, y, size, size);
      if (droplet(x, y, cx, cy, dropRadius)) {
        rgba[index] = 255;
        rgba[index + 1] = 255;
        rgba[index + 2] = 255;
      } else {
        rgba[index] = Math.round(color.r);
        rgba[index + 1] = Math.round(color.g);
        rgba[index + 2] = Math.round(color.b);
      }
      rgba[index + 3] = 255;
    }
  }
  return encodePng(rgba, size, size);
}

/** Foreground adaptativo: gota branca centralizada em fundo transparente. */
function adaptiveForeground(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const cx = size / 2;
  const cy = size * 0.54;
  const dropRadius = size * 0.2;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const index = (y * size + x) * 4;
      if (droplet(x, y, cx, cy, dropRadius)) {
        rgba[index] = 255;
        rgba[index + 1] = 255;
        rgba[index + 2] = 255;
        rgba[index + 3] = 255;
      } else {
        rgba[index + 3] = 0;
      }
    }
  }
  return encodePng(rgba, size, size);
}

/** Ícone monocromático de notificação (branco + alpha). */
function notificationIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const cx = size / 2;
  const cy = size * 0.53;
  const dropRadius = size * 0.3;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const index = (y * size + x) * 4;
      if (droplet(x, y, cx, cy, dropRadius)) {
        rgba[index] = 255;
        rgba[index + 1] = 255;
        rgba[index + 2] = 255;
        rgba[index + 3] = 255;
      } else {
        rgba[index + 3] = 0;
      }
    }
  }
  return encodePng(rgba, size, size);
}

/** Splash: gradiente da marca com gota centralizada. */
function splash(width, height) {
  const rgba = Buffer.alloc(width * height * 4);
  const cx = width / 2;
  const cy = height / 2;
  const dropRadius = Math.min(width, height) * 0.13;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = (y * width + x) * 4;
      const color = brandGradient(x, y, width, height);
      if (droplet(x, y, cx, cy, dropRadius)) {
        rgba[index] = 255;
        rgba[index + 1] = 255;
        rgba[index + 2] = 255;
      } else {
        rgba[index] = Math.round(color.r);
        rgba[index + 1] = Math.round(color.g);
        rgba[index + 2] = Math.round(color.b);
      }
      rgba[index + 3] = 255;
    }
  }
  return encodePng(rgba, width, height);
}

function write(relativePath, buffer) {
  const target = resolve(resRoot, relativePath);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, buffer);
  console.log(`${relativePath} (${buffer.length} bytes)`);
}

const mipmaps = [
  { dir: 'mipmap-mdpi', legacy: 48, foreground: 108 },
  { dir: 'mipmap-hdpi', legacy: 72, foreground: 162 },
  { dir: 'mipmap-xhdpi', legacy: 96, foreground: 216 },
  { dir: 'mipmap-xxhdpi', legacy: 144, foreground: 324 },
  { dir: 'mipmap-xxxhdpi', legacy: 192, foreground: 432 },
];

for (const { dir, legacy, foreground } of mipmaps) {
  write(`${dir}/ic_launcher.png`, launcherIcon(legacy, false));
  write(`${dir}/ic_launcher_round.png`, launcherIcon(legacy, true));
  write(`${dir}/ic_launcher_foreground.png`, adaptiveForeground(foreground));
}

write('drawable/ic_stat_hidrate.png', notificationIcon(96));

const splashes = [
  ['drawable/splash.png', 480, 320],
  ['drawable-land-mdpi/splash.png', 480, 320],
  ['drawable-land-hdpi/splash.png', 800, 480],
  ['drawable-land-xhdpi/splash.png', 1280, 720],
  ['drawable-land-xxhdpi/splash.png', 1600, 960],
  ['drawable-land-xxxhdpi/splash.png', 1920, 1280],
  ['drawable-port-mdpi/splash.png', 320, 480],
  ['drawable-port-hdpi/splash.png', 480, 800],
  ['drawable-port-xhdpi/splash.png', 720, 1280],
  ['drawable-port-xxhdpi/splash.png', 960, 1600],
  ['drawable-port-xxxhdpi/splash.png', 1280, 1920],
];

for (const [path, width, height] of splashes) {
  write(path, splash(width, height));
}

// Cor de fundo do ícone adaptativo.
const backgroundPath = resolve(resRoot, 'values/ic_launcher_background.xml');
mkdirSync(dirname(backgroundPath), { recursive: true });
writeFileSync(
  backgroundPath,
  `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#0EA5E9</color>
</resources>
`,
);
console.log('values/ic_launcher_background.xml atualizado (#0EA5E9)');
