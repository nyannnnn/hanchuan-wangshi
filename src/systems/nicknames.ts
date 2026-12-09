// S17: generic 外号 for plain recruits (data/nicknames.json), stored on the 兄弟 when recruited.
import type { Rng } from '../core/rng';
import type { GameState } from '../types';
import type { GameData } from './data';

/** A 外号 nobody in the roster has yet; once the pool is used up, a repeat gets a numeral suffix. */
export function pickNickname(state: GameState, rng: Rng, data: GameData): string {
  const pool = data.nicknames.nicknames;
  const used = new Set(state.brothers.map((b) => b.nick).filter(Boolean));
  const free = pool.filter((n) => !used.has(n));
  if (free.length) return rng.pick(free);
  const base = rng.pick(pool);
  let n = 2;
  while (used.has(`${base}${n}`)) n += 1;
  return `${base}${n}`;
}
