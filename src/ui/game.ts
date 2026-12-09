// Game context shared by every screen: state, data, save hooks, and the per-step simulation tick.
import { Rng, saveGame, type StorageLike } from '../core';
import type { GameState, UiHooks } from '../types';
import {
  defaultData, earn, incomeOf, refreshDaily, resolveCounterattacks, rollDepartures, tickEvents, tickHeat, tickPatrons,
  turfFamePerHour, turfIncomePerSec, type GameData,
} from '../systems';

export interface Game {
  state: GameState;
  data: GameData;
  hooks: UiHooks;
  store: StorageLike;
  now(): number;
  /** Runs `fn` with the save's seeded RNG and stores the advanced state back. */
  withRng<T>(fn: (rng: Rng) => T): T;
  /** ¥ per second right now: all open businesses plus owned turf. */
  incomePerSec(): number;
  /** Call after any player action: saves and tells the screens to redraw. */
  changed(): void;
  saveNow(): void;
  onChange(fn: () => void): () => void;
  /** Seconds accumulated towards the next hourly counterattack roll. */
  counterAccum: number;
}

export function incomeAt(state: GameState, data: GameData, now: number): number {
  let total = turfIncomePerSec(state, data);
  for (const id of Object.keys(state.businesses)) total += incomeOf(state, id, now, data);
  return total;
}

export function createGame(state: GameState, store: StorageLike, hooks: UiHooks = {}, data: GameData = defaultData): Game {
  const listeners = new Set<() => void>();
  const game: Game = {
    state, data, hooks, store, counterAccum: 0,
    now: () => Date.now(),
    withRng(fn) {
      const rng = new Rng(game.state.rngState);
      const v = fn(rng);
      game.state.rngState = rng.state;
      return v;
    },
    incomePerSec: () => incomeAt(game.state, game.data, Date.now()),
    changed() {
      game.saveNow();
      for (const f of [...listeners]) f();
    },
    saveNow() {
      try {
        saveGame(game.state, game.store, Date.now());
      } catch {
        /* storage full or blocked: the next autosave tries again */
      }
    },
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
  return game;
}

export interface StepNotes {
  newEvent: boolean;
  counterattacks: string[];
  departed: number;
  /** A new game day began (04:00 local) and new daily goals were drawn. */
  newDay: boolean;
}

/** One fixed simulation step while the app is open: income, 名声, heat, events, patrons, counterattacks. */
export function stepGame(game: Game, dtSec: number): StepNotes {
  const { state, data } = game;
  const now = game.now();
  earn(state, incomeAt(state, data, now) * dtSec);
  state.fame += (turfFamePerHour(state, data) * dtSec) / 3600;
  const notes: StepNotes = { newEvent: false, counterattacks: [], departed: 0, newDay: false };
  game.withRng((rng) => {
    tickHeat(state, dtSec, now, rng, data);
    notes.newEvent = tickEvents(state, rng, data) !== null;
    game.counterAccum += dtSec;
    if (game.counterAccum >= 3600) {
      game.counterAccum -= 3600;
      notes.counterattacks = resolveCounterattacks(state, 1, rng, data, false);
    }
    notes.departed = rollDepartures(state, dtSec / 3600, rng, data).length;
  });
  tickPatrons(state, now, data);
  notes.newDay = refreshDaily(state, now, data);
  state.clock.playSeconds += dtSec;
  state.clock.lastSeenAt = now;
  return notes;
}
