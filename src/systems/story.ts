// Story runner (task S8): steps a chapter script, applies flags / give / loyalty to the save, and hands display
// events to the story scene. Pure: no DOM, no Pixi, no clock, no RNG. Resumable from `state.story.current`.
import type {
  ChapterFile, ChapterGate, FlagCond, FlagValue, GameState, StoryCommand, StoryEvent, StoryScene,
} from '../types';
import type { GameData } from './data';
import { addLoyalty, findBrother, squadMembers } from './brothers';
import { findBusiness } from './businesses';
import { earn, spend } from './economy';
import { addHeat } from './heat';
import { addFavor } from './patrons';
import { rankIndex, reputationRank } from './era';
import { PLAYER_ID } from './newGame';
import { takeNode } from './turf';
import { chapterCleared } from './rewards';

const MAX_SILENT_STEPS = 10_000;
const LOOK_LETTERS = 'abcd';

// --- conditions ----------------------------------------------------------------

const LOYALTY_PREFIX = 'loyalty.';

/** A flag's value. `loyalty.<id>` is a virtual flag: the 义气 of that 兄弟 (0 when not in the roster). */
export function flagValue(state: GameState, key: string): FlagValue | undefined {
  if (key.startsWith(LOYALTY_PREFIX)) return findBrother(state, key.slice(LOYALTY_PREFIX.length))?.loyalty ?? 0;
  return state.flags[key];
}

export function checkCond(state: GameState, c: FlagCond | undefined): boolean {
  if (!c) return true;
  const v = flagValue(state, c.flag);
  if (c.is !== undefined) return v === c.is;
  if (c.not !== undefined) return v !== c.not;
  if (c.min !== undefined || c.max !== undefined) {
    const n = typeof v === 'number' ? v : 0;
    return (c.min === undefined || n >= c.min) && (c.max === undefined || n <= c.max);
  }
  return !!v;
}

// --- characters ----------------------------------------------------------------

/** Display name of a speaker id: the protagonist, a story 兄弟 or another story character. Null if unknown. */
export function characterName(who: string, state: GameState, data: GameData): string | null {
  if (who === PLAYER_ID) return state.player.name || null;
  return data.storyBrothers.brothers.find((b) => b.id === who)?.name ?? data.storyBrothers.characters.find((c) => c.id === who)?.name ?? null;
}

/** Name of a story 兄弟 (for the roster), or undefined. */
export function storyBrotherName(id: string, data: GameData): string | undefined {
  return data.storyBrothers.brothers.find((b) => b.id === id)?.name;
}

/** Asset ids to try for a story portrait, best first. The last one always exists in the manifest. */
export function portraitCandidates(who: string, expr: string, state: GameState, data: GameData): string[] {
  const out: string[] = [];
  if (who === PLAYER_ID) out.push(`portrait_player_${LOOK_LETTERS[state.player.look] ?? 'a'}`);
  else {
    const def = data.storyBrothers.brothers.find((b) => b.id === who) ?? data.storyBrothers.characters.find((c) => c.id === who);
    const stem = def?.portrait ?? who;
    out.push(`portrait_story_${stem}_${expr}`, `portrait_story_${stem}_neutral`);
  }
  out.push('portrait_story_char00_neutral');
  return out;
}

/** Replaces `{player}` with the protagonist's name and `{gang}` with the chosen crew name (single pass, so a name can never inject another token). */
export function fillTokens(text: string, state: GameState): string {
  return text.replace(/\{(player|gang)\}/g, (_m, k: string) => (k === 'player' ? state.player.name : String(state.flags.gang_name ?? '')));
}

// --- chapter gating --------------------------------------------------------------

export function gateOpen(state: GameState, gate: ChapterGate, data: GameData): boolean {
  if (gate.node && !state.turf[gate.node]?.cleared) return false;
  if (gate.boss && !state.turf[gate.boss]?.cleared) return false;
  if (gate.chapter && !state.chapters.includes(gate.chapter)) return false;
  if (gate.business && (state.businesses[gate.business.id]?.level ?? 0) < gate.business.level) return false;
  if (gate.rank && rankIndex(reputationRank(state.fame, data).id, data) < rankIndex(gate.rank, data)) return false;
  return true;
}

/**
 * The chapter the hub's chapter button should open: the one in progress, else the first chapter (by id) not yet
 * completed, if its gate is open. Chapters play strictly in order, so a later chapter is never ready before an earlier one.
 */
