// Which units may show their name and role labels this frame (S18). Pure, so it is unit-tested.
// A label fades out when it would sit on another unit's body or under a more important label. Bosses and whoever just
// fought win; front lanes beat the lanes behind them.
export interface Rect { x0: number; y0: number; x1: number; y1: number }
export interface LabelInput {
  id: string;
  boss: boolean;
  /** In the middle of a fight (hit or was hit a moment ago). */
  focus: boolean;
  /** Foot line, the tie-break (smaller y = further back, ranked lower). */
  y: number;
  label: Rect;
  body: Rect;
}

export const overlaps = (a: Rect, b: Rect): boolean => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

/** Ids whose labels should be shown. */
export function visibleLabels(units: LabelInput[]): Set<string> {
  const score = (u: LabelInput) => (u.boss ? 100 : 0) + (u.focus ? 50 : 0) + u.y * 0.01;
  const order = [...units].sort((a, b) => score(b) - score(a));
  const shown: Rect[] = [];
  const out = new Set<string>();
  for (const u of order) {
    const stacked = shown.some((r) => overlaps(u.label, r));
    const onBody = units.some((o) => o.id !== u.id && overlaps(u.label, o.body));
    const important = u.boss || u.focus;
    if (!stacked && (important || !onBody)) {
      out.add(u.id);
      shown.push(u.label);
    }
  }
  return out;
}
