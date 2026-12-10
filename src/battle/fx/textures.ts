// Procedural pixel textures for the VFX library. Every pixel is a palette colour, drawn 1:1 on a canvas and sampled
// nearest-neighbour; rotated shapes are rasterised per angle instead of rotating a sprite, so nothing sits off the grid.
import { Texture } from 'pixi.js';
import { C } from './palette';

type Px = (x: number, y: number) => number | null;

function bake(w: number, h: number, fn: Px): Texture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  const img = g.createImageData(w, h);
  const d = img.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const col = fn(x, y);
      if (col === null) continue;
      const i = (y * w + x) * 4;
      d[i] = (col >> 16) & 255;
      d[i + 1] = (col >> 8) & 255;
      d[i + 2] = col & 255;
      d[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const t = Texture.from(c);
  t.source.scaleMode = 'nearest';
  return t;
}

const cache = new Map<string, Texture | Texture[]>();
function memo<T extends Texture | Texture[]>(key: string, make: () => T): T {
  let v = cache.get(key);
  if (!v) cache.set(key, (v = make()));
  return v as T;
}

export interface Tone { edge: number; core: number; mid: number }
export const TONES: Record<string, Tone> = {
  white: { edge: C.steel, mid: C.fog, core: C.white },
  gold: { edge: C.orange, mid: C.gold, core: C.cream },
  red: { edge: C.blood, mid: C.red, core: C.rose },
  ice: { edge: C.sky, mid: C.ice, core: C.white },
  green: { edge: C.forest, mid: C.lime, core: C.cream },
  violet: { edge: C.violet, mid: C.lilac, core: C.white },
};
const tone = (n: string): Tone => TONES[n] ?? TONES.white;

// --- slash arcs ---------------------------------------------------------------------------------------

/** Crescent opening toward `deg` (0 = right, 90 = down). 48x48, centred. */
export function crescent(deg: number, toneName = 'white', big = false): Texture {
  const a = (Math.round(deg / 15) * 15 * Math.PI) / 180;
  return memo(`cres${a.toFixed(2)}${toneName}${big}`, () => {
    const S = big ? 64 : 48;
    const R = big ? 28 : 21;
    const d = big ? 15 : 11;
    const T = tone(toneName);
    const cs = Math.cos(-a);
    const sn = Math.sin(-a);
    return bake(S, S, (x, y) => {
      const px = x + 0.5 - S / 2;
      const py = y + 0.5 - S / 2;
      const u = px * cs - py * sn; // rotate into the crescent's own frame
      const v = px * sn + py * cs;
      const o = Math.hypot(u, v);
      const i = Math.hypot(u - d, v);
      if (o > R || i < R - 1) return null;
      const thick = R - i; // depth into the body, measured from the inner circle
      if (thick < 3) return thick < 1.6 ? T.edge : T.mid;
      return thick > 5 || o > R - 1.5 ? T.core : T.mid;
    });
  });
}

// --- rings, starbursts, pops --------------------------------------------------------------------------

export const RING_RADII = [5, 10, 16, 23, 31, 40, 50, 61];

function ringTex(r: number, thick: number, squash: number): Texture {
  return memo(`ring${r}_${thick}_${squash}`, () => {
    const W = r * 2 + 6;
    const H = Math.ceil(r * 2 * squash) + 6;
    return bake(W, H, (x, y) => {
      const d = Math.hypot(x + 0.5 - W / 2, (y + 0.5 - H / 2) / squash);
      return d <= r + 0.5 && d >= r - thick + 0.5 ? C.white : null;
    });
  });
}
/** S21: the team ring under a unit: a solid 2 px elliptical band (white, tint it), the same thickness all the way round so it never breaks into dashes. */
export function teamRing(rx: number, ry: number): Texture {
  return memo(`team${rx}_${ry}`, () => {
    const W = rx * 2 + 4;
    const H = ry * 2 + 4;
    return bake(W, H, (x, y) => {
      const dx = x + 0.5 - W / 2;
      const dy = y + 0.5 - H / 2;
      const out = (dx / rx) ** 2 + (dy / ry) ** 2;
      const inn = (dx / (rx - 2)) ** 2 + (dy / (ry - 2)) ** 2;
      if (out > 1 || inn < 1) return null;
      return (dx / (rx - 1)) ** 2 + (dy / (ry - 1)) ** 2 > 1 ? C.fog : C.white; // a paler outer pixel, a brighter inner one
    });
  });
}

