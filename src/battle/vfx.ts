// Battle VFX building blocks (task S6): pooled particles, floating numbers, weather, light and vignette textures.
// Everything here is render-only. Positions are rounded so pixels never land between device pixels.
import { BitmapText, Container, Sprite, Texture, TextStyle } from 'pixi.js';
import type { WeatherKind } from '../types';
import { VIRTUAL_H, VIRTUAL_W } from '../core/stage';
import { fxQuality } from './fx/quality';

/** Total live sprite budget (PLAN says ~300; S13 raised it to 400 after the fps check). Weather and the shaped-sprite
 *  pool (fx/layer.ts, 64) come out of it, particles get the rest. 低 quality halves particles and weather. */
export const PARTICLE_CAP = 400;
export const WEATHER_COUNT = 90;
export const FX_SPRITES = 64;
export const VFX_CAP = PARTICLE_CAP - WEATHER_COUNT - FX_SPRITES;

interface Particle {
  s: Sprite;
  vx: number; vy: number; g: number; drag: number;
  life: number; max: number;
  grow: number;
  floor: number;
  bounce: number;
}

export interface BurstOptions {
  count: number;
  color: number | number[];
  /** px/s */
  speed: [number, number];
  /** radians; default full circle */
  angle?: [number, number];
  gravity?: number;
  drag?: number;
  life: [number, number];
  size?: [number, number];
  additive?: boolean;
  /** size change per second (px) */
  grow?: number;
  /** ground line: particles landing below it bounce (`bounce` keeps this share of the speed) */
  floor?: number;
  bounce?: number;
}

/** Fixed pool of square pixel sprites. `burst` silently drops particles beyond the cap. */
export class Particles {
  readonly container = new Container();
  private readonly pool: Particle[] = [];
  private readonly live: Particle[] = [];

  constructor(cap = VFX_CAP) {
    for (let i = 0; i < cap; i++) {
      const s = new Sprite(Texture.WHITE);
      s.anchor.set(0.5);
      s.visible = false;
      this.container.addChild(s);
      this.pool.push({ s, vx: 0, vy: 0, g: 0, drag: 0, life: 0, max: 1, grow: 0, floor: 1e9, bounce: 0 });
    }
  }

  get count(): number {
    return this.live.length;
  }

  burst(x: number, y: number, o: BurstOptions): void {
    const colors = Array.isArray(o.color) ? o.color : [o.color];
    const [a0, a1] = o.angle ?? [0, Math.PI * 2];
    const n = fxQuality.low ? Math.max(1, Math.round(o.count * fxQuality.mult)) : o.count;
    for (let i = 0; i < n; i++) {
      const p = this.pool.pop();
      if (!p) return;
      const a = a0 + Math.random() * (a1 - a0);
      const sp = o.speed[0] + Math.random() * (o.speed[1] - o.speed[0]);
      const size = o.size ? Math.round(o.size[0] + Math.random() * (o.size[1] - o.size[0])) : 2;
      p.vx = Math.cos(a) * sp;
      p.vy = Math.sin(a) * sp;
      p.g = o.gravity ?? 0;
      p.drag = o.drag ?? 0;
      p.max = p.life = o.life[0] + Math.random() * (o.life[1] - o.life[0]);
      p.grow = o.grow ?? 0;
      p.floor = o.floor ?? 1e9;
      p.bounce = o.bounce ?? 0.4;
      p.s.width = p.s.height = Math.max(1, size);
      p.s.tint = colors[(Math.random() * colors.length) | 0];
      p.s.blendMode = o.additive ? 'add' : 'normal';
      p.s.alpha = 1;
      p.s.position.set(Math.round(x), Math.round(y));
      p.s.visible = true;
      this.live.push(p);
    }
  }

