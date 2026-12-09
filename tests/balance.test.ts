import { describe, expect, it } from 'vitest';
import { runProfile } from '../tools/balance/sim';

// Smoke test for the balance simulator (S10): a few simulated hours must run, be deterministic, and stay sane.
describe('balance simulator', () => {
  it('plays the first day for both profiles with the real systems', () => {
    for (const profile of ['casual', 'active'] as const) {
      const r = runProfile({ profile, seed: 7, days: 1 });
      expect(r.daysSimulated).toBe(1);
      expect(r.battles).toBeGreaterThan(0);
      expect(r.milestones.firstNode).toBeGreaterThan(0);
      expect(r.finalState.money).toBeGreaterThanOrEqual(0);
      expect(r.finalState.incomePerSec).toBeGreaterThan(0);
      expect(r.nodesCleared).toBeGreaterThanOrEqual(1);
    }
  });

  it('is deterministic for a seed', () => {
    const a = runProfile({ profile: 'casual', seed: 3, days: 1 });
    const b = runProfile({ profile: 'casual', seed: 3, days: 1 });
    expect(b).toEqual(a);
  });

  it('records boss milestones in order', () => {
    const r = runProfile({ profile: 'active', seed: 1, days: 2 });
    const times = [r.milestones.boss1, r.milestones.boss2, r.milestones.boss3].filter((t): t is number => t !== undefined);
    expect(times).toEqual([...times].sort((x, y) => x - y));
  }, 90_000); // a 2-day simulation takes ~5 s alone, over the 5 s default when other test files run in parallel
});
