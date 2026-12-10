import { describe, expect, it } from 'vitest';
import { Rng, SAVE_VERSION, createInitialState, migrate } from '../src/core';
import type { BrotherState, GameState, GearItem, PatronDef, RandomEventDef } from '../src/types';
import * as S from '../src/systems';
import { defaultData, type GameData } from '../src/systems';

const D = defaultData;
const T0 = 1_700_000_000_000;
const HOUR = 3600_000;

function newState(): GameState {
  return createInitialState(T0, 1);
}

/** Marks the first n map nodes as owned and cleared. */
function own(state: GameState, n: number): void {
  for (const node of D.turf.nodes.filter((x) => x.index <= n)) state.turf[node.id] = { owned: true, cleared: true };
}

function bro(id: string, role = 'daShou', over: Partial<BrotherState> = {}): BrotherState {
  return {
    id, kind: 'recruit', role, baseStats: { attack: 10, vitality: 10, agility: 10, wisdom: 10 }, breakthroughs: [],
    level: 1, loyalty: 50, assignment: { kind: 'idle' }, gear: {}, ...over,
  };
}

const withData = (patch: Partial<GameData>): GameData => ({ ...D, ...patch });

// ---------------------------------------------------------------------------------------------------
/** A plain item of a tier (multiplier straight from data/gear.json). */
const item = (slot: string, tier: number): GearItem => ({ uid: `t${slot}${tier}`, base: 'pipe', slot, tier, mult: D.gear.tiers[tier - 1].statMultiplier, affixes: [] });

describe('economy formulas (PLAN > Progression and pacing)', () => {
  const bbq = D.businesses.businesses[0]; // baseCost 200, baseIncome 0.5

  it('business upgrade cost(L) = b × growth^L', () => {
    expect(S.businessUpgradeCost(bbq, 0, D)).toBeCloseTo(200);
    const g = D.economy.businessUpgradeGrowth;
    expect(S.businessUpgradeCost(bbq, 10, D)).toBeCloseTo(200 * g ** 10);
    expect(S.businessUpgradeCost(bbq, 19, D)).toBeCloseTo(200 * g ** 19);
  });

  it('business income(L) = r × L × (1 + 0.25 × floor(L/5)) × (1 + M)', () => {
    expect(S.businessIncome(bbq, 1, 0, D)).toBeCloseTo(0.5);
    expect(S.businessIncome(bbq, 4, 0, D)).toBeCloseTo(0.5 * 4);
    expect(S.businessIncome(bbq, 5, 0, D)).toBeCloseTo(0.5 * 5 * 1.25);
    expect(S.businessIncome(bbq, 10, 0, D)).toBeCloseTo(0.5 * 10 * 1.5);
    expect(S.businessIncome(bbq, 20, 0, D)).toBeCloseTo(0.5 * 20 * 2);
    expect(S.businessIncome(bbq, 10, 0.5, D)).toBeCloseTo(0.5 * 10 * 1.5 * 1.5);
    expect(S.businessIncome(bbq, 10, 0.15, D)).toBeCloseTo(0.5 * 10 * 1.5 * 1.15);
    expect(S.businessIncome(bbq, 0, 0, D)).toBe(0);
  });

  it('兄弟 level-up cost(L) = base × e × growth^L (e from data/eras.json)', () => {
    const { brotherLevelUpBaseCost: b, brotherLevelUpGrowth: g } = D.economy;
    expect(S.brotherLevelUpCost(1, 1, D)).toBeCloseTo(b * g);
    expect(S.brotherLevelUpCost(10, 8, D)).toBeCloseTo(b * 8 * g ** 10);
    expect(S.brotherLevelUpCost(20, 60, D)).toBeCloseTo(b * 60 * g ** 20);
    expect(D.eras.eras.map((e) => e.costMultiplier)).toEqual([1, 10, 4]);
  });

  it('enemy power at node k = P0 × Π growth(era of j), boss = bossPowerFactor× its era-end node', () => {
    const growth = D.economy.enemyGrowthByEra;
    const expected = (k: number) => D.economy.nodePowerBase * growth.slice(0, 3).reduce((p, g, i) => p * g ** Math.max(0, Math.min(k, (i + 1) * 10) - i * 10), 1);
    for (const k of [1, 5, 10, 11, 20, 21, 30]) expect(S.nodePower(k, D)).toBeCloseTo(expected(k));
    expect(S.bossPower(10, D)).toBeCloseTo(D.economy.bossPowerFactor * expected(10));
    const flat = withData({ economy: { ...D.economy, enemyGrowthByEra: [1.08, 1.08, 1.08] } });
    expect(S.nodePower(30, flat)).toBeCloseTo(D.economy.nodePowerBase * 1.08 ** 30);
    const boss = D.turf.nodes.find((n) => n.eraBoss)!;
    expect(S.enemyPowerAt(boss, D)).toBeCloseTo(S.bossPower(boss.index, D));
    const normal = D.turf.nodes[0];
    expect(S.enemyPowerAt(normal, D)).toBeCloseTo(S.nodePower(normal.index, D));
  });

  it('is data-driven: changing a constant in the data changes the result', () => {
    const d = withData({ economy: { ...D.economy, businessUpgradeGrowth: 2 } });
    expect(S.businessUpgradeCost(bbq, 3, d)).toBeCloseTo(200 * 8);
  });

  it('spend and earn track totals', () => {
    const s = newState();
    S.earn(s, 100);
    expect(s.stats.totalMoneyEarned).toBe(100);
    expect(S.spend(s, 150)).toBe(false);
    expect(S.spend(s, 40)).toBe(true);
    expect(s.money).toBe(60);
  });
});

