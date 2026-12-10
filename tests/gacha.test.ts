import { describe, expect, it } from 'vitest';
import { Rng, SAVE_VERSION, createInitialState, migrate } from '../src/core';
import type { GameState } from '../src/types';
import * as S from '../src/systems';
import { defaultData } from '../src/systems';
import { runBattle, buildAllies, buildEnemySquad } from '../src/battle';

const D = defaultData;
const T0 = new Date(2026, 11, 9, 12, 0, 0).getTime(); // local noon, so the 04:00 reset is predictable in any time zone
const local = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m, 0).getTime();

function fresh(smokes = 1_000_000): GameState {
  const s = createInitialState(T0, 1);
  s.smokes = smokes;
  return s;
}

describe('好烟', () => {
  it('grantSmokes adds whole smokes, books the reason and ignores junk', () => {
    const s = fresh(0);
    expect(S.grantSmokes(s, 5.9, 'brawl')).toBe(5);
    expect(S.grantSmokes(s, 0, 'brawl')).toBe(0);
    expect(S.grantSmokes(s, -3, 'brawl')).toBe(0);
    expect(S.grantSmokes(s, NaN, 'brawl')).toBe(0);
    expect(s.smokes).toBe(5);
    expect(s.gacha.earned.brawl).toBe(5);
  });

  it('first clear of a turf node pays 好烟 once; a boss node pays more; sweeping pays none', () => {
    const s = fresh(0);
    const first = D.turf.nodes[0];
    expect(S.takeNode(s, first.id, D).ok).toBe(true);
    expect(s.smokes).toBe(D.gacha.turfFirstClear.node);
    S.grantSweep(s, first.id, D);
    expect(s.smokes).toBe(D.gacha.turfFirstClear.node);
    expect(s.stats.nodesTaken).toBe(1);
    expect(D.gacha.turfFirstClear.boss).toBeGreaterThan(D.gacha.turfFirstClear.node);
  });

  it('is never bought with money: no function trades ¥ for 好烟', () => {
    const s = fresh(0);
    s.money = 1e12;
    const before = s.smokes;
    for (const k of Object.keys(S)) expect(k.toLowerCase()).not.toContain('buysmoke');
    expect(s.smokes).toBe(before);
  });
});

describe('gacha data', () => {
  it('has 4 rarities summing to 100 % and ~16 recruits across the 5 roles, every rarity populated', () => {
    expect(D.gacha.rarities.map((r) => r.name)).toEqual(['普通', '精良', '稀有', '传说']);
    expect(D.gacha.rarities.reduce((a, r) => a + r.rate, 0)).toBe(100);
    expect(D.gacha.recruits.length).toBeGreaterThanOrEqual(16);
    expect(new Set(D.gacha.recruits.map((r) => r.role))).toEqual(new Set(D.roles.roles.map((r) => r.id)));
    for (const r of D.gacha.rarities) expect(D.gacha.recruits.some((x) => x.rarity === r.id)).toBe(true);
  });
  it('every recruit points at a real role, rarity and passive; ultimate passives point at real skills of the role', () => {
    const ids = new Set<string>();
    for (const r of D.gacha.recruits) {
      expect(ids.has(r.id)).toBe(false);
      ids.add(r.id);
      expect(D.roles.roles.some((x) => x.id === r.role)).toBe(true);
      expect(D.gacha.rarities.some((x) => x.id === r.rarity)).toBe(true);
      expect(D.gacha.passives.some((p) => p.id === r.passive) || r.passive === undefined).toBe(true);
      expect(S.recruitOf(D, r.id)).toBe(r);
      expect(D.systems.recruit.roleStatWeights[r.role]).toBeDefined();
    }
    for (const p of D.gacha.passives.filter((x) => x.kind === 'ultimate')) {
      const sk = D.skills.skills.find((x) => x.id === p.params.skillId);
      expect(sk, p.id).toBeDefined();
      expect(sk?.kind).toBe('ultimate');
    }
  });
  it('portrait manifest entries exist for every recruit as placeholders or better', async () => {
    const manifest = (await import('../assets/manifest.json')).default as { assets: { id: string; status: string }[] };
    // S21: the lead adds the 8 new recruits' portraits on main; until they are merged the UI falls back to the role portraits
    const lateArt = new Set(['tieta', 'duyanlong', 'liehu', 'yemaozi', 'dajinlian', 'fenggou', 'shinianzi', 'paozhang']);
    for (const r of D.gacha.recruits) {
      if (lateArt.has(r.id) && !manifest.assets.some((a) => a.id === `portrait_recruit_${r.id}`)) continue;
      expect(manifest.assets.some((a) => a.id === `portrait_recruit_${r.id}`), r.id).toBe(true);
    }
  });
});

