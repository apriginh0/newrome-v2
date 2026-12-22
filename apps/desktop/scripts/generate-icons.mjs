import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const assetsDir = path.resolve(__dirname, "..", "assets");

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodeRgbaPng(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter None
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", compressed),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function renderBrandIcon(size) {
  const buf = Buffer.alloc(size * size * 4);
  const margin = size * 0.06;
  const radius = size * 0.22;
  const innerMin = margin;
  const innerMax = size - margin;

  // Helper for rounded-rect SDF
  function insideRoundedRect(x, y) {
    const cx = Math.max(innerMin + radius, Math.min(innerMax - radius, x));
    const cy = Math.max(innerMin + radius, Math.min(innerMax - radius, y));
    const dx = x - cx;
    const dy = y - cy;
    const dist = Math.hypot(dx, dy);
    return radius - dist;
  }

  // Helper for geometric "N" monogram + corner spark
  function isMonogram(nx, ny) {
    // Left pillar: x in [0.26, 0.37], y in [0.25, 0.75]
    if (nx >= 0.26 && nx <= 0.37 && ny >= 0.25 && ny <= 0.75) return true;
    // Right pillar: x in [0.63, 0.74], y in [0.25, 0.75]
    if (nx >= 0.63 && nx <= 0.74 && ny >= 0.25 && ny <= 0.75) return true;
    // Diagonal connecting top-left of N to bottom-right of N
    if (nx >= 0.29 && nx <= 0.71 && ny >= 0.25 && ny <= 0.75) {
      const diagY = 0.25 + ((nx - 0.31) / 0.38) * 0.5;
      if (Math.abs(ny - diagY) <= 0.065) return true;
    }
    return false;
  }

  function isSpark(nx, ny) {
    // Small diamond accent at top-right (0.77, 0.22)
    return Math.abs(nx - 0.77) + Math.abs(ny - 0.21) <= 0.055;
  }

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const sdf = insideRoundedRect(x + 0.5, y + 0.5);
      if (sdf <= -0.5) {
        buf[idx + 3] = 0;
        continue;
      }

      const alpha = Math.max(0, Math.min(1, sdf + 0.5));
      const nx = (x + 0.5) / size;
      const ny = (y + 0.5) / size;

      // Indigo gradient (#6366f1 top-left -> #3730a3 bottom-right)
      const t = nx * 0.45 + ny * 0.55;
      let r = Math.round(99 + (55 - 99) * t);
      let g = Math.round(102 + (48 - 102) * t);
      let b = Math.round(241 + (163 - 241) * t);

      if (isMonogram(nx, ny)) {
        r = 255;
        g = 255;
        b = 255;
      } else if (isSpark(nx, ny)) {
        // Warm amber-gold spark (#fbbf24)
        r = 251;
        g = 191;
        b = 36;
      }

      buf[idx] = r;
      buf[idx + 1] = g;
      buf[idx + 2] = b;
      buf[idx + 3] = Math.round(alpha * 255);
    }
  }

  return encodeRgbaPng(size, size, buf);
}

fs.mkdirSync(assetsDir, { recursive: true });
fs.writeFileSync(path.join(assetsDir, "icon.png"), renderBrandIcon(512));
fs.writeFileSync(path.join(assetsDir, "tray-icon.png"), renderBrandIcon(24));
process.stdout.write("Generated 512x512 icon.png and 24x24 tray-icon.png\n");
