// P1 brawler view: draws the sim (backdrop, fighters sorted by depth, telegraphs, projectiles) and turns its events into juice
// (flash, numbers, particles, hit-stop, shake, cut-in, slow-mo). Render-only: nothing here changes the sim except by calling step().
import { RGBSplitFilter } from 'pixi-filters';
import { Application, Container, Rectangle, RenderTexture, Sprite, Texture } from 'pixi.js';
import type { LookSpec } from '../types';
import { BG_Y, BRAWL_H, BRAWL_W, GROUND_Y } from './dims';
import type { BattleAssets, Sheet } from '../battle/assets';
import { FxLayer } from '../battle/fx/layer';
import { playPvfx, type PvfxName } from '../battle/fx/pvfx';
import { fxQuality } from '../battle/fx/quality';
import { coin, teamRing } from '../battle/fx/textures';
import { artTexture } from '../battle/looks';
import { Tweens, ease } from '../battle/tween';
import { FloatingNumbers, Particles, glowTexture, vignetteTexture } from '../battle/vfx';
import { playSfx } from '../audio';
import { FighterView } from './fighterView';
import type { Brawl, BrawlEvent, Fighter } from './sim';
import type { BrawlInput } from '../types';


export interface BrawlViewOpts {
  app: Application;
  sim: Brawl;
  assets: BattleAssets;
  /** look and palette of the chosen brother */
  look: LookSpec;
  palette?: string;
  portrait?: Texture;
  /** emote strip for the telegraph "!" */
  exclaim?: Sheet;
  /** the sheet the fighter uses and one per enemy kit */
  fighterSheet: Sheet;
  enemySheet: (kit: string) => Sheet;
  enemyLook: (type: string, index: number) => LookSpec | undefined;
  skillName: string;
  /** polls the touch / keyboard input once per rendered frame (edges are consumed) */
  poll: () => BrawlInput;
  hooks: {
    banner: (text: string) => void;
    combo: (n: number) => void;
    perk: (choices: string[]) => void;
    /** the 绝技 cut-in (a DOM band; the view holds the sim for its length) */
    cutin: (skill: string) => void;
    end: (won: boolean) => void;
    room: (room: number) => void;
  };
  strings: Record<string, string>;
}

export class BrawlView {
  readonly stats = { hits: 0, crits: 0, heavy: 0, hitStops: 0, shakes: 0, ults: 0, kos: 0, frames: 0 };
  readonly frameMs: number[] = [];
  readonly sim: Brawl;
  private readonly o: BrawlViewOpts;
  private readonly app: Application;
  private readonly cam = new Container();
  private readonly world = new Container();
  private readonly layer = new FxLayer(56);
  private readonly particles = new Particles(140);
  private readonly numbers = new FloatingNumbers(22);
  private readonly bgTex: RenderTexture;
  private readonly bgSrc = new Container();
  private readonly bgLayers: Sprite[] = [];
  private readonly dim = new Sprite(Texture.WHITE);
  private readonly flash = new Sprite(Texture.WHITE);
  private readonly fade = new Sprite(Texture.WHITE);
  private readonly bossGrade = new Sprite(Texture.WHITE);
  private readonly ui = new Tweens();
  private cutT = 0;
  private readonly platformLayer = new Container();
  private readonly views = new Map<number, FighterView>();
  private readonly player: FighterView;
  private readonly markers: Sprite[] = [];
  private readonly rings: Sprite[] = [];
  private readonly shots: Sprite[] = [];
  private readonly glows: Sprite[] = [];
  private readonly shadowsOfBottles: Sprite[] = [];
  private readonly pending = new Map<number, number>();
  private acc = 0;
  private animNow = 0;
  private realTime = 0;
  private hitStopT = 0;
  private timeScale = 1;
  private slowT = 0;
  private shakeT = 0;
  private shakeAmp = 0;
  private shakeDur = 1;
  private cutActive = false;
  private paused = false;
  private ended = false;
  private winPose = false;
  private zoom = { z: 1, fx: BRAWL_W / 2, fy: GROUND_Y - 40 };
  private lastRoom = -1;
  private disposed = false;

