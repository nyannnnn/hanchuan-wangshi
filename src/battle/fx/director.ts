// FX director: plays data-driven recipes (data/fx/*.json) and the fixed boss/victory moments by calling library
// pieces. It only draws. Timing runs on the host's game clock, so hit-stop and slow-mo stretch effects with the fight.
import { Container, Sprite, Text, Texture } from 'pixi.js';
import type { FxOp, FxRecipe, FxWhere } from '../../types';
import { VIRTUAL_H, VIRTUAL_W } from '../../core/stage';
import type { Particles } from '../vfx';
import type { Tweens } from '../tween';
import { ease } from '../tween';
import type { UnitView } from '../unitView';
import { FxLayer } from './layer';
import { C, colorOf } from './palette';
import { fxQuality } from './quality';
import { playPvfx, pvfxExtras, type PlayOpts, type PvfxName, type PvfxSet } from './pvfx';
import * as T from './textures';
import { artDef, artTexture } from '../looks';

export interface FxHost {
  particles: Particles;
  /** game-time timer */
  after(delay: number, fn: () => void): void;
  /** real-time tweens (boss intro, stamp) */
  ui: Tweens;
  shake(amp: number, dur: number): void;
  flash(color: number, alpha: number, dur: number): void;
  invert(frames: number): void;
  hitStop(ms: number): void;
  shockwave(x: number, y: number, strength: number): void;
  units(): Iterable<UnitView>;
  /** effect duration of a skill (seconds) */
  skillDuration(skillId: string): number;
  /** plays a sound by id (recipes' `sfx` op) */
  sfx(name: string): void;
  /** brief slow motion in real seconds (recipes' `slowmo` op) */
  slowmo(sec: number): void;
  /** a short vertical jump of a unit (recipes' `hop` op) */
  hop(u: UnitView, height: number, up: number, down: number): void;
  /** hides a unit, then shows it again at a field position (null = back home) after `hide` seconds, optionally turned around (recipes' `blink` op) */
  blink(u: UnitView, to: { x: number; y: number } | null, hide: number, turned: boolean): void;
}

export interface FxCtx {
  caster: UnitView;
  target?: UnitView;
  index?: number;
  count?: number;
  duration?: number;
}

interface Aura { u: UnitView; until: number; kind: string; color: number; acc: number; pulse: number }

const num = (o: FxOp, k: string, d: number): number => (typeof o[k] === 'number' ? (o[k] as number) : d);
const str = (o: FxOp, k: string, d: string): string => (typeof o[k] === 'string' ? (o[k] as string) : d);
const rnd = (a: number, b: number): number => a + Math.random() * (b - a);
const GROUND_Y = 432;
const TONES_COL: Record<string, number> = { white: C.white, gold: C.gold, ice: C.ice, red: C.red };
const FONT = '"HC Title","PingFang SC","Noto Sans CJK SC","WenQuanYi Zen Hei",sans-serif';

export class FxDirector {
  readonly layer: FxLayer;
  /** clock in game seconds */
  time = 0;
  private readonly auras: Aura[] = [];
  private wall: { x: number; until: number; sprite: Sprite | null } | null = null;
  private wallAcc = 0;
  private wallFlash = 0;
  private stamp: Container | null = null;
  /** vfx_spark_a frames (set by the view once the assets are loaded) */
  spark: Texture[] | null = null;
  /** CC0 PVFX clips (set by the view once the assets are loaded; empty = the code-drawn effects only) */
  pvfx: PvfxSet = {};

  constructor(private readonly host: FxHost, private readonly recipes: Record<string, FxRecipe>, readonly stageFx: Container) {
    this.layer = new FxLayer(fxQuality.low ? 30 : 64);
    T.prewarm();
  }

  /** Plays one imported clip with its pivot at (x, y); false when it is missing. */
  private clip(name: PvfxName, x: number, y: number, o: PlayOpts = {}): boolean {
    return playPvfx(this.layer, this.pvfx[name], x, y, o);
  }

  /** A looping status clip on a unit's feet for `dur` seconds (power-up and berserk auras). */
  statusClip(name: 'power_up_aura' | 'berserk', u: UnitView, dur: number): void {
    const c = this.pvfx[name];
    if (!c || !pvfxExtras()) return;
    playPvfx(this.layer, c, u.cx, u.root.y - 2, { life: dur, loopFps: 1000 / c.ms, additive: false, alpha: 0.9, scale: u.boss ? 2 : 1 });
  }

  /** Speed lines behind a unit that dashes in (they trail the way it runs). */
  dashLines(x: number, y: number, dir: number, dur: number): void {
    if (pvfxExtras()) this.clip('speed_lines', x - dir * 6, y, { flip: dir < 0, life: Math.max(0.2, dur), loopFps: 20, additive: true, alpha: 0.9 });
  }

  /** Skid dust at the feet: dashes and knockback slides. `dir` is the way the unit is travelling. */
  skid(x: number, footY: number, dir: number): void {
    if (this.pvfx.skid_dust) this.clip('skid_dust', x, footY, { flip: dir < 0, speed: 1.6, ground: true, alpha: 0.9 });
  }

  /** A heavy blow throws the target back along a short trail. */
  knockTrail(x: number, y: number, dir: number): void {
    if (pvfxExtras()) this.clip('knockback_trail', x, y, { flip: dir < 0, speed: 1.8, additive: true, alpha: 0.85 });
  }

  recipe(id: string | undefined): FxRecipe | undefined {
    return id ? this.recipes[id] : undefined;
  }

  update(dt: number): void {
    this.time += dt;
    this.layer.update(dt);
    for (let i = this.auras.length - 1; i >= 0; i--) {
      const a = this.auras[i];
      if (this.time > a.until || (!a.u.alive && a.kind !== 'boss')) {
        this.auras.splice(i, 1);
        continue;
      }
      this.tickAura(a, dt);
    }
    if (this.wall) {
      if (this.time > this.wall.until) this.wall = null;
      else {
        this.wallAcc += dt;
        if (this.wallAcc > 0.28) {
          this.wallAcc = 0;
          this.layer.spawn({ tex: T.glintFrames('ice'), x: this.wall.x + rnd(-4, 4), y: rnd(300, 420), life: 0.3, additive: true, fadeOut: 0.5 });
        }
        if (this.wall.sprite) {
          if (this.wallFlash > 0) this.wallFlash -= 1;
          this.wall.sprite.tint = this.wallFlash > 0 ? 0xffffff : 0xd8e4ff;
        }
      }
    }
  }

  /** Drops everything (skip button). */
  clear(): void {
    this.layer.clear();
    this.auras.length = 0;
    this.wall = null;
  }

  // --- recipe playback ---------------------------------------------------------------------------------

