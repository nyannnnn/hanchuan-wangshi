// Prints fight durations of the ?debug=battle demo squad (same builder as battleDemo.ts) over several nodes and seeds.
// Usage: npx tsx tools/fight-log.ts [--power 1.25]
import { defaultData as data } from '../src/systems';
import { squadPower } from '../src/systems/brothers';
import { enemyPowerAt } from '../src/systems/turf';
import { buildAllies, buildEnemySquad, runBattle } from '../src/battle';
import type { BrotherState, Stats } from '../src/types';

const ROLES: [string, Stats][] = [
  ['dingMen', { attack: 6, vitality: 12, agility: 4, wisdom: 3 }],
  ['daShou', { attack: 10, vitality: 8, agility: 5, wisdom: 3 }],
  ['shenShou', { attack: 8, vitality: 6, agility: 10, wisdom: 4 }],
  ['junShi', { attack: 5, vitality: 5, agility: 6, wisdom: 12 }],
  ['zhangFang', { attack: 4, vitality: 5, agility: 4, wisdom: 10 }],
];
const squad = (k: number): BrotherState[] => ROLES.map(([role, s], i) => ({
  id: `demo${i}`, kind: 'recruit', role, level: 1, loyalty: 60, breakthroughs: [], gear: {}, assignment: { kind: 'squad' },
  baseStats: { attack: s.attack * k, vitality: s.vitality * k, agility: s.agility * k, wisdom: s.wisdom * k },
} as BrotherState));
const pi = process.argv.indexOf('--power');
const ratio = pi >= 0 ? Number(process.argv[pi + 1]) : 1.25;
const nodes = data.turf.nodes.filter((n) => n.eraBoss || n.index % 5 === 1);
let all: number[] = [];
for (const node of nodes) {
  let k = 1;
  let s = squad(k);
  while (squadPower(s, data) < ratio * enemyPowerAt(node, data) && k < 5000) s = squad((k *= 1.05));
  const durs: number[] = [];
  let ults = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const r = runBattle({ seed, allies: buildAllies(s, data), enemies: buildEnemySquad(node, data), autoUltimate: true }, data);
    durs.push(r.duration);
    ults += r.events.filter((e) => e.kind === 'skill' && e.ultimate && e.actor.startsWith('demo')).length;
  }
  all = all.concat(durs);
  const avg = durs.reduce((a, b) => a + b, 0) / durs.length;
  console.log(`${node.id.padEnd(22)}${node.eraBoss ? ' BOSS' : '     '} avg ${avg.toFixed(1)}s max ${Math.max(...durs).toFixed(1)}s ally-ults/fight ${(ults / durs.length).toFixed(1)}`);
}
console.log(`ALL avg ${(all.reduce((a, b) => a + b, 0) / all.length).toFixed(1)}s max ${Math.max(...all).toFixed(1)}s over ${all.length} fights`);
