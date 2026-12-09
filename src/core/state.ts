import type { GameState, Settings } from '../types';

/** Current save schema version. Bump it and add a migration in save.ts when GameState changes. */
export const SAVE_VERSION = 4;

export const DEFAULT_SETTINGS: Settings = {
  musicVolume: 0.7,
  sfxVolume: 0.8,
  textSpeed: 1,
  autoUltimate: false,
};

export const STARTING_MONEY = 0;

export function createInitialState(now: number, seed = (now ^ 0x9e3779b9) >>> 0): GameState {
  return {
    version: SAVE_VERSION,
    player: { name: '', look: 0 },
    money: STARTING_MONEY,
    fame: 0,
    heat: 0,
    businesses: {},
    brothers: [],
    turf: {},
    patrons: {},
    flags: {},
    chapters: [],
    story: { current: null, read: {} },
    settings: { ...DEFAULT_SETTINGS },
    rngState: seed >>> 0,
    clock: { lastSeenAt: now, playSeconds: 0 },
    stats: { totalMoneyEarned: 0, battlesWon: 0, recruited: 0, upgrades: 0, levelUps: 0, nodesTaken: 0, offlineCollects: 0 },
    smokes: 0,
    gacha: { pulls: 0, pityLegend: 0, legends: 0, earned: {}, spent: 0 },
    daily: { dayKey: '', goals: [] },
    achievements: { claimed: [] },
    items: {},
    heatState: { crackdown: false, crackdownClosed: [], raidClosedUntil: {} },
    pendingDefense: [],
    events: { active: [], nextAtPlaySec: 0 },
  };
}

/** Structural check used on load/import. Cheap and strict about the fields every system relies on. */
export function isGameState(x: unknown): x is GameState {
  if (typeof x !== 'object' || x === null) return false;
  const s = x as Record<string, unknown>;
  const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
  const obj = (v: unknown) => typeof v === 'object' && v !== null && !Array.isArray(v);
  const clock = s.clock as Record<string, unknown> | undefined;
  return (
    num(s.version) &&
    obj(s.player) &&
    num(s.money) &&
    num(s.fame) &&
    num(s.heat) &&
    obj(s.businesses) &&
    Array.isArray(s.brothers) &&
    obj(s.turf) &&
    obj(s.patrons) &&
    obj(s.flags) &&
    Array.isArray(s.chapters) &&
    obj(s.settings) &&
    num(s.rngState) &&
    obj(clock) &&
    num(clock?.lastSeenAt) &&
    num(clock?.playSeconds) &&
    obj(s.stats) &&
    obj(s.items) &&
    obj(s.heatState) &&
    Array.isArray(s.pendingDefense) &&
    obj(s.events) &&
    num(s.smokes) &&
    obj(s.gacha) &&
    obj(s.daily) &&
    obj(s.achievements)
  );
}