  cast(skillId: string, c: FxCtx): void {
    const r = this.recipe(skillId);
    if (r?.cast) this.runOps(r.cast, { ...c, duration: this.host.skillDuration(skillId) });
  }

  attack(skillId: string, c: FxCtx): void {
    const r = this.recipe(skillId);
    if (r?.attack) this.runOps(r.attack, { ...c, duration: this.host.skillDuration(skillId) });
  }

  hit(skillId: string, c: FxCtx): void {
    const r = this.recipe(skillId);
    if (r?.hit) this.runOps(r.hit, { ...c, duration: this.host.skillDuration(skillId) });
  }

  private runOps(ops: FxOp[], c: FxCtx): void {
    for (const op of ops) {
      const d = op.t ?? 0;
      if (d <= 0) this.run(op, c);
      else this.host.after(d, () => this.run(op, c));
    }
  }

  private dirOf(c: FxCtx): 1 | -1 {
    return c.caster.side === 'ally' ? 1 : -1;
  }

  private team(c: FxCtx, mine: boolean): UnitView[] {
    const side = mine ? c.caster.side : c.caster.side === 'ally' ? 'enemy' : 'ally';
    return [...this.host.units()].filter((u) => u.side === side && u.alive);
  }

  private pts(at: FxWhere | undefined, c: FxCtx): { x: number; y: number; u?: UnitView }[] {
    const cs = c.caster;
    const tg = c.target ?? cs;
    const wx = this.wall?.x ?? (cs.side === 'ally' ? 178 : 182);
    switch (at ?? 'caster') {
      case 'caster': return [{ x: cs.cx, y: cs.cy, u: cs }];
      case 'casterFoot': return [{ x: cs.cx, y: cs.root.y, u: cs }];
      case 'target': return [{ x: tg.cx, y: tg.cy, u: tg }];
      case 'targetFoot':
      case 'hitFoot': return [{ x: tg.cx, y: tg.root.y, u: tg }];
      case 'between': return [{ x: (cs.cx + tg.cx) / 2, y: (cs.cy + tg.cy) / 2 }];
      case 'wall': return [{ x: wx, y: 366 }];
      case 'wallBase': return [{ x: wx, y: GROUND_Y - 4 }];
      case 'eachAlly': return this.team(c, true).map((u) => ({ x: u.cx, y: u.cy, u }));
      case 'eachEnemy': return this.team(c, false).map((u) => ({ x: u.cx, y: u.cy, u }));
      case 'allies': {
        const l = this.team(c, true);
        return [{ x: l.reduce((s, u) => s + u.cx, 0) / Math.max(1, l.length), y: 366 }];
      }
      case 'enemies': {
        const l = this.team(c, false);
        return [{ x: l.reduce((s, u) => s + u.cx, 0) / Math.max(1, l.length), y: 366 }];
      }
      default: return [{ x: VIRTUAL_W / 2, y: 360 }];
    }
  }

  private run(op: FxOp, c: FxCtx): void {
    const stagger = num(op, 'stagger', 0);
    this.pts(op.at, c).forEach((p, i) => {
      if (i === 0 || stagger <= 0) this.apply(op, c, p, i);
      else this.host.after(i * stagger, () => this.apply(op, c, p, i));
    });
  }

  private apply(op: FxOp, c: FxCtx, p: { x: number; y: number; u?: UnitView }, i: number): void {
    const dir = this.dirOf(c);
    const x = p.x + num(op, 'dx', 0) * dir + (typeof op.jx === 'number' ? rnd(-op.jx, op.jx) : 0);
    const y = p.y + num(op, 'dy', 0) + (typeof op.jy === 'number' ? rnd(-op.jy, op.jy) : 0);
    const tint = colorOf(op.color as string | undefined);
    const toneName = str(op, 'tone', 'white');
    switch (op.op) {
      case 'flash': this.host.flash(tint, num(op, 'alpha', 0.4), num(op, 'dur', 0.12)); if (op.invert) this.host.invert(2); break;
      case 'shake': this.host.shake(num(op, 'amp', 4), num(op, 'dur', 0.25)); break;
      case 'hitstop': this.host.hitStop(num(op, 'ms', 60)); break;
      case 'shockwave': this.shockwave(x, y, num(op, 'strength', 1)); break;
      case 'burst': this.burst(x, y, op, dir); break;
      case 'ring': this.ring(x, y, tint, op); break;
      case 'star': this.layer.spawn({ tex: T.starburst(toneName), x, y, life: num(op, 'life', 0.22), scale: num(op, 'scale', 1), additive: true, fadeOut: 0.25 }); break;
      case 'pop': this.layer.spawn({ tex: T.popFrames(), x, y, life: num(op, 'life', 0.14), scale: num(op, 'scale', 1), tint, additive: true, fadeOut: 0.2 }); break;
      case 'glint': this.layer.spawn({ tex: T.glintFrames(toneName), x: x + rnd(-6, 6) * num(op, 'spread', 0), y: y + rnd(-6, 6) * num(op, 'spread', 0), life: num(op, 'life', 0.3), scale: num(op, 'scale', 1), additive: true, fadeOut: 0.4 }); break;
      case 'debris': this.debris(x, y, num(op, 'count', 12)); break;
      case 'puff': this.puffs(x, y, num(op, 'count', 3), num(op, 'spread', 14)); break;
      case 'crack': this.layer.spawn({ tex: T.crack(), x, y, life: num(op, 'life', 3.2), scale: num(op, 'scale', 1), ground: true, alpha: 0.9, fadeOut: 0.2, anchor: [0.5, 0.5] }); break;
      case 'slash': this.slash(x, y, op, c, i); break;
      case 'speedlines': this.speedLines(x, y, op, dir); break;
      case 'afterimage': this.afterimages(p.u ?? c.caster, num(op, 'count', 3), num(op, 'gap', 10), num(op, 'life', 0.35), colorOf(op.color as string | undefined, C.ice), dir); break;
      case 'trail': this.trail(p.u ?? c.caster, num(op, 'dur', 0.2), num(op, 'every', 0.03), colorOf(op.color as string | undefined, C.ice)); break;
      case 'aura': if (p.u) this.addAura(p.u, str(op, 'kind', 'attack'), tint, typeof op.dur === 'number' ? op.dur : (c.duration ?? 6)); break;
      case 'wall': this.slamWall(typeof op.dur === 'number' ? op.dur : (c.duration ?? 3), num(op, 'x', c.caster.side === 'ally' ? 178 : 182)); break;
      case 'grid': this.sweepGrid(c, num(op, 'sweep', 0.7), typeof op.dur === 'number' ? op.dur : (c.duration ?? 6) * 0.35, tint); break;
      case 'rain': this.rain(str(op, 'kind', 'mix'), num(op, 'dur', 1.8), num(op, 'rate', 10)); break;
      case 'stars': this.stunStars(p.u ?? c.target ?? c.caster, typeof op.dur === 'number' ? op.dur : (c.duration ?? 1.5)); break;
      case 'swing': this.swing(c, num(op, 'dur', 0.2)); break;
      case 'clip': this.clipOp(op, c, x, y, dir); break;
      case 'sfx': this.host.sfx(str(op, 'name', 'hit')); break;
      case 'slowmo': this.host.slowmo(num(op, 'dur', 0.4)); break;
      case 'line': this.lineOp(op, c, x, y, tint); break;
      case 'gun': this.gunOp(op, c, dir); break;
      case 'beam': this.beamOp(op, c, x, y, dir); break;
      case 'hop': this.host.hop(p.u ?? c.caster, num(op, 'h', 20), num(op, 'up', 0.14), num(op, 'down', 0.12)); break;
      case 'blink': this.blinkOp(op, c, dir); break;
      default: break;
    }
  }

