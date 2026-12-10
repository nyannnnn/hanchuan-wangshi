// S21: eight new gacha recruits (4 legend, 4 rare) with their own signature 绝技, and the sim kinds behind them.
import { describe, expect, it } from 'vitest';
import { defaultData as D, gachaUnitMods, lookForBrother, signatureUlt, ultimateOf } from '../src/systems';
import { Battle, type BattleEvent, type BattleUnit } from '../src/battle';
import type { BrotherState, Stats } from '../src/types';

const NEW = ['tieta', 'duyanlong', 'liehu', 'yemaozi', 'dajinlian', 'fenggou', 'shinianzi', 'paozhang'];
const st = (a: number, v: number, g: number, w: number): Stats => ({ attack: a, vitality: v, agility: g, wisdom: w });
function unit(side: 'ally' | 'enemy', role: string, o: Partial<BattleUnit> = {}): BattleUnit {
  return { id: `${side[0]}${Math.random().toString(36).slice(2, 6)}`, name: role, side, role, row: 'front', slot: 0, level: 1, stats: st(50, 200, 50, 50), ...o } as BattleUnit;
}
function cast(skillId: string, foes: BattleUnit[], allies: BattleUnit[] = [], role = 'daShou'): { b: Battle; events: BattleEvent[] } {
  const c = unit('ally', role, { id: 'hero', ultimateId: skillId, stats: st(80, 5000, 60, 40) });
  const b = new Battle({ seed: 5, allies: [c, ...allies], enemies: foes }, D);
  while (!b.status('hero')!.ready && !b.over && b.time < 200) b.step();
  const from = b.events.length;
  expect(b.fireUltimate('hero')).toBe(true);
  for (let i = 0; i < 60 && !b.over; i++) b.step();
  return { b, events: b.events.slice(from) };
}
const dummy = (o: Partial<BattleUnit> = {}) => unit('enemy', 'zhangFang', { stats: st(1, 3000, 1, 1), ...o });
const hitsOf = (ev: BattleEvent[], skill: string) => ev.filter((e): e is Extract<BattleEvent, { kind: 'hit' }> => e.kind === 'hit' && e.skillId === skill);
const mk = (recruitId: string): BrotherState => {
  const rc = D.gacha.recruits.find((r) => r.id === recruitId)!;
  return { id: 'z', kind: 'gacha', role: rc.role, baseStats: st(10, 10, 10, 10), breakthroughs: [], level: 1, loyalty: 50, assignment: { kind: 'squad' }, gear: {}, gacha: { recruitId, rarity: rc.rarity, stars: 1 } };
};

describe('the new recruits', () => {
  it('there are 4 new legends and 4 new rares, each with a signature 绝技 of its own role and a hand-picked look', () => {
    const rcs = NEW.map((id) => D.gacha.recruits.find((r) => r.id === id)!);
    expect(rcs.every(Boolean)).toBe(true);
    expect(rcs.filter((r) => r.rarity === 'legend')).toHaveLength(4);
    expect(rcs.filter((r) => r.rarity === 'rare')).toHaveLength(4);
    for (const r of rcs) {
      const b = mk(r.id);
      const sig = signatureUlt(b, D);
      expect(sig, r.id).toBeDefined();
      expect(ultimateOf(b, D)).toBe(sig);
      expect(D.skills.skills.find((s) => s.id === sig)?.role, r.id).toBe(r.role);
      expect(D.looks.gacha[r.id], r.id).toBeDefined();
      expect(gachaUnitMods(b, D).ultimateId).toBe(sig);
      if (r.rarity === 'rare') expect(r.passive, `${r.id} keeps a passive besides its signature`).toBeDefined();
      for (const a of [lookForBrother(b, D).head, ...lookForBrother(b, D).acc]) if (a !== 'none') expect(D.looks.art[a], `${r.id}:${a}`).toBeDefined();
    }
  });
  it('both guns charge slowly and are flagged as guns', () => {
    for (const id of ['sig_duyanlong', 'sig_liehu']) {
      const s = D.skills.skills.find((x) => x.id === id)!;
      expect(s.gun).toBe(true);
      expect(s.charge ?? 1).toBeGreaterThanOrEqual(1.5);
    }
  });
});