  constructor(o: BrawlViewOpts) {
    this.o = o;
    this.app = o.app;
    this.sim = o.sim;
    this.bgTex = RenderTexture.create({ width: BRAWL_W, height: BRAWL_H, resolution: 1, scaleMode: 'nearest' });

    // backdrop (baked once per room): sky, three parallax layers, ground, vignette
    const sky = new Sprite(Texture.WHITE);
    sky.tint = 0x141a2e;
    sky.width = BRAWL_W;
    sky.height = BRAWL_H;
    this.bgSrc.addChild(sky);
    for (const tex of o.assets.backdrop) {
      const l = new Sprite(tex);
      l.y = BG_Y;
      this.bgSrc.addChild(l);
      this.bgLayers.push(l);
    }
    const ground = new Sprite(Texture.WHITE);
    ground.tint = 0x1a1f2c;
    ground.width = BRAWL_W;
    ground.height = BRAWL_H;
    ground.y = BG_Y + 330;
    this.bgSrc.addChild(ground);
    const vig = new Sprite(vignetteTexture());
    vig.width = BRAWL_W;
    vig.height = BG_Y + 330;
    this.bgSrc.addChild(vig);
    const bg = new Sprite(this.bgTex);
    this.cam.addChild(bg);

    this.world.sortableChildren = true;
    this.layer.ground.zIndex = 1;
    this.layer.air.zIndex = 99999;
    this.particles.container.zIndex = 99998;
    this.numbers.container.zIndex = 100000;
    this.platformLayer.zIndex = 2;
    this.world.addChild(this.platformLayer, this.layer.ground, this.layer.air, this.particles.container, this.numbers.container);
    this.cam.addChild(this.world);
    this.app.stage.addChild(this.cam);

    // marker pools (telegraph lanes, rings, bottle landing marks, bullets, trail glows) live on the ground layer
    for (let i = 0; i < 6; i++) {
      const s = new Sprite(Texture.WHITE);
      s.visible = false;
      s.tint = 0xff3a2a;
      this.layer.ground.addChild(s);
      this.markers.push(s);
    }
    for (let i = 0; i < 6; i++) {
      const s = new Sprite(teamRing(16, 7));
      s.anchor.set(0.5);
      s.visible = false;
      s.tint = 0xff3a2a;
      this.layer.ground.addChild(s);
      this.shadowsOfBottles.push(s);
    }
    {
      // the boss ground-pound ring (one size, one texture)
      const r = new Sprite(teamRing(o.sim.data.boss.moves.pound.radius, Math.round(o.sim.data.boss.moves.pound.radius * 0.5)));
      r.anchor.set(0.5);
      r.visible = false;
      r.tint = 0xff3a2a;
      this.layer.ground.addChild(r);
      this.rings.push(r);
    }
    const glow = glowTexture();
    for (let i = 0; i < 14; i++) {
      const g = new Sprite(glow);
      g.anchor.set(0.5);
      g.blendMode = 'add';
      g.tint = 0x66e0e0;
      g.width = 40;
      g.height = 18;
      g.visible = false;
      this.layer.ground.addChild(g);
      this.glows.push(g);
    }
    const bolt = artTexture(o.look.weapon ?? 'bottle') ?? artTexture('bottle');
    for (let i = 0; i < 10; i++) {
      const s = new Sprite(bolt ?? Texture.WHITE);
      s.anchor.set(0.5);
      s.visible = false;
      this.world.addChild(s);
      this.shots.push(s);
    }

    for (const [spr, color, z] of [[this.dim, 0x05030c, 200000], [this.bossGrade, 0xb01020, 200001], [this.flash, 0xff2a20, 200002], [this.fade, 0x000000, 200003]] as [Sprite, number, number][]) {
      spr.tint = color;
      spr.width = BRAWL_W + 80;
      spr.height = BRAWL_H + 80;
      spr.position.set(-40, -40);
      spr.alpha = 0;
      spr.zIndex = z;
      this.world.addChild(spr);
    }
    this.bossGrade.blendMode = 'add';
    this.fade.alpha = 0;

    this.player = new FighterView({ sheet: o.fighterSheet, look: o.look, palette: o.palette, hero: true });
    this.world.addChild(this.player.root);
    this.player.play('idle');

    this.bake(0);
    this.syncRoom();
  }

  // --- helpers ---------------------------------------------------------------------------------

  private bake(room: number): void {
    const scroll = room >= this.sim.data.rooms.length ? 1 : this.sim.data.rooms[room].scroll;
    const off = scroll * (this.bgLayers[0].texture.width - BRAWL_W);
    const k = [0.45, 0.75, 1];
    this.bgLayers.forEach((l, i) => (l.x = -Math.round(off * k[i])));
    this.app.renderer.render({ container: this.bgSrc, target: this.bgTex, clear: true });
    this.buildPlatforms();
  }

