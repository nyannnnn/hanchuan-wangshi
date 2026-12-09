import { describe, expect, it } from 'vitest';
import { formatCnNumber, formatMoney, NOT_A_NUMBER } from '../src/systems/format';

describe('formatCnNumber (万 / 亿 / 万亿)', () => {
  it('shows small numbers as plain integers with commas', () => {
    expect(formatCnNumber(0)).toBe('0');
    expect(formatCnNumber(7)).toBe('7');
    expect(formatCnNumber(999)).toBe('999');
    expect(formatCnNumber(9999)).toBe('9,999');
  });

  it('uses 万 with two decimals and trims trailing zeros', () => {
    expect(formatCnNumber(10000)).toBe('1万');
    expect(formatCnNumber(12300)).toBe('1.23万');
    expect(formatCnNumber(12000)).toBe('1.2万');
    expect(formatCnNumber(12345)).toBe('1.23万'); // truncated, not rounded
    expect(formatCnNumber(120000)).toBe('12万');
    expect(formatCnNumber(99999999)).toBe('9999.99万'); // stays in 万 below 1e8
  });

  it('uses 亿 from 1e8', () => {
    expect(formatCnNumber(100000000)).toBe('1亿');
    expect(formatCnNumber(123456789)).toBe('1.23亿');
    expect(formatCnNumber(1500000000)).toBe('15亿');
  });

  it('uses 万亿 from 1e12 and keeps growing', () => {
    expect(formatCnNumber(1e12)).toBe('1万亿');
    expect(formatCnNumber(1.5e13)).toBe('15万亿');
    expect(formatCnNumber(1.234e13)).toBe('12.34万亿');
    expect(formatCnNumber(1e16)).toBe('10000万亿');
  });

  it('keeps the sign on negative values', () => {
    expect(formatCnNumber(-12300)).toBe('-1.23万');
    expect(formatCnNumber(-999)).toBe('-999');
  });

  it('shows NaN and infinities as a dash', () => {
    expect(formatCnNumber(Number.NaN)).toBe(NOT_A_NUMBER);
    expect(formatCnNumber(Number.POSITIVE_INFINITY)).toBe(NOT_A_NUMBER);
    expect(formatCnNumber(Number.NEGATIVE_INFINITY)).toBe(NOT_A_NUMBER);
  });

  it('never shows 10000 in 万 once it crosses into 亿', () => {
    for (const v of [99999999.9, 99999999, 99999999.99]) {
      expect(formatCnNumber(v)).not.toContain('10000万');
    }
  });
});

describe('formatMoney', () => {
  it('adds the ¥ sign', () => {
    expect(formatMoney(12300)).toBe('¥1.23万');
    expect(formatMoney(500)).toBe('¥500');
    expect(formatMoney(-12300)).toBe('-¥1.23万');
  });

  it('leaves the dash alone', () => {
    expect(formatMoney(Number.NaN)).toBe(NOT_A_NUMBER);
  });
});