  update(dt: number): void {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const p = this.live[i];
      p.life -= dt;
      if (p.life <= 0) {
        p.s.visible = false;
        this.live[i] = this.live[this.live.length - 1];
        this.live.pop();
        this.pool.push(p);
        continue;
      }
      if (p.drag) {
        const k = Math.max(0, 1 - p.drag * dt);
        p.vx *= k;
        p.vy *= k;
      }
      p.vy += p.g * dt;
      p.s.x = Math.round(p.s.x + p.vx * dt);
      p.s.y = Math.round(p.s.y + p.vy * dt);
      if (p.s.y > p.floor && p.vy > 0) {
        p.s.y = p.floor;
        p.vy *= -p.bounce;
        p.vx *= 0.6;
        if (Math.abs(p.vy) < 20) p.vy = 0;
      }
      const f = p.life / p.max;
      p.s.alpha = f < 0.4 ? f / 0.4 : 1;
      if (p.grow) p.s.width = p.s.height = Math.max(1, Math.round(p.s.width + p.grow * dt));
    }
  }
}

// --- floating numbers ------------------------------------------------------------------------

interface Floater {
  t: BitmapText;
  age: number;
  life: number;
  x: number; y: number;
  rise: number;
  base: number;
  crit: boolean;
}

const NUM_STYLE_DEFS = {
  normal: { fontFamily: 'monospace', fontSize: 14, fontWeight: 'bold' as const, fill: 0xffffff, stroke: { color: 0x14101a, width: 3 } },
  crit: { fontFamily: 'monospace', fontSize: 30, fontWeight: 'bold' as const, fill: 0xffd23f, stroke: { color: 0x5a2400, width: 4 } },
  heal: { fontFamily: 'monospace', fontSize: 14, fontWeight: 'bold' as const, fill: 0x8be36b, stroke: { color: 0x10300c, width: 3 } },
  info: { fontFamily: 'sans-serif', fontSize: 12, fontWeight: 'bold' as const, fill: 0xbfe8ff, stroke: { color: 0x0c1a2c, width: 3 } },
  gold: { fontFamily: 'sans-serif', fontSize: 13, fontWeight: 'bold' as const, fill: 0xffd23f, stroke: { color: 0x3a1c00, width: 3 } },
};
export type FloatStyle = keyof typeof NUM_STYLE_DEFS;

/** Shared TextStyle instances. Pixi keys dynamic bitmap fonts by TextStyle uid, so assigning a plain object per
 *  spawn built a new font (and a 512x512 GPU page) for every damage number, which ran iOS out of memory in long
 *  fights. One instance per style keeps it to five fonts. */
let numStyles: Record<FloatStyle, TextStyle> | null = null;
function numStyle(k: FloatStyle): TextStyle {
  if (!numStyles) {
    numStyles = {} as Record<FloatStyle, TextStyle>;
    for (const key of Object.keys(NUM_STYLE_DEFS) as FloatStyle[]) numStyles[key] = new TextStyle(NUM_STYLE_DEFS[key]);
  }
  return numStyles[k];
}

/** Pooled BitmapText that pops (scale overshoot), floats up and fades. Runs on game time. */
export class FloatingNumbers {
  readonly container = new Container();
  private readonly free: BitmapText[] = [];
  private readonly live: Floater[] = [];

  constructor(size = 28) {
    for (let i = 0; i < size; i++) {
      const t = new BitmapText({ text: '0', style: numStyle('normal') });
      t.anchor.set(0.5);
      t.visible = false;
      this.container.addChild(t);
      this.free.push(t);
    }
  }

  spawn(text: string, x: number, y: number, style: FloatStyle = 'normal'): void {
    const t = this.free.pop();
    if (!t) return;
    if (t.style !== numStyle(style)) t.style = numStyle(style);
    t.text = text;
    t.visible = true;
    const crit = style === 'crit';
    this.live.push({
      t, age: 0, life: crit ? 1.2 : 0.75, x: x + Math.round((Math.random() - 0.5) * 10), y, rise: crit ? 46 : 24, base: crit ? 1.75 : 1, crit,
    });
    t.position.set(Math.round(x), Math.round(y));
  }

