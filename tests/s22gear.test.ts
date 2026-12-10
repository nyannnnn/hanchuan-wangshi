import { describe, expect, it } from 'vitest';
import { Rng, createInitialState } from '../src/core';
import * as S from '../src/systems';
import { defaultData as D } from '../src/systems';

const T0 = new Date(2026, 0, 5, 12).getTime();
const DAY = 86_400_000;

function withNode() {
  const s = createInitialState(T0, 1);
  const node = D.turf.nodes[0];
  s.turf[node.id] = { owned: true, cleared: true };
  return { s, node };
}

describe('S22 rewarded sweeps and extra gear sources', () => {
  it('pays income-scaled rewards for sweepsPerDay sweeps, then the small base, and resets the next day', () => {
    const { s, node } = withNode();
    const per = D.systems.turf.sweepsPerDay!;
    expect(S.sweepsLeft(s, T0, D)).toBe(per);
    const big = S.sweepPay(s, node, T0, D);
    expect(big.rewarded).toBe(true);
    expect(big.money).toBeGreaterThan(S.sweepReward(node, D).money * 10);
    for (let i = 0; i < per; i++) S.grantSweep(s, node.id, D, T0);
    expect(S.sweepsLeft(s, T0, D)).toBe(0);
    const m = s.money;
    S.grantSweep(s, node.id, D, T0);
    expect(s.money - m).toBeCloseTo(S.sweepReward(node, D).money);
    expect(S.sweepsLeft(s, T0 + DAY, D)).toBe(per);
  });

  it('a sweep without a clock never uses a daily charge', () => {
    const { s, node } = withNode();
    S.grantSweep(s, node.id, D);
    expect(s.hustle.sweepsToday ?? 0).toBe(0);
  });

  it('era items respect the era tier cap and the minimum tier', () => {
    const s = createInitialState(T0, 2);
    const cap = S.currentEra(s, D).maxGearTier;
    for (let i = 0; i < 50; i++) {
      const it = S.grantEraItem(s, D, 2);
      expect(it.tier).toBeGreaterThanOrEqual(2);
      expect(it.tier).toBeLessThanOrEqual(cap);
    }
  });

  it('item goals pay a gear item on top of their 好烟', () => {
    const s = createInitialState(T0, 3);
    const def = D.goals.goals.find((g) => g.itemTier)!;
    s.daily.goals = [{ id: def.id, baseline: -1e9, target: def.target, reward: def.reward, claimed: false }];
    const bag = s.gear.bag.length;
    const r = S.claimDaily(s, 0, D);
    expect(r.ok).toBe(true);
    expect(r.item).toBeDefined();
    expect(s.gear.bag.length).toBe(bag + 1);
  });

  it('a walker can hand over an item', () => {
    const s = createInitialState(T0, 4);
    let got = 0;
    const rng = new Rng(9);
    for (let i = 0; i < 400; i++) if (S.claimWalker(s, 'punk', T0, rng, D).kind === 'item') got++;
    expect(got).toBeGreaterThan(0);
    expect(s.gear.bag.length).toBeGreaterThanOrEqual(Math.min(got, D.gear.bagMax));
  });
});
