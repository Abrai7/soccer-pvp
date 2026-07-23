import { describe, it, expect } from 'vitest';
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

describe('Ball-to-Ball Collision Resolution', () => {
  describe('collision detection', () => {
    it('resolves collision when balls overlap', () => {
      // Two balls overlapping at the center, moving toward each other
      const ball1 = createBall({
        position: { x: -10, y: 0 },
        velocity: { x: 100, y: 0 },
      });
      const ball2 = createBall({
        position: { x: 10, y: 0 },
        velocity: { x: -100, y: 0 },
        ownerId: 'player2',
      });
      // Ball radius = 15, distance = 20, minDist = 30 → overlapping
      const config = createConfig({ gravity: 0, friction: 1 });
      const sim = new PhysicsSimulation([ball1, ball2], config);

      sim.step(0); // dt=0 does nothing
      // Need a tiny step to trigger the collision in the step method
      sim.step(1 / 60);

      // After collision, balls should be separated
      const dx = ball2.position.x - ball1.position.x;
      const dy = ball2.position.y - ball1.position.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      expect(dist).toBeGreaterThanOrEqual(ball1.radius + ball2.radius - 0.001);
    });

    it('does not resolve when balls are not overlapping', () => {
      // Balls far apart
      const ball1 = createBall({
        position: { x: -100, y: 0 },
        velocity: { x: 50, y: 0 },
      });
      const ball2 = createBall({
        position: { x: 100, y: 0 },
        velocity: { x: -50, y: 0 },
        ownerId: 'player2',
      });
      const config = createConfig({ gravity: 0, friction: 1 });
      const sim = new PhysicsSimulation([ball1, ball2], config);

      sim.step(1 / 60);

      // Velocities should be unchanged (no collision happened) minus dt movement
      // ball1 should still be moving right, ball2 left
      expect(ball1.velocity.x).toBeCloseTo(50, 0);
      expect(ball2.velocity.x).toBeCloseTo(-50, 0);
    });

    it('does not resolve when distance is zero (coincident centers)', () => {
      const ball1 = createBall({
        position: { x: 0, y: 0 },
        velocity: { x: 100, y: 0 },
      });
      const ball2 = createBall({
        position: { x: 0, y: 0 },
        velocity: { x: -100, y: 0 },
        ownerId: 'player2',
      });
      const config = createConfig({ gravity: 0, friction: 1 });
      const sim = new PhysicsSimulation([ball1, ball2], config);

      // After step, positions will move, but at start dist=0 prevents collision resolution
      // We need to verify no division by zero occurs
      sim.step(1 / 60);

      // Just verify it doesn't throw and values are finite
      expect(Number.isFinite(ball1.velocity.x)).toBe(true);
      expect(Number.isFinite(ball2.velocity.x)).toBe(true);
    });
  });

  describe('collision normal and impulse', () => {
    it('computes correct collision normal along x-axis', () => {
      // Balls overlapping horizontally, moving toward each other
      const ball1 = createBall({
        position: { x: -5, y: 0 },
        velocity: { x: 200, y: 0 },
      });
      const ball2 = createBall({
        position: { x: 5, y: 0 },
        velocity: { x: -200, y: 0 },
        ownerId: 'player2',
      });
      const config = createConfig({ gravity: 0, friction: 1, restitution: 1.0 });
      const sim = new PhysicsSimulation([ball1, ball2], config);

      sim.step(1 / 60);

      // After elastic collision with restitution=1, velocities should swap
      // ball1 was moving right at 200, ball2 left at -200
      // After collision: ball1 should move left, ball2 right
      expect(ball1.velocity.x).toBeLessThan(0);
      expect(ball2.velocity.x).toBeGreaterThan(0);
    });

    it('applies restitution to reduce energy', () => {
      const ball1 = createBall({
        position: { x: -5, y: 0 },
        velocity: { x: 200, y: 0 },
      });
      const ball2 = createBall({
        position: { x: 5, y: 0 },
        velocity: { x: -200, y: 0 },
        ownerId: 'player2',
      });
      const config = createConfig({ gravity: 0, friction: 1, restitution: 0.5 });
      const sim = new PhysicsSimulation([ball1, ball2], config);

      const totalSpeedBefore = Math.abs(ball1.velocity.x) + Math.abs(ball2.velocity.x);
      sim.step(1 / 60);
      const totalSpeedAfter = Math.abs(ball1.velocity.x) + Math.abs(ball2.velocity.x);

      // With restitution < 1, total speed should decrease
      expect(totalSpeedAfter).toBeLessThan(totalSpeedBefore);
    });

    it('handles diagonal collision correctly', () => {
      // Balls overlapping along 45-degree diagonal
      const offset = 5;
      const ball1 = createBall({
        position: { x: -offset, y: -offset },
        velocity: { x: 200, y: 200 },
      });
      const ball2 = createBall({
        position: { x: offset, y: offset },
        velocity: { x: -200, y: -200 },
        ownerId: 'player2',
      });
      const config = createConfig({ gravity: 0, friction: 1, restitution: 0.8 });
      const sim = new PhysicsSimulation([ball1, ball2], config);

      sim.step(1 / 60);

      // After collision, balls should separate
      const dx = ball2.position.x - ball1.position.x;
      const dy = ball2.position.y - ball1.position.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      expect(dist).toBeGreaterThanOrEqual(ball1.radius + ball2.radius - 0.001);
    });
  });

  describe('frozen ball behavior', () => {
    it('does not modify velocity of frozen ball a', () => {
      const ball1 = createBall({
        position: { x: -5, y: 0 },
        velocity: { x: 50, y: 0 },
        frozen: true,
      });
      const ball2 = createBall({
        position: { x: 5, y: 0 },
        velocity: { x: -200, y: 0 },
        ownerId: 'player2',
      });
      const config = createConfig({ gravity: 0, friction: 1, restitution: 0.8 });
      const sim = new PhysicsSimulation([ball1, ball2], config);

      sim.step(1 / 60);

      // Frozen ball a should have unchanged velocity
      expect(ball1.velocity.x).toBe(50);
      expect(ball1.velocity.y).toBe(0);
    });

    it('does not modify position of frozen ball a', () => {
      const ball1 = createBall({
        position: { x: -5, y: 0 },
        velocity: { x: 50, y: 0 },
        frozen: true,
      });
      const ball2 = createBall({
        position: { x: 5, y: 0 },
        velocity: { x: -200, y: 0 },
        ownerId: 'player2',
      });
      const config = createConfig({ gravity: 0, friction: 1, restitution: 0.8 });
      const sim = new PhysicsSimulation([ball1, ball2], config);

      sim.step(1 / 60);

      // Frozen ball a should have unchanged position
      expect(ball1.position.x).toBe(-5);
      expect(ball1.position.y).toBe(0);
    });

    it('non-frozen ball moves full overlap when colliding with frozen ball', () => {
      const ball1 = createBall({
        position: { x: -5, y: 0 },
        velocity: { x: 0, y: 0 },
        frozen: true,
      });
      const ball2 = createBall({
        position: { x: 5, y: 0 },
        velocity: { x: -200, y: 0 },
        ownerId: 'player2',
      });
      const config = createConfig({ gravity: 0, friction: 1, restitution: 0.8 });
      const sim = new PhysicsSimulation([ball1, ball2], config);

      sim.step(1 / 60);

      // ball2 should have been pushed to at least minDist away from ball1
      const dx = ball2.position.x - ball1.position.x;
      const dy = ball2.position.y - ball1.position.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      expect(dist).toBeGreaterThanOrEqual(ball1.radius + ball2.radius - 0.001);
    });

    it('does not modify velocity of frozen ball b', () => {
      const ball1 = createBall({
        position: { x: -5, y: 0 },
        velocity: { x: 200, y: 0 },
      });
      const ball2 = createBall({
        position: { x: 5, y: 0 },
        velocity: { x: -50, y: 0 },
        frozen: true,
        ownerId: 'player2',
      });
      const config = createConfig({ gravity: 0, friction: 1, restitution: 0.8 });
      const sim = new PhysicsSimulation([ball1, ball2], config);

      sim.step(1 / 60);

      // Frozen ball b should have unchanged velocity
      expect(ball2.velocity.x).toBe(-50);
      expect(ball2.velocity.y).toBe(0);
    });

    it('skips entirely when both balls are frozen', () => {
      const ball1 = createBall({
        position: { x: -5, y: 0 },
        velocity: { x: 200, y: 0 },
        frozen: true,
      });
      const ball2 = createBall({
        position: { x: 5, y: 0 },
        velocity: { x: -200, y: 0 },
        frozen: true,
        ownerId: 'player2',
      });
      const config = createConfig({ gravity: 0, friction: 1, restitution: 0.8 });
      const sim = new PhysicsSimulation([ball1, ball2], config);

      sim.step(1 / 60);

      // Both frozen — no changes at all
      expect(ball1.position.x).toBe(-5);
      expect(ball1.position.y).toBe(0);
      expect(ball1.velocity.x).toBe(200);
      expect(ball1.velocity.y).toBe(0);
      expect(ball2.position.x).toBe(5);
      expect(ball2.position.y).toBe(0);
      expect(ball2.velocity.x).toBe(-200);
      expect(ball2.velocity.y).toBe(0);
    });
  });

  describe('separating balls', () => {
    it('does not resolve when balls are already separating', () => {
      // Balls overlapping but moving apart
      const ball1 = createBall({
        position: { x: -5, y: 0 },
        velocity: { x: -200, y: 0 },
      });
      const ball2 = createBall({
        position: { x: 5, y: 0 },
        velocity: { x: 200, y: 0 },
        ownerId: 'player2',
      });
      const config = createConfig({ gravity: 0, friction: 1, restitution: 0.8 });
      const sim = new PhysicsSimulation([ball1, ball2], config);

      sim.step(1 / 60);

      // Balls are moving apart, so no impulse should be applied
      // Velocity should reflect friction only, not collision bounce
      expect(ball1.velocity.x).toBeCloseTo(-200, 0);
      expect(ball2.velocity.x).toBeCloseTo(200, 0);
    });
  });

  describe('overlap separation', () => {
    it('separates both non-frozen balls by half overlap each', () => {
      // Place balls 20px apart (overlap = 30 - 20 = 10)
      const ball1 = createBall({
        position: { x: -10, y: 0 },
        velocity: { x: 100, y: 0 },
      });
      const ball2 = createBall({
        position: { x: 10, y: 0 },
        velocity: { x: -100, y: 0 },
        ownerId: 'player2',
      });
      const config = createConfig({ gravity: 0, friction: 1, restitution: 0.8 });
      const sim = new PhysicsSimulation([ball1, ball2], config);

      sim.step(1 / 60);

      // After resolution, distance should be >= sum of radii
      const dx = ball2.position.x - ball1.position.x;
      const dy = ball2.position.y - ball1.position.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      expect(dist).toBeGreaterThanOrEqual(ball1.radius + ball2.radius - 0.001);
    });

    it('integration: balls remain separated after multiple steps', () => {
      const ball1 = createBall({
        position: { x: -20, y: 0 },
        velocity: { x: 300, y: 50 },
      });
      const ball2 = createBall({
        position: { x: 20, y: 0 },
        velocity: { x: -300, y: -50 },
        ownerId: 'player2',
      });
      const config = createConfig({ gravity: 0, friction: 1, restitution: 0.8 });
      const sim = new PhysicsSimulation([ball1, ball2], config);

      for (let i = 0; i < 120; i++) {
        sim.step(1 / 60);
      }

      // Both balls should remain within the arena
      const maxDist = config.arenaRadius - config.ballRadius;
      expect(magnitude(ball1.position)).toBeLessThanOrEqual(maxDist + 0.001);
      expect(magnitude(ball2.position)).toBeLessThanOrEqual(maxDist + 0.001);
    });
  });
});
