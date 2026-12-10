// S15 is render-only: the seeded sim must give exactly the same fights as before. Golden hashes are re-taken whenever the sim changes on purpose (tools/regolden.sh; S20 did).
import { describe, expect, it } from 'vitest';
import { defaultData as D } from '../src/systems';
import { Battle, type BattleConfig, type BattleUnit } from '../src/battle';
import type { Stats } from '../src/types';

const st = (a: number, v: number, g: number, w: number): Stats => ({ attack: a, vitality: v, agility: g, wisdom: w });
const ROLES: [string, Stats][] = [
  ['dingMen', st(60, 120, 40, 30)], ['daShou', st(100, 80, 50, 30)], ['shenShou', st(80, 60, 100, 40)], ['junShi', st(50, 50, 60, 120)], ['zhangFang', st(40, 50, 40, 100)],
];
function squad(side: 'ally' | 'enemy', k: number, boss = false): BattleUnit[] {
  return ROLES.map(([role, s], i) => ({
    id: `${side[0]}${i}`, name: role, side, role, row: i < 3 ? 'front' : 'back', slot: i % 3, level: 1, boss: boss && i === 0,
    stats: st(s.attack * k, s.vitality * k, s.agility * k, s.wisdom * k),
  })) as BattleUnit[];
}
function digest(cfg: BattleConfig): string {
  const b = new Battle(cfg, D);
  while (!b.over && b.events.length < 20000) b.step();
  const s = JSON.stringify(b.events);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  return `${b.events.length}:${h.toString(16)}`;
}

describe('S15 leaves the sim untouched', () => {
  it('fixed seeds give the golden event streams', () => {
    const got = [
      digest({ seed: 1, allies: squad('ally', 1), enemies: squad('enemy', 1), autoUltimate: true }),
      digest({ seed: 7, allies: squad('ally', 1.3), enemies: squad('enemy', 1), autoUltimate: true }),
      digest({ seed: 42, allies: squad('ally', 1), enemies: squad('enemy', 1.2, true), autoUltimate: false }),
    ];
    expect(got).toEqual(GOLDEN);
  });
});
const GOLDEN: string[] = ['326:ade8233b', '278:d56fa632', '248:5701f915'];
