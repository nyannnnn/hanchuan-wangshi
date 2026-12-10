// S20: three 绝技 per role, picked in the character view, and the new deterministic effect kinds in the simulator.
import { describe, expect, it } from 'vitest';
import { createInitialState } from '../src/core';
import { defaultData as D, chooseUlt, signatureUlt, ultimateOf, ultOptions, ultsOf, unlockedUlts } from '../src/systems';
import { Battle, buildAllies, type BattleEvent, type BattleUnit } from '../src/battle';
import type { BrotherState, Stats } from '../src/types';

const st = (a: number, v: number, g: number, w: number): Stats => ({ attack: a, vitality: v, agility: g, wisdom: w });
function unit(side: 'ally' | 'enemy', role: string, o: Partial<BattleUnit> = {}): BattleUnit {
  return { id: `${side[0]}${Math.random().toString(36).slice(2, 6)}`, name: role, side, role, row: 'front', slot: 0, level: 1, stats: st(50, 200, 50, 50), ...o } as BattleUnit;
}
const brother = (role: string, o: Partial<BrotherState> = {}): BrotherState => ({
  id: 'b', kind: 'recruit', role, baseStats: st(10, 10, 10, 10), breakthroughs: [], level: 1, loyalty: 50, assignment: { kind: 'squad' }, gear: {}, ...o,
});

/** Runs a battle where `caster` fires the named 绝技 as soon as it is ready, against `foes`. */
function cast(role: string, skillId: string, foes: BattleUnit[], allies: BattleUnit[] = [], seed = 5, caster: Partial<BattleUnit> = {}): { b: Battle; events: BattleEvent[]; from: number } {
  const c = unit('ally', role, { id: 'hero', ultimateId: skillId, stats: st(80, 5000, 60, 40), ...caster });
  const b = new Battle({ seed, allies: [c, ...allies], enemies: foes }, D);
  while (!b.status('hero')!.ready && !b.over && b.time < 120) b.step();
  const from = b.events.length;
  expect(b.fireUltimate('hero')).toBe(true);
  for (let i = 0; i < 80 && !b.over; i++) b.step();
  return { b, events: b.events.slice(from), from };
}
const dummy = (o: Partial<BattleUnit> = {}) => unit('enemy', 'zhangFang', { stats: st(1, 3000, 1, 1), ...o });
const hitsOf = (ev: BattleEvent[], skill: string) => ev.filter((e): e is Extract<BattleEvent, { kind: 'hit' }> => e.kind === 'hit' && e.skillId === skill);

describe('绝技 choice', () => {
  it('each role has three; the 2nd opens at level 8 and the 3rd after the first 突破', () => {
    for (const r of D.roles.roles) expect(ultsOf(r.id, D)).toHaveLength(3);
    const b = brother('daShou');
    expect(unlockedUlts(b, D)).toEqual(['banzhuan_paixia']);
    b.level = 8;
    expect(unlockedUlts(b, D)).toEqual(['banzhuan_paixia', 'guanzi_jianhong']);
    b.level = 10; b.breakthroughs.push(10);
    expect(unlockedUlts(b, D)).toHaveLength(3);
  });
  it('chooseUlt only takes unlocked skills, and the choice reaches the battle unit', () => {
    const s = createInitialState(1);
    const b = brother('daShou', { level: 8 });
    s.brothers.push(b);
    expect(chooseUlt(s, 'b', 'tuqiang_hongtian', D).ok).toBe(false);
    expect(chooseUlt(s, 'b', 'guanzi_jianhong', D).ok).toBe(true);
    expect(ultimateOf(b, D)).toBe('guanzi_jianhong');
    expect(buildAllies([b], D)[0].ultimateId).toBe('guanzi_jianhong');
    b.level = 1; // no longer unlocked: falls back to the role default
    expect(ultimateOf(b, D)).toBe('banzhuan_paixia');
  });
  it('signature recruits default to their signature 绝技 and can also pick the role ones they have unlocked', () => {
    const g = brother('shenShou', { kind: 'gacha', gacha: { recruitId: 'guosanfeng', rarity: 'legend', stars: 1 } });
    expect(signatureUlt(g, D)).toBe('sig_guosanfeng');
    expect(ultimateOf(g, D)).toBe('sig_guosanfeng');
    const opts = ultOptions(g, D);
    expect(opts[0]).toMatchObject({ id: 'sig_guosanfeng', open: true, signature: true });
    expect(opts.slice(1).map((o) => o.id)).toEqual(ultsOf('shenShou', D));
    const s = createInitialState(1);
    s.brothers.push(g);
    expect(chooseUlt(s, 'b', ultsOf('shenShou', D)[0], D).ok).toBe(true);
    expect(ultimateOf(g, D)).toBe(ultsOf('shenShou', D)[0]);
    expect(chooseUlt(s, 'b', ultsOf('shenShou', D)[2], D).ok).toBe(false); // 3rd still needs the first 突破
    expect(chooseUlt(s, 'b', 'sig_guosanfeng', D).ok).toBe(true);
  });
  it('a passive variant replaces the base 绝技 it upgrades in the options', () => {
    const v = D.gacha.recruits.find((r) => !r.signature && D.gacha.passives.find((p) => p.id === r.passive)?.kind === 'ultimate');
    if (!v) return;
    const g = brother(v.role, { kind: 'gacha', gacha: { recruitId: v.id, rarity: v.rarity, stars: 1 } });
    const sig = signatureUlt(g, D)!;
    const base = D.skills.skills.find((s) => s.id === sig)?.variantOf;
    expect(ultOptions(g, D).map((o) => o.id)).not.toContain(base);
  });
  it('every 绝技 of every role and legend runs in the simulator without throwing', () => {
    const ids = [...D.roles.roles.flatMap((r) => r.ultimates), 'sig_guandonghu', 'sig_guosanfeng', 'sig_tiesuanpan', ...D.gacha.recruits.map((r) => r.signature ?? '').filter(Boolean), ...D.skills.skills.filter((s) => s.id.startsWith('sig_')).map((s) => s.id)];
    for (const id of ids) {
      const role = D.skills.skills.find((s) => s.id === id)!.role;
      const foes = [dummy({ row: 'front', slot: 0 }), dummy({ row: 'back', slot: 0, stats: st(30, 800, 1, 1) })];
      const { events } = cast(role, id, foes, [unit('ally', 'dingMen', { row: 'back', slot: 0 })]);
      expect(events.some((e) => e.kind === 'skill' && e.skillId === id && e.ultimate), id).toBe(true);
    }
  });
});

