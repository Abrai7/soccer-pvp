import { describe, it, expect, beforeEach } from 'vitest';
import { ScoringSystem } from '../src/server/scoring';
import { BallState, GapState, GameConfig } from '../src/shared/types';
import { DEFAULT_CONFIG } from '../src/shared/constants';

const config: GameConfig = { ...DEFAULT_CONFIG };

function makeBall(x: number, y: number, ownerId: string): BallState {
  return {
    position: { x, y },
    velocity: { x: 0, y: 0 },
    radius: config.ballRadius,
    frozen: false,
    accelerated: false,
    ownerId,
  };
}

function makeGap(angle: number, size?: number): GapState {
  return {
    angle,
    size: size ?? config.gapSize,
    rotationSpeed: config.gapRotationSpeed,
  };
}

describe('ScoringSystem', () => {
  let scoring: ScoringSystem;

  beforeEach(() => {
    scoring = new ScoringSystem();
  });

  describe('getScores / incrementScore / reset', () => {
    it('starts with [0, 0]', () => {
      expect(scoring.getScores()).toEqual([0, 0]);
    });

    it('increments player 0 score', () => {
      scoring.incrementScore(0);
      expect(scoring.getScores()).toEqual([1, 0]);
    });

    it('increments player 1 score', () => {
      scoring.incrementScore(1);
      expect(scoring.getScores()).toEqual([0, 1]);
    });

    it('increments multiple times', () => {
      scoring.incrementScore(0);
      scoring.incrementScore(0);
      scoring.incrementScore(1);
      expect(scoring.getScores()).toEqual([2, 1]);
    });

    it('ignores invalid player index', () => {
      scoring.incrementScore(2);
      scoring.incrementScore(-1);
      expect(scoring.getScores()).toEqual([0, 0]);
    });

    it('reset sets scores back to [0, 0]', () => {
      scoring.incrementScore(0);
      scoring.incrementScore(1);
      scoring.reset();
      expect(scoring.getScores()).toEqual([0, 0]);
    });

    it('getScores returns a copy (not a reference)', () => {
      const scores = scoring.getScores();
      scores[0] = 99;
      expect(scoring.getScores()).toEqual([0, 0]);
    });
  });

  describe('checkGoal', () => {
    it('returns null when both balls are inside the arena', () => {
      const balls: [BallState, BallState] = [
        makeBall(0, 0, 'p1'),
        makeBall(50, 50, 'p2'),
      ];
      const gap = makeGap(0);
      expect(scoring.checkGoal(balls, gap, config)).toBeNull();
    });

    it('returns null when ball is at boundary but NOT in the gap', () => {
      // Place ball at the boundary at angle π (opposite from gap at 0)
      const maxDist = config.arenaRadius - config.ballRadius;
      const balls: [BallState, BallState] = [
        makeBall(-maxDist, 0, 'p1'), // angle = π
        makeBall(0, 0, 'p2'),
      ];
      const gap = makeGap(0); // gap centered at angle 0
      expect(scoring.checkGoal(balls, gap, config)).toBeNull();
    });

    it('detects goal when ball is at boundary and in the gap', () => {
      // Place ball at the boundary at angle 0, gap centered at 0
      const maxDist = config.arenaRadius - config.ballRadius;
      const balls: [BallState, BallState] = [
        makeBall(maxDist, 0, 'p1'), // angle = 0
        makeBall(0, 0, 'p2'),
      ];
      const gap = makeGap(0);
      const result = scoring.checkGoal(balls, gap, config);
      expect(result).not.toBeNull();
      expect(result!.scoringPlayerIndex).toBe(0);
      expect(result!.scoringPlayerId).toBe('p1');
      expect(result!.ballPosition).toEqual({ x: maxDist, y: 0 });
    });

    it('detects goal for player 1 ball', () => {
      const maxDist = config.arenaRadius - config.ballRadius;
      // Player 0 ball is inside, player 1 ball is at boundary in gap
      const balls: [BallState, BallState] = [
        makeBall(0, 0, 'p1'),
        makeBall(maxDist, 0, 'p2'), // angle = 0
      ];
      const gap = makeGap(0);
      const result = scoring.checkGoal(balls, gap, config);
      expect(result).not.toBeNull();
      expect(result!.scoringPlayerIndex).toBe(1);
      expect(result!.scoringPlayerId).toBe('p2');
    });

    it('handles gap at non-zero angle', () => {
      const maxDist = config.arenaRadius - config.ballRadius;
      const angle = Math.PI / 2; // gap at 90 degrees
      // Ball at top (angle = π/2)
      const balls: [BallState, BallState] = [
        makeBall(0, maxDist, 'p1'), // angle = π/2
        makeBall(0, 0, 'p2'),
      ];
      const gap = makeGap(angle);
      const result = scoring.checkGoal(balls, gap, config);
      expect(result).not.toBeNull();
      expect(result!.scoringPlayerIndex).toBe(0);
    });

    it('handles gap wrap-around at 0/2π boundary', () => {
      const maxDist = config.arenaRadius - config.ballRadius;
      // Gap centered near 0 such that it wraps: e.g., angle = 0.1 with size 0.4
      // gapStart = normalizeAngle(0.1 - 0.2) = normalizeAngle(-0.1) ≈ 2π - 0.1
      // gapEnd = normalizeAngle(0.1 + 0.2) = 0.3
      // Ball at angle ≈ 0 should be in the gap
      const gap = makeGap(0.1, 0.4);
      const balls: [BallState, BallState] = [
        makeBall(maxDist, 0, 'p1'), // angle = 0
        makeBall(0, 0, 'p2'),
      ];
      const result = scoring.checkGoal(balls, gap, config);
      expect(result).not.toBeNull();
      expect(result!.scoringPlayerIndex).toBe(0);
    });

    it('handles ball beyond the boundary (over-shot)', () => {
      // Ball position beyond arenaRadius - ballRadius
      const beyondDist = config.arenaRadius + 10;
      const balls: [BallState, BallState] = [
        makeBall(beyondDist, 0, 'p1'), // angle = 0, way beyond boundary
        makeBall(0, 0, 'p2'),
      ];
      const gap = makeGap(0);
      const result = scoring.checkGoal(balls, gap, config);
      expect(result).not.toBeNull();
      expect(result!.scoringPlayerIndex).toBe(0);
    });

    it('same-tick tie-breaking: lowest index wins', () => {
      const maxDist = config.arenaRadius - config.ballRadius;
      // Both balls at boundary in the gap (angle = 0)
      const balls: [BallState, BallState] = [
        makeBall(maxDist, 0, 'p1'),
        makeBall(maxDist, 0, 'p2'),
      ];
      const gap = makeGap(0);
      const result = scoring.checkGoal(balls, gap, config);
      expect(result).not.toBeNull();
      // Player 0 (lowest index) should score
      expect(result!.scoringPlayerIndex).toBe(0);
      expect(result!.scoringPlayerId).toBe('p1');
    });

    it('returns null when ball is at boundary just outside gap edge', () => {
      const maxDist = config.arenaRadius - config.ballRadius;
      // Gap centered at π, size 0.4 → gapStart ≈ π - 0.2, gapEnd ≈ π + 0.2
      // Place ball at angle = 0 (far from gap)
      const balls: [BallState, BallState] = [
        makeBall(maxDist, 0, 'p1'), // angle = 0
        makeBall(0, 0, 'p2'),
      ];
      const gap = makeGap(Math.PI);
      expect(scoring.checkGoal(balls, gap, config)).toBeNull();
    });

    it('detects goal at negative y (angle in third/fourth quadrant)', () => {
      const maxDist = config.arenaRadius - config.ballRadius;
      const angle = -Math.PI / 2; // 3π/2 normalized
      // Ball at bottom (angle = -π/2 → normalized = 3π/2)
      const balls: [BallState, BallState] = [
        makeBall(0, -maxDist, 'p1'), // angle = -π/2
        makeBall(0, 0, 'p2'),
      ];
      // Gap at 3π/2
      const gap = makeGap(3 * Math.PI / 2);
      const result = scoring.checkGoal(balls, gap, config);
      expect(result).not.toBeNull();
      expect(result!.scoringPlayerIndex).toBe(0);
    });

    it('includes a timestamp in the GoalEvent', () => {
      const maxDist = config.arenaRadius - config.ballRadius;
      const balls: [BallState, BallState] = [
        makeBall(maxDist, 0, 'p1'),
        makeBall(0, 0, 'p2'),
      ];
      const gap = makeGap(0);
      const before = Date.now();
      const result = scoring.checkGoal(balls, gap, config);
      const after = Date.now();
      expect(result).not.toBeNull();
      expect(result!.timestamp).toBeGreaterThanOrEqual(before);
      expect(result!.timestamp).toBeLessThanOrEqual(after);
    });
  });
});
