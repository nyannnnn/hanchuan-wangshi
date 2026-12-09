// Number display in Chinese units (pure, no DOM).
//   below 10,000  -> plain integer with commas: 9,999
//   10,000+       -> 万, two decimals, trailing zeros trimmed: 12,300 -> 1.23万
//   1e8+          -> 亿
//   1e12+         -> 万亿 (no larger unit; the number just grows)
// Values are truncated, not rounded, so a figure never shows more than you have.
// The ¥ sign is added by formatMoney; the UI never builds these strings itself.

const WAN = 1e4;
const YI = 1e8;
const WAN_YI = 1e12;

/** Shown for NaN and infinite values. */
export const NOT_A_NUMBER = '—';

/** Adds thousands separators to a non-negative integer. */
function groupThousands(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/**
 * Formats `units` (an integer count of hundredths of the unit) as "I.FF"
 * with trailing zeros trimmed. Integer arithmetic avoids float drift.
 */
function withUnit(units: number, unit: string): string {
  const whole = Math.floor(units / 100);
  const frac = units % 100;
  if (frac === 0) return `${whole}${unit}`;
  const fracText = String(frac).padStart(2, '0').replace(/0$/, '');
  return `${whole}.${fracText}${unit}`;
}

/** Formats a number in 万 / 亿 / 万亿. Sign is kept; NaN and ±Infinity give '—'. */
export function formatCnNumber(value: number): string {
  if (!Number.isFinite(value)) return NOT_A_NUMBER;
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);

  if (abs < WAN) return `${sign}${groupThousands(Math.floor(abs))}`;
  if (abs < YI) return sign + withUnit(Math.floor(abs / 100), '万');
  if (abs < WAN_YI) return sign + withUnit(Math.floor(abs / 1e6), '亿');
  return sign + withUnit(Math.floor(abs / 1e10), '万亿');
}

/** Money in ¥: 12300 -> "¥1.23万". */
export function formatMoney(value: number): string {
  const text = formatCnNumber(value);
  if (text === NOT_A_NUMBER) return text;
  return text.startsWith('-') ? `-¥${text.slice(1)}` : `¥${text}`;
}
