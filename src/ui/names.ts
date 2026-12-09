// Display names for game objects (data gives Chinese names for roles, businesses and nodes).
import type { BrotherState, GameState } from '../types';
import type { GameData } from '../systems';
import { formatMoney } from '../systems/format';
import { t } from './i18n';
import { PLAYER_ID } from '../systems/newGame';
import { storyBrotherName } from '../systems/story';
import { currentEraNumber } from '../systems/era';
import { roleTitle } from '../systems/roles';
import { recruitOf } from '../systems/gacha';

/** Role display name for the current era (pass state; without it the era-1 name). */
export function roleName(data: GameData, roleId: string, state?: GameState): string {
  const role = data.roles.roles.find((r) => r.id === roleId);
  if (!role) return roleId;
  return roleTitle(role, state ? currentEraNumber(state, data) : 1);
}

/** Title shown next to a 兄弟: the protagonist is 主角, everyone else their role's era title. */
export function brotherTitle(data: GameData, b: BrotherState, state?: GameState): string {
  return b.id === PLAYER_ID ? t('brothers.protagonist') : roleName(data, b.role, state);
}

export function businessName(data: GameData, id: string): string {
  return data.businesses.businesses.find((b) => b.id === id)?.name ?? id;
}

export function nodeName(data: GameData, id: string): string {
  return data.turf.nodes.find((n) => n.id === id)?.name ?? id;
}

/** The protagonist uses the chosen name; story 兄弟 get theirs from data/story/brothers.json (zh.json never holds story names). */
export function brotherName(state: GameState, b: BrotherState, data: GameData): string {
  if (b.id === PLAYER_ID && state.player.name) return state.player.name;
  const storyName = storyBrotherName(b.id, data);
  if (storyName) return storyName;
  if (b.kind === 'story') return t('brothers.nameStory', { id: b.id });
  if (b.kind === 'gacha' && b.gacha) return recruitOf(data, b.gacha.recruitId)?.name ?? b.id;
  if (b.nick) return b.nick;
  const sameRole = state.brothers.filter((o) => o.kind === 'recruit' && o.role === b.role);
  return t('brothers.name', { role: roleName(data, b.role, state), n: sameRole.indexOf(b) + 1 });
}

/** "2小时5分钟" from seconds. */
export function durationText(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const hh = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  if (hh > 0) return `${hh}${t('common.hours')}${mm > 0 ? `${mm}${t('common.minutes')}` : ''}`;
  if (mm > 0) return `${mm}${t('common.minutes')}`;
  return `${s}${t('common.seconds')}`;
}

/** ¥ per second: small rates keep one decimal (¥0.5), larger ones use the 万/亿 formatter. Truncates, never rounds up. */
export function formatRate(perSec: number): string {
  if (!Number.isFinite(perSec) || perSec <= 0) return formatMoney(0);
  if (perSec >= 100) return formatMoney(perSec);
  const tenths = Math.floor(perSec * 10) / 10;
  return `¥${tenths}`;
}
