// S20: who looks like what. A look is derived from the brother's id (so it never changes), hand-picked for gacha recruits,
// and drawn from the rival gangs' dark palettes with red accents for enemies. Pure: no Pixi, no DOM.
import type { BrotherState, LookSpec } from '../types';
import { PLAYER_ID } from './newGame';
import type { GameData } from './data';

export function hashStr(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h >>> 0;
}

/** Picks from a list by a salted hash (each salt gives an independent choice). */
function pick<T>(list: readonly T[], key: string, salt: string): T {
  return list[hashStr(`${salt}:${key}`) % list.length];
}

const PLAIN: LookSpec = { head: 'none', acc: [], palette: 'base', heavy: false };

/** The look of a 兄弟. The protagonist and story 兄弟 keep their own sheets untouched. */
export function lookForBrother(b: Pick<BrotherState, 'id' | 'kind' | 'role' | 'look' | 'gacha'>, data: GameData): LookSpec {
  if (b.id === PLAYER_ID || b.kind === 'story') return PLAIN;
  const L = data.looks;
  const key = b.look !== undefined ? String(b.look) : b.id;
  const hand = b.kind === 'gacha' && b.gacha ? L.gacha[b.gacha.recruitId] : undefined;
  const outer = hand?.outer ? L.pools.outer.find((o) => o.id === hand.outer) ?? L.handOuter?.find((o) => o.id === hand.outer) ?? pick(L.pools.outer, key, 'outer') : pick(L.pools.outer, key, 'outer');
  const acc = hand ? hand.acc : [pick(L.pools.acc, key, 'acc')].filter((a) => a !== 'none');
  const weapons = L.pools.weapons[b.role] ?? [];
  return {
    head: hand ? hand.head : pick(L.pools.head, key, 'head'),
    acc,
    ...(outer.extra ? { extra: outer.extra } : {}),
    ...(hand?.weapon ? { weapon: hand.weapon } : weapons.length && !L.roleBaked.includes(b.role) ? { weapon: pick(weapons, key, 'weapon') } : {}),
    palette: outer.palette,
    heavy: hand?.heavy ?? (hashStr(`heavy:${key}`) % 100 < L.pools.heavyChance * 100),
    ...(hand?.big ? { big: hand.big } : {}),
  };
}

/** The look of an enemy: its own gang's dark palette family with red accents, varied by its type and slot. */
export function lookForEnemy(typeId: string, role: string, index: number, data: GameData): LookSpec {
  const L = data.looks;
  const key = `${typeId}:${index}`;
  const weapons = L.pools.enemyWeapons[role] ?? [];
  const head = pick(L.pools.enemyHead, key, 'ehead');
  return {
    head,
    acc: [pick(L.pools.enemyAcc, key, 'eacc')].filter((a) => a !== 'none'),
    ...(weapons.length && !L.roleBaked.includes(role) ? { weapon: pick(weapons, key, 'eweapon') } : {}),
    palette: pick(L.pools.gangPalettes, key, 'gang'),
    heavy: hashStr(`eheavy:${key}`) % 100 < 30,
  };
}