  // --- S20 recipe ops: PVFX clips, sounds, tactical and laser lines ---------------------------------------

  /** `clip`: plays an imported PVFX clip by name at the point (scale/speed/life/additive/alpha/ground; flips for enemy casters). */
  private clipOp(op: FxOp, c: FxCtx, x: number, y: number, dir: number): void {
    const name = str(op, 'name', '') as PvfxName;
    if (op.extra === true && !pvfxExtras()) return;
    this.clip(name, x, y, {
      flip: op.noflip === true ? undefined : dir < 0, scale: num(op, 'scale', 1), speed: typeof op.speed === 'number' ? op.speed : undefined,
      life: typeof op.life === 'number' ? op.life : undefined, additive: op.additive === true, alpha: typeof op.alpha === 'number' ? op.alpha : undefined,
      ground: op.ground === true, loopFps: typeof op.loopFps === 'number' ? op.loopFps : undefined,
    });
    void c;
  }

  /** `line`: a thin line from the caster to the point that draws itself in (tactical arrows, laser sightlines), with a clip at the far end. */
  private lineOp(op: FxOp, c: FxCtx, x: number, y: number, tint: number): void {
    const x0 = c.caster.cx + this.dirOf(c) * num(op, 'fromDx', 0);
    const y0 = c.caster.cy + num(op, 'fromDy', 0);
    const len = Math.hypot(x - x0, y - y0);
    const ang = Math.atan2(y - y0, x - x0);
    const draw = num(op, 'draw', 0.25);
    const thick = num(op, 'thick', 1);
    const dash = op.dashed === true;
    this.layer.spawn({
      tex: Texture.WHITE, rect: [1, thick], x: x0, y: y0, life: num(op, 'life', 0.8), tint, additive: true, alpha: num(op, 'alpha', 0.9), fadeOut: 0.25, anchor: [0, 0.5],
      onUpdate: (s, _k, age) => {
        s.rotation = ang;
        s.width = Math.max(1, Math.round(len * Math.min(1, age / draw)));
        s.height = thick;
        if (dash) s.alpha = Math.floor(age * 18) % 2 === 0 ? 0.9 : 0.45;
      },
    });
    const end = str(op, 'end', '');
    if (end) this.host.after(draw, () => this.clip(end as PvfxName, x, y, { life: typeof op.endLife === 'number' ? op.endLife : undefined, scale: num(op, 'endScale', 1), additive: true, loopFps: typeof op.endFps === 'number' ? op.endFps : undefined }));
  }

  /** `gun`: the caster's gun, drawn in the hand for `life` seconds. It follows the unit, tilts up a little and kicks back at `kickAt`. */
  private gunOp(op: FxOp, c: FxCtx, dir: number): void {
    const id = str(op, 'art', 'gun_pistol');
    const art = artDef(id);
    const tex = artTexture(id);
    if (!art || !tex) return;
    const u = c.caster;
    const dx = num(op, 'dx', 12);
    const dy = num(op, 'dy', -8);
    const recoil = num(op, 'recoil', 0);
    const kick = typeof op.kickAt === 'number' ? op.kickAt : -1;
    const tilt = (num(op, 'tilt', 0) * Math.PI) / 180;
    const scale = Math.max(1, Math.round(num(op, 'scale', 1)));
    this.layer.spawn({
      tex, x: u.cx, y: u.cy, life: num(op, 'life', 0.5), scale, flipX: dir < 0, anchor: [art.pivot[0] / tex.width, art.pivot[1] / tex.height], fadeOut: 0.08,
      onUpdate: (s, _k, age) => {
        const kk = kick >= 0 && age >= kick ? Math.max(0, 1 - (age - kick) / 0.14) : 0;
        s.position.set(Math.round(u.cx + dir * (dx - recoil * kk)), Math.round(u.cy + dy - kk * 1));
        s.rotation = dir * (tilt - kk * 0.12);
      },
    });
  }

  /** `beam`: a bright shot line from the caster to the point, or on through it to the edge of the field (`to: "edge"`), drawn in a few layers so it reads as one thick beam. */
  private beamOp(op: FxOp, c: FxCtx, x: number, y: number, dir: number): void {
    const x0 = c.caster.cx + dir * num(op, 'fromDx', 18);
    const y0 = c.caster.cy + num(op, 'fromDy', -6);
    const ang = Math.atan2(y - y0, x - x0);
    const edge = str(op, 'to', 'target') === 'edge';
    const len = edge ? Math.abs((dir > 0 ? VIRTUAL_W + 10 - x0 : x0 + 10) / Math.cos(ang)) : Math.hypot(x - x0, y - y0);
    const draw = num(op, 'draw', 0.06);
    const life = num(op, 'life', 0.4);
    const dashed = op.dashed === true;
    const layers: [number, string, number][] = Array.isArray(op.layers) ? (op.layers as [number, string, number][]) : [[3, 'white', 1]];
    for (const [thick, color, alpha] of layers) {
      this.layer.spawn({
        tex: Texture.WHITE, rect: [1, thick], x: x0, y: y0, life, tint: colorOf(color), additive: true, alpha, fadeOut: 0.6, anchor: [0, 0.5],
        onUpdate: (s, _k, age) => {
          s.rotation = ang;
          s.width = Math.max(1, Math.round(len * Math.min(1, age / draw)));
          s.height = thick;
          if (dashed) s.alpha = alpha * (Math.floor(age * 22) % 2 === 0 ? 1 : 0.4);
        },
      });
    }
  }

