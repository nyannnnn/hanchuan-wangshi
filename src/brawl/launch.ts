// Entry points of the brawler prototype: the Settings button (a real save) and `?debug=brawl` (a demo roster, nothing saved).
import { DEFAULT_SETTINGS, createInitialState } from '../core/state';
import { defaultData, type GameData } from '../systems/data';
import { installPress } from '../ui/dom';
import { setSfxHandler } from '../ui/sound';
import { installAudio, playSfx } from '../audio';
import type { BrotherState, GameState } from '../types';
import { brawlDebug, startBrawl } from './scene';

interface GameLike {
  state: GameState;
  data: GameData;
  incomePerSec(): number;
  changed(): void;
}

/** From the Settings tab: plays one run with the player's real roster; the reward goes through the normal systems and is saved. */
export async function launchBrawl(game: GameLike): Promise<void> {
  const host = document.getElementById('app') ?? document.body;
  await startBrawl({ host, state: game.state, data: game.data, incomePerSec: game.incomePerSec(), onPaid: () => game.changed() });
}

const DEMO: [string, number, number, number, number][] = [
  ['dingMen', 6, 12, 4, 3],
  ['daShou', 10, 8, 5, 3],
  ['shenShou', 8, 6, 10, 4],
  ['junShi', 5, 5, 6, 12],
  ['zhangFang', 4, 5, 4, 10],
];

/** `?debug=brawl`: easy=1 role=<id> brother=<n> start=<room> stress=<n> god=1 power=<x> gun=1 seed=<n> fx=low. Nothing is saved. */
export async function runBrawlDebug(root: HTMLElement, params: URLSearchParams): Promise<void> {
  const data = defaultData;
  const state = createInitialState(Date.now());
  const k = Number(params.get('level') ?? 6);
  state.brothers = DEMO.map(([role, a, v, g, w], i): BrotherState => ({
    id: `demo${i}`, kind: 'recruit', role, level: k, loyalty: 60, breakthroughs: [], gear: {}, assignment: { kind: 'squad' },
    baseStats: { attack: a * 2, vitality: v * 2, agility: g * 2, wisdom: w * 2 },
  }));
  installAudio(() => DEFAULT_SETTINGS);
  setSfxHandler((n) => playSfx(n));
  installPress();
  brawlDebug.onReady = (h) => { (window as unknown as Record<string, unknown>).__brawl = h; };
  for (;;) {
    await startBrawl({
      host: root, state, data, incomePerSec: 5,
      debug: {
        role: params.get('role') ?? undefined,
        brother: params.get('brother') !== null ? Number(params.get('brother')) : undefined,
        startRoom: params.get('start') !== null ? Number(params.get('start')) : undefined,
        stress: params.get('stress') ? Number(params.get('stress')) : undefined,
        invincible: params.get('god') === '1',
        power: params.get('power') ? Number(params.get('power')) : undefined,
        gun: params.get('gun') === '1',
        easy: params.get('easy') === '1',
        seed: params.get('seed') ? Number(params.get('seed')) : undefined,
        quality: params.get('fx') === 'low' ? 'low' : undefined,
      },
    });
    if (params.get('once') === '1') return;
  }
}
