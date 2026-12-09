import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import zh from '../i18n/zh.json';
import { buildStorySquads, runBattle } from '../src/battle';
import { MIGRATIONS, createInitialState, exportSave, importSave, migrate, saveGame, loadGame } from '../src/core';
import {
  StoryRunner, cleanPlayerName, createNewGame, defaultData, fillTokens, gateOpen, nextReadyChapter, validateChapter,
} from '../src/systems';
import { chapters, findChapter, sampleChapter } from '../src/systems/storyData';
import type { ChapterFile, GameState, StoryEvent } from '../src/types';
import { brotherName } from '../src/ui/names';

const data = defaultData;
const T0 = 1_700_000_000_000;

function newState(): GameState {
  return createNewGame(T0, '阿明', 1, data, 1);
}

/** Plays a chapter to the end. `pick` chooses options, `win` answers battles. Returns every event. */
function play(runner: StoryRunner, state: GameState, opts: { pick?: (ev: Extract<StoryEvent, { kind: 'choice' }>) => number; win?: boolean | ((ev: Extract<StoryEvent, { kind: 'battle' }>) => boolean); stopAtSay?: number } = {}): StoryEvent[] {
  const out: StoryEvent[] = [];
  let says = 0;
  for (let i = 0; i < 500; i++) {
    const ev = runner.next();
    out.push(ev);
    if (ev.kind === 'say' && ++says === opts.stopAtSay) return out;
    if (ev.kind === 'choice') runner.choose(opts.pick ? opts.pick(ev) : ev.options[0].id);
    if (ev.kind === 'battle') {
      const squads = buildStorySquads(ev, state, data);
      const sim = runBattle({ seed: 3, allies: squads.allies, enemies: squads.enemies }, data);
      expect(sim.events.length).toBeGreaterThan(1);
      runner.resolveBattle(typeof opts.win === 'function' ? opts.win(ev) : (opts.win ?? sim.winner === 'ally'));
    }
    if (ev.kind === 'end') return out;
  }
  throw new Error('chapter did not end');
}

const kinds = (evs: StoryEvent[]) => new Set(evs.map((e) => e.kind));

