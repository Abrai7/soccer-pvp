import { describe, it, expect } from 'vitest';
import { updateGap } from '../src/server/gap';
import { GapState } from '../src/shared/types';

const TWO_PI = 2 * Math.PI;

function makeGap(angle: number, rotationSpeed: number): GapState {
  return { angle, size: 0.4, rotationSpeed };
}

describe('updateGap', () => {
  it('increments angle by rotationSpeed * dt', () => {
    const gap = makeGap(0, 0.5);
    updateGap(gap, 1);
    expect(gap.angle).toBeCloseTo(0.5);
  });

  it('accumulates over multiple updates', () => {
    const gap = makeGap(0, 1.0);
    updateGap(gap, 0.1);
    updateGap(gap, 0.1);
    updateGap(gap, 0.1);
    expect(gap.angle).toBeCloseTo(0.3);
  });

  it('angle stays in [0, 2π) after update', () => {
    const gap = makeGap(Math.PI, 0.5);
    updateGap(gap, 1);
    expect(gap.angle).toBeGreaterThanOrEqual(0);
    expect(gap.angle).toBeLessThan(TWO_PI);
  });

  it('wraps around when angle exceeds 2π', () => {
    const gap = makeGap(TWO_PI - 0.1, 1.0);
    updateGap(gap, 0.5);
    // Expected: (TWO_PI - 0.1 + 0.5) mod TWO_PI = 0.4
    expect(gap.angle).toBeCloseTo(0.4);
    expect(gap.angle).toBeGreaterThanOrEqual(0);
    expect(gap.angle).toBeLessThan(TWO_PI);
  });

  it('handles negative rotation speed (clockwise)', () => {
    const gap = makeGap(0.1, -1.0);
    updateGap(gap, 0.5);
    // Expected: (0.1 - 0.5) mod TWO_PI = TWO_PI - 0.4
    expect(gap.angle).toBeCloseTo(TWO_PI - 0.4);
    expect(gap.angle).toBeGreaterThanOrEqual(0);
    expect(gap.angle).toBeLessThan(TWO_PI);
  });

  it('stays in [0, 2π) after many updates', () => {
    const gap = makeGap(0, 2.5);
    for (let i = 0; i < 100; i++) {
      updateGap(gap, 0.1);
    }
    expect(gap.angle).toBeGreaterThanOrEqual(0);
    expect(gap.angle).toBeLessThan(TWO_PI);
  });

  it('dt of zero does not change angle', () => {
    const gap = makeGap(1.5, 3.0);
    updateGap(gap, 0);
    expect(gap.angle).toBeCloseTo(1.5);
  });

  it('does not modify gap.size or gap.rotationSpeed', () => {
    const gap = makeGap(1.0, 2.0);
    updateGap(gap, 0.5);
    expect(gap.size).toBe(0.4);
    expect(gap.rotationSpeed).toBe(2.0);
  });
});
