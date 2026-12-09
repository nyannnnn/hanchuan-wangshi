// Code-drawn pixel auras: a flat ground ring plus flame tongues rising around a unit, additive. Each unit that ever
// needs one owns a small fixed set of sprites (nothing is allocated per frame); the sprites are hidden when the aura
// is off. Kinds: 'ready' (charge, role colour), 'ult' (big burst during a 绝技), 'rage' (red, under 30% HP), 'boss'
// (gold). The strongest active kind wins. Low quality keeps the ring and a few flames, and skips the quiet charge aura.
import { Container, Sprite, Texture } from 'pixi.js';
import type { UnitView } from '../unitView';
import { BOSS_COLORS, type AuraColors, type AuraKind } from './auraStyle';
import { fxQuality } from './quality';
import { flameFrames, ringFrames } from './textures';
import { glowTexture } from '../vfx';

interface KindStyle { prio: number; flames: number; scale: number; speed: number; ring: number; ringScale: number; alpha: number }
const STYLE: Record<AuraKind, KindStyle> = {
  ready: { prio: 1, flames: 5, scale: 2, speed: 30, ring: 0.5, ringScale: 4, alpha: 0.85 },
  boss: { prio: 2, flames: 7, scale: 2, speed: 34, ring: 0.6, ringScale: 5, alpha: 0.75 },
  rage: { prio: 3, flames: 9, scale: 2, speed: 58, ring: 0.8, ringScale: 4, alpha: 1 },
  ult: { prio: 4, flames: 12, scale: 3, speed: 80, ring: 1, ringScale: 5, alpha: 1 },
};
const MAX_FLAMES = 12;
let rings: Texture[] | null = null;
let glowTex: Texture | null = null;
const RING_TEX = (): Texture[] => rings ?? (rings = ringFrames(2, 0.34)); // built on first use (needs the canvas), then reused

interface Flame { s: Sprite; ph: number; ang: number; sp: number; rad: number }
interface Active { until: number; colors: AuraColors }

class UnitAura {
  readonly root = new Container();
  private readonly ring: Sprite;
  private readonly glow: Sprite;
  private readonly flames: Flame[] = [];
  private readonly kinds = new Map<AuraKind, Active>();
  private k = 0; // eased intensity 0..1
  private t = Math.random() * 10;
  private shown = false;

  constructor(private readonly u: UnitView) {
    this.ring = new Sprite(RING_TEX()[5]);
    this.ring.anchor.set(0.5);
    this.ring.blendMode = 'add';
    this.glow = new Sprite(glowTex ?? (glowTex = glowTexture()));
    this.glow.anchor.set(0.5, 1);
    this.glow.blendMode = 'add';
    this.root.addChild(this.glow, this.ring);
    const f = flameFrames();
    for (let i = 0; i < MAX_FLAMES; i++) {
      const s = new Sprite(f[0]);
      s.anchor.set(0.5, 1);
      s.blendMode = 'add';
      this.root.addChild(s);
      this.flames.push({ s, ph: Math.random(), ang: (i / MAX_FLAMES) * Math.PI * 2 + Math.random() * 0.5, sp: 0.75 + Math.random() * 0.5, rad: 0.55 + Math.random() * 0.5 });
    }
    this.root.visible = false;
  }

  set(kind: AuraKind, until: number, colors: AuraColors): void {
    this.kinds.set(kind, { until, colors });
  }

  stop(kind: AuraKind): void {
    this.kinds.delete(kind);
  }

  clear(): void {
    this.kinds.clear();
    this.k = 0;
    this.root.visible = false;
    this.shown = false;
  }

  has(kind: AuraKind): boolean {
    return this.kinds.has(kind);
  }

