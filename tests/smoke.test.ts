import { describe, expect, it } from 'vitest';
import { integerScale } from '../src/core/stage';

describe('stage scaling', () => {
  it('uses whole device-pixel scales and never goes below 1', () => {
    expect(integerScale(390, 844, 3)).toBe(3);
    expect(integerScale(100, 100, 1)).toBe(1);
  });
});
