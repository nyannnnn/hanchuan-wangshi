// Save/load: localStorage with a backup copy, schema migrations, and text export/import.
import { SAVE_VERSION, createHustleState, createRewardsState, isGameState } from './state';
import type { GameState } from '../types';
import nicknames from '../../data/nicknames.json';
import { nicknameForId } from './hash';
import roles from '../../data/roles.json';
import { placeSquad } from '../systems/formation';
import type { RolesFile } from '../types';

export const SAVE_KEY = 'hcws.save';
export const BACKUP_KEY = 'hcws.save.bak';
export const EXPORT_PREFIX = 'HCWS1';

/** The slice of localStorage we use (lets tests pass a fake). */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** A migration upgrades a raw save object from version N to N+1. Keyed by N. */
export type Migrations = Record<number, (old: Record<string, unknown>) => Record<string, unknown>>;

/** Add `[N]: (s) => ...` here when SAVE_VERSION goes from N to N+1. */
export const MIGRATIONS: Migrations = {
  // v1 -> v2 (S3): 兄弟 get role/stats, plus inventory, heat state, pending defenses and random events.
  1: (old) => {
    const brothers = ((old.brothers as Record<string, unknown>[]) ?? []).map((b) => ({
      kind: 'recruit',
      role: 'daShou',
      baseStats: { attack: 10, vitality: 10, agility: 10, wisdom: 10 },
      breakthroughs: [],
      ...b,
      gear: renameTrinket(b.gear),
    }));
    const stats = { recruited: 0, ...((old.stats as object) ?? {}) };
    return {
      ...old,
      brothers,
      stats,
      items: {},
      heatState: { crackdown: false, crackdownClosed: [], raidClosedUntil: {} },
      pendingDefense: [],
      events: { active: [], nextAtPlaySec: 0 },
    };
  },
  // v2 -> v3 (S8): story progress (current chapter position and read lines).
  2: (old) => ({ ...old, story: { current: null, read: {} } }),
  // v3 -> v4 (S14): hub active play (tap bank, combo, rush, walkers, brawls, night market).
  3: (old) => ({ ...old, hustle: createHustleState() }),
  // v4 -> v5 (S16): 好烟, gacha pity, daily goals, achievements, and the counters their goals read.
  4: (old) => ({
    ...old,
    stats: { upgrades: 0, levelUps: 0, nodesTaken: 0, offlineCollects: 0, ...((old.stats as object) ?? {}) },
    smokes: 0,
    gacha: { pulls: 0, pityLegend: 0, legends: 0, earned: {}, spent: 0 },
    daily: { dayKey: '', goals: [] },
    achievements: { claimed: [] },
  }),
  // v5 -> v6 (S17): bought tier gear becomes dropped-style items (same multipliers); plain recruits get a 外号.
  5: (old) => {
    let seq = 0;
    const mkItem = (id: string): Record<string, unknown> | null => {
      const m = /^(weapon|clothes|accessory)_t(\d)$/.exec(id);
      if (!m) return null;
      const tier = Math.min(4, Math.max(1, Number(m[2])));
      seq += 1;
      return { uid: `g${seq}`, base: LEGACY_BASE[m[1]], slot: m[1], tier, mult: LEGACY_MULT[tier - 1], affixes: [] };
    };
    const items: Record<string, number> = {};
    const bag: Record<string, unknown>[] = [];
    for (const [k, n] of Object.entries((old.items as Record<string, number>) ?? {})) {
      if (/^(weapon|clothes|accessory)_t\d$/.test(k)) for (let i = 0; i < n; i++) { const it = mkItem(k); if (it) bag.push(it); }
      else items[k] = n;
    }
    const taken = new Set<string>();
    const brothers = ((old.brothers as Record<string, unknown>[]) ?? []).map((b) => {
      const gear: Record<string, unknown> = {};
      for (const [slot, id] of Object.entries((b.gear as Record<string, unknown>) ?? {})) {
        const it = typeof id === 'string' ? mkItem(id) : null;
        if (it) gear[slot] = it;
      }
      const out: Record<string, unknown> = { ...b, gear };
      if (b.kind === 'recruit' && typeof b.nick !== 'string') {
        const nick = nicknameForId(String(b.id), taken, nicknames.nicknames);
        taken.add(nick);
        out.nick = nick;
      }
      return out;
    });
    return { ...old, items, brothers, gear: { bag, seq, rolls: 0, lastDrops: [] } };
  },
  // v6 -> v7 (S18): squad formation. Seats today's squad the way the old auto-placement did, protagonist front-centre.
  6: (old) => {
    const squad = ((old.brothers as { id: string; role: string; assignment?: { kind?: string } }[]) ?? [])
      .filter((b) => b.assignment?.kind === 'squad');
    return { ...old, formation: placeSquad(squad, undefined, roles as RolesFile) };
  },
  // v7 -> v8 (S20): login streak, weekly goals, one-time reward ledger and the stall. Brothers get their 绝技 choice and look lazily.
  7: (old) => ({ ...old, rewards: createRewardsState() }),
};

