import type { RoleDef } from '../types';

/** A role's display name in an era: the latest eraNames entry at or below it, else the base name. */
export function roleTitle(role: RoleDef, era: number): string {
  let best = 0;
  let name = role.name;
  for (const [k, v] of Object.entries(role.eraNames ?? {})) {
    const e = Number(k);
    if (e <= era && e > best) { best = e; name = v; }
  }
  return name;
}
