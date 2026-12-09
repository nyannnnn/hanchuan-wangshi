// S17: analytic model of gear drops, printed next to the simulated runs by `npm run balance`.
// Uses the real tier weights and drop rules (data/gear.json), so tuning the data changes these numbers.
import type { GameData } from '../../src/systems';

export interface GearModel {
  /** Expected first-clear items per tier over the whole map (30 nodes). */
  firstClear: number[];
  /** Expected items per 100 sweeps of a node in the era, by tier. */
  per100Sweeps: number[][];
  /** Expected stat multiplier of an item per era (weights × tier multipliers). */
  meanMult: number[];
}

export function modelGear(data: GameData): GearModel {
  const d = data.gear.drops;
  const tiers = data.gear.tiers.length;
  const norm = (w: number[]) => { const t = w.reduce((a, b) => a + b, 0); return w.map((x) => (t > 0 ? x / t : 0)); };
  const firstClear = new Array<number>(tiers).fill(0);
  for (const node of data.turf.nodes) {
    const era = data.turf.districts.find((x) => x.id === node.district)?.era ?? data.eras.eras.length;
    const w = norm(d.eraTierWeights[Math.min(d.eraTierWeights.length, era) - 1]);
    const n = node.eraBoss ? d.firstClear.boss : d.firstClear.node;
    for (let i = 0; i < n; i++) {
      const ww = node.eraBoss && i === 0 ? norm(w.map((x, k) => (k + 1 >= d.bossMinTier ? x : 0))) : w;
      ww.forEach((x, k) => { firstClear[k] += x; });
    }
  }
  const per100Sweeps = d.eraTierWeights.map((w) => norm(w).map((x) => x * d.sweepChance * 100));
  const meanMult = d.eraTierWeights.map((w) => norm(w).reduce((s, x, k) => s + x * data.gear.tiers[k].statMultiplier, 0));
  return { firstClear, per100Sweeps, meanMult };
}

export function gearLines(data: GameData): string[] {
  const m = modelGear(data);
  const names = data.gear.tiers.map((t) => t.name);
  const f = (xs: number[]) => xs.map((x, i) => `${names[i]} ${x.toFixed(1)}`).join(' / ');
  const out = [`  gear model: first clears over the map ${f(m.firstClear)} (${m.firstClear.reduce((a, b) => a + b, 0).toFixed(0)} items)`];
  m.per100Sweeps.forEach((x, i) => out.push(`    era ${i + 1}: per 100 sweeps ${f(x)}; mean stat multiplier ${m.meanMult[i].toFixed(2)}`));
  return out;
}
