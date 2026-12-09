// Battle view helpers that are pure: the tween/timeline clock the playback is built on.
import { describe, expect, it } from 'vitest';
import { Tweens, ease } from '../src/battle/tween';

describe('Tweens', () => {
  it('moves a value over its duration and calls onDone once', () => {
    const tw = new Tweens();
    const o = { x: 0 };
    let done = 0;
    tw.to(o, { x: 10 }, 1, ease.linear, { onDone: () => done++ });
    tw.update(0.5);
    expect(o.x).toBeCloseTo(5);
    tw.update(0.6);
    expect(o.x).toBe(10);
    expect(done).toBe(1);
    tw.update(1);
    expect(done).toBe(1);
  });

  it('runs timers in time order, ties in insertion order', () => {
    const tw = new Tweens();
    const log: string[] = [];
    tw.at(0.3, () => log.push('c'));
    tw.at(0.1, () => log.push('a'));
    tw.at(0.1, () => log.push('b'));
    tw.update(0.2);
    expect(log).toEqual(['a', 'b']);
    tw.update(0.2);
    expect(log).toEqual(['a', 'b', 'c']);
  });

  it('a tween with a key replaces the previous one with that key', () => {
    const tw = new Tweens();
    const o = { x: 0 };
    tw.to(o, { x: 100 }, 1, ease.linear, { key: 'm' });
    tw.update(0.5);
    tw.to(o, { x: 0 }, 1, ease.linear, { key: 'm' });
    tw.update(1);
    expect(o.x).toBe(0);
  });

  it('does not advance while the clock is not updated (hit-stop freezes it)', () => {
    const tw = new Tweens();
    const o = { x: 0 };
    tw.to(o, { x: 10 }, 1, ease.linear);
    tw.update(0.2);
    tw.update(0);
    tw.update(0);
    expect(o.x).toBeCloseTo(2);
  });

  it('delayed tweens start from the value they find when they start', () => {
    const tw = new Tweens();
    const o = { x: 0 };
    tw.to(o, { x: 10 }, 1, ease.linear, { delay: 0.5 });
    o.x = 4;
    tw.update(0.5);
    tw.update(0.5);
    expect(o.x).toBeCloseTo(7);
  });

  it('clear() drops pending work', () => {
    const tw = new Tweens();
    let hit = false;
    tw.at(0.1, () => (hit = true));
    tw.clear();
    tw.update(1);
    expect(hit).toBe(false);
    expect(tw.pending).toBe(0);
  });
});
