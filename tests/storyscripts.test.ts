import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import zh from '../i18n/zh.json';
import manifest from '../assets/manifest.json';
import bossesFile from '../data/story/bosses.json';
import { buildStorySquads, runBattle } from '../src/battle';
import { createNewGame, defaultData, gateOpen, nextReadyChapter, nodePower, StoryRunner, validateChapter } from '../src/systems';
import { chapters } from '../src/systems/storyData';
import { MUSIC_IDS, SFX_IDS } from '../src/types';
import type { ChapterFile, FlagCond, GameState, StoryCommand, StoryEvent } from '../src/types';

const data = defaultData;
const T0 = 1_700_000_000_000;
const assetIds = new Set((manifest as { assets: { id: string }[] }).assets.map((a) => a.id));
const virtual = (flag: string) => flag.startsWith('loyalty.') || flag === 'battle_won';

function fresh(loyalty: number, flags: Record<string, boolean>): GameState {
  const st = createNewGame(T0, '阿明', 0, data, 1);
  for (const b of data.storyBrothers.brothers) {
    if (b.id === 'char00') continue;
    st.brothers.push({
      id: b.id, kind: 'story', role: b.role, baseStats: { ...b.baseStats }, breakthroughs: [], level: 1, loyalty,
      assignment: { kind: 'idle' }, gear: {},
    });
  }
  Object.assign(st.flags, flags);
  return st;
}

/** Plays a chapter following a fixed list of decisions (choice index among shown options, battle won?). */
function playWith(ch: ChapterFile, st: GameState, decisions: number[]): { events: StoryEvent[]; used: number; options: number[] } {
  const runner = new StoryRunner(st, data, ch, false);
  const events: StoryEvent[] = [];
  const options: number[] = [];
  let used = 0;
  for (let i = 0; i < 3000; i++) {
    const ev = runner.next();
    events.push(ev);
    if (ev.kind === 'end') return { events, used, options };
    if (ev.kind === 'choice') {
      options.push(ev.options.length);
      runner.choose(ev.options[decisions[used++] ?? 0].id);
    } else if (ev.kind === 'battle') {
      options.push(2);
      runner.resolveBattle((decisions[used++] ?? 1) === 1);
    }
  }
  throw new Error(`${ch.id}: did not end`);
}

/** Flags a chapter reads (conditions on commands and options). */
function condsOf(ch: ChapterFile): FlagCond[] {
  const out: FlagCond[] = [];
  for (const c of ch.commands) {
    if (c.if) out.push(c.if);
    if (c.op === 'choice') for (const o of c.options) if (o.if) out.push(o.if);
  }
  return out;
}

function flagsSetIn(cmds: StoryCommand[]): Set<string> {
  const s = new Set<string>();
  for (const c of cmds) {
    if (c.op === 'flag') s.add(c.key);
    if (c.op === 'choice') for (const o of c.options) for (const k of Object.keys(o.set ?? {})) s.add(k);
  }
  return s;
}

const allSet = new Set<string>();
for (const c of chapters) for (const k of flagsSetIn(c.commands)) allSet.add(k);