export function nextReadyChapter(state: GameState, chapters: ChapterFile[], data: GameData): string | null {
  const cur = state.story.current;
  if (cur && chapters.some((c) => c.id === cur.chapterId)) return cur.chapterId;
  const next = [...chapters].sort((a, b) => a.id.localeCompare(b.id)).find((c) => !state.chapters.includes(c.id));
  return next && gateOpen(state, next.gate, data) ? next.id : null;
}

// --- validation (used by tests and the debug route) ---------------------------------

/** Problems in a chapter file: unknown labels, duplicate labels, unknown ids. Empty list = fine. */
export function validateChapter(ch: ChapterFile, data: GameData): string[] {
  const errs: string[] = [];
  const labels = new Set<string>();
  ch.commands.forEach((c, i) => {
    if (c.op === 'label') {
      if (labels.has(c.name)) errs.push(`#${i}: duplicate label ${c.name}`);
      labels.add(c.name);
    }
  });
  const needLabel = (name: string | undefined, i: number) => {
    if (name !== undefined && !labels.has(name)) errs.push(`#${i}: unknown label ${name}`);
  };
  ch.commands.forEach((c, i) => {
    if (c.op === 'jump') needLabel(c.to, i);
    if (c.op === 'choice') {
      if (c.options.length === 0) errs.push(`#${i}: choice without options`);
      for (const o of c.options) needLabel(o.goto, i);
    }
    if (c.op === 'battle') {
      needLabel(c.win, i);
      needLabel(c.lose, i);
      if (!c.node && !c.squad) errs.push(`#${i}: battle needs node or squad`);
      if (c.clear && !data.turf.nodes.some((n) => n.id === c.clear)) errs.push(`#${i}: unknown node ${c.clear}`);
      if (c.node && !data.turf.nodes.some((n) => n.id === c.node)) errs.push(`#${i}: unknown node ${c.node}`);
      for (const u of [...(c.squad?.enemies ?? []), ...(c.squad?.allies ?? [])]) {
        if (!data.roles.roles.some((r) => r.id === u.role)) errs.push(`#${i}: unknown role ${u.role}`);
        if (!u.stats && !u.power) errs.push(`#${i}: scripted unit needs stats or power`);
      }
    }
    if (c.op === 'give') {
      if (c.business && !findBusiness(data, c.business)) errs.push(`#${i}: unknown business ${c.business}`);
      if (c.item && c.count !== undefined && !(c.count > 0)) errs.push(`#${i}: bad item count`);
      if (c.brother && !data.storyBrothers.brothers.some((b) => b.id === c.brother)) errs.push(`#${i}: unknown brother ${c.brother}`);
      if (c.patron && !data.patrons.some((p) => p.id === c.patron)) errs.push(`#${i}: unknown patron ${c.patron}`);
      if ((c.patron === undefined) !== (c.favor === undefined)) errs.push(`#${i}: patron and favor go together`);
    }
    if (c.op === 'loyalty' && c.who !== 'all' && !data.storyBrothers.brothers.some((b) => b.id === c.who) && c.who !== PLAYER_ID) {
      errs.push(`#${i}: unknown brother ${c.who}`);
    }
    if ((c.op === 'say' && c.who) || c.op === 'show') {
      if (!characterName(c.who ?? '', { player: { name: 'x', look: 0 } } as GameState, data)) errs.push(`#${i}: unknown speaker ${c.who}`);
    }
    if (c.op === 'flag' && c.set === undefined && c.add === undefined) errs.push(`#${i}: flag needs set or add`);
  });
  return errs;
}

// --- the runner ------------------------------------------------------------------

type Awaiting = null | 'say' | 'wait' | 'choice' | 'battle';

export class StoryRunner {
  private pc = 0;
  private awaiting: Awaiting = null;
  private scene: StoryScene = {};
  private labels = new Map<string, number>();
  private finished = false;
  private restoreSent = false;
  /** Option index (in the choice command) for each option id shown; ids are the original indexes. */
  private shown: number[] = [];

  /**
   * `resume` continues from `state.story.current` when it belongs to this chapter; otherwise the chapter starts at
   * the top and replaces any other chapter's progress.
   */
  constructor(
    private state: GameState,
    private data: GameData,
    readonly chapter: ChapterFile,
    resume = true,
  ) {
    chapter.commands.forEach((c, i) => {
      if (c.op === 'label') this.labels.set(c.name, i);
    });
    const cur = state.story.current;
    if (resume && cur && cur.chapterId === chapter.id) {
      this.pc = Math.min(cur.pc, chapter.commands.length);
      this.scene = JSON.parse(JSON.stringify(cur.scene)) as StoryScene;
    } else {
      this.save();
    }
  }

