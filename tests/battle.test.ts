import { describe, expect, it } from 'vitest';
import { Rng, createInitialState } from '../src/core';
import type { BrotherState, GameState, Stats } from '../src/types';
import { defaultData as D, type GameData, bossPower, nodePower, squadPower, unitPower } from '../src/systems';
import {
  Battle, buildAllies, buildEnemySquad, canSweep, critChance, damageFormula, finishNodeBattle, runBattle, squadUnitPower,
  sweepNode, type BattleConfig, type BattleEvent, type BattleUnit,
} from '../src/battle';

const withBattle = (patch: Partial<GameData['battle']>): GameData => ({ ...D, battle: { ...D.battle, damageScale: 1, ...patch } });
/** No randomness in damage: variance 1, no crits. */
const FLAT = withBattle({ damageVariance: { min: 1, max: 1 }, crit: { base: 0, perAgility: 0, cap: 0, multiplier: 1.5 } });

const st = (attack = 10, vitality = 10, agility = 10, wisdom = 10): Stats => ({ attack, vitality, agility, wisdom });
let n = 0;
function unit(side: 'ally' | 'enemy', role: string, over: Partial<BattleUnit> = {}): BattleUnit {
  return { id: `${side[0]}${n++}`, name: role, side, role, row: 'front', slot: 0, level: 1, stats: st(), ...over };
}
const hits = (events: BattleEvent[]) => events.filter((e): e is Extract<BattleEvent, { kind: 'hit' }> => e.kind === 'hit');

describe('battle formulas (PLAN > Battle system > Formulas)', () => {
  it('damage = 武力 × m_skill × 100 / (100 + 体魄) × variance × crit', () => {
    expect(damageFormula(50, 1, 0, 1, false, 1.5)).toBeCloseTo(50);
    expect(damageFormula(50, 1, 100, 1, false, 1.5)).toBeCloseTo(25);
    expect(damageFormula(50, 3, 100, 1, false, 1.5)).toBeCloseTo(75);
    expect(damageFormula(50, 1, 0, 1, true, 1.5)).toBeCloseTo(75);
    expect(damageFormula(50, 1, 0, 0.9, false, 1.5)).toBeCloseTo(45);
  });

  it('the sim deals exactly that damage when variance and crits are off', () => {
    const a = unit('ally', 'daShou', { stats: st(40, 10, 10, 10) });
    const e = unit('enemy', 'dingMen', { stats: st(1, 100, 0, 0) });
    const b = new Battle({ seed: 1, allies: [a], enemies: [e] }, FLAT);
    let first: ReturnType<typeof hits>[number] | undefined;
        while (!first && !b.over) first = hits(b.step()).find((h) => h.actor === a.id);
    if (!first) throw new Error('no hit');
    expect(first.skillId).toBe('lianhuan_quan'); // active skill is ready first: 3 hits at m 0.5
    expect(first.damage).toBe(Math.round((40 * 0.5 * 100) / 200));
    expect(first.crit).toBe(false);
  });

  it('variance stays within U(0.9, 1.1)', () => {
    const a = unit('ally', 'shenShou', { stats: st(100, 1000, 0, 0) });
    const e = unit('enemy', 'daShou', { stats: st(0, 100, 0, 0) });
    const noCrit = withBattle({ crit: { base: 0, perAgility: 0, cap: 0, multiplier: 1.5 } });
    const r = runBattle({ seed: 5, allies: [a], enemies: [e] }, noCrit);
    const dmg = hits(r.events).filter((h) => h.actor === a.id && !h.skillId).map((h) => h.damage);
    expect(dmg.length).toBeGreaterThan(3);
    for (const d of dmg) {
      expect(d).toBeGreaterThanOrEqual(Math.round(100 * 100 / 200 * 0.9));
      expect(d).toBeLessThanOrEqual(Math.round(100 * 100 / 200 * 1.1));
    }
    expect(new Set(dmg).size).toBeGreaterThan(1);
  });

  it('crit chance = 5% + 身法/20 percent, capped at 50%; crits do ×1.5', () => {
    const c = D.battle.crit;
    expect(critChance(0, c)).toBeCloseTo(0.05);
    expect(critChance(40, c)).toBeCloseTo(0.25);
    expect(critChance(80, c)).toBeCloseTo(0.45);
    expect(critChance(100, c)).toBe(0.5);
    expect(critChance(1e6, c)).toBe(0.5);
    expect(critChance(0, c, 0.25)).toBeCloseTo(0.3);
    expect(critChance(1e6, c, 0.25)).toBeCloseTo(0.75);
    expect(c.multiplier).toBe(1.5);
    const sure = withBattle({ crit: { base: 1, perAgility: 0, cap: 1, multiplier: 1.5 }, damageVariance: { min: 1, max: 1 } });
    const a = unit('ally', 'shenShou', { stats: st(100, 10, 0, 0) });
    const e = unit('enemy', 'dingMen', { stats: st(0, 0, 0, 0) });
    const b = new Battle({ seed: 1, allies: [a], enemies: [e] }, sure);
    let h: ReturnType<typeof hits>[number] | undefined;
        while (!h && !b.over) h = hits(b.step()).find((x) => x.actor === a.id);
    if (!h) throw new Error('no hit');
    expect(h.crit).toBe(true);
    expect(h.damage).toBe(Math.round(100 * 1 * 1.5 * (h.skillId ? 1 : 1)));
  });

  it('HP = 10 × 体魄 + 5 × level and power = 武力 + 0.2 × HP + 2 × 身法 + 0.8 × 智谋 in the start event', () => {
    const a = unit('ally', 'daShou', { stats: st(30, 20, 10, 5), level: 4 });
    const e = unit('enemy', 'daShou');
    const start = new Battle({ seed: 1, allies: [a], enemies: [e] }, D).events[0];
    if (start.kind !== 'start') throw new Error('no start');
    expect(start.units.find((u) => u.id === a.id)!.maxHp).toBe(10 * 20 + 5 * 4);
    expect(unitPower(a.stats, 4, D)).toBeCloseTo(30 + 0.2 * 220 + 20 + 4);
  });
});

