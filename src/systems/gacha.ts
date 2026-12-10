// 递烟招人: gacha pulls paid in 好烟. Rarity rates, soft/hard pity, a 10-pull guarantee, duplicates raising 星级,
// and the stat and battle effects of a recruit's passive. All numbers live in data/gacha.json. Pure, seeded.
import type { BrotherState, GachaBrotherInfo, GameState, PassiveDef, RarityDef, RecruitDef, Stats } from '../types';
import type { Rng } from '../core/rng';
import { fail, type GameData } from './data';
import { reputationRank } from './era';
import { grantSmokes, spendSmokes } from './smokes';
import { addTokens } from './rewards';

const STAT_KEYS: (keyof Stats)[] = ['attack', 'vitality', 'agility', 'wisdom'];

export type PullCount = 1 | 10;

export interface PullResult {
  recruit: RecruitDef;
  rarity: RarityDef;
  /** First time this recruit joined (false = a duplicate). */
  isNew: boolean;
  /** Stars after this pull. */
  stars: number;
  /** A duplicate of a max-star recruit paid this many 好烟 back instead of a star. */
  refund: number;
  /** The pull that triggered a guarantee, if any. */
  pity: 'hard' | 'ten' | null;
  /** Pity counter (pulls since the last 传说) right after this pull. */
  pityAfter: number;
  brotherId: string;
}

export type PullOutcome = { ok: true; results: PullResult[]; cost: number } | { ok: false; reason: string };

export const rarityOf = (data: GameData, id: string): RarityDef =>
  data.gacha.rarities.find((r) => r.id === id) ?? data.gacha.rarities[0];
export const recruitOf = (data: GameData, id: string): RecruitDef | undefined => data.gacha.recruits.find((r) => r.id === id);
export const passiveOf = (data: GameData, id: string | undefined): PassiveDef | undefined =>
  id ? data.gacha.passives.find((p) => p.id === id) : undefined;
const rarityIndex = (data: GameData, id: string): number => data.gacha.rarities.findIndex((r) => r.id === id);

export function pullCost(count: PullCount, data: GameData): number {
  return count === 10 ? data.gacha.cost.ten : data.gacha.cost.single;
}

/** Id of the 传说 rarity: the last one in the data file. */
const legendId = (data: GameData): string => data.gacha.rarities[data.gacha.rarities.length - 1].id;

/** 传说 chance of the next pull given `pityCounter` pulls since the last one: base, then climbing, then 100 % on the hard pity pull. */
export function legendChance(pityCounter: number, data: GameData): number {
  const base = data.gacha.rarities[data.gacha.rarities.length - 1].rate / 100;
  const n = pityCounter + 1; // the number of the pull being made
  const { hard, softStart, softStep } = data.gacha.pity;
  if (n >= hard) return 1;
  return Math.min(1, base + Math.max(0, n - softStart + 1) * softStep);
}

/** Rarity probabilities for the next pull (sums to 1). Pity raises 传说 and shrinks the rest proportionally; `minRarity` removes the lower ones. */
export function rarityOdds(pityCounter: number, data: GameData, minRarity?: string): { id: string; p: number }[] {
  const rs = data.gacha.rarities;
  const baseLegend = rs[rs.length - 1].rate / 100;
  const pl = legendChance(pityCounter, data);
  const scale = baseLegend >= 1 ? 0 : (1 - pl) / (1 - baseLegend);
  const odds = rs.map((r, i) => ({ id: r.id, p: i === rs.length - 1 ? pl : (r.rate / 100) * scale }));
  if (minRarity) {
    const min = rarityIndex(data, minRarity);
    for (let i = 0; i < min; i++) odds[i].p = 0;
    const total = odds.reduce((s, o) => s + o.p, 0);
    for (const o of odds) o.p /= total;
  }
  return odds;
}

function rollRarity(rng: Rng, pityCounter: number, data: GameData, minRarity?: string): string {
  const odds = rarityOdds(pityCounter, data, minRarity);
  let x = rng.next();
  for (const o of odds) {
    if (x < o.p) return o.id;
    x -= o.p;
  }
  return odds.filter((o) => o.p > 0).pop()!.id; // float edge
}