describe('sample script', () => {
  it('is valid and has no story names in zh.json', () => {
    expect(validateChapter(sampleChapter, data)).toEqual([]);
    expect((zh.brothers as Record<string, unknown>).names).toBeUndefined();
  });

  it('uses every command', () => {
    const ops = new Set(sampleChapter.commands.map((c) => c.op));
    for (const op of ['bg', 'music', 'sfx', 'show', 'hide', 'say', 'choice', 'flag', 'give', 'loyalty', 'battle', 'wait', 'label', 'jump', 'end']) {
      expect(ops.has(op as never), op).toBe(true);
    }
    expect(sampleChapter.commands.some((c) => c.op === 'battle' && c.node)).toBe(true);
    expect(sampleChapter.commands.some((c) => c.op === 'battle' && c.squad)).toBe(true);
  });

  it('plays every command through the runner and completes the chapter', () => {
    const st = newState();
    const evs = play(new StoryRunner(st, data, sampleChapter), st);
    for (const k of ['bg', 'music', 'sfx', 'show', 'hide', 'say', 'choice', 'give', 'loyalty', 'battle', 'wait', 'end']) expect(kinds(evs).has(k as never), k).toBe(true);
    expect(evs[evs.length - 1].kind).toBe('end');
    expect(st.chapters).toContain('sample');
    expect(st.story.current).toBeNull();
  });

  it('substitutes {player} in dialogue', () => {
    const st = newState();
    const evs = play(new StoryRunner(st, data, sampleChapter), st);
    const says = evs.filter((e): e is Extract<StoryEvent, { kind: 'say' }> => e.kind === 'say');
    expect(says.some((s) => s.text.includes('阿明'))).toBe(true);
    expect(says.some((s) => s.text.includes('{player}'))).toBe(false);
    expect(says.find((s) => s.who === 'player')?.name).toBe('阿明');
    expect(says.find((s) => s.who === null)?.name).toBeNull();
    expect(fillTokens('{player}{player}', { ...st, player: { name: '{player}', look: 0 } })).toBe('{player}{player}');
  });

  it('applies give: money, business, brother, item, and loyalty', () => {
    const st = newState();
    play(new StoryRunner(st, data, sampleChapter), st);
    expect(st.money).toBe(500);
    expect(st.stats.totalMoneyEarned).toBe(500);
    expect(st.businesses.bbq_stall).toEqual({ level: 1 });
    expect(st.items.breakthrough_10).toBe(2);
    const b = st.brothers.find((x) => x.id === 'char00');
    expect(b?.kind).toBe('story');
    expect(b?.loyalty).toBe(data.loyalty.startValue + 5);
    expect(b?.assignment.kind).toBe('squad');
    expect(brotherName(st, b!, data)).toBe('测试兄弟');
  });

  it('give is idempotent for brothers and businesses and never takes more money than the player has', () => {
    const st = newState();
    const ch: ChapterFile = { id: 't', gate: {}, commands: [
      { op: 'give', brother: 'char00' }, { op: 'give', brother: 'char00' }, { op: 'give', business: 'bbq_stall' }, { op: 'give', business: 'bbq_stall' },
      { op: 'give', money: -999 }, { op: 'loyalty', who: 'all', amount: -200 }, { op: 'end' },
    ] };
    play(new StoryRunner(st, data, ch), st);
    expect(st.brothers.filter((b) => b.id === 'char00')).toHaveLength(1);
    expect(st.money).toBe(0);
    expect(st.brothers.every((b) => b.loyalty === 0)).toBe(true);
  });

  it('choices set flags and branch; conditional lines follow the flags', () => {
    const a = newState();
    const evA = play(new StoryRunner(a, data, sampleChapter), a, { pick: () => 0 });
    expect(a.flags.sample_pick).toBe('a');
    expect(a.flags.sample_score).toBe(3); // set 1, then +2
    const textsA = evA.filter((e) => e.kind === 'say').map((e) => (e as { text: string }).text);
    expect(textsA).toContain('你选了甲。');
    expect(textsA).not.toContain('你选了乙。');
    expect(textsA).toContain('甲分支才会看到这句。');
    expect(textsA).not.toContain('乙分支才会看到这句。');

    const b = newState();
    const evB = play(new StoryRunner(b, data, sampleChapter), b, { pick: () => 1 });
    expect(b.flags.sample_pick).toBe('b');
    expect(b.flags.sample_score).toBe(10);
    expect(evB.filter((e) => e.kind === 'say').map((e) => (e as { text: string }).text)).toContain('乙分支才会看到这句。');
  });

  it('hides choice options whose condition fails, and shows them when it holds', () => {
    const st = newState();
    const r = new StoryRunner(st, data, sampleChapter);
    let ev = r.next();
    while (ev.kind !== 'choice') ev = r.next();
    expect(ev.options.map((o) => o.id)).toEqual([0, 1]);
    expect(() => r.next()).toThrow(); // must answer first
    expect(() => r.choose(2)).toThrow(); // hidden option
    const st2 = newState();
    st2.flags.sample_secret = true;
    const r2 = new StoryRunner(st2, data, sampleChapter);
    let ev2 = r2.next();
    while (ev2.kind !== 'choice') ev2 = r2.next();
    expect(ev2.options.map((o) => o.id)).toEqual([0, 1, 2]);
  });

  it('branches on battle win and lose', () => {
    const w = newState();
    play(new StoryRunner(w, data, sampleChapter), w, { win: true });
    expect(w.flags.sample_result).toBe('won');
    expect(w.flags.battle_won).toBe(true);
    const l = newState();
    play(new StoryRunner(l, data, sampleChapter), l, { win: (ev) => !ev.squad });
    expect(l.flags.sample_result).toBe('lost');
    const lose = newState();
    const evs = play(new StoryRunner(lose, data, sampleChapter), lose, { win: false });
    expect(lose.flags.battle_won).toBe(false);
    expect(evs.filter((e) => e.kind === 'battle')).toHaveLength(2);
  });

  it('scripted squads and node squads both build and fight', () => {
    const st = newState();
    const scripted = sampleChapter.commands.find((c) => c.op === 'battle' && c.squad);
    const s = buildStorySquads(scripted as never, st, data);
    expect(s.enemies).toHaveLength(2);
    expect(s.allies.map((u) => u.id)).toEqual(['player']);
    const n = buildStorySquads({ node: 'laochang_street1' }, st, data);
    expect(n.enemies.length).toBeGreaterThanOrEqual(3);
    expect(n.district).toBe('laochang');
    expect(() => buildStorySquads({ node: 'nope' }, st, data)).toThrow();
  });
});

