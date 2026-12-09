// View-only formation: where each ally stands. The protagonist always takes the front-centre spot; everyone else keeps
// the sim's row order. Pure (no Pixi), so it is unit-tested. The sim's own row/slot (targeting) is never changed.
export const PLAYER_UNIT_ID = 'player';
/** The protagonist is drawn this much bigger: 9/8 repeats every 8th source pixel once, an even, crisp pattern. */
export const PLAYER_SCALE = 1.125;

export interface Spot { x: number; y: number; row: 'front' | 'back' }
export interface FormationUnit { id: string; side: 'ally' | 'enemy'; row: 'front' | 'back'; slot: number }

const LANE_FRONT = [322, 366, 410];
const X_ALLY_FRONT = [150, 130, 110];
const LANE_ALLY_BACK = [344, 388];
const X_ALLY_BACK = [76, 56];
const LANE_ENEMY_BACK = [322, 366, 410];
const X_ENEMY_FRONT = [210, 230, 250];
const X_ENEMY_BACK = [284, 304, 324];

/** The wedge used when the protagonist fights: the leader a step ahead of the line, two flankers behind and either side. */
const SPEARHEAD: Spot = { x: 152, y: 366, row: 'front' };
const FLANK: Spot[] = [{ x: 132, y: 322, row: 'front' }, { x: 132, y: 410, row: 'front' }];
const BACK: Spot[] = [{ x: X_ALLY_BACK[0], y: LANE_ALLY_BACK[0], row: 'back' }, { x: X_ALLY_BACK[1], y: LANE_ALLY_BACK[1], row: 'back' }];

/** Spot of every unit id. */
export function formation(units: FormationUnit[]): Map<string, Spot> {
  const out = new Map<string, Spot>();
  const allies = units.filter((u) => u.side === 'ally');
  const hero = allies.find((u) => u.id === PLAYER_UNIT_ID);
  const rest = allies.filter((u) => u !== hero).sort((a, b) => (a.row === b.row ? a.slot - b.slot : a.row === 'front' ? -1 : 1));
  if (hero) {
    out.set(hero.id, SPEARHEAD);
    const spots = [...FLANK, ...BACK];
    rest.forEach((u, i) => out.set(u.id, spots[i] ?? BACK[BACK.length - 1]));
  } else {
    for (const u of allies) {
      const front = u.row === 'front';
      out.set(u.id, { x: (front ? X_ALLY_FRONT : X_ALLY_BACK)[u.slot] ?? 100, y: (front ? LANE_FRONT : LANE_ALLY_BACK)[u.slot] ?? 380, row: u.row });
    }
  }
  for (const u of units.filter((x) => x.side === 'enemy')) {
    const front = u.row === 'front';
    out.set(u.id, { x: (front ? X_ENEMY_FRONT : X_ENEMY_BACK)[u.slot] ?? 250, y: (front ? LANE_FRONT : LANE_ENEMY_BACK)[u.slot] ?? 380, row: u.row });
  }
  return out;
}