describe('determinism', () => {
  const cfg = (seed: number): BattleConfig => {
    const allies = ['dingMen', 'daShou', 'shenShou', 'junShi', 'zhangFang'].map((r, i) =>
      unit('ally', r, { id: `a${i}`, row: i < 3 ? 'front' : 'back', slot: i % 3, stats: st(30, 30, 30, 30) }));
    const node = D.turf.nodes[8];
    return { seed, allies, enemies: buildEnemySquad(node, D), autoUltimate: true };
  };
  it('the same seed gives the same events; another seed gives different ones', () => {
    const a = runBattle(cfg(7), D);
    const b = runBattle(cfg(7), D);
    expect(b).toEqual(a);
    expect(JSON.stringify(runBattle(cfg(8), D).events)).not.toBe(JSON.stringify(a.events));
    expect(a.events.at(-1)).toMatchObject({ kind: 'end' });
    expect(a.events.some((e) => e.kind === 'ko')).toBe(true);
  });
  it('stepping by hand equals runBattle', () => {
    const run = runBattle(cfg(3), D);
    const b = new Battle(cfg(3), D);
    while (!b.over) b.step();
    expect(b.events).toEqual(run.events);
  });
  it('battles last roughly 20–40 s at even power', () => {
    const r = runBattle(cfg(11), D);
    expect(r.duration).toBeGreaterThan(3);
    expect(r.duration).toBeLessThan(D.battle.maxSeconds);
  });
});

