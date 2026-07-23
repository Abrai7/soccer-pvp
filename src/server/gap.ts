import { GapState } from '../shared/types.js';
import { normalizeAngle } from '../shared/vec2.js';

/**
 * Updates the gap rotation by advancing the angle proportional to elapsed time.
 *
 * Postconditions:
 * - gap.angle is in range [0, 2π)
 * - Gap has moved proportionally to elapsed time
 */
export function updateGap(gap: GapState, dt: number): void {
  gap.angle += gap.rotationSpeed * dt;
  gap.angle = normalizeAngle(gap.angle);
}
