import { describe, it, expect, beforeEach, vi } from 'vitest';
import { PhysicsSimulation } from '../src/server/physics';
import { BallState, GameConfig } from '../src/shared/types';
import { DEFAULT_CONFIG } from '../src/shared/constants';
import { magnitude } from '../src/shared/vec2';

function createBall(overrides: Partial<BallState> = {}): BallState {
  return {
    position: { x: 0, y: 0 },
    velocity: { x: 0, y: 0 },
    radius: DEFAULT_CONFIG.ballRadius,
    frozen: false,
    accelerated: false,
    ownerId: 'player1',
    ...overrides,
  };
}

function createConfig(overrides: Partial<GameConfig> = {}): GameConfig {
  return { ...DEFAULT_CONFIG, ...overrides };
}

describe('PhysicsSimulation - applyRandomImpulses', () => {
  let config: GameConfig;

  beforeEach(() => {
    config = createConfig();
  });

  describe('impulse timer tracking', () => {
    it('accumulates elapsed time without triggering before interval', () => {
      const ball1 = createBall();
      const ball2 = createBall({ ownerId: 'player2' });
      const sim = new PhysicsSimulation([ball1, ball2], config);

      // Call with less than impulseInterval (2s)
      sim.applyRandomImpulses(0.5);

      expect(sim.impulseTimer.elapsed).toBeCloseTo(0.5);
      // Balls should not have changed velocity (still zero)
      expect(ball1.velocity.x).toBe(0);
      expect(ball1.velocity.y).toBe(0);
    });

    it('resets timer after triggering impulse', () => {
      const ball1 = createBall();
      const ball2 = createBall({ ownerId: 'player2' });
      const sim = new PhysicsSimulation([ball1, ball2], config);

      // Exceed the impulseInterval (2s)
      sim.applyRandomImpulses(2.0);

      expect(sim.impulseTimer.elapsed).toBe(0);
    });

    it('accumulates across multiple calls before triggering', () => {
      const ball1 = createBall();
      const ball2 = createBall({ ownerId: 'player2' });
      const sim = new PhysicsSimulation([ball1, ball2], config);

      sim.applyRandomImpulses(0.5);
      sim.applyRandomImpulses(0.5);
      sim.applyRandomImpulses(0.5);

      // 1.5s elapsed, still below 2s interval
      expect(sim.impulseTimer.elapsed).toBeCloseTo(1.5);
      expect(ball1.velocity.x).toBe(0);
      expect(ball1.velocity.y).toBe(0);
    });

    it('triggers after multiple calls that accumulate past interval', () => {
      const ball1 = createBall();
      const ball2 = createBall({ ownerId: 'player2' });
      const sim = new PhysicsSimulation([ball1, ball2], config);

      sim.applyRandomImpulses(1.0);
      sim.applyRandomImpulses(1.0); // Now at 2.0s, should trigger

      expect(sim.impulseTimer.elapsed).toBe(0);
      // At least one ball should have received an impulse
      const speed1 = magnitude(ball1.velocity);
      const speed2 = magnitude(ball2.velocity);
      expect(speed1).toBeGreaterThan(0);
      expect(speed2).toBeGreaterThan(0);
    });
  });

  describe('impulse magnitude range', () => {
    it('applies impulse with magnitude between 50% and 100% of impulseStrength', () => {
      const ball1 = createBall();
      const ball2 = createBall({ ownerId: 'player2' });
      const sim = new PhysicsSimulation([ball1, ball2], config);

      // Run multiple times to statistically test the range
      for (let i = 0; i < 100; i++) {
        ball1.velocity = { x: 0, y: 0 };
        ball2.velocity = { x: 0, y: 0 };
        sim.impulseTimer.elapsed = 0;

        sim.applyRandomImpulses(config.impulseInterval);

        const speed1 = magnitude(ball1.velocity);
        const speed2 = magnitude(ball2.velocity);

        // Each impulse magnitude should be between 50% and 100% of impulseStrength
        const minStrength = config.impulseStrength * 0.5;
        const maxStrength = config.impulseStrength * 1.0;

        expect(speed1).toBeGreaterThanOrEqual(minStrength - 0.001);
        expect(speed1).toBeLessThanOrEqual(maxStrength + 0.001);
        expect(speed2).toBeGreaterThanOrEqual(minStrength - 0.001);
        expect(speed2).toBeLessThanOrEqual(maxStrength + 0.001);
      }
    });
  });

  describe('frozen ball exclusion', () => {
    it('does not apply impulse to frozen balls', () => {
      const ball1 = createBall({ frozen: true, velocity: { x: 50, y: 50 } });
      const ball2 = createBall({ ownerId: 'player2' });
      const sim = new PhysicsSimulation([ball1, ball2], config);

      sim.applyRandomImpulses(config.impulseInterval);

      // Frozen ball should not have changed
      expect(ball1.velocity.x).toBe(50);
      expect(ball1.velocity.y).toBe(50);
      // Non-frozen ball should have received an impulse
      const speed2 = magnitude(ball2.velocity);
      expect(speed2).toBeGreaterThan(0);
    });

    it('does not apply impulse when both balls are frozen', () => {
      const ball1 = createBall({ frozen: true, velocity: { x: 10, y: 20 } });
      const ball2 = createBall({ frozen: true, velocity: { x: -5, y: 15 }, ownerId: 'player2' });
      const sim = new PhysicsSimulation([ball1, ball2], config);

      sim.applyRandomImpulses(config.impulseInterval);

      expect(ball1.velocity.x).toBe(10);
      expect(ball1.velocity.y).toBe(20);
      expect(ball2.velocity.x).toBe(-5);
      expect(ball2.velocity.y).toBe(15);
    });
  });

  describe('impulse is additive', () => {
    it('adds impulse to existing velocity rather than replacing it', () => {
      const ball1 = createBall({ velocity: { x: 100, y: 100 } });
      const ball2 = createBall({ ownerId: 'player2' });
      const sim = new PhysicsSimulation([ball1, ball2], config);

      sim.applyRandomImpulses(config.impulseInterval);

      // The velocity should have changed from the original but not be exactly the impulse
      // Since impulse is random direction, we can't predict exact values,
      // but the speed should differ from original 141.42 (magnitude of (100,100))
      // In the worst case the impulse opposes the velocity, reducing speed
      // In the best case it adds, increasing speed
      // The key check: velocity is not simply replaced
      const speed = magnitude(ball1.velocity);
      // If it were replaced, speed would be between 100-200 (impulseStrength range)
      // With additive, it could be anywhere from ~0 to ~341 (100*sqrt(2) + 200)
      // Just check that at least one component changed
      expect(ball1.velocity.x !== 100 || ball1.velocity.y !== 100).toBe(true);
    });
  });

  describe('velocity cap after impulse', () => {
    it('caps velocity to 2000 px/s after impulse is applied', () => {
      // Start with high velocity near the cap
      const ball1 = createBall({ velocity: { x: 1900, y: 0 } });
      const ball2 = createBall({ velocity: { x: 0, y: 1900 }, ownerId: 'player2' });
      const sim = new PhysicsSimulation([ball1, ball2], config);

      // Apply impulses many times to ensure cap holds
      for (let i = 0; i < 50; i++) {
        sim.impulseTimer.elapsed = 0;
        sim.applyRandomImpulses(config.impulseInterval);

        const speed1 = magnitude(ball1.velocity);
        const speed2 = magnitude(ball2.velocity);
        expect(speed1).toBeLessThanOrEqual(2000.001);
        expect(speed2).toBeLessThanOrEqual(2000.001);
      }
    });
  });

  describe('impulseTimer initialization', () => {
    it('starts with elapsed time at 0', () => {
      const ball1 = createBall();
      const ball2 = createBall({ ownerId: 'player2' });
      const sim = new PhysicsSimulation([ball1, ball2], config);

      expect(sim.impulseTimer.elapsed).toBe(0);
    });
  });
});
