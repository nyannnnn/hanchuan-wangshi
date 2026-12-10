// Loads every data/fx/*.json recipe, keyed by id (the 绝技 id it belongs to).
import type { FxRecipe } from '../../types';

const files = import.meta.glob('/data/fx/*.json', { eager: true, import: 'default' }) as Record<string, FxRecipe>;

export const FX_RECIPES: Record<string, FxRecipe> = Object.fromEntries(Object.values(files).map((r) => [r.id, r]));

/** Every op name the director understands (the test checks recipes against it). */
export const FX_OPS = [
  'flash', 'shake', 'hitstop', 'shockwave', 'burst', 'ring', 'star', 'pop', 'glint', 'debris', 'puff', 'crack', 'slash', 'speedlines',
  'afterimage', 'trail', 'aura', 'wall', 'grid', 'rain', 'stars', 'swing', 'clip', 'sfx', 'line', 'slowmo',
  'gun', 'beam', 'hop', 'blink',
] as const;

/** Ultimates without their own recipe (e.g. story 兄弟 绝技) borrow the recipe of their role's ultimate. */
export function withRoleFallbacks(
  recipes: Record<string, FxRecipe>,
  skills: { id: string; kind: string; role?: string; variantOf?: string }[],
  roles: { id: string; ultimate: string }[],
): Record<string, FxRecipe> {
  const out = { ...recipes };
  for (const s of skills) {
    if (s.kind !== 'ultimate' || out[s.id] || !s.role) continue;
    const base = (s.variantOf ? recipes[s.variantOf] : undefined) ?? recipes[roles.find((r) => r.id === s.role)?.ultimate ?? ''];
    if (base) out[s.id] = { ...base, id: s.id };
  }
  return out;
}