describe('resume after save/load', () => {
  it('saves the position at each pause and resumes the same line, with the scene restored', () => {
    const st = newState();
    const r = new StoryRunner(st, data, sampleChapter);
    const first = play(r, st, { stopAtSay: 3 });
    const last = first[first.length - 1] as Extract<StoryEvent, { kind: 'say' }>;
    expect(st.story.current?.pc).toBe(last.index);
    expect(st.story.current?.scene.left?.who).toBe('char00');
    expect(st.story.current?.scene.bg).toBe('bg_story_s00');

    const store = new Map<string, string>();
    const fake = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
    saveGame(st, fake, T0 + 1);
    const loaded = loadGame(fake)!.state;
    const r2 = new StoryRunner(loaded, data, sampleChapter);
    const e1 = r2.next();
    expect(e1.kind).toBe('restore');
    expect((e1 as Extract<StoryEvent, { kind: 'restore' }>).scene.left?.who).toBe('char00');
    const e2 = r2.next() as Extract<StoryEvent, { kind: 'say' }>;
    expect(e2.kind).toBe('say');
    expect(e2.index).toBe(last.index);
    expect(e2.text).toBe(last.text);
    expect(e2.seen).toBe(true);
  });

  it('survives the export code and a pending choice or battle', () => {
    for (const stopOn of ['choice', 'battle']) {
      const st = newState();
      const r = new StoryRunner(st, data, sampleChapter);
      let ev = r.next();
      while (ev.kind !== stopOn) {
        if (ev.kind === 'choice') r.choose(0);
        if (ev.kind === 'battle') r.resolveBattle(true);
        ev = r.next();
      }
      const copy = importSave(exportSave(st));
      const r2 = new StoryRunner(copy, data, sampleChapter);
      let again = r2.next();
      if (again.kind === 'restore') again = r2.next();
      expect(again.kind).toBe(stopOn);
      // finish from the resumed runner
      if (again.kind === 'choice') r2.choose(again.options[0].id);
      if (again.kind === 'battle') r2.resolveBattle(true);
      play(r2, copy, { win: true });
      expect(copy.chapters).toContain('sample');
    }
  });

  it('resumes with the effects before the pause applied exactly once', () => {
    const st = newState();
    const r = new StoryRunner(st, data, sampleChapter);
    let ev = r.next();
    while (!(ev.kind === 'say' && ev.text.includes('发放了一些示例奖励'))) {
      if (ev.kind === 'choice') r.choose(0);
      ev = r.next();
    }
    expect(st.money).toBe(500);
    const copy = importSave(exportSave(st));
    const r2 = new StoryRunner(copy, data, sampleChapter);
    play(r2, copy, { win: true });
    expect(copy.money).toBe(500);
    expect(copy.items.breakthrough_10).toBe(2);
  });

  it('starting a chapter replaces another chapter\'s saved position, and read lines are remembered', () => {
    const st = newState();
    const other: ChapterFile = { id: 'other', gate: {}, commands: [{ op: 'say', text: 'x' }, { op: 'end' }] };
    const r = new StoryRunner(st, data, other);
    r.next();
    expect(st.story.current?.chapterId).toBe('other');
    const r2 = new StoryRunner(st, data, sampleChapter);
    expect(st.story.current?.chapterId).toBe('sample');
    expect(r2.position).toBe(0);
    expect(st.story.read.other).toEqual([0]);
    // replaying the same chapter marks lines as seen
    const done = newState();
    play(new StoryRunner(done, data, sampleChapter), done);
    const again = new StoryRunner(done, data, sampleChapter, false);
    expect((again.next() as { seen?: boolean }).seen ?? true).toBe(true);
  });

  it('guards against endless jump loops and bad labels', () => {
    const st = newState();
    const loop: ChapterFile = { id: 'loop', gate: {}, commands: [{ op: 'label', name: 'a' }, { op: 'jump', to: 'a' }] };
    expect(() => new StoryRunner(st, data, loop).next()).toThrow(/without a pause/);
    expect(validateChapter({ id: 'bad', gate: {}, commands: [{ op: 'jump', to: 'zzz' }, { op: 'say', who: 'nobody', text: 'x' }] }, data)).toHaveLength(2);
  });
});

