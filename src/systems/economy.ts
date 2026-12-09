// Economy formulas (PLAN > Progression and pacing > Formulas). All constants come from data/economy.json.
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

/** enemy power at node k = P0 × 1.08^k (k counted across the whole map, from 1). */
export function nodePower(k: number, data: GameData): number {
  return data.economy.nodePowerBase * data.economy.nodePowerGrowth ** k;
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

export function offlineCapSeconds(data: GameData): number {
  return data.economy.offlineCapHours * 3600;
}
