// Battle view (task S6): plays the seeded simulator live with Pixi at 360x640 and layers every juice item on top.
// The sim is the clock: view.tick() steps it on game time (speed, hit-stop and slow-mo scale that time), turns the
// events it returns into timed animations, and renders. sim.ts is untouched; it only gets read and driven.
import { Application, Container, Rectangle, RenderTexture, Sprite, Text, Texture } from 'pixi.js';
import { ColorMatrixFilter, type Filter } from 'pixi.js';
import { AdjustmentFilter, RGBSplitFilter, ShockwaveFilter } from 'pixi-filters';
import type { BattleSpeed, BattleStrings, PortraitState, WeatherKind } from '../types';
import type { GameData } from '../systems/data';
import { VIRTUAL_H, VIRTUAL_W } from '../core/stage';
import type { Battle, BattleEvent, BattleUnitView } from './sim';
import type { BattleAssets } from './assets';
import { visibleLabels } from './labels';
import { CutIn } from './cutin';
import { artTexture } from './looks';
import { music } from '../audio';
import { playSfx } from './sfx';
import { Tweens, ease } from './tween';
import { UnitView } from './unitView';
import { PLAYER_SCALE, PLAYER_UNIT_ID, formation } from './formation';
import { AuraManager } from './fx/aura';
import { BOSS_COLORS, RAGE_COLORS, motionProfile, roleAuraColors, type AuraColors } from './fx/auraStyle';
import { RadialLines } from './fx/radial';
import { FxDirector, FX_RECIPES, fxQuality, withRoleFallbacks, C, type FxHost } from './fx';
import { ComboCounter, FloatingNumbers, Particles, VFX_CAP, Weather, glowTexture, vignetteTexture } from './vfx';

// --- layout (virtual pixels) --------------------------------------------------------------------------
const BG_Y = 70;
/** Extra backdrop width on each side so a camera shake or zoom never shows the edge. */
const BG_PAD = 40;
const Z_DIM = 9000;
const Z_FX = 9800;

// --- timings (game seconds unless noted) -------------------------------------------------------------------
const WALK = 0.2; // melee approach
const WALK_DASH = 0.14;
const WALK_RANGED = 0.12; // projectile flight
const HIT_GAP = 0.1; // between hits of one multi-hit move
const RECOVER = 0.3; // strike -> back home
const SLOWMO_SCALE = 0.25;

interface Grade { red: number; green: number; blue: number; saturation: number; contrast: number; brightness: number }
const GRADES: Grade[] = [
  { red: 0.95, green: 1.0, blue: 1.07, saturation: 0.9, contrast: 1.06, brightness: 1 }, // era 1: cold, grimy
  { red: 1.08, green: 0.94, blue: 1.1, saturation: 1.12, contrast: 1.05, brightness: 1 }, // era 2: neon
  { red: 1.0, green: 1.02, blue: 1.04, saturation: 0.82, contrast: 1.04, brightness: 0.98 }, // era 3: dust and floodlights
];
const BOSS_GRADE: Grade = { red: 1.28, green: 0.86, blue: 0.84, saturation: 1.05, contrast: 1.1, brightness: 0.97 };
const LIGHTS: [number, number][] = [[0xffa44a, 0xff8a3a], [0xff3fb0, 0x3ae0ff], [0xcfe6ff, 0xffe6a0]];

export interface ViewHooks {
  /** Portrait bar state of an ally changed. */
  portrait(id: string, st: PortraitState): void;
  /** The fight is over and the result panel may show. */
  finished(won: boolean): void;
  /** Juice moments, for screenshots and tests. */
  fx?(kind: 'hit' | 'crit' | 'ult' | 'cutin' | 'ko' | 'finish' | 'phase'): void;
}

export interface ViewOptions {
  app: Application;
  battle: Battle;
  data: GameData;
  assets: BattleAssets;
  strings: BattleStrings;
  era: number;
  boss: boolean;
  weather: WeatherKind;
  hooks: ViewHooks;
  /** Portrait textures for the 绝技 cut-in, keyed by unit id (or `role:<id>` for a role fallback); the stand-in is used for missing ones. */
  portraits?: Record<string, Texture>;
  /** Switches the sim's auto-绝技 (the scene owns the BattleConfig object the sim reads). */
  setAuto(on: boolean): void;
}

interface Plan { free: number; hitBase: number; hits: number; dirty: boolean }

export class BattleView {
  readonly units = new Map<string, UnitView>();
  readonly stats = { hits: 0, crits: 0, ults: 0, kos: 0, hitStops: 0, shakes: 0, cutIns: 0 };
  speed: BattleSpeed = 1;
  finished = false;

  private readonly fx = new Tweens(); // game time
  private readonly ui = new Tweens(); // real time
  private readonly battle: Battle;
  private readonly data: GameData;
  private readonly app: Application;
  private readonly hooks: ViewHooks;
  private readonly setAutoUltimate: (on: boolean) => void;
  private readonly s: BattleStrings;
  private readonly grade = new Container();
  private readonly cam = new Container();
  private readonly world = new Container();
  private readonly particles = new Particles(fxQuality.low ? Math.round(VFX_CAP / 2) : VFX_CAP);
  private readonly numbers = new FloatingNumbers();
  private readonly combo: ComboCounter;
  private readonly dir: FxDirector;
  private readonly invertFilter = new ColorMatrixFilter();
  private readonly auras = new AuraManager();
  private readonly radial = new RadialLines();
  private readonly recipes: Record<string, import('../types').FxRecipe>;
  private readonly roleColors = new Map<string, AuraColors>();
  private readonly light: [number, number];
  private chromaFilter: RGBSplitFilter | null = null;
  private chromaT = -1;
  private impactPending = false;
  private shockFilter: ShockwaveFilter | null = null;
  private shockT = -1;
  private invertFrames = 0;
  private filtersKey = '';
  private introActive = false;
  private bossName = '';
  private readonly ultIdx = new Map<string, number>();
  private readonly weather: Weather;
  private readonly cutIn: CutIn;
  private readonly portraits?: Record<string, Texture>;
  private readonly dim = new Sprite(Texture.WHITE);
  private readonly overlay = new Sprite(Texture.WHITE); // full-screen colour flash
  private readonly bgLayers: Sprite[] = [];
  /** Sky, parallax layers and ground are drawn into this once and again only when a layer moves a whole pixel. */
  private bgSrc: Container | null = null;
  private bgTex: RenderTexture | null = null;
  private bgKey = '';
  private readonly lights: { s: Sprite; base: number; phase: number }[] = [];
  private readonly filter = new AdjustmentFilter();
  private readonly gradeNow: Grade;
  private gradeTarget: Grade;
  private readonly eraGrade: Grade;
  private readonly plans = new Map<string, Plan>();
  private readonly alive = { ally: 0, enemy: 0 };
  private readonly auraAcc = new Map<string, number>();
  private cursor = 0;
  private simAcc = 0;
  private freezeT = 0;
  private slowT = 0;
  private shakeT = 0;
  private shakeAmp = 0;
  private shakeDur = 1;
  private lastHitAt = 0;
  private lastSched = 0;
  private dimHolds = 0;
  private endWinner: 'ally' | 'enemy' | 'draw' | null = null;
  private finishScheduled = false;
  private realTime = 0;
  private cam2 = { z: 1, fx: VIRTUAL_W / 2, fy: VIRTUAL_H / 2 };
  private banners: Container | null = null;