describe('new 绝技 kinds', () => {
  it('aoe_damage hits every enemy at once, stuns and pushes the front row', () => {
    const foes = [dummy({ row: 'front', slot: 0 }), dummy({ row: 'front', slot: 1 }), dummy({ row: 'back', slot: 0 })];
    const { events } = cast('dingMen', 'paishan_daohai', foes);
    const hits = hitsOf(events, 'paishan_daohai');
    expect(hits).toHaveLength(2); // front row only
    expect(hits.every((h) => h.aoe)).toBe(true);
    expect(events.some((e) => e.kind === 'effect' && e.effect === 'stun' && e.targets.length === 2)).toBe(true);
  });
  it('a back-row 绝技 falls back to the whole squad when that row is empty', () => {
    const { events } = cast('shenShou', 'feidao_yu', [dummy({ row: 'front', slot: 0 })]);
    expect(hitsOf(events, 'feidao_yu')).toHaveLength(1);
  });
  it('bleed deals damage over time and stops at the end of its duration', () => {
    const foe = dummy({ id: 'foe', stats: st(1, 4000, 1, 1) });
    const { events } = cast('daShou', 'guanzi_jianhong', [foe]);
    const ticks = events.filter((e) => e.kind === 'tick' && e.source === 'bleed');
    expect(ticks.length).toBeGreaterThanOrEqual(8);
    expect(ticks.length).toBeLessThanOrEqual(11);
  });
  it('execute hits much harder on a weakened target', () => {
    const run = (hpShare: number) => {
      const foe = dummy({ id: 'foe', stats: st(1, 3000, 0, 1) });
      const c = unit('ally', 'shenShou', { id: 'hero', ultimateId: 'duanhun_yiqiang', stats: st(80, 5000, 60, 40) });
      const b = new Battle({ seed: 9, allies: [c], enemies: [foe] }, D);
      (b as unknown as { fighters: { def: BattleUnit; hp: number; maxHp: number }[] }).fighters.find((f) => f.def.id === 'foe')!.hp *= hpShare;
      while (!b.status('hero')!.ready && b.time < 120) b.step();
      const from = b.events.length;
      b.fireUltimate('hero');
      b.step();
      return hitsOf(b.events.slice(from), 'duanhun_yiqiang').find((h) => !h.crit)?.damage ?? hitsOf(b.events.slice(from), 'duanhun_yiqiang')[0].damage / 1.5;
    };
    expect(run(0.3)).toBeGreaterThan(run(1) * 1.5);
  });
  it('bounty marks the strongest enemy: it takes more damage, allies focus it, and killing it refunds energy', () => {
    const weak = dummy({ id: 'weak', stats: st(5, 3000, 1, 1) });
    const strong = dummy({ id: 'strong', stats: st(90, 3000, 1, 1) });
    const { events } = cast('zhangFang', 'zhongjin_xuanshang', [weak, strong], [unit('ally', 'daShou', { id: 'bruiser', stats: st(100, 5000, 40, 10) })]);
    const mark = events.find((e) => e.kind === 'effect' && e.effect === 'mark_target');
    expect(mark && mark.kind === 'effect' && mark.targets).toEqual(['strong']);
    const later = events.filter((e): e is Extract<BattleEvent, { kind: 'hit' }> => e.kind === 'hit' && e.actor === 'bruiser' && !e.skillId);
    expect(later.length).toBeGreaterThan(2);
    expect(later.slice(0, 3).every((h) => h.target === 'strong' && h.marked)).toBe(true);
    // coin rain hits all
    expect(new Set(hitsOf(events, 'zhongjin_xuanshang').map((h) => h.target))).toEqual(new Set(['weak', 'strong']));
  });
  it('killing the marked enemy refunds energy to the team', () => {
    const strong = dummy({ id: 'strong', stats: st(90, 1, 1, 1), level: 1 }); // dies to the coin rain itself
    const c = unit('ally', 'zhangFang', { id: 'hero', ultimateId: 'zhongjin_xuanshang', stats: st(80, 5000, 60, 40) });
    const b = new Battle({ seed: 5, allies: [c], enemies: [strong, dummy({ id: 'other' })] }, D);
    const hero = (b as unknown as { fighters: { def: BattleUnit; energy: number; ready: boolean }[] }).fighters.find((f) => f.def.id === 'hero')!;
    hero.energy = 100; hero.ready = true; // fire at once, before a basic attack can finish the weak one
    expect(b.fireUltimate('hero')).toBe(true);
    const events = b.events;
    expect(events.some((e) => e.kind === 'effect' && e.effect === 'mark_kill')).toBe(true);
  });
  it('plan_allies: attack and gauge speed up, and the next hit of every ally is a crit', () => {
    const ally = unit('ally', 'daShou', { id: 'a2', stats: st(100, 5000, 0, 10) });
    const { events } = cast('junShi', 'yunchou_weiwo', [dummy({ stats: st(0, 100000, 0, 0) })], [ally], 3);
    const first = events.find((e): e is Extract<BattleEvent, { kind: 'hit' }> => e.kind === 'hit' && e.actor === 'a2');
    expect(first?.crit).toBe(true);
    const second = events.filter((e): e is Extract<BattleEvent, { kind: 'hit' }> => e.kind === 'hit' && e.actor === 'a2')[1];
    expect(second?.crit).toBe(false); // agility 0: only the first was guaranteed
  });
  it('heal_allies heals the team and cleanses', () => {
    const ally = unit('ally', 'daShou', { id: 'a2', stats: st(10, 100, 1, 1) });
    const c = unit('ally', 'zhangFang', { id: 'hero', ultimateId: 'fenhong', stats: st(10, 100, 60, 40) });
    const b = new Battle({ seed: 2, allies: [c, ally], enemies: [dummy({ stats: st(150, 100000, 5, 1) })] }, D);
    while (!b.status('hero')!.ready && !b.over && b.time < 120) b.step();
    const before = b.status('a2')!.hp;
    b.fireUltimate('hero');
    const heals = b.events.filter((e) => e.kind === 'heal');
    expect(heals.length).toBe(2);
    expect(b.status('a2')!.hp).toBeGreaterThanOrEqual(before);
  });
  it('energy_drain empties enemy bars and feeds the team', () => {
    const foe = dummy({ id: 'foe', stats: st(50, 100000, 80, 1), startEnergy: 80 });
    const { events } = cast('junShi', 'mihun_zhen', [foe], [unit('ally', 'daShou', { id: 'a2' })]);
    expect(events.some((e) => e.kind === 'energy' && e.unit === 'foe')).toBe(true);
    expect(events.some((e) => e.kind === 'effect' && e.effect === 'slow_gauge')).toBe(true);
  });
  it('counter_stance reduces damage taken and reflects part of it', () => {
    const attacker = dummy({ id: 'foe', stats: st(200, 100000, 80, 1) });
    const { events } = cast('dingMen', 'tieshan_fanzhen', [attacker]);
    expect(events.some((e) => e.kind === 'tick' && e.source === 'counter')).toBe(true);
  });
  it('guns charge slower: the energy bar fills at 1/charge of the standard rate', () => {
    const gain = (ult: string) => {
      const c = unit('ally', 'daShou', { id: 'hero', ultimateId: ult, stats: st(1, 5000, 50, 1) });
      const b = new Battle({ seed: 1, allies: [c], enemies: [dummy({ stats: st(1, 100000, 0, 1) })] }, D);
      for (let i = 0; i < 100 && b.status('hero')!.energy === 0; i++) b.step();
      return b.status('hero')!.energy;
    };
    expect(gain('tuqiang_hongtian')).toBeCloseTo(gain('banzhuan_paixia') / 1.6, 1);
  });
});
