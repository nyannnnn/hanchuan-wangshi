// S20 jobs: who works where and what it is worth. Every job has a specialist role; anybody else does it at a share of the
// strength; cash-hired 小弟 work at kindFactor.recruit, 好烟 recruits get better with stars. All numbers: data/jobs.json.
import type { BrotherState, GameState, JobId } from '../types';
import type { GameData } from './data';
import { loyaltyOutput } from './brothers';

export const JOB_IDS: JobId[] = ['manager', 'guard', 'collector', 'planner', 'runner'];

/** The job a 兄弟 is doing right now (null while idle, in the squad or away on a favor). */
export function jobOf(b: Pick<BrotherState, 'assignment'>): JobId | null {
  const k = b.assignment.kind;
  return k === 'manager' || k === 'guard' || k === 'collector' || k === 'planner' || k === 'runner' ? k : null;
}

export function isSpecialist(b: Pick<BrotherState, 'role'>, job: JobId, data: GameData): boolean {
  return data.jobs.jobs[job].specialty === b.role;
}

/** Share of the job's full bonus this 兄弟 delivers: specialist or not, hired or recruited, loyal or sulking. */
export function jobPower(b: BrotherState, job: JobId, data: GameData): number {
  const J = data.jobs;
  const role = isSpecialist(b, job, data) ? 1 : J.offSpecialty;
  const kind = b.kind === 'recruit' ? J.kindFactor.recruit : b.kind === 'gacha' ? J.kindFactor.gacha + J.kindFactor.gachaPerStar * Math.max(0, (b.gacha?.stars ?? 1) - 1) : J.kindFactor.story;
  return role * kind * loyaltyOutput(b, data);
}

const workers = (state: GameState, job: JobId): BrotherState[] => state.brothers.filter((b) => jobOf(b) === job);

function ownedNodeCount(state: GameState): number {
  return Object.values(state.turf).filter((n) => n.owned).length;
}

/** How many hands a job can use: per business or per owned node, or a global desk that grows with the turf. */
export function jobSlots(state: GameState, job: JobId, data: GameData): number {
  const s = data.jobs.jobs[job].slots;
  if (s.per === 'business') return Object.keys(state.businesses).length * (s.n ?? 1);
  if (s.per === 'node') return ownedNodeCount(state) * (s.n ?? 1);
  return (s.base ?? 0) + Math.floor(ownedNodeCount(state) / Math.max(1, s.perNodes ?? 10));
}

export function jobsFilled(state: GameState, job: JobId): number {
  return workers(state, job).length;
}

/** Slots left at one place (a business or node id), or globally when `placeId` is omitted. */
export function slotsLeftAt(state: GameState, job: JobId, placeId: string | undefined, data: GameData): number {
  const s = data.jobs.jobs[job].slots;
  if (s.per) return (s.n ?? 1) - state.brothers.filter((b) => jobOf(b) === job && ((b.assignment as { businessId?: string; nodeId?: string }).businessId ?? (b.assignment as { nodeId?: string }).nodeId) === placeId).length;
  return jobSlots(state, job, data) - jobsFilled(state, job);
}

/** Total job slots and how many are filled (for the roster header: the ceiling to hiring). */
export function jobTotals(state: GameState, data: GameData): { slots: number; filled: number } {
  let slots = 0;
  let filled = 0;
  for (const j of JOB_IDS) { slots += jobSlots(state, j, data); filled += Math.min(jobsFilled(state, j), jobSlots(state, j, data)); }
  return { slots, filled };
}

/** 兄弟 with nothing to do (not in the squad, no job, not away). */
export function idleBrothers(state: GameState): BrotherState[] {
  return state.brothers.filter((b) => b.assignment.kind === 'idle');
}

// --- effects ---------------------------------------------------------------------------------------------------

/** Income share added to a business by its manager (0.5 for a full-strength specialist). */
export function managerIncomeBonus(state: GameState, businessId: string, data: GameData): number {
  const m = state.brothers.find((b) => b.assignment.kind === 'manager' && b.assignment.businessId === businessId);
  return m ? (data.jobs.jobs.manager.bonus ?? 0) * jobPower(m, 'manager', data) : 0;
}

/** Income share added to a turf node by the 打手 collecting protection money there. */
export function collectorBonus(state: GameState, nodeId: string, data: GameData): number {
  return state.brothers
    .filter((b) => b.assignment.kind === 'collector' && b.assignment.nodeId === nodeId)
    .reduce((s, b) => s + (data.jobs.jobs.collector.bonus ?? 0) * jobPower(b, 'collector', data), 0);
}

/** A guard's share of the node's defence: its power, +50% for a full-strength 胖子. */
export function guardDefenseMult(b: BrotherState, data: GameData): number {
  return 1 + (data.jobs.jobs.guard.defense ?? 0) * jobPower(b, 'guard', data);
}

/** Heat a guard burns off per hour, as a multiple of the base: a specialist burns the most. */
export function guardHeatFactor(b: BrotherState, data: GameData): number {
  const m = data.jobs.jobs.guard.heatMult ?? 1;
  return 1 + (m - 1) * (isSpecialist(b, 'guard', data) ? 1 : 0) * (b.kind === 'recruit' ? data.jobs.kindFactor.recruit + 0.3 : 1);
}

/** Hours the planners add to the offline cap. */
export function plannerOfflineHours(state: GameState, data: GameData): number {
  return workers(state, 'planner').reduce((s, b) => s + (data.jobs.jobs.planner.offlineHours ?? 0) * jobPower(b, 'planner', data), 0);
}

/** Share by which random-event outcomes get better (good ones bigger, bad ones smaller). */
export function plannerEventBonus(state: GameState, data: GameData): number {
  const p = data.jobs.jobs.planner;
  return Math.min(p.eventMax ?? 0.5, workers(state, 'planner').reduce((s, b) => s + (p.eventBonus ?? 0) * jobPower(b, 'planner', data), 0));
}

/** Runners shorten favors and make them pay more. */
export function runnerFavor(state: GameState, data: GameData): { speed: number; pay: number } {
  const r = data.jobs.jobs.runner;
  const sum = (k: number) => Math.min(r.max ?? 0.6, workers(state, 'runner').reduce((s, b) => s + k * jobPower(b, 'runner', data), 0));
  return { speed: sum(r.favorSpeed ?? 0), pay: sum(r.favorPay ?? 0) };
}

/** What a particular 兄弟 would bring to a job, as a text-ready number (percent of income, hours, ...). Shown on the cards. */
export function jobValue(b: BrotherState, job: JobId, data: GameData): number {
  const d = data.jobs.jobs[job];
  const p = jobPower(b, job, data);
  switch (job) {
    case 'manager': case 'collector': return (d.bonus ?? 0) * p;
    case 'guard': return (d.defense ?? 0) * p;
    case 'planner': return (d.offlineHours ?? 0) * p;
    case 'runner': return Math.min(d.max ?? 0.6, (d.favorSpeed ?? 0) * p);
  }
}