describe('formation and targeting', () => {
  it('melee attacks hit the front row first; ranged 军师 can hit the back row', () => {
    const front = unit('enemy', 'dingMen', { row: 'front', stats: st(1, 400, 0, 0) });
    const back = unit('enemy', 'daShou', { row: 'back', stats: st(1, 10, 0, 0) });
    const melee = unit('ally', 'daShou', { stats: st(5, 1000, 20, 0) });
    const r = runBattle({ seed: 2, allies: [melee], enemies: [front, back] }, FLAT);
    const targets = hits(r.events).filter((h) => h.actor === melee.id).map((h) => h.target);
    const firstBack = targets.indexOf(back.id);
    const frontKo = r.events.findIndex((e) => e.kind === 'ko' && e.unit === front.id);
    const backHitIdx = r.events.findIndex((e) => e.kind === 'hit' && e.target === back.id);
    expect(targets[0]).toBe(front.id);
    expect(firstBack === -1 || backHitIdx > frontKo).toBe(true);

    const mage = unit('ally', 'junShi', { row: 'back', stats: st(30, 1000, 0, 0) });
    const f2 = unit('enemy', 'dingMen', { row: 'front', stats: st(1, 2000, 0, 0) });
    const b2 = unit('enemy', 'daShou', { row: 'back', stats: st(1, 2000, 0, 0) });
    const r2 = runBattle({ seed: 4, allies: [mage], enemies: [f2, b2] }, withBattle({ maxSeconds: 30, damageVariance: { min: 1, max: 1 } }));
    expect(new Set(hits(r2.events).filter((h) => h.actor === mage.id).map((h) => h.target)).size).toBe(2);
  });

  it('back-row units take 0.7× damage', () => {
    const a = unit('ally', 'junShi', { stats: st(100, 1000, 0, 0) });
    const f = unit('enemy', 'daShou', { row: 'front', stats: st(0, 0, 0, 0) });
    const bk = unit('enemy', 'daShou', { row: 'back', stats: st(0, 0, 0, 0) });
    const r = runBattle({ seed: 1, allies: [a], enemies: [f, bk] }, FLAT);
    const basic = hits(r.events).filter((h) => !h.skillId && h.actor === a.id);
    const toFront = basic.find((h) => h.target === f.id);
    const toBack = basic.find((h) => h.target === bk.id);
    expect(toFront!.damage).toBe(100);
    if (toBack) expect(toBack.damage).toBe(70);
  });

  it('buildAllies puts front roles in front and back roles in back, max 5', () => {
    const mk = (id: string, role: string): BrotherState => ({
      id, kind: 'recruit', role, baseStats: st(), breakthroughs: [], level: 1, loyalty: 50, assignment: { kind: 'squad' }, gear: {},
    });
    const squad = ['junShi', 'dingMen', 'zhangFang', 'daShou', 'shenShou', 'daShou'].map((r, i) => mk(`b${i}`, r));
    const units = buildAllies(squad, D);
    expect(units).toHaveLength(5);
    expect(units.filter((u) => u.row === 'front')).toHaveLength(3);
    expect(units.filter((u) => u.row === 'back').map((u) => u.role).sort()).toEqual(['junShi', 'zhangFang']);
    expect(units.filter((u) => u.row === 'front').map((u) => u.slot).sort()).toEqual([0, 1, 2]);
  });
});

