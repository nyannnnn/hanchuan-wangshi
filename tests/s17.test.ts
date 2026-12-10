// S17: dropped gear (drops, affixes, sets, equip, salvage), save migration v5 -> v6, 外号, palette variants, barks and the portrait picker.
import { describe, expect, it } from 'vitest';
import { Rng, SAVE_VERSION, createInitialState, migrate } from '../src/core';
import { buildAllies } from '../src/battle/squads';
import { runBattle } from '../src/battle/sim';
import { recolorRgba, snap } from '../src/battle/palette';
import manifest from '../assets/manifest.json';
import * as S from '../src/systems';
import { defaultData } from '../src/systems';
import { brotherPortraitId } from '../src/ui/portraits';
import { brotherName } from '../src/ui/names';
import type { BrotherState, GameState, GearItem, TurfNodeDef } from '../src/types';

const D = defaultData;
const T0 = 1_700_000_000_000;

function state(seed = 1): GameState {
  return createInitialState(T0, seed);
}
function bro(id: string, role = 'daShou', over: Partial<BrotherState> = {}): BrotherState {
  return {
    id, kind: 'recruit', role, baseStats: { attack: 10, vitality: 10, agility: 10, wisdom: 10 }, breakthroughs: [],
    level: 1, loyalty: 50, assignment: { kind: 'idle' }, gear: {}, ...over,
  };
}
const item = (slot: string, tier: number, over: Partial<GearItem> = {}): GearItem => ({
  uid: `t${slot}${tier}`, base: D.gear.bases.find((b) => b.slot === slot && !b.set)?.id ?? 'pipe', slot, tier,
  mult: D.gear.tiers[tier - 1].statMultiplier, affixes: [], ...over,
});
const node = (index: number, eraBoss = false): TurfNodeDef => ({ ...(D.turf.nodes.find((n) => n.index === index && !!n.eraBoss === eraBoss) ?? D.turf.nodes[0]) });

describe('gear data', () => {
  it('bases, sets, affixes and icons line up', () => {
    const ids = new Set(manifest.assets.map((a) => a.id));
    for (const b of D.gear.bases) {
      expect(D.gear.slots, b.id).toContain(b.slot);
      expect(ids.has(b.icon), b.icon).toBe(true);
      if (b.set) expect(D.gear.sets.some((s) => s.id === b.set && s.pieces.includes(b.id)), b.id).toBe(true);
    }
    for (const s of D.gear.sets) for (const p of s.pieces) expect(D.gear.bases.find((b) => b.id === p)?.set).toBe(s.id);
    for (const s of D.gear.sets) {
      expect(new Set(s.pieces.map((p) => D.gear.bases.find((b) => b.id === p)?.slot)).size).toBe(s.pieces.length); // one piece per slot
      for (const bonus of s.bonuses) for (const e of bonus.effects) expect(D.gear.affixes.some((a) => a.kind === e.kind)).toBe(true);
    }
    for (const slot of D.gear.slots) for (const id of D.gear.drops.affixSlots[slot]) expect(D.gear.affixes.some((a) => a.id === id)).toBe(true);
    expect(D.gear.tiers.map((t) => t.name)).toEqual(['普通', '精良', '稀有', '珍藏']);
    expect(D.gear.slots.length).toBe(3);
  });

  it('every legacy-migration base exists', () => {
    for (const id of ['pipe', 'armycoat', 'wallet']) expect(D.gear.bases.some((b) => b.id === id)).toBe(true);
  });
});

