// Sweep and battle results: connects the simulator to the game state.
import { Rng } from '../core/rng';
import type { GameState } from '../types';
import { OK, fail, type GameData, type Result } from '../systems/data';
import { addLoyalty, squadMembers, squadPower } from '../systems/brothers';
import { addHeat } from '../systems/heat';
import { completeFightRequest } from '../systems/patrons';
import { enemyPowerAt, findNode, grantSweep, resolveDefense, takeNode } from '../systems/turf';
import { buildAllies, buildEnemySquad } from './squads';
import { runBattle } from './sim';

/** A sweep needs a cleared node and squad power ≥ 1.2 × enemy power. */
export function canSweep(state: GameState, nodeId: string, data: GameData): Result {
  const node = findNode(data, nodeId);
  if (!node) return fail('no such node');
  if (!state.turf[nodeId]?.cleared) return fail('node not cleared');
  const squad = squadMembers(state);
  if (squad.length === 0) return fail('empty squad');
  if (squadPower(squad, data) < data.battle.sweepPowerRatio * enemyPowerAt(node, data)) return fail('squad too weak');
  return OK;
}

export interface SweepResult {
  ok: boolean;
  reason?: string;
  won?: boolean;
  duration?: number;
  money?: number;
  fame?: number;
}

/**
 * Auto-resolves a battle on a cleared node with the real simulator (auto 绝技 on). The seed comes from the
 * save's RNG, so a given save state always sweeps the same way. A win pays the sweep reward.
 */
export function sweepNode(state: GameState, nodeId: string, data: GameData, now?: number): SweepResult {
  const can = canSweep(state, nodeId, data);
  if (!can.ok) return { ok: false, reason: can.reason };
  const node = findNode(data, nodeId)!;
  const rng = new Rng(state.rngState);
  const seed = rng.int(0, 0x7fffffff);
  state.rngState = rng.state;
  const squad = squadMembers(state);
  const result = runBattle(
    { seed, allies: buildAllies(squad, data, state.formation), enemies: buildEnemySquad(node, data), autoUltimate: true }, data,
  );
  const won = result.winner === 'ally';
  const before = { money: state.money, fame: state.fame };
  settle(state, squad.map((b) => b.id), won, data);
  if (won) grantSweep(state, nodeId, data, now);
  return {
    ok: true, won, duration: result.duration, money: state.money - before.money, fame: state.fame - before.fame,
  };
}

/** Heat, 义气 and win count after any battle. */
function settle(state: GameState, squadIds: string[], won: boolean, data: GameData): void {
  addHeat(state, data.systems.turf.heatPerBattle, data);
  const delta = won ? data.systems.loyalty.battleWinGain : -data.systems.loyalty.slackLossPerBattleLoss;
  for (const b of state.brothers) if (squadIds.includes(b.id)) addLoyalty(b, delta, data);
  if (won) state.stats.battlesWon += 1;
}

/**
 * Applies the outcome of a battle the player watched on a node: a pending defense is resolved, a first win
 * takes the node, a win on a cleared node pays the sweep reward. Fight requests from patrons complete on a win.
 */
export function finishNodeBattle(state: GameState, nodeId: string, won: boolean, data: GameData, now?: number): Result {
  const node = findNode(data, nodeId);
  if (!node) return fail('no such node');
  const squadIds = squadMembers(state).map((b) => b.id);
  let r: Result = OK;
  if (state.pendingDefense.includes(nodeId)) r = resolveDefense(state, nodeId, won, data);
  else if (won && !state.turf[nodeId]?.cleared) r = takeNode(state, nodeId, data);
  else if (won) r = grantSweep(state, nodeId, data, now);
  if (!r.ok) return r;
  settle(state, squadIds, won, data);
  if (won) completeFightRequest(state, nodeId, data);
  return OK;
}
