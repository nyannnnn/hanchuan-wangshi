// Tiny tween + timeline helper. One instance runs on game time (slowed by hit-stop, slow-mo and speed),
// another on real time (cut-ins, UI), so the two never fight over a shared clock.
export type Ease = (t: number) => number;

export const ease = {
  linear: (t: number) => t,
  outQuad: (t: number) => 1 - (1 - t) * (1 - t),
  inQuad: (t: number) => t * t,
  inOutQuad: (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  outCubic: (t: number) => 1 - Math.pow(1 - t, 3),
  outBack: (t: number) => 1 + 2.70158 * Math.pow(t - 1, 3) + 1.70158 * Math.pow(t - 1, 2),
};

interface Tween {
  target: Record<string, number>;
  to: Record<string, number>;
  from: Record<string, number> | null;
  dur: number;
  t: number;
  delay: number;
  ease: Ease;
  key?: unknown;
  onDone?: () => void;
}

export class Tweens {
  /** Clock in seconds. */
  time = 0;
  private tweens: Tween[] = [];
  private timers: { at: number; fn: () => void }[] = [];

  to(
    target: object, to: Record<string, number>, dur: number, e: Ease = ease.outQuad,
    opts: { delay?: number; key?: unknown; onDone?: () => void } = {},
  ): void {
    if (opts.key !== undefined) this.kill(opts.key);
    this.tweens.push({
      target: target as Record<string, number>, to, from: null, dur: Math.max(1e-4, dur), t: 0, delay: opts.delay ?? 0,
      ease: e, key: opts.key, onDone: opts.onDone,
    });
  }

  /** Runs `fn` when the clock reaches `at` (timers with equal times run in insertion order). */
  at(at: number, fn: () => void): void {
    let i = this.timers.length;
    while (i > 0 && this.timers[i - 1].at > at) i--;
    this.timers.splice(i, 0, { at, fn });
  }

  after(delay: number, fn: () => void): void {
    this.at(this.time + delay, fn);
  }

  kill(key: unknown): void {
    this.tweens = this.tweens.filter((tw) => tw.key !== key);
  }

  /** Drops every pending tween and timer (used by skip). */
  clear(): void {
    this.tweens = [];
    this.timers = [];
  }

  get pending(): number {
    return this.timers.length;
  }

  update(dt: number): void {
    this.time += dt;
    while (this.timers.length && this.timers[0].at <= this.time) (this.timers.shift() as { fn: () => void }).fn();
    if (!this.tweens.length) return;
    const done: Tween[] = [];
    for (const tw of this.tweens) {
      let step = dt;
      if (tw.delay > 0) {
        tw.delay -= dt;
        if (tw.delay > 0) continue;
        step = -tw.delay;
        tw.delay = 0;
      }
      if (!tw.from) {
        tw.from = {};
        for (const k of Object.keys(tw.to)) tw.from[k] = tw.target[k];
      }
      tw.t = Math.min(1, tw.t + step / tw.dur);
      const k = tw.ease(tw.t);
      for (const p of Object.keys(tw.to)) tw.target[p] = tw.from[p] + (tw.to[p] - tw.from[p]) * k;
      if (tw.t >= 1) done.push(tw);
    }
    if (done.length) {
      this.tweens = this.tweens.filter((tw) => !done.includes(tw));
      for (const tw of done) tw.onDone?.();
    }
  }
}