/** Level-1 stats of a new recruit: the current 名声 rank's mid quality x rarity multiplier x the role's stat weights. */
export function recruitBaseStats(state: GameState, recruit: RecruitDef, data: GameData): Stats {
  const [lo, hi] = data.systems.recruit.rankQuality[reputationRank(state.fame, data).id];
  const q = ((lo + hi) / 2) * data.gacha.qualityScale * rarityOf(data, recruit.rarity).statMult;
  const w = data.systems.recruit.roleStatWeights[recruit.role];
  const r = (x: number) => Math.max(1, Math.round(q * x));
  return { attack: r(w.attack), vitality: r(w.vitality), agility: r(w.agility), wisdom: r(w.wisdom) };
}

const brotherIdOf = (recruitId: string) => `gc_${recruitId}`;

function applyPull(state: GameState, recruit: RecruitDef, pity: PullResult['pity'], data: GameData): Omit<PullResult, 'pityAfter'> {
  const rarity = rarityOf(data, recruit.rarity);
  const id = brotherIdOf(recruit.id);
  const owned = state.brothers.find((b) => b.id === id);
  if (!owned) {
    state.brothers.push({
      id, kind: 'gacha', role: recruit.role, baseStats: recruitBaseStats(state, recruit, data), breakthroughs: [], level: 1,
      loyalty: data.loyalty.startValue, assignment: { kind: 'idle' }, gear: {},
      gacha: { recruitId: recruit.id, rarity: recruit.rarity, stars: 1 },
    });
    return { recruit, rarity, isNew: true, stars: 1, refund: 0, pity, brotherId: id };
  }
  const info = owned.gacha as GachaBrotherInfo;
  if (info.stars < data.gacha.maxStars) {
    info.stars += 1;
    return { recruit, rarity, isNew: false, stars: info.stars, refund: 0, pity, brotherId: id };
  }
  const refund = grantSmokes(state, rarity.maxStarRefund, 'refund');
  addTokens(state, rarity.id, data); // S20: a keepsake that can be turned in for a 突破 item
  return { recruit, rarity, isNew: false, stars: info.stars, refund, pity, brotherId: id };
}

/**
 * Pays 好烟 and pulls once or ten times. A 10-pull's last pull is at least `tenPullMinRarity` when nothing better
 * came up; the 传说 pity counter runs across pulls and resets on every 传说. Uses the caller's seeded RNG.
 */
export function pull(state: GameState, count: PullCount, rng: Rng, data: GameData): PullOutcome {
  const cost = pullCost(count, data);
  if (state.smokes < cost) return fail('not enough 好烟') as PullOutcome;
  if (!data.gacha.recruits.length) return fail('empty pool') as PullOutcome;
  spendSmokes(state, cost);
  const legend = legendId(data);
  const results: PullResult[] = [];
  let bestSoFar = -1;
  for (let i = 0; i < count; i++) {
    const g = state.gacha;
    const hardPity = g.pityLegend + 1 >= data.gacha.pity.hard;
    const needMin = count === 10 && i === 9 && bestSoFar < rarityIndex(data, data.gacha.tenPullMinRarity);
    const rarityId = rollRarity(rng, g.pityLegend, data, needMin ? data.gacha.tenPullMinRarity : undefined);
    const pool = data.gacha.recruits.filter((r) => r.rarity === rarityId);
    const recruit = rng.pick(pool.length ? pool : data.gacha.recruits);
    g.pulls += 1;
    if (recruit.rarity === legend) {
      g.pityLegend = 0;
      g.legends += 1;
    } else {
      g.pityLegend += 1;
    }
    bestSoFar = Math.max(bestSoFar, rarityIndex(data, recruit.rarity));
    const applied = applyPull(state, recruit, hardPity && recruit.rarity === legend ? 'hard' : needMin ? 'ten' : null, data);
    results.push({ ...applied, pityAfter: g.pityLegend });
  }
  return { ok: true, results, cost };
}

