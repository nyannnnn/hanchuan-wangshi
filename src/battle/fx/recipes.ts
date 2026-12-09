// Loads every data/fx/*.json recipe, keyed by id (the 绝技 id it belongs to).
import type { FxRecipe } from '../../types';

const files = import.meta.glob('/data/fx/*.json', { eager: true, import: 'default' }) as Record<string, FxRecipe>;

export const FX_RECIPES: Record<string, FxRecipe> = Object.fromEntries(Object.values(files).map((r) => [r.id, r]));

/** Every op name the director understands (the test checks recipes against it). */
export const FX_OPS = [
  'flash', 'shake', 'hitstop', 'shockwave', 'burst', 'ring', 'star', 'pop', 'glint', 'debris', 'puff', 'crack', 'slash', 'speedlines',
  'afterimage', 'trail', 'aura', 'wall', 'grid', 'rain', 'stars', 'swing',
] as const;
