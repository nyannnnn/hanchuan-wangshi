// S20: every role has three 绝技; a 兄弟 picks one in the character view. The 2nd unlocks at a level, the 3rd at the first 突破.
// Gacha recruits with a signature (or a passive's stronger variant) get it as an extra, always-open option on top
// of the role's 绝技 (the base 绝技 it is a variant of is left out); it is their default until they pick another. Data: data/roles.json (ultimates, ultUnlocks), data/skills.json.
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

/** Signature 绝技 of a gacha recruit (or its passive's stronger variant), if any. */
export function signatureUlt(b: BrotherState, data: GameData): string | undefined {
  return b.kind === 'gacha' ? gachaUnitMods(b, data).ultimateId : undefined;
}

/** Every 绝技 this 兄弟 can choose from, in display order: the signature first (always open), then the role's three
 *  with their unlock slot (the base 绝技 a variant replaces is dropped). */
export function ultOptions(b: BrotherState, data: GameData): { id: string; slot: number; open: boolean; signature: boolean }[] {
  const sig = signatureUlt(b, data);
  const replaced = sig ? data.skills.skills.find((s) => s.id === sig)?.variantOf : undefined;
  const role = ultsOf(b.role, data)
    .map((id, i) => ({ id, slot: i + 1, open: ultSlotOpen(b, i + 1, data), signature: false }))
    .filter((o) => o.id !== replaced);
  return sig ? [{ id: sig, slot: 0, open: true, signature: true }, ...role] : role;
}

/** Skill ids this 兄弟 can pick right now. */
export function unlockedUlts(b: BrotherState, data: GameData): string[] {
  return ultOptions(b, data).filter((o) => o.open).map((o) => o.id);
}

/** The 绝技 the 兄弟 fights with: the chosen one if still open, else the signature, else the role's first. */
export function ultimateOf(b: BrotherState, data: GameData): string {
  const open = unlockedUlts(b, data);
  if (b.ult && open.includes(b.ult)) return b.ult;
  return open[0] ?? ultsOf(b.role, data)[0];
}

export function chooseUlt(state: GameState, id: string, skillId: string, data: GameData): Result {
  const b = findBrother(state, id);
  if (!b) return fail('no such 兄弟');
  if (!unlockedUlts(b, data).includes(skillId)) return fail('绝技 not unlocked');
  b.ult = skillId;
  return OK;
}
