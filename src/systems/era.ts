// Era and reputation lookups derived from state (no extra state needed).
import type { EraDef, GameState, ReputationRank } from '../types';
import type { GameData } from './data';

/** Era = 1 + era bosses cleared, capped at the last era in eras.json. */
export function currentEraNumber(state: GameState, data: GameData): number {
  const cleared = data.turf.nodes.filter((n) => n.eraBoss && state.turf[n.id]?.cleared).length;
  return Math.min(1 + cleared, data.eras.eras.length);
}

export function currentEra(state: GameState, data: GameData): EraDef {
  const n = currentEraNumber(state, data);
  return data.eras.eras.find((e) => e.era === n) ?? data.eras.eras[0];
}

export function reputationRank(fame: number, data: GameData): ReputationRank {
  let best = data.resources.reputationRanks[0];
  for (const r of data.resources.reputationRanks) if (fame >= r.min && r.min >= best.min) best = r;
  return best;
}

export function rankIndex(rankId: string, data: GameData): number {
  return data.resources.reputationRanks.findIndex((r) => r.id === rankId);
}