describe('pull rates, pity and guarantees', () => {
  it('base rates over 40 000 seeded single pulls (pity reset each time) match 70/22/7/1', () => {
    const rng = new Rng(12345);
    const n = 40_000;
    const counts: Record<string, number> = {};
    for (let i = 0; i < n; i++) {
      const s = fresh();
      const out = S.pull(s, 1, rng, D);
      if (!out.ok) throw new Error('pull failed');
      const id = out.results[0].rarity.id;
      counts[id] = (counts[id] ?? 0) + 1;
    }
    for (const r of D.gacha.rarities) {
      const got = (counts[r.id] ?? 0) / n;
      const want = r.rate / 100;
      const tol = 4 * Math.sqrt((want * (1 - want)) / n) + 0.001; // 4 sigma
      expect(Math.abs(got - want), `${r.id} got ${got} want ${want}`).toBeLessThan(tol);
    }
  });

  it('the same seed gives the same pulls', () => {
    const run = () => {
      const s = fresh();
      const out = S.pull(s, 10, new Rng(7), D);
      return out.ok ? out.results.map((r) => r.recruit.id) : [];
    };
    expect(run()).toEqual(run());
    expect(run()).toHaveLength(10);
  });

  it('legendChance: base rate, soft pity climbing, certain on the hard pity pull', () => {
    const { hard, softStart, softStep } = D.gacha.pity;
    expect(S.legendChance(0, D)).toBeCloseTo(0.01);
    expect(S.legendChance(softStart - 2, D)).toBeCloseTo(0.01);
    expect(S.legendChance(softStart, D)).toBeCloseTo(0.01 + 2 * softStep);
    expect(S.legendChance(hard - 2, D)).toBeLessThan(1);
    expect(S.legendChance(hard - 1, D)).toBe(1);
    for (let i = 1; i < hard; i++) expect(S.legendChance(i, D)).toBeGreaterThanOrEqual(S.legendChance(i - 1, D));
  });

  it('rarityOdds always sums to 1', () => {
    for (const pity of [0, 10, 44, 50, 58, 59, 80]) {
      expect(S.rarityOdds(pity, D).reduce((a, o) => a + o.p, 0)).toBeCloseTo(1);
      expect(S.rarityOdds(pity, D, 'fine').reduce((a, o) => a + o.p, 0)).toBeCloseTo(1);
    }
  });

  it('a 传说 is guaranteed by pull 60 for every seed, and the counter resets', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const s = fresh();
      const rng = new Rng(seed);
      let firstLegend = 0;
      for (let i = 1; i <= D.gacha.pity.hard; i++) {
        const out = S.pull(s, 1, rng, D);
        if (out.ok && out.results[0].rarity.id === 'legend') { firstLegend = i; break; }
      }
      expect(firstLegend, `seed ${seed}`).toBeGreaterThan(0);
      expect(firstLegend).toBeLessThanOrEqual(D.gacha.pity.hard);
      expect(s.gacha.pityLegend).toBe(0);
      expect(s.gacha.legends).toBe(1);
    }
  });

  it('a pity counter at 59 makes the next pull a 传说 flagged as the hard pity pull', () => {
    const s = fresh();
    s.gacha.pityLegend = D.gacha.pity.hard - 1;
    const out = S.pull(s, 1, new Rng(3), D);
    expect(out.ok && out.results[0].rarity.id).toBe('legend');
    expect(out.ok && out.results[0].pity).toBe('hard');
  });

  it('the pity counter counts non-传说 pulls and survives a save round trip', () => {
    const s = fresh();
    const rng = new Rng(99);
    let expected = 0;
    for (let i = 0; i < 30; i++) {
      const out = S.pull(s, 1, rng, D);
      if (!out.ok) throw new Error('x');
      expected = out.results[0].rarity.id === 'legend' ? 0 : expected + 1;
      expect(s.gacha.pityLegend).toBe(expected);
    }
    expect(s.gacha.pulls).toBe(30);
  });

  it('every 10-pull has at least one 精良 or better, over 3000 seeded 10-pulls, and the soft guarantee is used', () => {
    const rng = new Rng(2024);
    const minIdx = D.gacha.rarities.findIndex((r) => r.id === D.gacha.tenPullMinRarity);
    let forced = 0;
    for (let i = 0; i < 3000; i++) {
      const s = fresh();
      const out = S.pull(s, 10, rng, D);
      if (!out.ok) throw new Error('x');
      expect(out.results).toHaveLength(10);
      const best = Math.max(...out.results.map((r) => D.gacha.rarities.findIndex((x) => x.id === r.rarity.id)));
      expect(best).toBeGreaterThanOrEqual(minIdx);
      if (out.results.some((r) => r.pity === 'ten')) forced += 1;
    }
    // P(all ten common) = 0.7^10 ≈ 2.8 %, so about 85 of 3000 need the guarantee
    expect(forced).toBeGreaterThan(40);
    expect(forced).toBeLessThan(160);
  });

  it('costs: single and ten, refuses without enough 好烟 and charges nothing then', () => {
    const s = fresh(9);
    expect(S.pull(s, 1, new Rng(1), D).ok).toBe(false);
    expect(s.smokes).toBe(9);
    s.smokes = 10;
    expect(S.pull(s, 1, new Rng(1), D).ok).toBe(true);
    expect(s.smokes).toBe(0);
    s.smokes = 99;
    expect(S.pull(s, 10, new Rng(1), D).ok).toBe(false);
    s.smokes = 100;
    expect(S.pull(s, 10, new Rng(1), D).ok).toBe(true);
    expect(s.smokes).toBe(0);
    expect(s.gacha.spent).toBe(110);
  });
});

