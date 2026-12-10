// One fighter on screen: sprite, shadow, HP/energy bars, role badge, name, status pips. Render-only.
import { ColorMatrixFilter, Container, Sprite, Text, Texture } from 'pixi.js';
import type { BattleUnitView } from './sim';
import { silhouettes, type Sheet } from './assets';
import { teamRing } from './fx/textures';
import { LookRig } from './looks';
import { variantSheet } from './palette';
import { quantScale } from './squash';

export interface UnitOpts {
  /** whole-body scale (the protagonist is drawn bigger) */
  scale?: number;
  /** colour of the scene light that rims the unit (0 = no rim) */
  rim?: number;
}

/** S20: team colours for the ground ring and the HP bar (allies blue/cyan, enemies red). */
export const TEAM_RING = { ally: 0x3fb8ff, enemy: 0xff4a3c };
const TEAM_HP = { ally: [0x4d9be6, 0x4d9be6, 0xf0b840], enemy: [0xe03a30, 0xe03a30, 0xff7a40] };
export const BAR_W = 32;
const BAR_H = 4;

const ROLE_COLOR: Record<string, number> = {
  dingMen: 0x6a7fb5, daShou: 0xc0603a, shenShou: 0x4aa86a, junShi: 0x8d62b8, zhangFang: 0xc8a43a,
};
export const STATUS_COLOR: Record<string, number> = {
  stun: 0xffe14a, slow: 0x6aa0ff, shield: 0x66e0e0, taunt: 0xff6a5a, buff: 0xffc43a, block: 0x66e0e0,
  bleed: 0xc42430, mark: 0xff4a4a,
};

let whiteFilter: ColorMatrixFilter | null = null;
/** Turns every opaque pixel white; applied for two frames on a hit. */
function flashFilter(): ColorMatrixFilter {
  if (!whiteFilter) {
    whiteFilter = new ColorMatrixFilter();
    whiteFilter.matrix = [0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0];
  }
  return whiteFilter;
}

function rect(color: number, w: number, h: number): Sprite {
  const s = new Sprite(Texture.WHITE);
  s.tint = color;
  s.width = w;
  s.height = h;
  return s;
}

function label(text: string, size: number, fill: number): Text {
  const t = new Text({
    text,
    style: { fontFamily: '"PingFang SC","Noto Sans CJK SC","WenQuanYi Zen Hei",sans-serif', fontSize: size, fontWeight: 'bold', fill, stroke: { color: 0x10101c, width: 3 } },
    resolution: 1,
  });
  t.anchor.set(0.5);
  return t;
}