describe('rolling items', () => {
  it('is deterministic per seed, respects tier, slot and affix limits', () => {
    const a = S.rollItem(new Rng(9), 3, D);
    const b = S.rollItem(new Rng(9), 3, D);
    expect(a).toEqual(b);
    for (let tier = 1; tier <= 4; tier++) {
      const td = D.gear.tiers[tier - 1];
      const rng = new Rng(100 + tier);
      for (let i = 0; i < 200; i++) {
        const it = S.rollItem(rng, tier, D);
        expect(it.tier).toBe(tier);
        expect(it.affixes.length).toBeGreaterThanOrEqual(td.affixCount[0]);
        expect(it.affixes.length).toBeLessThanOrEqual(td.affixCount[1]);
        expect(new Set(it.affixes.map((x) => x.kind)).size).toBe(it.affixes.length);
        const spread = D.gear.drops.rollSpread;
        expect(it.mult).toBeGreaterThanOrEqual(td.statMultiplier * (1 - spread) - 1e-3);
        expect(it.mult).toBeLessThanOrEqual(td.statMultiplier * (1 + spread) + 1e-3);
        for (const e of it.affixes) {
          const def = D.gear.affixes.find((x) => x.kind === e.kind)!;
          expect(e.value).toBeGreaterThanOrEqual(Math.round(def.min * td.affixScale * 10) / 10 - 0.06);
          expect(e.value).toBeLessThanOrEqual(Math.round(def.max * td.affixScale * 10) / 10 + 0.06);
          expect(D.gear.drops.affixSlots[it.slot]).toContain(def.id);
        }
      }
    }
  });

  it('can roll 0..3 affixes and slot-specific bases', () => {
    const rng = new Rng(5);
    const counts = new Set<number>();
    for (let i = 0; i < 400; i++) { counts.add(S.rollItem(rng, 1 + (i % 4), D).affixes.length); }
    expect([...counts].sort()).toEqual([0, 1, 2, 3]);
    for (const slot of D.gear.slots) expect(S.rollItem(new Rng(2), 2, D, slot).slot).toBe(slot);
  });
});

describe('drops from turf battles', () => {
  it('a first clear drops 1 item (a boss 2, the best at least bossMinTier); the bag keeps them with unique uids', () => {
    const s = state(3);
    const n = node(1);
    const first = S.grantDrops(s, n, 'first', D);
    expect(first).toHaveLength(D.gear.drops.firstClear.node);
    const boss = D.turf.nodes.find((x) => x.eraBoss)!;
    for (let i = 0; i < 40; i++) {
      const got = S.grantDrops(s, boss, 'first', D);
      expect(got).toHaveLength(D.gear.drops.firstClear.boss);
      expect(got[0].tier).toBeGreaterThanOrEqual(D.gear.drops.bossMinTier);
    }
    const uids = s.gear.bag.map((i) => i.uid);
    expect(new Set(uids).size).toBe(uids.length);
    expect(s.gear.lastDrops.length).toBe(D.gear.drops.firstClear.boss);
  });

  it('taking a node and sweeping a cleared one both go through drops', () => {
    const s = state(4);
    const first = D.turf.nodes[0];
    expect(S.takeNode(s, first.id, D).ok).toBe(true);
    expect(s.gear.bag.length).toBe(D.gear.drops.firstClear.node);
    let dropped = 0;
    for (let i = 0; i < 400; i++) { S.grantSweep(s, first.id, D); dropped += s.gear.lastDrops.length; }
    const rate = dropped / 400;
    expect(rate).toBeGreaterThan(D.gear.drops.sweepChance * 0.6);
    expect(rate).toBeLessThan(D.gear.drops.sweepChance * 1.5);
  });

  it('sweep drop rate and tier mix follow the data over seeded runs; the same save always rolls the same items', () => {
    const n = D.turf.nodes.find((x) => x.index === 20) ?? D.turf.nodes[D.turf.nodes.length - 1];
    const w = S.dropWeights(n, D);
    const total = w.reduce((a, b) => a + b, 0);
    const counts = [0, 0, 0, 0];
    const rng = new Rng(77);
    const N = 20000;
    for (let i = 0; i < N; i++) counts[S.rollTier(rng, w) - 1]++;
    w.forEach((x, i) => expect(counts[i] / N).toBeCloseTo(x / total, 1));
    const a = state(8);
    const b = state(8);
    expect(S.rollDrops(a, n, 'first', D)).toEqual(S.rollDrops(b, n, 'first', D));
    // later eras drop better gear than era 1
    const early = D.turf.nodes[0];
    const mean = (nd: TurfNodeDef) => { const ww = S.dropWeights(nd, D); return ww.reduce((acc, x, i) => acc + x * (i + 1), 0) / ww.reduce((x, y) => x + y, 0); };
    expect(mean(n)).toBeGreaterThan(mean(early));
  });

  it('rollTier never goes below the minimum tier', () => {
    const rng = new Rng(1);
    for (let i = 0; i < 300; i++) expect(S.rollTier(rng, [100, 0, 0, 0], 3)).toBeGreaterThanOrEqual(3);
  });
});

