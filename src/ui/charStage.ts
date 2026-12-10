// The little stage of the character view: the brother's rigged battle sprite idles in front of a training dummy.
// Tap = attack, long press = 绝技 (animation plus its FX recipe, played by the battle's FxDirector). Render only.
import { Application, Container, Texture } from 'pixi.js';
import type { BattleUnitView } from '../battle/sim';
import { loadSheetById, type Sheet } from '../battle/assets';
import { FxDirector, type FxHost } from '../battle/fx';
import { withRoleFallbacks } from '../battle/fx/recipes';
import { FX_RECIPES } from '../battle/fx/recipes';
import { Particles } from '../battle/vfx';
import { Tweens } from '../battle/tween';
import { UnitView } from '../battle/unitView';
import { VIRTUAL_W } from '../core/stage';
import type { GameData } from '../systems';
import { playSfx } from '../battle/sfx';

/** World y of the ground in the battle stage; the stage window shows a band around it. */
const GROUND_Y = 432;
export const STAGE_H = 200;
const FLOOR = 168;

export interface CharStageOpts {
  data: GameData;
  /** Manifest id of the unit sheet to animate (e.g. unit_daShou_a). */
  sheetId: string;
  fallbackSheetId: string;
  view: BattleUnitView;
  /** 绝技 id (role or story). */
  ultimateId: string | undefined;
  scale?: number;
}

export class CharStage {
  readonly canvas: HTMLCanvasElement;
  private app: Application | null = null;
  private dead = false;
  private hero!: UnitView;
  private dummy!: UnitView;
  private dir!: FxDirector;
  private readonly particles = new Particles(160);
  private readonly game = new Tweens();
  private readonly ui = new Tweens();
  private busy = 0;
  private time = 0;
  private opts!: CharStageOpts;

  private constructor() {
    this.canvas = document.createElement('canvas');
  }

  static async create(host: HTMLElement, opts: CharStageOpts): Promise<CharStage> {
    const st = new CharStage();
    st.opts = opts;
    const app = new Application();
    await app.init({ width: VIRTUAL_W, height: STAGE_H, backgroundAlpha: 0, antialias: false, roundPixels: true, resolution: 1, autoDensity: false });
    if (st.dead) {
      app.destroy(true, { children: true, texture: false });
      return st;
    }
    st.app = app;
    Texture.WHITE.source.scaleMode = 'nearest';
    app.canvas.className = 'cv-stage-canvas';
    host.append(app.canvas);
    await st.build();
    app.ticker.add((tk) => st.tick(Math.min(0.05, tk.deltaMS / 1000)));
    return st;
  }

  private async build(): Promise<void> {
    const { data, view } = this.opts;
    const app = this.app as Application;
    const sheet = ((await loadSheetById(this.opts.sheetId)) ?? (await loadSheetById(this.opts.fallbackSheetId))) as Sheet;
    const dummySheet = (await loadSheetById('unit_dingMen_a')) as Sheet;
    if (this.dead) return;
    const world = new Container();
    world.sortableChildren = true;
    world.y = -(GROUND_Y - FLOOR);
    app.stage.addChild(world);
    const fxHost: FxHost = {
      particles: this.particles,
      after: (d, fn) => this.game.after(d, fn),
      ui: this.ui,
      shake: (a, d) => this.shake(a, d),
      flash: () => undefined,
      invert: () => undefined,
      hitStop: () => undefined,
      shockwave: () => undefined,
      units: () => [this.hero, this.dummy],
      skillDuration: (id) => data.skills.skills.find((sk) => sk.id === id)?.effect.duration ?? 0,
      sfx: (name) => playSfx(name as Parameters<typeof playSfx>[0]),
      slowmo: () => undefined,
      hop: () => undefined,
      blink: () => undefined,
    };
    const stageFx = new Container();
    const recipes = withRoleFallbacks(FX_RECIPES, data.skills.skills, data.roles.roles);
    this.dir = new FxDirector(fxHost, recipes, stageFx);
    this.dir.layer.ground.zIndex = 2;
    this.dir.layer.air.zIndex = 900;
    this.particles.container.zIndex = 880;
    world.addChild(this.dir.layer.ground, this.dir.layer.air, this.particles.container);
    this.hero = new UnitView(view, sheet, '', 110, GROUND_Y, { scale: this.opts.scale ?? 1.25 });
    this.hero.setBarsVisible(false);
    const dv: BattleUnitView = { id: 'dummy', name: '', side: 'enemy', role: 'dingMen', row: 'front', slot: 0, level: 1, boss: false, maxHp: 1000, stats: view.stats };
    this.dummy = new UnitView(dv, dummySheet, '', 262, GROUND_Y, { scale: 1 });
    this.dummy.setBarsVisible(false);
    world.addChild(this.hero.root, this.dummy.root);
    this.hero.layout();
    this.dummy.layout();
  }

