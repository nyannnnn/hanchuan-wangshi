// S17: dropped gear. Items have a tier, a base (name, icon, set), a stat multiplier and 0–3 affixes.
// Pure logic (no DOM). Drops use a seeded RNG derived from the save, so a given save always rolls the same items.
import { Rng } from '../core/rng';
import type {
  BrotherState, GameState, GearAffixDef, GearBaseDef, GearEffect, GearEffectKind, GearItem, GearSetDef, GearTierDef, Stats, TurfNodeDef,
} from '../types';
import { OK, fail, type GameData, type Result } from './data';
import { currentEra } from './era';
import { grantSmokes } from './smokes';

export const STAT_OF_PCT: Partial<Record<GearEffectKind, keyof Stats>> = {
  attackPct: 'attack', vitalityPct: 'vitality', agilityPct: 'agility', wisdomPct: 'wisdom',
};

export function createGearState(): GameState['gear'] {
  return { bag: [], seq: 0, rolls: 0, lastDrops: [] };
}

export function gearBase(data: GameData, id: string): GearBaseDef | undefined {
  return data.gear.bases.find((b) => b.id === id);
}

export function gearTierDef(data: GameData, tier: number): GearTierDef {
  return data.gear.tiers.find((t) => t.tier === tier) ?? data.gear.tiers[0];
}

export function gearSet(data: GameData, id: string | undefined): GearSetDef | undefined {
  return id ? data.gear.sets.find((s) => s.id === id) : undefined;
}

/** The set a base belongs to, if any. */
export function itemSet(data: GameData, item: GearItem): GearSetDef | undefined {
  return gearSet(data, gearBase(data, item.base)?.set);
}

export function itemName(data: GameData, item: GearItem): string {
  return gearBase(data, item.base)?.name ?? item.base;
}

export function itemIcon(data: GameData, item: GearItem): string {
  return gearBase(data, item.base)?.icon ?? 'icon_gear_pipe';
}

export function affixDef(data: GameData, kind: GearEffectKind): GearAffixDef | undefined {
  return data.gear.affixes.find((a) => a.kind === kind);
}

/** "武力 +4.5%" for one effect. */
export function effectText(data: GameData, e: GearEffect): string {
  const fmt = affixDef(data, e.kind)?.fmt ?? `${e.kind} {v}`;
  return fmt.replace('{v}', String(Math.round(e.value * 10) / 10));
}

// --- stat math ------------------------------------------------------------------------------------------------

export interface GearTotals {
  /** Product of the equipped items' multipliers for stats of the slot (see systems.stats.gearSlotStats). */
  slotMult: Stats;
  /** Sum of % bonuses per stat (affixes and set bonuses). */
  pct: Stats;
  /** +% crit chance (affixes). */
  crit: number;
  /** Fraction of damage healed. */
  lifesteal: number;
  /** Starting action gauge, 0..1. */
  firstStrike: number;
  /** Extra energy per hit, as a fraction. */
  energyGain: number;
}

export interface SetProgress {
  set: GearSetDef;
  count: number;
  /** Bonus thresholds reached. */
  active: number[];
}

/** How many pieces of each named set a 兄弟 wears, and which bonuses are on. */
export function setProgress(b: BrotherState, data: GameData): SetProgress[] {
  const counts = new Map<string, number>();
  for (const it of Object.values(b.gear)) {
    if (!it) continue;
    const s = itemSet(data, it);
    if (s) counts.set(s.id, (counts.get(s.id) ?? 0) + 1);
  }
  return [...counts].map(([id, count]) => {
    const set = gearSet(data, id) as GearSetDef;
    return { set, count, active: set.bonuses.filter((x) => count >= x.pieces).map((x) => x.pieces) };
  });
}

function addEffect(t: GearTotals, e: GearEffect): void {
  const stat = STAT_OF_PCT[e.kind];
  if (stat) t.pct[stat] += e.value;
  else if (e.kind === 'crit') t.crit += e.value;
  else if (e.kind === 'lifesteal') t.lifesteal += e.value / 100;
  else if (e.kind === 'firstStrike') t.firstStrike += e.value / 100;
  else if (e.kind === 'energyGain') t.energyGain += e.value / 100;
}

export function emptyTotals(): GearTotals {
  const z = (): Stats => ({ attack: 0, vitality: 0, agility: 0, wisdom: 0 });
  const one = (): Stats => ({ attack: 1, vitality: 1, agility: 1, wisdom: 1 });
  return { slotMult: one(), pct: z(), crit: 0, lifesteal: 0, firstStrike: 0, energyGain: 0 };
}

/** Everything a 兄弟's worn gear adds: slot multipliers, affix and set-bonus effects. */
export function gearTotals(b: BrotherState, data: GameData): GearTotals {
  const t = emptyTotals();
  for (const [slot, stats] of Object.entries(data.systems.stats.gearSlotStats)) {
    const it = b.gear[slot as keyof BrotherState['gear']];
    if (!it) continue;
    for (const k of stats as (keyof Stats)[]) t.slotMult[k] *= it.mult;
  }
  for (const it of Object.values(b.gear)) {
    if (!it) continue;
    for (const e of it.affixes) addEffect(t, e);
  }
  for (const p of setProgress(b, data)) {
    for (const bonus of p.set.bonuses) if (p.count >= bonus.pieces) for (const e of bonus.effects) addEffect(t, e);
  }
  return t;
}