describe('era and reputation', () => {
  it('era = 1 + era bosses cleared; reputation ranks follow thresholds', () => {
    const s = newState();
    expect(S.currentEraNumber(s, D)).toBe(1);
    const bosses = D.turf.nodes.filter((n) => n.eraBoss);
    s.turf[bosses[0].id] = { owned: true, cleared: true };
    expect(S.currentEraNumber(s, D)).toBe(2);
    s.turf[bosses[1].id] = { owned: true, cleared: true };
    s.turf[bosses[2].id] = { owned: true, cleared: true };
    expect(S.currentEraNumber(s, D)).toBe(3); // capped at the last era
    expect(S.reputationRank(0, D).id).toBe('nobody');
    expect(S.reputationRank(99, D).id).toBe('nobody');
    expect(S.reputationRank(100, D).id).toBe('minor');
    expect(S.reputationRank(1e6, D).id).toBe('overlord');
  });
});

describe('battle stat formulas (PLAN > Battle system > Formulas)', () => {
  it('HP = 10 × 体魄 + 5 × level', () => {
    expect(S.maxHp({ attack: 0, vitality: 20, agility: 0, wisdom: 0 }, 3, D)).toBe(215);
  });
  it('power = 武力 + 0.2 × HP + 2 × 身法 + 0.8 × 智谋', () => {
    const stats = { attack: 30, vitality: 20, agility: 10, wisdom: 5 };
    const hp = 10 * 20 + 5 * 2;
    expect(S.unitPower(stats, 2, D)).toBeCloseTo(30 + 0.2 * hp + 2 * 10 + 0.8 * 5);
  });
  it('brother stats: level growth, gear per slot, +10% 义气 at 80+', () => {
    const b = bro('a');
    expect(S.brotherStats(b, D).attack).toBeCloseTo(10);
    b.level = 11;
    expect(S.brotherStats(b, D).attack).toBeCloseTo(10 * (1 + 0.08 * 10));
    b.level = 1;
    b.gear = { weapon: item('weapon', 3) };
    expect(S.brotherStats(b, D).attack).toBeCloseTo(10 * 1.6);
    expect(S.brotherStats(b, D).vitality).toBeCloseTo(10);
    b.gear = { accessory: item('accessory', 2) };
    expect(S.brotherStats(b, D).agility).toBeCloseTo(12.5);
    expect(S.brotherStats(b, D).wisdom).toBeCloseTo(12.5);
    b.loyalty = 80;
    expect(S.brotherStats(b, D).attack).toBeCloseTo(11);
    b.loyalty = 79;
    expect(S.brotherStats(b, D).attack).toBeCloseTo(10);
  });
  it('squad power is the sum of member power', () => {
    const a = bro('a');
    const b = bro('b', 'dingMen');
    expect(S.squadPower([a, b], D)).toBeCloseTo(S.brotherPower(a, D) + S.brotherPower(b, D));
  });
});

describe('businesses', () => {
  it('need a free turf slot, cost b × 1.12^L, and upgrade one level at a time', () => {
    const s = newState();
    s.money = 10_000;
    expect(S.upgradeBusiness(s, 'bbq_stall', D)).toEqual({ ok: false, reason: 'no free turf slot' });
    own(s, 1);
    expect(S.freeSlots(s, D)).toBe(1);
    expect(S.upgradeBusiness(s, 'bbq_stall', D).ok).toBe(true);
    expect(s.money).toBeCloseTo(10_000 - 200);
    expect(S.upgradeBusiness(s, 'bbq_stall', D).ok).toBe(true); // upgrading needs no new slot
    expect(s.money).toBeCloseTo(10_000 - 200 - 200 * D.economy.businessUpgradeGrowth);
    expect(s.businesses.bbq_stall.level).toBe(2);
    expect(S.upgradeBusiness(s, 'pool_hall', D)).toEqual({ ok: false, reason: 'no free turf slot' });
  });

  it('are gated by era, not by money alone, and capped at level 20', () => {
    const s = newState();
    own(s, 3);
    s.money = 1e12;
    expect(S.upgradeBusiness(s, 'ktv', D).ok).toBe(false);
    s.businesses.bbq_stall = { level: 20 };
    expect(S.upgradeBusiness(s, 'bbq_stall', D)).toEqual({ ok: false, reason: 'at max level' });
  });

  it('manager bonus: 0.5 for a 账房, 0.15 for others, halved at low 义气 (S20: a cash-hired 小弟 works at 70%)', () => {
    const s = newState();
    s.businesses.bbq_stall = { level: 10 };
    const base = S.incomeOf(s, 'bbq_stall', T0, D);
    expect(base).toBeCloseTo(0.5 * 10 * 1.5);
    s.brothers.push(bro('z', 'zhangFang', { kind: 'story' }));
    expect(S.assign(s, 'z', { kind: 'manager', businessId: 'bbq_stall' }, D).ok).toBe(true);
    expect(S.incomeOf(s, 'bbq_stall', T0, D)).toBeCloseTo(base * 1.5);
    s.brothers[0].loyalty = 29;
    expect(S.incomeOf(s, 'bbq_stall', T0, D)).toBeCloseTo(base * 1.25);
    s.brothers[0].role = 'daShou';
    s.brothers[0].loyalty = 50;
    expect(S.incomeOf(s, 'bbq_stall', T0, D)).toBeCloseTo(base * 1.15);
    s.brothers[0].kind = 'recruit';
    expect(S.incomeOf(s, 'bbq_stall', T0, D)).toBeCloseTo(base * (1 + 0.15 * 0.7));
  });

  it('closed businesses earn nothing', () => {
    const s = newState();
    s.businesses.bbq_stall = { level: 5 };
    s.heatState.raidClosedUntil.bbq_stall = T0 + HOUR;
    expect(S.incomeOf(s, 'bbq_stall', T0, D)).toBe(0);
    expect(S.incomeOf(s, 'bbq_stall', T0 + HOUR, D)).toBeGreaterThan(0);
  });

  it('visual stage changes every 5 levels', () => {
    expect([1, 4, 5, 9, 10, 20].map((l) => S.visualStage(l, D))).toEqual([0, 0, 1, 1, 2, 4]);
  });
});