  constructor(o: ViewOptions) {
    music(o.boss ? 'boss' : 'battle');
    this.app = o.app;
    this.battle = o.battle;
    this.data = o.data;
    this.hooks = o.hooks;
    this.setAutoUltimate = o.setAuto;
    this.s = o.strings;
    this.weather = new Weather(o.weather);
    this.eraGrade = GRADES[Math.min(GRADES.length, Math.max(1, o.era)) - 1];
    this.gradeNow = { ...this.eraGrade };
    this.gradeTarget = o.boss ? BOSS_GRADE : this.eraGrade;
    this.portraits = o.portraits;
    this.cutIn = new CutIn(o.assets.storyPortrait, this.ui);
    this.assets = o.assets;
    this.combo = new ComboCounter(this.s.combo ?? '');
    this.invertFilter.negative(false);
    this.recipes = withRoleFallbacks(FX_RECIPES, this.data.skills.skills, this.data.roles.roles);
    this.light = LIGHTS[Math.min(LIGHTS.length, Math.max(1, o.era)) - 1];
    this.dir = new FxDirector(this.fxHost(), this.recipes, this.stageFx);
    this.dir.spark = o.assets.spark;
    this.dir.pvfx = o.assets.pvfx;
    this.buildScene(o);
    this.consume(); // the 'start' event builds the formation
    if (o.boss && this.bossName) {
      this.introActive = true;
      this.dir.bossIntro(this.bossName, this.s.bossTag ?? '', () => (this.introActive = false));
    }
  }

  private readonly stageFx = new Container();

  /** What the FX director needs from the view. */
  private fxHost(): FxHost {
    return {
      particles: this.particles,
      after: (d, fn) => this.fx.after(d, fn),
      ui: this.ui,
      shake: (a, d) => this.shake(a, d),
      flash: (c, a, d) => this.flashOverlay(c, a, d),
      invert: (n) => (this.invertFrames = Math.max(this.invertFrames, n)),
      hitStop: (ms) => this.hitStop(ms),
      shockwave: (x, y, k) => this.shockwave(x, y, k),
      units: () => this.units.values(),
      skillDuration: (id) => this.data.skills.skills.find((sk) => sk.id === id)?.effect.duration ?? 0,
      sfx: (name) => playSfx(name as Parameters<typeof playSfx>[0]),
      slowmo: (sec) => { this.slowT = Math.max(this.slowT, sec); },
      hop: (u, h, up, down) => this.fx.to(u, { hop: -h }, up, ease.outQuad, { key: u.id + 'h', onDone: () => this.fx.to(u, { hop: 0 }, down, ease.inQuad, { key: u.id + 'h' }) }),
      blink: (u, to, hide, turned) => {
        u.root.visible = false;
        this.fx.after(hide, () => {
          if (!u.alive) { u.root.visible = true; return; }
          this.fx.kill(u.id + 'm');
          u.ox = to ? to.x - u.hx : 0;
          u.oy = to ? to.y - u.hy : 0;
          u.setFacing(turned);
          u.root.visible = true;
        });
      },
    };
  }

  private readonly assets: BattleAssets;

  // --- scene -------------------------------------------------------------------------------------------

  private buildScene(o: ViewOptions): void {
    const stage = this.app.stage;
    // Static backdrop pieces live in an off-stage container that is baked into one texture (see bakeBackdrop):
    // three alpha-blended 720-wide layers redrawn every frame were the biggest fill cost of the battle.
    const src = new Container();
    src.position.set(BG_PAD, 0);
    const sky = new Sprite(Texture.WHITE);
    sky.tint = 0x141a2e;
    sky.width = VIRTUAL_W;
    sky.height = VIRTUAL_H;
    src.addChild(sky);
    for (const tex of o.assets.backdrop) {
      const l = new Sprite(tex);
      l.position.set(-(tex.width - VIRTUAL_W) / 2, BG_Y);
      src.addChild(l);
      this.bgLayers.push(l);
    }
    const ground = new Sprite(Texture.WHITE);
    ground.tint = 0x1a1f2c;
    ground.width = VIRTUAL_W + 80;
    ground.height = VIRTUAL_H;
    ground.position.set(-40, BG_Y + 330);
    src.addChild(ground);
    // Light sprites sit behind the units, so their steady part is baked into the backdrop too. Only the flicker (the
    // 15-30% swing around the steady level) is drawn live, and only for the two torches; the puddle glow stays steady.
    const glow = glowTexture();
    const [c1, c2] = LIGHTS[Math.min(LIGHTS.length, Math.max(1, o.era)) - 1];
    for (const [x, y, size, color, base] of [
      [52, 330, 150, c1, 0.7], [312, 318, 170, c2, 0.6], [VIRTUAL_W / 2, 428, 300, c1, 0.18],
    ] as [number, number, number, number, number][]) {
      const puddle = y > 400; // flat ellipse
      const mk = (alpha: number): Sprite => {
        const g = new Sprite(glow);
        g.anchor.set(0.5);
        g.tint = color;
        g.blendMode = 'add';
        g.width = size;
        g.height = puddle ? size * 0.28 : size;
        g.position.set(x, y);
        g.alpha = alpha;
        return g;
      };
      src.addChild(mk(base * (puddle ? 0.92 : 0.7)));
      if (!puddle) {
        const live = mk(0);
        this.cam.addChild(live);
        this.lights.push({ s: live, base, phase: Math.random() * 6 });
      }
    }
    // vignette is part of the backdrop (it only needs to darken the corners behind the units)
    const vig = new Sprite(vignetteTexture());
    vig.width = VIRTUAL_W;
    vig.height = VIRTUAL_H;
    src.addChild(vig);
    this.bgSrc = src;
    this.bgTex = RenderTexture.create({ width: VIRTUAL_W + BG_PAD * 2, height: VIRTUAL_H, resolution: 1, scaleMode: 'nearest' });
    const bg = new Sprite(this.bgTex);
    bg.position.set(-BG_PAD, 0);
    this.cam.addChildAt(bg, 0);
    this.bakeBackdrop();
    this.cam.addChild(this.weather.far);

    this.world.sortableChildren = true;
    this.dim.tint = 0x05030c;
    this.dim.width = VIRTUAL_W + 160;
    this.dim.height = VIRTUAL_H + 160;
    this.dim.position.set(-80, -80);
    this.dim.alpha = 0;
    this.dim.zIndex = Z_DIM;
    this.particles.container.zIndex = Z_FX;
    this.numbers.container.zIndex = Z_FX + 50;
    this.dir.layer.ground.zIndex = 2;
    this.dir.layer.air.zIndex = Z_FX - 10;
    this.world.addChild(this.dim, this.dir.layer.ground, this.dir.layer.air, this.particles.container, this.numbers.container);
    this.cam.addChild(this.world);

    this.grade.addChild(this.cam, this.weather.near);
    this.grade.filterArea = new Rectangle(0, 0, VIRTUAL_W, VIRTUAL_H);
    this.grade.filters = [this.filter];
    stage.addChild(this.grade);

    this.overlay.width = VIRTUAL_W;
    this.overlay.height = VIRTUAL_H;
    this.overlay.alpha = 0;
    this.overlay.tint = 0xffffff;
    stage.addChild(this.overlay);
    this.banners = new Container();
    this.combo.container.zIndex = Z_FX + 60;
    stage.addChild(this.combo.container, this.banners, this.radial.container, this.stageFx, this.cutIn.container);
    this.applyGrade();
  }

