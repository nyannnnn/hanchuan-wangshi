// Balance simulator: a bot plays the REAL game (src/systems, src/core, src/battle) on a simulated clock.
// Nothing is copied from the game code: income, offline, heat, events, battles and sweeps all call the real functions.
// Story chapters do not exist yet, so chapter gates are modelled as the ASSUMPTIONS below; the lead can change them.
import { Rng, createInitialState } from '../../src/core';
import type { GameState, Stats } from '../../src/types';
import {
  assign, availableBusinesses, bribe, brotherPower, breakthrough, breakthroughBlock, businessIncome, canAttack,
  currentEra, defaultData, enemyPowerAt, findBusiness, freeSlots, levelUp,
  levelUpCost, loyaltyStatMultiplier, managerBonus, payBrother, rankIndex, recruit,
  recruitCost, recruitableRoles, reputationRank, resolveEvent, squadMembers, squadPower, unitPower, upgradeBusiness,
  upgradeCost, applyOfflineProgress, equipItem, salvageItems, claimWalker, brawlTap, brawlTick, finishBrawl, incomeOf, startBrawl, tapBusiness,
  refreshDaily, claimDaily, refreshLogin, claimLogin, refreshWeekly, claimWeekly, weeklyProgress, buyStallSmoke, stallSmokePrice, stallSmokesLeft, dailyDone, claimAchievement, achievementDone, achievementClaimed, pull, pullCost, type GameData,
} from '../../src/systems';
import { buildAllies, buildEnemySquad, canSweep, finishNodeBattle, runBattle, sweepNode } from '../../src/battle';
import { createGame, incomeAt, stepGame, type Game } from '../../src/ui/game';

// ---------------------------------------------------------------------------------------------------------------
// ASSUMPTIONS (story is not built yet) — change these at will.
// ---------------------------------------------------------------------------------------------------------------
export const ASSUMPTIONS = {
  /** New game grants the protagonist (an 打手 in the squad). `quality` is the stat roll, like a 小弟 roll. */
  protagonist: { role: 'daShou', quality: 10 },
  /**
   * Story 兄弟 (generic stand-ins: the real chapters add ~5 named 兄弟 in era 1 and 1 early in era 2). Each joins the
   * roster (squad if there is room) when `afterNodes` turf nodes have been cleared; 0 = at new game with the protagonist.
   * Everyone else is recruited as a 小弟.
   */
  storyBrothers: [
    { afterNodes: 0, role: 'dingMen', quality: 8 },
    { afterNodes: 2, role: 'shenShou', quality: 9 },
    { afterNodes: 4, role: 'junShi', quality: 10 },
    { afterNodes: 6, role: 'zhangFang', quality: 11 },
    { afterNodes: 8, role: 'daShou', quality: 12 },
    { afterNodes: 11, role: 'shenShou', quality: 16 }, // early era 2
  ] as { afterNodes: number; role: string; quality: number }[],
  /** ...and these businesses (granted without a turf slot, so the next build waits for the 2nd node). */
  startBusinesses: { bbq_stall: 1 } as Record<string, number>,
  /** Era boss k (1, 2) drops this many 突破 items for the next breakthrough level (level 10, then 20). */
  breakthroughItemsPerBoss: 5,
  /** The final chapter opens once this era boss is beaten AND 名声 reaches this rank (the top rank is out of reach at current 名声 rates). */
  finalMilestone: { afterBoss: 3, rank: 'figure' },
};

// ---------------------------------------------------------------------------------------------------------------
// Bot policy knobs.
// ---------------------------------------------------------------------------------------------------------------
export const POLICY = {
  /** S16: claim daily goals and achievements and spend 好烟 on 10-pulls. Set false to see the game without the gacha. */
  gacha: true,
  /** Fight the next node when squad power ≥ this × enemy power. */
  attackRatio: 1.0,
  /** After a lost fight, wait until squad power has grown by this factor before trying again. */
  retryGrowth: 1.05,
  /** Buy a business upgrade when it pays for itself within this many seconds; otherwise save for power. */
  econPaybackCapSec: 1200,
  /** 打点 once heat ≥ bribeAt (only when raids are on), down to bribeTo. */
  bribeAt: 75,
  bribeTo: 50,
  /** Pay 义气 for squad members up to the +10% stat threshold when it is cheap relative to the gain. */
  loyaltyTarget: 80,
  /** Sweep cleared nodes when worth it. */
  sweeps: true,
  /** Real seconds a player spends on one sweep tap / one watched battle (on top of the sim's battle time). */
  sweepSec: 3,
  battleOverheadSec: 5,
  /** Seconds the player idles between check-ups while a session runs. */
  idleStepSec: 15,
  /** Event choice weights, in "¥ per point at era multiplier 1". */
  eventValue: { fame: 15, heat: -40, loyalty: 12 },
};