  update(dt: number): void {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const f = this.live[i];
      f.age += dt;
      const k = f.age / f.life;
      if (k >= 1) {
        f.t.visible = false;
        this.free.push(f.t);
        this.live.splice(i, 1);
        continue;
      }
      if (f.crit) {
        // squash-and-stretch pop: tall and thin, then wide and flat, then settle (volume roughly kept)
        const a = f.age;
        let sx = 1;
        let sy = 1;
        if (a < 0.05) { sx = 0.35; sy = 1.9; }
        else if (a < 0.12) { const q = (a - 0.05) / 0.07; sx = 0.35 + 1.15 * q; sy = 1.9 - 1.1 * q; }
        else if (a < 0.22) { const q = (a - 0.12) / 0.1; sx = 1.5 - 0.5 * q; sy = 0.8 + 0.2 * q; }
        else if (a < 0.3) { const q = (a - 0.22) / 0.08; sx = 1 - 0.08 * Math.sin(q * Math.PI); sy = 1 + 0.12 * Math.sin(q * Math.PI); }
        f.t.scale.set(Math.max(0.01, sx * f.base), Math.max(0.01, sy * f.base));
      } else {
        // pop: 0 -> 1.5 -> 1 over the first 0.14 s, then drift up with an ease-out
        const pop = f.age < 0.14 ? (f.age < 0.07 ? (f.age / 0.07) * 1.5 : 1.5 - ((f.age - 0.07) / 0.07) * 0.5) : 1;
        f.t.scale.set(Math.max(0.01, pop * f.base));
      }
      // crit numbers shake for the first third of a second
      f.t.x = Math.round(f.x) + (f.crit && f.age < 0.34 ? Math.round((Math.random() - 0.5) * 6 * (1 - f.age / 0.34)) : 0);
      f.t.y = Math.round(f.y - f.rise * (1 - Math.pow(1 - Math.min(1, k * 1.4), 2)));
      f.t.alpha = k > 0.65 ? 1 - (k - 0.65) / 0.35 : 1;
    }
  }
}

// --- weather -----------------------------------------------------------------------------------

interface Drop {
  s: Sprite; vx: number; vy: number; phase: number;
}

/**
 * Falling snow or rain in two depth layers: `far` sits behind the units (small, dim, slow), `near` goes in front
 * (bigger, brighter, fast). Together they use WEATHER_COUNT sprites.
 */
export class Weather {
  readonly far = new Container();
  readonly near = new Container();
  private readonly drops: { d: Drop; layer: 'far' | 'near' }[] = [];
  private t = 0;

  constructor(readonly kind: WeatherKind, count = Math.round(WEATHER_COUNT * fxQuality.mult)) {
    const nFar = Math.round(count * 0.55);
    for (let i = 0; i < count; i++) {
      const layer = i < nFar ? 'far' : 'near';
      const s = new Sprite(Texture.WHITE);
      const rain = kind === 'rain';
      if (rain) {
        s.width = 1;
        s.height = layer === 'near' ? 7 : 4;
        s.tint = layer === 'near' ? 0xa9c8e8 : 0x6f8fb4;
        s.alpha = layer === 'near' ? 0.7 : 0.4;
      } else {
        s.width = s.height = layer === 'near' ? 2 : 1;
        s.tint = 0xf2f6ff;
        s.alpha = layer === 'near' ? 0.9 : 0.5;
      }
      s.position.set(Math.random() * VIRTUAL_W, Math.random() * VIRTUAL_H);
      (layer === 'near' ? this.near : this.far).addChild(s);
      const speed = rain ? (layer === 'near' ? 380 : 240) : layer === 'near' ? 48 + Math.random() * 20 : 16 + Math.random() * 10;
      this.drops.push({
        layer, d: { s, vy: speed * (0.85 + Math.random() * 0.3), vx: rain ? -speed * 0.18 : -5 - Math.random() * 7, phase: Math.random() * 6.28 },
      });
    }
  }

  update(dt: number): void {
    this.t += dt;
    const snow = this.kind === 'snow';
    for (const { d } of this.drops) {
      d.s.y += d.vy * dt;
      d.s.x += (d.vx + (snow ? Math.sin(this.t * 1.3 + d.phase) * 6 : 0)) * dt;
      if (d.s.y > VIRTUAL_H) {
        d.s.y = -8;
        d.s.x = Math.random() * (VIRTUAL_W + 60);
      }
      if (d.s.x < -4) d.s.x = VIRTUAL_W + 2;
      d.s.x = Math.round(d.s.x);
      d.s.y = Math.round(d.s.y);
    }
  }
}

