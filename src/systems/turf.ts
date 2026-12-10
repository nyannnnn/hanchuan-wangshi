// Turf map: taking and sweeping nodes, passive income, guards and counterattacks.
import type { Rng } from '../core/rng';
import type { GameState, TurfNodeDef } from '../types';
import { OK, fail, type GameData, type Result } from './data';
import { bossPower, earn, nodePower } from './economy';
import { currentEra, currentEraNumber } from './era';
import { brotherPower, loyaltyOutput } from './brothers';
import { addHeat } from './heat';
import { grantSmokes } from './smokes';
import { grantDrops } from './gearItems';
import { baseIncomePerSec, dayKey } from './hustle';
import { bossFirstClear } from './rewards';
import { collectorBonus, guardDefenseMult } from './jobs';

export function findNode(data: GameData, id: string): TurfNodeDef | undefined {
  return data.turf.nodes.find((n) => n.id === id);
}

export function districtEra(data: GameData, districtId: string): number {
  return data.turf.districts.find((d) => d.id === districtId)?.era ?? 99;
}

/** Enemy power of a node: P0 × 1.08^k, and 1.5× that at an era boss node. */
export function enemyPowerAt(node: TurfNodeDef, data: GameData): number {
  return node.eraBoss ? bossPower(node.index, data) : nodePower(node.index, data);
}

export function ownedNodes(state: GameState, data: GameData): TurfNodeDef[] {
  return data.turf.nodes.filter((n) => state.turf[n.id]?.owned);
}

/** Node can be attacked: not yet cleared, its era is open, and the previous node on the map is cleared. */
export function canAttack(state: GameState, nodeId: string, data: GameData): Result {
  const node = findNode(data, nodeId);
  if (!node) return fail('no such node');
  if (state.turf[nodeId]?.cleared) return fail('already cleared');
  if (districtEra(data, node.district) > currentEraNumber(state, data)) return fail('era not open');
  const prev = data.turf.nodes.find((n) => n.index === node.index - 1);
  if (prev && !state.turf[prev.id]?.cleared) return fail('previous node not cleared');
  return OK;
}

export function ownedSlots(state: GameState, data: GameData): number {
  return ownedNodes(state, data).reduce((n, node) => n + node.businessSlots, 0);
}

export function nodeRewardMoney(node: TurfNodeDef, data: GameData): number {
  return data.systems.turf.rewardMoneyBase * data.economy.nodePowerGrowth ** node.index;
}

export function nodeRewardFame(node: TurfNodeDef, data: GameData): number {
  return data.systems.turf.rewardFameBase * data.economy.nodePowerGrowth ** node.index;
}

/** Passive ¥ per second of one owned node. */
export function nodeIncomePerSec(node: TurfNodeDef, data: GameData): number {
  return data.systems.turf.incomePerSecBase * data.economy.nodePowerGrowth ** node.index;
}

/** Passive 名声 per hour of one owned node. */
export function nodeFamePerHour(node: TurfNodeDef, data: GameData): number {
  return data.systems.turf.famePerHourBase * data.economy.nodePowerGrowth ** node.index;
}

function isActive(state: GameState, nodeId: string): boolean {
  return !state.pendingDefense.includes(nodeId); // a node waiting for a defense battle earns nothing
}

export function turfIncomePerSec(state: GameState, data: GameData): number {
  return ownedNodes(state, data).filter((n) => isActive(state, n.id)).reduce((s, n) => s + nodeIncomePerSec(n, data) * (1 + collectorBonus(state, n.id, data)), 0);
}

export function turfFamePerHour(state: GameState, data: GameData): number {
  return ownedNodes(state, data).filter((n) => isActive(state, n.id)).reduce((s, n) => s + nodeFamePerHour(n, data), 0);
}

/** A battle win on an attackable node: node becomes owned and cleared, pays money and 名声, raises heat. */
export function takeNode(state: GameState, nodeId: string, data: GameData): Result {
  const ok = canAttack(state, nodeId, data);
  if (!ok.ok) return ok;
  const node = findNode(data, nodeId) as TurfNodeDef;
  state.turf[nodeId] = { owned: true, cleared: true };
  earn(state, nodeRewardMoney(node, data));
  state.fame += nodeRewardFame(node, data);
  addHeat(state, data.systems.turf.heatPerNodeTaken, data);
  state.stats.nodesTaken = (state.stats.nodesTaken ?? 0) + 1;
  grantSmokes(state, node.eraBoss ? data.gacha.turfFirstClear.boss : data.gacha.turfFirstClear.node, 'turf'); // 好烟 for the first clear
  grantDrops(state, node, 'first', data); // S17: gear drops
  if (node.eraBoss) bossFirstClear(state, districtEra(data, node.district), node.id, data); // S20: 突破 items for an era boss
  return OK;
}

/** Rewards of an auto-resolved sweep on a cleared node. */
export function sweepReward(node: TurfNodeDef, data: GameData): { money: number; fame: number } {
  const f = data.systems.turf.sweepRewardFactor;
  return { money: nodeRewardMoney(node, data) * f, fame: nodeRewardFame(node, data) * f };
}

