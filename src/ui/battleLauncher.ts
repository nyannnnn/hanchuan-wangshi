// The single place that launches a battle. Thin adapter: S6 plugs its battle scene in at `playBattle`.
import { Rng } from '../core';
import { buildAllies, buildEnemySquad, finishNodeBattle, runBattle, sweepNode } from '../battle';
import { findNode, squadMembers } from '../systems';
import type { BattleOutcome, BattleReport } from '../types';
import type { Game } from './game';

export interface BattleRequest {
  nodeId: string;
  mode: 'fight' | 'sweep';
}

/**
 * Lead wires S6 here: replace the body with
 *   return startBattleScene(host, { nodeId, state: game.state, data: game.data, seed });
 * It must resolve with { won, events } once the player has watched the fight. Nothing else in the UI changes.
 */
async function playBattle(_host: HTMLElement, game: Game, nodeId: string, seed: number): Promise<BattleOutcome> {
  const { state, data } = game;
  const node = findNode(data, nodeId);
  if (!node) return { won: false, events: [] };
  const result = runBattle(
    {
      seed,
      allies: buildAllies(squadMembers(state), data),
      enemies: buildEnemySquad(node, data),
      autoUltimate: state.settings.autoUltimate,
    },
    data,
  );
  return { won: result.winner === 'ally', events: result.events };
}

/** Resolves a fight or sweep, applies its consequences to the save, and reports what changed. */
export async function launchBattle(host: HTMLElement, game: Game, req: BattleRequest): Promise<BattleReport> {
  const { state, data } = game;
  const before = { money: state.money, fame: state.fame };
  let won: boolean;
  if (req.mode === 'sweep') {
    const r = sweepNode(state, req.nodeId, data);
    won = r.ok && r.won === true;
  } else {
    const seed = game.withRng((rng: Rng) => rng.int(0, 0x7fffffff));
    const outcome = await playBattle(host, game, req.nodeId, seed);
    won = outcome.won;
    finishNodeBattle(state, req.nodeId, won, data);
  }
  game.changed();
  return {
    nodeId: req.nodeId,
    mode: req.mode,
    won,
    money: Math.max(0, state.money - before.money),
    fame: Math.max(0, state.fame - before.fame),
  };
}
