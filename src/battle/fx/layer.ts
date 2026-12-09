// Pooled shaped sprites (rings, slashes, notes, ghosts...). Same idea as Particles but each one can carry a texture,
// a frame list, integer scale growth and a per-frame callback. Positions and scales are always whole numbers.
import { Container, Sprite, Texture } from 'pixi.js';
import { fxQuality } from './quality';

export interface FxSpawn {
  tex: Texture | Texture[];
  x: number;
  y: number;
  life: number;
  vx?: number; vy?: number; g?: number;
  scale?: number; scaleEnd?: number;
  tint?: number;
  additive?: boolean;
  alpha?: number;
  /** seconds to fade in; fade-out is the last `fadeOut` share of life (default 0.3) */
  fadeIn?: number;
  fadeOut?: number;
  flipX?: boolean;
  /** drawn on the ground (below units) */
  ground?: boolean;
  anchor?: [number, number];
  /** stretch a 1x1 white texture into a w*h rectangle */
  rect?: [number, number];
  /** several frames: spread over the life (default) or cycle at `fps` */
  fps?: number;
  /** runs every frame with progress 0..1 */
  onUpdate?: (s: Sprite, k: number, age: number) => void;
  /** keep alive until the callback says stop (otherwise `life`) */
  onDone?: () => void;
}

interface Live {
  s: Sprite; o: FxSpawn; age: number; vx: number; vy: number; ox: number; oy: number;
}

export class FxLayer {
  readonly ground = new Container();
  readonly air = new Container();
  private readonly free: Sprite[] = [];
  private readonly live: Live[] = [];
  private readonly cap: number;

  constructor(cap: number) {
    this.cap = cap;
    for (let i = 0; i < cap; i++) {
      const s = new Sprite(Texture.WHITE);
      s.visible = false;
      this.free.push(s);
    }
  }

  get count(): number { return this.live.length; }

  /** Returns null when the pool is empty (the effect is simply skipped). */
  spawn(o: FxSpawn): Sprite | null {
    const s = fxQuality.low && this.live.length > this.cap * 0.7 && !o.ground ? undefined : this.free.pop();
    if (!s) return null;
    const frames = Array.isArray(o.tex) ? o.tex : null;
    s.texture = frames ? frames[0] : (o.tex as Texture);
    s.anchor.set(...(o.anchor ?? [0.5, 0.5]));
    s.tint = o.tint ?? 0xffffff;
    s.blendMode = o.additive ? 'add' : 'normal';
    s.alpha = o.alpha ?? 1;
    s.rotation = 0;
    s.visible = true;
    if (o.rect) {
      s.width = o.rect[0];
      s.height = o.rect[1];
    } else {
      const sc = Math.max(1, Math.round(o.scale ?? 1));
      s.scale.set(o.flipX ? -sc : sc, sc);
    }
    s.position.set(Math.round(o.x), Math.round(o.y));
    (o.ground ? this.ground : this.air).addChild(s);
    this.live.push({ s, o, age: 0, vx: o.vx ?? 0, vy: o.vy ?? 0, ox: o.x, oy: o.y });
    return s;
  }

  update(dt: number): void {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const f = this.live[i];
      const o = f.o;
      f.age += dt;
      const k = f.age / o.life;
      if (k >= 1) {
        f.s.mask = null;
        f.s.visible = false;
        f.s.parent?.removeChild(f.s);
        this.free.push(f.s);
        this.live[i] = this.live[this.live.length - 1];
        this.live.pop();
        o.onDone?.();
        continue;
      }
      if (o.g) f.vy += o.g * dt;
      f.ox += f.vx * dt;
      f.oy += f.vy * dt;
      const s = f.s;
      s.position.set(Math.round(f.ox), Math.round(f.oy));
      if (Array.isArray(o.tex)) {
        const n = o.tex.length;
        const idx = o.fps ? Math.floor(f.age * o.fps) % n : Math.min(n - 1, Math.floor(k * n));
        s.texture = o.tex[idx];
      }
      if (!o.rect && o.scaleEnd !== undefined) {
        const sc = Math.max(1, Math.round((o.scale ?? 1) + (o.scaleEnd - (o.scale ?? 1)) * k));
        s.scale.set(o.flipX ? -sc : sc, sc);
      }
      const base = o.alpha ?? 1;
      const fo = o.fadeOut ?? 0.3;
      let a = k > 1 - fo ? (1 - k) / fo : 1;
      if (o.fadeIn && f.age < o.fadeIn) a = Math.min(a, f.age / o.fadeIn);
      s.alpha = base * a;
      o.onUpdate?.(s, k, f.age);
    }
  }

  clear(): void {
    for (const f of this.live) {
      f.s.mask = null;
      f.s.visible = false;
      f.s.parent?.removeChild(f.s);
      this.free.push(f.s);
    }
    this.live.length = 0;
  }
}