/** S22: rewarded sweeps left today (the counter resets when the local calendar day changes). */
export function sweepsLeft(state: GameState, now: number, data: GameData): number {
  const h = state.hustle;
  const day = dayKey(now);
  if (h.sweepDay !== day) {
    h.sweepDay = day;
    h.sweepsToday = 0;
  }
  return Math.max(0, (data.systems.turf.sweepsPerDay ?? 0) - (h.sweepsToday ?? 0));
}

/** What a sweep pays now: a rewarded one pays minutes of income (at least a share of the first clear), else the small base. */
export function sweepPay(state: GameState, node: TurfNodeDef, now: number | undefined, data: GameData): { money: number; fame: number; rewarded: boolean } {
  const t = data.systems.turf;
  if (now === undefined || sweepsLeft(state, now, data) <= 0) return { ...sweepReward(node, data), rewarded: false };
  const share = t.sweepMinFirstClearShare ?? 0;
  const money = Math.max(nodeRewardMoney(node, data) * share * currentEra(state, data).costMultiplier, (t.sweepIncomeSeconds ?? 0) * baseIncomePerSec(state, now, data));
  return { money, fame: nodeRewardFame(node, data) * share, rewarded: true };
}

/** Pays a won sweep. Without `now` (tests, old callers) it pays the small base reward and never uses a daily charge. */
export function grantSweep(state: GameState, nodeId: string, data: GameData, now?: number): Result {
  const node = findNode(data, nodeId);
  if (!node || !state.turf[nodeId]?.cleared) return fail('node not cleared');
  const r = sweepPay(state, node, now, data);
  if (r.rewarded) state.hustle.sweepsToday = (state.hustle.sweepsToday ?? 0) + 1;
  earn(state, r.money);
  state.fame += r.fame;
  state.stats.sweeps = (state.stats.sweeps ?? 0) + 1;
  grantDrops(state, node, r.rewarded ? 'sweep_rewarded' : 'sweep', data); // S17: a sweep sometimes drops an item
  return OK;
}

// --- guards and counterattacks ---------------------------------------------

export function guardsOf(state: GameState, nodeId: string) {
  return state.brothers.filter((b) => b.assignment.kind === 'guard' && b.assignment.nodeId === nodeId);
}

export function guardCount(state: GameState): number {
  return state.brothers.filter((b) => b.assignment.kind === 'guard').length;
}

/** Guard strength: their power, reduced for low-义气 guards. */
export function guardPower(state: GameState, nodeId: string, data: GameData): number {
  return guardsOf(state, nodeId).reduce((s, b) => s + brotherPower(b, data) * loyaltyOutput(b, data) * guardDefenseMult(b, data), 0);
}

export function counterattackPower(node: TurfNodeDef, data: GameData): number {
  return nodePower(node.index, data) * data.systems.turf.counterattack.powerFactor;
}

/**
 * Rivals hit owned nodes: each hour a node has a chance of being attacked. Strong enough guards repel it;
 * otherwise the node waits for a defense battle (pendingDefense). `offline` limits attacks to guarded nodes,
 * because no battle can happen offline. Returns result ids "repelled:<node>" / "pending:<node>".
 */
export function resolveCounterattacks(
  state: GameState, hours: number, rng: Rng, data: GameData, offline: boolean,
): string[] {
  const c = data.systems.turf.counterattack;
  const trials = Math.min(Math.floor(hours), c.maxTrialsPerNode);
  const results: string[] = [];
  for (const node of ownedNodes(state, data)) {
    if (state.pendingDefense.includes(node.id)) continue;
    const guarded = guardsOf(state, node.id).length > 0;
    if (offline && !guarded) continue;
    for (let i = 0; i < trials; i++) {
      if (!rng.chance(c.chancePerHourPerNode)) continue;
      if (guardPower(state, node.id, data) >= counterattackPower(node, data)) {
        results.push(`repelled:${node.id}`);
      } else {
        state.pendingDefense.push(node.id);
        results.push(`pending:${node.id}`);
        break;
      }
    }
  }
  return results;
}

/** Outcome of a defense battle: a win keeps the node (and pays a little 名声); a loss loses it. */
export function resolveDefense(state: GameState, nodeId: string, won: boolean, data: GameData): Result {
  if (!state.pendingDefense.includes(nodeId)) return fail('no pending defense');
  const node = findNode(data, nodeId) as TurfNodeDef;
  state.pendingDefense = state.pendingDefense.filter((id) => id !== nodeId);
  if (won) {
    state.fame += nodeRewardFame(node, data) * data.systems.turf.sweepRewardFactor;
  } else {
    state.turf[nodeId] = { owned: false, cleared: false };
    for (const b of guardsOf(state, nodeId)) b.assignment = { kind: 'idle' };
    for (const b of state.brothers) if (b.assignment.kind === 'collector' && b.assignment.nodeId === nodeId) b.assignment = { kind: 'idle' };
  }
  return OK;
}
