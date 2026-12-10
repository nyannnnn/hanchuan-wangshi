// S20: jobs, specialties, slots and the weaker cash-hired 小弟.
import { describe, expect, it } from 'vitest';
import { Rng, createInitialState } from '../src/core';
import {
  assign, collectorBonus, defaultData as D, idleBrothers, incomeOf, jobPower, jobSlots, jobTotals, jobValue, levelCapOf, levelUp, offlineCapSeconds,
  plannerEventBonus, recruit, runnerFavor, turfIncomePerSec, decayPerHour, guardPower, startRequest, tickPatrons,
} from '../src/systems';
import type { BrotherState, GameState } from '../src/types';

const T0 = 1_000_000_000_000;
const bro = (id: string, role: string, o: Partial<BrotherState> = {}): BrotherState => ({
  id, kind: 'story', role, baseStats: { attack: 10, vitality: 10, agility: 10, wisdom: 10 }, breakthroughs: [], level: 1, loyalty: 50, assignment: { kind: 'idle' }, gear: {}, ...o,
});
function world(): GameState {
  const s = createInitialState(T0);
  const [n1, n2] = D.turf.nodes;
  s.turf[n1.id] = { owned: true, cleared: true };
  s.turf[n2.id] = { owned: true, cleared: true };
  s.businesses.bbq_stall = { level: 5 };
  return s;
}

describe('cash-hired 小弟', () => {
  it('roll weaker stats than before and stop at level 10 without needing a 突破', () => {
    const s = createInitialState(T0);
    s.money = 1e6;
    recruit(s, 'daShou', new Rng(3), D);
    const b = s.brothers[0];
    const [lo, hi] = D.systems.recruit.rankQuality.nobody;
    expect(b.baseStats.attack).toBeLessThanOrEqual(Math.round(hi * 1.5 * D.systems.recruit.statMult));
    expect(b.baseStats.attack).toBeGreaterThanOrEqual(Math.round(lo * 1.5 * D.systems.recruit.statMult) - 1);
    expect(levelCapOf(b, D)).toBe(10);
    b.level = 10;
    expect(levelUp(s, b.id, D)).toEqual({ ok: false, reason: 'at level cap' });
    expect(levelCapOf({ ...b, kind: 'gacha' }, D)).toBe(D.roles.levelCap);
  });
});

describe('job strength', () => {
  it('specialists beat everyone else; 好烟 recruits beat 小弟; stars help', () => {
    const spec = bro('a', 'zhangFang');
    const off = bro('b', 'daShou');
    expect(jobPower(spec, 'manager', D)).toBeGreaterThan(jobPower(off, 'manager', D));
    expect(jobPower(off, 'manager', D)).toBeCloseTo(D.jobs.offSpecialty);
    const hired = bro('c', 'zhangFang', { kind: 'recruit' });
    const gacha = bro('d', 'zhangFang', { kind: 'gacha', gacha: { recruitId: 'suanpanzhuzi', rarity: 'common', stars: 1 } });
    expect(jobPower(gacha, 'manager', D)).toBeGreaterThan(jobPower(hired, 'manager', D));
    expect(jobPower({ ...gacha, gacha: { recruitId: 'suanpanzhuzi', rarity: 'common', stars: 5 } }, 'manager', D)).toBeGreaterThan(jobPower(gacha, 'manager', D));
    expect(jobValue(spec, 'manager', D)).toBeCloseTo(0.5);
  });
});

describe('slots', () => {
  it('businesses and owned nodes provide the slots; a full place refuses', () => {
    const s = world();
    expect(jobSlots(s, 'manager', D)).toBe(1);
    expect(jobSlots(s, 'guard', D)).toBe(4);
    expect(jobSlots(s, 'collector', D)).toBe(2);
    expect(jobSlots(s, 'planner', D)).toBe(1);
    const n1 = D.turf.nodes[0].id;
    for (const id of ['a', 'b', 'c']) s.brothers.push(bro(id, 'dingMen'));
    expect(assign(s, 'a', { kind: 'guard', nodeId: n1 }, D).ok).toBe(true);
    expect(assign(s, 'b', { kind: 'guard', nodeId: n1 }, D).ok).toBe(true);
    expect(assign(s, 'c', { kind: 'guard', nodeId: n1 }, D)).toEqual({ ok: false, reason: 'no free job slot' });
    s.brothers.push(bro('d', 'daShou'), bro('e', 'daShou'));
    expect(assign(s, 'd', { kind: 'collector', nodeId: n1 }, D).ok).toBe(true);
    expect(assign(s, 'e', { kind: 'collector', nodeId: n1 }, D).ok).toBe(false);
    s.brothers.push(bro('p', 'junShi'), bro('q', 'junShi'));
    expect(assign(s, 'p', { kind: 'planner' }, D).ok).toBe(true);
    expect(assign(s, 'q', { kind: 'planner' }, D).ok).toBe(false);
    expect(jobTotals(s, D)).toEqual({ slots: 1 + 4 + 2 + 1 + 1, filled: 4 });
    expect(idleBrothers(s).map((b) => b.id).sort()).toEqual(['c', 'e', 'q']);
  });
});

