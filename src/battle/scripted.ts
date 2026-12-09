// Squads for story battles: a turf node's enemies, or a squad written in the chapter script (task S8).
import type { GameState, ScriptedSquad, ScriptedUnit } from '../types';
import { squadMembers } from '../systems/brothers';
import type { GameData } from '../systems/data';
import { PLAYER_ID } from '../systems/newGame';
import { findNode } from '../systems/turf';
import type { BattleUnit } from './sim';
import { buildAllies, buildEnemySquad, placeRows, statsForPower } from './squads';

export interface StorySquads {
  allies: BattleUnit[];
  enemies: BattleUnit[];
  /** Backdrop district for the battle scene. */
  district: string;
}

function scriptedUnit(u: ScriptedUnit, id: string, side: 'ally' | 'enemy', data: GameData): Omit<BattleUnit, 'row' | 'slot'> {
  const level = u.level ?? 1;
  const weights = (data.systems.recruit.roleStatWeights[u.role] ?? data.systems.recruit.roleStatWeights.daShou) as unknown as Record<string, number>;
  const stats = u.stats ?? statsForPower(weights, level, u.power ?? 100, data);
  const name = u.name ?? data.roles.roles.find((r) => r.id === u.role)?.name ?? u.role;
  return { id, name, side, role: u.role, level, stats, boss: u.boss, ultimateId: u.ultimateId };
}

/** Allies default to the player's squad (never empty: falls back to the protagonist, then to the start unit). */
function partyAllies(state: GameState, data: GameData): BattleUnit[] {
  const squad = squadMembers(state);
  const pool = squad.length ? squad : state.brothers.filter((b) => b.id === PLAYER_ID).concat(state.brothers).slice(0, 1);
  if (pool.length) return buildAllies(pool, data, state.formation);
  const p = data.start.player;
  return placeRows([scriptedUnit({ role: p.role, level: p.level, stats: p.baseStats, name: state.player.name }, 'party0', 'ally', data)], data);
}

/** Builds both sides of a `battle` command: `squad` (scripted) wins over `node`. */
export function buildStorySquads(spec: { node?: string; squad?: ScriptedSquad }, state: GameState, data: GameData): StorySquads {
  const sq = spec.squad;
  if (sq) {
    const allies = sq.allies?.length
      ? placeRows(sq.allies.map((u, i) => scriptedUnit(u, `s_a${i}`, 'ally', data)), data)
      : partyAllies(state, data);
    const enemies = placeRows(sq.enemies.map((u, i) => scriptedUnit(u, `e${i}`, 'enemy', data)), data, data.battle.enemiesMax);
    return { allies, enemies, district: sq.district ?? data.turf.districts[0].id };
  }
  const node = spec.node ? findNode(data, spec.node) : undefined;
  if (!node) throw new Error(`story battle: unknown node ${spec.node}`);
  return { allies: partyAllies(state, data), enemies: buildEnemySquad(node, data), district: node.district };
}
