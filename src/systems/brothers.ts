// 兄弟: stats, growth, 义气, assignments, gear and recruiting.
import type { BrotherState, GameState, Stats } from '../types';
import type { Rng } from '../core/rng';
import { OK, fail, type GameData, type Result } from './data';
import { brotherLevelUpCost, spend } from './economy';
import { currentEra, currentEraNumber, rankIndex, reputationRank } from './era';
import { gachaStatEffects } from './gacha';
import { gearTotals } from './gearItems';
import { pickNickname } from './nicknames';
import { discounted } from './patrons';
import { levelReached } from './rewards';
import { slotsLeftAt } from './jobs';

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

/** Current stats: base × level growth × gear (slot multiplier and affix/set %) × loyalty bonus. */
export function brotherStats(b: BrotherState, data: GameData): Stats {
  const growth = 1 + data.systems.stats.growthPerLevel * (b.level - 1);
  const loy = loyaltyStatMultiplier(b, data);
  const out: Stats = { ...b.baseStats };
  const gc = b.kind === 'gacha' ? gachaStatEffects(b, data) : null; // 星级 and passive (S16)
  const gear = gearTotals(b, data); // S17: dropped items
  const flatAgility = (gc ? gc.flatAgility : 0) + gear.crit / 100 / data.battle.crit.perAgility;
  for (const k of STAT_KEYS) {
    out[k] = b.baseStats[k] * growth * gear.slotMult[k] * (1 + gear.pct[k] / 100) * loy * (gc ? gc.mult[k] : 1) + (k === 'agility' ? flatAgility : 0);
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
  if (b.kind === 'recruit') return null; // cash-hired 小弟 never need a 突破: they just stop at their own cap
  const gate = data.roles.breakthroughs.find((g) => g.level === b.level);
  if (!gate || b.breakthroughs.includes(gate.level)) return null;
  return gate.name;
}

/** Level cap: cash-hired 小弟 stop early (and never need a 突破); everybody else goes to the role cap. */
export function levelCapOf(b: BrotherState, data: GameData): number {
  return b.kind === 'recruit' ? Math.min(data.roles.levelCap, data.systems.recruit.levelCap) : data.roles.levelCap;
}

export function levelUpCost(state: GameState, b: BrotherState, data: GameData): number {
  return discounted(state, brotherLevelUpCost(b.level, currentEra(state, data).costMultiplier, data), data);
}

export function levelUp(state: GameState, id: string, data: GameData): Result {
  const b = findBrother(state, id);
  if (!b) return fail('no such 兄弟');
  if (b.level >= levelCapOf(b, data)) return fail('at level cap');
  if (breakthroughBlock(b, data)) return fail('needs 突破');
  if (!spend(state, levelUpCost(state, b, data))) return fail('not enough money');
  b.level += 1;
  state.stats.levelUps = (state.stats.levelUps ?? 0) + 1;
  levelReached(state, b.level, data); // S20: 好烟 milestones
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
  } else if (to.kind === 'guard' || to.kind === 'collector') {
    if (!state.turf[to.nodeId]?.owned) return fail('node not owned');
    const same = b.assignment.kind === to.kind && (b.assignment as { nodeId: string }).nodeId === to.nodeId;
    if (!same && slotsLeftAt(state, to.kind, to.nodeId, data) <= 0) return fail('no free job slot');
  } else if (to.kind === 'planner' || to.kind === 'runner') {
    if (b.assignment.kind !== to.kind && slotsLeftAt(state, to.kind, undefined, data) <= 0) return fail('no free job slot');
  } else if (to.kind === 'favor') {
    return fail('use startRequest');
  }
  b.assignment = to;
  return OK;
}

// --- recruiting -------------------------------------------------------------

/** Cash-hired 小弟 currently on the roster (they set the price of the next one). */
export function hiredCount(state: GameState): number {
  return state.brothers.filter((b) => b.kind === 'recruit').length;
}

/** S20: baseCost × era multiplier × growth ^ (小弟 already hired with cash). */
export function recruitCost(state: GameState, data: GameData): number {
  const r = data.systems.recruit;
  return discounted(state, r.baseCost * currentEra(state, data).costMultiplier * r.costGrowth ** hiredCount(state), data);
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
  const q = rng.int(lo, hi) * data.systems.recruit.statMult; // S20: a hired 小弟 is a weak fighter, meant for a job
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
    assignment: { kind: 'idle' }, gear: {}, nick: pickNickname(state, rng, data),
  });
  return { ok: true, id };
}