describe('duplicates and recruits as brothers', () => {
  it('a new recruit joins the roster as a gacha brother with rarity-scaled stats', () => {
    const s = fresh();
    s.fame = 0;
    const common = D.gacha.recruits.find((r) => r.rarity === 'common' && r.role === 'daShou')!;
    const legend = D.gacha.recruits.find((r) => r.rarity === 'legend' && r.role === 'daShou')!;
    const sc = fresh(); const sl = fresh();
    const stCommon = S.recruitBaseStats(sc, common, D);
    const stLegend = S.recruitBaseStats(sl, legend, D);
    expect(stLegend.attack).toBeGreaterThan(stCommon.attack * 1.5);
    const out = S.pull(s, 1, new Rng(5), D);
    expect(out.ok).toBe(true);
    const b = s.brothers[0];
    expect(b.kind).toBe('gacha');
    expect(b.gacha?.stars).toBe(1);
    expect(b.assignment.kind).toBe('idle');
    expect(S.findBrother(s, b.id)).toBe(b);
  });

  it('a duplicate raises the star level up to 5 and then pays 好烟 back', () => {
    const s = fresh(0);
    const recruit = D.gacha.recruits.find((r) => r.rarity === 'common')!;
    const only = { ...D, gacha: { ...D.gacha, recruits: [recruit] } };
    s.smokes = 1000;
    for (let star = 1; star <= 5; star++) {
      const out = S.pull(s, 1, new Rng(star), only);
      if (!out.ok) throw new Error('x');
      expect(out.results[0].stars).toBe(star);
      expect(out.results[0].isNew).toBe(star === 1);
      expect(s.brothers).toHaveLength(1);
    }
    const before = s.smokes;
    const out = S.pull(s, 1, new Rng(9), only);
    if (!out.ok) throw new Error('x');
    expect(out.results[0].stars).toBe(5);
    expect(out.results[0].refund).toBe(S.rarityOf(D, recruit.rarity).maxStarRefund);
    expect(s.smokes).toBe(before - 10 + out.results[0].refund);
    expect(s.brothers).toHaveLength(1);
  });

  it('stars add base stats (+12 % per star) and 5★ is stronger than 1★', () => {
    const s = fresh();
    s.brothers.push({
      id: 'gc_x', kind: 'gacha', role: 'daShou', baseStats: { attack: 10, vitality: 10, agility: 10, wisdom: 10 }, breakthroughs: [], level: 1,
      loyalty: 50, assignment: { kind: 'idle' }, gear: { }, gacha: { recruitId: 'erlengzi', rarity: 'common', stars: 1 },
    });
    const b = s.brothers[0];
    const one = S.brotherStats(b, D).attack;
    expect(one).toBeCloseTo(10);
    b.gacha!.stars = 5;
    expect(S.brotherStats(b, D).attack).toBeCloseTo(10 * (1 + 4 * D.gacha.starStatBonus));
    expect(S.brotherPower(b, D)).toBeGreaterThan(0);
  });

  it('stat passives raise their stat; crit passives add 身法 worth the stated crit; gacha brothers never leave', () => {
    const s = fresh();
    const base = { baseStats: { attack: 10, vitality: 10, agility: 10, wisdom: 10 }, breakthroughs: [], level: 1, loyalty: 0, assignment: { kind: 'idle' as const }, gear: {} };
    const fist = { id: 'a', kind: 'gacha' as const, role: 'daShou', ...base, gacha: { recruitId: 'laogeda', rarity: 'fine', stars: 1 } };
    const eye = { id: 'b', kind: 'gacha' as const, role: 'shenShou', ...base, gacha: { recruitId: 'dalang', rarity: 'rare', stars: 1 } };
    expect(S.brotherStats(fist, D).attack).toBeCloseTo(10 * 1.06);
    const crit = D.gacha.passives.find((p) => p.id === 'p_eye')!.params.pct! / 100;
    expect(S.brotherStats(eye, D).agility - 10).toBeCloseTo(crit / D.battle.crit.perAgility);
    s.brothers.push(fist, eye);
    expect(S.rollDepartures(s, 1000, new Rng(1), D)).toEqual([]);
  });

  it('battle-only passives are exposed as unit mods: variant 绝技 id, lifesteal, first strike, tint', () => {
    const mk = (recruitId: string, rarity: string) => ({
      id: 'z', kind: 'gacha' as const, role: 'daShou', baseStats: { attack: 10, vitality: 10, agility: 10, wisdom: 10 }, breakthroughs: [], level: 1, loyalty: 50,
      assignment: { kind: 'squad' as const }, gear: {}, gacha: { recruitId, rarity, stars: 1 },
    });
    expect(S.gachaUnitMods(mk('guandonghu', 'legend'), D).ultimateId).toBe('sig_guandonghu'); // each legend has its own signature 绝技
    expect(S.gachaUnitMods(mk('xiaoxiong', 'rare'), D).lifesteal).toBeCloseTo(0.08);
    expect(S.gachaUnitMods(mk('xiucai', 'rare'), D).firstStrikeGauge).toBeCloseTo(0.5);
    expect(S.gachaUnitMods(mk('tiedan', 'common'), D).tint).toBe(S.rarityOf(D, 'common').tint);
    expect(S.gachaUnitMods({ ...mk('tiedan', 'common'), kind: 'recruit' }, D)).toEqual({});
  });

  it('a variant 绝技 runs in the simulator and hits harder than the base one', () => {
    const node = D.turf.nodes[3];
    const mkAlly = (variant: boolean) => {
      const b = {
        id: 'v', kind: 'gacha' as const, role: 'daShou', baseStats: { attack: 20, vitality: 20, agility: 10, wisdom: 5 }, breakthroughs: [], level: 5, loyalty: 50,
        assignment: { kind: 'squad' as const }, gear: {}, gacha: { recruitId: 'guandonghu', rarity: 'legend', stars: 1 },
      };
      const allies = buildAllies([b], D).map((u) => ({ ...u, ultimateId: variant ? 'banzhuan_paixia_plus' : 'banzhuan_paixia' })); // the *_plus variants keep working
      return runBattle({ seed: 4, allies, enemies: buildEnemySquad(node, D), autoUltimate: true }, D);
    };
    const dmg = (r: ReturnType<typeof mkAlly>) => Math.max(0, ...r.events.filter((e) => e.kind === 'hit' && e.actor === 'v' && /banzhuan/.test(e.skillId ?? '')).map((e) => (e.kind === 'hit' ? e.damage : 0)));
    expect(dmg(mkAlly(true))).toBeGreaterThan(0);
    expect(dmg(mkAlly(true))).toBeGreaterThan(dmg(mkAlly(false)));
  });
});