  /** `blink`: the caster vanishes and shows up behind the enemy line (`to: "behind"`) or back home (`to: "home"`), turned around while it is back there. */
  private blinkOp(op: FxOp, c: FxCtx, dir: number): void {
    const u = c.caster;
    const hide = num(op, 'hide', 0.12);
    if (str(op, 'to', 'behind') === 'home') {
      this.host.blink(u, null, hide, false);
      return;
    }
    const foes = this.team(c, false);
    if (!foes.length) return;
    const far = foes.reduce((m, f) => (dir > 0 ? Math.max(m, f.cx) : Math.min(m, f.cx)), dir > 0 ? -Infinity : Infinity);
    const y = foes.reduce((s, f) => s + f.root.y, 0) / foes.length;
    this.host.blink(u, { x: far + dir * num(op, 'behind', 26), y }, hide, true);
  }

  /** The bounty mark: a looping reticle clip that follows the marked unit. */
  markTarget(u: UnitView, dur: number): void {
    const c = this.pvfx.target_mark;
    if (!c) return;
    this.layer.spawn({
      tex: this.pvfx.target_mark!.frames, x: u.cx, y: u.headY - 6, life: dur, fps: 1000 / c.ms, additive: true, alpha: 0.95, anchor: [c.pivot[0] / c.w, c.pivot[1] / c.h], fadeOut: 0.05,
      onUpdate: (sp) => { if (u.alive) sp.position.set(Math.round(u.cx), Math.round(u.headY - 6)); else sp.alpha = 0; },
    });
  }

  /** A looping clip pinned to a unit for `dur` seconds (bleeding drips, haste, regen). */
  pinClip(name: PvfxName, u: UnitView, dur: number, dy = -4): void {
    const c = this.pvfx[name];
    if (!c || !pvfxExtras()) return;
    this.layer.spawn({
      tex: c.frames, x: u.cx, y: u.root.y + dy, life: dur, fps: 1000 / c.ms, additive: true, alpha: 0.9, anchor: [c.pivot[0] / c.w, c.pivot[1] / c.h], fadeOut: 0.1,
      onUpdate: (sp) => { if (u.alive) sp.position.set(Math.round(u.cx), Math.round(u.root.y + dy)); else sp.alpha = 0; },
    });
  }

  /** One burst of a clip on a unit (heal plus, buff arrows). */
  popClip(name: PvfxName, u: UnitView, dy = -10, o: PlayOpts = {}): void {
    this.clip(name, u.cx, u.root.y + dy, o);
  }

  // --- pieces -------------------------------------------------------------------------------------------

  private burst(x: number, y: number, op: FxOp, dir: number): void {
    const colors = (Array.isArray(op.colors) ? (op.colors as string[]) : [str(op, 'color', 'white')]).map((s) => colorOf(s));
    const ang = Array.isArray(op.angle) ? (op.angle as number[]) : [0, 360];
    const flip = op.mirror && dir < 0;
    const a0 = ((flip ? 180 - ang[1] : ang[0]) * Math.PI) / 180;
    const a1 = ((flip ? 180 - ang[0] : ang[1]) * Math.PI) / 180;
    const rng = (k: string, d: [number, number]) => (Array.isArray(op[k]) ? (op[k] as [number, number]) : d);
    this.host.particles.burst(x, y, {
      count: num(op, 'count', 8), color: colors, speed: rng('speed', [40, 120]), angle: [a0, a1], gravity: num(op, 'gravity', 0),
      drag: num(op, 'drag', 0), life: rng('life', [0.3, 0.6]), size: rng('size', [2, 3]), additive: op.additive === true, grow: num(op, 'grow', 0),
      floor: typeof op.floor === 'number' ? (op.floor as number) : op.floor === true ? y + 14 : undefined, bounce: num(op, 'bounce', 0.4),
    });
  }

  private ring(x: number, y: number, tint: number, op: FxOp): void {
    const flat = op.flat !== false;
    this.layer.spawn({
      tex: T.ringFrames(num(op, 'thick', 2), flat ? 0.34 : 1), x, y, life: num(op, 'life', 0.4), tint, additive: true, scale: num(op, 'scale', 1),
      fadeOut: 0.5, ground: flat && op.ground === true,
    });
  }

  private slash(x: number, y: number, op: FxOp, c: FxCtx, i: number): void {
    const dir = this.dirOf(c);
    const zig = op.zigzag ? (i + (c.index ?? 0)) % 2 === 0 ? 1 : -1 : 1;
    let ang = num(op, 'angle', 20) * zig + (op.jitter ? rnd(-num(op, 'jitter', 0), num(op, 'jitter', 0)) : 0);
    if (dir < 0) ang = 180 - ang;
    this.layer.spawn({
      tex: T.crescent(ang, str(op, 'tone', 'white'), op.big === true), x, y, life: num(op, 'life', 0.14), scale: num(op, 'scale', 1), scaleEnd: num(op, 'scaleEnd', num(op, 'scale', 1)),
      additive: op.add !== false, fadeOut: 0.6,
    });
  }

  private speedLines(x: number, y: number, op: FxOp, dir: number): void {
    const n = Math.max(2, Math.round(num(op, 'count', 8) * fxQuality.mult));
    const col = colorOf(op.color as string | undefined, C.white);
    const along = op.reverse ? -dir : dir;
    for (let k = 0; k < n; k++) {
      const w = Math.round(rnd(18, 54));
      this.layer.spawn({
        tex: Texture.WHITE, rect: [w, Math.random() < 0.3 ? 2 : 1], x: x + rnd(-70, 70), y: y + rnd(-46, 46), vx: -along * rnd(500, 900), life: num(op, 'life', 0.3),
        tint: col, additive: true, alpha: rnd(0.5, 0.95), fadeOut: 0.5, anchor: [0.5, 0.5],
      });
    }
  }

  /** One afterimage: the unit's current pose as a flat tinted silhouette. Skipped when the pool is busy, so hits never starve. */
  private ghost(u: UnitView, x: number, y: number, tint: number, life: number, alpha = 0.55): void {
    if (this.layer.count > 44) return;
    this.layer.spawn({ tex: u.silTex, x, y, life, tint, additive: true, alpha: alpha * 0.6, anchor: [0.5, 1], flipX: u.flipped, fadeOut: 1 });
  }

  private afterimages(u: UnitView, count: number, gap: number, life: number, tint: number, dir: number): void {
    if (fxQuality.low) return;
    for (let k = 1; k <= count; k++) this.ghost(u, u.root.x - dir * gap * k, u.root.y + ((k % 2) * 2 - 1) * 2, tint, life * (1 + k * 0.12), 0.6 - k * 0.1);
  }

  /** A ghost every `every` seconds while a fast unit moves. */
  trail(u: UnitView, dur: number, every: number, tint: number): void {
    if (fxQuality.low) return;
    const step = (left: number) => {
      if (left <= 0 || !u.alive) return;
      this.ghost(u, u.root.x, u.root.y, tint, 0.22, 0.5);
      this.host.after(every, () => step(left - every));
    };
    step(dur);
  }

