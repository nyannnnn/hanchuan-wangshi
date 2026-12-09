// Display names for game objects (data gives Chinese names for roles, businesses and nodes).
import type { BrotherState, GameState } from '../types';
import type { GameData } from '../systems';
import { formatMoney } from '../systems/format';
import { t } from './i18n';
import zh from '../../i18n/zh.json';

export function roleName(data: GameData, roleId: string): string {
  return data.roles.roles.find((r) => r.id === roleId)?.name ?? roleId;
}

export function businessName(data: GameData, id: string): string {
  return data.businesses.businesses.find((b) => b.id === id)?.name ?? id;
}

export function nodeName(data: GameData, id: string): string {
  return data.turf.nodes.find((n) => n.id === id)?.name ?? id;
}

/** Story 兄弟 get their display name from `brothers.names.<id>` in zh.json once the story content adds it. */
export function brotherName(state: GameState, b: BrotherState, data: GameData): string {
  const names = (zh.brothers as Record<string, unknown>).names as Record<string, string> | undefined;
  if (names?.[b.id]) return names[b.id];
  if (b.kind === 'story') return t('brothers.nameStory', { id: b.id });
  const sameRole = state.brothers.filter((o) => o.kind === 'recruit' && o.role === b.role);
  return t('brothers.name', { role: roleName(data, b.role), n: sameRole.indexOf(b) + 1 });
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
