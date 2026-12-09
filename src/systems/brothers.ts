// 兄弟: stats, growth, 义气, assignments, gear and recruiting.
import type { BrotherState, GameState, Stats } from '../types';
import type { Rng } from '../core/rng';
import { OK, fail, type GameData, type Result } from './data';
import { brotherLevelUpCost, spend } from './economy';
import { currentEra, currentEraNumber, rankIndex, reputationRank } from './era';
import { gachaStatEffects } from './gacha';
import { discounted } from './patrons';

const STAT_KEYS: (keyof Stats)[] = ['attack', 'vitality', 'agility', 'wisdom'];

export function findBrother(state: GameState, id: string): BrotherState | undefined {
  return state.brothers.find((b) => b.id === id);
}

export function clampLoyalty(v: number, data: GameData): number {
  return Math.min(data.loyalty.max, Math.max(data.loyalty.min, v));
}

export function addLoyalty(b: BrotherState, amount: number, data: GameData): void {
  b.loyalty = clampLoyalty(b.loyalty + amount, data);
}

/** Loyalty ≥ 80: +10% stats. */
export function loyaltyStatMultiplier(b: BrotherState, data: GameData): number {
  return b.loyalty >= data.loyalty.highThreshold ? 1 + data.loyalty.highStatBonus : 1;
}

/** Loyalty < 30: work (managing, guarding) at half output. */
export function loyaltyOutput(b: BrotherState, data: GameData): number {
  return b.loyalty < data.loyalty.lowThreshold ? data.loyalty.lowOutputMultiplier : 1;
}

/** Gear tier of an item id "<slot>_t<tier>", or 0. */
export function gearTier(itemId: string | undefined): number {
  const m = itemId ? /_t(\d+)/.exec(itemId) : null;
  return m ? Number(m[1]) : 0;
}

/** Current stats: base × level growth × gear (per slot stat) × loyalty bonus. */
export function brotherStats(b: BrotherState, data: GameData): Stats {
  const growth = 1 + data.systems.stats.growthPerLevel * (b.level - 1);
  const loy = loyaltyStatMultiplier(b, data);
  const out: Stats = { ...b.baseStats };
  const gc = b.kind === 'gacha' ? gachaStatEffects(b, data) : null; // 星级 and passive (S16)
  for (const k of STAT_KEYS) {
    let gear = 1;
    for (const [slot, stats] of Object.entries(data.systems.stats.gearSlotStats)) {
      if (!stats.includes(k)) continue;
      const tier = data.gear.tiers.find((t) => t.tier === gearTier(b.gear[slot as keyof BrotherState['gear']]));
      if (tier) gear *= tier.statMultiplier;
    }
    out[k] = b.baseStats[k] * growth * gear * loy * (gc ? gc.mult[k] : 1) + (gc && k === 'agility' ? gc.flatAgility : 0);
  }
  return out;
}

/** HP = 10 × 体魄 + 5 × level. */
export function maxHp(stats: Stats, level: number, data: GameData): number {
  return data.battle.hp.perVitality * stats.vitality + data.battle.hp.perLevel * level;
}

/** power = 武力 + 0.2 × HP + 2 × 身法 + 0.8 × 智谋. */
export function unitPower(stats: Stats, level: number, data: GameData): number {
  const w = data.battle.power;
  return w.attack * stats.attack + w.hp * maxHp(stats, level, data) + w.agility * stats.agility + w.wisdom * stats.wisdom;
}

export function brotherPower(b: BrotherState, data: GameData): number {
  return unitPower(brotherStats(b, data), b.level, data);
}

export function squadPower(brothers: BrotherState[], data: GameData): number {
  return brothers.reduce((sum, b) => sum + brotherPower(b, data), 0);
}

export function squadMembers(state: GameState): BrotherState[] {
  return state.brothers.filter((b) => b.assignment.kind === 'squad');
}

