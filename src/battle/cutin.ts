// 绝技 cut-in: a dark band slides across, a big portrait and the skill name slide in from opposite sides,
// speed lines streak past. Runs on real time (the battle is frozen while it plays).
import { Container, Rectangle, Sprite, Text, Texture } from 'pixi.js';
import { VIRTUAL_W } from '../core/stage';
import { Tweens, ease } from './tween';

const BAND_Y = 232;
const BAND_H = 124;
const LINES = 22;

interface Line { s: Sprite; v: number }

/** Head and shoulders only: exactly the band's height at 2x (62 rows, starting a tenth down), so the texture is cropped instead of masked. */
const cropCache = new WeakMap<Texture, Texture>();
function cropPortrait(tex: Texture): Texture {
  const hit = cropCache.get(tex);
  if (hit) return hit;
  const f = tex.frame;
  const out = new Texture({ source: tex.source, frame: new Rectangle(f.x, f.y + Math.round(f.height * 0.1), f.width, Math.min(f.height - Math.round(f.height * 0.1), BAND_H / 2)) });
  cropCache.set(tex, out);
  return out;
}

export class CutIn {
  readonly container = new Container();
  active = false;
  private readonly band = new Container();
  private readonly edges = new Container();
  private readonly portrait: Sprite;
  private readonly name: Text;
  private readonly shines: { s: Sprite; off: number; a: number }[] = [];
  private readonly lines: Line[] = [];
  private dir = 1;

  constructor(portrait: Texture, private readonly ui: Tweens) {
    this.container.visible = false;
    const bg = new Sprite(Texture.WHITE);
    bg.tint = 0x120a1c;
    bg.alpha = 0.9;
    bg.width = VIRTUAL_W;
    bg.height = BAND_H;
    const edge = (y: number) => {
      const e = new Sprite(Texture.WHITE);
      e.tint = 0xffd23f;
      e.width = VIRTUAL_W;
      e.height = 2;
      e.y = y;
      return e;
    };
    this.band.addChild(bg);
    this.band.y = BAND_Y;
    this.container.addChild(this.band);
    this.edges.addChild(edge(0), edge(BAND_H - 2));
    this.edges.y = BAND_Y;

    this.portrait = new Sprite(cropPortrait(portrait));
    this.portrait.anchor.set(0.5, 0);
    this.portrait.scale.set(2);
    this.container.addChild(this.portrait, this.edges);

    for (let i = 0; i < LINES; i++) {
      const s = new Sprite(Texture.WHITE);
      s.height = Math.random() < 0.3 ? 2 : 1;
      s.width = 40 + Math.random() * 140;
      s.alpha = 0.35 + Math.random() * 0.5;
      s.y = BAND_Y - 50 + Math.round(Math.random() * (BAND_H + 100));
      s.x = Math.random() * VIRTUAL_W;
      this.container.addChild(s);
      this.lines.push({ s, v: 900 + Math.random() * 700 });
    }

    this.name = new Text({
      text: '',
      style: {
        fontFamily: '"PingFang SC","Noto Sans CJK SC","WenQuanYi Zen Hei",sans-serif', fontSize: 44, fontWeight: '900', fill: 0xfff4cf,
        stroke: { color: 0xb02a10, width: 6 }, letterSpacing: 4,
      },
      resolution: 1,
    });
    this.name.anchor.set(0.5);
    this.container.addChild(this.name);
    // a diagonal shine sweeps across the band once the portrait lands
    for (const [w, off, a] of [[26, 0, 0.5], [8, 38, 0.7]]) {
      const sp = new Sprite(Texture.WHITE);
      sp.width = w;
      sp.height = BAND_H - 4;
      sp.skew.x = -0.5;
      sp.alpha = 0;
      sp.blendMode = 'add';
      this.container.addChild(sp);
      this.shines.push({ s: sp, off, a });
    }
  }