/** Battle-only fields (lifesteal, firstStrikeGauge, energyGain) that worn gear adds; undefined fields are absent. */
export function gearUnitMods(b: BrotherState, data: GameData): { lifesteal?: number; firstStrikeGauge?: number; energyGain?: number } {
  const t = gearTotals(b, data);
  const out: { lifesteal?: number; firstStrikeGauge?: number; energyGain?: number } = {};
  if (t.lifesteal > 0) out.lifesteal = t.lifesteal;
  if (t.firstStrike > 0) out.firstStrikeGauge = Math.min(1, t.firstStrike);
  if (t.energyGain > 0) out.energyGain = t.energyGain;
  return out;
}

// --- rolling ----------------------------------------------------------------------------------------------------

const r1 = (n: number) => Math.round(n * 10) / 10;

function pickWeighted<T>(rng: Rng, items: T[], weight: (t: T) => number): T {
  const total = items.reduce((s, i) => s + weight(i), 0);
  let x = rng.next() * total;
  for (const i of items) {
    x -= weight(i);
    if (x < 0) return i;
  }
  return items[items.length - 1];
}

/** Rolls one item of `tier` (slot random unless given). `uid` is filled in by addToBag. */
export function rollItem(rng: Rng, tier: number, data: GameData, slot?: string): GearItem {
  const g = data.gear;
  const td = gearTierDef(data, tier);
  const sl = slot ?? rng.pick(g.slots);
  const pool = g.bases.filter((b) => b.slot === sl);
  const sets = pool.filter((b) => b.set);
  const base = sets.length && rng.chance(g.drops.setBias) ? rng.pick(sets) : rng.pick(pool);
  const mult = Math.round(td.statMultiplier * (1 + rng.range(-g.drops.rollSpread, g.drops.rollSpread)) * 1000) / 1000;
  const n = rng.int(td.affixCount[0], td.affixCount[1]);
  const allowed = (g.drops.affixSlots[sl] ?? []).map((id) => g.affixes.find((a) => a.id === id)).filter((a): a is GearAffixDef => !!a);
  const affixes: GearEffect[] = [];
  const left = [...allowed];
  for (let i = 0; i < n && left.length; i++) {
    const a = pickWeighted(rng, left, (x) => x.weight);
    left.splice(left.indexOf(a), 1);
    affixes.push({ kind: a.kind, value: r1(rng.range(a.min, a.max) * td.affixScale) });
  }
  return { uid: '', base: base.id, slot: sl, tier, mult, affixes };
}

/** Tier weights of the era a node's district belongs to. */
export function dropWeights(node: TurfNodeDef, data: GameData): number[] {
  const era = data.turf.districts.find((d) => d.id === node.district)?.era ?? data.eras.eras.length;
  const w = data.gear.drops.eraTierWeights;
  return w[Math.min(w.length, Math.max(1, era)) - 1];
}

export function rollTier(rng: Rng, weights: number[], minTier = 1): number {
  const ws = weights.map((w, i) => (i + 1 >= minTier ? w : 0));
  if (ws.every((w) => w <= 0)) return minTier;
  return pickWeighted(rng, ws.map((w, i) => ({ w, tier: i + 1 })), (x) => x.w).tier;
}

/** The RNG for the next drop roll: derived from the save's seed and roll counter (never touches state.rngState). */
export function dropRng(state: GameState): Rng {
  state.gear.rolls += 1;
  return new Rng((state.rngState ^ Math.imul(state.gear.rolls, 0x9e3779b1) ^ Math.imul(state.stats.battlesWon + 1, 0x85ebca6b)) >>> 0);
}

/** S22: one item from outside the turf map (brawls, walkers, goals): current-era weights, at least minTier, capped by the era. */
export function grantEraItem(state: GameState, data: GameData, minTier = 1): GearItem {
  const era = currentEra(state, data);
  const w = data.gear.drops.eraTierWeights;
  const weights = w[Math.min(w.length, Math.max(1, era.era)) - 1].map((x, i) => (i + 1 <= era.maxGearTier ? x : 0));
  const rng = dropRng(state);
  const item = addToBag(state, rollItem(rng, Math.min(era.maxGearTier, rollTier(rng, weights, minTier)), data));
  state.gear.lastDrops = [item];
  autoTrim(state, data);
  return item;
}

/** Puts an item in the bag (assigns its uid). */
export function addToBag(state: GameState, item: GearItem): GearItem {
  state.gear.seq += 1;
  const it = { ...item, uid: `g${state.gear.seq}` };
  state.gear.bag.push(it);
  return it;
}

export type DropKind = 'first' | 'sweep' | 'sweep_rewarded';

