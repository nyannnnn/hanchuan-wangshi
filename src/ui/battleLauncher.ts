// The single place that launches a battle: fights play in the S6 battle scene, sweeps resolve instantly.
import { Rng } from '../core';
import { buildAllies, buildEnemySquad, finishNodeBattle, runBattle, sweepNode } from '../battle';
import { playMusicOnce, releaseMusic } from '../audio';
import { findNode, squadMembers } from '../systems';
import type { BattleOutcome, BattleReport } from '../types';
import type { Game } from './game';
import { startBattleScene } from '../scenes/battle';

export interface BattleRequest {
  nodeId: string;
  mode: 'fight' | 'sweep';
}

/** Plays the fight in S6's battle scene; falls back to an instant sim if the scene can't start. */
async function playBattle(host: HTMLElement, game: Game, nodeId: string, seed: number): Promise<BattleOutcome> {
  const { state, data } = game;
  try {
    return await startBattleScene(host, { nodeId, state, data, seed });
  } catch (err) {
    console.warn('battle scene failed, resolving instantly', err);
  }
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
    // the battle track ends with the fight: a win plays the sting, then the hub track returns
    if (won) playMusicOnce('victory_sting');
    else releaseMusic();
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
