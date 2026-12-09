// S17: colour variants of a unit sheet (hat/hair, coat, trousers). Pure pixel math + a cached canvas wrapper for Pixi sheets.
import { Texture } from 'pixi.js';
import palettes from '../../data/palettes.json';
import type { PaletteVariant, PalettesFile } from '../types';
import { PALETTE } from './fx/palette';
import type { Sheet } from './assets';

const FILE = palettes as PalettesFile;

export function variantById(id: string | undefined): PaletteVariant | undefined {
  return id && id !== 'base' ? FILE.variants.find((v) => v.id === id) : undefined;
}

const hex = (s: string): [number, number, number] => [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
const luma = (r: number, g: number, b: number): number => (0.299 * r + 0.587 * g + 0.114 * b) / 255;

const PAL_RGB = PALETTE.map((c) => [(c >> 16) & 255, (c >> 8) & 255, c & 255] as const);
/** Nearest Resurrect 64 colour (keeps recoloured sprites palette-locked). */
export function snap(r: number, g: number, b: number): [number, number, number] {
  let best = 0;
  let bd = Infinity;
  for (let i = 0; i < PAL_RGB.length; i++) {
    const p = PAL_RGB[i];
    const d = (p[0] - r) ** 2 + (p[1] - g) ** 2 + (p[2] - b) ** 2;
    if (d < bd) { bd = d; best = i; }
  }
  const p = PAL_RGB[best];
  return [p[0], p[1], p[2]];
}

/** Skin-like pixels (warm hue, medium saturation, bright) are never recoloured. */
function isSkin(r: number, g: number, b: number): boolean {
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  if (mx === 0) return false;
  const sat = (mx - mn) / mx;
  return r >= g && g >= b && sat > 0.2 && sat < 0.75 && luma(r, g, b) > 0.42;
}

/**
 * Recolours RGBA frames laid out left to right (each frameH rows tall, frameW wide) in place.
 * Per band of the frame the pixel keeps its brightness but takes the target hue; outlines and skin stay.
 */
export function recolorRgba(data: Uint8ClampedArray, width: number, height: number, frameW: number, v: PaletteVariant, file: PalettesFile = FILE): void {
  const groups: [string | undefined, [number, number]][] = [[v.hat, file.bands.hat], [v.coat, file.bands.coat], [v.pants, file.bands.pants]];
  const targets = groups.map(([c, band]) => ({ c: c ? hex(c) : null, y0: band[0] * height, y1: band[1] * height }));
  for (let y = 0; y < height; y++) {
    const tg = targets.find((t) => t.c && y >= t.y0 && y < t.y1);
    if (!tg || !tg.c) continue;
    const [tr, tgc, tb] = tg.c;
    const tl = Math.max(0.2, luma(tr, tgc, tb));
    for (let x = 0; x < width; x++) {
      void frameW;
      const i = (y * width + x) * 4;
      if (data[i + 3] < 128) continue;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const l = luma(r, g, b);
      if (l < 0.13 || isSkin(r, g, b)) continue; // outlines and skin
      const k = Math.min(1.7, Math.max(0.3, l / tl));
      const s = file.strength;
      const nr = r + (Math.min(255, tr * k) - r) * s;
      const ng = g + (Math.min(255, tgc * k) - g) * s;
      const nb = b + (Math.min(255, tb * k) - b) * s;
      const [sr, sg, sb] = snap(nr, ng, nb);
      data[i] = sr; data[i + 1] = sg; data[i + 2] = sb;
    }
  }
}

const cache = new Map<string, Sheet>();
const ids = new WeakMap<Sheet, number>();
let nextId = 1;

/** A recoloured copy of a rigged sheet (cached per sheet and variant); the original if the variant is unknown or there is no canvas. */
export function variantSheet(sheet: Sheet, variantId: string | undefined): Sheet {
  const v = variantById(variantId);
  if (!v || typeof document === 'undefined') return sheet;
  let sid = ids.get(sheet);
  if (!sid) ids.set(sheet, (sid = nextId++));
  const key = `${sid}:${v.id}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const src = sheet.frames[0].source;
  const c = document.createElement('canvas');
  c.width = src.pixelWidth;
  c.height = src.pixelHeight;
  const g = c.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  g.drawImage(src.resource as CanvasImageSource, 0, 0);
  const img = g.getImageData(0, 0, c.width, c.height);
  recolorRgba(img.data, c.width, c.height, sheet.width, v);
  g.putImageData(img, 0, 0);
  const tex = Texture.from(c);
  tex.source.scaleMode = 'nearest';
  const out: Sheet = { ...sheet, frames: sheet.frames.map((f) => new Texture({ source: tex.source, frame: f.frame.clone() })) };
  cache.set(key, out);
  return out;
}