export class UnitView {
  readonly id: string;
  readonly side: 'ally' | 'enemy';
  readonly role: string;
  readonly boss: boolean;
  readonly ranged: boolean;
  readonly root = new Container();
  readonly maxHp: number;
  readonly sheet: Sheet;
  /** drawn height in pixels (sheet height x body scale) */
  readonly heightPx: number;
  private readonly body = new Container();
  private readonly sprite: Sprite;
  private readonly rimSprite: Sprite | null = null;
  private readonly shadow = new Container();
  private readonly shadowW: number;
  private readonly heroRing: Sprite | null = null;
  private teamRingSprite: Sprite | null = null;
  private readonly sil: Texture[];
  private readonly scale: number;
  private dirSign: number;
  /** S21: a 绝技 that lands behind the enemy turns the caster around for a moment (1 = its own way, -1 = reversed). */
  setFacing(turned: boolean): void { this.dirSign = (this.side === 'enemy' ? -1 : 1) * (turned ? -1 : 1); }
  private frameIdx = 0;
  private readonly hpFill: Sprite;
  private readonly hpTrail: Sprite;
  private readonly enBar: Sprite | null = null;
  private readonly bars = new Container();
  private readonly labels = new Container();
  private nameW = 0;
  /** wanted opacity of the name/role labels (the view lowers it where they would stack) and the shown one */
  labelWant = 1;
  private labelNow = 1;
  /** game time until which this unit counts as the focus of the fight (it just hit or was hit) */
  focusUntil = 0;
  private readonly pips: Sprite[] = [];
  private readonly baseTint: number;
  private flashFrames = 0;
  // rigged sheets (tools/rig): the named animation being played, and when it started (game time)
  private anim = 'idle';
  private animT0 = -Math.random() * 4; // units do not breathe in sync
  private now = 0;
  private lastOx = 0;
  private walkUntil = 0;
  private phase = Math.random() * 4;
  private poseFrame = 0;
  /** home position (formation slot) and animated offsets */
  hx = 0; hy = 0; ox = 0; oy = 0; kx = 0;
  /** extra vertical offset for hops and falls */
  hop = 0;
  /** squash (x wide, y flat) multipliers around the feet; 1 = rest. Tweened by the view */
  sqx = 1; sqy = 1;
  /** the rage aura has fired once for this unit */
  raged = false;
  zBoost = 0;
  /** sprite opacity (KO blink and fade) */
  fade = 1;
  /** game time at which a hit/attack pose ends (0 = none) */
  poseUntil = 0;
  hp: number;
  trailHp: number;
  energy = 0;
  ready = false;
  alive = true;
  /** status name -> game time at which it ends */
  readonly status = new Map<string, number>();
  /** S20 hat, accessories and weapon sprites riding on the sheet's anchors */
  private looks: LookRig | null = null;
  private readonly buildX: number;
  private readonly buildY: number;
  /** projectile art of a ranged unit (coin, firecracker, bottle, lime) */
  get projectile(): string | undefined { return this.lookSpec?.weapon; }
  private lookSpec: import('../types').LookSpec | undefined;