// --- recruit effects ---------------------------------------------------------------------------------------

/** Current value of a passive at `stars` (base + perStar for each star above 1). */
export function passiveValue(p: PassiveDef, stars: number): number {
  const base = p.params.pct ?? (p.params.gauge ?? 0);
  return base + (p.perStar ?? 0) * Math.max(0, stars - 1);
}

/** Stat multiplier of a star level: +starStatBonus of the base stats for each star above 1. */
export function starMultiplier(stars: number, data: GameData): number {
  return 1 + data.gacha.starStatBonus * Math.max(0, stars - 1);
}

/**
 * What a gacha 兄弟 adds to its stats: a multiplier per stat (stars, plus a 'stat' passive) and a flat 身法 bonus
 * (a 'crit' passive: +x % crit = x / 100 / perAgility 身法). The other passive kinds only act in battle (see gachaUnitMods).
 */
export function gachaStatEffects(b: BrotherState, data: GameData): { mult: Stats; flatAgility: number } {
  const info = b.gacha;
  const star = info ? starMultiplier(info.stars, data) : 1;
  const mult: Stats = { attack: star, vitality: star, agility: star, wisdom: star };
  let flatAgility = 0;
  const p = info ? passiveOf(data, recruitOf(data, info.recruitId)?.passive) : undefined;
  if (info && p) {
    const v = passiveValue(p, info.stars);
    if (p.kind === 'stat' && p.params.stat && STAT_KEYS.includes(p.params.stat as keyof Stats)) mult[p.params.stat as keyof Stats] *= 1 + v / 100;
    else if (p.kind === 'crit') flatAgility = v / 100 / data.battle.crit.perAgility;
  }
  return { mult, flatAgility };
}

/** Battle-only effects of a gacha 兄弟. Fields line up with BattleUnit; src/battle reads them once the lead wires it (docs/S16-battle-wiring.md). */
export interface GachaUnitMods {
  /** Stronger 绝技 variant replacing the role's. */
  ultimateId?: string;
  /** Fraction of damage dealt healed (0..1). */
  lifesteal?: number;
  /** Fraction (0..1) of the action gauge filled at the start of the battle. */
  firstStrikeGauge?: number;
  /** Pixel tint (0xRRGGBB) of the unit sheet. */
  tint?: number;
}

export function gachaUnitMods(b: BrotherState, data: GameData): GachaUnitMods {
  const info = b.gacha;
  if (b.kind !== 'gacha' || !info) return {};
  const mods: GachaUnitMods = { tint: rarityOf(data, info.rarity).tint };
  const recruit = recruitOf(data, info.recruitId);
  if (recruit?.signature) mods.ultimateId = recruit.signature;
  const p = passiveOf(data, recruit?.passive);
  if (!p) return mods;
  const v = passiveValue(p, info.stars);
  if (p.kind === 'ultimate' && p.params.skillId && !recruit?.signature) mods.ultimateId = p.params.skillId;
  else if (p.kind === 'lifesteal') mods.lifesteal = v / 100;
  else if (p.kind === 'firstStrike') mods.firstStrikeGauge = Math.min(1, v / 100);
  return mods;
}

/** Everything the UI shows about a gacha 兄弟. */
export function gachaCard(b: BrotherState, data: GameData): { recruit: RecruitDef; rarity: RarityDef; stars: number; passive?: PassiveDef; passiveText?: string } | null {
  const info = b.gacha;
  const recruit = info && recruitOf(data, info.recruitId);
  if (!info || !recruit) return null;
  const passive = passiveOf(data, recruit.passive);
  return {
    recruit, rarity: rarityOf(data, info.rarity), stars: info.stars, passive,
    passiveText: passive ? passive.text.replace('{v}', String(Math.round(passiveValue(passive, info.stars) * 10) / 10)) : undefined,
  };
}

/** Recruit ids the player already has (for the collection grid). */
export function ownedRecruitIds(state: GameState): Set<string> {
  return new Set(state.brothers.filter((b) => b.gacha).map((b) => (b.gacha as GachaBrotherInfo).recruitId));
}