/** How much hub hustle (S14) a profile plays. Only taps the real hustle functions; no hustle = the feature is off for that run. */
export interface HustleHabits {
  /** Minutes per day spent on the hub tapping the best business (inside the profile's sessions). */
  tapMinutesPerDay: number;
  tapsPerSec: number;
  /** Chance of tapping a street walker before it leaves. */
  walkerCatchRate: number;
  /** Brawl offers are fought (and won if the mini-fight is winnable at this tap speed). */
  brawlTapsPerSec: number;
}

export interface Profile {
  id: 'casual' | 'active';
  /** Hub hustle habits; undefined = never taps (and the hustle systems are switched off in the run, so results stay as before S14). */
  hustle?: HustleHabits;
  /** Length of one session. */
  sessionSec: number;
  /** Session start offsets inside one 24 h cycle (first one is the new game). */
  startsSec: number[];
}

export const PROFILES: Record<Profile['id'], Profile> = {
  // PLAN: four 8-minute sessions a day, offline the rest (offline is capped at 8 h by the game).
  casual: { id: 'casual', sessionSec: 8 * 60, startsSec: [0, 4, 10, 14].map((h) => h * 3600) },
  // Very active: 20 minutes on, 10 off, for 16 waking hours, then 8 h asleep.
  active: {
    id: 'active', sessionSec: 20 * 60, startsSec: Array.from({ length: 32 }, (_, i) => i * 30 * 60),
    // 10 minutes of tapping a day on the hub, at 4 taps/s, catching 3 of 4 walkers; brawl offers fought at 5 taps/s
    hustle: { tapMinutesPerDay: 10, tapsPerSec: 4, walkerCatchRate: 0.75, brawlTapsPerSec: 5 },
  },
};

/** PLAN pacing targets. `kind: max` = must be reached within; `min` = must NOT be reached sooner; `window` = in [lo, hi]. */
export type Target = { kind: 'max' | 'min'; value: number } | { kind: 'window'; lo: number; hi: number };
export const TARGETS: Record<Profile['id'], Record<MilestoneKey, Target>> = {
  casual: {
    firstNode: { kind: 'max', value: 5 }, // play minutes
    boss1: { kind: 'max', value: 3 }, // elapsed days from new game
    boss2: { kind: 'max', value: 8 },
    boss3: { kind: 'max', value: 11 },
    final: { kind: 'window', lo: 12, hi: 14 },
  },
  active: {
    firstNode: { kind: 'min', value: 3 },
    boss1: { kind: 'min', value: 1 },
    boss2: { kind: 'min', value: 3 },
    boss3: { kind: 'min', value: 4 },
    final: { kind: 'min', value: 5 },
  },
};

export type MilestoneKey = 'firstNode' | 'boss1' | 'boss2' | 'boss3' | 'final';

export interface BossDiag { era: number; wallSec: number; incomePerSec: number; squadPower: number; bossPower: number }
/** S16: what the 好烟 economy did during a run. */
export interface GachaReport {
  /** 好烟 earned by source (turf first clears, daily goals, achievements, refunds) and spent. */
  earned: Record<string, number>;
  spent: number;
  pulls: number;
  legends: number;
  /** Pulls per rarity id. */
  byRarity: Record<string, number>;
  /** Gacha 兄弟 at the end (distinct recruits) and the star level of each. */
  brothers: number;
  stars: number[];
  /** Gacha 兄弟 in the final squad. */
  inSquad: number;
  /** Daily goals and achievements claimed. */
  dailyClaimed: number;
  /** Cumulative 好烟 earned at the start of each simulated day. */
  smokesByDay?: number[];
  achievementsClaimed: number;
}