  constructor(v: BattleUnitView, sheet: Sheet, roleName: string, x: number, y: number, opts: UnitOpts = {}) {
    this.id = v.id;
    this.lookSpec = v.look;
    this.side = v.side;
    this.role = v.role;
    this.boss = v.boss;
    this.sheet = v.palette ? variantSheet(sheet, v.palette) : sheet; // S17: per-brother colour variant
    sheet = this.sheet;
    this.scale = opts.scale ?? 1;
    this.buildX = (v.look?.heavy ? 1.12 : 1) * (v.look?.big ?? 1); // a broader and/or taller build (S20 heavy, S21 big)
    this.buildY = v.look?.big ?? 1;
    this.heightPx = Math.round(sheet.height * this.scale * this.buildY);
    this.dirSign = v.side === 'enemy' ? -1 : 1;
    this.sil = silhouettes(sheet);
    this.ranged = v.role === 'junShi' || v.role === 'zhangFang';
    this.maxHp = v.maxHp;
    this.hp = this.trailHp = v.maxHp;
    this.hx = x;
    this.hy = y;

    const shadowW = Math.round((v.boss ? 46 : 36) * this.scale);
    this.shadowW = shadowW;
    const shadow = this.shadow;
    const sh1 = rect(0x05050c, shadowW - 8, 2);
    sh1.position.set(-(shadowW - 8) / 2, -5);
    const sh2 = rect(0x05050c, shadowW - 8, 2);
    sh2.position.set(-(shadowW - 8) / 2, 1);
    const sh0 = rect(0x05050c, shadowW, 4);
    sh0.position.set(-shadowW / 2, -2);
    shadow.addChild(sh0, sh1, sh2);
    shadow.alpha = 0.45;
    this.root.addChild(shadow);
    if (v.id === 'player') {
      // the protagonist stands on a slow gold ring so the eye finds them first
      const r = new Sprite(teamRing(28, 9));
      r.anchor.set(0.5);
      r.tint = 0xf9c22b;
      r.alpha = 0.85;
      r.position.set(0, -1);
      this.root.addChild(r);
      this.heroRing = r;
    }

    else {
      // S20 readability: a blue ring under every ally, a red one under every enemy (the hero keeps his gold one)
      // S21: bolder: a solid 2 px band, pixel-aligned (whole-pixel radii), a slow pulse; bosses get a wider one
      const wide = v.boss ? 1.5 : 1;
      const r = new Sprite(teamRing(Math.round(25 * wide * (this.buildX > 1.1 ? 1.1 : 1)), Math.round(8 * wide)));
      r.anchor.set(0.5);
      r.tint = v.side === 'ally' ? TEAM_RING.ally : TEAM_RING.enemy;
      r.alpha = 0.85;
      r.position.set(0, -1);
      this.root.addChild(r);
      this.teamRingSprite = r;
    }

    if (opts.rim) {
      // 1 px rim of the scene's light colour on the lit edge: a tinted white silhouette one pixel behind the body
      const rs = new Sprite(this.sil[0]);
      rs.anchor.set(0.5, 1);
      rs.x = -1;
      rs.tint = opts.rim;
      rs.alpha = 0.55;
      this.rimSprite = rs;
      this.body.addChild(rs);
    }
    this.sprite = new Sprite(sheet.frames[0]);
    this.sprite.anchor.set(0.5, 1);
    // real art carries its own colours; only placeholder sheets get the role tint
    this.baseTint = sheet.anims ? v.tint ?? 0xffffff : this.side === 'ally' ? ROLE_COLOR[v.role] ?? 0xffffff : mix(ROLE_COLOR[v.role] ?? 0xffffff, 0xff5a50, 0.5);
    this.sprite.tint = this.baseTint;
    this.body.addChild(this.sprite);
    this.body.scale.set(this.dirSign * this.scale * this.buildX, this.scale * this.buildY); // sheets face right; enemies are mirrored
    if (v.look && sheet.anims) {
      this.looks = new LookRig(this.body, sheet, v.look);
      this.looks.setFrame(0, sheet.width, sheet.height);
    }
    this.root.addChild(this.body);

    // bars sit above the head, never mirrored
    const top = -this.heightPx - 11;
    this.bars.position.set(0, top);
    const bg = rect(0x0b0a14, BAR_W + 2, BAR_H + 2);
    bg.position.set(-BAR_W / 2 - 1, -1);
    this.hpTrail = rect(0xffe9a0, BAR_W, BAR_H);
    this.hpTrail.position.set(-BAR_W / 2, 0);
    this.hpFill = rect(TEAM_HP[v.side][0], BAR_W, BAR_H);
    this.hpFill.position.set(-BAR_W / 2, 0);
    this.bars.addChild(bg, this.hpTrail, this.hpFill);
    if (this.side === 'ally') {
      const ebg = rect(0x0b0a14, BAR_W + 2, 3);
      ebg.position.set(-BAR_W / 2 - 1, BAR_H + 1);
      this.enBar = rect(0x58b8ff, 0, 2);
      this.enBar.position.set(-BAR_W / 2, BAR_H + 1.5);
      this.bars.addChild(ebg, this.enBar);
    }
    // name and role badge live in their own container so the view can fade them where they would stack (S18)
    const badge = rect(ROLE_COLOR[v.role] ?? 0x888888, 12, 12);
    badge.position.set(-BAR_W / 2 - 15, -4);
    const bt = label(roleName.slice(0, 1), 9, 0xffffff);
    bt.position.set(-BAR_W / 2 - 9, 2);
    this.labels.addChild(badge, bt);
    if (this.side === 'enemy') {
      const nm = label(v.name, 10, 0xe8e2d0);
      nm.position.set(0, -11);
      this.labels.addChild(nm);
      this.nameW = Math.ceil(nm.width);
    }
    this.bars.addChild(this.labels);
    for (let i = 0; i < 4; i++) {
      const p = rect(0xffffff, 4, 4);
      p.position.set(BAR_W / 2 + 4 + i * 5, 0);
      p.visible = false;
      this.pips.push(p);
      this.bars.addChild(p);
    }
    this.root.addChild(this.bars);
    this.layout();
  }

