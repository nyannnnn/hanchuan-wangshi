// S20: 好烟 sources, the stall and 突破 sources.
import { describe, expect, it } from 'vitest';
import { createInitialState, migrate, SAVE_VERSION } from '../src/core';
import {
  buyBreakthrough, buyStallSmoke, claimLogin, claimWeekly, defaultData as D, exchangeTokens, levelReached, refreshLogin, refreshWeekly,
  stallSmokePrice, TOKEN_ITEM, upgradeBusiness, weekKeyOf, bossFirstClear, businessBuilt, chapterCleared, addTokens, weeklyProgress,
} from '../src/systems';

const T0 = new Date(2001, 0, 3, 12).getTime(); // a Wednesday noon
const DAY = 86400_000;

describe('login streak', () => {
  it('counts consecutive days, resets after a gap, and the 7th day pays the most', () => {
    const s = createInitialState(T0);
    expect(refreshLogin(s, T0, D)).toBe(true);
    expect(refreshLogin(s, T0 + 3600_000, D)).toBe(false);
    expect(s.rewards.login.streak).toBe(1);
    expect(claimLogin(s, D)).toMatchObject({ ok: true, reward: 3 });
    expect(claimLogin(s, D).ok).toBe(false);
    for (let i = 1; i <= 6; i++) refreshLogin(s, T0 + i * DAY, D);
    expect(s.rewards.login.streak).toBe(7);
    expect(claimLogin(s, D)).toMatchObject({ ok: true, reward: 15 });
    refreshLogin(s, T0 + 7 * DAY, D);
    expect(s.rewards.login.streak).toBe(1); // a new cycle
    refreshLogin(s, T0 + 9 * DAY, D); // a day was skipped
    expect(s.rewards.login.streak).toBe(1);
  });
});

describe('weekly goals', () => {
  it('draw 3 per week (stable inside it) and pay once when done', () => {
    const s = createInitialState(T0);
    expect(refreshWeekly(s, T0, D)).toBe(true);
    const first = s.rewards.weekly.goals.map((g) => g.id);
    expect(first).toHaveLength(3);
    expect(refreshWeekly(s, T0 + 2 * DAY, D)).toBe(false);
    expect(weekKeyOf(T0, 4)).toBe(weekKeyOf(T0 + 3 * DAY, 4));
    const g = s.rewards.weekly.goals[0];
    expect(claimWeekly(s, 0, D).ok).toBe(false);
    s.stats.battlesWon += 100; s.stats.upgrades += 100; s.stats.levelUps += 100; s.gacha.pulls += 100; s.stats.sweeps = 100; s.stats.brawlsWon = 100;
    expect(weeklyProgress(s, g, D)).toBe(g.target);
    expect(claimWeekly(s, 0, D)).toMatchObject({ ok: true, reward: g.reward });
    expect(claimWeekly(s, 0, D).ok).toBe(false);
    expect(refreshWeekly(s, T0 + 8 * DAY, D)).toBe(true);
  });
});

describe('one-time grants', () => {
  it('chapter, first build and level milestones pay once', () => {
    const s = createInitialState(T0);
    expect(chapterCleared(s, 'ch01', D)).toBe(6);
    expect(chapterCleared(s, 'ch01', D)).toBe(0);
    expect(businessBuilt(s, 'bbq_stall', D)).toBe(4);
    expect(businessBuilt(s, 'bbq_stall', D)).toBe(0);
    expect(levelReached(s, 10, D)).toBe(12); // 5 and 10 together
    expect(levelReached(s, 10, D)).toBe(0);
    expect(s.smokes).toBe(6 + 4 + 12);
  });
  it('upgradeBusiness pays the first-build bonus only on the build', () => {
    const s = createInitialState(T0);
    s.turf = { laochang_street1: { owned: true, cleared: true } };
    s.money = 1e9;
    expect(upgradeBusiness(s, 'bbq_stall', D).ok).toBe(true);
    expect(s.smokes).toBe(4);
    upgradeBusiness(s, 'bbq_stall', D);
    expect(s.smokes).toBe(4);
  });
  it('an era boss first clear gives 突破 items once', () => {
    const s = createInitialState(T0);
    expect(bossFirstClear(s, 1, 'boss_a', D)).toEqual({ item: 'breakthrough_10', count: 3 });
    expect(bossFirstClear(s, 1, 'boss_a', D)).toBeNull();
    expect(s.items.breakthrough_10).toBe(3);
  });
});

describe('夜市摊', () => {
  it('sells a few 好烟 a day at a rising price, and resets the next day', () => {
    const s = createInitialState(T0);
    s.money = 1e9;
    const p0 = stallSmokePrice(s, T0, D);
    expect(buyStallSmoke(s, T0, D).ok).toBe(true);
    expect(stallSmokePrice(s, T0, D)).toBeGreaterThan(p0);
    for (let i = 0; i < 3; i++) expect(buyStallSmoke(s, T0, D).ok).toBe(true);
    expect(buyStallSmoke(s, T0, D).ok).toBe(false);
    expect(s.smokes).toBe(4);
    expect(buyStallSmoke(s, T0 + DAY, D).ok).toBe(true);
  });
  it('sells 突破 items for 好烟, limited per day and by era', () => {
    const s = createInitialState(T0);
    s.smokes = 500;
    expect(buyBreakthrough(s, 20, T0, D).ok).toBe(false); // era 3 gate
    for (const n of D.turf.nodes.filter((x) => x.eraBoss).slice(0, 1)) s.turf[n.id] = { owned: true, cleared: true }; // era 2 opens the first gate
    expect(buyBreakthrough(s, 10, T0, D).ok).toBe(true);
    expect(s.items.breakthrough_10).toBe(1);
    expect(s.smokes).toBe(470);
  });
  it('turns in 信物 from maxed duplicates for a 突破 item', () => {
    const s = createInitialState(T0);
    for (const n of D.turf.nodes.filter((x) => x.eraBoss).slice(0, 1)) s.turf[n.id] = { owned: true, cleared: true };
    expect(exchangeTokens(s, 10, D).ok).toBe(false);
    addTokens(s, 'rare', D); addTokens(s, 'common', D);
    expect(s.items[TOKEN_ITEM]).toBe(3);
    expect(exchangeTokens(s, 10, D).ok).toBe(true);
    expect(s.items[TOKEN_ITEM]).toBe(0);
    expect(s.items.breakthrough_10).toBe(1);
  });
});

describe('save v8', () => {
  it('migrates a v7 save by adding the reward ledger', () => {
    const v7 = { ...createInitialState(T0), version: 7 } as unknown as Record<string, unknown>;
    delete v7.rewards;
    const out = migrate(v7);
    expect(out.version).toBe(SAVE_VERSION);
    expect(out.rewards.paid).toEqual([]);
  });
});
