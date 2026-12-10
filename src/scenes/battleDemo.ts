// `?debug=battle`: a demo squad against a node from the data, looping forever. Query options:
// node=<turf node id> boss=1 player=1 (one unit becomes the protagonist) seed=<n> power=<squad/enemy power ratio> cleared=1 (skip button) weather=rain|snow auto=1
// recruit=<gacha recruit id>[,id] (those recruits, with their looks and signature 绝技, replace the demo brother of their role)
// ults=1|2|3 (every unit fights with its role's 1st/2nd/3rd 绝技) only=<role id> (a squad of that role plus a tank)
import { startBattleScene, battleDebug } from './battle';
import { createInitialState } from '../core/state';
import { defaultData } from '../systems/data';
import { squadPower } from '../systems/brothers';
import { ultsOf } from '../systems/ults';
import { enemyPowerAt, findNode } from '../systems/turf';
import type { BrotherState, GameState, Stats } from '../types';

const ROLES: [string, Stats][] = [
  ['dingMen', { attack: 6, vitality: 12, agility: 4, wisdom: 3 }],
  ['daShou', { attack: 10, vitality: 8, agility: 5, wisdom: 3 }],
  ['shenShou', { attack: 8, vitality: 6, agility: 10, wisdom: 4 }],
  ['junShi', { attack: 5, vitality: 5, agility: 6, wisdom: 12 }],
  ['zhangFang', { attack: 4, vitality: 5, agility: 4, wisdom: 10 }],
];

function demoSquad(k: number, hero = false, ult = 0, only = '', recruits: string[] = []): BrotherState[] {
  const squad: BrotherState[] = ROLES.filter(([r]) => !only || r === only || r === 'dingMen').map(([role, s], i): BrotherState => ({
    id: hero && i === 3 ? 'player' : `demo${i}`, kind: 'recruit', role, level: ult > 1 ? 10 : 1, loyalty: 60, breakthroughs: ult > 2 ? [10] : [], gear: {}, assignment: { kind: 'squad' },
    baseStats: { attack: s.attack * k, vitality: s.vitality * k, agility: s.agility * k, wisdom: s.wisdom * k },
    ...(ult > 0 ? { ult: ultsOf(role, defaultData)[ult - 1] } : {}),
  }));
  for (const id of recruits) {
    const rc = defaultData.gacha.recruits.find((r) => r.id === id);
    const b = rc && squad.find((x) => x.role === rc.role && x.kind === 'recruit');
    if (rc && b) Object.assign(b, { kind: 'gacha' as const, gacha: { recruitId: rc.id, rarity: rc.rarity, stars: 1 } });
  }
  return squad;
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
  const ult = Number(params.get('ults') ?? 0);
  const only = params.get('only') ?? '';
  const recruits = (params.get('recruit') ?? '').split(',').filter(Boolean);
  state.brothers = demoSquad(k, hero, ult, only, recruits);
  while (squadPower(state.brothers, data) < ratio * enemyPowerAt(node, data) && k < 5000) state.brothers = demoSquad((k *= 1.05), hero, ult, only, recruits);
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