  /** Stage-space rectangle of the name and role labels, for the overlap check. */
  labelRect(): { x0: number; y0: number; x1: number; y1: number } {
    const bx = this.root.x + this.bars.x;
    const by = this.root.y + this.bars.y;
    const half = Math.max(this.nameW / 2, BAR_W / 2 + 15);
    return { x0: bx - half, y0: by - (this.nameW ? 18 : 5), x1: bx + Math.max(this.nameW / 2, BAR_W / 2), y1: by + 8 };
  }

  /** Stage-space rectangle of the body (feet to head, 40 px wide). */
  bodyRect(): { x0: number; y0: number; x1: number; y1: number } {
    return { x0: this.root.x - 20, y0: this.root.y - this.heightPx, x1: this.root.x + 20, y1: this.root.y };
  }

  /** Chest height point in stage coordinates (hit sparks, numbers). */
  get cx(): number { return this.root.x; }
  get cy(): number { return this.root.y - this.heightPx * 0.55; }
  get headY(): number { return this.root.y - this.heightPx - 16; }
  /** the current frame as a white silhouette (afterimages) */
  get silTex(): Texture { return this.sil[this.frameIdx] ?? this.sil[0]; }
  get flipped(): boolean { return this.dirSign < 0; }

  /** Pose ids from the battle view: 0 idle, 2 attack, 3 hit (or KO once dead). Rigged sheets play the matching animation. */
  setPose(frame: number): void {
    if (this.sheet.anims) {
      // an attack restarts on every blow, so combos replay the swing
      if (frame === this.poseFrame && frame !== 2) return;
      this.poseFrame = frame;
      if (frame === 2) this.play('attack', 1); // start on the smear frame: the blow lands one frame later
      else if (frame === 3) this.play(this.alive ? 'hit' : 'ko');
      else this.play('idle');
      return;
    }
    if (frame === this.poseFrame) return;
    this.poseFrame = frame;
    this.setFrame(Math.min(frame, this.sheet.frames.length - 1));
  }

  private setFrame(i: number): void {
    this.frameIdx = i;
    this.sprite.texture = this.sheet.frames[i];
    this.looks?.setFrame(i, this.sheet.width, this.sheet.height);
    if (this.rimSprite) this.rimSprite.texture = this.sil[i];
  }

  /** Start a rigged animation by name (idle, walk, attack, hit, ko, skill), optionally skipping its first frames. */
  play(name: string, fromFrame = 0): void {
    const a = this.sheet.anims?.[name];
    if (!a) return;
    this.anim = name;
    this.animT0 = this.now - fromFrame / a.fps;
    this.showAnimFrame();
  }

  private showAnimFrame(): void {
    const a = this.sheet.anims?.[this.anim];
    if (!a) return;
    const f = Math.max(0, Math.floor((this.now - this.animT0) * a.fps));
    const i = a.loop ? f % a.count : Math.min(f, a.count - 1);
    this.setFrame(a.start + i);
  }

  flash(): void {
    this.flashFrames = 2;
    this.sprite.filters = [flashFilter()];
  }

  setHp(hp: number): void {
    this.hp = Math.max(0, hp);
    const r = this.hp / this.maxHp;
    this.hpFill.width = Math.round(BAR_W * r);
    const c = TEAM_HP[this.side];
    this.hpFill.tint = r > 0.5 ? c[0] : r > 0.25 ? c[1] : c[2];
  }

  setEnergy(e: number, max: number): void {
    this.energy = e;
    if (this.enBar) this.enBar.width = Math.round(BAR_W * Math.min(1, e / max));
  }

  /** Real-frame step (flash length is counted in rendered frames, even during hit-stop). */
  frameTick(): void {
    if (this.flashFrames > 0 && --this.flashFrames === 0) this.sprite.filters = null;
  }