/** Items a node pays: first clear 1 (boss 2, at least tier bossMinTier for the best one), a sweep has a chance of 1. */
export function rollDrops(state: GameState, node: TurfNodeDef, kind: DropKind, data: GameData): GearItem[] {
  const d = data.gear.drops;
  const rng = dropRng(state);
  const weights = dropWeights(node, data);
  const out: GearItem[] = [];
  if (kind === 'first') {
    const n = node.eraBoss ? d.firstClear.boss : d.firstClear.node;
    for (let i = 0; i < n; i++) out.push(rollItem(rng, rollTier(rng, weights, node.eraBoss && i === 0 ? d.bossMinTier : 1), data));
  } else if (rng.chance(kind === 'sweep_rewarded' ? d.sweepRewardedChance ?? d.sweepChance : d.sweepChance)) {
    out.push(rollItem(rng, rollTier(rng, weights), data));
  }
  return out;
}

/** Rolls and stores drops; the list is kept in state.gear.lastDrops for the result screen. */
export function grantDrops(state: GameState, node: TurfNodeDef, kind: DropKind, data: GameData): GearItem[] {
  const items = rollDrops(state, node, kind, data).map((it) => addToBag(state, it));
  state.gear.lastDrops = items;
  autoTrim(state, data);
  return items;
}

/** Keeps the bag under bagMax by salvaging the lowest-tier unlocked extras. */
function autoTrim(state: GameState, data: GameData): void {
  while (state.gear.bag.length > data.gear.bagMax) {
    const worst = [...state.gear.bag].sort((a, b) => a.tier - b.tier || a.mult - b.mult)[0];
    salvageItems(state, [worst.uid], data);
  }
}

// --- bag, equip, salvage ----------------------------------------------------------------------------------------

export function bagItem(state: GameState, uid: string): GearItem | undefined {
  return state.gear.bag.find((i) => i.uid === uid);
}

/** Wears a bag item; the previous item of that slot goes back to the bag. */
export function equipItem(state: GameState, brotherId: string, uid: string, data: GameData): Result {
  const b = state.brothers.find((x) => x.id === brotherId);
  if (!b) return fail('no such 兄弟');
  const item = bagItem(state, uid);
  if (!item) return fail('not in bag');
  if (!data.gear.slots.includes(item.slot)) return fail('unknown slot');
  const key = item.slot as keyof BrotherState['gear'];
  const prev = b.gear[key];
  state.gear.bag = state.gear.bag.filter((i) => i.uid !== uid);
  if (prev) state.gear.bag.push(prev);
  b.gear[key] = item;
  return OK;
}

/** Takes a worn item off into the bag. */
export function unequipItem(state: GameState, brotherId: string, slot: string): Result {
  const b = state.brothers.find((x) => x.id === brotherId);
  if (!b) return fail('no such 兄弟');
  const key = slot as keyof BrotherState['gear'];
  const it = b.gear[key];
  if (!it) return fail('nothing worn');
  delete b.gear[key];
  state.gear.bag.push(it);
  return OK;
}

/** ¥ and 好烟 a salvage pays for one item. */
export function salvageValue(state: GameState, item: GearItem, data: GameData): { money: number; smokes: number } {
  const td = gearTierDef(data, item.tier);
  return { money: td.salvage.money * 100 * currentEra(state, data).costMultiplier, smokes: td.salvage.smokes };
}

/** Breaks bag items down for money and 好烟 (worn items are never touched). Returns what was paid. */
export function salvageItems(state: GameState, uids: string[], data: GameData): { money: number; smokes: number; count: number } {
  let money = 0;
  let smokes = 0;
  let count = 0;
  for (const uid of new Set(uids)) {
    const it = bagItem(state, uid);
    if (!it) continue;
    const v = salvageValue(state, it, data);
    money += v.money;
    smokes += v.smokes;
    count += 1;
    state.gear.bag = state.gear.bag.filter((i) => i.uid !== uid);
  }
  state.money += money;
  state.stats.totalMoneyEarned += money;
  if (smokes > 0) grantSmokes(state, smokes, 'salvage');
  return { money, smokes, count };
}

// --- sorting and filtering for the inventory list -------------------------------------------------------------------

export type GearSort = 'tier' | 'mult' | 'slot' | 'new';

export function sortedBag(bag: GearItem[], sort: GearSort, slot: string | null, data: GameData): GearItem[] {
  const slots = data.gear.slots;
  const seqOf = (i: GearItem) => Number(i.uid.slice(1)) || 0;
  const list = bag.filter((i) => !slot || i.slot === slot);
  const score = (i: GearItem) => i.mult + i.affixes.length * 0.01;
  return list.sort((a, b) => {
    if (sort === 'new') return seqOf(b) - seqOf(a);
    if (sort === 'slot') return slots.indexOf(a.slot) - slots.indexOf(b.slot) || b.tier - a.tier || score(b) - score(a);
    if (sort === 'mult') return score(b) - score(a);
    return b.tier - a.tier || score(b) - score(a) || seqOf(b) - seqOf(a);
  });
}
