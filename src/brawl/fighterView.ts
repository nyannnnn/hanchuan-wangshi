// One fighter on screen for the brawler: sheet animation, look pieces, shadow, ring, small HP bar. Render-only and Text-free
// (no per-spawn textures: sheets, looks and palette variants are cached for the session; nothing here allocates a texture).
import { ColorMatrixFilter, Container, Sprite, Texture } from 'pixi.js';
import type { LookSpec } from '../types';
import type { Sheet } from '../battle/assets';
import { teamRing } from '../battle/fx/textures';
import { LookRig } from '../battle/looks';
import { variantSheet } from '../battle/palette';
import { quantScale } from '../battle/squash';

let white: ColorMatrixFilter | null = null;
/** One shared white-out filter (every opaque pixel becomes white). */
function whiteFilter(): ColorMatrixFilter {
  if (!white) {
    white = new ColorMatrixFilter();
    white.matrix = [0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0];
  }
  return white;
}

function rect(color: number, w: number, h: number): Sprite {
  const s = new Sprite(Texture.WHITE);
  s.tint = color;
  s.width = w;
  s.height = h;
  return s;
}

export interface FighterViewOpts {
  sheet: Sheet;
  look?: LookSpec;
  palette?: string;
  scale?: number;
  /** the controlled fighter: a gold ring */
  hero?: boolean;
  /** shows a small HP bar */
  bar?: boolean;
  tint?: number;
}

const BAR_W = 28;

export class FighterView {
  readonly root = new Container();
  readonly sheet: Sheet;
  readonly heightPx: number;
  private readonly body = new Container();
  private readonly sprite: Sprite;
  private readonly shadow = new Container();
  private readonly hpBack: Sprite;
  private readonly hpFill: Sprite;
  private readonly hpTrail: Sprite;
  private readonly bars = new Container();
  private readonly ring: Sprite | null = null;
  private looks: LookRig | null = null;
  private readonly scale: number;
  private face = 1;
  private anim = 'idle';
  private t0 = 0;
  private now = 0;
  private flashFrames = 0;
  private trail = 1;
  private ratio = 1;
  private sx = 1;
  private sy = 1;
  /** vertical lift in px (knock-up) */
  lift = 0;
  /** restart marker: the view re-plays an animation when this changes */
  key = '';
  /** hit squash, 1 right after a hit and decaying to 0 */
  pop = 0;

  constructor(o: FighterViewOpts) {
    this.sheet = o.palette ? variantSheet(o.sheet, o.palette) : o.sheet;
    this.scale = o.scale ?? 1;
    this.heightPx = Math.round(this.sheet.height * this.scale);
    const w = Math.round(38 * this.scale);
    const sh0 = rect(0x05050c, w, 4);
    sh0.position.set(-w / 2, -2);
    const sh1 = rect(0x05050c, w - 8, 2);
    sh1.position.set(-(w - 8) / 2, -5);
    const sh2 = rect(0x05050c, w - 8, 2);
    sh2.position.set(-(w - 8) / 2, 1);
    this.shadow.addChild(sh0, sh1, sh2);
    this.shadow.alpha = 0.5;
    this.root.addChild(this.shadow);
    if (o.hero) {
      const r = new Sprite(teamRing(24, 8));
      r.anchor.set(0.5);
      r.tint = 0xf9c22b;
      r.alpha = 0.85;
      r.position.set(0, -1);
      this.root.addChild(r);
      this.ring = r;
    }
    this.sprite = new Sprite(this.sheet.frames[0]);
    this.sprite.anchor.set(0.5, 1);
    if (o.tint) this.sprite.tint = o.tint;
    this.body.addChild(this.sprite);
    if (o.look && this.sheet.anims) {
      this.looks = new LookRig(this.body, this.sheet, o.look);
      this.looks.setFrame(0, this.sheet.width, this.sheet.height);
    }
    this.root.addChild(this.body);
    this.hpBack = rect(0x0b0a14, BAR_W + 2, 5);
    this.hpTrail = rect(0xffe9a0, BAR_W, 3);
    this.hpFill = rect(0xe03a30, BAR_W, 3);
    this.hpBack.position.set(-BAR_W / 2 - 1, -1);
    this.hpTrail.position.set(-BAR_W / 2, 0);
    this.hpFill.position.set(-BAR_W / 2, 0);
    this.bars.addChild(this.hpBack, this.hpTrail, this.hpFill);
    this.bars.position.set(0, -this.heightPx - 8);
    this.bars.visible = !!o.bar;
    this.root.addChild(this.bars);
    this.applyScale();
  }

