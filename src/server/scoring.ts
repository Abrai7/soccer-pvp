import { BallState, GapState, GameConfig, GoalEvent } from '../shared/types.js';
import { magnitude, normalizeAngle, isAngleInArc } from '../shared/vec2.js';

/**
 * Scoring system for the Soccer PvP game.
 * Detects goals (ball exiting through rotating gap) and manages score state.
 */
export class ScoringSystem {
  private scores: [number, number] = [0, 0];

  /**
   * Checks if any ball has exited through the rotating gap.
   * Iterates balls in index order — if both exit on the same tick,
   * the lowest index (processed first) wins (Req 3.9 tie-breaking).
   *
   * Returns a GoalEvent if a goal is detected, null otherwise.
   */
  checkGoal(
    balls: [BallState, BallState],
    gap: GapState,
    config: GameConfig
  ): GoalEvent | null {
    for (let i = 0; i < balls.length; i++) {
      const ball = balls[i];
      const dist = magnitude(ball.position);
      
      // Ball must be fully outside the arena (entire circumference past the boundary)
      // This means the ball's center must be beyond arenaRadius + ballRadius
      const exitThreshold = config.arenaRadius + ball.radius;
      if (dist < exitThreshold) continue;

      // Calculate ball's angle relative to arena center
      const ballAngle = Math.atan2(ball.position.y, ball.position.x);

      // Normalize angles to [0, 2π)
      const normalizedBallAngle = normalizeAngle(ballAngle);
      const gapStart = normalizeAngle(gap.angle - gap.size / 2);
      const gapEnd = normalizeAngle(gap.angle + gap.size / 2);

      // Check if ball angle is within gap arc
      if (isAngleInArc(normalizedBallAngle, gapStart, gapEnd)) {
        return {
          scoringPlayerIndex: i,
          scoringPlayerId: ball.ownerId,
          ballPosition: { ...ball.position },
          timestamp: Date.now(),
        };
      }
    }
    return null;
  }

  /**
   * Returns the current scores as a tuple [player0, player1].
   */
  getScores(): [number, number] {
    return [...this.scores] as [number, number];
  }

  /**
   * Increments the score for the given player index (0 or 1).
   */
  incrementScore(playerIndex: number): void {
    if (playerIndex === 0 || playerIndex === 1) {
      this.scores[playerIndex]++;
    }
  }

  /**
   * Resets both scores to zero.
   */
  reset(): void {
    this.scores = [0, 0];
  }
}
