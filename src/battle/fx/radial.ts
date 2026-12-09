// Radial speed lines for 绝技: thin additive streaks shooting outward from a point (real-time, pooled, no allocation per frame).
import { Container, Sprite, Texture } from 'pixi.js';
import { fxQuality } from './quality';

const N = 28;
interface Line { s: Sprite; a: number; r: number; v: number; len: number; on: boolean }

export class RadialLines {
  readonly container = new Container();
  private readonly lines: Line[] = [];
  private cx = 0;
  private cy = 0;
  private left = 0;
  private total = 1;

  constructor() {
    for (let i = 0; i < N; i++) {
      const s = new Sprite(Texture.WHITE);
      s.anchor.set(0, 0.5);
      s.blendMode = 'add';
      s.visible = false;
      this.container.addChild(s);
      this.lines.push({ s, a: 0, r: 0, v: 0, len: 0, on: false });
    }
  }

  /** Runs for `dur` real seconds around (x, y). Lines are respawned as they leave the screen until the time is up. */
  start(x: number, y: number, tint: number, dur: number): void {
    this.cx = x;
    this.cy = y;
    this.left = this.total = dur;
    const n = fxQuality.low ? N >> 1 : N;
    for (let i = 0; i < N; i++) {
      const l = this.lines[i];
      l.s.tint = i % 3 === 0 ? 0xffffff : tint;
      l.s.height = i % 4 === 0 ? 2 : 1;
      l.on = i < n;
      this.respawn(l, true);
    }
  }

  private respawn(l: Line, first: boolean): void {
    l.a = Math.random() * Math.PI * 2;
    l.r = (first ? Math.random() : 0) * 150 + 26;
    l.v = 520 + Math.random() * 520;
    l.len = 24 + Math.random() * 46;
  }

  stop(): void {
    this.left = 0;
    for (const l of this.lines) l.s.visible = false;
  }

  get active(): boolean {
    return this.left > 0;
  }

  update(rdt: number): void {
    if (this.left <= 0) return;
    this.left -= rdt;
    const fade = Math.min(1, this.left / 0.18, (this.total - this.left) / 0.06 + 0.2);
    for (const l of this.lines) {
      if (!l.on) continue;
      l.r += l.v * rdt;
      if (l.r > 330) this.respawn(l, false);
      const s = l.s;
      s.visible = this.left > 0;
      s.rotation = l.a;
      s.width = Math.min(l.len, l.r);
      s.position.set(Math.round(this.cx + Math.cos(l.a) * l.r), Math.round(this.cy + Math.sin(l.a) * l.r));
      s.alpha = Math.max(0, fade) * (l.r < 60 ? l.r / 60 : 0.85);
    }
    if (this.left <= 0) this.stop();
  }
}