  /** The room's one-way platforms: plank top, edge highlight and a dark underside (plain rectangles, no textures). */
  private buildPlatforms(): void {
    for (const c of this.platformLayer.removeChildren()) c.destroy({ children: true });
    for (const pl of this.sim.platforms) {
      const g = new Container();
      const rect = (color: number, x: number, y: number, w: number, h: number, a = 1) => {
        const r = new Sprite(Texture.WHITE);
        r.tint = color; r.position.set(x, y); r.width = w; r.height = h; r.alpha = a;
        g.addChild(r);
      };
      const y = GROUND_Y - pl.z;
      rect(0x0b0a14, pl.x - 2, y - 2, pl.w + 4, 12);
      rect(0x7a5230, pl.x, y, pl.w, 8);
      rect(0xa9743f, pl.x, y, pl.w, 2);
      rect(0x4a2f1c, pl.x, y + 6, pl.w, 2);
      for (let x = pl.x + 14; x < pl.x + pl.w - 6; x += 22) rect(0x4a2f1c, x, y + 2, 2, 4);
      rect(0x05050c, pl.x + 4, y + 10, pl.w - 8, 3, 0.35);
      this.platformLayer.addChild(g);
    }
  }

  private syncRoom(): void {
    if (this.lastRoom === this.sim.room) return;
    this.lastRoom = this.sim.room;
    this.bake(this.sim.room);
    this.bossGrade.alpha = this.sim.isBossRoom ? 0.07 : 0;
    this.o.hooks.room(this.sim.room);
  }

  private sy(_y: number): number { return GROUND_Y; }

  private chest(f: { y: number; z: number }, h: number): number { return this.sy(f.y) - f.z - h * 0.55; }

  /** Freezes the whole picture for a moment (the weight of a hit). */
  hitStop(ms: number): void {
    this.hitStopT = Math.max(this.hitStopT, ms / 1000);
    this.stats.hitStops++;
  }

  shake(amp: number, dur: number): void {
    this.shakeAmp = Math.max(this.shakeT > 0 ? this.shakeAmp * (this.shakeT / this.shakeDur) : 0, amp);
    this.shakeT = dur;
    this.shakeDur = dur;
    this.stats.shakes++;
  }

  private pv(name: PvfxName, x: number, y: number, o: { flip?: boolean; scale?: number; life?: number; additive?: boolean; ground?: boolean } = {}): void {
    playPvfx(this.layer, this.o.assets.pvfx[name], x, y, o);
  }

  setPaused(p: boolean): void {
    this.paused = p;
  }

  get isPaused(): boolean { return this.paused; }

  // --- main step -------------------------------------------------------------------------------

  /** Real-time step from the ticker (seconds). Runs the sim in fixed steps scaled by hit-stop, slow-mo and cut-ins. */
  tick(realDt: number): void {
    if (this.disposed) return;
    const rdt = Math.min(realDt, 0.05);
    this.stats.frames++;
    this.frameMs.push(realDt * 1000);
    if (this.frameMs.length > 4000) this.frameMs.splice(0, 2000);
    this.realTime += rdt;
    this.ui.update(rdt);
    if (this.cutActive) {
      this.cutT -= rdt;
      if (this.cutT <= 0) {
        this.cutActive = false;
        this.pv('speed_lines', this.sim.player.x, GROUND_Y - this.sim.player.z - 30, { flip: this.sim.player.face < 0, scale: 2 });
      }
    }
    this.particles.update(rdt);
    this.numbers.update(rdt);
    this.layer.update(rdt);
    for (const v of this.views.values()) v.frameTick();
    this.player.frameTick();

    const sim = this.sim;
    let simDt = 0;
    if (!this.paused && !this.cutActive && !this.ended) {
      if (this.hitStopT > 0) this.hitStopT -= rdt;
      else {
        if (this.slowT > 0) {
          this.slowT -= rdt;
          if (this.slowT <= 0) this.timeScale = 1;
        }
        simDt = rdt * this.timeScale;
      }
    }
    const dt = sim.tune.dt;
    this.acc += simDt;
    let first = true;
    let guard = 0;
    while (this.acc >= dt && guard++ < 6) {
      this.acc -= dt;
      const inp = this.o.poll();
      sim.step(first ? inp : { ...inp, attack: false, dodge: false, ult: false });
      first = false;
      this.animNow += dt;
      for (const ev of sim.drain()) this.handle(ev);
      if (this.cutActive || this.hitStopT > 0 || sim.phase === 'perk' || this.ended) {
        this.acc = 0;
        break;
      }
    }
    if (this.acc > dt * 6) this.acc = 0;
    if (this.comboT > 0) {
      this.comboT -= rdt;
      if (this.comboT <= 0 && this.combo > 0) { this.combo = 0; this.o.hooks.combo(0); }
    }
    if (this.splitT > 0) {
      this.splitT -= rdt;
      if (!this.split) this.split = new RGBSplitFilter({ red: { x: -4, y: 0 }, green: { x: 0, y: 1 }, blue: { x: 4, y: 0 } });
      this.cam.filters = this.splitT > 0 && !fxQuality.low ? [this.split] : null;
    }
    const air = !sim.grounded(sim.player);
    if (this.wasAir && !air) {
      this.pv('landing_dust', sim.player.x, GROUND_Y - sim.player.z, { ground: true });
      playSfx('click');
    }
    this.wasAir = air;
    this.syncRoom();
    this.syncViews(rdt);
    this.syncMarkers();
    this.camera(rdt);
    if (this.flash.alpha > 0) this.flash.alpha = Math.max(0, this.flash.alpha - rdt * 2.4);
    if (this.dim.alpha > 0 && !this.cutActive && this.ultDim <= 0) this.dim.alpha = Math.max(0, this.dim.alpha - rdt * 2.2);
    if (this.ultDim > 0) this.ultDim -= rdt;
  }