describe('兄弟', () => {
  it('level-up costs base × e × growth^L, is capped at 30, and stops at 突破 until done', () => {
    const s = newState();
    s.money = 1e9;
    s.brothers.push(bro('a', 'daShou', { kind: 'story' })); // (cash-hired 小弟 stop at level 10, see the S20 test)
    expect(S.levelUp(s, 'a', D).ok).toBe(true);
    expect(s.money).toBeCloseTo(1e9 - D.economy.brotherLevelUpBaseCost * D.economy.brotherLevelUpGrowth);
    s.brothers[0].level = 10;
    expect(S.levelUp(s, 'a', D)).toEqual({ ok: false, reason: 'needs 突破' });
    expect(S.breakthrough(s, 'a', D).ok).toBe(false); // era 1 has not unlocked 突破 I
    s.turf[D.turf.nodes.find((n) => n.eraBoss)!.id] = { owned: true, cleared: true }; // era 2
    expect(S.breakthrough(s, 'a', D)).toEqual({ ok: false, reason: 'missing 突破 item' });
    s.items.breakthrough_10 = 1;
    expect(S.breakthrough(s, 'a', D).ok).toBe(true);
    expect(s.items.breakthrough_10).toBe(0);
    const before = s.money;
    expect(S.levelUp(s, 'a', D).ok).toBe(true);
    expect(before - s.money).toBeCloseTo(D.economy.brotherLevelUpBaseCost * D.eras.eras[1].costMultiplier * D.economy.brotherLevelUpGrowth ** 10); // era 2 multiplier
    s.brothers[0].level = 30;
    expect(S.levelUp(s, 'a', D)).toEqual({ ok: false, reason: 'at level cap' });
  });

  it('義气 above 80 / below 30, and pay raises it', () => {
    const s = newState();
    const b = bro('a');
    s.brothers.push(b);
    expect(S.loyaltyOutput(b, D)).toBe(1);
    b.loyalty = 29;
    expect(S.loyaltyOutput(b, D)).toBe(0.5);
    s.money = 1000;
    expect(S.payBrother(s, 'a', 10, D).ok).toBe(true);
    expect(b.loyalty).toBe(39);
    expect(s.money).toBe(1000 - 10 * 40);
    S.addLoyalty(b, 500, D);
    expect(b.loyalty).toBe(100);
  });

  it('below-30 小弟 may leave over time; story 兄弟 and happy ones stay', () => {
    const s = newState();
    s.brothers.push(bro('low', 'daShou', { loyalty: 10 }), bro('ok'), bro('story', 'daShou', { loyalty: 0, kind: 'story' }));
    const gone = S.rollDepartures(s, 1000, new Rng(3), D);
    expect(gone).toEqual(['low']);
    expect(s.brothers.map((b) => b.id)).toEqual(['ok', 'story']);
    expect(S.rollDepartures(s, 0, new Rng(3), D)).toEqual([]);
  });

  it('assignments: squad max 5, one manager per business, guards need an owned node', () => {
    const s = newState();
    own(s, 1);
    s.businesses.bbq_stall = { level: 1 };
    for (let i = 0; i < 7; i++) s.brothers.push(bro(`b${i}`));
    for (let i = 0; i < 5; i++) expect(S.assign(s, `b${i}`, { kind: 'squad' }, D).ok).toBe(true);
    expect(S.assign(s, 'b5', { kind: 'squad' }, D)).toEqual({ ok: false, reason: 'squad is full' });
    expect(S.assign(s, 'b0', { kind: 'squad' }, D).ok).toBe(true); // already in
    expect(S.assign(s, 'b5', { kind: 'manager', businessId: 'bbq_stall' }, D).ok).toBe(true);
    expect(S.assign(s, 'b6', { kind: 'manager', businessId: 'bbq_stall' }, D).ok).toBe(false);
    expect(S.assign(s, 'b6', { kind: 'guard', nodeId: 'nowhere' }, D).ok).toBe(false);
    expect(S.assign(s, 'b6', { kind: 'guard', nodeId: D.turf.nodes[0].id }, D).ok).toBe(true);
  });

  it('recruiting is gated by 名声 rank, rolls stats by rank, and costs money × era multiplier', () => {
    const s = newState();
    s.money = 10_000;
    expect(S.recruitableRoles(s, D)).toEqual(['dingMen', 'daShou', 'shenShou']);
    expect(S.recruit(s, 'junShi', new Rng(1), D).ok).toBe(false);
    const r = S.recruit(s, 'daShou', new Rng(1), D);
    expect(r.ok).toBe(true);
    expect(s.money).toBe(10_000 - 250);
    expect(s.brothers[0].loyalty).toBe(50);
    expect(s.brothers[0].baseStats.attack).toBeGreaterThanOrEqual(Math.round(6 * 1.5));
    expect(s.brothers[0].baseStats.attack).toBeLessThanOrEqual(Math.round(10 * 1.5));
    s.fame = 100;
    expect(S.recruitableRoles(s, D)).toContain('junShi');
    expect(S.recruit(s, 'junShi', new Rng(1), D).ok).toBe(true);
    expect(s.brothers.map((b) => b.id)).toEqual(['xd_1', 'xd_2']);
    s.money = 100;
    expect(S.recruit(s, 'daShou', new Rng(1), D)).toEqual({ ok: false, reason: 'not enough money' });
  });
});

