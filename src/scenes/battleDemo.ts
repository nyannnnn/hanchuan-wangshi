// `?debug=battle`: a demo squad against a node from the data, looping forever. Query options:
// node=<turf node id> boss=1 player=1 (one unit becomes the protagonist) seed=<n> power=<squad/enemy power ratio> cleared=1 (skip button) weather=rain|snow auto=1
import { startBattleScene, battleDebug } from './battle';
import { createInitialState } from '../core/state';
import { defaultData } from '../systems/data';
import { squadPower } from '../systems/brothers';
import { enemyPowerAt, findNode } from '../systems/turf';
import type { BrotherState, GameState, Stats } from '../types';

const ROLES: [string, Stats][] = [
  ['dingMen', { attack: 6, vitality: 12, agility: 4, wisdom: 3 }],
  ['daShou', { attack: 10, vitality: 8, agility: 5, wisdom: 3 }],
  ['shenShou', { attack: 8, vitality: 6, agility: 10, wisdom: 4 }],
  ['junShi', { attack: 5, vitality: 5, agility: 6, wisdom: 12 }],
  ['zhangFang', { attack: 4, vitality: 5, agility: 4, wisdom: 10 }],
];

function demoSquad(k: number, hero = false): BrotherState[] {
  return ROLES.map(([role, s], i) => ({
    id: hero && i === 3 ? 'player' : `demo${i}`, kind: 'recruit', role, level: 1, loyalty: 60, breakthroughs: [], gear: {}, assignment: { kind: 'squad' },
    baseStats: { attack: s.attack * k, vitality: s.vitality * k, agility: s.agility * k, wisdom: s.wisdom * k },
  }));
}

export async function runBattleDemo(root: HTMLElement, params: URLSearchParams): Promise<void> {
  const data = defaultData;
  const bossNode = data.turf.nodes.find((n) => n.eraBoss);
  const nodeId = params.get('node') ?? (params.get('boss') && bossNode ? bossNode.id : 'laochang_street1');
  const node = findNode(data, nodeId);
  if (!node) throw new Error(`unknown node ${nodeId}`);
  const ratio = Number(params.get('power') ?? 1.25);
  const state: GameState = createInitialState(Date.now());
  let k = 1;
  const hero = params.get('player') === '1';
  state.brothers = demoSquad(k, hero);
  while (squadPower(state.brothers, data) < ratio * enemyPowerAt(node, data) && k < 5000) state.brothers = demoSquad((k *= 1.05), hero);
  state.settings.autoUltimate = params.get('auto') === '1';
  if (params.get('cleared')) state.turf[nodeId] = { owned: true, cleared: true };
  const w = params.get('weather');
  if (w === 'rain' || w === 'snow') battleDebug.weather = w;
  if (params.get('fx') === 'low' || params.get('fx') === 'high') battleDebug.fxQuality = params.get('fx') as 'low' | 'high';
  const speed = Number(params.get('speed') ?? 1);
  const fxLog: { kind: string; at: number }[] = [];
  (window as unknown as Record<string, unknown>).__fxLog = fxLog;
  battleDebug.onFx = (kind) => fxLog.push({ kind, at: performance.now() });
  battleDebug.onReady = (h) => {
    if (speed === 2) h.view.setSpeed(2);
    (window as unknown as Record<string, unknown>).__battle = h;
  };
  let seed = Number(params.get('seed') ?? 7);
  for (;;) {
    await startBattleScene(root, { nodeId, state, data, seed: seed++ });
  }
}