  private ultDim = 0;
  private combo = 0;
  private comboT = 0;
  private split: RGBSplitFilter | null = null;
  private splitT = 0;
  private wasAir = false;

  // --- events ----------------------------------------------------------------------------------

  private handle(ev: BrawlEvent): void {
    const sim = this.sim;
    const a = this.o.assets;
    switch (ev.k) {
      case 'hit': {
        const v = ev.toPlayer ? this.player : this.views.get(ev.id);
        const h = v ? v.heightPx : 56;
        const px = ev.x;
        const py = this.chest(ev, h);
        v?.flash();
        if (v) v.pop = 1;
        this.stats.hits++;
        if (ev.crit) this.stats.crits++;
        if (ev.heavy) this.stats.heavy++;
        const big = ev.crit || ev.heavy;
        if (!ev.weak) {
          this.numbers.spawn(String(Math.max(1, Math.round(ev.dmg))), px, py - 12, ev.toPlayer ? 'normal' : ev.crit ? 'crit' : ev.heavy ? 'gold' : 'normal');
          this.particles.burst(px, py, {
            count: big ? 12 : 7, color: ev.toPlayer ? [0xff4a3c, 0xffffff, 0xc42430] : [0xffffff, 0xffe14a, 0xffa030], speed: [70, 200], life: [0.15, 0.36], gravity: 380, size: [1, 3],
            angle: ev.face >= 0 ? [-1.2, 0.5] : [Math.PI - 0.5, Math.PI + 1.2],
          });
          this.pv(big ? 'crit_hit' : 'punch_hit', px, py, { flip: ev.face < 0 });
          playSfx(ev.crit ? 'crit' : big || ev.toPlayer ? 'hit_heavy' : 'hit');
        } else {
          this.numbers.spawn(String(Math.max(1, Math.round(ev.dmg))), px, py - 6, 'info');
          this.particles.burst(px, py + 6, { count: 3, color: [0x66e0e0, 0xffffff], speed: [30, 90], life: [0.2, 0.4], gravity: 0, size: [1, 2] });
        }
        if (ev.toPlayer) {
          this.combo = 0;
          this.o.hooks.combo(0);
          this.flash.tint = 0xff2a20;
          this.flash.alpha = Math.max(this.flash.alpha, 0.28);
          this.shake(ev.kd ? 5 : 3, 0.22);
          this.hitStop(ev.kd ? 80 : 55);
        } else {
          this.combo++;
          this.comboT = 2.2;
          this.o.hooks.combo(this.combo);
          if (big) {
            this.hitStop(60 + ((sim.ticks * 7) % 21));
            this.shake(ev.crit ? 5 : 3, 0.2);
            this.layer.spawn({ tex: glowTexture(), x: px, y: py, life: 0.22, additive: true, tint: ev.crit ? 0xffd23f : 0xffffff, alpha: 1, rect: [90, 90], fadeOut: 0.9 });
            this.splitT = 0.16;
            if (ev.crit) {
              this.zoom.fx = px; this.zoom.fy = py;
              this.ui.to(this.zoom, { z: 1.07 }, 0.05, ease.outCubic, { key: 'critz' });
              this.ui.to(this.zoom, { z: 1 }, 0.18, ease.inOutQuad, { key: 'critz2', delay: 0.07 });
            }
          }
        }
        break;
      }
      case 'swing': {
        playSfx('whoosh');
        const p = sim.player;
        const sy = GROUND_Y - p.z - 34;
        // every swing leaves a slash trail; the finisher a big smear, a ring and a burst
        this.pv(ev.final ? 'axe_smear' : 'quickdraw_slash', p.x + p.face * (ev.final ? 26 : 20), sy, { flip: p.face < 0, scale: ev.final ? 1 : 1, additive: true });
        if (ev.final) {
          this.pv('shockwave_ring', p.x + p.face * 20, GROUND_Y - p.z, { ground: true });
          this.flash.tint = 0xffffff; this.flash.alpha = Math.max(this.flash.alpha, 0.12);
        }
        this.layer.spawn({ tex: glowTexture(), x: p.x + p.face * 24, y: sy, life: 0.16, scale: 1, additive: true, tint: ev.final ? 0xffd23f : 0xbfe8ff, alpha: 0.9, rect: [56, 56], fadeOut: 0.8 });
        break;
      }
      case 'windup': {
        const v = this.views.get(ev.id);
        if (!v) break;
        const ex = this.o.exclaim;
        if (ex) {
          this.layer.spawn({ tex: ex.frames, x: ev.x, y: this.sy(ev.y) - v.heightPx - 14, life: 0.55, scale: ev.move === 'charge' || ev.move === 'pound' ? 2 : 1, fadeOut: 0.2 });
        }
        this.pending.set(ev.id, this.realTime);
        if (ev.move === 'charge' || ev.move === 'pound' || ev.move === 'roar') playSfx('phase');
        break;
      }
      case 'strike': {
        if (ev.move === 'lunge' || ev.move === 'charge') {
          playSfx('whoosh');
          this.pv('skid_dust', ev.x, this.sy(ev.y), { flip: ev.face < 0, ground: true });
        } else playSfx('whoosh');
        break;
      }
      case 'throw':
        playSfx('whoosh');
        break;
      case 'land':
        playSfx('shell_clink');
        this.particles.burst(ev.x, this.sy(ev.y) - 4, { count: 8, color: [0xbfe8ff, 0x66e0e0, 0xffffff], speed: [40, 140], life: [0.2, 0.45], gravity: 420, size: [1, 3], angle: [-Math.PI, 0] });
        break;
      case 'dodge': {
        playSfx('whoosh');
        this.pv('dodge_roll_whoosh', ev.x, this.sy(ev.y), { flip: ev.face < 0 });
        for (let i = 0; i < 3; i++) this.layer.spawn({ tex: glowTexture(), x: ev.x - ev.face * i * 22, y: GROUND_Y - sim.player.z - 30, life: 0.28 + i * 0.05, additive: true, tint: 0x66e0e0, alpha: 0.8 - i * 0.2, rect: [30, 56], fadeOut: 0.9 });
        this.pv('shadow_step', ev.x, GROUND_Y - sim.player.z, { flip: ev.face < 0, additive: true });
        break;
      }
      case 'ult': {
        this.stats.ults++;
        playSfx('skill');
        playSfx('bass_hit');
        this.cutActive = true;
        this.cutT = 0.8;
        this.dim.alpha = 0.6;
        this.ultDim = 0.9;
        this.o.hooks.cutin(this.o.skillName);
        break;
      }
      case 'pulse': {
        const y = this.sy(ev.y);
        switch (ev.kind) {
          case 'slam':
            this.pv('ground_slam', ev.x, y, { scale: 1, ground: false });
            this.pv('shockwave_ring', ev.x, y, { ground: true });
            this.particles.burst(ev.x, y - 4, { count: 22, color: [0xdddddd, 0x9aa4b4, 0xf9c22b], speed: [80, 240], life: [0.25, 0.6], gravity: 280, size: [2, 4], angle: [-Math.PI, 0] });
            this.shake(6, 0.35); this.hitStop(80); playSfx('slam_heavy'); playSfx('bass_hit');
            break;
          case 'rush':
            this.pv('punch_hit', ev.x + ev.face * 8, y - 30, { flip: ev.face < 0 });
            this.pv('knockback_trail', ev.x - ev.face * 12, y - 22, { flip: ev.face < 0 });
            this.shake(2, 0.1); playSfx('hit_heavy');
            break;
          case 'dash':
            this.pv('quickdraw_slash', ev.x + ev.face * 10, y - 32, { flip: ev.face < 0, scale: 1 });
            this.shake(4, 0.2); this.hitStop(60); playSfx('claw_slash'); playSfx('bass_hit');
            break;
          case 'coins':
            this.pv('coin_pickup', ev.x, y - 34, { scale: 2 });
            this.pv('shockwave_ring', ev.x, y, { ground: true, scale: 1 });
            for (let i = 0; i < 4; i++) this.layer.spawn({ tex: coin(), x: ev.x + (i - 1.5) * 18, y: y - 34, vx: (i - 1.5) * 50, vy: -150, g: 520, life: 0.7, fps: 12, scale: 2 });
            this.shake(3, 0.18); playSfx('coin_rain');
            break;
          case 'gun': {
            const mx = ev.x;
            this.pv('muzzle_flash', mx, y - 32, { flip: ev.face < 0, scale: 1 });
            const w = 340;
            this.layer.spawn({ tex: Texture.WHITE, rect: [w, 3], x: ev.face > 0 ? mx : mx - w, y: y - 32, life: 0.14, tint: 0xfff2a0, additive: true, anchor: [0, 0.5] });
            this.layer.spawn({ tex: Texture.WHITE, rect: [w, 1], x: ev.face > 0 ? mx : mx - w, y: y - 32, life: 0.2, tint: 0xffffff, additive: true, anchor: [0, 0.5] });
            this.shake(4, 0.2); this.hitStop(60); playSfx('gun_boom'); playSfx('bass_hit');
            break;
          }
          case 'wave':
            this.pv('shockwave_ring', ev.x, y, { ground: true, scale: 1 });
            this.shake(3, 0.16); playSfx('crack_big');
            break;
          case 'pound':
            this.pv('ground_slam', ev.x, y, { scale: 2 });
            this.pv('shockwave_ring', ev.x, y, { ground: true, scale: 2 });
            this.particles.burst(ev.x, y - 4, { count: 18, color: [0xdddddd, 0x9aa4b4], speed: [80, 220], life: [0.25, 0.55], gravity: 280, size: [2, 4], angle: [-Math.PI, 0] });
            this.shake(6, 0.32); playSfx('slam_heavy');
            break;
          default:
            break;
        }
        break;
      }
      case 'ko': {
        this.stats.kos++;
        const y = this.sy(ev.y);
        this.particles.burst(ev.x, y - 24, { count: ev.boss ? 30 : 14, color: [0xffffff, 0xffa030, 0xe03a30], speed: [60, 220], life: [0.3, 0.7], gravity: 300, size: [2, 4] });
        playSfx(ev.id === sim.player.id ? 'defeat' : 'ko');
        if (ev.id !== sim.player.id) {
          this.pv(ev.boss ? 'big_explosion' : 'small_explosion', ev.x, y - 24, { scale: 1 });
          this.pv('star_burst_pickup', ev.x, y - 36, { additive: true });
          for (let i = 0; i < (ev.boss ? 10 : 4); i++) this.layer.spawn({ tex: coin(), x: ev.x, y: y - 30, vx: (Math.random() - 0.5) * 220, vy: -160 - Math.random() * 120, g: 640, life: 0.9, fps: 12, scale: 2 });
          this.particles.burst(ev.x, y - 30, { count: 8, color: [0xffd23f, 0xfff2a0], speed: [60, 200], life: [0.4, 0.8], gravity: 200, size: [2, 3], additive: true });
          this.shake(2, 0.12);
        }
        if (ev.boss) {
          // the finishing blow: a long hit-stop, 0.6 s of slow-mo and a push-in on the boss
          this.hitStop(190);
          this.timeScale = 0.25;
          this.slowT = 0.6;
          this.zoom.fx = ev.x;
          this.zoom.fy = y - 30;
          this.ui.to(this.zoom, { z: 1.4 }, 0.25, ease.outCubic, { key: 'zoomIn' });
          this.ui.to(this.zoom, { z: 1 }, 0.4, ease.inOutQuad, { key: 'zoomOut', delay: 1.2 });
          this.flash.tint = 0xffffff;
          this.flash.alpha = 0.5;
          this.shake(6, 0.4);
        } else if (ev.id !== sim.player.id && sim.alive.length === 0 && sim.wave + 1 >= (sim.isBossRoom ? 1 : sim.data.rooms[sim.room].waves.length)) {
          // the last enemy of a room falls in a short slow-mo
          this.timeScale = 0.4;
          this.slowT = 0.35;
        }
        break;
      }
      case 'heal':
        this.numbers.spawn(`+${Math.max(1, Math.round(ev.amount))}`, ev.x, this.sy(ev.y) - 60, 'heal');
        this.particles.burst(ev.x, this.sy(ev.y) - 30, { count: 6, color: [0x8be36b, 0xffffff], speed: [20, 70], life: [0.4, 0.7], gravity: -60, size: [1, 3] });
        playSfx('heal');
        break;
      case 'roomClear':
        this.o.hooks.banner(this.o.strings.roomClear);
        playSfx('win');
        break;
      case 'summon':
        this.shake(3, 0.3);
        break;
      case 'perk':
        this.o.hooks.perk(ev.choices);
        break;
      case 'room':
        this.fade.alpha = 1;
        this.ui.to(this.fade, { alpha: 0 }, 0.35, ease.linear);
        this.layer.clear();
        for (const [id, v] of this.views) { v.destroy(); this.views.delete(id); }
        break;
      case 'wave':
        if (sim.isBossRoom) this.o.hooks.banner(this.o.strings.bossWarn);
        break;
      case 'won':
        this.ended = true;
        this.o.hooks.end(true);
        break;
      case 'lost':
        this.ended = true;
        this.o.hooks.end(false);
        break;
      default:
        break;
    }
    void a;
  }