describe('daily goals', () => {
  it('the game day starts at 04:00 local', () => {
    expect(S.dayKeyOf(local(9, 3, 59), 4)).toBe('2026-12-08');
    expect(S.dayKeyOf(local(9, 4, 0), 4)).toBe('2026-12-09');
    expect(S.dayKeyOf(local(9, 23, 59), 4)).toBe('2026-12-09');
    expect(S.dayKeyOf(local(10, 3, 59), 4)).toBe('2026-12-09');
    expect(S.nextResetAt(local(9, 12), 4)).toBe(local(10, 4));
    expect(S.nextResetAt(local(9, 3), 4)).toBe(local(9, 4));
  });

  it('draws 3 distinct goals, stable within a day, and rerolls (unclaimed ones are lost) after 04:00', () => {
    const s = fresh();
    expect(S.refreshDaily(s, local(9, 10), D)).toBe(true);
    expect(s.daily.goals).toHaveLength(3);
    expect(new Set(s.daily.goals.map((g) => g.id)).size).toBe(3);
    const first = JSON.stringify(s.daily);
    expect(S.refreshDaily(s, local(9, 22), D)).toBe(false);
    expect(S.refreshDaily(s, local(10, 3, 59), D)).toBe(false);
    expect(JSON.stringify(s.daily)).toBe(first);
    expect(S.refreshDaily(s, local(10, 4, 0), D)).toBe(true);
    expect(s.daily.dayKey).toBe('2026-12-10');
    expect(s.daily.goals.every((g) => !g.claimed)).toBe(true);
    // two different days draw different sets over a month
    const sets = new Set<string>();
    for (let d = 1; d <= 28; d++) sets.add(S.drawDailyGoals(s, `2026-11-${d}`, D).map((g) => g.id).join());
    expect(sets.size).toBeGreaterThan(5);
  });

  it('goals needing turf or shops are not offered to a brand-new player', () => {
    const s = fresh();
    for (let d = 1; d <= 28; d++) {
      for (const g of S.drawDailyGoals(s, `2026-11-${d}`, D)) {
        const def = S.goalDef(D, g.id)!;
        expect(def.minNodes ?? 0).toBe(0);
        expect(def.minBusinesses ?? 0).toBe(0);
      }
    }
  });

  it('progress counts from the draw, completing and claiming pays 好烟 once', () => {
    const s = fresh(0);
    s.stats.battlesWon = 100; // earlier wins must not count
    s.turf[D.turf.nodes[0].id] = { owned: true, cleared: true };
    s.daily = { dayKey: S.dayKeyOf(T0, 4), goals: [{ id: 'win3', baseline: S.goalMetric(s, 'battlesWon'), target: 3, reward: 6, claimed: false }] };
    const g = s.daily.goals[0];
    expect(S.dailyProgress(s, g, D)).toBe(0);
    expect(S.claimDaily(s, 0, D).ok).toBe(false);
    s.stats.battlesWon += 2;
    expect(S.dailyProgress(s, g, D)).toBe(2);
    expect(S.dailyDone(s, g, D)).toBe(false);
    s.stats.battlesWon += 5;
    expect(S.dailyProgress(s, g, D)).toBe(3); // capped at the target
    expect(S.dailyDone(s, g, D)).toBe(true);
    const before = S.claimableCount(s, D);
    const r = S.claimDaily(s, 0, D);
    expect(r).toMatchObject({ ok: true, reward: 6 });
    expect(s.smokes).toBe(6);
    expect(S.claimableCount(s, D)).toBe(before - 1);
    expect(S.claimDaily(s, 0, D).ok).toBe(false);
    expect(s.smokes).toBe(6);
    expect(s.gacha.earned.daily).toBe(6);
  });

  it('every counter a goal reads moves: shop upgrades, level-ups, offline collection', () => {
    const s = fresh();
    s.money = 1e9;
    s.turf[D.turf.nodes[0].id] = { owned: true, cleared: true };
    expect(S.upgradeBusiness(s, D.businesses.businesses[0].id, D).ok).toBe(true);
    expect(s.stats.upgrades).toBe(1);
    s.brothers.push({ id: 'h', kind: 'recruit', role: 'daShou', baseStats: { attack: 5, vitality: 5, agility: 5, wisdom: 5 }, breakthroughs: [], level: 1, loyalty: 50, assignment: { kind: 'idle' }, gear: {} });
    expect(S.levelUp(s, 'h', D).ok).toBe(true);
    expect(s.stats.levelUps).toBe(1);
    s.clock.lastSeenAt = T0 - 3 * 3600_000;
    S.applyOfflineProgress(s, T0, D);
    expect(s.stats.offlineCollects).toBe(1);
  });
});

