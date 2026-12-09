// Minimal pure-JS PNG encoder (RGBA, 8-bit) plus a tiny 3x5 bitmap font for placeholder labels.
import { deflateSync } from 'node:zlib';

const crcTable = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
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

/** A mutable RGBA canvas. */
export function createImage(w, h) {
  return { w, h, data: new Uint8Array(w * h * 4) };
}
export function setPixel(img, x, y, [r, g, b, a = 255]) {
  if (x < 0 || y < 0 || x >= img.w || y >= img.h) return;
  const i = (y * img.w + x) * 4;
  img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = b; img.data[i + 3] = a;
}
export function fillRect(img, x, y, w, h, color) {
  for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) setPixel(img, xx, yy, color);
}
export function strokeRect(img, x, y, w, h, color) {
  fillRect(img, x, y, w, 1, color);
  fillRect(img, x, y + h - 1, w, 1, color);
  fillRect(img, x, y, 1, h, color);
  fillRect(img, x + w - 1, y, 1, h, color);
}

export function encodePNG(img) {
  const raw = Buffer.alloc((img.w * 4 + 1) * img.h);
  for (let y = 0; y < img.h; y++) {
    raw[y * (img.w * 4 + 1)] = 0; // filter: none
    Buffer.from(img.data.buffer, y * img.w * 4, img.w * 4).copy(raw, y * (img.w * 4 + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(img.w, 0);
  ihdr.writeUInt32BE(img.h, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// 3x5 font, one int per row (3 bits). Lowercase letters, digits, underscore.
const FONT = {
  a: [2,5,7,5,5], b: [6,5,6,5,6], c: [3,4,4,4,3], d: [6,5,5,5,6], e: [7,4,6,4,7], f: [7,4,6,4,4],
  g: [3,4,5,5,3], h: [5,5,7,5,5], i: [7,2,2,2,7], j: [1,1,1,5,2], k: [5,5,6,5,5], l: [4,4,4,4,7],
  m: [5,7,7,5,5], n: [6,5,5,5,5], o: [2,5,5,5,2], p: [6,5,6,4,4], q: [2,5,5,7,3], r: [6,5,6,5,5],
  s: [3,4,2,1,6], t: [7,2,2,2,2], u: [5,5,5,5,7], v: [5,5,5,5,2], w: [5,5,7,7,5], x: [5,5,2,5,5],
  y: [5,5,2,2,2], z: [7,1,2,4,7],
  0: [7,5,5,5,7], 1: [2,6,2,2,7], 2: [6,1,2,4,7], 3: [6,1,2,1,6], 4: [5,5,7,1,1],
  5: [7,4,6,1,6], 6: [3,4,7,5,7], 7: [7,1,2,2,2], 8: [7,5,7,5,7], 9: [7,5,7,1,6],
  _: [0,0,0,0,7], ' ': [0,0,0,0,0],
};

/** Draws text with the 3x5 font at an integer scale, wrapped to maxWidth. Returns lines drawn. */
export function drawText(img, text, x, y, scale, color, maxWidth) {
  const adv = 4 * scale;
  const perLine = Math.max(1, Math.floor(maxWidth / adv));
  const lines = [];
  for (let i = 0; i < text.length; i += perLine) lines.push(text.slice(i, i + perLine));
  lines.forEach((line, li) => {
    [...line.toLowerCase()].forEach((ch, ci) => {
      const g = FONT[ch] ?? FONT._;
      for (let r = 0; r < 5; r++)
        for (let c = 0; c < 3; c++)
          if (g[r] & (4 >> c)) fillRect(img, x + ci * adv + c * scale, y + (li * 6 + r) * scale, scale, scale, color);
    });
  });
  return lines.length;
}