/** White (tint it) rings growing from small to large; `squash` < 1 makes a flat ground ellipse. */
export function ringFrames(thick = 2, squash = 1): Texture[] {
  return RING_RADII.map((r) => ringTex(r, thick, squash));
}

/** Eight-ray starburst: grow, hold, shrink. */
export function starburst(toneName = 'white'): Texture[] {
  return memo(`star8${toneName}`, () => {
    const T = tone(toneName);
    return [8, 18, 28, 22, 12].map((L) => {
      const S = L * 2 + 5;
      return bake(S, S, (x, y) => {
        const px = x + 0.5 - S / 2;
        const py = y + 0.5 - S / 2;
        const r = Math.hypot(px, py);
        if (r < L * 0.28) return T.core;
        for (let k = 0; k < 8; k++) {
          const ang = (k * Math.PI) / 4;
          const len = k % 2 === 0 ? L : L * 0.62;
          const al = px * Math.cos(ang) + py * Math.sin(ang);
          const pe = Math.abs(-px * Math.sin(ang) + py * Math.cos(ang));
          if (al > 0 && al < len && pe < 3.2 * (1 - al / len) + 0.4) return al < len * 0.45 ? T.core : T.mid;
        }
        return null;
      });
    });
  });
}

/** Hit-confirm pop: solid disc, bright ring, scattered dots. */
export function popFrames(): Texture[] {
  return memo('pop', () => [
    bake(13, 13, (x, y) => (Math.hypot(x - 6, y - 6) <= 5.5 ? C.white : null)),
    bake(25, 25, (x, y) => {
      const d = Math.hypot(x - 12, y - 12);
      return d <= 11.5 && d >= 8.5 ? C.white : d < 5 ? C.cream : null;
    }),
    bake(31, 31, (x, y) => {
      const d = Math.hypot(x - 15, y - 15);
      const ang = Math.atan2(y - 15, x - 15);
      return d <= 14.5 && d >= 12.5 && Math.floor(((ang + Math.PI) / (Math.PI * 2)) * 12) % 2 === 0 ? C.fog : null;
    }),
  ]);
}

// --- sparkles, stars, arrows, money -------------------------------------------------------------------

export function glintFrames(toneName = 'gold'): Texture[] {
  return memo(`glint${toneName}`, () => {
    const T = tone(toneName);
    return [4, 7, 5].map((L) => bake(L * 2 + 3, L * 2 + 3, (x, y) => {
      const px = Math.abs(x - L - 1);
      const py = Math.abs(y - L - 1);
      if (px + py <= 1) return T.core;
      if ((py === 0 && px <= L) || (px === 0 && py <= L)) return px + py < L * 0.6 ? T.core : T.mid;
      if (px === py && px <= Math.floor(L / 3)) return T.edge;
      return null;
    }));
  });
}

export function stunStar(): Texture {
  return memo('stunstar', () => bake(9, 9, (x, y) => {
    const px = Math.abs(x - 4);
    const py = Math.abs(y - 4);
    if (px + py <= 1) return C.cream;
    if ((px === 0 && py <= 4) || (py === 0 && px <= 4)) return C.gold;
    if (px === 1 && py === 1) return C.gold;
    if (px + py === 3 && px && py) return C.orange;
    return null;
  }));
}