describe('gear stat math', () => {
  it('slot multiplier × (1 + affix %) × growth; set bonuses at 2 and 3 pieces', () => {
    const b = bro('a');
    b.gear = { weapon: item('weapon', 3, { affixes: [{ kind: 'attackPct', value: 10 }] }) };
    expect(S.brotherStats(b, D).attack).toBeCloseTo(10 * 1.6 * 1.1);
    expect(S.brotherStats(b, D).vitality).toBeCloseTo(10);
    b.gear.clothes = item('clothes', 2, { affixes: [{ kind: 'vitalityPct', value: 5 }, { kind: 'agilityPct', value: 20 }] });
    expect(S.brotherStats(b, D).vitality).toBeCloseTo(10 * 1.25 * 1.05);
    expect(S.brotherStats(b, D).agility).toBeCloseTo(12); // % bonuses from any slot apply
    // crit adds flat 身法 (0.5 % per point)
    b.gear = { accessory: item('accessory', 1, { affixes: [{ kind: 'crit', value: 4 }] }) };
    expect(S.brotherStats(b, D).agility).toBeCloseTo(10 + 4 / 100 / D.battle.crit.perAgility);
    // affixes do not touch the stats of other kinds
    expect(S.brotherStats(b, D).attack).toBeCloseTo(10);
  });

  it('set bonuses switch on at 2 and 3 pieces of the same set only', () => {
    const set = D.gear.sets[0];
    const pieces = set.pieces.map((p) => D.gear.bases.find((x) => x.id === p)!);
    const mk = (n: number): BrotherState => {
      const b = bro('s');
      b.gear = {};
      pieces.slice(0, n).forEach((base) => { b.gear[base.slot as keyof BrotherState['gear']] = item(base.slot, 1, { base: base.id, mult: 1 }); });
      return b;
    };
    expect(S.setProgress(mk(1), D)[0]).toMatchObject({ count: 1, active: [] });
    expect(S.setProgress(mk(2), D)[0]).toMatchObject({ count: 2, active: [2] });
    expect(S.setProgress(mk(3), D)[0]).toMatchObject({ count: 3, active: [2, 3] });
    const two = S.gearTotals(mk(2), D);
    const bonus2 = set.bonuses[0].effects;
    const one = S.gearTotals(mk(1), D);
    for (const e of bonus2) {
      const stat = S.STAT_OF_PCT[e.kind];
      if (stat) expect(two.pct[stat] - one.pct[stat]).toBeCloseTo(e.value);
    }
    expect(S.setProgress(mk(0), D)).toEqual([]);
    // pieces of different sets do not combine
    const b = bro('m');
    const others = D.gear.sets.slice(0, 2).map((s) => D.gear.bases.find((x) => x.id === s.pieces[0])!);
    others.forEach((base, i) => { b.gear[D.gear.slots[i] as keyof BrotherState['gear']] = item(D.gear.slots[i], 1, { base: base.id }); });
    expect(S.setProgress(b, D).every((p) => p.active.length === 0)).toBe(true);
  });

  it('lifesteal, first strike and energy gain reach the BattleUnit and change the fight deterministically', () => {
    const b = bro('a');
    b.assignment = { kind: 'squad' };
    b.gear = {
      weapon: item('weapon', 2, { affixes: [{ kind: 'lifesteal', value: 3 }, { kind: 'energyGain', value: 10 }] }),
      clothes: item('clothes', 2, { affixes: [{ kind: 'firstStrike', value: 12 }] }),
    };
    const u = buildAllies([b], D)[0];
    expect(u.lifesteal).toBeCloseTo(0.03);
    expect(u.firstStrikeGauge).toBeCloseTo(0.12);
    expect(u.energyGain).toBeCloseTo(0.1);
    const plain = buildAllies([{ ...b, gear: {} }], D)[0];
    expect(plain.lifesteal).toBeUndefined();
    const foes = buildAllies([bro('e')], D).map((x) => ({ ...x, side: 'enemy' as const, id: 'e0' }));
    const run = (units: typeof foes) => runBattle({ seed: 3, allies: [u], enemies: units }, D).events;
    expect(run(foes)).toEqual(run(foes)); // deterministic
    const ev = run(foes);
    const hits = ev.filter((e) => e.kind === 'hit' && e.actor === 'a');
    expect(hits.length).toBeGreaterThan(0);
  });
});