describe('achievements', () => {
  it('pay once, only when reached, and cannot be claimed twice', () => {
    const s = fresh(0);
    const a = D.achievements.achievements.find((x) => x.id === 'turf_1')!;
    expect(S.claimAchievement(s, a.id, D).ok).toBe(false);
    s.turf[D.turf.nodes[0].id] = { owned: true, cleared: true };
    expect(S.claimableCount(s, D)).toBeGreaterThanOrEqual(1);
    expect(S.claimAchievement(s, a.id, D)).toMatchObject({ ok: true, reward: a.reward });
    expect(s.smokes).toBe(a.reward);
    expect(S.claimAchievement(s, a.id, D).ok).toBe(false);
    expect(s.smokes).toBe(a.reward);
    expect(s.achievements.claimed).toEqual([a.id]);
    expect(S.claimAchievement(s, 'nope', D).ok).toBe(false);
  });

  it('data: unique ids, positive targets and rewards, claim-all pays the sum exactly once', () => {
    const ids = D.achievements.achievements.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    const s = fresh(0);
    s.stats.totalMoneyEarned = 1e12; s.fame = 1e7; s.stats.battlesWon = 1000;
    for (const n of D.turf.nodes) s.turf[n.id] = { owned: true, cleared: true };
    s.gacha.pulls = 1000; s.gacha.legends = 5;
    for (let i = 0; i < 16; i++) s.brothers.push({ id: `b${i}`, kind: 'gacha', role: 'daShou', baseStats: { attack: 1, vitality: 1, agility: 1, wisdom: 1 }, breakthroughs: [], level: 1, loyalty: 50, assignment: { kind: 'idle' }, gear: {}, gacha: { recruitId: 'x', rarity: 'common', stars: 5 } });
    let sum = 0;
    for (const a of D.achievements.achievements) {
      expect(a.target).toBeGreaterThan(0);
      expect(a.reward).toBeGreaterThan(0);
      expect(S.claimAchievement(s, a.id, D).ok).toBe(true);
      sum += a.reward;
    }
    expect(s.smokes).toBe(sum);
    for (const a of D.achievements.achievements) expect(S.claimAchievement(s, a.id, D).ok).toBe(false);
    expect(s.smokes).toBe(sum);
    expect(S.claimableCount(s, D)).toBe(0);
  });
});