  private buildUnits(list: BattleUnitView[]): void {
    const spots = formation(list); // view-only: the protagonist stands front-centre, the sim's rows are untouched
    for (const v of list) {
      const ally = v.side === 'ally';
      const spot = spots.get(v.id) ?? { x: 180, y: 380, row: v.row };
      const role = this.data.roles.roles.find((r) => r.id === v.role);
      const sheet = v.boss ? this.assets.boss : this.assets.unit(v.role);
      const hero = ally && v.id === PLAYER_UNIT_ID;
      const u = new UnitView(v, sheet, role?.name ?? v.role, spot.x, spot.y, { scale: hero ? PLAYER_SCALE : 1, rim: ally ? this.light[0] : this.light[1] });
      this.units.set(v.id, u);
      if (v.boss && !ally) this.bossName = v.name;
      if (v.boss) this.auras.start(u, 'boss', Infinity, BOSS_COLORS);
      this.world.addChild(u.root);
      this.alive[v.side]++;
      if (ally) this.hooks.portrait(v.id, { energy: 0, ready: false, alive: true });
    }
  }

  private colorsOf(u: UnitView): AuraColors {
    let c = this.roleColors.get(u.role);
    if (!c) this.roleColors.set(u.role, (c = roleAuraColors(u.role, this.recipes, this.data.roles.roles)));
    return c;
  }

  // --- public controls ----------------------------------------------------------------------------------

  setSpeed(s: BattleSpeed): void {
    this.speed = s;
  }

  /** Player taps a portrait. */
  requestUltimate(id: string): boolean {
    if (this.finished || this.cutIn.active || this.battle.over) return false;
    const ok = this.battle.fireUltimate(id);
    if (ok) this.consume();
    return ok;
  }

  /** Runs the rest of the battle instantly (auto 绝技 on) and jumps to the result. */
  skip(): void {
    if (this.finished) return;
    this.setAutoUltimate(true);
    while (!this.battle.over) this.battle.step();
    this.cursor = this.battle.events.length;
    this.fx.clear();
    for (const [id, u] of this.units) {
      const st = this.battle.status(id);
      if (st && !st.alive && u.alive) {
        u.alive = false;
        this.alive[u.side]--;
        u.setBarsVisible(false);
        u.root.visible = false;
      }
      if (st && st.alive) u.setHp(st.hp);
      if (u.side === 'ally') this.hooks.portrait(id, { energy: 0, ready: false, alive: !!st?.alive });
    }
    this.dir.clear();
    this.auras.clear();
    this.radial.stop();
    this.cutIn.container.visible = false;
    this.cutIn.active = false;
    this.introActive = false;
    this.dim.alpha = 0;
    this.dimHolds = 0;
    this.endWinner = this.battle.winner;
    this.finish(true);
  }

  // --- main loop ----------------------------------------------------------------------------------------

  /** `rdt` = real seconds since the last frame. */
  /** Name and role labels never stack: see labels.ts for the rule. (S18) */
  private deconflictLabels(t: number): void {
    const list = [...this.units.values()].filter((u) => u.alive);
    const show = visibleLabels(list.map((u) => ({ id: u.id, boss: u.boss, focus: t < u.focusUntil, y: u.root.y, label: u.labelRect(), body: u.bodyRect() })));
    for (const u of list) u.labelWant = show.has(u.id) ? 1 : 0;
  }

  tick(rdt: number): void {
    rdt = Math.min(rdt, 0.05);
    this.realTime += rdt;
    this.ui.update(rdt);
    this.cutIn.update(rdt);
    for (const u of this.units.values()) u.frameTick();

    let scale = this.speed;
    const frozen = this.freezeT > 0 || this.cutIn.active || this.introActive;
    if (this.freezeT > 0) this.freezeT -= rdt;
    if (this.slowT > 0) {
      this.slowT -= rdt;
      scale *= SLOWMO_SCALE;
    }
    const dt = frozen ? 0 : rdt * scale;

    if (dt > 0) {
      if (!this.battle.over) {
        this.simAcc += dt;
        const step = this.data.battle.stepSeconds;
        while (this.simAcc >= step && !this.battle.over && this.freezeT <= 0 && !this.cutIn.active) {
          this.simAcc -= step;
          this.battle.step();
          this.consume();
        }
      }
      this.fx.update(dt);
      this.dir.update(dt);
      this.combo.update(dt, this.fx.time);
      this.particles.update(dt);
      this.numbers.update(dt);
      const t = this.fx.time;
      for (const u of this.units.values()) {
        u.update(dt, t);
        if (u.poseUntil && t >= u.poseUntil) {
          u.poseUntil = 0;
          if (u.alive) u.setPose(0);
        }
        this.aura(u, dt);
      }
      this.auras.update(dt, t);
      this.deconflictLabels(t);
    } else {
      // frozen: keep bars/positions in sync without advancing time
      for (const u of this.units.values()) u.layout();
    }
    if (this.introActive) this.particles.update(rdt); // the name-card dust still settles
    this.radial.update(rdt);
    this.weather.update(rdt * (this.slowT > 0 ? SLOWMO_SCALE : 1));
    this.updateScene(rdt);
  }

  private shockwave(x: number, y: number, k: number): void {
    if (fxQuality.low) return;
    if (!this.shockFilter) this.shockFilter = new ShockwaveFilter({ amplitude: 16, wavelength: 90, speed: 420, radius: 320, brightness: 1.08 });
    this.shockFilter.amplitude = 16 * k;
    this.shockFilter.center = { x: Math.round(x), y: Math.round(y) };
    this.shockT = 0;
  }

  /** Grade filter plus the short-lived extras (crit colour inversion, shockwave). */
  private syncFilters(rdt: number): void {
    if (this.shockT >= 0) {
      this.shockT += rdt;
      if (this.shockFilter) this.shockFilter.time = this.shockT;
      if (this.shockT > 0.7) this.shockT = -1;
    }
    if (this.chromaT >= 0) {
      this.chromaT += rdt;
      const k = Math.max(0, 1 - this.chromaT / 0.28);
      if (this.chromaFilter) {
        this.chromaFilter.redX = -7 * k;
        this.chromaFilter.blueX = 7 * k;
        this.chromaFilter.greenY = 2 * k;
      }
      if (k <= 0) this.chromaT = -1;
    }
    const inv = this.invertFrames > 0;
    if (inv) this.invertFrames--;
    const key = `${inv ? 'i' : ''}${this.shockT >= 0 ? 's' : ''}${this.chromaT >= 0 ? 'c' : ''}`;
    if (key === this.filtersKey) return;
    this.filtersKey = key;
    const list: Filter[] = [this.filter];
    if (inv) list.push(this.invertFilter);
    if (this.shockT >= 0 && this.shockFilter) list.push(this.shockFilter);
    if (this.chromaT >= 0 && this.chromaFilter) list.push(this.chromaFilter);
    this.grade.filters = list;
  }

  /** Frees the baked backdrop texture (the scene teardown does not destroy textures). */
  dispose(): void {
    this.bgTex?.destroy(true);
    this.bgTex = null;
    this.bgSrc?.destroy({ children: true });
    this.bgSrc = null;
  }

  private bakeBackdrop(): void {
    if (this.bgSrc && this.bgTex) this.app.renderer.render({ container: this.bgSrc, target: this.bgTex, clear: true });
  }

