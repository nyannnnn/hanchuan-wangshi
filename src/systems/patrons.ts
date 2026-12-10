// Patrons (靠山): 人情 meter, requests, benefits. Patron entries are data (PatronDef); none ship in data/ yet.
import { runnerFavor } from './jobs';
import type { GameState, PatronDef, PatronRequest } from '../types';
import { OK, fail, type GameData, type Result } from './data';
import { currentEra, currentEraNumber } from './era';

export interface PatronBenefits {
  /** Extra heat lost per hour. */
  heatReductionPerHour: number;
  /** Fraction taken off upgrade, level-up and recruit costs (capped by systems.json). */
  discount: number;
  raidWarning: boolean;
  unlockedContracts: string[];
  unlockedBusinesses: string[];
}

export function findPatron(data: GameData, id: string): PatronDef | undefined {
  return data.patrons.find((p) => p.id === id);
}

/** Patrons the player can deal with: the era allows patrons and the patron's own minEra is reached. */
export function availablePatrons(state: GameState, data: GameData): PatronDef[] {
  if (!currentEra(state, data).patrons) return [];
  const era = currentEraNumber(state, data);
  return data.patrons.filter((p) => p.minEra <= era);
}

export function patronFavor(state: GameState, id: string): number {
  return state.patrons[id]?.favor ?? 0;
}

export function patronBenefits(state: GameState, data: GameData): PatronBenefits {
  const out: PatronBenefits = {
    heatReductionPerHour: 0, discount: 0, raidWarning: false, unlockedContracts: [], unlockedBusinesses: [],
  };
  for (const p of availablePatrons(state, data)) {
    const favor = patronFavor(state, p.id);
    for (const b of p.benefits) {
      if (favor < (b.minFavor ?? 0)) continue;
      if (b.kind === 'heat_reduction_rate') out.heatReductionPerHour += b.value ?? 0;
      else if (b.kind === 'discount') out.discount += b.value ?? 0;
      else if (b.kind === 'raid_warning') out.raidWarning = true;
      else if (b.kind === 'unlock_contract' && b.target) out.unlockedContracts.push(b.target);
      else if (b.kind === 'unlock_business' && b.target) out.unlockedBusinesses.push(b.target);
    }
  }
  out.discount = Math.min(out.discount, data.systems.patrons.maxDiscount);
  return out;
}

/** Applies the patron discount to a cost. */
export function discounted(state: GameState, cost: number, data: GameData): number {
  return cost * (1 - patronBenefits(state, data).discount);
}

/** 军师 add a bonus to favor gains: favorBonusPerJunShi each, capped. */
export function favorMultiplier(state: GameState, data: GameData): number {
  const n = state.brothers.filter((b) => b.role === 'junShi').length;
  return 1 + Math.min(n * data.systems.patrons.favorBonusPerJunShi, data.systems.patrons.maxFavorBonus);
}

export function addFavor(state: GameState, patronId: string, amount: number, data: GameData): void {
  const cur = state.patrons[patronId] ?? { favor: 0 };
  const gain = amount > 0 ? amount * favorMultiplier(state, data) : amount;
  const { favorMin, favorMax } = data.patronsMeta;
  state.patrons[patronId] = { ...cur, favor: Math.min(favorMax, Math.max(favorMin, cur.favor + gain)) };
}

function lookup(state: GameState, data: GameData, patronId: string, requestId: string) {
  const patron = availablePatrons(state, data).find((p) => p.id === patronId);
  const request = patron?.requests.find((r) => r.id === requestId);
  return patron && request ? { patron, request } : null;
}

/**
 * Starts a request. timed_favor sends `brotherIds` away until now + hours; pay charges the era-scaled cost and
 * pays out at once; fight only records nothing here: the battle result calls completeFightRequest.
 */
export function startRequest(
  state: GameState, patronId: string, requestId: string, now: number, data: GameData, brotherIds: string[] = [],
): Result {
  const found = lookup(state, data, patronId, requestId);
  if (!found) return fail('unknown patron or request');
  const { request } = found;
  const cur = state.patrons[patronId] ?? { favor: 0 };
  if (cur.activeRequest) return fail('patron already has a request running');
  if (request.action === 'pay') {
    const cost = (request.cost ?? 0) * currentEra(state, data).costMultiplier;
    if (state.money < cost) return fail('not enough money');
    state.money -= cost;
    addFavor(state, patronId, request.favorGain, data);
    return OK;
  }
  if (request.action === 'timed_favor') {
    const need = request.brothers ?? 1;
    const chosen = state.brothers.filter((b) => brotherIds.includes(b.id));
    if (chosen.length !== need || new Set(brotherIds).size !== need) return fail(`needs exactly ${need} 兄弟`);
    if (chosen.some((b) => b.assignment.kind === 'favor')) return fail('already away');
    for (const b of chosen) b.assignment = { kind: 'favor', patronId };
    state.patrons[patronId] = {
      ...cur, activeRequest: requestId, timerEndsAt: now + (request.hours ?? 1) * 3600_000 * (1 - runnerFavor(state, data).speed), // S20: runners cut it short
    };
    return OK;
  }
  return fail('fight requests are completed by winning the battle');
}

/** Finishes any timed favor whose timer has run out (works offline: pass the current time). Returns finished ids. */
export function tickPatrons(state: GameState, now: number, data: GameData): string[] {
  const done: string[] = [];
  for (const [patronId, ps] of Object.entries(state.patrons)) {
    if (!ps.activeRequest || ps.timerEndsAt === undefined || now < ps.timerEndsAt) continue;
    const request = findPatron(data, patronId)?.requests.find((r) => r.id === ps.activeRequest);
    for (const b of state.brothers) {
      if (b.assignment.kind === 'favor' && b.assignment.patronId === patronId) b.assignment = { kind: 'idle' };
    }
    const { activeRequest, timerEndsAt, ...rest } = ps;
    void activeRequest; void timerEndsAt;
    state.patrons[patronId] = rest;
    if (request) addFavor(state, patronId, request.favorGain * (1 + runnerFavor(state, data).pay), data); // S20: and make it pay
    done.push(`${patronId}:${ps.activeRequest}`);
  }
  return done;
}

/** Call when a battle on `nodeId` is won: completes every fight request that names it. */
export function completeFightRequest(state: GameState, nodeId: string, data: GameData): PatronRequest[] {
  const done: PatronRequest[] = [];
  for (const p of availablePatrons(state, data)) {
    for (const r of p.requests) {
      const key = `patron_fight_${p.id}_${r.id}`; // each fight request pays out once
      if (r.action === 'fight' && r.nodeId === nodeId && !state.flags[key]) {
        state.flags[key] = true;
        addFavor(state, p.id, r.favorGain, data);
        done.push(r);
      }
    }
  }
  return done;
}