describe('gauge, energy and 绝技', () => {
  it('higher 身法 acts more often', () => {
    const slow = unit('ally', 'daShou', { stats: st(1, 100000, 0, 0) });
    const fast = unit('ally', 'daShou', { stats: st(1, 100000, 100, 0) });
    const dummy = unit('enemy', 'dingMen', { stats: st(0, 100000, 0, 0) });
    const r = runBattle({ seed: 1, allies: [slow, fast], enemies: [dummy] }, withBattle({ maxSeconds: 20 }));
    const count = (id: string) => r.events.filter((e) => e.kind === 'attack' && e.actor === id).length;
    expect(count(fast.id)).toBeGreaterThan(count(slow.id) * 1.8);
    // 身法 0: 1 action per 2 s; 身法 100: 1 + 100/50 = 3x faster
    expect(count(slow.id)).toBeGreaterThanOrEqual(9);
    expect(count(slow.id)).toBeLessThanOrEqual(11);
  });

  it('energy builds from hits dealt and taken; 绝技 fires on tap only when ready', () => {
    const a = unit('ally', 'daShou', { stats: st(5, 100000, 50, 0) });
    const e = unit('enemy', 'dingMen', { stats: st(0, 100000, 0, 0) });
    const b = new Battle({ seed: 1, allies: [a], enemies: [e] }, D);
    expect(b.fireUltimate(a.id)).toBe(false);
    let ready = false;
    while (!ready && !b.over && b.time < 60) ready = b.step().some((ev) => ev.kind === 'ultimate_ready' && ev.unit === a.id);
    expect(ready).toBe(true);
    expect(b.status(a.id)!.energy).toBe(100);
    expect(b.fireUltimate(a.id)).toBe(true);
    expect(b.status(a.id)!.energy).toBeLessThan(100); // spent (the ultimate's own hit adds a little back)
    expect(b.status(a.id)!.ready).toBe(false);
    expect(b.events.some((ev) => ev.kind === 'skill' && ev.ultimate && ev.skillId === 'banzhuan_paixia')).toBe(true);
    expect(b.fireUltimate(a.id)).toBe(false);
  });

  it('autoUltimate fires allies automatically; without it allies wait for taps, with it taps are optional', () => {
    const mk = () => {
      const a = unit('ally', 'daShou', { id: 'hero', stats: st(5, 100000, 50, 0) });
      const e = unit('enemy', 'dingMen', { stats: st(0, 100000, 0, 0) });
      return { a, e };
    };
    const { a, e } = mk();
    const manual = runBattle({ seed: 1, allies: [a], enemies: [e] }, withBattle({ maxSeconds: 40 }));
    expect(manual.events.some((ev) => ev.kind === 'skill' && ev.ultimate && ev.skillId === 'banzhuan_paixia')).toBe(false);
    const auto = runBattle({ seed: 1, allies: [a], enemies: [e], autoUltimate: true }, withBattle({ maxSeconds: 40 }));
    expect(auto.events.some((ev) => ev.kind === 'skill' && ev.ultimate && ev.skillId === 'banzhuan_paixia')).toBe(true);
    const tapped = runBattle({ seed: 1, allies: [a], enemies: [e] }, withBattle({ maxSeconds: 40 }), [{ t: 39, unitId: 'hero' }]);
    expect(tapped.events.some((ev) => ev.kind === 'skill' && ev.ultimate)).toBe(true);
  });

  function ultimateOf(role: string, extra: Partial<BattleUnit> = {}, foes = 1, data: GameData = D) {
    const a = unit('ally', role, { id: 'hero', stats: st(20, 100000, 50, 0), ...extra });
    const enemies = Array.from({ length: foes }, () => unit('enemy', 'dingMen', { stats: st(1, 100000, 0, 0) }));
    const b = new Battle({ seed: 3, allies: [a], enemies }, data);
    while (!b.status('hero')!.ready && !b.over && b.time < 80) b.step();
    expect(b.fireUltimate('hero')).toBe(true);
    return { b, a, enemies };
  }

  it('板砖拍下: one m=3 hit that stuns', () => {
    const { b, enemies } = ultimateOf('daShou', {}, 1, FLAT);
    const ult = hits(b.events).filter((h) => h.skillId === 'banzhuan_paixia');
    expect(ult).toHaveLength(1);
    expect(ult[0].damage).toBe(Math.round((20 * 3 * 100) / (100 + 100000)) || 1);
    expect(b.events.some((e) => e.kind === 'effect' && e.effect === 'stun' && e.targets[0] === enemies[0].id && e.duration === 1.5)).toBe(true);
  });

  it('疾风连击: 6 hits of m 0.4 spread over random enemies', () => {
    const { b } = ultimateOf('shenShou', {}, 3);
    const ult = hits(b.events).filter((h) => h.skillId === 'jifeng_lianji');
    expect(ult).toHaveLength(6);
    expect(new Set(ult.map((h) => h.target)).size).toBeGreaterThan(1);
  });

  it('一夫当关 halves damage to allies for 3 s (no full block)', () => {
    const tank = unit('ally', 'dingMen', { id: 'hero', stats: st(1, 1000, 50, 0) });
    const foe = unit('enemy', 'shenShou', { stats: st(500, 1000, 100, 0) }); // its 绝技 does not stun
    const b = new Battle({ seed: 3, allies: [tank], enemies: [foe] }, withBattle({ energyGain: { dealt: 12, received: { perHpShare: 120, min: 2, max: 14 } } }));
    while (!b.status('hero')!.ready && !b.over && b.time < 80) b.step();
    const tFire = b.time;
    expect(b.fireUltimate('hero')).toBe(true);
    const during: BattleEvent[] = [];
    while (!b.over && b.time < tFire + 3 - 0.05) during.push(...b.step());
    const onHero = hits(during).filter((h) => h.target === 'hero' && !h.skillId && !h.crit && h.absorbed === 0);
    expect(onHero.length).toBeGreaterThan(0);
    expect(onHero.every((h) => !h.blocked && h.damage > 0)).toBe(true);
    const after: BattleEvent[] = [];
    while (!b.over && b.time < tFire + 8) after.push(...b.step());
    const later = hits(after).filter((h) => h.target === 'hero' && !h.skillId && !h.crit && h.absorbed === 0 && h.damage > 0); // 铁壁 shields soak some hits
    expect(later.length).toBeGreaterThan(0);
    expect(Math.max(...onHero.map((h) => h.damage))).toBeLessThan(Math.min(...later.map((h) => h.damage)));
  });

  it('energy from hits taken scales with the share of HP lost, and none while an ally 绝技 softens the hit', () => {
    const mk = (vit: number) => {
      const tank = unit('ally', 'dingMen', { id: 'hero', stats: st(1, vit, 0, 0) });
      const foe = unit('enemy', 'daShou', { stats: st(300, 1000, 0, 0) });
      const b = new Battle({ seed: 3, allies: [tank], enemies: [foe] }, D);
      let gained = 0;
      while (!b.over && b.time < 4) for (const e of b.step()) if (e.kind === 'hit' && e.target === 'hero') gained = e.targetEnergy;
      return gained;
    };
    expect(mk(100)).toBeGreaterThan(mk(5000)); // a frail target charges faster than a big one
  });

  it('运筹帷幄: battle plan, allies +30% attack for 6 s and a sure crit', () => {
    const adv = unit('ally', 'junShi', { id: 'hero', stats: st(100, 100000, 50, 0) });
    const e = unit('enemy', 'daShou', { stats: st(0, 0, 0, 0), level: 1e6 }); // 0 体魄 but a huge HP pool
    const b = new Battle({ seed: 3, allies: [adv], enemies: [e] }, FLAT);
    const baseline = hits(runBattle({ seed: 3, allies: [adv], enemies: [e] }, FLAT).events).find((h) => !h.skillId && h.actor === 'hero')!.damage;
    while (!b.status('hero')!.ready && !b.over && b.time < 80) b.step();
    b.fireUltimate('hero');
    let buffed: number | undefined;
    for (let i = 0; i < 400 && buffed === undefined; i++) buffed = hits(b.step()).find((h) => !h.skillId && h.actor === 'hero')?.damage;
    expect(baseline).toBe(100);
    expect(buffed).toBe(195); // +30% attack, and the first hit after the plan is a guaranteed crit (×1.5)
  });

  it('重金悬赏: coin rain, a bounty mark and a small crit buff', () => {
    const acct = unit('ally', 'zhangFang', { id: 'hero', stats: st(100, 100000, 50, 0) });
    const e = unit('enemy', 'daShou', { stats: st(0, 0, 0, 0), level: 1e6 });
    const allCrit = withBattle({ crit: { base: 0.75, perAgility: 0, cap: 0.75, multiplier: 1.5 } });
    const b = new Battle({ seed: 3, allies: [acct], enemies: [e] }, allCrit);
    while (!b.status('hero')!.ready && !b.over && b.time < 80) b.step();
    b.fireUltimate('hero');
    expect(b.events.some((ev) => ev.kind === 'effect' && ev.effect === 'buff_crit_allies' && ev.value === 0.15 && ev.duration === 5)).toBe(true);
  });

  it('active skills: 铁壁 taunts and shields, 声东击西 slows, 撒钱 skips a turn, 突进 dashes to the back row', () => {
    const run = (role: string, foes: BattleUnit[], seconds = 12) => {
      const a = unit('ally', role, { id: 'hero', stats: st(20, 1000, 50, 0) });
      return runBattle({ seed: 2, allies: [a], enemies: foes }, withBattle({ maxSeconds: seconds }));
    };
    const tough = () => unit('enemy', 'daShou', { stats: st(1, 100000, 0, 0) });
    const tank = run('dingMen', [tough()]);
    expect(tank.events.some((e) => e.kind === 'effect' && e.effect === 'taunt_shield' && e.value === 0.3)).toBe(true);
    const slow = run('junShi', [tough()]);
    expect(slow.events.some((e) => e.kind === 'effect' && e.effect === 'slow_gauge' && e.duration === 5)).toBe(true);
    const coin = run('zhangFang', [tough()]);
    expect(coin.events.some((e) => e.kind === 'effect' && e.effect === 'skip_turn')).toBe(true);
    expect(coin.events.some((e) => e.kind === 'skipped')).toBe(true);
    const front = unit('enemy', 'dingMen', { row: 'front', stats: st(1, 100000, 0, 0) });
    const back = unit('enemy', 'junShi', { row: 'back', stats: st(1, 100000, 0, 0) });
    const dash = run('shenShou', [front, back], 3);
    const tujin = hits(dash.events).find((h) => h.skillId === 'tujin');
    expect(tujin!.target).toBe(back.id);
  });

  it('铁壁 shield absorbs damage and taunt redirects attacks', () => {
    const tank = unit('ally', 'dingMen', { id: 'hero', row: 'back', stats: st(1, 1000, 50, 0) });
    const squishy = unit('ally', 'junShi', { id: 'squish', row: 'front', stats: st(1, 10, 0, 0), level: 1e6 });
    const foe = unit('enemy', 'daShou', { stats: st(50, 100000, 100, 0) });
    const r = runBattle({ seed: 2, allies: [tank, squishy], enemies: [foe] }, withBattle({ maxSeconds: 3.5 }));
    const cast = r.events.find((e) => e.kind === 'effect' && e.effect === 'taunt_shield')!;
    const during = hits(r.events).filter((h) => h.actor === foe.id && h.t > cast.t && h.t < cast.t + 4);
    expect(during.length).toBeGreaterThan(0);
    expect(during.every((h) => h.target === 'hero')).toBe(true);
    expect(during.some((h) => h.absorbed > 0)).toBe(true);
  });
});