  get isFinished(): boolean {
    return this.finished;
  }

  /** The command index the runner is at. */
  get position(): number {
    return this.pc;
  }

  private save(): void {
    this.state.story.current = { chapterId: this.chapter.id, pc: this.pc, scene: JSON.parse(JSON.stringify(this.scene)) as StoryScene };
  }

  private jump(label: string | undefined): void {
    if (label === undefined) {
      this.pc += 1;
      return;
    }
    const to = this.labels.get(label);
    if (to === undefined) throw new Error(`story ${this.chapter.id}: unknown label ${label}`);
    this.pc = to;
  }

  private markRead(index: number): boolean {
    const list = (this.state.story.read[this.chapter.id] ??= []);
    if (list.includes(index)) return true;
    list.push(index);
    return false;
  }

  /** Next event. Call again after a say / wait; after a choice call choose(); after a battle call resolveBattle(). */
  next(): StoryEvent {
    if (this.finished) return { kind: 'end' };
    if (this.awaiting === 'choice') throw new Error('story: a choice is waiting for choose()');
    if (this.awaiting === 'battle') throw new Error('story: a battle is waiting for resolveBattle()');
    if (this.awaiting) {
      this.awaiting = null;
      this.pc += 1;
    }
    if (!this.restoreSent) {
      this.restoreSent = true;
      const s = this.scene;
      if (s.bg || s.music || s.left || s.right) return { kind: 'restore', scene: JSON.parse(JSON.stringify(s)) as StoryScene };
    }
    for (let guard = 0; guard < MAX_SILENT_STEPS; guard++) {
      if (this.pc >= this.chapter.commands.length) return this.finish();
      const cmd = this.chapter.commands[this.pc];
      if (!checkCond(this.state, cmd.if)) {
        this.pc += 1;
        continue;
      }
      const ev = this.exec(cmd);
      if (ev) return ev;
    }
    throw new Error(`story ${this.chapter.id}: ${MAX_SILENT_STEPS} commands without a pause (endless jump loop?)`);
  }

  private finish(): StoryEvent {
    this.finished = true;
    if (!this.state.chapters.includes(this.chapter.id)) this.state.chapters.push(this.chapter.id);
    chapterCleared(this.state, this.chapter.id, this.data); // S20: 好烟 for the first completion
    this.state.story.current = null;
    return { kind: 'end' };
  }

  /** Runs one command. Returns an event to hand out, or null to keep stepping. */
  private exec(cmd: StoryCommand): StoryEvent | null {
    const st = this.state;
    switch (cmd.op) {
      case 'bg':
        this.scene.bg = cmd.id;
        this.pc += 1;
        return { kind: 'bg', id: cmd.id };
      case 'music':
        this.scene.music = cmd.id;
        this.pc += 1;
        return { kind: 'music', id: cmd.id };
      case 'sfx':
        this.pc += 1;
        return { kind: 'sfx', id: cmd.id };
      case 'show': {
        const expr = cmd.expr ?? 'neutral';
        this.scene[cmd.side] = { who: cmd.who, expr };
        this.pc += 1;
        return { kind: 'show', who: cmd.who, expr, side: cmd.side };
      }
      case 'hide':
        if (cmd.side === 'all') {
          delete this.scene.left;
          delete this.scene.right;
        } else delete this.scene[cmd.side];
        this.pc += 1;
        return { kind: 'hide', side: cmd.side };
      case 'say': {
        const who = cmd.who ?? null;
        const name = who ? (characterName(who, st, this.data) ?? who) : null;
        const seen = this.markRead(this.pc);
        this.awaiting = 'say';
        this.save();
        return { kind: 'say', index: this.pc, who, name, text: fillTokens(cmd.text, st), seen };
      }
      case 'wait':
        this.awaiting = 'wait';
        this.save();
        return { kind: 'wait', ms: cmd.ms };
      case 'choice': {
        this.shown = [];
        const options: { id: number; text: string }[] = [];
        cmd.options.forEach((o, i) => {
          if (!checkCond(st, o.if)) return;
          this.shown.push(i);
          options.push({ id: i, text: fillTokens(o.text, st) });
        });
        if (options.length === 0) {
          this.pc += 1;
          return null;
        }
        this.awaiting = 'choice';
        this.save();
        return { kind: 'choice', options };
      }
      case 'flag':
        if (cmd.add !== undefined) st.flags[cmd.key] = (typeof st.flags[cmd.key] === 'number' ? (st.flags[cmd.key] as number) : 0) + cmd.add;
        else if (cmd.set !== undefined) st.flags[cmd.key] = cmd.set;
        this.pc += 1;
        return null;
      case 'give':
        this.pc += 1;
        return this.give(cmd);
      case 'loyalty': {
        const targets = cmd.who === 'all' ? st.brothers : st.brothers.filter((b) => b.id === cmd.who);
        for (const b of targets) addLoyalty(b, cmd.amount, this.data);
        this.pc += 1;
        return { kind: 'loyalty', who: cmd.who, amount: cmd.amount };
      }
      case 'battle':
        this.awaiting = 'battle';
        this.save();
        return { kind: 'battle', node: cmd.node, squad: cmd.squad, clear: cmd.clear };
      case 'label':
        this.pc += 1;
        return null;
      case 'jump':
        this.jump(cmd.to);
        return null;
      case 'end':
        return this.finish();
    }
  }

