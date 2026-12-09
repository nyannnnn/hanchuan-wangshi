// New-game state: data/start.json plus the name and look chosen in character creation.
import { createInitialState } from '../core/state';
import type { GameState } from '../types';
import type { GameData } from './data';

export const PLAYER_ID = 'player';
export const LOOK_COUNT = 4;
export const NAME_MAX = 6;

/** Trims and checks a protagonist name: 1 to 6 characters (counted as characters, not UTF-16 units). Returns the clean name or null. */
export function cleanPlayerName(raw: string): string | null {
  // eslint-disable-next-line no-control-regex
  const name = raw.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  const len = Array.from(name).length;
  return len >= 1 && len <= NAME_MAX ? name : null;
}

/** A fresh save: start money, and the protagonist as a squad unit with the chosen name and look. */
export function createNewGame(now: number, name: string, look: number, data: GameData, seed?: number): GameState {
  const state = createInitialState(now, seed);
  const p = data.start.player;
  state.player = { name, look: Math.min(LOOK_COUNT - 1, Math.max(0, Math.floor(look))) };
  state.money = data.start.money;
  state.brothers.push({
    id: p.id, kind: 'story', role: p.role, baseStats: { ...p.baseStats }, breakthroughs: [], level: p.level, loyalty: p.loyalty,
    assignment: p.squad ? { kind: 'squad' } : { kind: 'idle' }, gear: {},
  });
  return state;
}