describe('new 绝技 effects', () => {
  it('泰山压顶 hits and stuns the front row and softens the team for a while', () => {
    const foes = [dummy({ row: 'front', slot: 0 }), dummy({ row: 'front', slot: 1 }), dummy({ row: 'back', slot: 0 })];
    const { events } = cast('sig_tieta', foes, [], 'dingMen');
    expect(hitsOf(events, 'sig_tieta')).toHaveLength(2);
    expect(events.some((e) => e.kind === 'effect' && e.effect === 'stun')).toBe(true);
    expect(events.some((e) => e.kind === 'effect' && e.effect === 'reduce_damage_allies')).toBe(true);
  });
  it('盒子炮 fires six shots at random enemies and hits weakened ones harder', () => {
    const { events } = cast('sig_duyanlong', [dummy({ id: 'a' }), dummy({ id: 'b', slot: 1 })], [], 'junShi');
    expect(hitsOf(events, 'sig_duyanlong')).toHaveLength(6);
    const run = (share: number) => {
      const foe = dummy({ id: 'foe', stats: st(1, 3000, 0, 1) });
      const c = unit('ally', 'junShi', { id: 'hero', ultimateId: 'sig_duyanlong', stats: st(80, 5000, 0, 40) });
      const b = new Battle({ seed: 9, allies: [c], enemies: [foe] }, D);
      (b as unknown as { fighters: { def: BattleUnit; hp: number }[] }).fighters.find((f) => f.def.id === 'foe')!.hp *= share;
      while (!b.status('hero')!.ready && b.time < 200) b.step();
      const from = b.events.length;
      b.fireUltimate('hero');
      b.step();
      return hitsOf(b.events.slice(from), 'sig_duyanlong')[0].damage;
    };
    expect(run(0.3)).toBeGreaterThan(run(1) * 1.4);
  });
  it('猎枪穿膛 pierces every enemy in the busiest lane, front first', () => {
    const foes = [dummy({ id: 'f0', row: 'front', slot: 0 }), dummy({ id: 'b0', row: 'back', slot: 0 }), dummy({ id: 'f1', row: 'front', slot: 1 })];
    const { events } = cast('sig_liehu', foes);
    const hits = hitsOf(events, 'sig_liehu');
    expect(hits.map((h) => h.target)).toEqual(['f0', 'b0']);
    expect(hits[0].damage).toBeGreaterThan(hits[1].damage);
  });
  it('夜袭 bleeds every back-row enemy; the front row is left alone', () => {
    const foes = [dummy({ id: 'f', row: 'front', slot: 0 }), dummy({ id: 'b0', row: 'back', slot: 0 }), dummy({ id: 'b1', row: 'back', slot: 1 })];
    const { events } = cast('sig_yemaozi', foes, [], 'shenShou');
    expect(hitsOf(events, 'sig_yemaozi').map((h) => h.target).sort()).toEqual(['b0', 'b1']);
    expect(events.filter((e) => e.kind === 'tick' && e.source === 'bleed').length).toBeGreaterThan(4);
  });
  it('撒金 drains energy; 疯咬 stacks its bleed hit by hit; 碾过去 shoves and braces; 满地红 stuns everyone', () => {
    const rich = [dummy({ id: 'a', startEnergy: 60 }), dummy({ id: 'b', slot: 1, startEnergy: 60 })];
    expect(cast('sig_dajinlian', rich, [], 'zhangFang').events.some((e) => e.kind === 'effect' && e.effect === 'energy_drain')).toBe(true);

    const one = cast('sig_fenggou', [dummy({ id: 'foe', stats: st(1, 300, 1, 1) })], [], 'shenShou');
    const ticks = one.events.filter((e): e is Extract<BattleEvent, { kind: 'tick' }> => e.kind === 'tick' && e.source === 'bleed').map((e) => e.damage);
    expect(hitsOf(one.events, 'sig_fenggou')).toHaveLength(5);
    expect(ticks.length).toBeGreaterThan(3);
    const one1 = (80 * D.skills.skills.find((x) => x.id === 'sig_fenggou')!.effect.value * 100 / (100 + 300)) * 0.5; // one stack per tick
    expect(Math.max(...ticks)).toBeGreaterThanOrEqual(3.5 * one1); // 5 bites stack to the cap of 4
    expect(Math.max(...ticks)).toBeLessThanOrEqual(4.5 * one1);

    const roll = cast('sig_shinianzi', [dummy({ row: 'front', slot: 0 }), dummy({ row: 'back', slot: 0 })], [], 'dingMen');
    expect(hitsOf(roll.events, 'sig_shinianzi')).toHaveLength(1);
    expect(roll.events.some((e) => e.kind === 'effect' && e.effect === 'counter_stance')).toBe(true);

    const boom = cast('sig_paozhang', [dummy({ row: 'front', slot: 0 }), dummy({ row: 'back', slot: 0 })], [], 'junShi');
    expect(hitsOf(boom.events, 'sig_paozhang')).toHaveLength(2);
    expect(boom.events.some((e) => e.kind === 'effect' && e.effect === 'stun' && e.targets.length === 2)).toBe(true);
  });
});