describe('equip, unequip and salvage', () => {
  it('equip moves bag -> brother, the previous item returns; unequip returns it', () => {
    const s = state();
    s.brothers.push(bro('a'));
    const w1 = S.addToBag(s, item('weapon', 1));
    const w2 = S.addToBag(s, item('weapon', 2));
    expect(S.equipItem(s, 'a', w1.uid, D).ok).toBe(true);
    expect(s.brothers[0].gear.weapon?.uid).toBe(w1.uid);
    expect(S.equipItem(s, 'a', w2.uid, D).ok).toBe(true);
    expect(s.brothers[0].gear.weapon?.uid).toBe(w2.uid);
    expect(s.gear.bag.map((i) => i.uid)).toEqual([w1.uid]);
    expect(S.equipItem(s, 'a', w2.uid, D)).toEqual({ ok: false, reason: 'not in bag' }); // already worn
    expect(S.equipItem(s, 'nobody', w1.uid, D).ok).toBe(false);
    expect(S.unequipItem(s, 'a', 'weapon').ok).toBe(true);
    expect(s.brothers[0].gear.weapon).toBeUndefined();
    expect(s.gear.bag).toHaveLength(2);
    expect(S.unequipItem(s, 'a', 'weapon')).toEqual({ ok: false, reason: 'nothing worn' });
  });

  it('an item cannot be worn by two brothers', () => {
    const s = state();
    s.brothers.push(bro('a'), bro('b'));
    const w = S.addToBag(s, item('weapon', 2));
    expect(S.equipItem(s, 'a', w.uid, D).ok).toBe(true);
    expect(S.equipItem(s, 'b', w.uid, D).ok).toBe(false);
  });

  it('salvage pays ¥ and 好烟 by tier, only from the bag', () => {
    const s = state();
    s.brothers.push(bro('a'));
    const worn = S.addToBag(s, item('weapon', 4));
    S.equipItem(s, 'a', worn.uid, D);
    const c = S.addToBag(s, item('clothes', 1));
    const r = S.addToBag(s, item('accessory', 3));
    const t4 = S.addToBag(s, item('weapon', 4));
    const before = { money: s.money, smokes: s.smokes };
    const out = S.salvageItems(s, [c.uid, r.uid, t4.uid, worn.uid, 'missing'], D);
    expect(out.count).toBe(3); // the worn item and the missing id are skipped
    const e = S.currentEra(s, D).costMultiplier * 100;
    expect(out.money).toBeCloseTo((D.gear.tiers[0].salvage.money + D.gear.tiers[2].salvage.money + D.gear.tiers[3].salvage.money) * e);
    expect(out.smokes).toBe(D.gear.tiers[2].salvage.smokes + D.gear.tiers[3].salvage.smokes);
    expect(s.money).toBeCloseTo(before.money + out.money);
    expect(s.smokes).toBe(before.smokes + out.smokes);
    expect(s.brothers[0].gear.weapon?.uid).toBe(worn.uid);
    expect(s.gear.bag).toHaveLength(0);
  });

  it('sorting and filtering the bag', () => {
    const s = state();
    S.addToBag(s, item('weapon', 1)); S.addToBag(s, item('clothes', 4)); S.addToBag(s, item('weapon', 3));
    expect(S.sortedBag(s.gear.bag, 'tier', null, D).map((i) => i.tier)).toEqual([4, 3, 1]);
    expect(S.sortedBag(s.gear.bag, 'tier', 'weapon', D).map((i) => i.slot)).toEqual(['weapon', 'weapon']);
    expect(S.sortedBag(s.gear.bag, 'new', null, D)[0].uid).toBe('g3');
    expect(S.sortedBag(s.gear.bag, 'slot', null, D)[0].slot).toBe('weapon');
  });

  it('the bag never grows past bagMax (extras are salvaged)', () => {
    const s = state();
    const small = { ...D, gear: { ...D.gear, bagMax: 5 } };
    const n = D.turf.nodes[0];
    for (let i = 0; i < 20; i++) S.grantDrops(s, n, 'first', small);
    expect(s.gear.bag.length).toBeLessThanOrEqual(5);
  });
});