  update(dt: number, time: number): void {
    let best: AuraKind | null = null;
    for (const [kind, a] of this.kinds) {
      if (time > a.until) { this.kinds.delete(kind); continue; }
      if (fxQuality.low && kind === 'ready') continue;
      if (!best || STYLE[kind].prio > STYLE[best].prio) best = kind;
    }
    const target = best && this.u.alive ? 1 : 0;
    this.k += (target - this.k) * Math.min(1, dt * (target ? 10 : 5));
    if (this.k < 0.03 && !target) {
      if (this.shown) { this.root.visible = false; this.shown = false; }
      return;
    }
    if (!best) return;
    this.shown = true;
    this.root.visible = true;
    this.t += dt;
    const st = STYLE[best];
    const col = this.kinds.get(best)?.colors ?? BOSS_COLORS;
    const boss = this.u.boss;
    const h = this.u.heightPx;
    const n = fxQuality.low ? Math.min(3, st.flames) : st.flames;
    // flat ring on the ground: flickers between two radii
    const flick = Math.sin(this.t * 22) > 0.2 ? 1 : 0;
    this.ring.texture = RING_TEX()[Math.min(7, st.ringScale + (boss ? 2 : 0) + flick)];
    this.ring.tint = col.core;
    this.ring.alpha = this.k * st.ring * (0.7 + 0.3 * flick);
    this.ring.position.set(0, -3);
    // soft body glow in the aura colour (pulses); the flames and ring sit on top
    const gw = Math.round(h * (best === 'ult' ? 2.1 : 1.5));
    this.glow.width = gw;
    this.glow.height = Math.round(h * 1.5);
    this.glow.tint = col.core;
    this.glow.position.set(0, -4);
    this.glow.alpha = this.k * (best === 'ult' ? 0.7 : 0.4) * (0.8 + 0.2 * Math.sin(this.t * 14));
    const frames = flameFrames();
    const reach = h * (best === 'ult' ? 1.15 : 0.95);
    const sc = st.scale; // whole-pixel scale only
    for (let i = 0; i < this.flames.length; i++) {
      const f = this.flames[i];
      if (i >= n) { f.s.visible = false; continue; }
      f.s.visible = true;
      const life = ((this.t * st.speed * f.sp) / reach + f.ph) % 1; // 0 at the feet .. 1 at the top
      const w = 26 * f.rad * (boss ? 1.35 : 1) * (1 - life * 0.3); // wide enough to clear the body's silhouette
      f.s.position.set(Math.round(Math.cos(f.ang + this.t * 0.6) * w), Math.round(-3 - life * reach + Math.sin(f.ang) * 3));
      f.s.texture = frames[(Math.floor(this.t * 14 + i) | 0) % 4];
      f.s.scale.set(sc);
      f.s.tint = col.core;
      f.s.alpha = this.k * st.alpha * (life > 0.7 ? (1 - life) / 0.3 : 1);
    }
  }
}

/** Owns every unit's aura; the view calls `update` once per game frame. */
export class AuraManager {
  private readonly byUnit = new Map<UnitView, UnitAura>();

  /** Starts (or extends) an aura. `until` is a game time; use Infinity for "until stopped". */
  start(u: UnitView, kind: AuraKind, until: number, colors: AuraColors): void {
    let a = this.byUnit.get(u);
    if (!a) {
      a = new UnitAura(u);
      this.byUnit.set(u, a);
      u.root.addChildAt(a.root, 1); // after the shadow, before the body: the unit stands in front of its own ring
      a.root.zIndex = 0;
    }
    a.set(kind, until, colors);
  }

  stop(u: UnitView, kind: AuraKind): void {
    this.byUnit.get(u)?.stop(kind);
  }

  has(u: UnitView, kind: AuraKind): boolean {
    return this.byUnit.get(u)?.has(kind) ?? false;
  }

  clearUnit(u: UnitView): void {
    this.byUnit.get(u)?.clear();
  }

  clear(): void {
    for (const a of this.byUnit.values()) a.clear();
  }

  update(dt: number, time: number): void {
    for (const [u, a] of this.byUnit) if (u.alive || a.root.visible) a.update(dt, time);
  }
}