export interface RunResult {
  profile: Profile['id'];
  seed: number;
  daysSimulated: number;
  /** Seconds of wall-clock since new game (firstNode: play seconds). Undefined = not reached. */
  milestones: Partial<Record<MilestoneKey, number>>;
  bosses: BossDiag[];
  longestWall: { beforeNode: string; seconds: number };
  battles: number;
  /** ¥ earned by sweeps (all sweeps, not counting battle rewards). */
  sweepMoney: number;
  /** Gear drops (S17): items salvaged by the bot and the ¥ that paid. */
  gear: { salvaged: number; salvageMoney: number };
  losses: number;
  sweeps: number;
  nodesCleared: number;
  /** Wall-clock seconds (since new game) at which each node was cleared, in map order. */
  nodeClearSec: number[];
  /** Play seconds of each purchase made in the first 10 play minutes. */
  earlyPurchases: number[];
  finalState: { fame: number; incomePerSec: number; squadPower: number; money: number; squad: string[] };
  gacha: GachaReport;
}

type Cand = { cost: number; gain: number; apply: () => boolean; label: string };

const DAY = 86400;
const T0 = 1_000_000_000_000; // arbitrary epoch ms

export interface TraceRow { day: number; era: number; nodes: number; money: number; incomePerSec: number; squadPower: number; nextEnemyPower: number; fame: number; roster: number }
export interface RunOptions { profile: Profile['id']; /** Keep playing after the final milestone (to see the long-run 好烟 income). */ through?: boolean; seed?: number; days?: number; data?: GameData; /** Called at the end of every session (diagnostics). */ trace?: (row: TraceRow) => void }

// ---------------------------------------------------------------------------------------------------------------

function rolledStats(role: string, quality: number, data: GameData): Stats {
  const w = data.systems.recruit.roleStatWeights[role];
  const r = (x: number) => Math.max(1, Math.round(quality * x));
  return { attack: r(w.attack), vitality: r(w.vitality), agility: r(w.agility), wisdom: r(w.wisdom) };
}

function addStoryBrother(state: GameState, s: { id: string; role: string; quality: number }, data: GameData): void {
  state.brothers.push({
    id: s.id, kind: 'story', role: s.role, baseStats: rolledStats(s.role, s.quality, data), breakthroughs: [], level: 1,
    loyalty: data.loyalty.startValue, assignment: { kind: 'idle' }, gear: {},
  });
}

function newGame(seed: number, data: GameData): Game {
  const state = createInitialState(T0, seed);
  state.player.name = 'bot';
  addStoryBrother(state, { ...ASSUMPTIONS.protagonist, id: 'hero' }, data);
  ASSUMPTIONS.storyBrothers.forEach((b, i) => { if (b.afterNodes === 0) addStoryBrother(state, { ...b, id: `story_${i}` }, data); });
  for (const [id, level] of Object.entries(ASSUMPTIONS.startBusinesses)) state.businesses[id] = { level };
  const store = { getItem: () => null, setItem: () => undefined, removeItem: () => undefined };
  const game = createGame(state, store, {}, data);
  game.now = () => T0 + clock.ms; // replaced per run below
  return game;
}

// The simulated clock is module-level so Game.now() (a closure inside createGame's object) can read it.
const clock = { ms: 0 };