describe('what jobs do', () => {
  it('a collector raises turf income, strongest for a 打手', () => {
    const s = world();
    const base = turfIncomePerSec(s, D);
    s.brothers.push(bro('d', 'daShou'));
    assign(s, 'd', { kind: 'collector', nodeId: D.turf.nodes[0].id }, D);
    expect(collectorBonus(s, D.turf.nodes[0].id, D)).toBeCloseTo(0.4);
    expect(turfIncomePerSec(s, D)).toBeGreaterThan(base);
    s.brothers[0].role = 'zhangFang';
    expect(collectorBonus(s, D.turf.nodes[0].id, D)).toBeCloseTo(0.12);
  });
  it('a 胖子 on guard defends more and burns more heat than another role', () => {
    const s = world();
    const n1 = D.turf.nodes[0].id;
    s.brothers.push(bro('t', 'dingMen'));
    assign(s, 't', { kind: 'guard', nodeId: n1 }, D);
    const heat1 = decayPerHour(s, D);
    const def1 = guardPower(s, n1, D);
    s.brothers[0].role = 'daShou';
    expect(decayPerHour(s, D)).toBeLessThan(heat1);
    expect(guardPower(s, n1, D)).toBeLessThan(def1);
  });
  it('a 参谋 on the planning desk raises the offline cap and improves events; a 快刀 shortens and sweetens favors', () => {
    const s = world();
    const cap0 = offlineCapSeconds(D, s);
    s.brothers.push(bro('p', 'junShi'), bro('r', 'shenShou'));
    assign(s, 'p', { kind: 'planner' }, D);
    expect(offlineCapSeconds(D, s)).toBeCloseTo(cap0 + 2 * 3600);
    expect(plannerEventBonus(s, D)).toBeCloseTo(0.15);
    assign(s, 'r', { kind: 'runner' }, D);
    expect(runnerFavor(s, D)).toEqual({ speed: expect.closeTo(0.25), pay: expect.closeTo(0.25) });
  });
  it('favors run shorter and pay more with a runner', () => {
    const patron = D.patrons.find((p) => p.requests.some((r) => r.action === 'timed_favor'))!;
    const req = patron.requests.find((r) => r.action === 'timed_favor')!;
    const run = (withRunner: boolean) => {
      const s = world();
      s.fame = 1e9;
      s.patrons[patron.id] = { favor: 0 };
      const ids = Array.from({ length: req.brothers ?? 1 }, (_, i) => `w${i}`);
      for (const id of ids) s.brothers.push(bro(id, 'daShou'));
      if (withRunner) { s.brothers.push(bro('r', 'shenShou')); assign(s, 'r', { kind: 'runner' }, D); }
      const r = startRequest(s, patron.id, req.id, T0, D, ids);
      if (!r.ok) return null;
      const end = s.patrons[patron.id].timerEndsAt as number;
      tickPatrons(s, end + 1, D);
      return { end: end - T0, favor: s.patrons[patron.id].favor };
    };
    const a = run(false);
    const b = run(true);
    if (a && b) {
      expect(b.end).toBeLessThan(a.end);
      expect(b.favor).toBeGreaterThan(a.favor);
    }
  });
  it('the manager bonus shows up in the business income', () => {
    const s = world();
    const base = incomeOf(s, 'bbq_stall', T0, D);
    s.brothers.push(bro('z', 'zhangFang'));
    assign(s, 'z', { kind: 'manager', businessId: 'bbq_stall' }, D);
    expect(incomeOf(s, 'bbq_stall', T0, D)).toBeCloseTo(base * 1.5);
  });
});