describe('hiring cost escalates (S20)', () => {
  it('price = base × era multiplier × 1.4 ^ 小弟 owned, and only cash-hired 小弟 count', () => {
    const s = newState();
    s.money = 1e9;
    const base = S.recruitCost(s, D);
    expect(base).toBe(250);
    S.recruit(s, 'daShou', new Rng(1), D);
    expect(S.recruitCost(s, D)).toBeCloseTo(350);
    S.recruit(s, 'daShou', new Rng(2), D);
    expect(S.recruitCost(s, D)).toBeCloseTo(490);
    s.brothers.push({ ...s.brothers[0], id: 'g1', kind: 'gacha' });
    expect(S.recruitCost(s, D)).toBeCloseTo(490); // a 好烟 recruit does not raise the price
    s.brothers = s.brothers.filter((b) => b.kind !== 'recruit' || b.id !== 'xd_1');
    expect(S.recruitCost(s, D)).toBeCloseTo(350); // price follows how many are still on the roster
  });
});

describe('turf', () => {
  it('nodes are attacked in map order and only in open eras', () => {
    const s = newState();
    const [n1, n2] = D.turf.nodes;
    expect(S.canAttack(s, n2.id, D).ok).toBe(false);
    expect(S.canAttack(s, n1.id, D).ok).toBe(true);
    const era2 = D.turf.nodes.find((n) => D.turf.districts.find((d) => d.id === n.district)!.era === 2)!;
    own(s, era2.index - 1); // clearing the era-1 boss opens era 2
    expect(S.canAttack(s, era2.id, D).ok).toBe(true);
    const noBosses = withData({ turf: { ...D.turf, nodes: D.turf.nodes.map((n) => ({ ...n, eraBoss: false })) } });
    expect(S.canAttack(s, era2.id, noBosses)).toEqual({ ok: false, reason: 'era not open' });
  });

  it('taking a node pays money and 名声, raises heat, opens a slot and adds passive income', () => {
    const s = newState();
    const n1 = D.turf.nodes[0];
    expect(S.takeNode(s, n1.id, D).ok).toBe(true);
    expect(s.money).toBeCloseTo(D.systems.turf.rewardMoneyBase * 1.08);
    expect(s.fame).toBeCloseTo(D.systems.turf.rewardFameBase * 1.08);
    expect(s.heat).toBe(4);
    expect(S.ownedSlots(s, D)).toBe(1);
    expect(S.turfIncomePerSec(s, D)).toBeCloseTo(D.systems.turf.incomePerSecBase * 1.08);
    expect(S.turfFamePerHour(s, D)).toBeCloseTo(D.systems.turf.famePerHourBase * 1.08);
    expect(S.takeNode(s, n1.id, D).ok).toBe(false);
  });

  it('sweep pays a fraction of the first-clear reward', () => {
    const s = newState();
    own(s, 2);
    const n = D.turf.nodes[1];
    const r = S.sweepReward(n, D);
    expect(r.money).toBeCloseTo(S.nodeRewardMoney(n, D) * D.systems.turf.sweepRewardFactor);
    expect(S.grantSweep(s, n.id, D).ok).toBe(true);
    expect(s.money).toBeCloseTo(r.money);
    expect(S.grantSweep(s, D.turf.nodes[5].id, D).ok).toBe(false);
  });

  it('counterattacks: strong guards repel, weak ones leave a pending defense, offline only hits guarded nodes', () => {
    const certain = withData({
      systems: { ...D.systems, turf: { ...D.systems.turf, counterattack: { chancePerHourPerNode: 1, powerFactor: 0.8, maxTrialsPerNode: 1 } } },
    });
    const s = newState();
    own(s, 2);
    const [n1, n2] = D.turf.nodes;
    // offline: n1 unguarded (ignored), n2 guarded by a weak brother -> pending
    s.brothers.push(bro('g', 'daShou'));
    S.assign(s, 'g', { kind: 'guard', nodeId: n2.id }, certain);
    expect(S.resolveCounterattacks(s, 5, new Rng(1), certain, true)).toEqual([`pending:${n2.id}`]);
    expect(s.pendingDefense).toEqual([n2.id]);
    expect(S.turfIncomePerSec(s, certain)).toBeCloseTo(S.nodeIncomePerSec(n1, certain)); // pending node earns nothing
    // a won defense clears it, a lost one loses the node
    expect(S.resolveDefense(s, n2.id, true, certain).ok).toBe(true);
    expect(s.pendingDefense).toEqual([]);
    // strong guard repels
    s.brothers[0].baseStats = { attack: 500, vitality: 500, agility: 500, wisdom: 500 };
    expect(S.resolveCounterattacks(s, 5, new Rng(1), certain, true)).toEqual([`repelled:${n2.id}`]);
    // online: unguarded n1 is attacked too
    const online = S.resolveCounterattacks(s, 5, new Rng(1), certain, false);
    expect(online).toContain(`pending:${n1.id}`);
    expect(S.resolveDefense(s, n1.id, false, certain).ok).toBe(true);
    expect(s.turf[n1.id]).toEqual({ owned: false, cleared: false });
    expect(S.resolveDefense(s, n1.id, false, certain).ok).toBe(false);
  });
});