describe('save migration v5 -> v6', () => {
  it('turns tier gear into equivalent items, keeps other items and gives recruits 外号', () => {
    const v6 = state(2);
    const { gear, ...rest } = v6;
    void gear;
    const v5 = {
      ...rest, version: 5,
      items: { weapon_t3: 2, clothes_t1: 1, accessory_t4: 1, breakthrough_10: 3 },
      brothers: [
        { ...bro('player', 'daShou', { kind: 'story' }), gear: { weapon: 'weapon_t2', clothes: 'clothes_t4' } },
        { ...bro('xd_1', 'dingMen'), gear: { accessory: 'accessory_t3' } },
        { ...bro('xd_2', 'junShi'), gear: {} },
        { ...bro('g1', 'shenShou', { kind: 'gacha', gacha: { recruitId: 'x', rarity: 'common', stars: 1 } }) },
      ],
    };
    expect(SAVE_VERSION).toBe(8);
    const out = migrate(v5);
    expect(out.version).toBe(SAVE_VERSION);
    expect(out.items).toEqual({ breakthrough_10: 3 });
    expect(out.gear.bag).toHaveLength(4);
    const mult = [1, 1.25, 1.6, 2];
    for (const it of out.gear.bag) { expect(it.mult).toBe(mult[it.tier - 1]); expect(it.affixes).toEqual([]); expect(D.gear.bases.some((x) => x.id === it.base && x.slot === it.slot)).toBe(true); }
    expect(out.gear.bag.filter((i) => i.slot === 'weapon' && i.tier === 3)).toHaveLength(2);
    const [p, r1, r2, g1] = out.brothers;
    expect(p.gear.weapon).toMatchObject({ slot: 'weapon', tier: 2, mult: 1.25 });
    expect(p.gear.clothes).toMatchObject({ slot: 'clothes', tier: 4, mult: 2 });
    expect(r1.gear.accessory).toMatchObject({ slot: 'accessory', tier: 3, mult: 1.6 });
    expect(p.nick).toBeUndefined(); // story 兄弟 and gacha recruits keep their own names
    expect(g1.nick).toBeUndefined();
    expect(typeof r1.nick).toBe('string');
    expect(r1.nick).not.toBe(r2.nick);
    expect(D.nicknames.nicknames).toContain(r1.nick);
    // uids are unique across bag and worn items
    const all = [...out.gear.bag, p.gear.weapon!, p.gear.clothes!, r1.gear.accessory!];
    expect(new Set(all.map((i) => i.uid)).size).toBe(all.length);
    expect(out.gear.seq).toBe(all.length);
    // stats match the old tier math: weapon tier 2 on 武力
    expect(S.brotherStats({ ...p, loyalty: 50 }, D).attack).toBeCloseTo(10 * 1.25);
    // migrating twice from the same input gives the same result (deterministic)
    expect(migrate(v5)).toEqual(out);
  });

  it('a v1 save still migrates all the way', () => {
    const s = state();
    const v1 = { ...s, version: 1, brothers: [{ id: 'old', level: 3, loyalty: 60, assignment: { kind: 'idle' }, gear: { trinket: 'accessory_t2' } }] } as Record<string, unknown>;
    delete v1.gear;
    const out = migrate(v1);
    expect(out.version).toBe(SAVE_VERSION);
    expect(out.brothers[0].gear.accessory).toMatchObject({ tier: 2, mult: 1.25 });
  });
});