  /** Every hit: a pop frame, a smear on melee, a starburst + colour inversion on crits, kick-up on heavy ones. */
  hitFx(o: { x: number; y: number; footY: number; dir: number; crit: boolean; heavy: boolean; melee: boolean }): void {
    const { x, y } = o;
    const tone = o.crit ? 'gold' : 'white';
    const flip = o.dir < 0;
    // CC0 impact clips (S18); the code-drawn pop and spark remain the fallback and the quiet-quality layer
    const art = !!this.pvfx.punch_hit;
    if (art) {
      if (o.crit) this.clip('crit_hit', x, y, { flip, speed: 1.7 });
      else this.clip('punch_hit', x, y, { flip, speed: o.heavy ? 1.3 : 1.7, scale: 1 });
    } else {
      this.layer.spawn({ tex: T.popFrames(), x, y, life: 0.12, scale: o.heavy ? 2 : 1, tint: o.crit ? C.gold : C.white, additive: true, fadeOut: 0.3 });
      if (this.spark) this.layer.spawn({ tex: this.spark, x, y, life: o.heavy ? 0.24 : 0.18, scale: o.heavy ? 2 : 1, tint: o.crit ? C.cream : 0xffffff, additive: true, fadeOut: 0.3 });
    }
    if (o.melee) {
      this.smear(x - o.dir * 4, y, o.dir, tone, o.heavy ? 4 : 2);
      if (art && pvfxExtras()) {
        if (o.heavy) this.clip('axe_smear', x - o.dir * 10, y, { flip, speed: 2.2, additive: true, alpha: 0.9 });
        else if (Math.random() < 0.5) this.clip('quickdraw_slash', x - o.dir * 6, y, { flip, speed: 2.4, additive: true, alpha: 0.85 });
      } else {
        const ang = (o.dir > 0 ? 180 : 0) + (Math.random() < 0.5 ? -1 : 1) * (20 + Math.random() * 25);
        this.layer.spawn({ tex: T.crescent(ang, tone, o.heavy), x: x - o.dir * 6, y, life: 0.12, additive: true, fadeOut: 0.6, scaleEnd: 1 });
      }
    }
    if (o.crit) {
      if (!art) this.layer.spawn({ tex: T.starburst('gold'), x, y, life: 0.2, scale: 2, additive: true, fadeOut: 0.3 });
      else if (pvfxExtras()) this.clip('uppercut', x, o.footY - 2, { flip, speed: 1.6, alpha: 0.95 });
      this.host.invert(2);
      this.host.flash(C.gold, 0.22, 0.1);
      this.host.particles.burst(x, y, { count: 6, color: [C.cream, C.gold], speed: [140, 280], life: [0.1, 0.2], size: [1, 2], additive: true, drag: 4 });
    } else if (o.heavy && !art) {
      this.layer.spawn({ tex: T.starburst('white'), x, y, life: 0.16, scale: 1, additive: true, fadeOut: 0.3 });
    }
    if (o.heavy) {
      if (!(art && this.clip('shockwave_ring', x, o.footY - 2, { speed: 2, ground: true, alpha: 0.9 }))) {
        this.layer.spawn({ tex: T.ringFrames(2, 0.34).slice(0, 5), x: o.x, y: o.footY - 2, life: 0.3, tint: C.white, additive: true, fadeOut: 0.5, ground: true });
      }
      this.kick(o.x, o.footY - 2, o.dir, true);
    } else if (Math.random() < 0.4) this.kick(o.x, o.footY - 2, o.dir, false);
  }

  /** Streaks along the blow's direction (smear on a swing): thin additive lines that trail off behind it. */
  smear(x: number, y: number, dir: number, toneName: string, n: number): void {
    if (this.layer.count > 52) return;
    const col = TONES_COL[toneName] ?? C.white;
    const k = fxQuality.low ? Math.max(1, n >> 1) : n;
    for (let i = 0; i < k; i++) {
      const w = Math.round(rnd(22, 44));
      this.layer.spawn({
        tex: Texture.WHITE, rect: [w, i % 2 ? 1 : 2], x: x - dir * rnd(2, 10), y: y + (i - (k - 1) / 2) * 5 + rnd(-2, 2), vx: -dir * rnd(60, 160), life: 0.13,
        tint: col, additive: true, alpha: 0.9, fadeOut: 0.7, anchor: [dir > 0 ? 1 : 0, 0.5],
      });
    }
  }

  /** 绝技 landing: a coloured ground ring and a tall flat ring, so the blow reads as a shockwave in the role's colour. */
  impactRing(x: number, footY: number, colour: number): void {
    if (this.pvfx.ground_slam && pvfxExtras()) this.clip('ground_slam', x, footY, { speed: 1.6, ground: true });
    this.layer.spawn({ tex: T.ringFrames(3, 0.34), x, y: footY - 2, life: 0.5, tint: colour, additive: true, scale: 2, fadeOut: 0.5, ground: true });
    this.layer.spawn({ tex: T.ringFrames(2, 1), x, y: footY - 28, life: 0.32, tint: colour, additive: true, scale: 1, fadeOut: 0.5 });
  }

  /** Snow/slush kicked up at the feet; dashes, landings and knockbacks use it. */
  kick(x: number, y: number, dir: number, strong = false): void {
    const n = strong ? 10 : 5;
    this.host.particles.burst(x, y, {
      count: n, color: [C.white, C.fog, C.steel], speed: [30, strong ? 150 : 90], angle: [dir > 0 ? -Math.PI * 0.95 : -Math.PI * 0.55, dir > 0 ? -Math.PI * 0.45 : -Math.PI * 0.05],
      gravity: 380, life: [0.3, 0.6], size: [2, 3], floor: y + 6, bounce: 0.25,
    });
    if (this.pvfx.dust_puff && pvfxExtras()) {
      if (strong && this.pvfx.landing_dust) this.clip('landing_dust', x, y, { flip: dir < 0, speed: 1.7, ground: true, alpha: 0.95 });
      else if (Math.random() < 0.6) this.clip('dust_puff', x - dir * 4, y, { flip: dir < 0, speed: 1.7, ground: true, alpha: 0.9 });
      return;
    }
    this.puffs(x - dir * 4, y, strong ? 2 : 1, 8);
  }

  private puffs(x: number, y: number, n: number, spread: number): void {
    for (let k = 0; k < n; k++) {
      this.layer.spawn({
        tex: T.puffFrames(), x: x + rnd(-spread, spread), y: y + rnd(-3, 1), vy: -rnd(8, 22), life: rnd(0.35, 0.55), tint: 0xdfe8f5, alpha: 0.85, fadeOut: 0.5,
        anchor: [0.5, 1], ground: true,
      });
    }
  }