describe('heat and raids (PLAN > Heat and raids)', () => {
  it('decays slowly, faster with turf guards and patrons', () => {
    const s = newState();
    expect(S.decayPerHour(s, D)).toBe(2);
    own(s, 2);
    s.brothers.push(bro('a'), bro('b'));
    S.assign(s, 'a', { kind: 'guard', nodeId: D.turf.nodes[0].id }, D);
    S.assign(s, 'b', { kind: 'guard', nodeId: D.turf.nodes[1].id }, D);
    expect(S.decayPerHour(s, D)).toBe(2 + 0.5 * 2);
    expect(S.decayPerSec(s, D)).toBeCloseTo(3 / 3600);
  });

  it('bribe: instant cut for ¥100 per point × era multiplier', () => {
    const s = newState();
    s.heat = 30;
    s.money = 1000;
    expect(S.bribe(s, 5, D).ok).toBe(true);
    expect(s.heat).toBe(25);
    expect(s.money).toBe(500);
    expect(S.bribe(s, 100, D).ok).toBe(false); // would cost 2500
    s.money = 1e6;
    S.bribe(s, 100, D);
    expect(s.heat).toBe(0);
    expect(S.bribe(s, 1, D).ok).toBe(false);
  });

  it('raid chance is 0 below 75 and 1 - (1 - 0.2)^h at 75+', () => {
    const s = newState();
    s.heat = 74;
    expect(S.raidChance(s, 1, D)).toBe(0);
    s.heat = 75;
    expect(S.raidChance(s, 1, D)).toBeCloseTo(0.2);
    expect(S.raidChance(s, 3, D)).toBeCloseTo(1 - 0.8 ** 3);
  });

  it('a raid closes one business for 2 hours, only in raid eras', () => {
    const forced = withData({ heat: { ...D.heat, raidChancePerHour: 1 } });
    const s = newState();
    s.heat = 80;
    s.businesses.bbq_stall = { level: 1 };
    s.businesses.pool_hall = { level: 1 };
    expect(S.rollRaid(s, 1, T0, new Rng(1), forced)).toBeNull(); // era 1 has no raids
    s.turf[D.turf.nodes.find((n) => n.eraBoss)!.id] = { owned: true, cleared: true };
    const id = S.rollRaid(s, 1, T0, new Rng(1), forced)!;
    expect(id).toBeTruthy();
    expect(s.heatState.raidClosedUntil[id]).toBe(T0 + 2 * HOUR);
    expect(S.isOpen(s, id, T0 + HOUR)).toBe(false);
    S.refreshClosures(s, T0 + 2 * HOUR, D);
    expect(s.heatState.raidClosedUntil[id]).toBeUndefined();
  });

  it('crackdown at 100 closes several businesses until heat is below 50', () => {
    const s = newState();
    s.turf[D.turf.nodes.find((n) => n.eraBoss)!.id] = { owned: true, cleared: true };
    for (const id of ['bbq_stall', 'pool_hall', 'video_hall', 'repair_shop']) s.businesses[id] = { level: 1 };
    s.heat = 99;
    expect(S.checkCrackdown(s, T0, new Rng(1), D)).toBe(false);
    s.heat = 100;
    expect(S.checkCrackdown(s, T0, new Rng(1), D)).toBe(true);
    expect(s.heatState.crackdownClosed).toHaveLength(2);
    expect(S.openBusinessIds(s, T0)).toHaveLength(2);
    s.heat = 50;
    S.refreshClosures(s, T0, D);
    expect(s.heatState.crackdown).toBe(true); // not yet below 50
    s.heat = 49;
    S.refreshClosures(s, T0, D);
    expect(s.heatState.crackdown).toBe(false);
    expect(S.openBusinessIds(s, T0)).toHaveLength(4);
  });

  it('online tick decays heat', () => {
    const s = newState();
    s.heat = 10;
    S.tickHeat(s, 3600, T0, new Rng(1), D);
    expect(s.heat).toBeCloseTo(8);
  });
});

