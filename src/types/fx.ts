// data/fx/*.json: a 绝技 (or boss moment) composed from library pieces. One recipe = a few timed phases of ops.
export type FxWhere =
  | 'caster' | 'casterFoot' | 'target' | 'targetFoot' | 'field' | 'wall' | 'wallBase'
  | 'allies' | 'enemies' | 'eachAlly' | 'eachEnemy' | 'hitFoot' | 'between';

/** One effect step. `t` is seconds after the phase starts (game time, so hit-stop freezes it). Other keys depend on `op`. */
export interface FxOp {
  op: string;
  t?: number;
  at?: FxWhere;
  [param: string]: unknown;
}

export interface FxRecipe {
  id: string;
  /** Overrides of the view's attack timings while this skill plays (seconds). */
  /** Optional aura colour (palette name or hex) for the unit casting this 绝技; defaults to the recipe's first colour. */
  aura?: { color?: string };
  timing?: { walk?: number; windup?: number; recover?: number; hitGap?: number; /** caster stays put and braces instead of walking or throwing */ stay?: boolean };
  /** Once, right after the cut-in ends. */
  cast?: FxOp[];
  /** Once per 'attack' event, starting when the attacker starts moving toward its target. */
  attack?: FxOp[];
  /** Once per 'hit' event of the skill (ctx index/count available). */
  hit?: FxOp[];
}
