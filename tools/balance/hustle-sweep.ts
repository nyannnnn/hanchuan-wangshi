// Mean pacing over several seeds with the active profile's hub hustle at different tap minutes per day (S14 diagnostics).
// Usage: npx tsx tools/balance/hustle-sweep.ts [seeds=10] [minutes list, e.g. 0,10,30]
import { PROFILES, runProfile, type MilestoneKey } from './sim';

const seeds = Number(process.argv[2] ?? 10);
const minutes = (process.argv[3] ?? '0,10').split(',').map(Number);
const keys: MilestoneKey[] = ['firstNode', 'boss1', 'boss2', 'boss3', 'final'];
const base = PROFILES.active.hustle!;
console.log(`active profile, mean of ${seeds} seeds (days to milestone; first node in play minutes)`);
for (const m of minutes) {
  PROFILES.active.hustle = m > 0 ? { ...base, tapMinutesPerDay: m } : { ...base, tapMinutesPerDay: 0 };
  const sums: Record<string, number[]> = {};
  for (let seed = 1; seed <= seeds; seed++) {
    const r = runProfile({ profile: 'active', seed, days: 12 });
    for (const k of keys) if (r.milestones[k] !== undefined) (sums[k] ??= []).push(r.milestones[k]! / (k === 'firstNode' ? 60 : 86400));
  }
  const mean = (a: number[] = []) => (a.length ? (a.reduce((x, y) => x + y, 0) / a.length).toFixed(2) : 'n/a').padStart(6);
  console.log(`${String(m).padStart(3)} min/day  ` + keys.map((k) => `${k} ${mean(sums[k])}`).join('  '));
}
