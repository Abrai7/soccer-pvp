import { Vec2 } from './types.js';

/**
 * Returns the magnitude (length) of a 2D vector.
 * Result is always >= 0, and equals 0 iff both components are 0.
 */
export function magnitude(v: Vec2): number {
  return Math.sqrt(v.x * v.x + v.y * v.y);
}

/**
 * Returns a unit vector in the same direction as v.
 * If v is the zero vector, returns { x: 0, y: 0 }.
 */
export function normalize(v: Vec2): Vec2 {
  const mag = magnitude(v);
  if (mag === 0) return { x: 0, y: 0 };
  return { x: v.x / mag, y: v.y / mag };
}

/**
 * Returns the dot product of two vectors.
 */
export function dot(a: Vec2, b: Vec2): number {
  return a.x * b.x + a.y * b.y;
}

/**
 * Returns the component-wise sum of two vectors.
 */
export function add(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x + b.x, y: a.y + b.y };
}

/**
 * Returns the vector scaled by a scalar.
 */
export function scale(v: Vec2, s: number): Vec2 {
  return { x: v.x * s, y: v.y * s };
}

/**
 * Returns the component-wise difference (a - b).
 */
export function subtract(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x - b.x, y: a.y - b.y };
}

/**
 * Normalizes an angle to [0, 2π).
 * Postcondition: normalizeAngle(a) === normalizeAngle(a + 2πk) for any integer k.
 */
export function normalizeAngle(angle: number): number {
  const TWO_PI = 2 * Math.PI;
  let result = angle % TWO_PI;
  if (result < 0) result += TWO_PI;
  return result;
}

/**
 * Returns true if angle is within the arc from start to end (going clockwise).
 * All angles must be normalized to [0, 2π) before calling.
 * Correctly handles wrap-around at the 0/2π boundary.
 */
export function isAngleInArc(angle: number, start: number, end: number): boolean {
  if (start <= end) {
    return angle >= start && angle <= end;
  } else {
    // Arc wraps around 0
    return angle >= start || angle <= end;
  }
}
