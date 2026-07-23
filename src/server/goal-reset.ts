import { BallState, GameConfig, Vec2, ActiveEffect, PowerUpSpawn } from '../shared/types.js';
import { magnitude } from '../shared/vec2.js';

/**
 * Context required for the post-goal reset logic.
 */
export interface GoalResetContext {
  balls: [BallState, BallState];
  config: GameConfig;
  activeEffects: ActiveEffect[];
  powerUps: PowerUpSpawn[];
  scores: [number, number];
  scoringPlayerIndex: number;
}

/**
 * Generates a random position within the valid reset range:
 * between 20% and 70% of the arena radius from center.
 */
export function generateResetPosition(config: GameConfig): Vec2 {
  const minRadius = config.arenaRadius * 0.2;
  const maxRadius = config.arenaRadius * 0.7;

  // Random radius between min and max
  const r = minRadius + Math.random() * (maxRadius - minRadius);
  // Random angle
  const angle = Math.random() * 2 * Math.PI;

  return {
    x: Math.cos(angle) * r,
    y: Math.sin(angle) * r,
  };
}

/**
 * Performs the post-goal reset:
 * 1. Increments the scoring player's score
 * 2. Resets both balls to random positions (20%-70% of arena radius, 4+ ball radii apart)
 * 3. Sets velocity to zero on both balls
 * 4. Clears frozen and accelerated flags
 * 5. Clears all active effects
 * 6. Marks all power-ups as inactive (clears array)
 *
 * Requirements: 3.4, 3.5, 3.6, 3.7, 3.8
 */
export function resetAfterGoal(state: GoalResetContext): void {
  // 1. Increment the scoring player's score
  state.scores[state.scoringPlayerIndex] += 1;

  // 2. Reset both balls to valid random positions with minimum separation
  const minSeparation = 4 * state.config.ballRadius;
  let pos0 = generateResetPosition(state.config);
  let pos1 = generateResetPosition(state.config);

  // Re-generate positions until they have at least 4 ball radii separation
  let attempts = 0;
  while (distance(pos0, pos1) < minSeparation && attempts < 100) {
    pos1 = generateResetPosition(state.config);
    attempts++;
  }

  // Fallback: if we can't find separated positions, place them on opposite sides
  if (distance(pos0, pos1) < minSeparation) {
    const r = state.config.arenaRadius * 0.5;
    pos0 = { x: -r, y: 0 };
    pos1 = { x: r, y: 0 };
  }

  state.balls[0].position = pos0;
  state.balls[1].position = pos1;

  // 3. Set velocity to zero on both balls
  state.balls[0].velocity = { x: 0, y: 0 };
  state.balls[1].velocity = { x: 0, y: 0 };

  // 4. Clear frozen and accelerated flags on both balls
  state.balls[0].frozen = false;
  state.balls[0].accelerated = false;
  state.balls[1].frozen = false;
  state.balls[1].accelerated = false;

  // 5. Clear all active effects atomically with removing uncollected spawns
  // Both operations succeed together (atomic)
  state.activeEffects.length = 0;

  // 6. Mark all power-ups as inactive / clear the array
  state.powerUps.length = 0;
}

/** Euclidean distance between two 2D points. */
function distance(a: Vec2, b: Vec2): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}