  private give(cmd: Extract<StoryCommand, { op: 'give' }>): StoryEvent {
    const st = this.state;
    const d = this.data;
    const ev: Extract<StoryEvent, { kind: 'give' }> = { kind: 'give' };
    if (cmd.money) {
      if (cmd.money > 0) earn(st, cmd.money);
      else spend(st, Math.min(st.money, -cmd.money));
      ev.money = cmd.money;
    }
    if (cmd.fame) {
      st.fame = Math.max(0, st.fame + cmd.fame);
      ev.fame = cmd.fame;
    }
    if (cmd.heat) {
      addHeat(st, cmd.heat, d);
      ev.heat = cmd.heat;
    }
    if (cmd.business && findBusiness(d, cmd.business)) {
      if (!st.businesses[cmd.business]) {
        st.businesses[cmd.business] = { level: 1 };
        ev.business = cmd.business;
      }
    }
    if (cmd.brother) {
      const def = d.storyBrothers.brothers.find((b) => b.id === cmd.brother);
      if (def && !findBrother(st, def.id)) {
        const room = squadMembers(st).length < d.battle.squadMax;
        st.brothers.push({
          id: def.id, kind: 'story', role: def.role, baseStats: { ...def.baseStats }, breakthroughs: [], level: def.level ?? 1,
          loyalty: def.loyalty ?? d.loyalty.startValue, assignment: room ? { kind: 'squad' } : { kind: 'idle' }, gear: {},
        });
        ev.brother = def.id;
      }
    }
    if (cmd.patron && cmd.favor) {
      addFavor(st, cmd.patron, cmd.favor, d);
      ev.patron = cmd.patron;
      ev.favor = cmd.favor;
    }
    if (cmd.item) {
      const n = cmd.count ?? 1;
      st.items[cmd.item] = (st.items[cmd.item] ?? 0) + n;
      ev.item = cmd.item;
      ev.count = n;
    }
    return ev;
  }

  /** Answers the choice on screen: sets its flags and continues from its label (or the next command). */
  choose(optionId: number): void {
    if (this.awaiting !== 'choice') throw new Error('story: no choice is waiting');
    const cmd = this.chapter.commands[this.pc];
    if (cmd.op !== 'choice' || !this.shown.includes(optionId)) throw new Error('story: bad choice id');
    const opt = cmd.options[optionId];
    for (const [k, v] of Object.entries(opt.set ?? {})) this.state.flags[k] = v;
    this.awaiting = null;
    this.jump(opt.goto);
  }

  /** Reports a fought battle: records it in `battle_won` and branches to the win / lose label. */
  resolveBattle(won: boolean): void {
    if (this.awaiting !== 'battle') throw new Error('story: no battle is waiting');
    const cmd = this.chapter.commands[this.pc];
    if (cmd.op !== 'battle') throw new Error('story: bad battle state');
    this.state.flags.battle_won = won;
    if (won && cmd.clear) takeNode(this.state, cmd.clear, this.data);
    this.awaiting = null;
    this.jump(won ? cmd.win : cmd.lose);
  }
}