describe('chapter scripts', () => {
  it('every chapter loads, is valid and is named after its file', () => {
    expect(chapters.length).toBeGreaterThan(0);
    for (const ch of chapters) {
      expect(ch.id).toMatch(/^ch\d\d$/);
      expect(validateChapter(ch, data), ch.id).toEqual([]);
    }
  });

  it('every chapter has 3 to 8 scenes and short dialogue lines', () => {
    for (const ch of chapters) {
      const scenes = ch.commands.filter((c) => c.op === 'bg').length;
      expect(scenes, ch.id).toBeGreaterThanOrEqual(3);
      expect(scenes, ch.id).toBeLessThanOrEqual(8);
      for (const c of ch.commands) if (c.op === 'say') expect([...c.text].length, `${ch.id}: ${c.text}`).toBeLessThanOrEqual(60);
    }
  });

  it('every chapter reaches end on all branches (choices, battle wins and losses, loyalty levels, earlier flags)', () => {
    for (const ch of chapters) {
      const pre = [...new Set(condsOf(ch).map((c) => c.flag).filter((f) => !virtual(f)))].filter((f) => !flagsSetIn(ch.commands).has(f));
      expect(pre.length, ch.id).toBeLessThanOrEqual(6);
      let runs = 0;
      for (let mask = 0; mask < 1 << pre.length; mask++) {
        const flags: Record<string, boolean> = {};
        pre.forEach((f, i) => { flags[f] = !!(mask & (1 << i)); });
        for (const loyalty of [0, 60, 100]) {
          // depth-first over decisions: 0 = first option / lose; for battles 1 = win
          const stack: number[][] = [[]];
          while (stack.length) {
            const prefix = stack.pop() as number[];
            const st = fresh(loyalty, flags);
            const { events, used, options } = playWith(ch, st, prefix);
            runs++;
            expect(events[events.length - 1].kind, ch.id).toBe('end');
            expect(st.chapters, ch.id).toContain(ch.id);
            expect(st.story.current).toBeNull();
            for (let d = prefix.length; d < used; d++) {
              for (let k = 1; k < options[d]; k++) stack.push([...prefix.slice(0, d), ...Array<number>(d - prefix.length).fill(0), k]);
            }
            expect(runs).toBeLessThan(20000);
          }
        }
      }
    }
  });

  it('every referenced id exists: asset, portrait expression, brother, node, skill, music, sfx, business', () => {
    const brothers = new Set([...data.storyBrothers.brothers, ...data.storyBrothers.characters].map((b) => b.id));
    for (const ch of chapters) {
      for (const c of ch.commands) {
        if (c.op === 'bg') expect(assetIds.has(c.id), `${ch.id} ${c.id}`).toBe(true);
        if (c.op === 'music' && c.id) expect(MUSIC_IDS as readonly string[], `${ch.id} ${c.id}`).toContain(c.id);
        if (c.op === 'sfx') expect(SFX_IDS as readonly string[], `${ch.id} ${c.id}`).toContain(c.id);
        if (c.op === 'show' && c.who !== 'player') {
          const def = [...data.storyBrothers.brothers, ...data.storyBrothers.characters].find((x) => x.id === c.who);
          expect(def, `${ch.id} ${c.who}`).toBeDefined();
          const id = `portrait_story_${def?.portrait ?? c.who}_${c.expr ?? 'neutral'}`;
          expect(assetIds.has(id), `${ch.id} ${id}`).toBe(true);
        }
        if (c.op === 'say' && c.who && c.who !== 'player') expect(brothers.has(c.who), `${ch.id} ${c.who}`).toBe(true);
        if (c.op === 'give' && c.item) expect(/^breakthrough_(10|20)$/.test(c.item), `${ch.id} ${c.item}`).toBe(true);
        if (c.op === 'battle') {
          for (const u of [...(c.squad?.enemies ?? []), ...(c.squad?.allies ?? [])]) {
            if (u.ultimateId) expect(data.skills.skills.some((s) => s.id === u.ultimateId), `${ch.id} ${u.ultimateId}`).toBe(true);
          }
          const sq = buildStorySquads(c, createNewGame(T0, '阿明', 0, data, 1), data);
          expect(sq.enemies.length).toBeGreaterThan(0);
          expect(sq.enemies.length).toBeLessThanOrEqual(data.battle.enemiesMax);
        }
      }
    }
    for (const b of data.storyBrothers.brothers) {
      expect(data.roles.roles.some((r) => r.id === b.role), b.id).toBe(true);
      if (b.ultimateId) expect(data.skills.skills.some((s) => s.id === b.ultimateId), b.id).toBe(true);
      if (b.id !== 'char00') for (const e of ['neutral']) expect(assetIds.has(`portrait_story_${b.portrait ?? b.id}_${e}`), b.id).toBe(true);
    }
    for (const s of data.skills.skills) if (s.kind === 'ultimate') expect(s.hits > 0 || ['block_allies', 'buff_attack_allies', 'buff_crit_allies'].includes(s.effect.kind), s.id).toBe(true);
  });

  it('every flag that is read is set somewhere', () => {
    for (const ch of chapters) for (const c of condsOf(ch)) if (!virtual(c.flag)) expect(allSet.has(c.flag), `${ch.id} reads ${c.flag}`).toBe(true);
  });

  it('gates form a reachable order: each chapter unlocks after the ones before it', () => {
    expect(chapters.map((c) => c.id)).toEqual(chapters.map((_, i) => `ch${String(i + 1).padStart(2, '0')}`));
    const st = createNewGame(T0, '阿明', 0, data, 1);
    const given = new Set<string>();
    for (const ch of chapters) {
      // satisfy this gate the way a player would, then it must be the next ready chapter and not before
      const g = ch.gate;
      if (ch.id !== 'ch01') expect(Object.keys(g).length, ch.id).toBeGreaterThan(0);
      if (g.business) {
        expect(given.has(g.business.id) || ch.id === 'ch02', `${ch.id} needs ${g.business.id} given earlier`).toBe(true);
        expect(g.business.level).toBeLessThanOrEqual(data.businesses.maxLevel);
      }
      const gated = Object.keys(g).length > 0;
      if (gated && !g.boss && !g.chapter) expect(gateOpen(st, g, data), `${ch.id} must be closed before its milestone`).toBe(false);
      for (const n of [g.node, g.boss].filter(Boolean) as string[]) {
        const node = data.turf.nodes.find((x) => x.id === n);
        expect(node, `${ch.id} ${n}`).toBeDefined();
        for (const x of data.turf.nodes) if (x.index <= (node?.index ?? 0)) st.turf[x.id] = { owned: true, cleared: true };
      }
      if (g.rank) st.fame = data.resources.reputationRanks.find((r) => r.id === g.rank)?.min ?? 0;
      if (g.business) st.businesses[g.business.id] = { level: g.business.level };
      expect(nextReadyChapter(st, chapters, data), `${ch.id} should be next`).toBe(ch.id);
      const { events } = playWith(ch, st, []);
      expect(events[events.length - 1].kind).toBe('end');
      for (const c of ch.commands) if (c.op === 'give' && c.business) given.add(c.business);
      // the story itself must not need anything it cannot give: era boss chapters clear their boss node
      expect(st.chapters).toContain(ch.id);
    }
    expect(nextReadyChapter(st, chapters, data)).toBeNull();
  });

  // TODO(H6): data/story/bosses.json (story-owned) still carries totalPower = 1.5 × the OLD enemy curve. Regenerate it from
  // bossPower(node.index, data) (economy.json: enemyGrowthByEra, bossPowerFactor) and un-skip this test.
  it.skip('era boss battles match data/story/bosses.json: bossPower of the last node of the era, 2 phases', () => {
    const file = bossesFile as { bosses: { id: string; chapter: string; lastNode: string; totalPower: number; phases: number; bossUnit: string }[] };
    expect(file.bosses).toHaveLength(3);
    for (const b of file.bosses) {
      const node = data.turf.nodes.find((n) => n.id === b.lastNode);
      expect(node?.eraBoss, b.id).toBe(true);
      const expected = nodePower(node!.index, data) * data.economy.bossPowerFactor;
      expect(Math.abs(b.totalPower - expected) / expected, b.id).toBeLessThan(0.01);
      expect(b.phases).toBe(2);
      const ch = chapters.find((c) => c.id === b.chapter)!;
      const fights = ch.commands.filter((c) => c.op === 'battle' && c.squad?.enemies.some((u) => u.boss));
      expect(fights.length, b.id).toBe(1);
      const f = fights[0] as Extract<StoryCommand, { op: 'battle' }>;
      expect(f.clear, b.id).toBe(b.lastNode);
      const total = f.squad!.enemies.reduce((s, u) => s + (u.power ?? 0), 0);
      expect(Math.abs(total - b.totalPower) / b.totalPower, b.id).toBeLessThan(0.01);
      expect(f.squad!.enemies.filter((u) => u.boss)).toHaveLength(1);
      expect(f.squad!.enemies.find((u) => u.boss)?.name, b.id).toBe(b.bossUnit);
      // the sim gives bosses their second phase
      const st = createNewGame(T0, '阿明', 0, data, 1);
      const sq = buildStorySquads(f, st, data);
      const res = runBattle({ seed: 5, allies: sq.allies, enemies: sq.enemies }, data);
      expect(res.events.length).toBeGreaterThan(1);
    }
  });

  it('story data: patrons load from era 2, skills merge, story 兄弟 stats stay in the generic recruit range', () => {
    expect(data.patrons.length).toBeGreaterThanOrEqual(3);
    for (const p of data.patrons) {
      expect([2, 3]).toContain(p.minEra);
      expect(data.patronsMeta.benefitKinds).toContain(p.benefits[0].kind);
      for (const r of p.requests) if (r.nodeId) expect(data.turf.nodes.some((n) => n.id === r.nodeId)).toBe(true);
    }
    expect(Math.min(...data.patrons.map((p) => p.minEra))).toBe(2);
    expect(data.skills.skills.filter((s) => s.kind === 'ultimate' && s.id.length > 0).length).toBeGreaterThan(5);
    const maxQ = Math.max(...Object.values(data.systems.recruit.rankQuality).map((r) => r[1]));
    for (const b of data.storyBrothers.brothers) {
      if (b.id === 'char00') continue;
      const w = data.systems.recruit.roleStatWeights[b.role];
      const q = b.baseStats.attack / w.attack;
      expect(q, b.id).toBeGreaterThan(5);
      expect(q, b.id).toBeLessThanOrEqual(maxQ);
    }
  });

  it('has no story names in zh.json', () => {
    const text = JSON.stringify(zh);
    for (const b of [...data.storyBrothers.brothers, ...data.storyBrothers.characters]) if (b.name.length > 1 && b.id !== 'char00') expect(text.includes(b.name), b.name).toBe(false);
    void readFileSync;
  });
});

