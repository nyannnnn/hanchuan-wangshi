// S20: extra 好烟 sources (login streak, weekly goals, one-time milestones), the 夜市摊 stall and 突破 sources.
// All numbers live in data/rewards.json. Pure state helpers, no DOM.
import type { DailyGoalState, GameState, GoalDef, RewardsState } from '../types';
import { fail, OK, type GameData, type Result } from './data';
import { currentEra, currentEraNumber } from './era';
import { dayKeyOf, goalMetric } from './goals';
import { incomeOf } from './businesses';
import { spend } from './economy';
import { grantSmokes, spendSmokes } from './smokes';
import { turfIncomePerSec } from './turf';

const MS_DAY = 86400_000;

/** Monday (game day) of the week `now` belongs to, as a date key. */
export function weekKeyOf(now: number, resetHour: number): string {
  const d = new Date(now - resetHour * 3600_000);
  const back = (d.getDay() + 6) % 7;
  return dayKeyOf(now - back * MS_DAY, resetHour);
}

// --- one-time grants -------------------------------------------------------------------------------------------

/** Pays `smokes` once per `key`. Returns what was paid (0 when it was paid before). */
export function grantOnce(state: GameState, key: string, smokes: number, reason: string): number {
  const paid = state.rewards.paid;
  if (paid.includes(key)) return 0;
  paid.push(key);
  return grantSmokes(state, smokes, reason);
}

export function chapterCleared(state: GameState, chapterId: string, data: GameData): number {
  return grantOnce(state, `chapter:${chapterId}`, data.rewards.chapterFirstClear, 'story');
}

export function businessBuilt(state: GameState, businessId: string, data: GameData): number {
  return grantOnce(state, `build:${businessId}`, data.rewards.businessFirstBuild, 'build');
}

/** Call after a 兄弟 gains a level: pays the milestone for every level up to it not yet paid. */
export function levelReached(state: GameState, level: number, data: GameData): number {
  let n = 0;
  for (const m of data.rewards.levelMilestones) if (level >= m.level) n += grantOnce(state, `level:${m.level}`, m.reward, 'level');
  return n;
}

/** First clear of an era boss: 突破 items for that era's gate. Returns the item and count given, if any. */
export function bossFirstClear(state: GameState, bossEra: number, nodeId: string, data: GameData): { item: string; count: number } | null {
  const g = data.rewards.bossBreakthrough[String(bossEra)];
  const key = `boss:${nodeId}`;
  if (!g || state.rewards.paid.includes(key)) return null;
  state.rewards.paid.push(key);
  state.items[g.item] = (state.items[g.item] ?? 0) + g.count;
  return g;
}

// --- login streak ----------------------------------------------------------------------------------------------

/** Rolls the streak on a new game day (opening the game on consecutive days keeps it; a gap restarts at day 1). Returns true on a new day. */
export function refreshLogin(state: GameState, now: number, data: GameData): boolean {
  const key = dayKeyOf(now, data.goals.resetHour);
  const l = state.rewards.login;
  if (l.dayKey === key) return false;
  const yesterday = dayKeyOf(now - MS_DAY, data.goals.resetHour);
  l.streak = l.dayKey === yesterday && l.streak > 0 ? (l.streak % data.rewards.login.rewards.length) + 1 : 1;
  l.dayKey = key;
  l.claimed = false;
  return true;
}

export function loginReward(state: GameState, data: GameData): number {
  const r = data.rewards.login.rewards;
  return r[Math.min(r.length, Math.max(1, state.rewards.login.streak)) - 1] ?? 0;
}

export function claimLogin(state: GameState, data: GameData): Result & { reward?: number } {
  const l = state.rewards.login;
  if (l.streak < 1) return fail('nothing to claim');
  if (l.claimed) return fail('already claimed');
  l.claimed = true;
  return { ...OK, reward: grantSmokes(state, loginReward(state, data), 'login') };
}

// --- weekly goals ----------------------------------------------------------------------------------------------

const hash = (s: string): number => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h >>> 0;
};