  /**
   * Plays the whole cut-in (about 0.8 s of real time) and calls `done` at the end.
   * `portrait` is the acting unit's own portrait (the stand-in is used when omitted).
   */
  play(side: 'ally' | 'enemy', skillName: string, done: () => void, portrait?: Texture): void {
    this.active = true;
    if (portrait) this.portrait.texture = cropPortrait(portrait);
    this.dir = side === 'ally' ? 1 : -1;
    this.container.visible = true;
    this.name.text = skillName;
    const nameY = BAND_Y + BAND_H / 2;
    // portrait enters from its own side, name from the other
    const pHome = side === 'ally' ? 92 : VIRTUAL_W - 92;
    const nHome = side === 'ally' ? VIRTUAL_W - 126 : 126;
    const pState = { x: side === 'ally' ? -200 : VIRTUAL_W + 200 };
    const nState = { x: side === 'ally' ? VIRTUAL_W + 260 : -260 };
    const bState = { x: -VIRTUAL_W * this.dir };
    this.portrait.position.set(pState.x, BAND_Y);
    this.name.position.set(nState.x, nameY);
    this.band.x = bState.x;
    this.ui.to(bState, { x: 0 }, 0.1, ease.outCubic, { key: 'cutin-b' });
    this.ui.to(pState, { x: pHome }, 0.18, ease.outCubic, { key: 'cutin-p' });
    this.ui.to(nState, { x: nHome }, 0.2, ease.outCubic, { key: 'cutin-n', delay: 0.04 });
    // slow drift while holding, then slide everything out
    this.ui.to(pState, { x: pHome + 14 * this.dir }, 0.45, ease.linear, { delay: 0.18, key: 'cutin-pd' });
    this.ui.to(nState, { x: nHome - 10 * this.dir }, 0.45, ease.linear, { delay: 0.22, key: 'cutin-nd' });
    // portrait and name pop in a little oversize and settle; the shine runs after they land
    this.portrait.scale.set(2.5);
    this.name.scale.set(1.5);
    this.ui.to(this.portrait.scale, { x: 2, y: 2 }, 0.16, ease.outCubic, { key: 'cutin-ps' });
    this.ui.to(this.name.scale, { x: 1, y: 1 }, 0.16, ease.outCubic, { key: 'cutin-ns', delay: 0.06 });
    this.shineT = 0;
    const sync = { t: 0 };
    this.ui.to(sync, { t: 1 }, 0.78, ease.linear, {
      key: 'cutin-sync',
      onDone: () => {
        this.container.visible = false;
        this.active = false;
        done();
      },
    });
    // exit slide
    this.ui.after(0.62, () => {
      this.ui.to(pState, { x: side === 'ally' ? VIRTUAL_W + 220 : -220 }, 0.14, ease.inQuad, { key: 'cutin-pd' });
      this.ui.to(nState, { x: side === 'ally' ? -260 : VIRTUAL_W + 260 }, 0.14, ease.inQuad, { key: 'cutin-nd' });
      this.ui.to(bState, { x: VIRTUAL_W * this.dir }, 0.14, ease.inQuad, { key: 'cutin-b' });
    });
    // bind the animated plain objects to display objects every update
    this.sync = () => {
      for (const h of this.shines) h.s.y = BAND_Y + 2;
      this.portrait.x = Math.round(pState.x);
      this.name.x = Math.round(nState.x);
      this.band.x = Math.round(bState.x);
      this.edges.x = this.band.x;
    };
  }

  private sync: () => void = () => undefined;
  private shineT = 99;

  /** Real-time step (also moves the speed lines). */
  update(dt: number): void {
    if (!this.container.visible) return;
    this.sync();
    this.shineT += dt;
    const k = (this.shineT - 0.16) / 0.3; // starts 0.16 s in, sweeps for 0.3 s
    for (const h of this.shines) {
      const kk = k - h.off / 600;
      h.s.alpha = kk > 0 && kk < 1 ? h.a * Math.sin(kk * Math.PI) : 0;
      h.s.x = Math.round(-60 + kk * (VIRTUAL_W + 120));
    }
    for (const l of this.lines) {
      l.s.x += l.v * dt * -this.dir;
      if (this.dir > 0 && l.s.x < -l.s.width) l.s.x = VIRTUAL_W + Math.random() * 60;
      if (this.dir < 0 && l.s.x > VIRTUAL_W) l.s.x = -l.s.width - Math.random() * 60;
      l.s.x = Math.round(l.s.x);
    }
  }
}