  private updateScene(rdt: number): void {
    this.syncFilters(rdt);
    // parallax drift (pixel-snapped) on the three backdrop layers
    const t = this.realTime;
    const amp = [10, 18, 28];
    let key = '';
    this.bgLayers.forEach((l, i) => {
      l.x = Math.round(-(l.texture.width - VIRTUAL_W) / 2 + Math.sin(t * 0.12 + i) * amp[i]);
      key += `${l.x},`;
    });
    if (key !== this.bgKey) {
      this.bgKey = key;
      this.bakeBackdrop();
    }
    for (const l of this.lights) l.s.alpha = l.base * 0.15 * (1 + Math.sin(t * 9 + l.phase) * Math.sin(t * 3.1 + l.phase));
    // colour grade eases toward the target (boss / phase shifts)
    const k = Math.min(1, rdt * 3);
    let changed = false;
    for (const key of Object.keys(this.gradeNow) as (keyof Grade)[]) {
      const d = this.gradeTarget[key] - this.gradeNow[key];
      if (Math.abs(d) > 0.001) {
        this.gradeNow[key] += d * k;
        changed = true;
      }
    }
    if (changed) this.applyGrade();
    // camera: zoom (finishing blow) and shake
    let sx = 0;
    let sy = 0;
    if (this.shakeT > 0) {
      this.shakeT -= rdt;
      const a = this.shakeAmp * Math.max(0, this.shakeT / this.shakeDur);
      sx = Math.round((Math.random() * 2 - 1) * a);
      sy = Math.round((Math.random() * 2 - 1) * a);
    }
    const c = this.cam2;
    this.cam.pivot.set(c.fx, c.fy);
    this.cam.position.set(c.fx + sx, c.fy + sy);
    this.cam.scale.set(c.z);
  }

  private applyGrade(): void {
    const g = this.gradeNow;
    const f = this.filter;
    f.red = g.red;
    f.green = g.green;
    f.blue = g.blue;
    f.saturation = g.saturation;
    f.contrast = g.contrast;
    f.brightness = g.brightness;
  }

  private aura(u: UnitView, dt: number): void {
    if (!u.alive) return;
    if (u.status.has('buff') || u.status.has('shield')) {
      const acc = (this.auraAcc.get(u.id) ?? 0) + dt;
      if (acc > 0.12) {
        this.auraAcc.set(u.id, 0);
        this.particles.burst(u.cx + (Math.random() - 0.5) * 24, u.root.y - 4, {
          count: 1, color: u.status.has('buff') ? 0xffd23f : 0x66e0e0, speed: [14, 26], angle: [-Math.PI * 0.6, -Math.PI * 0.4],
          life: [0.5, 0.8], size: [2, 2], additive: true,
        });
      } else this.auraAcc.set(u.id, acc);
    }
    // breath steam in cold scenes
    if (Math.random() < dt * 0.5) {
      this.particles.burst(u.cx + (u.side === 'ally' ? 12 : -12), u.root.y - this.assets.unit(u.role).height + 14, {
        count: 2, color: 0xdfe8f5, speed: [6, 12], angle: [-Math.PI * 0.75, -Math.PI * 0.25], life: [0.6, 0.9], size: [2, 3], grow: 3,
      });
    }
  }

  // --- event handling -----------------------------------------------------------------------------------

  private consume(): void {
    const evs = this.battle.events;
    while (this.cursor < evs.length) this.handle(evs[this.cursor++]);
    // schedule the walk back home once per actor, after its last strike of this batch
    for (const [id, p] of this.plans) {
      if (!p.dirty) continue;
      p.dirty = false;
      const u = this.units.get(id);
      if (u) this.sched(p.free, () => this.goHome(u));
    }
  }

  private sched(at: number, fn: () => void): void {
    at = Math.max(at, this.fx.time);
    this.lastSched = Math.max(this.lastSched, at);
    this.fx.at(at, fn);
  }

  private plan(id: string): Plan {
    let p = this.plans.get(id);
    if (!p) this.plans.set(id, (p = { free: 0, hitBase: 0, hits: 0, dirty: false }));
    return p;
  }

  private u(id: string): UnitView {
    return this.units.get(id) as UnitView;
  }

  private isUltimate(skillId?: string): boolean {
    return !!skillId && this.data.skills.skills.find((s) => s.id === skillId)?.kind === 'ultimate';
  }

  private skillName(id: string): string {
    return this.data.skills.skills.find((s) => s.id === id)?.name ?? '';
  }

  private handle(e: BattleEvent): void {
    switch (e.kind) {
      case 'start':
        this.buildUnits(e.units);
        break;
      case 'attack': {
        const a = this.u(e.actor);
        const t = this.u(e.target);
        const p = this.plan(a.id);
        const start = Math.max(this.fx.time, p.free);
        const tm = this.dir.recipe(e.skillId)?.timing;
        const walk = tm?.walk ?? (a.ranged ? WALK_RANGED : e.skillId === 'tujin' ? WALK_DASH : WALK);
        const stay = !!tm?.stay;
        p.hitBase = start + walk + (tm?.windup ?? 0);
        p.hits = 0;
        p.free = p.hitBase + (tm?.recover ?? RECOVER);
        p.dirty = true;
        this.sched(start, () => {
          this.beginAttack(a, t, walk, e.skillId === 'tujin', e.skillId, stay);
          if (e.skillId) this.dir.attack(e.skillId, { caster: a, target: t });
        });
        break;
      }
      case 'hit': {
        const a = this.u(e.actor);
        const t = this.u(e.target);
        const p = this.plan(a.id);
        const at = Math.max(this.fx.time, p.hitBase + (e.aoe ? 0 : p.hits * HIT_GAP));
        if (!e.aoe) p.hits++;
        p.free = Math.max(p.free, at + (this.dir.recipe(e.skillId)?.timing?.recover ?? RECOVER));
        p.dirty = true;
        this.lastHitAt = Math.max(this.lastHitAt, at);
        this.sched(at, () => this.applyHit(e, a, t));
        if (this.isUltimate(e.skillId) && e.skillId) {
          const idx = this.ultIdx.get(a.id) ?? 0;
          this.ultIdx.set(a.id, idx + 1);
          const skillId = e.skillId;
          const count = this.data.skills.skills.find((sk) => sk.id === skillId)?.hits ?? 1;
          this.sched(at, () => this.dir.hit(skillId, { caster: a, target: t, index: idx, count }));
        }
        break;
      }
      case 'skill': {
        const a = this.u(e.actor);
        if (e.ultimate) {
          this.startUltimate(a, e.skillId, e.targets);
        } else {
          const at = Math.max(this.fx.time, this.plan(a.id).free - RECOVER);
          this.sched(at, () => {
            this.numbers.spawn(this.skillName(e.skillId), a.cx, a.headY - 8, 'gold');
            playSfx('skill');
            this.particles.burst(a.cx, a.root.y - 6, { count: 8, color: 0xffd23f, speed: [30, 60], gravity: -20, life: [0.3, 0.5], additive: true });
          });
        }
        break;
      }
      case 'effect':
        this.handleEffect(e);
        break;
      case 'tick': {
        // bleed or counter damage: a small number, no wind-up, no sound beyond a tick
        const t = this.u(e.target);
        this.sched(Math.max(this.fx.time, this.lastHitAt) + 0.01, () => {
          if (!t.alive && e.hp > 0) return;
          t.setHp(e.hp);
          t.flash();
          this.numbers.spawn(`-${e.damage}`, t.cx, t.headY + 4, e.source === 'bleed' ? 'normal' : 'gold');
          this.particles.burst(t.cx, t.cy, { count: e.source === 'bleed' ? 4 : 8, color: e.source === 'bleed' ? [0xc42430, 0x8a1020] : [0xffd23f, 0xffffff], speed: [30, 90], gravity: 300, life: [0.2, 0.4], size: [1, 2] });
          if (e.source === 'counter') { this.dir.popClip('metal_clang', t, -8); playSfx('hit'); this.shake(2, 0.1); }
          else this.dir.popClip('blood_splat', t, -8, { speed: 1.8 });
        });
        break;
      }
      case 'heal': {
        const t = this.u(e.target);
        this.sched(Math.max(this.fx.time, this.lastHitAt) + 0.02, () => {
          if (!t.alive) return;
          t.setHp(e.hp);
          this.numbers.spawn(`+${e.amount}`, t.cx, t.headY + 4, 'heal');
          this.dir.popClip('heal_plus', t, -6, { speed: 1.4 });
          this.dir.pinClip('regen_aura', t, 1.2);
        });
        break;
      }
      case 'energy': {
        const u = this.u(e.unit);
        this.sched(Math.max(this.fx.time, this.lastHitAt) + 0.02, () => {
          u.setEnergy(e.energy, this.data.battle.energyMax);
          if (u.side === 'ally') this.portrait(u);
        });
        break;
      }
      case 'skipped': {
        const u = this.u(e.unit);
        this.sched(this.fx.time, () => this.numbers.spawn(this.s.skipped, u.cx, u.headY, 'info'));
        break;
      }
      case 'ultimate_ready': {
        const u = this.u(e.unit);
        this.sched(this.lastHitAt + 0.01, () => {
          u.ready = true;
          if (u.alive) this.auras.start(u, 'ready', Infinity, this.colorsOf(u));
          if (u.side === 'ally') {
            this.portrait(u);
            playSfx('ready');
          }
        });
        break;
      }
      case 'phase': {
        const u = this.u(e.unit);
        this.sched(this.lastHitAt + 0.05, () => this.bossPhase(u));
        break;
      }
      case 'ko': {
        const u = this.u(e.unit);
        this.sched(this.lastHitAt + 0.02, () => this.applyKo(u));
        break;
      }
      case 'end':
        this.endWinner = e.winner;
        if (!this.finishScheduled) {
          this.finishScheduled = true;
          this.sched(Math.max(this.lastSched, this.fx.time) + 0.5, () => this.finish(false));
        }
        break;
    }
  }

