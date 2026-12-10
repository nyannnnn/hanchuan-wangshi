// Economy formulas (PLAN > Progression and pacing > Formulas). All constants come from data/economy.json.
import { plannerOfflineHours } from './jobs';
import type { BusinessDef, GameState } from '../types';
import type { GameData } from './data';

/** business upgrade cost(L) = b × 1.12^L, where L is the current level (L = 0 builds it). */
export function businessUpgradeCost(def: BusinessDef, level: number, data: GameData): number {
  return def.baseCost * data.economy.businessUpgradeGrowth ** level;
}

/** business income(L) = r × L × (1 + 0.25 × floor(L/5)) × (1 + M), ¥ per second. */
export function businessIncome(def: BusinessDef, level: number, managerBonus: number, data: GameData): number {
  const e = data.economy;
  const steps = Math.floor(level / e.businessIncomeStepEvery);
  return def.baseIncome * level * (1 + e.businessIncomeStepBonus * steps) * (1 + managerBonus);
}

/** 兄弟 level-up cost(L) = 50 × e × 1.15^L, e = era cost multiplier. */
export function brotherLevelUpCost(level: number, eraMultiplier: number, data: GameData): number {
  return data.economy.brotherLevelUpBaseCost * eraMultiplier * data.economy.brotherLevelUpGrowth ** level;
}

/** Era (1-based) of map node k, from its district. */
function eraOfNode(k: number, data: GameData): number {
  const node = data.turf.nodes.find((n) => n.index === k);
  return data.turf.districts.find((d) => d.id === node?.district)?.era ?? data.eras.eras.length;
}

/**
 * enemy power at node k = P0 × Π_{j=1..k} growth(era of j)  (k counted across the whole map, from 1).
 * With the same growth in every era this is P0 × growth^k (PLAN: 1.08^k); `enemyGrowthByEra` lets each era climb at its own rate.
 */
export function nodePower(k: number, data: GameData): number {
  const byEra = data.economy.enemyGrowthByEra;
  let power = data.economy.nodePowerBase;
  for (let j = 1; j <= k; j++) power *= byEra[Math.min(eraOfNode(j, data), byEra.length) - 1] ?? data.economy.nodePowerGrowth;
  return power;
}

/** Era boss power is about 1.5× the last node of its era; the boss node is that last node. */
export function bossPower(k: number, data: GameData): number {
  return nodePower(k, data) * data.economy.bossPowerFactor;
}

export function earn(state: GameState, amount: number): void {
  state.money += amount;
  state.stats.totalMoneyEarned += amount;
}

/** Spends money if the player has enough; returns whether it did. */
export function spend(state: GameState, cost: number): boolean {
  if (state.money < cost) return false;
  state.money -= cost;
  return true;
}

/** Offline cap in seconds; planners (参谋) on the desk add hours (S20). */
export function offlineCapSeconds(data: GameData, state?: GameState): number {
  return (data.economy.offlineCapHours + (state ? plannerOfflineHours(state, data) : 0)) * 3600;
}
