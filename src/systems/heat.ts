// Heat and raids (PLAN > Heat and raids). Constants from data/heat.json and data/systems.json.
import { guardHeatFactor } from './jobs';
import type { Rng } from '../core/rng';
import type { GameState } from '../types';
import { OK, fail, type GameData, type Result } from './data';
import { spend } from './economy';
import { currentEra } from './era';
import { patronBenefits } from './patrons';

export function addHeat(state: GameState, amount: number, data: GameData): void {
  state.heat = Math.min(data.heat.max, Math.max(data.heat.min, state.heat + amount));
}

/** Heat lost per hour: base decay + each turf guard + patron reduction. */
export function decayPerHour(state: GameState, data: GameData): number {
  // S20: a 胖子 on guard duty burns off the most heat; other roles and hired 小弟 less
  const guards = state.brothers.filter((b) => b.assignment.kind === 'guard').reduce((s, b) => s + guardHeatFactor(b, data), 0);
  return data.heat.decayPerHour + data.heat.decayPerGuardPerHour * guards +
    patronBenefits(state, data).heatReductionPerHour;
}

export function decayPerSec(state: GameState, data: GameData): number {
  return decayPerHour(state, data) / 3600;
}

/** Pays 打点 money to cut heat instantly: bribeMoneyPerHeat × era multiplier per point. Returns result. */
export function bribe(state: GameState, points: number, data: GameData): Result {
  const pts = Math.min(points, state.heat);
  if (pts <= 0) return fail('no heat to remove');
  const cost = pts * data.heat.bribeMoneyPerHeat * currentEra(state, data).costMultiplier;
  if (!spend(state, cost)) return fail('not enough money');
  addHeat(state, -pts, data);
  return OK;
}

export function openBusinessIds(state: GameState, now: number): string[] {
  const h = state.heatState;
  return Object.keys(state.businesses).filter(
    (id) => !(h.crackdown && h.crackdownClosed.includes(id)) && (h.raidClosedUntil[id] ?? 0) <= now,
  );
}

/** Reopens raided businesses whose time is up and ends a crackdown once heat is below the end threshold. */
export function refreshClosures(state: GameState, now: number, data: GameData): void {
  const h = state.heatState;
  for (const [id, until] of Object.entries(h.raidClosedUntil)) if (until <= now) delete h.raidClosedUntil[id];
  if (h.crackdown && state.heat < data.heat.crackdownEndBelow) {
    h.crackdown = false;
    h.crackdownClosed = [];
  }
}

/** Starts a crackdown at heat 100: closes a share of the open businesses until heat falls below 50. */
export function checkCrackdown(state: GameState, now: number, rng: Rng, data: GameData): boolean {
  const h = state.heatState;
  if (h.crackdown || state.heat < data.heat.crackdownThreshold || !currentEra(state, data).raids) return false;
  const open = openBusinessIds(state, now);
  const n = Math.ceil(open.length * data.systems.heat.crackdownCloseShare);
  const closed: string[] = [];
  while (closed.length < n) {
    const id = open[rng.int(0, open.length - 1)];
    if (!closed.includes(id)) closed.push(id);
  }
  h.crackdown = true;
  h.crackdownClosed = closed;
  return true;
}

/** Raid chance for a span: 20% per hour at heat ≥ 75, as 1 - (1 - p)^hours. */
export function raidChance(state: GameState, hours: number, data: GameData): number {
  if (state.heat < data.heat.raidThreshold) return 0;
  return 1 - (1 - data.heat.raidChancePerHour) ** hours;
}

/** A raid closes one open business for 2 hours. Returns its id, or null. */
export function rollRaid(state: GameState, hours: number, now: number, rng: Rng, data: GameData): string | null {
  if (!currentEra(state, data).raids) return null;
  const open = openBusinessIds(state, now);
  if (open.length === 0 || !rng.chance(raidChance(state, hours, data))) return null;
  const id = open[rng.int(0, open.length - 1)];
  state.heatState.raidClosedUntil[id] = now + data.heat.raidClosesHours * 3600_000;
  return id;
}

/** Online heat tick: decay, then reopen, then raid and crackdown checks. */
export function tickHeat(state: GameState, dtSec: number, now: number, rng: Rng, data: GameData): void {
  addHeat(state, -decayPerSec(state, data) * dtSec, data);
  refreshClosures(state, now, data);
  rollRaid(state, dtSec / 3600, now, rng, data);
  checkCrackdown(state, now, rng, data);
}