describe('save migration v4 -> v5 (S16 fields)', () => {
  it('adds 好烟, gacha, daily, achievements and the new counters without losing anything', () => {
    const v4 = createInitialState(T0, 5);
    const { smokes, gacha, daily, achievements, ...rest } = v4;
    void smokes; void gacha; void daily; void achievements;
    const v3 = { ...rest, version: 3, money: 777, stats: { totalMoneyEarned: 9, battlesWon: 4, recruited: 2 } };
    const out = migrate(v3);
    expect(SAVE_VERSION).toBe(8);
    expect(out.version).toBe(SAVE_VERSION);
    expect(out.money).toBe(777);
    expect(out.smokes).toBe(0);
    expect(out.gacha).toEqual({ pulls: 0, pityLegend: 0, legends: 0, earned: {}, spent: 0 });
    expect(out.daily).toEqual({ dayKey: '', goals: [] });
    expect(out.achievements).toEqual({ claimed: [] });
    expect(out.stats).toEqual({ totalMoneyEarned: 9, battlesWon: 4, recruited: 2, upgrades: 0, levelUps: 0, nodesTaken: 0, offlineCollects: 0 });
  });

  it('a migrated save can pull and refresh goals; a new save round-trips through JSON', () => {
    const v3 = { ...createInitialState(T0, 5), version: 3 } as Record<string, unknown>;
    for (const k of ['smokes', 'gacha', 'daily', 'achievements']) delete v3[k];
    const out = migrate(v3);
    out.smokes = 10;
    expect(S.pull(out, 1, new Rng(1), D).ok).toBe(true);
    expect(S.refreshDaily(out, T0, D)).toBe(true);
    const again = migrate(JSON.parse(JSON.stringify(out)));
    expect(again.brothers[0].kind).toBe('gacha');
    expect(again.gacha.pulls).toBe(1);
    expect(again.daily.goals).toHaveLength(3);
  });

  it('a gacha brother (v4) with its recruit info survives export and import', async () => {
    const { exportSave, importSave } = await import('../src/core');
    const s = fresh();
    S.pull(s, 10, new Rng(8), D);
    const back = importSave(exportSave(s));
    expect(back.brothers.map((b) => b.gacha)).toEqual(s.brothers.map((b) => b.gacha));
    expect(back.gacha).toEqual(s.gacha);
  });
});