// --- generated textures -------------------------------------------------------------------------

function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, linear: boolean): Texture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d') as CanvasRenderingContext2D);
  const tex = Texture.from(c);
  tex.source.scaleMode = linear ? 'linear' : 'nearest';
  return tex;
}

/** Soft radial light blob (white), tinted and added on top as a light sprite. */
let glowTex: Texture | null = null;
let vignetteTex: Texture | null = null;

/** Built once per session (canvas textures stay in Pixi's global cache). */
export function glowTexture(): Texture {
  if (glowTex) return glowTex;
  return (glowTex = canvasTexture(64, 64, (g) => {
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(0.35, 'rgba(255,255,255,0.35)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
  }, true));
}

/** Dark edges, clear middle; stretched over the whole stage. */
export function vignetteTexture(): Texture {
  if (vignetteTex) return vignetteTex;
  return (vignetteTex = canvasTexture(72, 128, (g) => {
    const r = g.createRadialGradient(36, 64, 22, 36, 64, 84);
    r.addColorStop(0, 'rgba(6,6,16,0)');
    r.addColorStop(1, 'rgba(6,6,16,0.78)');
    g.fillStyle = r;
    g.fillRect(0, 0, 72, 128);
  }, true));
}

// --- combo counter ------------------------------------------------------------------------------------

/** Shared across battles for the same reason as numStyle(): a new TextStyle means a new bitmap font that is never freed. */
let comboStyles: { num: TextStyle; label: TextStyle } | null = null;
function comboStyle(k: 'num' | 'label'): TextStyle {
  if (!comboStyles) {
    const base = { fontFamily: 'monospace', fontWeight: 'bold' as const, stroke: { color: 0x2e222f, width: 4 } };
    comboStyles = {
      num: new TextStyle({ ...base, fontSize: 34, fill: 0xf9c22b }),
      label: new TextStyle({ ...base, fontFamily: 'sans-serif', fontSize: 14, fill: 0xfbff86 }),
    };
  }
  return comboStyles[k];
}

/** "N 连击" on the right edge, up in the sky band above every unit (y 104), when hits chain within one second. Pops on every hit, fades one second after the last. */
export class ComboCounter {
  readonly container = new Container();
  private readonly num: BitmapText;
  private readonly label: BitmapText;
  private count = 0;
  private lastAt = -9;
  private pop = 0;
  private alphaT = 0;

  constructor(word: string, private readonly x = VIRTUAL_W - 14, private readonly y = 104) {
    this.num = new BitmapText({ text: '0', style: comboStyle('num') });
    this.label = new BitmapText({ text: word, style: comboStyle('label') });
    this.num.anchor.set(1, 0.5);
    this.label.anchor.set(1, 0.5);
    this.container.addChild(this.num, this.label);
    this.container.visible = false;
  }

  /** Call for every hit by the player's side; `now` is game time. */
  hit(now: number): void {
    this.count = now - this.lastAt <= 1 ? this.count + 1 : 1;
    this.lastAt = now;
    if (this.count < 2) return;
    this.num.text = String(this.count);
    this.pop = 0.16;
    this.alphaT = 1;
    this.container.visible = true;
  }

  update(dt: number, now: number): void {
    if (!this.container.visible) return;
    if (now - this.lastAt > 1) this.alphaT -= dt * 3;
    if (this.alphaT <= 0) {
      this.container.visible = false;
      return;
    }
    this.pop = Math.max(0, this.pop - dt);
    const k = this.pop / 0.16;
    const big = 1 + 0.5 * k;
    this.num.scale.set(big * (1 - 0.15 * k), big * (1 + 0.1 * k));
    this.num.position.set(Math.round(this.x - 40), Math.round(this.y));
    this.label.position.set(Math.round(this.x), Math.round(this.y + 4));
    this.container.alpha = Math.min(1, this.alphaT);
  }
}