describe('save migration', () => {
  it('v2 saves gain empty story progress', () => {
    const v3 = createInitialState(T0, 1) as unknown as Record<string, unknown>;
    const v2: Record<string, unknown> = { ...v3, version: 2 };
    delete v2.story;
    const out = migrate(v2);
    expect(out.story).toEqual({ current: null, read: {} });
    expect(typeof MIGRATIONS[2]).toBe('function');
  });
});

describe('chapter gating', () => {
  const mk = (id: string, gate: ChapterFile['gate']): ChapterFile => ({ id, gate, commands: [{ op: 'end' }] });
  const list = [mk('ch01', {}), mk('ch02', { chapter: 'ch01', node: 'laochang_street1' }), mk('ch03', { rank: 'minor' }), mk('ch04', { boss: 'beizhan_venue2' })];

  it('opens chapters in order by node, rank, boss and previous chapter', () => {
    const st = newState();
    expect(nextReadyChapter(st, list, data)).toBe('ch01');
    st.chapters.push('ch01');
    expect(nextReadyChapter(st, list, data)).toBeNull(); // ch02 needs the node
    st.turf.laochang_street1 = { owned: true, cleared: true };
    expect(nextReadyChapter(st, list, data)).toBe('ch02');
    st.chapters.push('ch02');
    expect(nextReadyChapter(st, list, data)).toBeNull(); // ch03 needs rank, and ch04 never jumps the queue
    st.fame = 100;
    expect(nextReadyChapter(st, list, data)).toBe('ch03');
    st.chapters.push('ch03');
    expect(gateOpen(st, list[3].gate, data)).toBe(false);
    st.turf.beizhan_venue2 = { owned: true, cleared: true };
    expect(nextReadyChapter(st, list, data)).toBe('ch04');
    st.chapters.push('ch04');
    expect(nextReadyChapter(st, list, data)).toBeNull();
  });

  it('a chapter in progress is always the ready one', () => {
    const st = newState();
    new StoryRunner(st, data, list[2]); // starts ch03 without its gate (debug)
    expect(nextReadyChapter(st, list, data)).toBe('ch03');
  });

  it('every real chapter file is valid and has an id equal to its name', () => {
    for (const c of chapters) {
      expect(validateChapter(c, data), c.id).toEqual([]);
      expect(findChapter(c.id)).toBe(c);
    }
    expect(readFileSync('data/story/sample.json', 'utf8')).toContain('"id": "sample"');
  });
});

describe('new game and character name', () => {
  it('starts with the protagonist as a squad 打手 and ¥0', () => {
    const st = createNewGame(T0, '老张', 3, data);
    expect(st.money).toBe(0);
    expect(st.player).toEqual({ name: '老张', look: 3 });
    expect(st.brothers).toHaveLength(1);
    expect(st.brothers[0]).toMatchObject({ id: 'player', role: 'daShou', assignment: { kind: 'squad' }, kind: 'story' });
    expect(brotherName(st, st.brothers[0], data)).toBe('老张');
    expect(createNewGame(T0, 'x', 9, data).player.look).toBe(3);
  });

  it('trims names and enforces 1 to 6 characters', () => {
    expect(cleanPlayerName('  阿明 ')).toBe('阿明');
    expect(cleanPlayerName('')).toBeNull();
    expect(cleanPlayerName('   ')).toBeNull();
    expect(cleanPlayerName('一二三四五六')).toBe('一二三四五六');
    expect(cleanPlayerName('一二三四五六七')).toBeNull();
    expect(cleanPlayerName('𠮷𠮷𠮷𠮷𠮷𠮷')).toBe('𠮷𠮷𠮷𠮷𠮷𠮷');
  });
});