export function runProfile(opts: RunOptions): RunResult {
  const data = opts.data ?? defaultData;
  const seed = opts.seed ?? 1;
  const days = opts.days ?? 30;
  const profile = PROFILES[opts.profile];
  clock.ms = 0;
  const game = newGame(seed, data);
  game.hustleEnabled = !!profile.hustle;
  const { state } = game;
  const P = POLICY;

  const res: RunResult = {
    profile: profile.id, seed, daysSimulated: 0, milestones: {}, bosses: [], longestWall: { beforeNode: '', seconds: 0 },
    battles: 0, losses: 0, sweeps: 0, sweepMoney: 0, gear: { salvaged: 0, salvageMoney: 0 }, nodesCleared: 0, nodeClearSec: [], earlyPurchases: [], finalState: { fame: 0, incomePerSec: 0, squadPower: 0, money: 0, squad: [] },
    gacha: { earned: {}, spent: 0, pulls: 0, legends: 0, byRarity: {}, brothers: 0, stars: [], inSquad: 0, dailyClaimed: 0, achievementsClaimed: 0 },
  };
  let lastClearAt = 0;
  let failed: { node: string; power: number } | null = null;
  let done = false;
  const smokesByDay: number[] = [];
  const wallSec = () => clock.ms / 1000;
  const income = () => incomeAt(state, data, T0 + clock.ms);
  const sqPower = () => squadPower(squadMembers(state), data);
  const rng = <T>(fn: (r: Rng) => T) => game.withRng(fn);

  // --- milestones ------------------------------------------------------------------------------------------
  function onNodeCleared(nodeId: string): void {
    const node = data.turf.nodes.find((n) => n.id === nodeId)!;
    res.nodesCleared += 1;
    res.nodeClearSec.push(wallSec());
    ASSUMPTIONS.storyBrothers.forEach((b, i) => { if (b.afterNodes === res.nodesCleared) addStoryBrother(state, { ...b, id: `story_${i}` }, data); });
    const gap = wallSec() - lastClearAt;
    if (gap > res.longestWall.seconds) res.longestWall = { beforeNode: nodeId, seconds: gap };
    lastClearAt = wallSec();
    if (res.milestones.firstNode === undefined) res.milestones.firstNode = state.clock.playSeconds;
    if (node.eraBoss) {
      const era = data.turf.nodes.filter((n) => n.eraBoss && state.turf[n.id]?.cleared).length;
      res.milestones[`boss${era}` as MilestoneKey] = wallSec();
      res.bosses.push({ era, wallSec: wallSec(), incomePerSec: income(), squadPower: sqPower(), bossPower: enemyPowerAt(node, data) });
      const gate = data.roles.breakthroughs[era - 1];
      if (gate) state.items[`breakthrough_${gate.level}`] = (state.items[`breakthrough_${gate.level}`] ?? 0) + ASSUMPTIONS.breakthroughItemsPerBoss;
    }
  }

  function checkFinal(): void {
    const f = ASSUMPTIONS.finalMilestone;
    if (res.milestones.final !== undefined || res.milestones[`boss${f.afterBoss}` as MilestoneKey] === undefined) return;
    if (rankIndex(reputationRank(state.fame, data).id, data) >= rankIndex(f.rank, data)) {
      res.milestones.final = wallSec();
      done = !opts.through;
    }
  }

  // --- housekeeping --------------------------------------------------------------------------------------
  /** Squad = best 5 non-账房 by power; everyone else (账房 first) manages the highest-income businesses. */
  function reassign(): void {
    const free = state.brothers.filter((b) => b.assignment.kind !== 'favor');
    for (const b of free) b.assignment = { kind: 'idle' };
    const fighters = free.filter((b) => b.role !== 'zhangFang').sort((a, b) => brotherPower(b, data) - brotherPower(a, data));
    for (const b of fighters.slice(0, data.battle.squadMax)) assign(state, b.id, { kind: 'squad' }, data);
    const bizByIncome = Object.keys(state.businesses).sort((a, b) => income1(b) - income1(a));
    // gacha 兄弟 only manage if the bot has no other idle hand: they are a squad resource, and keeping them out of the
    // manager pool keeps this model of the gacha from silently adding income through the +15 % manager bonus
    const mgrs = [...free.filter((b) => b.role === 'zhangFang' && b.kind !== 'gacha'), ...fighters.slice(data.battle.squadMax).filter((b) => b.kind !== 'gacha')];
    mgrs.forEach((b, i) => { if (bizByIncome[i]) assign(state, b.id, { kind: 'manager', businessId: bizByIncome[i] }, data); });
    // S20 jobs: hands left over collect protection money at the richest nodes, then sit on the planning desk
    const owned = data.turf.nodes.filter((n) => state.turf[n.id]?.owned);
    mgrs.slice(bizByIncome.length).forEach((b, i) => {
      const n = owned[owned.length - 1 - i];
      if (!(n && assign(state, b.id, { kind: 'collector', nodeId: n.id }, data).ok)) assign(state, b.id, { kind: 'planner' }, data);
    });
  }
  const income1 = (id: string) => {
    const def = findBusiness(data, id)!;
    return businessIncome(def, state.businesses[id].level, 0, data);
  };

  function handleEvents(): void {
    const mult = currentEra(state, data).costMultiplier;
    for (const id of [...state.events.active]) {
      const ev = data.events.events.find((e) => e.id === id);
      if (!ev) continue;
      const score = (c: (typeof ev.choices)[number]) => c.effects.reduce((s, e) => {
        const p = e.chance ?? 1;
        const v = e.kind === 'money' ? e.amount * mult : e.amount * P.eventValue[e.kind] * mult;
        return s + p * v;
      }, 0);
      const best = [...ev.choices].sort((a, b) => score(b) - score(a))[0];
      rng((r) => resolveEvent(state, id, best.id, r, data));
    }
  }

  function manageHeat(): void {
    if (state.heat >= P.bribeAt && currentEra(state, data).raids) bribe(state, Math.min(state.heat - P.bribeTo, state.money / (data.heat.bribeMoneyPerHeat * currentEra(state, data).costMultiplier)), data);
  }

  function useBreakthroughs(): void {
    for (const b of state.brothers) breakthrough(state, b.id, data);
  }

  // --- spending ------------------------------------------------------------------------------------------
  function econCands(): Cand[] {
    const out: Cand[] = [];
    for (const def of availableBusinesses(state, data)) {
      const cur = state.businesses[def.id];
      const level = cur?.level ?? 0;
      if (level >= data.businesses.maxLevel || (!cur && freeSlots(state, data) < 1)) continue;
      const m = cur ? managerBonus(state, def.id, data) : 0;
      const gain = businessIncome(def, level + 1, m, data) - businessIncome(def, level, m, data);
      const cost = upgradeCost(state, def.id, data) as number;
      out.push({ cost, gain, label: `biz:${def.id}`, apply: () => upgradeBusiness(state, def.id, data).ok });
    }
    return out;
  }

  const powerOf = (b: GameState['brothers'][number], patch: Partial<GameState['brothers'][number]>) => brotherPower({ ...b, ...patch }, data);

  function powerCands(): Cand[] {
    const out: Cand[] = [];
    const squad = squadMembers(state);
    const era = currentEra(state, data);
    for (const b of squad) {
      const p0 = brotherPower(b, data);
      if (b.level < data.roles.levelCap && !breakthroughBlock(b, data)) { // a brother waiting for a 突破 item cannot level: skip, don't stall the whole shopping pass
        out.push({ cost: levelUpCost(state, b, data), gain: powerOf(b, { level: b.level + 1 }) - p0, label: `lvl:${b.id}`, apply: () => levelUp(state, b.id, data).ok });
      }
      if (b.loyalty < P.loyaltyTarget && loyaltyStatMultiplier(b, data) === 1) {
        const pts = P.loyaltyTarget - b.loyalty;
        const cost = pts * data.systems.loyalty.moneyPerPoint * era.costMultiplier;
        out.push({ cost, gain: powerOf(b, { loyalty: P.loyaltyTarget }) - p0, label: `loy:${b.id}`, apply: () => payBrother(state, b.id, pts, data).ok });
      }
    }
    return out;
  }


  // --- gear drops (S17): the bot wears whatever raises power most and salvages the rest -------------------------
  function gearRound(): void {
    let changed = true;
    while (changed) {
      changed = false;
      for (const b of squadMembers(state)) {
        const p0 = brotherPower(b, data);
        let best: { uid: string; gain: number } | null = null;
        for (const it of state.gear.bag) {
          const gain = powerOf(b, { gear: { ...b.gear, [it.slot]: it } }) - p0;
          if (gain > 1e-6 && (!best || gain > best.gain)) best = { uid: it.uid, gain };
        }
        if (best && equipItem(state, b.id, best.uid, data).ok) changed = true;
      }
    }
    if (state.gear.bag.length) {
      const r = salvageItems(state, state.gear.bag.map((i) => i.uid), data);
      res.gear.salvaged += r.count;
      res.gear.salvageMoney += r.money;
    }
  }

  /** Recruit candidates: a fighter if the squad has room or the recruit would beat the weakest member; a manager otherwise. */
  function recruitCands(): Cand[] {
    if (!currentEra(state, data).recruiting) return [];
    const roles = recruitableRoles(state, data);
    const [lo, hi] = data.systems.recruit.rankQuality[reputationRank(state.fame, data).id];
    const q = (lo + hi) / 2;
    const cost = recruitCost(state, data);
    const squad = squadMembers(state);
    const counts = (role: string) => state.brothers.filter((b) => b.role === role).length;
    const out: Cand[] = [];
    // fighter
    const wantRole = counts('dingMen') < 1 ? 'dingMen' : counts('junShi') < 1 && roles.includes('junShi') ? 'junShi' : counts('shenShou') <= counts('daShou') ? 'shenShou' : 'daShou';
    const st = rolledStats(wantRole, q, data);
    const p = unitPower(st, 1, data);
    const weakest = squad.length >= data.battle.squadMax ? Math.min(...squad.map((b) => brotherPower(b, data))) : 0;
    out.push({ cost, gain: Math.max(0, p - weakest), label: `recruit:${wantRole}`, apply: () => rng((r) => recruit(state, wantRole, r, data)).ok });
    // manager (账房 +50% of a business's income, other roles +15%) for an unmanaged business
    const managed = new Set(state.brothers.filter((b) => b.assignment.kind === 'manager').map((b) => (b.assignment as { businessId: string }).businessId));
    const unmanaged = Object.keys(state.businesses).filter((id) => !managed.has(id)).sort((a, b) => income1(b) - income1(a));
    if (unmanaged.length && roles.includes('zhangFang')) {
      out.push({ cost, gain: data.economy.managerBonus.large * income1(unmanaged[0]), label: 'recruit:zhangFang', apply: () => rng((r) => recruit(state, 'zhangFang', r, data)).ok });
    }
    return out;
  }

  /** Buys things until nothing worthwhile is affordable. */
  function spendAll(): void {
    for (let i = 0; i < 300; i++) {
      const econ = econCands().filter((c) => c.gain > 0).map((c) => ({ ...c, v: c.cost / c.gain }));
      const bestEcon = econ.sort((a, b) => a.v - b.v)[0];
      const mgrRecruit = recruitCands().filter((c) => c.label === 'recruit:zhangFang').map((c) => ({ ...c, v: c.cost / c.gain }))[0];
      const power = [...powerCands(), ...recruitCands().filter((c) => c.label !== 'recruit:zhangFang')]
        .filter((c) => c.gain > 0).sort((a, b) => b.gain / b.cost - a.gain / a.cost)[0];
      const e = [bestEcon, mgrRecruit].filter(Boolean).sort((x, y) => x.v - y.v)[0];
      // Economy first when it pays back quickly (or nothing blocks us); otherwise save for power.
      const pick: Cand | undefined = e && (!power || !isBlocked() || paybackSec(e) <= Math.min(P.econPaybackCapSec, timeToUnblock(power))) ? e : power;
      if (!pick || pick.cost > state.money) return; // the preferred item is not affordable yet: saving is part of the plan
      if (!pick.apply()) return;
      if (state.clock.playSeconds <= 600) res.earlyPurchases.push(state.clock.playSeconds);
      reassign();
    }
  }
  /** Seconds until the best power item could close the gap to the next fight at today's income. */
  function timeToUnblock(power: Cand): number {
    const node = nextNode();
    if (!node) return 0;
    const target = Math.max(P.attackRatio * enemyPowerAt(node, data), failed?.node === node.id ? failed.power * P.retryGrowth : 0);
    const cost = Math.max(0, target - sqPower()) * (power.cost / power.gain);
    return Math.max(0, cost - state.money) / Math.max(income(), 1e-9);
  }
  const paybackSec = (c: Cand) => c.cost / c.gain; // gain is ¥/s, so cost/gain is seconds

  // --- fighting ------------------------------------------------------------------------------------------
  const nextNode = () => data.turf.nodes.find((n) => !state.turf[n.id]?.cleared);
  function isBlocked(): boolean {
    const node = nextNode();
    if (!node || !canAttack(state, node.id, data).ok) return false;
    return sqPower() < P.attackRatio * enemyPowerAt(node, data) || (failed?.node === node.id && sqPower() < failed.power * P.retryGrowth);
  }

  function fight(nodeId: string): { won: boolean; sec: number } {
    const node = data.turf.nodes.find((n) => n.id === nodeId)!;
    const seed = rng((r) => r.int(0, 0x7fffffff));
    const squad = squadMembers(state);
    const result = runBattle({ seed, allies: buildAllies(squad, data, state.formation), enemies: buildEnemySquad(node, data), autoUltimate: true }, data);
    const won = result.winner === 'ally';
    res.battles += 1;
    if (!won) { res.losses += 1; if (process.env.SIM_DEBUG) console.error(`LOSS ${nodeId} t=${(clock.ms/86400000).toFixed(3)}d ${result.winner} dur ${result.duration.toFixed(0)} squad ${squad.map((b) => b.role[0] + b.level).join(',')} pow ${sqPower().toFixed(0)} vs ${enemyPowerAt(node, data).toFixed(0)}`); }
    return { won, sec: Math.min(result.duration, 60) + P.battleOverheadSec };
  }

  /** One round of fights: defend raided nodes, then push the next node if ready. Returns seconds spent. */
  function fightRound(): number {
    let spent = 0;
    const sp = sqPower();
    if (squadMembers(state).length === 0) return 0;
    for (const id of [...state.pendingDefense]) {
      const node = data.turf.nodes.find((n) => n.id === id)!;
      if (sp < P.attackRatio * enemyPowerAt(node, data)) continue;
      const r = fight(id);
      finishNodeBattle(state, id, r.won, data, T0 + clock.ms);
      spent += r.sec;
    }
    const node = nextNode();
    if (!node || !canAttack(state, node.id, data).ok || isBlocked()) return spent;
    const r = fight(node.id);
    const wasCleared = state.turf[node.id]?.cleared;
    finishNodeBattle(state, node.id, r.won, data, T0 + clock.ms);
    if (r.won && !wasCleared) { failed = null; onNodeCleared(node.id); } else if (!r.won) failed = { node: node.id, power: sqPower() };
    return spent + r.sec;
  }

  /** Sweep the best cleared node while it beats idling (heat costs 打点 money once raids are on). Returns seconds. */
  function sweepRound(budgetSec: number): number {
    let spent = 0;
    const era = currentEra(state, data);
    const heatCost = era.raids ? data.heat.bribeMoneyPerHeat * era.costMultiplier * data.systems.turf.heatPerBattle : 0;
    // best candidate: highest-index cleared node the squad can sweep
    const cleared = data.turf.nodes.filter((n) => state.turf[n.id]?.cleared && canSweep(state, n.id, data).ok);
    const best = cleared[cleared.length - 1];
    if (!best || !P.sweeps) return 0;
    const reward = data.systems.turf.rewardMoneyBase * data.economy.nodePowerGrowth ** best.index * data.systems.turf.sweepRewardFactor;
    if (reward <= heatCost) return 0;
    while (spent + P.sweepSec <= budgetSec) {
      const r = sweepNode(state, best.id, data, T0 + clock.ms);
      if (!r.ok) break;
      res.sweeps += 1;
      res.sweepMoney += r.money ?? 0;
      spent += P.sweepSec;
      if (state.heat >= P.bribeAt && era.raids) manageHeat();
    }
    return spent;
  }

  // --- 好烟: daily goals, achievements and gacha pulls (S16) ------------------------------------------------
  /** Claims every finished daily goal and achievement, then spends 好烟 on 10-pulls (the bot never waits for a better moment). */
  const gachaRng = new Rng((seed * 7919 + 13) >>> 0); // own stream: pulling must not reshuffle the battle seeds of the main RNG
  function smokeRound(): void {
    if (!P.gacha) return;
    refreshDaily(state, T0 + clock.ms, data);
    state.daily.goals.forEach((g, i) => { if (!g.claimed && dailyDone(state, g, data) && claimDaily(state, i, data).ok) res.gacha.dailyClaimed += 1; });
    // S20 sources: login streak, weekly goals, and the 夜市摊 (the bot buys while a 好烟 costs under 2 % of its cash)
    const now = T0 + clock.ms;
    refreshLogin(state, now, data);
    claimLogin(state, data);
    refreshWeekly(state, now, data);
    state.rewards.weekly.goals.forEach((g, i) => { if (!g.claimed && weeklyProgress(state, g, data) >= g.target) claimWeekly(state, i, data); });
    while (stallSmokesLeft(state, now, data) > 0 && stallSmokePrice(state, now, data) < state.money * 0.02) if (!buyStallSmoke(state, now, data).ok) break;
    for (const a of data.achievements.achievements) {
      if (!achievementClaimed(state, a.id) && achievementDone(state, a) && claimAchievement(state, a.id, data).ok) res.gacha.achievementsClaimed += 1;
    }
    while (state.smokes >= pullCost(10, data)) {
      const out = pull(state, 10, gachaRng, data);
      if (!out.ok) break;
      for (const r of out.results) res.gacha.byRarity[r.rarity.id] = (res.gacha.byRarity[r.rarity.id] ?? 0) + 1;
    }
  }

  // --- one pass of "what a sensible player does" ----------------------------------------------------------
  function pass(budgetSec: number): number {
    handleEvents();
    manageHeat();
    useBreakthroughs();
    smokeRound();
    gearRound();
    reassign();
    spendAll();
    let spent = 0;
    for (let i = 0; i < 20; i++) { // chain wins: after a node falls the next one may already be winnable
      const s = fightRound();
      if (s === 0) break;
      spent += s;
      gearRound();
      spendAll();
    }
    spent += sweepRound(Math.max(0, budgetSec - spent));
    gearRound();
    checkFinal();
    return spent;
  }

  function advance(sec: number): void {
    let left = sec;
    while (left > 0) {
      const dt = Math.min(left, 10);
      clock.ms += dt * 1000;
      stepGame(game, dt);
      left -= dt;
    }
  }

  /** Hub hustle for `sec` of play: taps the best open business, claims walkers, fights brawl offers. Returns nothing; the clock advances. */
  let tapSecToday = 0;
  let tapDay = -1;
  function hustleAdvance(sec: number): number {
    const hab = profile.hustle;
    const day = Math.floor(clock.ms / (DAY * 1000));
    if (day !== tapDay) { tapDay = day; tapSecToday = 0; }
    if (!hab || tapSecToday >= hab.tapMinutesPerDay * 60) return 0;
    const used = Math.min(sec, hab.tapMinutesPerDay * 60 - tapSecToday);
    const step = 0.25;
    game.hubOpen = true;
    let tapAcc = 0;
    for (let t = 0; t < used - 1e-9; t += step) {
      clock.ms += step * 1000;
      const notes = stepGame(game, step);
      const now = T0 + clock.ms;
      if (notes.hustle.walker && rng((r) => r.chance(hab.walkerCatchRate))) rng((r) => claimWalker(state, notes.hustle.walker!, now, r, data));
      if (notes.hustle.brawlOffer) {
        const b = rng((r) => startBrawl(state, now, r, data));
        while (b && b.result === 'active') {
          rng((r) => brawlTap(b, r, data));
          brawlTick(b, 1 / hab.brawlTapsPerSec);
        }
        if (b) finishBrawl(state, b, now, data);
      }
      tapAcc += hab.tapsPerSec * step;
      while (tapAcc >= 1) {
        tapAcc -= 1;
        const best = Object.keys(state.businesses).sort((a, b) => incomeOf(state, b, now, data) - incomeOf(state, a, now, data))[0];
        if (best) tapBusiness(state, best, now, data);
      }
    }
    game.hubOpen = false;
    tapSecToday += used;
    return used;
  }

  function session(startSec: number): void {
    clock.ms = startSec * 1000;
    applyOfflineProgress(state, T0 + clock.ms, data); // collect what the businesses earned while away
    if (state.brothers.length === 0) return;
    failed = null; // a player who lost last session just tries again (a capped squad would otherwise never re-fight a coin-flip boss)
    let used = 0;
    while (used < profile.sessionSec && !done) {
      const spent = pass(P.idleStepSec);
      const dt = Math.max(P.idleStepSec, spent);
      advance(dt - hustleAdvance(dt));
      used += dt;
    }
    state.clock.lastSeenAt = T0 + clock.ms;
    const nn = nextNode();
    opts.trace?.({
      day: wallSec() / DAY, era: currentEra(state, data).era, nodes: res.nodesCleared, money: state.money, incomePerSec: income(), squadPower: sqPower(),
      nextEnemyPower: nn ? enemyPowerAt(nn, data) : 0, fame: state.fame, roster: state.brothers.length,
    });
  }

  for (let d = 0; d < days && !done; d++) {
    smokesByDay.push(state.gacha.earned && Object.values(state.gacha.earned).reduce((a, b) => a + b, 0));
    for (const off of profile.startsSec) {
      if (done) break;
      session(d * DAY + off);
    }
    res.daysSimulated = d + 1;
  }
  res.gacha = {
    ...res.gacha, smokesByDay, earned: { ...state.gacha.earned }, spent: state.gacha.spent, pulls: state.gacha.pulls, legends: state.gacha.legends,
    brothers: state.brothers.filter((b) => b.kind === 'gacha').length,
    stars: state.brothers.filter((b) => b.kind === 'gacha').map((b) => b.gacha?.stars ?? 1),
    inSquad: squadMembers(state).filter((b) => b.kind === 'gacha').length,
  };
  res.finalState = {
    fame: state.fame, incomePerSec: income(), squadPower: sqPower(), money: state.money,
    squad: squadMembers(state).map((b) => `${b.role} L${b.level} gear ${Object.values(b.gear).map((g) => g.tier).join('')} p${brotherPower(b, data).toFixed(0)}`),
  };
  return res;
}