  private portrait(u: UnitView): void {
    this.hooks.portrait(u.id, { energy: u.energy / this.data.battle.energyMax, ready: u.ready, alive: u.alive });
  }

  // --- animations --------------------------------------------------------------------------------------

  /** Smooth a unit's squash multipliers (1 = rest) toward a target; the unit view snaps them to whole pixels. */
  private squashTo(u: UnitView, x: number, y: number, dur: number, onDone?: () => void): void {
    this.fx.to(u, { sqx: x, sqy: y }, dur, ease.outQuad, { key: u.id + 'q', onDone });
  }

  /** Walk up to the target (melee) or throw something (ranged). Crouch first, stretch while lunging, dust on landing. */
  private beginAttack(a: UnitView, t: UnitView, walk: number, dash = false, skillId?: string, stay = false): void {
    if (!a.alive) return;
    a.setPose(0);
    if (stay) {
      // area 绝技 and guns: the caster plants its feet, braces, and fires from where it stands
      const d = a.side === 'ally' ? 1 : -1;
      this.fx.after(Math.max(0, walk - 0.1), () => {
        if (!a.alive) return;
        a.setPose(2);
        a.poseUntil = this.fx.time + 0.4;
        this.fx.to(a, { ox: -4 * d }, 0.05, ease.outQuad, { key: a.id + 'm' });
        this.squashTo(a, 1.1, 0.92, 0.05, () => this.squashTo(a, 1, 1, 0.2));
      });
      return;
    }
    const skill = skillId ? this.data.skills.skills.find((sk) => sk.id === skillId) : undefined;
    const prof = motionProfile(skill, this.dir.recipe(skillId));
    if (a.ranged) {
      a.setPose(2);
      a.poseUntil = this.fx.time + 0.25;
      const dir = a.side === 'ally' ? 1 : -1;
      this.fx.to(a, { ox: -3 * dir }, 0.06, ease.outQuad, { key: a.id + 'm' });
      this.squashTo(a, prof.squash.x, prof.squash.y, 0.05, () => this.squashTo(a, 0.94, 1.1, 0.06, () => this.squashTo(a, 1, 1, 0.12)));
      this.throwProjectile(a, t, walk);
      return;
    }
    const dir = a.side === 'ally' ? 1 : -1;
    const dest = { ox: t.hx - dir * 38 - a.hx, oy: t.hy + 1 - a.hy };
    this.fx.to(a, dest, walk, ease.inQuad, { key: a.id + 'm' });
    // anticipation squash overlaps the start of the move (no extra delay), then stretch along the lunge, then land
    this.squashTo(a, prof.squash.x, prof.squash.y, 0.05, () => this.squashTo(a, prof.stretch.x, prof.stretch.y, Math.max(0.04, walk - 0.05)));
    this.fx.after(walk, () => {
      if (!a.alive) return;
      this.squashTo(a, 1.12, 0.9, 0.03, () => this.squashTo(a, 1, 1, 0.14));
      this.dir.kick(a.cx - dir * 8, a.root.y - 2, -dir, false);
    });
    // dust kicked up while running in
    this.dir.kick(a.cx - dir * 10, a.root.y - 2, -dir, dash);
    if (dash) { this.dir.trail(a, walk, 0.025, 0x8fd3ff); this.dir.dashLines(a.cx, a.cy, dir, walk); }
    else if (prof.trail) this.dir.trail(a, walk, 0.045, this.colorsOf(a).core);
    this.dir.skid(a.cx - dir * 6, a.root.y - 2, dir);
  }

  /** Ranged basic attacks throw visible things: coins, firecrackers (they burst), bottles (they shatter), lime powder (it clouds). */
  private throwProjectile(a: UnitView, t: UnitView, flight: number): void {
    const kind = a.role === 'zhangFang' ? 'coin' : a.projectile === 'bottle' ? 'bottle_p' : a.projectile === 'lime' ? 'lime_p' : a.projectile === 'firecrackers' ? 'cracker_p' : '';
    const art = kind ? artTexture(kind) : null;
    const proj = { x: a.cx, y: a.cy };
    const p = new Sprite(art ?? Texture.WHITE);
    if (!art) p.width = p.height = 5;
    p.anchor.set(0.5);
    if (!art) p.tint = a.role === 'zhangFang' ? 0xffd23f : 0xbfe8ff;
    p.blendMode = art ? 'normal' : 'add';
    p.zIndex = Z_FX - 1;
    this.world.addChild(p);
    const spin = kind === 'coin' || kind === 'bottle_p' || kind === 'lime_p';
    const tx = t.cx;
    const ty = t.cy;
    let age = 0;
    this.fx.to(proj, { x: tx, y: ty }, flight, ease.linear, {
      onDone: () => {
        p.destroy();
        // the landing: a small burst by kind (visual only; damage is whatever the sim says)
        if (kind === 'cracker_p') { this.dir.popClip('small_explosion', t, -6, { speed: 2.2, additive: true }); this.particles.burst(tx, ty, { count: 8, color: [0xf79617, 0xfbff86, 0xe83b3b], speed: [60, 160], gravity: 260, life: [0.2, 0.4], additive: true }); playSfx('crackle'); }
        else if (kind === 'bottle_p') this.particles.burst(tx, ty, { count: 9, color: [0x547e64, 0xa2a947, 0xc7dcd0], speed: [50, 150], angle: [-Math.PI * 0.9, -Math.PI * 0.1], gravity: 420, life: [0.25, 0.5], size: [1, 2] });
        else if (kind === 'lime_p') this.particles.burst(tx, ty, { count: 12, color: [0xffffff, 0xc7dcd0], speed: [20, 70], gravity: -10, life: [0.4, 0.8], size: [2, 3], grow: 5 });
        else if (kind === 'coin') this.particles.burst(tx, ty, { count: 4, color: [0xf9c22b, 0xfbff86], speed: [30, 90], gravity: 300, life: [0.2, 0.35], additive: true });
      },
    });
    let n = 0;
    const follow = () => {
      if (p.destroyed) return;
      p.position.set(Math.round(proj.x), Math.round(proj.y));
      age += 0.016;
      if (spin) p.rotation = age * 28;
      if (n++ % 2 === 0) this.particles.burst(proj.x, proj.y, { count: 1, color: p.tint, speed: [0, 8], life: [0.15, 0.25], size: [2, 2], additive: true });
      this.fx.after(0.016, follow);
    };
    follow();
  }