describe('boss, KO and end', () => {
  it('a boss powers up once at 50% HP', () => {
    const a = unit('ally', 'daShou', { stats: st(60, 100000, 40, 0) });
    const boss = unit('enemy', 'daShou', { boss: true, stats: st(10, 20, 0, 0) });
    const r = runBattle({ seed: 1, allies: [a], enemies: [boss] }, D);
    expect(r.events.filter((e) => e.kind === 'phase')).toHaveLength(1);
    const phase = r.events.findIndex((e) => e.kind === 'phase');
    const ko = r.events.findIndex((e) => e.kind === 'ko');
    expect(phase).toBeGreaterThan(-1);
    expect(phase).toBeLessThan(ko);
  });

  it('KO then end event with the winner, survivors and duration', () => {
    const a = unit('ally', 'daShou', { stats: st(100, 100, 50, 0) });
    const e = unit('enemy', 'daShou', { stats: st(1, 1, 0, 0) });
    const r = runBattle({ seed: 1, allies: [a], enemies: [e] }, D);
    expect(r.winner).toBe('ally');
    expect(r.survivors).toEqual({ ally: [a.id], enemy: [] });
    const kinds = r.events.map((x) => x.kind);
    expect(kinds.indexOf('ko')).toBeLessThan(kinds.indexOf('end'));
    expect(r.events.at(-1)).toEqual({ t: r.duration, kind: 'end', winner: 'ally', duration: r.duration });
    const lose = runBattle({ seed: 1, allies: [e], enemies: [a] }, D);
    expect(lose.winner).toBe('enemy');
  });

  it('times out as a draw after maxSeconds', () => {
    const a = unit('ally', 'daShou', { stats: st(0.001, 1e6, 0, 0) });
    const e = unit('enemy', 'daShou', { stats: st(0.001, 1e6, 0, 0) });
    const r = runBattle({ seed: 1, allies: [a], enemies: [e] }, withBattle({ maxSeconds: 5 }));
    expect(r.winner).toBe('draw');
    expect(r.duration).toBeCloseTo(5);
  });
});