  // --- per frame sync ----------------------------------------------------------------------------

  private animate(v: FighterView, f: Fighter): void {
    const air = (f.st === 'idle' || f.st === 'walk') && f.z > 0.5 && f.kind === 'player' && !this.sim.grounded(f);
    const key = `${air ? 'air' : f.st}${f.st === 'attack' ? f.step : ''}${f.st === 'skill' ? f.ult : ''}${f.st === 'strike' ? f.move : ''}`;
    if (f.st === 'windup' || air) v.play(air ? 'hit' : 'attack', 0);
    if (key !== v.key) {
      v.key = key;
      if (air) return;
      switch (f.st) {
        case 'idle': v.play('idle'); break;
        case 'walk': case 'dodge': v.play('walk'); break;
        case 'attack': v.play('attack', 1); break;
        case 'strike': v.play(f.move === 'charge' ? 'walk' : 'attack', f.move === 'charge' ? 0 : 1); break;
        case 'hit': v.play('hit'); break;
        case 'down': case 'ko': v.play('ko'); break;
        case 'skill': case 'roar': v.play('skill'); break;
        default: break;
      }
    }
  }

  private syncViews(rdt: number): void {
    const sim = this.sim;
    const t = this.animNow;
    // fighter
    const p = sim.player;
    this.animate(this.player, p);
    if (sim.phase === 'won' && !this.winPose) {
      this.winPose = true;
      this.player.play('skill');
    }
    this.player.setFacing(p.face);
    const pf = sim.floorUnder(p, p.z + 0.01);
    this.player.place(p.x, GROUND_Y - pf, p.z - pf);
    this.player.root.zIndex = 60000;
    this.player.setHp(p.hp / p.maxHp);
    this.player.setTint(0xffffff, p.st === 'dodge' ? 0.55 : p.inv > 0 && p.st !== 'skill' && Math.floor(this.realTime * 20) % 2 === 0 ? 0.6 : 1);
    this.player.update(rdt, t, false);
    // enemies
    const seen = new Set<number>();
    let idx = 0;
    for (const f of sim.enemies) {
      seen.add(f.id);
      let v = this.views.get(f.id);
      if (!v) {
        const boss = f.kind === 'boss';
        const def = sim.data.enemies.find((e) => e.id === f.type);
        const kit = def ? def.kit : 'dingMen';
        v = new FighterView({
          sheet: boss ? this.o.assets.boss : this.o.enemySheet(kit),
          look: boss ? undefined : this.o.enemyLook(f.type, f.id),
          palette: boss ? sim.data.boss.palette : undefined,
          scale: boss ? sim.data.boss.scale : 1,
          bar: !boss,
        });
        this.world.addChild(v.root);
        this.views.set(f.id, v);
        v.play('idle');
      }
      this.animate(v, f);
      v.setFacing(f.face);
      v.place(f.x, GROUND_Y, f.z);
      v.root.zIndex = 50000 + (f.kind === 'boss' ? 1 : 0);
      v.setHp(f.hp / f.maxHp);
      // telegraph: a red tint with white pulses through the wind-up
      if (f.st === 'windup') {
        const tt = f.t;
        v.setTint(Math.floor(tt * 14) % 2 === 0 ? 0xff7060 : 0xffffff);
        if (Math.floor(tt * 7) !== Math.floor((tt - rdt) * 7)) v.flash();
      } else if (f.st === 'ko') {
        v.setTint(0xffffff, f.deadT > 0.9 ? (Math.floor(f.deadT * 20) % 2 ? 0.2 : 0.8) : 1);
      } else if (f.st === 'getup') {
        v.setTint(0xffffff, Math.floor(this.realTime * 18) % 2 ? 0.5 : 1);
      } else v.setTint(0xffffff, 1);
      v.update(rdt, t, true);
      idx++;
    }
    for (const [id, v] of this.views) {
      if (!seen.has(id)) {
        v.destroy();
        this.views.delete(id);
      }
    }
    void idx;
  }

