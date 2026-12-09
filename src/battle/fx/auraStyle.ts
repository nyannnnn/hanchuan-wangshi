// Which colours an aura or a skill's motion uses. Pure data lookups (no Pixi): everything is derived from the role's
// 绝技 recipe in data/fx, so a new role or story 绝技 needs no code. A recipe may set `aura: { color }` to override.
import type { FxOp, FxRecipe } from '../../types';
import { C, colorOf } from './palette';

export type AuraKind = 'ready' | 'ult' | 'rage' | 'boss';
export interface AuraColors { core: number; hot: number }

/** Last-resort colours per known role id (only used when a recipe has no colour of its own). */
const ROLE_FALLBACK: Record<string, number> = { dingMen: C.sky, daShou: C.ember, shenShou: C.cyan, junShi: C.lilac, zhangFang: C.gold };
const NEUTRAL = new Set<number>([C.white, C.ink, C.dusk, C.fog, C.steel]);

const mixHex = (a: number, b: number, k: number): number => {
  const ch = (s: number) => Math.round(((a >> s) & 255) * (1 - k) + ((b >> s) & 255) * k);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
};

function firstColour(ops: FxOp[] | undefined): number | undefined {
  for (const op of ops ?? []) {
    const names = [op.color, ...(Array.isArray(op.colors) ? op.colors : []), op.tone].filter((v) => typeof v === 'string') as string[];
    for (const n of names) {
      const c = colorOf(n, -1);
      if (c >= 0 && !NEUTRAL.has(c)) return c;
    }
  }
  return undefined;
}

/** Base colour of a recipe (explicit `aura.color`, else the first non-neutral colour of cast, attack, hit). */
export function recipeColour(r: FxRecipe | undefined): number | undefined {
  const explicit = r?.aura?.color;
  if (explicit) return colorOf(explicit, -1) >= 0 ? colorOf(explicit) : undefined;
  return firstColour(r?.cast) ?? firstColour(r?.attack) ?? firstColour(r?.hit);
}

export function auraColors(base: number): AuraColors {
  return { core: base, hot: mixHex(base, 0xffffff, 0.55) };
}

/** Colours for a role: its ultimate's recipe, then the fallback table, then white-hot gold. */
export function roleAuraColors(role: string, recipes: Record<string, FxRecipe>, roles: { id: string; ultimate: string }[]): AuraColors {
  const ult = roles.find((r) => r.id === role)?.ultimate;
  return auraColors(recipeColour(ult ? recipes[ult] : undefined) ?? ROLE_FALLBACK[role] ?? C.gold);
}

export const RAGE_COLORS = auraColors(C.red);
export const BOSS_COLORS = auraColors(C.gold);

/** How a skill moves its user. Derived from the skill's data, no per-skill code. */
export interface MotionProfile {
  /** crouch before the move (scale multipliers) */
  squash: { x: number; y: number };
  /** stretch while lunging */
  stretch: { x: number; y: number };
  trail: boolean;
  /** crescent tone for the swing smear */
  smear: 'white' | 'gold';
  /** how many smear streaks */
  streaks: number;
}

export function motionProfile(skill: { kind?: string; hits?: number; mSkill?: number } | undefined, recipe?: FxRecipe): MotionProfile {
  const ult = skill?.kind === 'ultimate';
  const heavy = ult || (skill?.mSkill ?? 0) >= 2;
  const fast = (skill?.hits ?? 1) >= 3 || (recipe?.timing?.walk ?? 1) < 0.15;
  return {
    squash: heavy ? { x: 1.18, y: 0.8 } : { x: 1.12, y: 0.88 },
    stretch: fast ? { x: 1.2, y: 0.88 } : { x: 1.14, y: 0.92 },
    trail: ult || fast,
    smear: heavy ? 'gold' : 'white',
    streaks: heavy ? 4 : 2,
  };
}