// Patron entries are story content, so tests use fixtures only.
const FIXTURE_PATRONS: PatronDef[] = [
  {
    id: 'fx_a', name: 'fixture A', minEra: 2,
    benefits: [
      { kind: 'heat_reduction_rate', value: 1.5 },
      { kind: 'discount', value: 0.3, minFavor: 20 },
      { kind: 'raid_warning', minFavor: 50 },
      { kind: 'unlock_business', target: 'ktv', minFavor: 10 },
    ],
    requests: [
      { id: 'send', action: 'timed_favor', favorGain: 10, brothers: 2, hours: 3 },
      { id: 'pay', action: 'pay', favorGain: 15, cost: 100 },
      { id: 'fight', action: 'fight', favorGain: 20, nodeId: 'laochang_street1' },
    ],
  },
  { id: 'fx_b', name: 'fixture B', minEra: 2, benefits: [{ kind: 'discount', value: 0.4 }], requests: [] },
];
const PD = withData({ patrons: FIXTURE_PATRONS });

function era2State(): GameState {
  const s = newState();
  s.turf[D.turf.nodes.find((n) => n.eraBoss)!.id] = { owned: true, cleared: true };
  return s;
}

describe('patrons (fixtures)', () => {
  it('none are available in era 1', () => {
    expect(S.availablePatrons(newState(), PD)).toEqual([]);
    expect(S.availablePatrons(era2State(), PD)).toHaveLength(2);
  });

  it('benefits switch on with 人情 and discount is capped', () => {
    const s = era2State();
    expect(S.patronBenefits(s, PD)).toMatchObject({ heatReductionPerHour: 1.5, discount: 0.4, raidWarning: false });
    s.patrons.fx_a = { favor: 20 };
    expect(S.patronBenefits(s, PD).discount).toBe(0.5); // 0.3 + 0.4 capped at 0.5
    expect(S.patronBenefits(s, PD).unlockedBusinesses).toEqual(['ktv']);
    s.patrons.fx_a = { favor: 50 };
    expect(S.patronBenefits(s, PD).raidWarning).toBe(true);
    expect(S.decayPerHour(s, PD)).toBe(2 + 1.5);
    expect(S.discounted(s, 100, PD)).toBe(50);
  });

  it('timed favor sends 兄弟 away, then pays 人情 and frees them', () => {
    const s = era2State();
    s.brothers.push(bro('a'), bro('b'), bro('c'));
    expect(S.startRequest(s, 'fx_a', 'send', T0, PD, ['a']).ok).toBe(false);
    expect(S.startRequest(s, 'fx_a', 'send', T0, PD, ['a', 'b']).ok).toBe(true);
    expect(s.brothers[0].assignment).toEqual({ kind: 'favor', patronId: 'fx_a' });
    expect(S.startRequest(s, 'fx_a', 'send', T0, PD, ['c', 'c']).ok).toBe(false);
    expect(S.assign(s, 'a', { kind: 'squad' }, PD).ok).toBe(false);
    expect(S.tickPatrons(s, T0 + 2 * HOUR, PD)).toEqual([]);
    expect(S.tickPatrons(s, T0 + 3 * HOUR, PD)).toEqual(['fx_a:send']);
    expect(s.brothers[0].assignment).toEqual({ kind: 'idle' });
    expect(s.patrons.fx_a.favor).toBe(10);
    expect(s.patrons.fx_a.activeRequest).toBeUndefined();
  });

  it('pay request costs era-scaled money; fight request pays once on a win', () => {
    const s = era2State();
    const cost = 100 * D.eras.eras[1].costMultiplier;
    s.money = cost - 1;
    expect(S.startRequest(s, 'fx_a', 'pay', T0, PD).ok).toBe(false);
    s.money = cost;
    expect(S.startRequest(s, 'fx_a', 'pay', T0, PD).ok).toBe(true);
    expect(s.money).toBe(0);
    expect(s.patrons.fx_a.favor).toBe(15);
    expect(S.startRequest(s, 'fx_a', 'fight', T0, PD).ok).toBe(false);
    expect(S.completeFightRequest(s, 'laochang_street1', PD)).toHaveLength(1);
    expect(s.patrons.fx_a.favor).toBe(35);
    expect(S.completeFightRequest(s, 'laochang_street1', PD)).toHaveLength(0);
  });

  it('军师 raise favor gains and favor stays within 0–100', () => {
    const s = era2State();
    s.brothers.push(bro('m', 'junShi'), bro('n', 'junShi'));
    expect(S.favorMultiplier(s, PD)).toBeCloseTo(1.2);
    S.addFavor(s, 'fx_a', 10, PD);
    expect(s.patrons.fx_a.favor).toBeCloseTo(12);
    S.addFavor(s, 'fx_a', 1000, PD);
    expect(s.patrons.fx_a.favor).toBe(100);
    S.addFavor(s, 'fx_a', -1000, PD);
    expect(s.patrons.fx_a.favor).toBe(0);
  });
});