  private syncMarkers(): void {
    const sim = this.sim;
    const pulse = 0.28 + 0.22 * Math.sin(this.realTime * 24);
    let mi = 0;
    let ri = 0;
    for (const e of sim.enemies) {
      if (e.st !== 'windup') continue;
      const boss = e.kind === 'boss';
      if (boss && e.move === 'pound') {
        const r = this.rings[0];
        r.visible = true;
        r.position.set(Math.round(e.x), this.sy(e.y));
        r.alpha = 0.55 + 0.35 * Math.sin(this.realTime * 22);
        ri++;
        continue;
      }
      const def = sim.data.enemies.find((d) => d.id === e.type);
      if ((boss && e.move === 'charge') || def?.ai === 'lunge') {
        const m = this.markers[mi++];
        if (!m) break;
        const len = boss ? (e.face > 0 ? sim.tune.room.w - e.x : e.x) : 110;
        const w = Math.round(Math.min(len, boss ? 360 : 110));
        m.visible = true;
        m.width = w;
        m.height = boss ? 28 : 18;
        m.x = Math.round(e.face > 0 ? e.x : e.x - w);
        m.y = this.sy(e.y) - Math.round(m.height / 2);
        m.alpha = pulse + (boss ? 0.1 : 0);
      }
    }
    if (ri === 0) this.rings[0].visible = false;
    for (let i = mi; i < this.markers.length; i++) this.markers[i].visible = false;
    // bottles in the air: the bottle, and a marker where it will land
    let si = 0;
    let bi = 0;
    for (const q of sim.projectiles) {
      const s = this.shots[si++];
      if (!s) break;
      s.visible = true;
      s.position.set(Math.round(q.x), Math.round(this.sy(q.y) - q.z));
      s.rotation = q.kind === 'bottle' ? q.t * 14 : 0;
      s.scale.set(q.vx < 0 ? -1 : 1, 1);
      s.zIndex = Math.round(this.sy(q.y)) + 40;
      if (q.kind === 'bottle') {
        const m = this.shadowsOfBottles[bi++];
        if (m) {
          m.visible = true;
          m.position.set(Math.round(q.tx), this.sy(q.ty));
          m.alpha = 0.4 + 0.5 * Math.min(1, q.t / q.T);
        }
      }
    }
    for (let i = si; i < this.shots.length; i++) this.shots[i].visible = false;
    for (let i = bi; i < this.shadowsOfBottles.length; i++) this.shadowsOfBottles[i].visible = false;
    // dodge trail
    for (let i = 0; i < this.glows.length; i++) {
      const z = sim.zones[i];
      const g = this.glows[i];
      if (!z) { g.visible = false; continue; }
      g.visible = true;
      g.position.set(Math.round(z.x), GROUND_Y - z.y);
      g.alpha = Math.min(0.8, z.life);
    }
  }

  private camera(rdt: number): void {
    let ox = 0;
    let oy = 0;
    if (this.shakeT > 0) {
      this.shakeT -= rdt;
      const a = this.shakeAmp * Math.max(0, this.shakeT / this.shakeDur);
      ox = Math.round((Math.random() - 0.5) * 2 * a);
      oy = Math.round((Math.random() - 0.5) * 2 * a);
    }
    const z = this.zoom.z;
    this.cam.scale.set(z);
    this.cam.position.set(Math.round(this.zoom.fx * (1 - z) + ox), Math.round(this.zoom.fy * (1 - z) + oy));
  }

  /** Texture and font counts for the leak check (nothing here should grow between runs). */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.ui.clear();
    for (const v of this.views.values()) v.destroy();
    this.views.clear();
    this.player.destroy();
    this.bgTex.destroy(true);
  }

  /** Bounds helper for scripted screenshots: where the fighter is on the stage. */
  get fighterBounds(): Rectangle {
    const r = this.player.root;
    return new Rectangle(r.x - 24, r.y - 64, 48, 64);
  }
}