/** Draws the week's goals (deterministic per week key) when the week changed. Returns true when new ones were drawn. */
export function refreshWeekly(state: GameState, now: number, data: GameData): boolean {
  const key = weekKeyOf(now, data.goals.resetHour);
  if (state.rewards.weekly.weekKey === key && state.rewards.weekly.goals.length > 0) return false;
  const pool = [...data.rewards.weekly.goals];
  let seed = hash(`weekly:${key}`);
  for (let i = pool.length - 1; i > 0; i--) { // Fisher–Yates with a small LCG so no RNG state is touched
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const goals: DailyGoalState[] = pool.slice(0, data.rewards.weekly.perWeek).map((g) => ({ id: g.id, baseline: goalMetric(state, g.metric), target: g.target, reward: g.reward, claimed: false }));
  state.rewards.weekly = { weekKey: key, goals };
  return true;
}

export const weeklyDef = (data: GameData, id: string) => data.rewards.weekly.goals.find((g) => g.id === id);

export function weeklyProgress(state: GameState, g: DailyGoalState, data: GameData): number {
  const def = weeklyDef(data, g.id);
  return def ? Math.min(g.target, Math.max(0, goalMetric(state, def.metric as GoalDef['metric']) - g.baseline)) : 0;
}

export function claimWeekly(state: GameState, index: number, data: GameData): Result & { reward?: number } {
  const g = state.rewards.weekly.goals[index];
  if (!g) return fail('no such goal');
  if (g.claimed) return fail('already claimed');
  if (weeklyProgress(state, g, data) < g.target) return fail('goal not done');
  g.claimed = true;
  return { ...OK, reward: grantSmokes(state, g.reward, 'weekly') };
}

// --- 夜市摊 ----------------------------------------------------------------------------------------------------

function stallToday(state: GameState, now: number, data: GameData): RewardsState['stall'] {
  const key = dayKeyOf(now, data.goals.resetHour);
  const s = state.rewards.stall;
  if (s.dayKey !== key) { s.dayKey = key; s.smokesBought = 0; s.breakthroughBought = 0; }
  return s;
}

export function totalIncomePerSec(state: GameState, now: number, data: GameData): number {
  let t = turfIncomePerSec(state, data);
  for (const id of Object.keys(state.businesses)) t += incomeOf(state, id, now, data);
  return t;
}

export function stallSmokesLeft(state: GameState, now: number, data: GameData): number {
  return Math.max(0, data.rewards.stall.smokesPerDay - stallToday(state, now, data).smokesBought);
}

/** Cash price of the next 好烟 today: the bigger of a floor and a few minutes of income, rising with each purchase. */
export function stallSmokePrice(state: GameState, now: number, data: GameData): number {
  const st = data.rewards.stall;
  const base = Math.max(st.minCash * currentEra(state, data).costMultiplier, totalIncomePerSec(state, now, data) * st.priceIncomeSeconds);
  return Math.round(base * st.priceGrowth ** stallToday(state, now, data).smokesBought);
}

export function buyStallSmoke(state: GameState, now: number, data: GameData): Result {
  if (stallSmokesLeft(state, now, data) <= 0) return fail('sold out today');
  if (!spend(state, stallSmokePrice(state, now, data))) return fail('not enough money');
  stallToday(state, now, data).smokesBought += 1;
  grantSmokes(state, 1, 'stall');
  return OK;
}

/** 突破 gates the current era has opened (level numbers). */
export function openGates(state: GameState, data: GameData): number[] {
  const era = currentEraNumber(state, data);
  return data.roles.breakthroughs.filter((g) => g.unlockEra <= era).map((g) => g.level);
}

export function stallBreakthroughLeft(state: GameState, now: number, data: GameData): number {
  return Math.max(0, data.rewards.stall.breakthrough.perDay - stallToday(state, now, data).breakthroughBought);
}

export function stallBreakthroughPrice(state: GameState, now: number, data: GameData): number {
  const b = data.rewards.stall.breakthrough;
  return Math.round(b.smokes * b.growth ** stallToday(state, now, data).breakthroughBought);
}

/** Buys one `breakthrough_<level>` with 好烟. */
export function buyBreakthrough(state: GameState, level: number, now: number, data: GameData): Result {
  if (!openGates(state, data).includes(level)) return fail('era has not unlocked this 突破');
  if (stallBreakthroughLeft(state, now, data) <= 0) return fail('sold out today');
  if (!spendSmokes(state, stallBreakthroughPrice(state, now, data))) return fail('not enough smokes');
  stallToday(state, now, data).breakthroughBought += 1;
  state.items[`breakthrough_${level}`] = (state.items[`breakthrough_${level}`] ?? 0) + 1;
  return OK;
}

/** 兄弟信物: what a duplicate pull of a maxed 兄弟 leaves behind. */
export const TOKEN_ITEM = 'token_brother';

export function addTokens(state: GameState, rarity: string, data: GameData): number {
  const n = data.rewards.stall.tokens.byRarity[rarity] ?? 1;
  state.items[TOKEN_ITEM] = (state.items[TOKEN_ITEM] ?? 0) + n;
  return n;
}

/** Turns `perBreakthrough` 信物 into one 突破 item. */
export function exchangeTokens(state: GameState, level: number, data: GameData): Result {
  if (!openGates(state, data).includes(level)) return fail('era has not unlocked this 突破');
  const need = data.rewards.stall.tokens.perBreakthrough;
  if ((state.items[TOKEN_ITEM] ?? 0) < need) return fail('not enough tokens');
  state.items[TOKEN_ITEM] -= need;
  state.items[`breakthrough_${level}`] = (state.items[`breakthrough_${level}`] ?? 0) + 1;
  return OK;
}

/** Everything the character view says about a 突破: what is needed, how many are owned and where to get them. */
export function breakthroughNeed(state: GameState, level: number, data: GameData): { item: string; owned: number; eraOpen: boolean; unlockEra: number } {
  const gate = data.roles.breakthroughs.find((g) => g.level === level);
  const item = `breakthrough_${level}`;
  return { item, owned: state.items[item] ?? 0, eraOpen: !!gate && currentEraNumber(state, data) >= gate.unlockEra, unlockEra: gate?.unlockEra ?? 1 };
}