  private goHome(u: UnitView): void {
    if (!u.alive) return;
    this.fx.to(u, { ox: 0, oy: 0 }, 0.22, ease.outQuad, { key: u.id + 'm' });
  }

  /** Every hit: flash, knockback, number, particles, sound. Crits, 绝技 and big hits add hit-stop and shake. */
  private applyHit(e: Extract<BattleEvent, { kind: 'hit' }>, a: UnitView, t: UnitView): void {
    if (!t.alive && e.hp > 0) return;
    const ult = this.isUltimate(e.skillId);
    const bigShare = e.damage >= t.maxHp * 0.25;
    const heavy = e.crit || ult || bigShare;
    const dir = t.side === 'ally' ? -1 : 1; // knocked away from the attacker
    const x = t.cx;
    const y = t.cy;
    this.stats.hits++;
    if (a.alive && !a.ranged) {
      a.setPose(2);
      a.poseUntil = this.fx.time + 0.25;
    }
    a.setEnergy(e.actorEnergy, this.data.battle.energyMax);
    t.setEnergy(e.targetEnergy, this.data.battle.energyMax);
    if (a.side === 'ally') this.portrait(a);
    if (t.side === 'ally') this.portrait(t);

    if (e.blocked || (e.damage === 0 && e.absorbed > 0)) {
      this.numbers.spawn(this.s.block, x, t.headY + 6, 'info');
      if (!this.dir.ping(x, y, t.side === 'ally')) this.particles.burst(x, y, { count: 6, color: 0x66e0e0, speed: [40, 90], life: [0.15, 0.3], additive: true });
      playSfx('hit');
      return;
    }
    // white flash (2 frames), knockback 4-8 px, hit pose
    t.flash();
    const b = this.data.battle.knockbackPx;
    const kb = e.crit ? b.max : b.min + (b.max - b.min) * Math.min(1, e.damage / (t.maxHp * 0.25));
    t.kx = dir * kb;
    this.fx.to(t, { kx: 0 }, 0.2, ease.outQuad, { key: t.id + 'k' });
    t.setPose(3);
    t.poseUntil = this.fx.time + 0.2;
    t.setHp(e.hp);
    t.sqx = 1.14;
    t.sqy = 0.88;
    this.squashTo(t, 1, 1, 0.16);
    if (kb >= 5) this.fx.after(0.07, () => t.alive && this.dir.kick(t.cx, t.root.y - 2, dir, false)); // dust along the knockback slide
    if (kb >= 5) this.dir.skid(t.cx, t.root.y - 2, dir);
    if (e.crit || kb >= 7) this.dir.knockTrail(t.cx - dir * 4, t.cy, dir);
    if (e.hp > 0 && !t.raged && e.hp < t.maxHp * 0.3) {
      t.raged = true;
      this.auras.start(t, 'rage', this.fx.time + 1.8, RAGE_COLORS);
      this.dir.statusClip('berserk', t, 1.8);
      this.dir.impactRing(t.cx, t.root.y, C.red);
      this.particles.burst(t.cx, t.root.y - 4, { count: 8, color: [C.red, C.ember, C.orange], speed: [40, 110], angle: [-Math.PI * 0.85, -Math.PI * 0.15], gravity: -30, life: [0.3, 0.6], size: [2, 3], additive: true });
    }

    // damage number: white, gold and bigger on a crit
    this.numbers.spawn(String(e.damage), x, t.headY + 6, e.crit ? 'crit' : 'normal');
    // sparks (hot, fast) + dust (grey, slow, falls) + a cross-shaped impact flash
    const away = dir > 0 ? [-Math.PI * 0.45, Math.PI * 0.45] : [Math.PI * 0.55, Math.PI * 1.45];
    this.particles.burst(x, y, {
      count: heavy ? 14 : 7, color: e.crit ? [0xffd23f, 0xffffff, 0xff9a3a] : [0xffffff, 0xffe9a0, 0xffb347], speed: [80, heavy ? 240 : 170],
      angle: [away[0], away[1]], gravity: 420, life: [0.18, 0.4], size: [2, 3], additive: true,
    });
    this.particles.burst(x, t.root.y - 2, { count: heavy ? 6 : 3, color: 0xb9c3d4, speed: [14, 46], angle: [-Math.PI * 0.95, -Math.PI * 0.05], life: [0.35, 0.6], size: [3, 4], grow: 4 });
    this.dir.hitFx({ x, y, footY: t.root.y, dir, crit: e.crit, heavy, melee: !a.ranged && !ult });
    if (a.side === 'ally') this.combo.hit(this.fx.time);
    a.focusUntil = t.focusUntil = this.fx.time + 1.2; // their labels stay up while they fight

    if (heavy) {
      this.hitStop(60 + Math.random() * 20);
      this.shake(e.crit || ult ? 4 : 2.5, 0.22);
      if (e.crit) {
        this.stats.crits++;
        if (this.slowT <= 0) this.punch(x, y, 1.035, 0.03, 0.22);
      }
      this.hooks.fx?.(e.crit ? 'crit' : 'hit');
      playSfx(e.crit ? 'crit' : 'hit_heavy');
    } else {
      this.hooks.fx?.('hit');
      playSfx('hit');
    }
    if (ult) this.ultBurst(x, y, t, a);
  }

  /** 绝技 landing: ring of sparks, bass hit, bigger shake. The first landing of a move also gets the full impact. */
  private ultBurst(x: number, y: number, t: UnitView, caster: UnitView): void {
    const col = this.colorsOf(caster);
    this.particles.burst(x, y, { count: 22, color: [0xffd23f, 0xffffff, 0xff7a3a, col.core], speed: [120, 260], life: [0.25, 0.5], size: [2, 4], additive: true, drag: 3 });
    this.flashOverlay(0xffffff, 0.35, 0.12);
    this.shake(6, 0.3);
    playSfx('bass_hit');
    if (!this.impactPending) return;
    this.impactPending = false;
    // impact frame: two frames of colour-inverted, white-washed high contrast, then chromatic split, shockwave and a camera punch
    this.invertFrames = Math.max(this.invertFrames, 2);
    this.flashOverlay(0xffffff, 0.85, 0.09);
    this.dir.impactRing(x, t.root.y, col.core);
    this.shockwave(x, y, 0.8);
    if (!fxQuality.low) {
      if (!this.chromaFilter) this.chromaFilter = new RGBSplitFilter({ red: { x: -7, y: 0 }, green: { x: 0, y: 2 }, blue: { x: 7, y: 0 } });
      this.chromaT = 0;
    }
    this.radial.start(x, y, col.hot, 0.45);
    if (this.slowT <= 0) this.punch(x, y, 1.09, 0.06, 0.38);
  }

