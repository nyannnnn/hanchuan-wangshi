// A simple scripted player: decides one input frame from the sim state. Used by tests and by the Playwright run
// (which turns the decision into real touches).
import type { BrawlInput } from '../types';
import type { Brawl } from './sim';

/** `gated` taps on a fixed tick rhythm (headless runs); without it the press is held true while the situation calls for it (a caller that polls slowly taps on it). */
export function botInput(sim: Brawl, gated = true): BrawlInput {
  const none: BrawlInput = { moveX: 0, moveY: 0, attack: false, dodge: false, ult: false, jump: false };
  const p = sim.player;
  if (sim.phase === 'walk') return { ...none, moveX: 1, moveY: 0 };
  if (sim.phase !== 'fight' && sim.phase !== 'cleared') return none;
  const foes = sim.alive;
  if (!foes.length) return none;
  let t = foes[0];
  for (const e of foes) if (Math.abs(e.x - p.x) < Math.abs(t.x - p.x)) t = e;
  // dodge a telegraphed blow that is about to land on us
  const danger = foes.some((e) => (e.st === 'windup' || (e.st === 'strike' && e.move === 'charge')) && Math.abs(e.x - p.x) < (e.kind === 'boss' ? 90 : 50) && true && e.t > 0.25);
  const dx = t.x - p.x;
  const face = dx >= 0 ? 1 : -1;
  const wantX = t.x - face * 26;
  const near = Math.abs(dx) <= 38 && Math.abs(t.z - p.z) <= 20;
  const crowd = foes.filter((e) => Math.abs(e.x - p.x) < 80).length;
  return {
    moveX: near ? face * 0.3 : Math.max(-1, Math.min(1, (wantX - p.x) / 10)),
    moveY: 0,
    jump: false,
    attack: near && (!gated || sim.ticks % 6 === 0),
    dodge: danger && (!gated || sim.ticks % 3 === 0),
    ult: sim.ult >= sim.tune.ult.max && (crowd >= 2 || t.kind === 'boss'),
  };
}