// --- growth ---------------------------------------------------------------

/** Level 10 and 20 need a 突破 (item "breakthrough_<level>", era unlock) before going past them. */
export function breakthroughBlock(b: BrotherState, data: GameData): string | null {
  const gate = data.roles.breakthroughs.find((g) => g.level === b.level);
  if (!gate || b.breakthroughs.includes(gate.level)) return null;
  return gate.name;
}

export function levelUpCost(state: GameState, b: BrotherState, data: GameData): number {
  return discounted(state, brotherLevelUpCost(b.level, currentEra(state, data).costMultiplier, data), data);
}

export function levelUp(state: GameState, id: string, data: GameData): Result {
  const b = findBrother(state, id);
  if (!b) return fail('no such 兄弟');
  if (b.level >= data.roles.levelCap) return fail('at level cap');
  if (breakthroughBlock(b, data)) return fail('needs 突破');
  if (!spend(state, levelUpCost(state, b, data))) return fail('not enough money');
  b.level += 1;
  state.stats.levelUps = (state.stats.levelUps ?? 0) + 1;
  return OK;
}

/** Spends the "breakthrough_<level>" item; the era must have unlocked that breakthrough. */
export function breakthrough(state: GameState, id: string, data: GameData): Result {
  const b = findBrother(state, id);
  if (!b) return fail('no such 兄弟');
  const gate = data.roles.breakthroughs.find((g) => g.level === b.level);
  if (!gate || b.breakthroughs.includes(gate.level)) return fail('no 突破 available');
  if (currentEraNumber(state, data) < gate.unlockEra) return fail('era has not unlocked this 突破');
  const key = `breakthrough_${gate.level}`;
  if ((state.items[key] ?? 0) < 1) return fail('missing 突破 item');
  state.items[key] -= 1;
  b.breakthroughs.push(gate.level);
  return OK;
}

// --- 义气 -----------------------------------------------------------------

/** Pays a bonus: moneyPerPoint × era multiplier per loyalty point. Returns points gained. */
export function payBrother(state: GameState, id: string, points: number, data: GameData): Result {
  const b = findBrother(state, id);
  if (!b) return fail('no such 兄弟');
  const cost = points * data.systems.loyalty.moneyPerPoint * currentEra(state, data).costMultiplier;
  if (!spend(state, cost)) return fail('not enough money');
  addLoyalty(b, points, data);
  return OK;
}

/** Each hour, a 兄弟 below the low threshold may leave. Returns the ids who left. */
export function rollDepartures(state: GameState, hours: number, rng: Rng, data: GameData): string[] {
  const gone: string[] = [];
  const p = 1 - (1 - data.loyalty.leaveChancePerHour) ** Math.max(0, hours);
  for (const b of [...state.brothers]) {
    if (b.kind !== 'recruit' || b.loyalty >= data.loyalty.lowThreshold) continue; // story 兄弟 stay (story handles them); gacha 兄弟 were won over and stay too
    if (rng.chance(p)) gone.push(b.id);
  }
  state.brothers = state.brothers.filter((b) => !gone.includes(b.id));
  return gone;
}

// --- assignments ------------------------------------------------------------

export function assign(state: GameState, id: string, to: BrotherState['assignment'], data: GameData): Result {
  const b = findBrother(state, id);
  if (!b) return fail('no such 兄弟');
  if (b.assignment.kind === 'favor') return fail('away on a favor');
  if (to.kind === 'squad') {
    if (b.assignment.kind !== 'squad' && squadMembers(state).length >= data.battle.squadMax) return fail('squad is full');
  } else if (to.kind === 'manager') {
    if (!state.businesses[to.businessId]) return fail('business not built');
    if (state.brothers.some((o) => o.id !== id && o.assignment.kind === 'manager' && o.assignment.businessId === to.businessId)) {
      return fail('business already has a manager');
    }
  } else if (to.kind === 'guard') {
    if (!state.turf[to.nodeId]?.owned) return fail('node not owned');
  } else if (to.kind === 'favor') {
    return fail('use startRequest');
  }
  b.assignment = to;
  return OK;
}

