import { describe, it, expect } from 'vitest';
import {
  magnitude,
  normalize,
  dot,
  add,
  scale,
  subtract,
  normalizeAngle,
  isAngleInArc,
} from '../src/shared/vec2';

describe('magnitude', () => {
  it('returns 0 for the zero vector', () => {
    expect(magnitude({ x: 0, y: 0 })).toBe(0);
  });

  it('returns correct value for unit vectors', () => {
    expect(magnitude({ x: 1, y: 0 })).toBe(1);
    expect(magnitude({ x: 0, y: 1 })).toBe(1);
  });

  it('returns correct value for 3-4-5 triangle', () => {
    expect(magnitude({ x: 3, y: 4 })).toBe(5);
  });

  it('returns non-negative for negative components', () => {
    expect(magnitude({ x: -3, y: -4 })).toBe(5);
  });
});

describe('normalize', () => {
  it('returns zero vector for zero input', () => {
    const result = normalize({ x: 0, y: 0 });
    expect(result.x).toBe(0);
    expect(result.y).toBe(0);
  });

  it('returns unit vector in same direction', () => {
    const result = normalize({ x: 3, y: 4 });
    expect(result.x).toBeCloseTo(0.6);
    expect(result.y).toBeCloseTo(0.8);
  });

  it('result has magnitude 1 for non-zero input', () => {
    const result = normalize({ x: 7, y: -11 });
    expect(magnitude(result)).toBeCloseTo(1);
  });
});

describe('dot', () => {
  it('returns 0 for perpendicular vectors', () => {
    expect(dot({ x: 1, y: 0 }, { x: 0, y: 1 })).toBe(0);
  });

  it('returns correct dot product', () => {
    expect(dot({ x: 2, y: 3 }, { x: 4, y: 5 })).toBe(23);
  });

  it('returns negative for opposing vectors', () => {
    expect(dot({ x: 1, y: 0 }, { x: -1, y: 0 })).toBe(-1);
  });
});

describe('add', () => {
  it('adds components correctly', () => {
    const result = add({ x: 1, y: 2 }, { x: 3, y: 4 });
    expect(result).toEqual({ x: 4, y: 6 });
  });

  it('adding zero vector returns same vector', () => {
    const result = add({ x: 5, y: -3 }, { x: 0, y: 0 });
    expect(result).toEqual({ x: 5, y: -3 });
  });
});

describe('scale', () => {
  it('scales components correctly', () => {
    const result = scale({ x: 2, y: 3 }, 4);
    expect(result).toEqual({ x: 8, y: 12 });
  });

  it('scaling by 0 returns zero vector', () => {
    const result = scale({ x: 5, y: 7 }, 0);
    expect(result).toEqual({ x: 0, y: 0 });
  });

  it('scaling by -1 negates vector', () => {
    const result = scale({ x: 3, y: -2 }, -1);
    expect(result).toEqual({ x: -3, y: 2 });
  });
});

describe('subtract', () => {
  it('subtracts components correctly', () => {
    const result = subtract({ x: 5, y: 7 }, { x: 2, y: 3 });
    expect(result).toEqual({ x: 3, y: 4 });
  });

  it('subtracting self returns zero vector', () => {
    const result = subtract({ x: 4, y: -2 }, { x: 4, y: -2 });
    expect(result).toEqual({ x: 0, y: 0 });
  });
});

describe('normalizeAngle', () => {
  it('returns 0 for 0', () => {
    expect(normalizeAngle(0)).toBe(0);
  });

  it('keeps values already in [0, 2π)', () => {
    expect(normalizeAngle(Math.PI)).toBeCloseTo(Math.PI);
    expect(normalizeAngle(1)).toBeCloseTo(1);
  });

  it('normalizes negative angles', () => {
    expect(normalizeAngle(-Math.PI / 2)).toBeCloseTo(3 * Math.PI / 2);
  });

  it('normalizes angles >= 2π', () => {
    expect(normalizeAngle(3 * Math.PI)).toBeCloseTo(Math.PI);
  });

  it('normalizeAngle(a) === normalizeAngle(a + 2πk) for integer k', () => {
    const angle = 1.5;
    const TWO_PI = 2 * Math.PI;
    expect(normalizeAngle(angle)).toBeCloseTo(normalizeAngle(angle + TWO_PI));
    expect(normalizeAngle(angle)).toBeCloseTo(normalizeAngle(angle - TWO_PI));
    expect(normalizeAngle(angle)).toBeCloseTo(normalizeAngle(angle + 3 * TWO_PI));
  });
});

describe('isAngleInArc', () => {
  it('returns true for angle within non-wrapping arc', () => {
    expect(isAngleInArc(1.0, 0.5, 1.5)).toBe(true);
  });

  it('returns false for angle outside non-wrapping arc', () => {
    expect(isAngleInArc(2.0, 0.5, 1.5)).toBe(false);
  });

  it('returns true for angle at start of arc', () => {
    expect(isAngleInArc(0.5, 0.5, 1.5)).toBe(true);
  });

  it('returns true for angle at end of arc', () => {
    expect(isAngleInArc(1.5, 0.5, 1.5)).toBe(true);
  });

  it('handles wrap-around: angle in upper portion', () => {
    // Arc from 5.5 to 0.5 (wraps around 0/2π)
    expect(isAngleInArc(6.0, 5.5, 0.5)).toBe(true);
  });

  it('handles wrap-around: angle in lower portion', () => {
    // Arc from 5.5 to 0.5 (wraps around 0/2π)
    expect(isAngleInArc(0.2, 5.5, 0.5)).toBe(true);
  });

  it('handles wrap-around: angle outside arc', () => {
    // Arc from 5.5 to 0.5 (wraps around 0/2π)
    expect(isAngleInArc(3.0, 5.5, 0.5)).toBe(false);
  });
});