describe('外号 for recruits', () => {
  it('recruiting stores a unique 外号 from the pool and brotherName shows it', () => {
    const s = state(11);
    s.money = 1e9;
    s.fame = 1e6;
    const rng = new Rng(4);
    for (let i = 0; i < 12; i++) expect(S.recruit(s, 'daShou', rng, D).ok).toBe(true);
    const nicks = s.brothers.map((b) => b.nick);
    expect(new Set(nicks).size).toBe(12);
    for (const n of nicks) expect(D.nicknames.nicknames).toContain(n);
    expect(brotherName(s, s.brothers[0], D)).toBe(s.brothers[0].nick);
    expect(brotherName(s, s.brothers[0], D)).not.toMatch(/\d/);
  });

  it('the pool is generic: unique, short, no digits', () => {
    const p = D.nicknames.nicknames;
    expect(new Set(p).size).toBe(p.length);
    expect(p.length).toBeGreaterThanOrEqual(60);
    for (const n of p) { expect(n.length).toBeLessThanOrEqual(4); expect(n).not.toMatch(/\d/); }
  });

  it('past the pool a repeat gets a numeral suffix instead of a clash', () => {
    const s = state(5);
    const tiny = { ...D, nicknames: { nicknames: ['大熊', '小刀'] } };
    s.money = 1e9; s.fame = 1e6;
    const rng = new Rng(1);
    for (let i = 0; i < 5; i++) S.recruit(s, 'daShou', rng, tiny);
    expect(new Set(s.brothers.map((b) => b.nick)).size).toBe(5);
  });
});

