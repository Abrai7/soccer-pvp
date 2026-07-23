import { describe, it, expect, beforeEach } from 'vitest';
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

describe('PhysicsSimulation', () => {
  let config: GameConfig;

  beforeEach(() => {
    config = createConfig();
  });

  describe('step - gravity', () => {
    it('applies gravity to y-velocity of non-frozen balls', () => {
      const ball1 = createBall({ velocity: { x: 0, y: 0 } });
      const ball2 = createBall({ velocity: { x: 0, y: 0 }, ownerId: 'player2' });
      const sim = new PhysicsSimulation([ball1, ball2], config);

      sim.step(1 / 60);

      // gravity = 400 px/s², dt = 1/60 → Δvy ≈ 6.67
      expect(ball1.velocity.y).toBeGreaterThan(0);
      expect(ball1.velocity.y).toBeCloseTo(400 * (1 / 60) * config.friction, 1);
    });

    it('does not apply gravity to frozen balls', () => {
      const ball1 = createBall({ frozen: true, velocity: { x: 10, y: 20 } });
      const ball2 = createBall({ ownerId: 'player2' });
      const sim = new PhysicsSimulation([ball1, ball2], config);

      sim.step(1 / 60);

      expect(ball1.velocity.x).toBe(10);
      expect(ball1.velocity.y).toBe(20);
      expect(ball1.position.x).toBe(0);
      expect(ball1.position.y).toBe(0);
    });
  });

  describe('step - friction', () => {
    it('applies friction multiplier to velocity components', () => {
      const ball1 = createBall({ velocity: { x: 100, y: 0 } });
      const ball2 = createBall({ ownerId: 'player2' });
      const sim = new PhysicsSimulation([ball1, ball2], config);

      sim.step(1 / 60);

      // After gravity + friction: vx *= friction
      // vx = 100 * 0.98 = 98 (after friction)
      // Then position updated with the post-friction velocity
      expect(ball1.velocity.x).toBeCloseTo(100 * config.friction, 1);
    });
  });

  describe('step - position update', () => {
    it('updates position by velocity * dt', () => {
      const ball1 = createBall({ velocity: { x: 60, y: 0 } });
      const ball2 = createBall({ ownerId: 'player2' });
      const sim = new PhysicsSimulation([ball1, ball2], config);
      const dt = 1 / 60;

      sim.step(dt);

      // After friction: vx = 60 * 0.98 = 58.8
      // position.x = 0 + 58.8 * dt = 58.8 / 60 ≈ 0.98
      const expectedVx = 60 * config.friction;
      expect(ball1.position.x).toBeCloseTo(expectedVx * dt, 4);
    });
  });

  describe('step - dt clamping', () => {
    it('clamps dt to 50ms maximum', () => {
      const ball1 = createBall({ velocity: { x: 100, y: 0 } });
      const ball2 = createBall({ ownerId: 'player2' });
      const sim = new PhysicsSimulation([ball1, ball2], config);

      // Pass 200ms — should be clamped to 50ms
      sim.step(0.2);

      // Position should reflect 50ms, not 200ms
      const expectedVx = 100 * config.friction;
      expect(ball1.position.x).toBeCloseTo(expectedVx * 0.05, 4);
    });

    it('does nothing for dt <= 0', () => {
      const ball1 = createBall({ velocity: { x: 100, y: 50 } });
      const ball2 = createBall({ ownerId: 'player2' });
      const sim = new PhysicsSimulation([ball1, ball2], config);

      sim.step(0);
      expect(ball1.velocity.x).toBe(100);
      expect(ball1.velocity.y).toBe(50);

      sim.step(-1);
      expect(ball1.velocity.x).toBe(100);
      expect(ball1.velocity.y).toBe(50);
    });
  });

  describe('step - wall collision', () => {
    it('reflects and repositions ball when it exceeds arena boundary', () => {
      // Place ball near the right edge, moving outward
      const maxDist = config.arenaRadius - config.ballRadius;
      const ball1 = createBall({
        position: { x: maxDist + 10, y: 0 },
        velocity: { x: 200, y: 0 },
      });
      const ball2 = createBall({ ownerId: 'player2' });
      const sim = new PhysicsSimulation([ball1, ball2], config);

      sim.step(1 / 60);

      // Ball should be pushed back inside
      const dist = magnitude(ball1.position);
      expect(dist).toBeLessThanOrEqual(maxDist + 0.001);
    });

    it('ball stays within arena during normal motion', () => {
      const ball1 = createBall({
        position: { x: 100, y: 100 },
        velocity: { x: 300, y: -200 },
      });
      const ball2 = createBall({ ownerId: 'player2' });
      const sim = new PhysicsSimulation([ball1, ball2], config);

      // Simulate many steps
      for (let i = 0; i < 600; i++) {
        sim.step(1 / 60);
      }

      const maxDist = config.arenaRadius - config.ballRadius;
      expect(magnitude(ball1.position)).toBeLessThanOrEqual(maxDist + 0.001);
      expect(magnitude(ball2.position)).toBeLessThanOrEqual(maxDist + 0.001);
    });

    it('applies restitution on wall bounce', () => {
      const maxDist = config.arenaRadius - config.ballRadius;
      const ball1 = createBall({
        position: { x: maxDist + 5, y: 0 },
        velocity: { x: 500, y: 0 },
      });
      const ball2 = createBall({ ownerId: 'player2' });
      const sim = new PhysicsSimulation([ball1, ball2], config);

      sim.step(1 / 60);

      // After reflection + restitution, speed should be reduced
      const speed = magnitude(ball1.velocity);
      // Original outward speed was 500, after reflection and restitution should be less
      expect(speed).toBeLessThan(500);
    });
  });

  describe('step - velocity cap', () => {
    it('caps velocity magnitude to 2000 px/s', () => {
      const ball1 = createBall({ velocity: { x: 3000, y: 4000 } });
      const ball2 = createBall({ ownerId: 'player2' });
      const sim = new PhysicsSimulation([ball1, ball2], config);

      sim.step(1 / 60);

      const speed = magnitude(ball1.velocity);
      expect(speed).toBeLessThanOrEqual(2000.001);
    });
  });

  describe('step - NaN/Infinity reset', () => {
    it('resets ball to center if position becomes NaN', () => {
      const ball1 = createBall({
        position: { x: NaN, y: 100 },
        velocity: { x: 100, y: 0 },
      });
      const ball2 = createBall({ ownerId: 'player2' });
      const sim = new PhysicsSimulation([ball1, ball2], config);

      sim.step(1 / 60);

      expect(ball1.position.x).toBe(0);
      expect(ball1.position.y).toBe(0);
      expect(ball1.velocity.x).toBe(0);
      expect(ball1.velocity.y).toBe(0);
    });

    it('resets ball to center if velocity becomes Infinity', () => {
      const ball1 = createBall({
        position: { x: 100, y: 0 },
        velocity: { x: Infinity, y: 0 },
      });
      const ball2 = createBall({ ownerId: 'player2' });
      const sim = new PhysicsSimulation([ball1, ball2], config);

      sim.step(1 / 60);

      expect(ball1.position.x).toBe(0);
      expect(ball1.position.y).toBe(0);
      expect(ball1.velocity.x).toBe(0);
      expect(ball1.velocity.y).toBe(0);
    });
  });

  describe('step - frozen ball immobility', () => {
    it('does not modify frozen ball position or velocity', () => {
      const ball1 = createBall({
        position: { x: 50, y: 75 },
        velocity: { x: 200, y: -100 },
        frozen: true,
      });
      const ball2 = createBall({ ownerId: 'player2' });
      const sim = new PhysicsSimulation([ball1, ball2], config);

      sim.step(1 / 60);

      expect(ball1.position.x).toBe(50);
      expect(ball1.position.y).toBe(75);
      expect(ball1.velocity.x).toBe(200);
      expect(ball1.velocity.y).toBe(-100);
    });
  });

  describe('applyImpulse', () => {
    it('adds impulse to ball velocity', () => {
      const ball1 = createBall({ velocity: { x: 10, y: 20 } });
      const ball2 = createBall({ ownerId: 'player2' });
      const sim = new PhysicsSimulation([ball1, ball2], config);

      sim.applyImpulse(0, { x: 50, y: -30 });

      expect(ball1.velocity.x).toBe(60);
      expect(ball1.velocity.y).toBe(-10);
    });

    it('does not apply impulse to frozen balls', () => {
      const ball1 = createBall({ velocity: { x: 10, y: 20 }, frozen: true });
      const ball2 = createBall({ ownerId: 'player2' });
      const sim = new PhysicsSimulation([ball1, ball2], config);

      sim.applyImpulse(0, { x: 50, y: -30 });

      expect(ball1.velocity.x).toBe(10);
      expect(ball1.velocity.y).toBe(20);
    });

    it('caps velocity after impulse', () => {
      const ball1 = createBall({ velocity: { x: 1500, y: 1500 } });
      const ball2 = createBall({ ownerId: 'player2' });
      const sim = new PhysicsSimulation([ball1, ball2], config);

      sim.applyImpulse(0, { x: 1000, y: 1000 });

      const speed = magnitude(ball1.velocity);
      expect(speed).toBeLessThanOrEqual(2000.001);
    });
  });

  describe('freezeBall / unfreezeBall', () => {
    it('freezes a ball', () => {
      const ball1 = createBall();
      const ball2 = createBall({ ownerId: 'player2' });
      const sim = new PhysicsSimulation([ball1, ball2], config);

      sim.freezeBall(0);
      expect(ball1.frozen).toBe(true);
    });

    it('unfreezes a ball', () => {
      const ball1 = createBall({ frozen: true });
      const ball2 = createBall({ ownerId: 'player2' });
      const sim = new PhysicsSimulation([ball1, ball2], config);

      sim.unfreezeBall(0);
      expect(ball1.frozen).toBe(false);
    });
  });

  describe('accelerateBall', () => {
    it('multiplies ball velocity by multiplier', () => {
      const ball1 = createBall({ velocity: { x: 100, y: 50 } });
      const ball2 = createBall({ ownerId: 'player2' });
      const sim = new PhysicsSimulation([ball1, ball2], config);

      sim.accelerateBall(0, 2.0);

      expect(ball1.velocity.x).toBe(200);
      expect(ball1.velocity.y).toBe(100);
      expect(ball1.accelerated).toBe(true);
    });

    it('caps velocity after acceleration', () => {
      const ball1 = createBall({ velocity: { x: 1500, y: 0 } });
      const ball2 = createBall({ ownerId: 'player2' });
      const sim = new PhysicsSimulation([ball1, ball2], config);

      sim.accelerateBall(0, 2.0);

      const speed = magnitude(ball1.velocity);
      expect(speed).toBeLessThanOrEqual(2000.001);
    });
  });

  describe('resetBalls', () => {
    it('resets both balls to center with zero velocity', () => {
      const ball1 = createBall({
        position: { x: 100, y: 200 },
        velocity: { x: 300, y: -100 },
        frozen: true,
        accelerated: true,
      });
      const ball2 = createBall({
        position: { x: -50, y: 75 },
        velocity: { x: -200, y: 50 },
        frozen: true,
        accelerated: true,
        ownerId: 'player2',
      });
      const sim = new PhysicsSimulation([ball1, ball2], config);

      sim.resetBalls();

      for (const ball of [ball1, ball2]) {
        expect(ball.position.x).toBe(0);
        expect(ball.position.y).toBe(0);
        expect(ball.velocity.x).toBe(0);
        expect(ball.velocity.y).toBe(0);
        expect(ball.frozen).toBe(false);
        expect(ball.accelerated).toBe(false);
      }
    });
  });

  describe('post-tick verification', () => {
    it('repositions ball inside boundary if somehow outside after step', () => {
      // Use a ball near the edge with high velocity directed inward,
      // but manually verify that after many steps the ball never escapes
      const ball1 = createBall({
        position: { x: 350, y: 0 },
        velocity: { x: 1000, y: 1000 },
      });
      const ball2 = createBall({ ownerId: 'player2' });
      const sim = new PhysicsSimulation([ball1, ball2], config);

      for (let i = 0; i < 1000; i++) {
        sim.step(1 / 60);
        const maxDist = config.arenaRadius - config.ballRadius;
        expect(magnitude(ball1.position)).toBeLessThanOrEqual(maxDist + 0.001);
        expect(magnitude(ball2.position)).toBeLessThanOrEqual(maxDist + 0.001);
      }
    });
  });
});