  setFacing(f: 1 | -1): void {
    if (f !== this.face) {
      this.face = f;
      this.applyScale();
    }
  }

  private applyScale(): void {
    const w = this.sheet.width;
    const h = this.sheet.height;
    this.body.scale.set(this.face * quantScale(w, this.scale * this.sx), quantScale(h, this.scale * this.sy));
  }

  /** Squash/stretch around the feet (1 = rest). */
  squash(sx: number, sy: number): void {
    if (sx !== this.sx || sy !== this.sy) {
      this.sx = sx;
      this.sy = sy;
      this.applyScale();
    }
  }

  /** Starts a rigged animation (idle, walk, attack, hit, ko, skill), optionally skipping its first frames. */
  play(name: string, from = 0): void {
    const a = this.sheet.anims?.[name];
    if (!a) return;
    this.anim = name;
    this.t0 = this.now - from / a.fps;
    this.show();
  }

  get animName(): string { return this.anim; }

  private show(): void {
    const a = this.sheet.anims?.[this.anim];
    if (!a) return;
    const f = Math.max(0, Math.floor((this.now - this.t0) * a.fps));
    const i = a.start + (a.loop ? f % a.count : Math.min(f, a.count - 1));
    this.sprite.texture = this.sheet.frames[i];
    this.looks?.setFrame(i, this.sheet.width, this.sheet.height);
  }

  flash(): void {
    this.flashFrames = 2;
    this.sprite.filters = [whiteFilter()];
  }

  /** Real-frame step (the flash is counted in rendered frames, so it shows through hit-stop). */
  frameTick(): void {
    if (this.flashFrames > 0 && --this.flashFrames === 0) this.sprite.filters = null;
  }

  setHp(ratio: number): void {
    this.ratio = Math.max(0, Math.min(1, ratio));
    this.hpFill.width = Math.round(BAR_W * this.ratio);
  }

  place(x: number, y: number, lift: number): void {
    this.root.position.set(Math.round(x), Math.round(y));
    this.lift = lift;
    this.body.y = -Math.round(lift);
    const k = lift > 18 ? 0.6 : lift > 8 ? 0.8 : 1;
    this.shadow.scale.set(k, 1);
    this.shadow.alpha = 0.5 * k;
  }

  /** Tints the sprite (telegraph pulses, invulnerability blink). */
  setTint(c: number, alpha = 1): void {
    this.sprite.tint = c;
    this.sprite.alpha = alpha;
  }

  update(dt: number, now: number, barOn: boolean): void {
    this.now = now;
    this.show();
    if (this.pop > 0) {
      this.pop = Math.max(0, this.pop - dt * 9);
      this.squash(1 + 0.18 * this.pop, 1 - 0.14 * this.pop);
    }
    this.trail += (this.ratio - this.trail) * Math.min(1, dt * 3);
    if (this.trail - this.ratio < 0.004) this.trail = this.ratio;
    this.hpTrail.width = Math.round(BAR_W * this.trail);
    this.bars.visible = barOn && this.ratio < 0.999;
    if (this.ring) this.ring.alpha = 0.78 + 0.14 * Math.sin(now * 4);
  }

  destroy(): void {
    this.root.destroy({ children: true, texture: false });
  }
}