export function arrowUp(toneName = 'gold'): Texture {
  return memo(`arrow${toneName}`, () => {
    const T = tone(toneName);
    return bake(9, 12, (x, y) => {
      const head = y < 5 && Math.abs(x - 4) <= y;
      const shaft = y >= 5 && x >= 3 && x <= 5;
      if (!head && !shaft) return null;
      const edge = (head && (Math.abs(x - 4) === y || y === 4)) || (shaft && (x === 3 || y === 11));
      return edge ? T.edge : x === 4 ? T.core : T.mid;
    });
  });
}

export function banknote(): Texture[] {
  return memo('note', () => [
    bake(12, 7, (x, y) => {
      const border = x === 0 || y === 0 || x === 11 || y === 6;
      if (border) return C.forest;
      if (x >= 4 && x <= 7 && y >= 2 && y <= 4) return x === 5 || x === 6 ? C.forest : C.cream;
      return C.lime;
    }),
    bake(8, 7, (x, y) => (x === 0 || y === 0 || x === 7 || y === 6 ? C.forest : y === 3 ? C.cream : C.lime)),
    bake(3, 7, (x, y) => (x === 1 ? (y % 2 ? C.forest : C.lime) : C.forest)),
    bake(8, 7, (x, y) => (x === 0 || y === 0 || x === 7 || y === 6 ? C.forest : y === 3 ? C.forest : C.lime)),
  ]);
}

export function coin(): Texture[] {
  return memo('coin', () => [7, 5, 3, 1].map((w) => bake(7, 7, (x, y) => {
    const dx = Math.abs(x - 3);
    const dy = Math.abs(y - 3);
    if (dx > (w - 1) / 2) return null;
    if (dx * dx * (49 / (((w + 1) / 2) ** 2)) + dy * dy > 12) return null;
    if (w === 1) return y % 2 ? C.orange : C.gold;
    return x === 2 && y <= 2 ? C.cream : dx === (w - 1) / 2 || dy === 3 ? C.orange : C.gold;
  })));
}

// --- weapon, shield, ground ---------------------------------------------------------------------------

/** Brick held out from the pivot at the texture centre, rotated `deg` (rasterised). */
export function brick(deg: number): Texture {
  const a = (Math.round(deg / 15) * 15 * Math.PI) / 180;
  return memo(`brick${a.toFixed(2)}`, () => {
    const S = 44;
    const cs = Math.cos(-a);
    const sn = Math.sin(-a);
    return bake(S, S, (x, y) => {
      const px = x + 0.5 - S / 2;
      const py = y + 0.5 - S / 2;
      const u = px * cs - py * sn - 14; // brick centre sits 14 px from the pivot along its own x axis
      const v = px * sn + py * cs;
      if (Math.abs(u) > 8 || Math.abs(v) > 4) return null;
      if (Math.abs(u) > 7 || Math.abs(v) > 3.5) return C.ink;
      if (v < -1.5) return C.clay;
      if (v > 1.5) return C.brickDark;
      return C.brick;
    });
  });
}

/** Steel plate wall, 22 wide: bright rim, rivets, riveted plates, spiked cap. */
export function shieldWall(h = 150): Texture {
  return memo(`wall${h}`, () => bake(22, h, (x, y) => {
    if (y < 8) return Math.abs(x - 10.5) <= y / 1.4 + 1.5 ? (y < 2 ? C.white : C.ice) : null; // spiked cap
    if (x === 0 || x === 21) return C.navy;
    const seg = (y - 8) % 24;
    if (seg === 0 || y === h - 1) return C.navy;
    if (seg === 1) return C.ice;
    if ((x === 4 || x === 17) && (seg === 5 || seg === 19)) return C.white; // rivets
    if (x === 1) return C.white;
    if (x === 2 || x === 3) return C.ice;
    if (x >= 18) return C.indigo;
    return (x + seg) % 9 === 0 ? C.sky : C.blue;
  }));
}