  /** Brick debris with a bounce on the ground (heavy hits and the boss finish). */
  debris(x: number, y: number, count: number, colors: number[] = [C.brick, C.brickDark, C.clay, C.ink]): void {
    this.host.particles.burst(x, y, {
      count, color: colors, speed: [90, 260], angle: [-Math.PI * 0.95, -Math.PI * 0.05], gravity: 640, life: [0.6, 1.1], size: [3, 5], floor: y + 22, bounce: 0.45,
    });
  }

  private swing(c: FxCtx, dur: number): void {
    const cs = c.caster;
    const dir = this.dirOf(c);
    const degs = [-110, -80, -30, 25, 70].map((d) => (dir < 0 ? 180 - d : d));
    const hx = cs.cx + dir * 4;
    const hy = cs.cy - 6;
    this.layer.spawn({ tex: degs.map((d) => T.brick(d)), x: hx, y: hy, life: dur, fadeOut: 0.05, scale: 2, onUpdate: (s) => s.position.set(Math.round(cs.cx + dir * 4), Math.round(cs.cy - 6)) });
    // smear behind the swing
    for (const [t, a] of [[0.4, -45], [0.7, 20]] as [number, number][]) {
      this.host.after(dur * t, () => this.layer.spawn({
        tex: T.crescent(dir < 0 ? 180 - a : a, 'white', true), x: hx + dir * 16, y: hy + 6, life: 0.12, additive: true, fadeOut: 0.7,
      }));
    }
  }

  private stunStars(u: UnitView, dur: number): void {
    const n = fxQuality.low ? 2 : 3;
    for (let k = 0; k < n; k++) {
      const ph = (k / n) * Math.PI * 2;
      this.layer.spawn({
        tex: T.stunStar(), x: u.cx, y: u.headY, life: dur, fadeOut: 0.1, scale: 1,
        onUpdate: (s, _k, age) => {
          const a = ph + age * 6;
          s.position.set(Math.round(u.cx + Math.cos(a) * 14), Math.round(u.headY + 10 + Math.sin(a) * 4));
          s.alpha = !u.alive ? 0 : Math.sin(a) > 0 ? 1 : 0.7;
        },
      });
    }
  }

  // --- statuses ------------------------------------------------------------------------------------------

  private addAura(u: UnitView, kind: string, color: number, dur: number): void {
    const ex = this.auras.find((a) => a.u === u && a.kind === kind);
    if (ex) { ex.until = this.time + dur; return; }
    this.auras.push({ u, kind, color, until: this.time + dur, acc: 0, pulse: 0 });
    this.layer.spawn({ tex: T.ringFrames(2, 0.34), x: u.cx, y: u.root.y - 2, life: 0.45, tint: color, additive: true, scale: 1, fadeOut: 0.5 });
  }

  private tickAura(a: Aura, dt: number): void {
    const u = a.u;
    a.acc += dt;
    a.pulse += dt;
    const step = fxQuality.low ? 0.3 : 0.14;
    if (a.acc > step) {
      a.acc = 0;
      const x = u.cx + rnd(-11, 11);
      if (a.kind === 'attack' || a.kind === 'crit') {
        this.layer.spawn({ tex: a.kind === 'attack' ? T.arrowUp('gold') : T.glintFrames('gold'), x, y: u.root.y - 4, vy: -rnd(28, 44), life: 0.7, fadeOut: 0.5, additive: a.kind === 'crit', alpha: 0.95 });
      } else if (a.kind === 'boss') {
        this.host.particles.burst(u.cx + rnd(-16, 16), u.root.y - 6, { count: 2, color: [C.red, C.ember, C.orange], speed: [20, 60], angle: [-Math.PI * 0.65, -Math.PI * 0.35], life: [0.5, 0.9], size: [2, 3], additive: true, gravity: -40 });
      }
    }
    if (a.pulse > (a.kind === 'boss' ? 0.9 : 1.0)) {
      a.pulse = 0;
      if (a.kind === 'attack' || a.kind === 'crit') this.statusClip('power_up_aura', u, 0.7);
      this.layer.spawn({ tex: T.ringFrames(2, 0.34).slice(0, 5), x: u.cx, y: u.root.y - 2, life: 0.5, tint: a.color, additive: true, fadeOut: 0.5, scale: u.boss ? 2 : 1 });
    }
  }

  /** The boss keeps a red flame aura for the rest of the fight. */
  bossAura(u: UnitView): void {
    this.addAura(u, 'boss', C.red, 9999);
  }

  // --- big set pieces --------------------------------------------------------------------------------

  private shockwave(x: number, y: number, strength: number): void {
    this.layer.spawn({ tex: T.ringFrames(3, 0.34), x, y: GROUND_Y - 6, life: 0.55, tint: C.white, additive: true, scale: 3, fadeOut: 0.5, ground: true });
    this.host.shockwave(x, y, strength);
  }

  private slamWall(dur: number, x: number): void {
    const FALL = 0.14;
    const sprite = this.layer.spawn({
      tex: T.shieldWall(), x, y: GROUND_Y - 150, life: dur + 0.5, anchor: [0.5, 1], fadeOut: 0.5 / (dur + 0.5), scale: 1,
      onUpdate: (s, _k, age) => {
        const k = Math.min(1, age / FALL);
        const bounce = age > FALL && age < FALL + 0.12 ? -Math.round(Math.sin(((age - FALL) / 0.12) * Math.PI) * 4) : 0;
        s.y = Math.round(GROUND_Y - 150 + 150 * k * k + bounce);
      },
    });
    this.wall = { x, until: this.time + dur, sprite };
    this.host.after(FALL, () => {
      this.host.shake(7, 0.35);
      this.host.hitStop(60);
      this.host.flash(C.ice, 0.35, 0.12);
      this.layer.spawn({ tex: T.crack(), x, y: GROUND_Y - 6, life: dur + 0.3, ground: true, scale: 1, fadeOut: 0.2 });
      this.layer.spawn({ tex: T.ringFrames(3, 0.34), x, y: GROUND_Y - 4, life: 0.5, tint: C.ice, additive: true, scale: 2, fadeOut: 0.5, ground: true });
      this.kick(x, GROUND_Y - 6, 1, true);
      this.kick(x, GROUND_Y - 6, -1, true);
      this.puffs(x, GROUND_Y - 4, 4, 22);
    });
  }

  /** A hit on the block-all wall: sparks fly off it. Returns true if a wall was up. */
  ping(_x: number, y: number, fromRight: boolean): boolean {
    const w = this.wall;
    if (!w) return false;
    const face = w.x + (fromRight ? 8 : -8);
    const dir = fromRight ? 1 : -1;
    this.host.particles.burst(face, y, { count: 9, color: [C.white, C.ice, C.cream], speed: [90, 230], angle: [dir > 0 ? -Math.PI * 0.35 : Math.PI * 0.65, dir > 0 ? Math.PI * 0.35 : Math.PI * 1.35], gravity: 380, life: [0.2, 0.4], size: [2, 3], additive: true });
    this.layer.spawn({ tex: T.popFrames(), x: face, y, life: 0.14, tint: C.ice, additive: true, scale: 1 });
    this.layer.spawn({ tex: T.starburst('ice'), x: face, y, life: 0.16, additive: true, fadeOut: 0.3, scale: 1 });
    this.wallFlash = 2;
    this.host.shake(1.5, 0.1);
    return true;
  }