  /** Camera punch-in at a point, hold, then an overshooting settle back to rest. Shares the finishing blow's tween keys. */
  private punch(x: number, y: number, z: number, hold: number, settle: number): void {
    const c = this.cam2;
    this.ui.to(c, { z, fx: Math.round(x), fy: Math.round(y) }, 0.05, ease.outCubic, { key: 'zoomIn' });
    this.ui.to(c, { z: 1, fx: VIRTUAL_W / 2, fy: VIRTUAL_H / 2 }, settle, ease.outBack, { key: 'zoomOut', delay: 0.05 + hold });
  }

  private startUltimate(a: UnitView, skillId: string, targets: string[] = []): void {
    this.stats.ults++;
    const p = this.plan(a.id);
    p.free = Math.max(p.free, this.fx.time + 0.05);
    a.energy = 0;
    a.ready = false;
    a.setEnergy(0, this.data.battle.energyMax);
    if (a.side === 'ally') this.portrait(a);
    // dim the field and keep the caster above the dim until its move has finished
    this.dimHolds++;
    a.zBoost = Z_DIM + 100;
    this.ui.to(this.dim, { alpha: 0.62 }, 0.1, ease.outQuad, { key: 'dim' });
    this.stats.cutIns++;
    playSfx('whoosh');
    playSfx('bass_hit');
    this.hooks.fx?.('cutin');
    this.ultIdx.set(a.id, 0);
    // big burst aura on the caster for the whole move, radial speed lines behind the cut-in, the 'skill' pose of the rig
    const col = this.colorsOf(a);
    this.auras.stop(a, 'ready');
    this.auras.start(a, 'ult', Infinity, col);
    this.impactPending = true;
    this.radial.start(a.cx, a.cy, col.core, 1.15);
    a.play('skill');
    this.sched(this.fx.time + 0.02, () => this.dir.cast(skillId, { caster: a, target: this.units.get(targets[0] ?? '') }));
    const cutPortrait = this.portraits?.[a.id] ?? this.portraits?.[`role:${a.role}`];
    this.cutIn.play(a.side, this.skillName(skillId), () => {
      this.flashOverlay(0xffffff, 0.45, 0.1);
      this.hooks.fx?.('ult');
    }, cutPortrait);
    // lift the dim after the move, then drop the caster's z boost (goHome clears it)
    this.sched(p.free + 0.1, () => {
      // p.free may still grow while this batch is consumed; wait for the final value
      this.sched(this.plan(a.id).free + 0.25, () => {
        if (--this.dimHolds <= 0) {
          this.dimHolds = 0;
          this.ui.to(this.dim, { alpha: 0 }, 0.2, ease.outQuad, { key: 'dim' });
        }
        a.zBoost = 0;
        this.auras.stop(a, 'ult');
      });
    });
  }

  private handleEffect(e: Extract<BattleEvent, { kind: 'effect' }>): void {
    const map: Record<string, { status: string; text: string; color: number }> = {
      taunt_shield: { status: 'shield', text: 'shield', color: 0x66e0e0 },
      slow_gauge: { status: 'slow', text: 'slow', color: 0x6aa0ff },
      stun: { status: 'stun', text: 'stun', color: 0xffe14a },
      buff_attack_allies: { status: 'buff', text: 'atkUp', color: 0xffc43a },
      buff_crit_allies: { status: 'buff', text: 'critUp', color: 0xffc43a },
      block_allies: { status: 'block', text: 'block', color: 0x66e0e0 },
      reduce_damage_allies: { status: 'block', text: 'block', color: 0x66e0e0 },
    };
    if (this.handleSpecialEffect(e)) return;
    const m = map[e.effect];
    if (!m) return;
    const at = e.effect === 'stun' ? Math.max(this.fx.time, this.lastHitAt) + 0.02 : this.fx.time + 0.05;
    this.sched(at, () => {
      e.targets.forEach((id, i) => {
        const t = this.u(id);
        if (!t.alive) return;
        t.status.set(m.status, this.fx.time + e.duration);
        if (i === 0 || e.targets.length <= 2) this.numbers.spawn(this.s[m.text], t.cx, t.headY - 2, 'info');
        this.particles.burst(t.cx, t.root.y - 6, { count: 6, color: m.color, speed: [30, 70], gravity: -30, life: [0.3, 0.5], additive: true });
      });
    });
  }

  /** S20 effect kinds: marks, bleeding, plans, drains, counters. Returns true when the event needs nothing else. */
  private handleSpecialEffect(e: Extract<BattleEvent, { kind: 'effect' }>): boolean {
    const after = Math.max(this.fx.time, this.lastHitAt) + 0.05;
    const each = (fn: (u: UnitView, i: number) => void) => this.sched(after, () => e.targets.forEach((id, i) => { const u = this.u(id); if (u.alive) fn(u, i); }));
    switch (e.effect) {
      case 'mark_target':
        each((u) => {
          this.dir.markTarget(u, e.duration);
          u.status.set('mark', this.fx.time + e.duration);
          this.numbers.spawn(this.s.marked, u.cx, u.headY - 6, 'gold');
          playSfx('ready');
        });
        return true;
      case 'mark_kill':
        this.sched(after, () => {
          this.numbers.spawn(this.s.refund, VIRTUAL_W / 2, 330, 'gold');
          for (const u of this.units.values()) if (u.side === 'ally' && u.alive) this.dir.popClip('buff_arrow', u, -4, { speed: 1.5, additive: true });
          playSfx('coin_rain');
        });
        return true;
      case 'bleed':
        each((u) => { u.status.set('bleed', this.fx.time + e.duration); this.numbers.spawn(this.s.bleed, u.cx, u.headY - 2, 'info'); this.dir.pinClip('bleeding', u, e.duration); });
        return true;
      case 'plan_allies':
        each((u, i) => {
          u.status.set('buff', this.fx.time + e.duration);
          if (i === 0) this.numbers.spawn(this.s.plan, u.cx, u.headY - 6, 'gold');
          this.dir.popClip('buff_arrow', u, -4, { speed: 1.4, additive: true });
          this.dir.pinClip('haste', u, Math.min(e.duration, 3));
        });
        return true;
      case 'cleanse':
        each((u) => this.dir.popClip('heal_plus', u, -6, { speed: 1.6 }));
        return true;
      case 'energy_drain':
        each((u) => { this.numbers.spawn(this.s.drain, u.cx, u.headY - 2, 'info'); this.particles.burst(u.cx, u.cy, { count: 8, color: [0xa884f3, 0xd8c8ff], speed: [30, 80], gravity: -80, life: [0.4, 0.7], additive: true }); this.dir.popClip('confused', u, -30, { speed: 1.2 }); });
        return true;
      case 'counter_stance':
        each((u) => { u.status.set('block', this.fx.time + e.duration); this.numbers.spawn(this.s.counter, u.cx, u.headY - 2, 'info'); this.dir.popClip('metal_clang', u, -16); this.dir.pinClip('power_up_aura', u, e.duration); });
        return true;
      default:
        return false;
    }
  }

