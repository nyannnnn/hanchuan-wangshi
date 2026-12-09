// Where each unit stands. Allies follow the saved squad formation (the sim's row and slot, S18), the protagonist defaults
// to front-centre there. Pure (no Pixi), so it is unit-tested.
export const PLAYER_UNIT_ID = 'player';
/** The protagonist is drawn this much bigger: 9/8 repeats every 8th source pixel once, an even, crisp pattern. */
export const PLAYER_SCALE = 1.125;

export interface Spot { x: number; y: number; row: 'front' | 'back' }
export interface FormationUnit { id: string; side: 'ally' | 'enemy'; row: 'front' | 'back'; slot: number }

const LANE_FRONT = [322, 366, 410];
const LANE_ALLY_BACK = [344, 388];
const X_ALLY_BACK = [76, 56];
const LANE_ENEMY_BACK = [322, 366, 410];
const X_ENEMY_FRONT = [210, 230, 250];
const X_ENEMY_BACK = [284, 304, 324];

/** Ally spots by saved formation slot (S18): the front-centre unit leads the wedge, the other two stand behind it either side. */
const ALLY_FRONT: Spot[] = [{ x: 132, y: 322, row: 'front' }, { x: 152, y: 366, row: 'front' }, { x: 132, y: 410, row: 'front' }];
const ALLY_BACK: Spot[] = [{ x: X_ALLY_BACK[0], y: LANE_ALLY_BACK[0], row: 'back' }, { x: X_ALLY_BACK[1], y: LANE_ALLY_BACK[1], row: 'back' }];

/** Spot of every unit id. Allies stand where the saved formation put them (their sim row and slot). */
export function formation(units: FormationUnit[]): Map<string, Spot> {
  const out = new Map<string, Spot>();
  for (const u of units.filter((x) => x.side === 'ally')) {
    const spots = u.row === 'front' ? ALLY_FRONT : ALLY_BACK;
    out.set(u.id, spots[u.slot] ?? spots[spots.length - 1]);
  }
  for (const u of units.filter((x) => x.side === 'enemy')) {
    const front = u.row === 'front';
    out.set(u.id, { x: (front ? X_ENEMY_FRONT : X_ENEMY_BACK)[u.slot] ?? 250, y: (front ? LANE_FRONT : LANE_ENEMY_BACK)[u.slot] ?? 380, row: u.row });
  }
  return out;
}