  private sweepGrid(c: FxCtx, sweep: number, hold: number, tint: number): void {
    const mask = new Sprite(Texture.WHITE);
    mask.height = VIRTUAL_H;
    mask.width = 0;
    mask.y = 0;
    this.layer.air.addChild(mask);
    const bar = this.layer.spawn({ tex: Texture.WHITE, rect: [2, 150], x: 0, y: 360, life: sweep + 0.05, additive: true, fadeOut: 0.3, tint: C.white, anchor: [0.5, 0.5] });
    const s = this.layer.spawn({
      tex: T.tacticalGrid(), x: 0, y: 285, anchor: [0, 0], life: sweep + hold, additive: true, tint, alpha: 0.7, fadeOut: 0.25,
      onUpdate: (sp, _k, age) => {
        const w = Math.min(VIRTUAL_W, Math.round((age / sweep) * VIRTUAL_W));
        mask.width = w;
        if (bar && age < sweep) bar.x = w;
        sp.mask = mask;
      },
      onDone: () => mask.destroy(),
    });
    if (!s) mask.destroy();
    // as the sweep reaches each ally: a ground ring and a burst of arrows
    for (const u of this.team(c, true)) {
      this.host.after((u.cx / VIRTUAL_W) * sweep, () => {
        if (!u.alive) return;
        this.layer.spawn({ tex: T.ringFrames(2, 0.34).slice(0, 5), x: u.cx, y: u.root.y - 2, life: 0.4, tint: C.ice, additive: true, scale: 1, fadeOut: 0.5 });
        this.host.particles.burst(u.cx, u.root.y - 8, { count: 6, color: [C.ice, C.white, C.gold], speed: [30, 80], angle: [-Math.PI * 0.8, -Math.PI * 0.2], life: [0.3, 0.6], size: [2, 2], additive: true });
      });
    }
  }

  private rain(kind: string, dur: number, rate: number): void {
    const notes = T.banknote();
    const coins = T.coin();
    const per = 1 / rate;
    const drop = (left: number) => {
      if (left <= 0) return;
      const isCoin = kind === 'coin' || (kind === 'mix' && Math.random() < 0.45);
      const x = rnd(8, VIRTUAL_W - 8);
      const landY = rnd(330, 424);
      const vy = rnd(190, 280);
      const startY = rnd(-30, -6);
      const ph = Math.random() * 6;
      this.layer.spawn({
        tex: isCoin ? coins : notes, x, y: startY, vy, life: (landY - startY) / vy, fps: isCoin ? 14 : 8, fadeOut: 0.08, scale: 2,
        onUpdate: (s, _k, age) => s.position.set(Math.round(s.x + (isCoin ? 0 : Math.sin(age * 5 + ph) * 7)), s.y),
        onDone: () => {
          this.layer.spawn({ tex: T.glintFrames('gold'), x, y: landY, life: 0.28, additive: true, fadeOut: 0.5 });
          if (isCoin) this.host.particles.burst(x, landY, { count: 2, color: [C.gold, C.cream], speed: [20, 60], angle: [-Math.PI * 0.9, -Math.PI * 0.1], gravity: 300, life: [0.2, 0.35], size: [1, 2], additive: true });
        },
      });
      this.host.after(per * rnd(0.6, 1.4), () => drop(left - per));
    };
    drop(dur);
    // gold glints twinkle in the air over the field
    for (let k = 0; k < 8; k++) {
      this.host.after(k * (dur / 8), () => this.layer.spawn({ tex: T.glintFrames('gold'), x: rnd(20, 340), y: rnd(250, 420), life: 0.35, additive: true, scale: Math.random() < 0.3 ? 2 : 1, fadeOut: 0.5 }));
    }
    this.host.flash(C.gold, 0.18, 0.4);
  }

  // --- boss moments -----------------------------------------------------------------------------------

  /** Letterbox bars, red wash, name card slammed in with the title font. Real time; `done` when the bars leave. */
  bossIntro(name: string, tag: string, done: () => void): void {
    const ui = this.host.ui;
    const root = new Container();
    this.stageFx.addChild(root);
    const BAR = 56;
    const bar = (y: number, to: number) => {
      const s = new Sprite(Texture.WHITE);
      s.tint = 0x0b0710;
      s.width = VIRTUAL_W;
      s.height = BAR;
      const line = new Sprite(Texture.WHITE);
      line.tint = C.crimson;
      line.width = VIRTUAL_W;
      line.height = 2;
      line.y = y < 0 ? BAR - 2 : 0;
      const bc = new Container();
      bc.addChild(s, line);
      bc.y = y;
      root.addChild(bc);
      ui.to(bc, { y: to }, 0.22, ease.outCubic);
      s.y = 0;
      return bc;
    };
    const top = bar(-BAR, 0);
    const bottom = bar(VIRTUAL_H, VIRTUAL_H - BAR);
    const wash = new Sprite(Texture.WHITE);
    wash.tint = C.blood;
    wash.width = VIRTUAL_W;
    wash.height = VIRTUAL_H;
    wash.alpha = 0;
    root.addChildAt(wash, 0);
    ui.to(wash, { alpha: 0.28 }, 0.3, ease.outQuad);
    // name card
    const band = new Sprite(Texture.WHITE);
    band.tint = 0x14081a;
    band.alpha = 0.88;
    band.width = VIRTUAL_W;
    band.height = 84;
    band.y = 258;
    band.x = -VIRTUAL_W;
    const edge = (y: number) => {
      const e = new Sprite(Texture.WHITE);
      e.tint = C.red;
      e.width = VIRTUAL_W;
      e.height = 2;
      e.y = y;
      return e;
    };
    const card = new Container();
    card.addChild(band, edge(258), edge(340));
    root.addChild(card);
    const tagT = new Text({ text: tag, style: { fontFamily: FONT, fontSize: 14, fontWeight: '900', fill: C.amber, letterSpacing: 6 }, resolution: 1 });
    tagT.anchor.set(0.5);
    tagT.position.set(VIRTUAL_W / 2, 274);
    tagT.alpha = 0;
    const nameT = new Text({
      text: name, style: { fontFamily: FONT, fontSize: 42, fontWeight: '900', fill: C.cream, stroke: { color: C.blood, width: 6 }, letterSpacing: 4 }, resolution: 1,
    });
    nameT.anchor.set(0.5);
    nameT.position.set(VIRTUAL_W / 2, 308);
    nameT.scale.set(4);
    nameT.alpha = 0;
    root.addChild(tagT, nameT);
    ui.to(band, { x: 0 }, 0.12, ease.outCubic, { delay: 0.35 });
    ui.after(0.5, () => {
      nameT.alpha = 1;
      ui.to(nameT.scale, { x: 1, y: 1 }, 0.1, ease.outCubic, {
        onDone: () => {
          this.host.shake(7, 0.4);
          this.host.flash(C.white, 0.5, 0.15);
          this.host.shockwave(VIRTUAL_W / 2, 308, 0.7);
          ui.to(tagT, { alpha: 1 }, 0.12, ease.linear);
          for (let k = 0; k < 14; k++) {
            this.host.particles.burst(VIRTUAL_W / 2 + (k - 7) * 22, 340, { count: 2, color: [C.fog, C.steel, C.red], speed: [30, 110], angle: [-Math.PI * 0.95, -Math.PI * 0.05], gravity: 200, life: [0.4, 0.8], size: [2, 3] });
          }
        },
      });
    });
    ui.after(1.95, () => {
      ui.to(top, { y: -BAR }, 0.2, ease.inQuad);
      ui.to(bottom, { y: VIRTUAL_H }, 0.2, ease.inQuad);
      ui.to(card, { alpha: 0 }, 0.2, ease.linear);
      ui.to(nameT, { alpha: 0 }, 0.2, ease.linear);
      ui.to(tagT, { alpha: 0 }, 0.2, ease.linear);
      ui.to(wash, { alpha: 0 }, 0.4, ease.linear);
    });
    ui.after(2.2, () => {
      root.destroy({ children: true });
      done();
    });
  }