const FIXTURE_EVENTS: RandomEventDef[] = [
  {
    id: 'fx_trouble', title: 't', text: 'x', minEra: 1, weight: 1, requires: { business: true },
    choices: [
      { id: 'pay', text: 'a', effects: [{ kind: 'money', amount: -50 }, { kind: 'heat', amount: -3 }] },
      { id: 'fight', text: 'b', effects: [{ kind: 'heat', amount: 5 }, { kind: 'fame', amount: 2 }, { kind: 'loyalty', amount: 4, target: 'all_brothers' }] },
    ],
  },
  { id: 'fx_late', title: 't', text: 'x', minEra: 2, weight: 5, choices: [{ id: 'ok', text: 'a', effects: [{ kind: 'money', amount: 10, chance: 0 }] }] },
  { id: 'fx_heat', title: 't', text: 'x', minEra: 1, weight: 1, requires: { minHeat: 50, brother: true }, choices: [{ id: 'ok', text: 'a', effects: [] }] },
];
const ED = withData({ events: { events: FIXTURE_EVENTS } });

describe('random events (fixtures)', () => {
  it('eligibility follows era and requirements; an empty event list is fine', () => {
    const s = newState();
    expect(S.pickEvent(s, new Rng(1), { ...D, events: { events: [] } })).toBeNull();
    expect(S.pickEvent(s, new Rng(1), ED)).toBeNull();
    s.businesses.bbq_stall = { level: 1 };
    expect(S.pickEvent(s, new Rng(1), ED)?.id).toBe('fx_trouble');
    expect(S.isEligible(s, FIXTURE_EVENTS[2], ED)).toBe(false);
    s.heat = 60;
    s.brothers.push(bro('a'));
    expect(S.isEligible(s, FIXTURE_EVENTS[2], ED)).toBe(true);
  });

  it('weighted pick favors heavier events', () => {
    const s = era2State();
    s.businesses.bbq_stall = { level: 1 };
    const rng = new Rng(7);
    const counts: Record<string, number> = {};
    for (let i = 0; i < 700; i++) {
      const id = S.pickEvent(s, rng, ED)!.id;
      counts[id] = (counts[id] ?? 0) + 1;
    }
    expect(counts.fx_late).toBeGreaterThan(counts.fx_trouble * 3);
  });

  it('tick spawns one event when due, schedules the next, and respects the active cap', () => {
    const s = newState();
    s.businesses.bbq_stall = { level: 1 };
    const rng = new Rng(2);
    expect(S.tickEvents(s, rng, ED)?.id).toBe('fx_trouble');
    expect(s.events.active).toEqual(['fx_trouble']);
    expect(s.events.nextAtPlaySec).toBeGreaterThanOrEqual(90);
    expect(s.events.nextAtPlaySec).toBeLessThan(240);
    expect(S.tickEvents(s, rng, ED)).toBeNull(); // not due yet
    s.clock.playSeconds = 1000;
    expect(S.tickEvents(s, rng, ED)).toBeNull(); // the only eligible event is already active
  });

  it('choices apply effects: money scaled by era, heat, fame, loyalty, clamped at 0', () => {
    const s = newState();
    s.brothers.push(bro('a'), bro('b'));
    s.money = 30;
    s.heat = 10;
    s.events.active = ['fx_trouble'];
    expect(S.resolveEvent(s, 'fx_trouble', 'nope', new Rng(1), ED).ok).toBe(false);
    expect(S.resolveEvent(s, 'fx_trouble', 'pay', new Rng(1), ED).ok).toBe(true);
    expect(s.money).toBe(0);
    expect(s.heat).toBe(7);
    expect(s.events.active).toEqual([]);
    expect(S.resolveEvent(s, 'fx_trouble', 'pay', new Rng(1), ED).ok).toBe(false);
    s.events.active = ['fx_trouble'];
    S.resolveEvent(s, 'fx_trouble', 'fight', new Rng(1), ED);
    expect(s.heat).toBe(12);
    expect(s.fame).toBe(2);
    expect(s.brothers.map((b) => b.loyalty)).toEqual([54, 54]);
    s.events.active = ['fx_late'];
    s.money = 5;
    S.resolveEvent(s, 'fx_late', 'ok', new Rng(1), ED);
    expect(s.money).toBe(5); // chance 0
  });
});