  update(dt: number, time: number): void {
    this.now = time;
    if (this.sheet.anims) this.stepRig(dt);
    this.trailHp += (this.hp - this.trailHp) * Math.min(1, dt * 3);
    if (this.trailHp - this.hp < 0.5) this.trailHp = this.hp;
    this.hpTrail.width = Math.round((BAR_W * this.trailHp) / this.maxHp);
    // statuses: pips + tint
    let n = 0;
    let tint = this.baseTint;
    for (const [k, until] of this.status) {
      if (time >= until) {
        this.status.delete(k);
        continue;
      }
      if (n < this.pips.length) {
        this.pips[n].tint = STATUS_COLOR[k] ?? 0xffffff;
        this.pips[n].visible = true;
        n++;
      }
      if (k === 'slow') tint = mix(tint, 0x8ea8ff, 0.5);
      if (k === 'buff') tint = mix(tint, 0xffe39a, 0.4);
      if (k === 'stun') tint = mix(tint, 0xfff3a0, 0.35);
    }
    for (let i = n; i < this.pips.length; i++) this.pips[i].visible = false;
    this.sprite.tint = tint;
    this.sprite.alpha = this.fade;
    this.labelNow += (this.labelWant - this.labelNow) * Math.min(1, dt * 12);
    this.labels.alpha = this.alive ? this.labelNow : 0;
    // 1 px idle bob, pixel-snapped (placeholder sheets only: the rig has real idle frames)
    const bob = !this.sheet.anims && this.alive && this.poseFrame === 0 && this.hop === 0 ? ((time * 2.2 + this.phase) % 2 < 1 ? 0 : -1) : 0;
    this.body.y = bob + this.hop;
    // the shadow shrinks and fades while the unit is in the air (three whole-pixel steps)
    const lift = Math.max(0, -this.hop);
    const sk = lift > 18 ? 0.6 : lift > 8 ? 0.8 : 1;
    this.shadow.scale.x = Math.round(this.shadowW * sk * (1 + (this.sqx - 1) * 0.5)) / this.shadowW;
    this.shadow.alpha = 0.45 * (lift > 18 ? 0.55 : lift > 8 ? 0.75 : 1);
    if (this.heroRing) this.heroRing.alpha = 0.78 + 0.14 * Math.sin(time * 4);
    if (this.teamRingSprite) this.teamRingSprite.alpha = 0.8 + 0.12 * Math.sin(time * 3 + this.phase);
    this.layout();
  }

  /** Rigged sheets: idle <-> walk follows the unit's own horizontal movement; then show the current frame. */
  private stepRig(dt: number): void {
    const moving = dt > 0 && Math.abs(this.ox - this.lastOx) / dt > 25;
    this.lastOx = this.ox;
    if (moving) this.walkUntil = this.now + 0.1;
    const walking = this.alive && this.now < this.walkUntil;
    if (walking && this.anim === 'idle') this.play('walk');
    else if (!walking && this.anim === 'walk') this.play('idle');
    this.showAnimFrame();
  }

  layout(): void {
    this.root.x = Math.round(this.hx + this.ox + this.kx);
    this.root.y = Math.round(this.hy + this.oy);
    this.root.zIndex = this.root.y + this.zBoost;
    // squash and stretch around the feet, snapped so the drawn size is a whole number of pixels
    const w = this.sheet.width;
    const h = this.sheet.height;
    this.body.scale.set(this.dirSign * quantScale(w, this.scale * this.buildX * this.sqx), quantScale(h, this.scale * this.buildY * this.sqy));
  }

  setBarsVisible(v: boolean): void {
    this.bars.visible = v;
  }

}

function mix(a: number, b: number, k: number): number {
  const ch = (s: number) => Math.round(((a >> s) & 255) * (1 - k) + ((b >> s) & 255) * k);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}
