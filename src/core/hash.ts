// Small pure helpers shared by systems and save migrations.

/** FNV-1a hash of a string. */
export function hashId(id: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** Deterministic 外号 for a 兄弟 id (no RNG): walks the pool from a hash of the id until one is free; repeats get a numeral. */
export function nicknameForId(id: string, taken: Set<string>, pool: string[]): string {
  const start = hashId(`nick:${id}`) % pool.length;
  for (let i = 0; i < pool.length; i++) {
    const n = pool[(start + i) % pool.length];
    if (!taken.has(n)) return n;
  }
  let k = 2;
  while (taken.has(`${pool[start]}${k}`)) k += 1;
  return `${pool[start]}${k}`;
}