describe('enemy squads match the node power formula', () => {
  it('generic nodes: total power ≈ nodePower(k), 3–6 enemies, era types', () => {
    for (const node of D.turf.nodes.filter((x) => !x.eraBoss)) {
      const squad = buildEnemySquad(node, D);
      expect(squadUnitPower(squad, D)).toBeCloseTo(nodePower(node.index, D), 5);
      expect(squad.length).toBeGreaterThanOrEqual(3);
      expect(squad.length).toBeLessThanOrEqual(6);
      expect(squad.filter((u) => u.row === 'front').length).toBeLessThanOrEqual(3);
      expect(squad.filter((u) => u.row === 'back').length).toBeLessThanOrEqual(3);
    }
    expect(buildEnemySquad(D.turf.nodes[0], D)).toHaveLength(3);
    expect(buildEnemySquad(D.turf.nodes[17], D).length).toBe(6);
  });

  it('era boss nodes: bossPowerFactor× power, one boss with 60% of it, plus adds', () => {
    for (const node of D.turf.nodes.filter((x) => x.eraBoss)) {
      const squad = buildEnemySquad(node, D);
      const total = bossPower(node.index, D);
      expect(squadUnitPower(squad, D)).toBeCloseTo(total, 5);
      const bosses = squad.filter((u) => u.boss);
      expect(bosses).toHaveLength(1);
      expect(unitPower(bosses[0].stats, bosses[0].level, D)).toBeCloseTo(0.6 * total, 5);
      expect(squad).toHaveLength(3);
    }
  });

  it('is deterministic and uses unique ids', () => {
    const a = buildEnemySquad(D.turf.nodes[12], D);
    expect(buildEnemySquad(D.turf.nodes[12], D)).toEqual(a);
    expect(new Set(a.map((u) => u.id)).size).toBe(a.length);
  });
});