  private shakeT = 0;
  private shakeA = 0;
  private shake(a: number, d: number): void {
    this.shakeA = Math.max(this.shakeA, a);
    this.shakeT = Math.max(this.shakeT, d);
  }

  private tick(dt: number): void {
    if (!this.app || !this.hero) return;
    this.time += dt;
    this.game.update(dt);
    this.ui.update(dt);
    this.dir.update(dt);
    this.particles.update(dt);
    this.hero.update(dt, this.time);
    this.dummy.update(dt, this.time);
    const world = this.app.stage.children[0] as Container;
    if (this.shakeT > 0) {
      this.shakeT -= dt;
      world.x = Math.round((Math.random() * 2 - 1) * this.shakeA);
    } else {
      world.x = 0;
      this.shakeA = 0;
    }
  }

  /** A basic swing: step in, hit, step back. */
  attack(): void {
    if (!this.app || this.busy > this.time) return;
    this.busy = this.time + 0.7;
    const h = this.hero;
    h.setPose(2);
    this.game.to(h, { ox: 60 }, 0.18, undefined, { key: 'hm' });
    this.game.after(0.22, () => {
      this.hit(false);
      h.setPose(0);
      this.game.to(h, { ox: 0 }, 0.3, undefined, { key: 'hm' });
    });
  }

  /** Switches the 绝技 the demo button plays (the character view's skill picker). */
  setUltimate(id: string): void {
    this.opts.ultimateId = id;
  }

  /** The 绝技: skill animation, its FX recipe on the dummy, sound. */
  ultimate(): void {
    if (!this.app || this.busy > this.time) return;
    const id = this.opts.ultimateId;
    this.busy = this.time + 1.6;
    const h = this.hero;
    const d = this.dummy;
    h.play('skill');
    playSfx('skill');
    if (id) {
      this.dir.cast(id, { caster: h });
      this.dir.attack(id, { caster: h, target: d });
      this.game.after(0.45, () => {
        this.hit(true);
        this.dir.hit(id, { caster: h, target: d, index: 0, count: 1 });
      });
    }
    this.game.after(1.2, () => h.setPose(0));
  }

  private hit(heavy: boolean): void {
    const d = this.dummy;
    d.flash();
    d.setPose(3);
    d.kx = 7;
    this.game.to(d, { kx: 0 }, 0.25);
    this.game.after(0.3, () => d.setPose(0));
    this.dir.hitFx({ x: d.cx, y: d.cy, footY: d.root.y, dir: 1, crit: heavy, heavy, melee: true });
    this.shake(heavy ? 3 : 1, 0.12);
    playSfx(heavy ? 'hit_heavy' : 'hit');
  }

  destroy(): void {
    this.dead = true;
    if (!this.app) return;
    this.app.ticker.stop();
    this.dir?.clear();
    this.app.destroy(true, { children: true, texture: false });
    this.app = null;
  }
}
