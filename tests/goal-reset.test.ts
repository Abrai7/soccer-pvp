import { describe, it, expect } from 'vitest';
import { resetAfterGoal, generateResetPosition, GoalResetContext } from '../src/server/goal-reset.js';
import { BallState, GameConfig, ActiveEffect, PowerUpSpawn } from '../src/shared/types.js';
import { DEFAULT_CONFIG } from '../src/shared/constants.js';
import { magnitude } from '../src/shared/vec2.js';

function createBall(overrides: Partial<BallState> = {}): BallState {
  return {
    position: { x: 0, y: 0 },
    velocity: { x: 100, y: -50 },
    radius: DEFAULT_CONFIG.ballRadius,
    frozen: false,
    accelerated: false,
    ownerId: 'player-0',
    ...overrides,
  };
}

function createContext(overrides: Partial<GoalResetContext> = {}): GoalResetContext {
  return {
    balls: [
      createBall({ ownerId: 'player-0', velocity: { x: 200, y: -100 } }),
      createBall({ ownerId: 'player-1', velocity: { x: -50, y: 80 } }),
    ],
    config: { ...DEFAULT_CONFIG },
    activeEffects: [],
    powerUps: [],
    scores: [0, 0],
    scoringPlayerIndex: 0,
    ...overrides,
  };
}