  private bossPhase(u: UnitView): void {
    this.banner(this.s.phase2);
    this.gradeTarget = { ...BOSS_GRADE, red: BOSS_GRADE.red + 0.12, blue: BOSS_GRADE.blue - 0.06 };
    this.dir.bossPhase(u);
    playSfx('phase');
    this.hooks.fx?.('phase');
  }

  private applyKo(u: UnitView): void {
    if (!u.alive) return;
    u.alive = false;
    this.alive[u.side]--;
    this.stats.kos++;
    u.setPose(3);
    u.setBarsVisible(false);
    u.status.clear();
    u.ready = false;
    this.auras.clearUnit(u);
    if (u.side === 'ally') this.portrait(u);
    // fly back in an arc, land with dust, bounce once, then blink out
    const dir = u.side === 'ally' ? -1 : 1;
    this.fx.to(u, { kx: dir * 38, ox: u.ox, oy: u.oy }, 0.5, ease.outCubic, { key: u.id + 'k' });
    this.fx.to(u, { ox: 0, oy: 0 }, 0.3, ease.outQuad, { key: u.id + 'm' });
    const land = (strong: boolean) => this.dir.kick(u.cx, u.root.y, -dir, strong);
    this.fx.to(u, { hop: -26 }, 0.16, ease.outQuad, {
      key: u.id + 'h',
      onDone: () => this.fx.to(u, { hop: 0 }, 0.16, ease.inQuad, {
        key: u.id + 'h',
        onDone: () => {
          land(true);
          this.shake(1.5, 0.1);
          this.fx.to(u, { hop: -8 }, 0.08, ease.outQuad, { key: u.id + 'h', onDone: () => this.fx.to(u, { hop: 0 }, 0.08, ease.inQuad, { key: u.id + 'h', onDone: () => land(false) }) });
        },
      }),
    });
    const steps = [0.25, 1, 0.25, 1, 0.25, 0.7, 0];
    steps.forEach((a, i) => this.sched(this.fx.time + 0.55 + i * 0.07, () => (u.fade = a)));
    // a 兄弟 going down is a defeat sting; enemies get the plain KO sound
    playSfx(u.side === 'ally' ? 'defeat' : 'ko');
    this.hooks.fx?.('ko');
    if (this.alive[u.side] <= 0) this.finishingBlow(u);
  }

  /** Last KO of a side: 0.6 s slow-motion with a zoom on the unit that fell. */
  private finishingBlow(u: UnitView): void {
    const boss = u.boss && u.side === 'enemy';
    this.slowT = this.data.battle.finishingSlowMoSeconds + 0.08 + (boss ? 0.6 : 0);
    this.hitStop(boss ? 120 : 80);
    if (boss) this.dir.bossFinish(u);
    const c = this.cam2;
    c.fx = Math.round(u.cx);
    c.fy = Math.round(u.cy);
    this.ui.to(c, { z: boss ? 1.5 : 1.35 }, 0.25, ease.outCubic, { key: 'zoomIn' });
    this.ui.to(c, { z: 1 }, 0.35, ease.inOutQuad, { key: 'zoomOut', delay: this.data.battle.finishingSlowMoSeconds + (boss ? 0.6 : 0) + 0.15 });
    // the slow-mo ends on a held frame: the fallen unit flashes white mid-air and kicks up dust
    this.ui.after(Math.max(0.1, this.slowT - 0.05), () => {
      this.hitStop(boss ? 190 : 150);
      u.flash();
      this.dir.kick(u.cx, u.root.y, 1, true);
      this.dir.kick(u.cx, u.root.y, -1, true);
      this.shake(2.5, 0.2);
    });
    if (!boss) {
      this.flashOverlay(0xffffff, 0.3, 0.2);
      this.shake(4, 0.3);
    }
    this.hooks.fx?.('finish');
  }

  private finish(skipped: boolean): void {
    if (this.finished) return;
    this.finished = true;
    const won = this.endWinner === 'ally';
    for (const u of this.units.values()) {
      if (!u.alive) continue;
      const winnerSide = won ? 'ally' : 'enemy';
      if (u.side === winnerSide && !skipped) this.victoryPose(u);
      else if (u.side === winnerSide) u.setPose(2);
    }
    for (const u of this.units.values()) if (u.side === 'ally') this.hooks.portrait(u.id, { energy: u.energy / this.data.battle.energyMax, ready: false, alive: u.alive });
    if (won && !skipped) this.dir.victory(this.s.stamp ?? '');
    playSfx(won ? 'win' : 'lose');
    this.hooks.fx?.('finish');
    this.dimHolds = 0;
    this.ui.to(this.dim, { alpha: 0 }, 0.2, ease.outQuad, { key: 'dim' });
    if (skipped) this.hooks.finished(won);
    else this.fx.after(won ? 1.1 : 0.8, () => {
      this.dir.hideStamp();
      this.hooks.finished(won);
    });
  }

  /** Raised-fist hop twice with sparkles. */
  private victoryPose(u: UnitView): void {
    u.setPose(2);
    const hop = (n: number) => {
      if (n === 0) return;
      this.fx.to(u, { hop: -9 }, 0.12, ease.outQuad, {
        key: u.id + 'h',
        onDone: () => this.fx.to(u, { hop: 0 }, 0.12, ease.inQuad, { key: u.id + 'h', onDone: () => hop(n - 1) }),
      });
    };
    hop(3);
    this.particles.burst(u.cx, u.cy - 20, { count: 8, color: [0xffd23f, 0xffffff], speed: [30, 90], angle: [-Math.PI * 0.9, -Math.PI * 0.1], gravity: 160, life: [0.5, 0.9], additive: true });
  }

  // --- screen effects -----------------------------------------------------------------------------------

  /** Freezes game time for `ms` real milliseconds (the flash and the pose stay on screen). */
  private hitStop(ms: number): void {
    this.freezeT = Math.max(this.freezeT, ms / 1000);
    this.stats.hitStops++;
  }

  private shake(amp: number, dur: number): void {
    if (amp >= this.shakeAmp * Math.max(0, this.shakeT / this.shakeDur)) {
      this.shakeAmp = amp;
      this.shakeDur = dur;
      this.shakeT = dur;
    }
    this.stats.shakes++;
  }

  private flashOverlay(color: number, alpha: number, dur: number): void {
    this.overlay.tint = color;
    this.overlay.alpha = alpha;
    this.ui.to(this.overlay, { alpha: 0 }, dur, ease.linear, { key: 'overlay' });
  }

  /** Big centre-screen word (boss power-up). Real time. */
  private banner(text: string): void {
    const t = new Text({
      text,
      style: {
        fontFamily: '"PingFang SC","Noto Sans CJK SC","WenQuanYi Zen Hei",sans-serif', fontSize: 46, fontWeight: '900', fill: 0xff7a4a,
        stroke: { color: 0x2a0600, width: 7 }, letterSpacing: 8,
      },
      resolution: 1,
    });
    t.anchor.set(0.5);
    t.position.set(VIRTUAL_W / 2, 190);
    t.scale.set(2);
    t.alpha = 0;
    (this.banners as Container).addChild(t);
    this.ui.to(t.scale, { x: 1, y: 1 }, 0.15, ease.outCubic);
    this.ui.to(t, { alpha: 1 }, 0.08, ease.linear);
    this.ui.to(t, { alpha: 0 }, 0.3, ease.linear, { delay: 0.9, onDone: () => t.destroy() });
  }
}
