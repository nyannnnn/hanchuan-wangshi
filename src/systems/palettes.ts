// S17: which colour variant of the role sheet a 兄弟 wears. Deterministic per brother id (pure, no DOM).
import type { BrotherState, PaletteVariant } from '../types';
import type { GameData } from './data';
import { hashId } from '../core/hash';
import { PLAYER_ID } from './newGame';

/** Variant id for a 兄弟: plain recruits and gacha recruits pick from the non-base variants by id; the protagonist and story 兄弟 keep 'base'. */
export function paletteIdFor(b: Pick<BrotherState, 'id' | 'kind'>, data: GameData): string {
  if (b.id === PLAYER_ID || b.kind === 'story') return 'base';
  // S20: the colours come with the look (outerwear); the plain pool is what is left when a brother has none
  const pool = data.palettes.variants.filter((v) => v.id !== 'base' && !v.family);
  return pool.length ? pool[hashId(`pal:${b.id}`) % pool.length].id : 'base';
}

export function paletteVariant(data: GameData, id: string | undefined): PaletteVariant | undefined {
  return id ? data.palettes.variants.find((v) => v.id === id) : undefined;
}