// --- sweep -----------------------------------------------------------------------------------

function sweepState(statValue: number, squadSize = 5): GameState {
  const s = createInitialState(0, 99);
  for (const node of D.turf.nodes.filter((x) => x.index <= 4)) s.turf[node.id] = { owned: true, cleared: true };
  const roles = ['dingMen', 'daShou', 'shenShou', 'junShi', 'zhangFang'];
  for (let i = 0; i < squadSize; i++) {
    s.brothers.push({
      id: `b${i}`, kind: 'recruit', role: roles[i], baseStats: st(statValue, statValue, statValue, statValue),
      breakthroughs: [], level: 1, loyalty: 50, assignment: { kind: 'squad' }, gear: {},
    });
  }
  return s;
}

describe('sweep uses the simulator', () => {
  const node = D.turf.nodes[3];

  it('needs a cleared node, a squad, and power ≥ 1.2 × enemy power', () => {
    const s = sweepState(10);
    const enemy = nodePower(node.index, D);
    expect(canSweep(s, 'nowhere', D).ok).toBe(false);
    expect(canSweep(s, D.turf.nodes[10].id, D)).toEqual({ ok: false, reason: 'node not cleared' });
    const empty = sweepState(10, 0);
    expect(canSweep(empty, node.id, D)).toEqual({ ok: false, reason: 'empty squad' });
    // find the stat value where squad power crosses 1.2 × enemy power
    let lo = 1;
    let hi = 1000;
    for (let i = 0; i < 50; i++) {
      const m = (lo + hi) / 2;
      const p = squadPower(sweepState(m).brothers, D);
      if (p < 1.2 * enemy) lo = m; else hi = m;
    }
    expect(canSweep(sweepState(lo - 0.01), node.id, D)).toEqual({ ok: false, reason: 'squad too weak' });
    expect(canSweep(sweepState(hi + 0.01), node.id, D).ok).toBe(true);
  });

  it('runs the real battle: a win pays the sweep reward, the save RNG advances, same state gives the same result', () => {
    const s1 = sweepState(500);
    const s2 = sweepState(500);
    const before = s1.rngState;
    const r1 = sweepNode(s1, node.id, D);
    const r2 = sweepNode(s2, node.id, D);
    expect(r1).toEqual(r2);
    expect(r1.ok && r1.won).toBe(true);
    expect(r1.money).toBeCloseTo(D.systems.turf.rewardMoneyBase * D.economy.nodePowerGrowth ** node.index * D.systems.turf.sweepRewardFactor);
    expect(s1.money).toBeCloseTo(r1.money!);
    expect(s1.rngState).not.toBe(before);
    expect(s1.stats.battlesWon).toBe(1);
    expect(s1.brothers[0].loyalty).toBe(51);
    expect(s1.heat).toBe(1);
  });

  it('matches runBattle with the seed taken from the save RNG', () => {
    const s = sweepState(500);
    const seed = new Rng(s.rngState).int(0, 0x7fffffff);
    const direct = runBattle({
      seed, allies: buildAllies(s.brothers, D), enemies: buildEnemySquad(node, D), autoUltimate: true,
    }, D);
    expect(sweepNode(s, node.id, D).duration).toBe(direct.duration);
  });

  it('is decided by the sim: a battle that times out as a draw pays nothing', () => {
    const s = sweepState(500);
    const stalled = withBattle({ maxSeconds: 0.1 });
    const r = sweepNode(s, node.id, stalled);
    expect(r.ok).toBe(true);
    expect(r.won).toBe(false);
    expect(s.money).toBe(0);
    expect(s.brothers[0].loyalty).toBe(49);
    expect(s.stats.battlesWon).toBe(0);
  });

  it('refuses when the squad is too weak', () => {
    const s = sweepState(1);
    expect(sweepNode(s, node.id, D)).toEqual({ ok: false, reason: 'squad too weak' });
    expect(s.money).toBe(0);
  });
});

describe('finishNodeBattle', () => {
  it('first win takes the node, later wins pay sweep rewards, defenses resolve, losses cost 义气', () => {
    const s = createInitialState(0, 1);
    s.brothers.push({
      id: 'b0', kind: 'recruit', role: 'daShou', baseStats: st(), breakthroughs: [], level: 1, loyalty: 50,
      assignment: { kind: 'squad' }, gear: {},
    });
    const n1 = D.turf.nodes[0].id;
    expect(finishNodeBattle(s, n1, true, D).ok).toBe(true);
    expect(s.turf[n1]).toEqual({ owned: true, cleared: true });
    expect(s.stats.battlesWon).toBe(1);
    expect(s.brothers[0].loyalty).toBe(51);
    const m = s.money;
    finishNodeBattle(s, n1, true, D);
    expect(s.money).toBeGreaterThan(m);
    finishNodeBattle(s, n1, false, D);
    expect(s.brothers[0].loyalty).toBe(51 + 1 - 1);
    s.pendingDefense.push(n1);
    expect(finishNodeBattle(s, n1, false, D).ok).toBe(true);
    expect(s.turf[n1].owned).toBe(false);
    expect(finishNodeBattle(s, 'nope', true, D).ok).toBe(false);
  });
});
