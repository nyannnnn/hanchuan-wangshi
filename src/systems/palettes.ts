// S17: which colour variant of the role sheet a 兄弟 wears. Deterministic per brother id (pure, no DOM).
import type { BrotherState, PaletteVariant } from '../types';
import type { GameData } from './data';
import { hashId } from '../core/hash';
import { PLAYER_ID } from './newGame';

/** Variant id for a 兄弟: plain recruits and gacha recruits pick from the non-base variants by id; the protagonist and story 兄弟 keep 'base'. */
export function paletteIdFor(b: Pick<BrotherState, 'id' | 'kind'>, data: GameData): string {
  if (b.id === PLAYER_ID || b.kind === 'story') return 'base';
  const pool = data.palettes.variants.filter((v) => v.id !== 'base');
  return pool.length ? pool[hashId(`pal:${b.id}`) % pool.length].id : 'base';
}

export function paletteVariant(data: GameData, id: string | undefined): PaletteVariant | undefined {
  return id ? data.palettes.variants.find((v) => v.id === id) : undefined;
}