describe('resetAfterGoal', () => {
  describe('score increments correctly', () => {
    it('should increment player 0 score when player 0 scores', () => {
      const ctx = createContext({ scores: [2, 1], scoringPlayerIndex: 0 });
      resetAfterGoal(ctx);
      expect(ctx.scores[0]).toBe(3);
      expect(ctx.scores[1]).toBe(1);
    });

    it('should increment player 1 score when player 1 scores', () => {
      const ctx = createContext({ scores: [2, 1], scoringPlayerIndex: 1 });
      resetAfterGoal(ctx);
      expect(ctx.scores[0]).toBe(2);
      expect(ctx.scores[1]).toBe(2);
    });

    it('should increment from zero', () => {
      const ctx = createContext({ scores: [0, 0], scoringPlayerIndex: 0 });
      resetAfterGoal(ctx);
      expect(ctx.scores[0]).toBe(1);
    });
  });

  describe('ball positions are in valid range (20%-70% of arena radius)', () => {
    it('should place both balls within 20%-70% of arena radius', () => {
      const ctx = createContext();
      resetAfterGoal(ctx);

      const minDist = DEFAULT_CONFIG.arenaRadius * 0.2;
      const maxDist = DEFAULT_CONFIG.arenaRadius * 0.7;

      for (const ball of ctx.balls) {
        const dist = magnitude(ball.position);
        expect(dist).toBeGreaterThanOrEqual(minDist - 0.001); // floating point tolerance
        expect(dist).toBeLessThanOrEqual(maxDist + 0.001);
      }
    });

    it('should place balls in valid range with different arena sizes', () => {
      const config = { ...DEFAULT_CONFIG, arenaRadius: 800 };
      const ctx = createContext({ config });
      resetAfterGoal(ctx);

      const minDist = 800 * 0.2;
      const maxDist = 800 * 0.7;

      for (const ball of ctx.balls) {
        const dist = magnitude(ball.position);
        expect(dist).toBeGreaterThanOrEqual(minDist - 0.001);
        expect(dist).toBeLessThanOrEqual(maxDist + 0.001);
      }
    });
  });

  describe('balls are separated by at least 4 ball radii', () => {
    it('should ensure minimum separation between the two balls', () => {
      // Run multiple times due to randomness
      for (let i = 0; i < 20; i++) {
        const ctx = createContext();
        resetAfterGoal(ctx);

        const dx = ctx.balls[0].position.x - ctx.balls[1].position.x;
        const dy = ctx.balls[0].position.y - ctx.balls[1].position.y;
        const dist = Math.sqrt(dx * dx + dy * dy);

        expect(dist).toBeGreaterThanOrEqual(4 * DEFAULT_CONFIG.ballRadius - 0.001);
      }
    });
  });

  describe('velocities are zeroed', () => {
    it('should set both ball velocities to zero', () => {
      const ctx = createContext();
      ctx.balls[0].velocity = { x: 500, y: -300 };
      ctx.balls[1].velocity = { x: -200, y: 150 };

      resetAfterGoal(ctx);

      expect(ctx.balls[0].velocity).toEqual({ x: 0, y: 0 });
      expect(ctx.balls[1].velocity).toEqual({ x: 0, y: 0 });
    });
  });

  describe('active effects are cleared', () => {
    it('should clear all active effects', () => {
      const effects: ActiveEffect[] = [
        { type: 'freeze', targetPlayerId: 'player-1', sourcePlayerId: 'player-0', remainingTime: 2 },
        { type: 'accelerate', targetPlayerId: 'player-0', sourcePlayerId: 'player-0', remainingTime: 1.5 },
        { type: 'darken', targetPlayerId: 'player-0', sourcePlayerId: 'player-1', remainingTime: 3 },
      ];
      const ctx = createContext({ activeEffects: effects });

      resetAfterGoal(ctx);

      expect(ctx.activeEffects).toHaveLength(0);
    });

    it('should work when there are no active effects', () => {
      const ctx = createContext({ activeEffects: [] });
      resetAfterGoal(ctx);
      expect(ctx.activeEffects).toHaveLength(0);
    });
  });

  describe('power-up spawns are cleared/inactivated', () => {
    it('should clear all power-up spawns from the field', () => {
      const powerUps: PowerUpSpawn[] = [
        { id: 'pu-1', type: 'freeze', position: { x: 50, y: 50 }, active: true },
        { id: 'pu-2', type: 'accelerate', position: { x: -100, y: 30 }, active: true },
        { id: 'pu-3', type: 'darken', position: { x: 0, y: -80 }, active: false },
      ];
      const ctx = createContext({ powerUps });

      resetAfterGoal(ctx);

      expect(ctx.powerUps).toHaveLength(0);
    });

    it('should handle empty power-ups array', () => {
      const ctx = createContext({ powerUps: [] });
      resetAfterGoal(ctx);
      expect(ctx.powerUps).toHaveLength(0);
    });
  });

  describe('frozen and accelerated flags are cleared', () => {
    it('should clear frozen flag on both balls', () => {
      const ctx = createContext();
      ctx.balls[0].frozen = true;
      ctx.balls[1].frozen = true;

      resetAfterGoal(ctx);

      expect(ctx.balls[0].frozen).toBe(false);
      expect(ctx.balls[1].frozen).toBe(false);
    });

    it('should clear accelerated flag on both balls', () => {
      const ctx = createContext();
      ctx.balls[0].accelerated = true;
      ctx.balls[1].accelerated = true;

      resetAfterGoal(ctx);

      expect(ctx.balls[0].accelerated).toBe(false);
      expect(ctx.balls[1].accelerated).toBe(false);
    });

    it('should clear both flags when only one ball has them set', () => {
      const ctx = createContext();
      ctx.balls[0].frozen = true;
      ctx.balls[1].accelerated = true;

      resetAfterGoal(ctx);

      expect(ctx.balls[0].frozen).toBe(false);
      expect(ctx.balls[1].accelerated).toBe(false);
    });
  });

  describe('atomic clearing of effects and power-ups', () => {
    it('should clear both active effects and power-ups together', () => {
      const effects: ActiveEffect[] = [
        { type: 'freeze', targetPlayerId: 'player-1', sourcePlayerId: 'player-0', remainingTime: 2 },
      ];
      const powerUps: PowerUpSpawn[] = [
        { id: 'pu-1', type: 'accelerate', position: { x: 100, y: 0 }, active: true },
      ];
      const ctx = createContext({ activeEffects: effects, powerUps });

      resetAfterGoal(ctx);

      expect(ctx.activeEffects).toHaveLength(0);
      expect(ctx.powerUps).toHaveLength(0);
    });
  });
});

describe('generateResetPosition', () => {
  it('should generate positions within 20%-70% of arena radius', () => {
    const config = { ...DEFAULT_CONFIG };
    const minDist = config.arenaRadius * 0.2;
    const maxDist = config.arenaRadius * 0.7;

    for (let i = 0; i < 50; i++) {
      const pos = generateResetPosition(config);
      const dist = magnitude(pos);
      expect(dist).toBeGreaterThanOrEqual(minDist - 0.001);
      expect(dist).toBeLessThanOrEqual(maxDist + 0.001);
    }
  });

  it('should generate varying positions (not always the same)', () => {
    const config = { ...DEFAULT_CONFIG };
    const positions = Array.from({ length: 10 }, () => generateResetPosition(config));

    // At least some positions should differ
    const uniqueX = new Set(positions.map(p => Math.round(p.x)));
    expect(uniqueX.size).toBeGreaterThan(1);
  });
});
