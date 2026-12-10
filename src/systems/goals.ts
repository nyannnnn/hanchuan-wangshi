// Daily goals (3 a day from data/goals.json, reset at 04:00 local) and achievements (data/achievements.json).
// Both pay 好烟 once. Goal progress is derived from counters already in the save, so no battle or UI code has to report events.
import type { AchievementDef, AchievementMetric, DailyGoalState, GameState, GearItem, GoalDef, GoalMetric } from '../types';
import { grantEraItem } from './gearItems';
import { Rng } from '../core/rng';
import { fail, OK, type GameData, type Result } from './data';
import { grantSmokes } from './smokes';
import { weeklyProgress } from './rewards';

/** Local date key (YYYY-MM-DD) of the "game day" `now` belongs to; the day starts at `resetHour` local time. */
export function dayKeyOf(now: number, resetHour: number): string {
  const d = new Date(now - resetHour * 3600_000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Epoch ms of the next reset after `now` (local time). */
export function nextResetAt(now: number, resetHour: number): number {
  const d = new Date(now);
  const next = new Date(d.getFullYear(), d.getMonth(), d.getDate(), resetHour, 0, 0, 0);
  if (next.getTime() <= now) next.setDate(next.getDate() + 1);
  return next.getTime();
}

function ownedNodeCount(state: GameState): number {
  return Object.values(state.turf).filter((n) => n.owned).length;
}

export function goalMetric(state: GameState, m: GoalMetric): number {
  switch (m) {
    case 'battlesWon': return state.stats.battlesWon;
    case 'upgrades': return state.stats.upgrades ?? 0;
    case 'levelUps': return state.stats.levelUps ?? 0;
    case 'nodesTaken': return state.stats.nodesTaken ?? 0;
    case 'offlineCollects': return state.stats.offlineCollects ?? 0;
    case 'pulls': return state.gacha.pulls;
    case 'recruited': return state.stats.recruited;
    case 'sweeps': return state.stats.sweeps ?? 0;
    case 'brawlsWon': return state.stats.brawlsWon ?? 0;
  }
}

export function achievementMetric(state: GameState, m: AchievementMetric): number {
  switch (m) {
    case 'totalMoneyEarned': return state.stats.totalMoneyEarned;
    case 'fame': return state.fame;
    case 'nodesOwned': return ownedNodeCount(state);
    case 'brothers': return state.brothers.length;
    case 'pulls': return state.gacha.pulls;
    case 'legends': return state.gacha.legends;
    case 'battlesWon': return state.stats.battlesWon;
    case 'stars': return state.brothers.reduce((mx, b) => Math.max(mx, b.gacha?.stars ?? 0), 0);
  }
}

const hash = (s: string): number => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h >>> 0;
};

/** Which goals can be drawn for this player today. */
function eligibleGoals(state: GameState, data: GameData): GoalDef[] {
  const nodes = ownedNodeCount(state);
  const businesses = Object.keys(state.businesses).length;
  return data.goals.goals.filter((g) => nodes >= (g.minNodes ?? 0) && businesses >= (g.minBusinesses ?? 0));
}

/** Draws `perDay` goals with different metrics where possible. Deterministic for a date key, so reloading never rerolls them. */
export function drawDailyGoals(state: GameState, dayKey: string, data: GameData): DailyGoalState[] {
  const rng = new Rng(hash(`daily:${dayKey}`));
  const pool = [...eligibleGoals(state, data)];
  for (let i = pool.length - 1; i > 0; i--) { // Fisher–Yates
    const j = rng.int(0, i);
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const picked: GoalDef[] = [];
  const used = new Set<string>();
  for (const g of pool) if (picked.length < data.goals.perDay && !used.has(g.metric)) { picked.push(g); used.add(g.metric); }
  for (const g of pool) if (picked.length < data.goals.perDay && !picked.includes(g)) picked.push(g);
  return picked.map((g) => ({ id: g.id, baseline: goalMetric(state, g.metric), target: g.target, reward: g.reward, claimed: false }));
}

/** Rolls the daily goals over if the game day changed (or none exist yet). Returns true when a new set was drawn. Call on load, on resume and each minute. */
export function refreshDaily(state: GameState, now: number, data: GameData): boolean {
  const key = dayKeyOf(now, data.goals.resetHour);
  if (state.daily.dayKey === key && state.daily.goals.length > 0) return false;
  state.daily = { dayKey: key, goals: drawDailyGoals(state, key, data) };
  return true;
}

export const goalDef = (data: GameData, id: string): GoalDef | undefined => data.goals.goals.find((g) => g.id === id);

export function dailyProgress(state: GameState, g: DailyGoalState, data: GameData): number {
  const def = goalDef(data, g.id);
  if (!def) return 0;
  return Math.min(g.target, Math.max(0, goalMetric(state, def.metric) - g.baseline));
}

export function dailyDone(state: GameState, g: DailyGoalState, data: GameData): boolean {
  return dailyProgress(state, g, data) >= g.target;
}

export function claimDaily(state: GameState, index: number, data: GameData): Result & { reward?: number; item?: GearItem } {
  const g = state.daily.goals[index];
  if (!g) return fail('no such goal');
  if (g.claimed) return fail('already claimed');
  if (!dailyDone(state, g, data)) return fail('goal not done');
  g.claimed = true;
  const tier = data.goals.goals.find((d) => d.id === g.id)?.itemTier;
  const item = tier ? grantEraItem(state, data, tier) : undefined;
  return { ...OK, reward: grantSmokes(state, g.reward, 'daily'), item };
}

export function achievementProgress(state: GameState, a: AchievementDef): number {
  return Math.min(a.target, achievementMetric(state, a.metric));
}

export const achievementDone = (state: GameState, a: AchievementDef): boolean => achievementProgress(state, a) >= a.target;
export const achievementClaimed = (state: GameState, id: string): boolean => state.achievements.claimed.includes(id);

/** Pays an achievement once; a second claim is refused. */
export function claimAchievement(state: GameState, id: string, data: GameData): Result & { reward?: number } {
  const a = data.achievements.achievements.find((x) => x.id === id);
  if (!a) return fail('no such achievement');
  if (achievementClaimed(state, id)) return fail('already claimed');
  if (!achievementDone(state, a)) return fail('not reached');
  state.achievements.claimed.push(id);
  return { ...OK, reward: grantSmokes(state, a.reward, 'achievement') };
}

/** How many rewards can be claimed right now (the badge on the top-bar button). */
export function claimableCount(state: GameState, data: GameData): number {
  const daily = state.daily.goals.filter((g) => !g.claimed && dailyDone(state, g, data)).length;
  const ach = data.achievements.achievements.filter((a) => !achievementClaimed(state, a.id) && achievementDone(state, a)).length;
  const login = state.rewards.login.streak > 0 && !state.rewards.login.claimed ? 1 : 0;
  const weekly = state.rewards.weekly.goals.filter((g) => !g.claimed && weeklyProgress(state, g, data) >= g.target).length;
  return daily + ach + login + weekly;
}
