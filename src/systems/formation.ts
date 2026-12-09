// Squad formation (S18): which of the 5 slots each squad member stands in. Pure; the save keeps `state.formation`.
// Slots 0-2 are the front row (0 top lane, 1 centre, 2 bottom lane), slots 3-4 the back row.
import type { BrotherState, FormationSlots, GameState, RolesFile } from '../types';
import { FORMATION_SLOTS, FRONT_SLOTS } from '../types/formation';
import type { GameData } from './data';
import { squadMembers } from './brothers';

export const emptyFormation = (): FormationSlots => Array<string | null>(FORMATION_SLOTS).fill(null);

export const slotRow = (slot: number): 'front' | 'back' => (slot < FRONT_SLOTS ? 'front' : 'back');
/** Position inside the row: front 0..2, back 0..1. */
export const slotInRow = (slot: number): number => (slot < FRONT_SLOTS ? slot : slot - FRONT_SLOTS);

/** Where a fresh member of a role stands first: the centre front for front roles, the back for back roles. */
const ORDER = { front: [1, 0, 2, 3, 4], back: [3, 4, 1, 0, 2] };

/**
 * Keeps every saved slot whose 兄弟 is still in the squad, then seats the rest by preferred row (front roles first so
 * the protagonist and 胖子 get the centre). Never puts two people in one slot; extra members beyond 5 are dropped.
 */
export function placeSquad(members: { id: string; role: string }[], saved: readonly (string | null)[] | undefined, roles: RolesFile): FormationSlots {
  const ids = new Set(members.map((m) => m.id));
  const slots = emptyFormation();
  const used = new Set<string>();
  (saved ?? []).slice(0, FORMATION_SLOTS).forEach((id, i) => {
    if (id && ids.has(id) && !used.has(id)) { slots[i] = id; used.add(id); }
  });
  const pref = (role: string) => roles.roles.find((r) => r.id === role)?.preferredRow ?? 'any';
  const rank = (m: { role: string }) => (pref(m.role) === 'any' ? 1 : 0);
  const rest = members.filter((m) => !used.has(m.id)).map((m, i) => ({ m, i })).sort((a, b) => rank(a.m) - rank(b.m) || a.i - b.i);
  for (const { m } of rest) {
    const order = pref(m.role) === 'back' ? ORDER.back : ORDER.front;
    const at = order.find((i) => slots[i] === null);
    if (at !== undefined) slots[at] = m.id;
  }
  return slots;
}

/** The current formation of the squad (saved choices kept, newcomers seated). */
export function getFormation(state: GameState, data: GameData): FormationSlots {
  return placeSquad(squadMembers(state), state.formation, data.roles);
}

/** Squad members with their row and in-row slot, in slot order (front 0..2 then back 0..1). */
export function formationOrder(state: GameState, data: GameData): { brother: BrotherState; slot: number; row: 'front' | 'back'; index: number }[] {
  const slots = getFormation(state, data);
  const out: { brother: BrotherState; slot: number; row: 'front' | 'back'; index: number }[] = [];
  slots.forEach((id, i) => {
    const brother = id ? state.brothers.find((b) => b.id === id) : undefined;
    if (brother) out.push({ brother, slot: i, row: slotRow(i), index: slotInRow(i) });
  });
  return out;
}

/** Swaps two slots (either may be empty). Returns a new array. */
export function swapSlots(slots: readonly (string | null)[], a: number, b: number): FormationSlots {
  const out = [...slots];
  [out[a], out[b]] = [out[b] ?? null, out[a] ?? null];
  return out;
}

/** Saves the normalised formation into the state (call after the squad or the player's arrangement changes). */
export function setFormation(state: GameState, slots: readonly (string | null)[], data: GameData): void {
  state.formation = placeSquad(squadMembers(state), slots, data.roles);
}
