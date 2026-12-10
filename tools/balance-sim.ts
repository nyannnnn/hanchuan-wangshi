// `npm run balance`: plays the game as a casual and an active bot and prints the PLAN pacing table.
// Flags: --seed N (default 1), --days N (default 30), --profile casual|active|both, --no-sweep, --trace (a row per session).
import { defaultData } from '../src/systems';
import { gachaLines } from './balance/gacha';
import { gearLines } from './balance/gear';
import { POLICY, PROFILES, TARGETS, runProfile, type MilestoneKey, type RunResult, type Target, type TraceRow } from './balance/sim';

const arg = (name: string, def: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
};
const seed = Number(arg('seed', '1'));
const days = Number(arg('days', '30'));
if (process.argv.includes('--no-sweep')) POLICY.sweeps = false;
const through = process.argv.includes('--through'); // keep playing past the final milestone
if (process.argv.includes('--no-gacha')) POLICY.gacha = false; // the game as it was before S16
const which = arg('profile', 'both');
const trace = process.argv.includes('--trace'); // one diagnostic row per session (per-era money/s, power vs next enemy)
const fmtRow = (r: TraceRow) => `  d${r.day.toFixed(2).padStart(6)} era ${r.era} nodes ${String(r.nodes).padStart(2)} ¥/s ${fmtN(r.incomePerSec).padStart(8)} money ${fmtN(r.money).padStart(9)} power ${r.squadPower.toFixed(0).padStart(5)} vs next ${r.nextEnemyPower.toFixed(0).padStart(5)} fame ${fmtN(r.fame)} roster ${r.roster}`;

const ROWS: { key: MilestoneKey; label: string }[] = [
  { key: 'firstNode', label: 'First turf node taken' },
  { key: 'boss1', label: 'Era 1 boss beaten' },
  { key: 'boss2', label: 'Era 2 boss beaten' },
  { key: 'boss3', label: 'Era 3 boss beaten' },
  { key: 'final', label: 'Final milestone' },
];

const fmtMin = (s: number) => `${(s / 60).toFixed(1)} min`;
const fmtDay = (s: number) => `${(s / 86400).toFixed(2)} d`;
const fmt = (key: MilestoneKey, s: number | undefined) => (s === undefined ? 'not reached' : key === 'firstNode' ? fmtMin(s) : fmtDay(s));
const unit = (key: MilestoneKey, v: number) => (key === 'firstNode' ? `${v} min` : `${v} d`);

function describe(key: MilestoneKey, t: Target): string {
  const w = t.kind === 'window' ? `${unit(key, t.lo)}–${unit(key, t.hi)}` : unit(key, t.value);
  return t.kind === 'max' ? `≤ ${w}` : t.kind === 'min' ? `≥ ${w}` : w;
}

function pass(key: MilestoneKey, s: number | undefined, t: Target): boolean {
  if (s === undefined) return false;
  const v = key === 'firstNode' ? s / 60 : s / 86400;
  return t.kind === 'max' ? v <= t.value : t.kind === 'min' ? v >= t.value : v >= t.lo && v <= t.hi;
}

const pad = (s: string, n: number) => s + ' '.repeat(Math.max(0, n - [...s].length));
const fmtN = (n: number) => (n >= 1e4 ? `${(n / 1e4).toFixed(1)}万` : n.toFixed(1));

function report(r: RunResult): boolean {
  const p = PROFILES[r.profile];
  console.log(`\n=== ${r.profile.toUpperCase()} (${p.startsSec.length} sessions/day × ${p.sessionSec / 60} min, seed ${r.seed}, ${r.daysSimulated} days simulated${p.hustle ? `, hub hustle ${p.hustle.tapMinutesPerDay} min/day` : ''}) ===`);
  console.log(`${pad('Milestone', 24)}${pad('Simulated', 14)}${pad('Target', 14)}Result`);
  let ok = true;
  for (const { key, label } of ROWS) {
    const t = TARGETS[r.profile][key];
    const good = pass(key, r.milestones[key], t);
    ok &&= good;
    console.log(`${pad(label, 24)}${pad(fmt(key, r.milestones[key]), 14)}${pad(describe(key, t), 14)}${good ? 'PASS' : 'FAIL'}`);
  }
  console.log('Diagnostics:');
  for (const b of r.bosses) {
    console.log(`  era ${b.era} boss: day ${(b.wallSec / 86400).toFixed(2)}, ¥${fmtN(b.incomePerSec)}/s, squad power ${fmtN(b.squadPower)} vs boss ${fmtN(b.bossPower)} (${(b.squadPower / b.bossPower).toFixed(2)}×)`);
  }
  const gaps = r.nodeClearSec.map((t, i) => t - (r.nodeClearSec[i - 1] ?? 0));
  console.log(`  time per node (h): ${gaps.map((g) => (g / 3600).toFixed(1)).join(' ')}`);
  const early = r.earlyPurchases;
  const biggestGap = early.reduce((m, t, i) => Math.max(m, t - (early[i - 1] ?? 0)), 0);
  console.log(`  first 10 play min: ${early.length} purchases, longest gap ${biggestGap.toFixed(0)} s`);
  console.log(`  longest wall: ${fmtDay(r.longestWall.seconds)} stuck before ${r.longestWall.beforeNode || '—'}`);
  console.log(`  gear drops: ${r.gear.salvaged} extra items salvaged for ¥${fmtN(r.gear.salvageMoney)}; worn at end: ${r.finalState.squad.map((q) => q.split(' ')[3]).join(' ')}`);
  console.log(`  battles ${r.battles} (lost ${r.losses}), sweeps ${r.sweeps} (¥${fmtN(r.sweepMoney)} earned), nodes cleared ${r.nodesCleared}/30`);
  for (const line of gachaLines(defaultData, r.gacha)) console.log(line);
  for (const line of gearLines(defaultData)) console.log(line);
  console.log(`  at end: ¥${fmtN(r.finalState.money)} in hand, ¥${fmtN(r.finalState.incomePerSec)}/s, squad power ${fmtN(r.finalState.squadPower)}, 名声 ${fmtN(r.finalState.fame)}`);
  return ok;
}

const t0 = Date.now();
const ids = which === 'both' ? (['casual', 'active'] as const) : [which as 'casual' | 'active'];
let allOk = true;
for (const id of ids) allOk = report(runProfile({ profile: id, seed, days, through, trace: trace ? (row) => console.log(fmtRow(row)) : undefined })) && allOk;
console.log(`\n${allOk ? 'All pacing targets met.' : 'Some pacing targets are not met (H6 tunes data/).'} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
