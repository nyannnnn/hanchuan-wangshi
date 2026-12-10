// Random events: generic street events with 1–2 choices and small effects. Content is data/events.json.
import { plannerEventBonus } from './jobs';
import type { Rng } from '../core/rng';
import type { EventEffect, GameState, RandomEventDef } from '../types';
import { OK, fail, type GameData, type Result } from './data';
import { earn } from './economy';
import { addLoyalty } from './brothers';
import { currentEra, currentEraNumber } from './era';
import { addHeat } from './heat';

export function findEvent(data: GameData, id: string): RandomEventDef | undefined {
  return data.events.events.find((e) => e.id === id);
}

export function isEligible(state: GameState, ev: RandomEventDef, data: GameData): boolean {
  if (ev.minEra > currentEraNumber(state, data) || state.events.active.includes(ev.id)) return false;
  const r = ev.requires;
  if (!r) return true;
  if (r.business && Object.keys(state.businesses).length === 0) return false;
  if (r.businessId && !state.businesses[r.businessId]) return false;
  if (r.brother && state.brothers.length === 0) return false;
  if (r.minHeat !== undefined && state.heat < r.minHeat) return false;
  return true;
}

/** Weighted pick among eligible events, or null. */
export function pickEvent(state: GameState, rng: Rng, data: GameData): RandomEventDef | null {
  const pool = data.events.events.filter((e) => isEligible(state, e, data));
  const total = pool.reduce((s, e) => s + e.weight, 0);
  if (total <= 0) return null;
  let roll = rng.next() * total;
  for (const e of pool) {
    roll -= e.weight;
    if (roll < 0) return e;
  }
  return pool[pool.length - 1];
}

/** Online tick: when it is time (play seconds), a new event appears, up to maxActive waiting. Returns it. */
export function tickEvents(state: GameState, rng: Rng, data: GameData): RandomEventDef | null {
  const cfg = data.systems.events;
  const ev = state.events;
  if (state.clock.playSeconds < ev.nextAtPlaySec || ev.active.length >= cfg.maxActive) return null;
  const picked = pickEvent(state, rng, data);
  ev.nextAtPlaySec = state.clock.playSeconds + rng.range(cfg.minIntervalSec, cfg.maxIntervalSec);
  if (!picked) return null;
  ev.active.push(picked.id);
  return picked;
}

function applyEffect(state: GameState, e0: EventEffect, rng: Rng, data: GameData): void {
  if (e0.chance !== undefined && !rng.chance(e0.chance)) return;
  // S20: planners (参谋) on the desk make good outcomes bigger and bad ones smaller
  const plan = plannerEventBonus(state, data);
  const good = e0.kind === 'heat' ? e0.amount < 0 : e0.amount > 0;
  const e: EventEffect = { ...e0, amount: e0.amount * (good ? 1 + plan : 1 - plan) };
  switch (e.kind) {
    case 'money': {
      const amount = e.amount * currentEra(state, data).costMultiplier;
      if (amount >= 0) earn(state, amount);
      else state.money = Math.max(0, state.money + amount);
      break;
    }
    case 'heat':
      addHeat(state, e.amount, data);
      break;
    case 'fame':
      state.fame = Math.max(0, state.fame + e.amount);
      break;
    case 'loyalty': {
      if (state.brothers.length === 0) break;
      const targets = e.target === 'all_brothers' ? state.brothers : [rng.pick(state.brothers)];
      for (const b of targets) addLoyalty(b, e.amount, data);
      break;
    }
  }
}

/** Picks a choice for an active event, applies its effects and removes the event. */
export function resolveEvent(state: GameState, eventId: string, choiceId: string, rng: Rng, data: GameData): Result {
  if (!state.events.active.includes(eventId)) return fail('event not active');
  const ev = findEvent(data, eventId);
  const choice = ev?.choices.find((c) => c.id === choiceId);
  if (!ev || !choice) return fail('unknown event or choice');
  for (const e of choice.effects) applyEffect(state, e, rng, data);
  state.events.active = state.events.active.filter((id) => id !== eventId);
  return OK;
}