describe('palette variants', () => {
  it('a brother always gets the same variant; recruits spread over the set; the protagonist and story 兄弟 keep their own', () => {
    const ids = Array.from({ length: 200 }, (_, i) => `xd_${i}`);
    const pick = (id: string) => S.paletteIdFor({ id, kind: 'recruit' }, D);
    for (const id of ids) expect(pick(id)).toBe(pick(id));
    const seen = new Set(ids.map(pick));
    const nonBase = D.palettes.variants.filter((v) => v.id !== 'base' && !v.family).length; // S20: outerwear and gang colours come with a look
    expect(seen.size).toBe(nonBase);
    expect(seen.has('base')).toBe(false);
    expect(S.paletteIdFor({ id: 'player', kind: 'story' }, D)).toBe('base');
    expect(S.paletteIdFor({ id: 'char01', kind: 'story' }, D)).toBe('base');
    expect(S.paletteIdFor({ id: 'g7', kind: 'gacha' }, D)).not.toBe('base');
  });

  it('buildAllies carries the palette and the gacha rarity tint together', () => {
    const b = bro('xd_3', 'junShi', { kind: 'gacha', gacha: { recruitId: D.gacha.recruits[0].id, rarity: 'rare', stars: 2 }, assignment: { kind: 'squad' } });
    const u = buildAllies([b], D)[0];
    expect(u.palette).toBe(S.lookForBrother(b, D).palette); // S20: the colours are the look's outerwear
    expect(u.tint).toBe(D.gacha.rarities.find((r) => r.id === 'rare')!.tint);
    const plain = buildAllies([bro('xd_4')], D)[0];
    expect(plain.palette).toBeDefined();
    expect(plain.tint).toBeUndefined();
  });

  it('recolouring is deterministic, palette-locked, leaves skin, outlines and the other bands alone', () => {
    const w = 8, h = 20;
    const make = (): Uint8ClampedArray => {
      const d = new Uint8ClampedArray(w * h * 4);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const c = y === 0 ? [0x2e, 0x22, 0x2f] : y < 4 ? [0x46, 0x5c, 0x6a] : y < 8 ? [0xfc, 0xa7, 0x90] : [0x4c, 0x6a, 0x4a];
        d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255;
      }
      return d;
    };
    const v = D.palettes.variants.find((x) => x.id === 'brick')!;
    const a = make(); const b = make();
    recolorRgba(a, w, h, w, v, D.palettes);
    recolorRgba(b, w, h, w, v, D.palettes);
    expect(Array.from(a)).toEqual(Array.from(b));
    const px = (d: Uint8ClampedArray, y: number) => Array.from(d.slice(y * w * 4, y * w * 4 + 3));
    const orig = make();
    expect(px(a, 0)).toEqual(px(orig, 0)); // outline untouched
    expect(px(a, 1)).not.toEqual(px(orig, 1)); // hat band recoloured
    expect(px(a, 5)).toEqual(px(orig, 5)); // skin untouched
    expect(px(a, 15)).not.toEqual(px(orig, 15)); // trousers band recoloured
    for (const y of [1, 15]) expect(px(a, y)).toEqual(snap(px(a, y)[0], px(a, y)[1], px(a, y)[2]));
    // an empty variant changes nothing
    const c = make();
    recolorRgba(c, w, h, w, { id: 'x', name: 'x' }, D.palettes);
    expect(Array.from(c)).toEqual(Array.from(orig));
  });
});

describe('barks and portraits', () => {
  it('every role has barks, every emote id exists, nothing is empty', () => {
    const ids = new Set(manifest.assets.map((a) => a.id));
    for (const r of D.roles.roles) expect(D.barks.roles[r.id]?.length, r.id).toBeGreaterThanOrEqual(5);
    const all = [...D.barks.generic, ...D.barks.tap, ...D.barks.levelUp, ...D.barks.equip, ...D.barks.lowLoyalty, ...Object.values(D.barks.roles).flat()];
    for (const b of all) {
      expect(b.text.length).toBeGreaterThan(2);
      if (b.emote) expect(ids.has(`vfx_emote_${b.emote.replace(/-/g, '_')}`), b.emote).toBe(true);
    }
  });

  it('portrait picker: protagonist look, story portrait, gacha art, role fallback chosen per id', () => {
    const s = state();
    s.player = { name: 'x', look: 2 };
    expect(brotherPortraitId(s, D, bro('player', 'daShou', { kind: 'story' }))).toBe('portrait_player_c');
    const story = D.storyBrothers.brothers[0];
    expect(brotherPortraitId(s, D, bro(story.id, story.role, { kind: 'story' }))).toBe(`portrait_story_${story.portrait ?? story.id}_neutral`);
    const g = bro('g1', 'daShou', { kind: 'gacha', gacha: { recruitId: D.gacha.recruits[0].role ? D.gacha.recruits[0].id : 'x', rarity: 'common', stars: 1 } });
    expect(brotherPortraitId(s, D, g)).toMatch(/^portrait_(recruit_|role_)/);
    const a = brotherPortraitId(s, D, bro('xd_1', 'junShi'));
    expect(a).toMatch(/^portrait_role_junShi_[abc]$/);
    expect(brotherPortraitId(s, D, bro('xd_1', 'junShi'))).toBe(a);
    const variants = new Set(Array.from({ length: 30 }, (_, i) => brotherPortraitId(s, D, bro(`xd_${i}`, 'junShi'))));
    expect(variants.size).toBe(3);
    for (const id of variants) expect(manifest.assets.some((x) => x.id === id)).toBe(true);
  });
});