describe('offline progress with the real systems', () => {
  it('credits businesses and turf at 100%, decays heat, adds passive 名声', () => {
    const s = newState();
    own(s, 1);
    s.businesses.bbq_stall = { level: 5 };
    s.heat = 20;
    const hours = 2;
    const sum = S.applyOfflineProgress(s, T0 + hours * HOUR, D);
    const perSec = 0.5 * 5 * 1.25 + D.systems.turf.incomePerSecBase * 1.08;
    expect(sum.creditedSeconds).toBe(7200);
    expect(sum.moneyEarned).toBeCloseTo(perSec * 7200);
    expect(s.money).toBeCloseTo(perSec * 7200);
    expect(s.heat).toBeCloseTo(20 - 2 * hours);
    expect(sum.heatAfter).toBeCloseTo(16);
    expect(s.fame).toBeCloseTo(D.systems.turf.famePerHourBase * 1.08 * hours);
    expect(s.clock.lastSeenAt).toBe(T0 + hours * HOUR);
  });

  it('clamps to the 8-hour cap read from data, and to 0 for a clock set back', () => {
    const s = newState();
    s.businesses.bbq_stall = { level: 1 };
    const sum = S.applyOfflineProgress(s, T0 + 100 * HOUR, D);
    expect(sum.creditedSeconds).toBe(8 * 3600);
    expect(sum.capped).toBe(true);
    const s2 = newState();
    s2.businesses.bbq_stall = { level: 1 };
    expect(S.applyOfflineProgress(s2, T0 - HOUR, D).moneyEarned).toBe(0);
    const short = withData({ economy: { ...D.economy, offlineCapHours: 1 } });
    const s3 = newState();
    expect(S.applyOfflineProgress(s3, T0 + 5 * HOUR, short).creditedSeconds).toBe(3600);
  });

  it('a raided business loses only its closed hours; a crackdown closes it for the whole window', () => {
    const s = newState();
    s.businesses.bbq_stall = { level: 4 };
    s.heatState.raidClosedUntil.bbq_stall = T0 + HOUR;
    const sum = S.applyOfflineProgress(s, T0 + 2 * HOUR, D);
    expect(sum.moneyEarned).toBeCloseTo(0.5 * 4 * 3600); // 1 of 2 hours
    expect(s.heatState.raidClosedUntil.bbq_stall).toBeUndefined();
    const c = newState();
    c.businesses.bbq_stall = { level: 4 };
    c.heat = 100;
    c.heatState = { crackdown: true, crackdownClosed: ['bbq_stall'], raidClosedUntil: {} };
    const sum2 = S.applyOfflineProgress(c, T0 + 40 * 60_000, D);
    expect(sum2.moneyEarned).toBe(0);
  });

  it('crackdown ends offline once heat has decayed below 50, and patron timers finish', () => {
    const s = era2State();
    s.heat = 70;
    s.heatState = { crackdown: true, crackdownClosed: ['x'], raidClosedUntil: {} };
    s.brothers.push(bro('a'), bro('b'));
    S.startRequest(s, 'fx_a', 'send', T0, PD, ['a', 'b']);
    S.applyOfflineProgress(s, T0 + 4 * HOUR, PD);
    expect(s.heat).toBeCloseTo(70 - 4 * 3.5); // 2 base + 1.5 patron reduction per hour
    expect(s.heatState.crackdown).toBe(true);
    s.clock.lastSeenAt = T0 + 4 * HOUR;
    S.applyOfflineProgress(s, T0 + 8 * HOUR, PD);
    expect(s.heat).toBeLessThan(50);
    expect(s.heatState.crackdown).toBe(false);
    expect(s.brothers[0].assignment).toEqual({ kind: 'idle' });
    expect(s.patrons.fx_a.favor).toBe(10);
  });

  it('guarded nodes get counterattack results in the summary, using the save RNG', () => {
    const certain = withData({
      systems: { ...D.systems, turf: { ...D.systems.turf, counterattack: { chancePerHourPerNode: 1, powerFactor: 0.8, maxTrialsPerNode: 1 } } },
    });
    const s = newState();
    own(s, 1);
    s.brothers.push(bro('g'));
    S.assign(s, 'g', { kind: 'guard', nodeId: D.turf.nodes[0].id }, certain);
    const before = s.rngState;
    const sum = S.applyOfflineProgress(s, T0 + HOUR, certain);
    expect(sum.counterattacks).toHaveLength(1);
    expect(s.rngState).not.toBe(before);
  });
});

describe('save migration v1 -> v2', () => {
  it('adds the new fields and renames the old trinket gear slot', () => {
    const v2 = newState();
    const { items, heatState, pendingDefense, events, ...rest } = v2;
    void items; void heatState; void pendingDefense; void events;
    const v1 = {
      ...rest, version: 1, stats: { totalMoneyEarned: 5, battlesWon: 2 },
      brothers: [{ id: 'old', level: 3, loyalty: 60, assignment: { kind: 'idle' }, gear: { trinket: 'accessory_t1' } }],
    };
    const out = migrate(v1);
    expect(out.version).toBe(SAVE_VERSION);
    expect(out.items).toEqual({});
    expect(out.heatState.crackdown).toBe(false);
    expect(out.stats).toMatchObject({ totalMoneyEarned: 5, battlesWon: 2, recruited: 0 });
    expect(out.brothers[0]).toMatchObject({ id: 'old', level: 3, role: 'daShou', gear: { accessory: { slot: 'accessory', tier: 1, mult: 1 } } });
  });
});