/** Base item and stat multiplier of each tier used by the v5 -> v6 gear migration (data/gear.json bases and tiers). */
const LEGACY_BASE: Record<string, string> = { weapon: 'pipe', clothes: 'armycoat', accessory: 'wallet' };
const LEGACY_MULT = [1, 1.25, 1.6, 2];

function renameTrinket(gear: unknown): unknown {
  if (typeof gear !== 'object' || gear === null) return gear;
  const { trinket, ...rest } = gear as Record<string, unknown>;
  return trinket === undefined ? rest : { ...rest, accessory: trinket };
}

export class SaveError extends Error {}

/** Brings any raw save object up to SAVE_VERSION. Throws SaveError if it can't. */
export function migrate(raw: unknown, migrations: Migrations = MIGRATIONS, target = SAVE_VERSION): GameState {
  if (typeof raw !== 'object' || raw === null || typeof (raw as { version?: unknown }).version !== 'number') {
    throw new SaveError('not a save');
  }
  let cur = raw as Record<string, unknown>;
  let v = cur.version as number;
  if (v > target) throw new SaveError('save is from a newer version of the game');
  while (v < target) {
    const step = migrations[v];
    if (!step) throw new SaveError(`no migration from version ${v}`);
    cur = { ...step(cur), version: v + 1 };
    v += 1;
  }
  if (!isGameState(cur)) throw new SaveError('save is corrupt');
  return cur;
}

/** Parses and migrates save JSON; returns null instead of throwing. */
export function parseSave(json: string | null, migrations?: Migrations, target?: number): GameState | null {
  if (!json) return null;
  try {
    return migrate(JSON.parse(json), migrations, target);
  } catch {
    return null;
  }
}

/** Writes the save. The previous save (if it is still readable) becomes the backup first. */
export function saveGame(state: GameState, storage: StorageLike, now: number): void {
  const snapshot: GameState = { ...state, clock: { ...state.clock, lastSeenAt: now } };
  const previous = storage.getItem(SAVE_KEY);
  if (previous && parseSave(previous)) storage.setItem(BACKUP_KEY, previous);
  storage.setItem(SAVE_KEY, JSON.stringify(snapshot));
}

export type LoadSource = 'save' | 'backup';

/** Loads the main save, falling back to the backup if the main one is missing or corrupt. */
export function loadGame(storage: StorageLike): { state: GameState; source: LoadSource } | null {
  const main = parseSave(storage.getItem(SAVE_KEY));
  if (main) return { state: main, source: 'save' };
  const backup = parseSave(storage.getItem(BACKUP_KEY));
  if (backup) return { state: backup, source: 'backup' };
  return null;
}

export function deleteSave(storage: StorageLike): void {
  storage.removeItem(SAVE_KEY);
  storage.removeItem(BACKUP_KEY);
}

// --- Export / import as a text code: "HCWS1.<checksum>.<base64 of UTF-8 JSON>" ---

function fnv1a(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

function toBase64(text: string): string {
  let bin = '';
  for (const b of new TextEncoder().encode(text)) bin += String.fromCharCode(b);
  return btoa(bin);
}

function fromBase64(b64: string): string {
  const bin = atob(b64);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

export function exportSave(state: GameState): string {
  const b64 = toBase64(JSON.stringify(state));
  return `${EXPORT_PREFIX}.${fnv1a(b64)}.${b64}`;
}

/** Decodes an export code (whitespace tolerated). Throws SaveError with a short reason on any problem. */
export function importSave(code: string, migrations?: Migrations, target?: number): GameState {
  const [prefix, sum, b64, ...extra] = code.replace(/\s+/g, '').split('.');
  if (prefix !== EXPORT_PREFIX || !sum || !b64 || extra.length) throw new SaveError('bad code format');
  if (fnv1a(b64) !== sum) throw new SaveError('code was damaged or incomplete');
  let json: string;
  try {
    json = fromBase64(b64);
  } catch {
    throw new SaveError('bad code encoding');
  }
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new SaveError('bad code contents');
  }
  return migrate(raw, migrations, target);
}
