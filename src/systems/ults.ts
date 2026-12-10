// S20: every role has three 绝技; a 兄弟 picks one in the character view. The 2nd unlocks at a level, the 3rd at the first 突破.
// Legend recruits keep their own signature 绝技. Data: data/roles.json (ultimates, ultUnlocks), data/skills.json.
import type { BrotherState, GameState, SkillDef } from '../types';
import { fail, OK, type GameData, type Result } from './data';
import { findBrother } from './brothers';
import { gachaUnitMods } from './gacha';

export function ultsOf(role: string, data: GameData): string[] {
  const r = data.roles.roles.find((x) => x.id === role);
  return r?.ultimates?.length ? r.ultimates : r ? [r.ultimate] : [];
}

export function ultSkill(id: string, data: GameData): SkillDef | undefined {
  return data.skills.skills.find((s) => s.id === id);
}

/** True when slot (1-based) is open to this 兄弟. */
export function ultSlotOpen(b: BrotherState, slot: number, data: GameData): boolean {
  const u = data.roles.ultUnlocks.find((x) => x.slot === slot);
  if (!u) return slot === 1;
  if (u.level !== undefined && b.level < u.level) return false;
  if (u.breakthrough !== undefined && !b.breakthroughs.includes(u.breakthrough)) return false;
  return true;
}

/** Skill ids this 兄弟 can pick right now, in slot order. */
export function unlockedUlts(b: BrotherState, data: GameData): string[] {
  return ultsOf(b.role, data).filter((_, i) => ultSlotOpen(b, i + 1, data));
}

/** Signature 绝技 of a legend recruit (fixed), if any. */
export function signatureUlt(b: BrotherState, data: GameData): string | undefined {
  return b.kind === 'gacha' ? gachaUnitMods(b, data).ultimateId : undefined;
}

/** The 绝技 the 兄弟 fights with: the signature, else the chosen one if still unlocked, else the role's first. */
export function ultimateOf(b: BrotherState, data: GameData): string {
  const sig = signatureUlt(b, data);
  if (sig) return sig;
  const open = unlockedUlts(b, data);
  if (b.ult && open.includes(b.ult)) return b.ult;
  return open[0] ?? ultsOf(b.role, data)[0];
}

export function chooseUlt(state: GameState, id: string, skillId: string, data: GameData): Result {
  const b = findBrother(state, id);
  if (!b) return fail('no such 兄弟');
  if (signatureUlt(b, data)) return fail('signature 绝技 is fixed');
  if (!unlockedUlts(b, data).includes(skillId)) return fail('绝技 not unlocked');
  b.ult = skillId;
  return OK;
}