// --- gear -------------------------------------------------------------------

export function gearItemId(slot: string, tier: number): string {
  return `${slot}_t${tier}`;
}

export function gearPrice(tier: number, data: GameData): number {
  return data.systems.gear.baseCost * data.systems.gear.tierGrowth ** (tier - 1);
}

/** Buys one gear item into the inventory. Tier is limited by the era; price scales with the era multiplier. */
export function buyGear(state: GameState, slot: string, tier: number, data: GameData): Result {
  if (!data.gear.slots.includes(slot)) return fail('unknown slot');
  if (!data.gear.tiers.some((t) => t.tier === tier)) return fail('unknown tier');
  if (tier > currentEra(state, data).maxGearTier) return fail('tier not unlocked');
  const cost = discounted(state, gearPrice(tier, data) * currentEra(state, data).costMultiplier, data);
  if (!spend(state, cost)) return fail('not enough money');
  const id = gearItemId(slot, tier);
  state.items[id] = (state.items[id] ?? 0) + 1;
  return OK;
}

/** Equips an inventory item; the previous item returns to the inventory. */
export function equipGear(state: GameState, brotherId: string, itemId: string, data: GameData): Result {
  const b = findBrother(state, brotherId);
  if (!b) return fail('no such 兄弟');
  const slot = data.gear.slots.find((s) => itemId.startsWith(`${s}_t`));
  if (!slot || !gearTier(itemId)) return fail('not a gear item');
  if ((state.items[itemId] ?? 0) < 1) return fail('not in inventory');
  const key = slot as keyof BrotherState['gear'];
  const prev = b.gear[key];
  state.items[itemId] -= 1;
  if (prev) state.items[prev] = (state.items[prev] ?? 0) + 1;
  b.gear[key] = itemId;
  return OK;
}

// --- recruiting -------------------------------------------------------------

export function recruitCost(state: GameState, data: GameData): number {
  return discounted(state, data.systems.recruit.baseCost * currentEra(state, data).costMultiplier, data);
}

/** Roles the player's 名声 rank allows recruiting. */
export function recruitableRoles(state: GameState, data: GameData): string[] {
  const rank = rankIndex(reputationRank(state.fame, data).id, data);
  return data.roles.roles
    .filter((r) => rankIndex(data.systems.recruit.roleMinRank[r.id] ?? 'nobody', data) <= rank)
    .map((r) => r.id);
}

/** Buys a generic 小弟 of `role` with rolled stats (quality range depends on 名声 rank). */
export function recruit(state: GameState, role: string, rng: Rng, data: GameData): Result & { id?: string } {
  if (!currentEra(state, data).recruiting) return fail('recruiting closed');
  if (!recruitableRoles(state, data).includes(role)) return fail('rank too low for this role');
  if (!spend(state, recruitCost(state, data))) return fail('not enough money');
  const [lo, hi] = data.systems.recruit.rankQuality[reputationRank(state.fame, data).id];
  const q = rng.int(lo, hi);
  const w = data.systems.recruit.roleStatWeights[role];
  const baseStats: Stats = {
    attack: Math.max(1, Math.round(q * w.attack)),
    vitality: Math.max(1, Math.round(q * w.vitality)),
    agility: Math.max(1, Math.round(q * w.agility)),
    wisdom: Math.max(1, Math.round(q * w.wisdom)),
  };
  state.stats.recruited += 1;
  const id = `xd_${state.stats.recruited}`;
  state.brothers.push({
    id, kind: 'recruit', role, baseStats, breakthroughs: [], level: 1, loyalty: data.loyalty.startValue,
    assignment: { kind: 'idle' }, gear: {},
  });
  return { ok: true, id };
}
