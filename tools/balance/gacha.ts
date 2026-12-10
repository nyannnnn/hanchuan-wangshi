// S16: analytic model of the 递烟招人 economy, printed next to the simulated runs by `npm run balance`.
// It uses the real odds (rarityOdds / legendChance), so changing data/gacha.json changes the numbers here.
import { rarityOdds, legendChance, type GameData } from '../../src/systems';
import type { GachaReport } from './sim';

export interface GachaModel {
  /** Effective rate per rarity id over a long run (pity included). */
  rates: Record<string, number>;
  /** Expected pulls between two 传说. */
  pullsPerLegend: number;
  /** Expected number of different recruits owned after n pulls. */
  distinctAfter(n: number): number;
  /** Expected rarity counts after n pulls. */
  countsAfter(n: number): Record<string, number>;
}

export function modelGacha(data: GameData): GachaModel {
  const ids = data.gacha.rarities.map((r) => r.id);
  // distribution of the pity counter, iterated to stationarity
  const hard = data.gacha.pity.hard;
  let dist = new Array<number>(hard).fill(0);
  dist[0] = 1;
  const rates: Record<string, number> = Object.fromEntries(ids.map((i) => [i, 0]));
  for (let iter = 0; iter < 2000; iter++) {
    const next = new Array<number>(hard).fill(0);
    for (let c = 0; c < hard; c++) {
      if (!dist[c]) continue;
      const pl = legendChance(c, data);
      next[0] += dist[c] * pl;
      if (c + 1 < hard) next[c + 1] += dist[c] * (1 - pl);
    }
    dist = next;
  }
  for (let c = 0; c < hard; c++) for (const o of rarityOdds(c, data)) rates[o.id] += dist[c] * o.p;
  const legend = ids[ids.length - 1];
  const perRarity = Object.fromEntries(ids.map((id) => [id, data.gacha.recruits.filter((r) => r.rarity === id).length]));
  return {
    rates,
    pullsPerLegend: 1 / rates[legend],
    countsAfter: (n) => Object.fromEntries(ids.map((id) => [id, n * rates[id]])),
    distinctAfter: (n) => ids.reduce((s, id) => {
      const k = perRarity[id];
      return k ? s + k * (1 - (1 - 1 / k) ** (n * rates[id])) : s;
    }, 0),
  };
}

/** Lines for the balance report: model, simulated income by source, and value (power vs an average 小弟). */
export function gachaLines(data: GameData, g: GachaReport): string[] {
  const m = modelGacha(data);
  const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
  const out: string[] = [];
  out.push(`  gacha model: rates ${data.gacha.rarities.map((r) => `${r.name} ${pct(m.rates[r.id])}`).join(' / ')}, one 传说 per ${m.pullsPerLegend.toFixed(0)} pulls, ${data.gacha.cost.ten} 好烟 per 10-pull`);
  const total = Object.entries(g.earned).reduce((s, [, v]) => s + v, 0);
  out.push(`  好烟 earned ${total} (${Object.entries(g.earned).map(([k, v]) => `${k} ${v}`).join(', ') || 'none'}), spent ${g.spent}; ${g.pulls} pulls, ${g.dailyClaimed} daily goals + ${g.achievementsClaimed} achievements claimed`);
  if (g.smokesByDay && g.smokesByDay.length > 12) out.push(`  好烟 earned by day: ${[3, 6, 9, 12, 15, 20].filter((d) => d < g.smokesByDay!.length).map((d) => `d${d} ${g.smokesByDay![d]}`).join(', ')}`);
  const exp = m.countsAfter(g.pulls);
  out.push(`  pulled ${data.gacha.rarities.map((r) => `${r.name} ${g.byRarity[r.id] ?? 0} (exp ${exp[r.id].toFixed(1)})`).join(', ')}`);
  const avgStar = g.stars.length ? g.stars.reduce((s, x) => s + x, 0) / g.stars.length : 0;
  out.push(`  roster: ${g.brothers}/${data.gacha.recruits.length} recruits (model ${m.distinctAfter(g.pulls).toFixed(1)}), avg ${avgStar.toFixed(1)}★, ${g.inSquad} in the final squad`);
  const rar = data.gacha.rarities;
  const meanMult = rar.reduce((s, r) => s + m.rates[r.id] * r.statMult, 0);
  out.push(`  value: a pull is worth ${meanMult.toFixed(2)}× the stats of an average hired 小弟 (before 星级 +${Math.round(data.gacha.starStatBonus * 100)}%/★ and passives)`);
  return out;
}