/** Jagged ground crack, 90x16, seeded so it always looks the same. */
export function crack(): Texture {
  return memo('crack', () => {
    const pts = new Set<string>();
    let s = 12345;
    const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (const dir of [-1, 1]) {
      for (let branch = 0; branch < 3; branch++) {
        let x = 45;
        let y = 8;
        const run = 20 + rnd() * 22;
        const slope = (rnd() - 0.5) * 0.9 + (branch - 1) * 0.35;
        for (let i = 0; i < run; i++) {
          x += dir;
          y += slope + (rnd() - 0.5) * 0.8;
          pts.add(`${Math.round(x)},${Math.min(15, Math.max(0, Math.round(y)))}`);
        }
      }
    }
    return bake(90, 16, (x, y) => (pts.has(`${x},${y}`) ? C.ink : pts.has(`${x},${y - 1}`) ? C.slate : null));
  });
}

/** Tactical map grid, 360x150: cell lines, brighter major lines, corner brackets and crosses. */
export function tacticalGrid(): Texture {
  return memo('grid', () => bake(360, 150, (x, y) => {
    const major = x % 60 === 0 || y % 30 === 0;
    const minor = x % 15 === 0 || y % 15 === 0;
    if (x < 4 && (y < 14 || y > 135)) return C.white; // corner brackets
    if (y < 2 && (x < 14 || x > 345)) return C.white;
    if (y > 147 && (x < 14 || x > 345)) return C.white;
    if (x > 355 && (y < 14 || y > 135)) return C.white;
    if (major && (x + y) % 3 !== 0) return C.ice;
    if (minor && (x + y) % 2 === 0) return C.sky;
    if (x % 60 === 30 && y % 30 === 15 && (Math.abs((x % 60) - 30) + Math.abs((y % 30) - 15) <= 2)) return C.white; // plus marks
    return null;
  }));
}

/** Puff of dust/snow: three growing blobs (tint it). */
export function puffFrames(): Texture[] {
  return memo('puff', () => [4, 6, 8].map((r) => bake(r * 2 + 2, r * 2 + 2, (x, y) => {
    const d = Math.hypot(x + 0.5 - r - 1, y + 0.5 - r - 1);
    const lump = Math.sin(Math.atan2(y - r, x - r) * 3 + r) * 0.9;
    return d <= r + lump ? ((x + y) % 4 === 0 && d > r * 0.5 ? C.steel : C.fog) : null;
  })));
}

/** Flame tongue, 7x14, four sway frames: dark rim, mid body, hot core (grey shades: tint it, draw it additive). Aura flames use it at 1x or 2x. */
export function flameFrames(): Texture[] {
  return memo('flame', () => [0, 1, 2, 3].map((f) => bake(7, 14, (x, y) => {
    const t = y / 13; // 0 tip .. 1 base
    const hw = 0.45 + 2.6 * Math.pow(t, 0.75);
    const cx = 3.5 + Math.sin(f * 1.7 + t * 3.2) * (1 - t) * 1.4;
    const dx = Math.abs(x + 0.5 - cx);
    if (dx > hw) return null;
    if (dx < hw * 0.32 && t > 0.45) return C.white;
    return dx < hw * 0.62 ? C.steel : C.slate;
  })));
}

/** Builds the fixed textures up front so no frame in a fight pays for it (rotated slashes and bricks are small and lazy). */
export function prewarm(): void {
  ringFrames(2, 1); ringFrames(2, 0.34); ringFrames(3, 0.34); ringFrames(3, 1);
  for (const t of Object.keys(TONES)) { starburst(t); glintFrames(t); arrowUp(t); }
  popFrames(); stunStar(); banknote(); coin(); shieldWall(); crack(); tacticalGrid(); puffFrames(); flameFrames();
  for (const a of [0, 45, 90, 135, 180, 225, 270, 315]) { crescent(a, 'white'); crescent(a, 'gold'); brick(a); }
}
