// Businesses: building, upgrading, income, managers. Each needs a free turf slot.
import type { BusinessDef, GameState } from '../types';
import { OK, fail, type GameData, type Result } from './data';
import { businessIncome, businessUpgradeCost, spend } from './economy';
import { currentEraNumber } from './era';
import { loyaltyOutput } from './brothers';
import { discounted, patronBenefits } from './patrons';
import { ownedSlots } from './turf';
import { businessBuilt } from './rewards';

export function findBusiness(data: GameData, id: string): BusinessDef | undefined {
  return data.businesses.businesses.find((b) => b.id === id);
}

export function builtCount(state: GameState): number {
  return Object.keys(state.businesses).length;
}

export function freeSlots(state: GameState, data: GameData): number {
  return ownedSlots(state, data) - builtCount(state);
}

/** Era-gated business list, plus anything a patron unlocks. */
export function availableBusinesses(state: GameState, data: GameData): BusinessDef[] {
  const era = currentEraNumber(state, data);
  const unlocked = patronBenefits(state, data).unlockedBusinesses;
  return data.businesses.businesses.filter((b) => b.era <= era || unlocked.includes(b.id));
}

/** Manager bonus M: 0.5 for a 账房, 0.15 for other roles, scaled down for a low-义气 manager. */
export function managerBonus(state: GameState, businessId: string, data: GameData): number {
  const m = state.brothers.find((b) => b.assignment.kind === 'manager' && b.assignment.businessId === businessId);
  if (!m) return 0;
  const kind = data.roles.roles.find((r) => r.id === m.role)?.managerBonus ?? 'small';
  const bonus = kind === 'large' ? data.economy.managerBonus.large : data.economy.managerBonus.small;
  return bonus * loyaltyOutput(m, data);
}

export function isOpen(state: GameState, businessId: string, now: number): boolean {
  const h = state.heatState;
  if (h.crackdown && h.crackdownClosed.includes(businessId)) return false;
  return (h.raidClosedUntil[businessId] ?? 0) <= now;
}

/** Product of the story income modifiers that apply to a business now (1 when none). */
export function storyIncomeMultiplier(state: GameState, businessId: string, data: GameData): number {
  const mods = data.storyEffects?.incomeModifiers ?? [];
  if (mods.length === 0) return 1;
  const era = currentEraNumber(state, data);
  let m = 1;
  for (const x of mods) if (x.businessId === businessId && era <= x.untilEra && state.flags[x.flag]) m *= x.mult;
  return m;
}

/** Income of one business right now (0 if closed), including story income modifiers. */
export function incomeOf(state: GameState, businessId: string, now: number, data: GameData): number {
  const def = findBusiness(data, businessId);
  const bs = state.businesses[businessId];
  if (!def || !bs || !isOpen(state, businessId, now)) return 0;
  return businessIncome(def, bs.level, managerBonus(state, businessId, data), data) * storyIncomeMultiplier(state, businessId, data);
}

export function upgradeCost(state: GameState, businessId: string, data: GameData): number | null {
  const def = findBusiness(data, businessId);
  if (!def) return null;
  return discounted(state, businessUpgradeCost(def, state.businesses[businessId]?.level ?? 0, data), data);
}

/** Builds (level 0 -> 1, needs a free slot) or upgrades a business by one level. */
export function upgradeBusiness(state: GameState, businessId: string, data: GameData): Result {
  const def = availableBusinesses(state, data).find((b) => b.id === businessId);
  if (!def) return fail('business not available');
  const cur = state.businesses[businessId];
  if (!cur && freeSlots(state, data) < 1) return fail('no free turf slot');
  if (cur && cur.level >= data.businesses.maxLevel) return fail('at max level');
  if (!spend(state, upgradeCost(state, businessId, data) as number)) return fail('not enough money');
  state.businesses[businessId] = { level: (cur?.level ?? 0) + 1 };
  state.stats.upgrades = (state.stats.upgrades ?? 0) + 1;
  if (!cur) businessBuilt(state, businessId, data); // S20: 好烟 for the first build of each type
  return OK;
}

/** Visual stage of a building: a new look every 5 levels (0-based, max 4 at level 20). */
export function visualStage(level: number, data: GameData): number {
  return Math.floor(level / data.economy.businessIncomeStepEvery);
}