  /** 50% HP power-up: shockwave, red flash, shake, flames on the boss. */
  bossPhase(u: UnitView): void {
    this.host.flash(C.red, 0.55, 0.3);
    this.host.shake(8, 0.5);
    this.host.hitStop(90);
    this.shockwave(u.cx, u.cy, 1);
    this.layer.spawn({ tex: T.starburst('red'), x: u.cx, y: u.cy, life: 0.3, additive: true, scale: 2, fadeOut: 0.4 });
    this.layer.spawn({ tex: T.ringFrames(3, 0.34), x: u.cx, y: u.root.y - 2, life: 0.6, tint: C.red, additive: true, scale: 2, fadeOut: 0.5, ground: true });
    this.host.particles.burst(u.cx, u.cy, { count: 26, color: [C.red, C.ember, C.orange, C.cream], speed: [80, 220], gravity: -80, drag: 2, life: [0.5, 1.0], size: [2, 4], additive: true });
    this.kick(u.cx, u.root.y, 1, true);
    this.kick(u.cx, u.root.y, -1, true);
    this.bossAura(u);
  }

  /** Last blow on a boss: white-out and debris. */
  bossFinish(u: UnitView): void {
    this.host.flash(C.white, 1, 0.55);
    this.host.shake(10, 0.6);
    this.layer.spawn({ tex: T.starburst('white'), x: u.cx, y: u.cy, life: 0.35, additive: true, scale: 3, fadeOut: 0.4 });
    this.debris(u.cx, u.cy, 22);
    this.host.particles.burst(u.cx, u.cy, { count: 24, color: [C.white, C.cream, C.red, C.ember], speed: [100, 300], gravity: 200, life: [0.5, 1], size: [2, 4], additive: true, drag: 1.5 });
    const i = this.auras.findIndex((a) => a.u === u && a.kind === 'boss');
    if (i >= 0) this.auras.splice(i, 1);
  }

  /** Confetti-style snow burst and a gold stamp. `stampText` is the 胜 character from i18n. */
  victory(stampText: string): void {
    const cols = [C.gold, C.red, C.ice, C.lime, C.pink, C.white, C.cream];
    for (let k = 0; k < 8; k++) {
      this.host.after(k * 0.08, () => this.host.particles.burst(rnd(20, 340), rnd(-14, 30), {
        count: 12, color: cols, speed: [20, 90], angle: [Math.PI * 0.1, Math.PI * 0.9], gravity: 120, drag: 0.5, life: [1.3, 2.1], size: [3, 4],
      }));
    }
    const ui = this.host.ui;
    const root = new Container();
    root.position.set(VIRTUAL_W / 2, 196);
    root.alpha = 0;
    root.scale.set(2.6);
    const sz = 104;
    const box = (w: number, h: number, col: number, x: number, y: number) => {
      const s = new Sprite(Texture.WHITE);
      s.tint = col;
      s.width = w;
      s.height = h;
      s.position.set(x, y);
      return s;
    };
    const t = new Text({ text: stampText, style: { fontFamily: FONT, fontSize: 84, fontWeight: '900', fill: C.cream, stroke: { color: C.blood, width: 5 } }, resolution: 1 });
    t.anchor.set(0.5);
    root.addChild(
      box(sz + 8, sz + 8, C.ink, -sz / 2 - 4, -sz / 2 - 4), box(sz, sz, C.gold, -sz / 2, -sz / 2), box(sz - 8, sz - 8, C.blood, -sz / 2 + 4, -sz / 2 + 4),
      box(sz - 12, sz - 12, 0x5a1620, -sz / 2 + 6, -sz / 2 + 6), t,
    );
    this.stageFx.addChild(root);
    this.stamp = root;
    ui.to(root, { alpha: 1 }, 0.05, ease.linear, { delay: 0.35 });
    ui.to(root.scale, { x: 1, y: 1 }, 0.1, ease.outCubic, {
      delay: 0.35,
      onDone: () => {
        this.host.shake(5, 0.3);
        this.host.flash(C.gold, 0.35, 0.15);
        this.layer.spawn({ tex: T.ringFrames(3, 1), x: VIRTUAL_W / 2, y: 196, life: 0.4, tint: C.gold, additive: true, scale: 2, fadeOut: 0.5 });
        this.host.particles.burst(VIRTUAL_W / 2, 196, { count: 24, color: [C.gold, C.cream, C.white], speed: [80, 220], angle: [0, Math.PI * 2], life: [0.3, 0.7], size: [2, 3], additive: true, drag: 3 });
      },
    });
    ui.to(root, { alpha: 0 }, 0.3, ease.linear, { delay: 1.9, key: 'stamp', onDone: () => root.destroy({ children: true }) });
  }

  /** The result panel is about to show: clear the stamp out of its way. */
  hideStamp(): void {
    const st = this.stamp;
    if (!st || st.destroyed) return;
    this.stamp = null;
    this.host.ui.to(st, { alpha: 0 }, 0.15, ease.linear, { key: 'stamp', onDone: () => st.destroy({ children: true }) });
  }
}
