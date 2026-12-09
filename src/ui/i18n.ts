// UI strings: every visible Chinese string comes from i18n/zh.json through t().
import zh from '../../i18n/zh.json';

export function t(key: string, vars?: Record<string, string | number>): string {
  let cur: unknown = zh;
  for (const part of key.split('.')) cur = (cur as Record<string, unknown> | undefined)?.[part];
  if (typeof cur !== 'string') return key;
  return vars ? cur.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? '')) : cur;
}

/** True if the key exists in zh.json (used by tests). */
export function hasKey(key: string): boolean {
  return t(key) !== key;
}