describe('story runner extensions', () => {
  const drive = (st: GameState, ch: ChapterFile, win = true) => {
    const r = new StoryRunner(st, data, ch);
    const says: string[] = [];
    for (let i = 0; i < 200; i++) {
      const ev = r.next();
      if (ev.kind === 'say') says.push(ev.text);
      if (ev.kind === 'battle') r.resolveBattle(win);
      if (ev.kind === 'end') break;
    }
    return says;
  };

  it('business gate opens at the level', () => {
    const st = createNewGame(T0, '阿明', 0, data, 1);
    const gate = { business: { id: 'bbq_stall', level: 5 } };
    expect(gateOpen(st, gate, data)).toBe(false);
    st.businesses.bbq_stall = { level: 4 };
    expect(gateOpen(st, gate, data)).toBe(false);
    st.businesses.bbq_stall = { level: 5 };
    expect(gateOpen(st, gate, data)).toBe(true);
  });

  it('give fame and heat; heat is capped; fame never goes below 0', () => {
    const st = createNewGame(T0, '阿明', 0, data, 1);
    drive(st, { id: 't', gate: {}, commands: [{ op: 'give', fame: 40, heat: 30 }, { op: 'give', heat: 500 }, { op: 'give', fame: -999 }, { op: 'end' }] });
    expect(st.fame).toBe(0);
    expect(st.heat).toBe(data.heat.max);
  });

  it('a won battle with `clear` takes that node once; a lost one does not', () => {
    const cmds = (): ChapterFile => ({ id: 't', gate: {}, commands: [{ op: 'battle', squad: { enemies: [{ role: 'daShou', power: 50 }] }, clear: 'laochang_street1' }, { op: 'end' }] });
    const lost = createNewGame(T0, '阿明', 0, data, 1);
    drive(lost, cmds(), false);
    expect(lost.turf.laochang_street1?.cleared).toBeUndefined();
    const won = createNewGame(T0, '阿明', 0, data, 1);
    drive(won, cmds(), true);
    expect(won.turf.laochang_street1).toEqual({ owned: true, cleared: true });
    const money = won.money;
    drive(won, cmds(), true);
    expect(won.money).toBe(money);
  });

  it('{gang} fills from gang_name; loyalty.<id> reads a brother and is 0 when absent', () => {
    const st = createNewGame(T0, '阿明', 0, data, 1);
    st.flags.gang_name = '甲乙会';
    const ch: ChapterFile = { id: 't', gate: {}, commands: [
      { op: 'say', text: '{gang}和{player}' },
      { op: 'say', text: '高', if: { flag: 'loyalty.char01', min: 60 } },
      { op: 'say', text: '低', if: { flag: 'loyalty.char01', max: 59 } },
      { op: 'end' },
    ] };
    expect(drive(st, ch)).toEqual(['甲乙会和阿明', '低']);
    const st2 = fresh(80, { gang_name: true });
    expect(drive(st2, ch)[1]).toBe('高');
  });
});
