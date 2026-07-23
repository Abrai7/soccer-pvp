import { describe, it, expect, beforeEach } from 'vitest';
import { EffectManager } from '../src/server/effects';
import { PowerQueueManager } from '../src/server/queue';
import { PhysicsSimulation } from '../src/server/physics';
import { BallState, GameConfig, PowerQueue } from '../src/shared/types';
import { DEFAULT_CONFIG } from '../src/shared/constants';

function createBall(ownerId: string, overrides: Partial<BallState> = {}): BallState {
  return {
    position: { x: 0, y: 0 },
    velocity: { x: 100, y: 50 },
    radius: 15,
    frozen: false,
    accelerated: false,
    ownerId,
    ...overrides,
  };
}

function createTestSetup(config: GameConfig = DEFAULT_CONFIG) {
  const queueManager = new PowerQueueManager();
  const queue0 = queueManager.createQueue('player0', config.maxQueueSize);
  const queue1 = queueManager.createQueue('player1', config.maxQueueSize);
  const queues: [PowerQueue, PowerQueue] = [queue0, queue1];

  const ball0 = createBall('player0');
  const ball1 = createBall('player1');
  const balls: [BallState, BallState] = [ball0, ball1];

  const physics = new PhysicsSimulation(balls, config);
  const effectManager = new EffectManager(queueManager);

  return { queueManager, queues, balls, physics, effectManager, config };
}

describe('EffectManager', () => {
  describe('activatePower', () => {
    it('returns empty_queue error when queue is empty', () => {
      const { effectManager, queues, physics, config } = createTestSetup();

      const result = effectManager.activatePower(0, 'player0', queues, physics, config);

      expect(result).toEqual({ success: false, reason: 'empty_queue' });
    });

    it('does not modify game state on empty queue', () => {
      const { effectManager, queues, physics, config, balls } = createTestSetup();
      const originalVelocity = { ...balls[0].velocity };

      effectManager.activatePower(0, 'player0', queues, physics, config);

      expect(balls[0].velocity).toEqual(originalVelocity);
      expect(balls[0].frozen).toBe(false);
      expect(balls[1].frozen).toBe(false);
      expect(effectManager.getActiveEffects()).toEqual([]);
    });

    describe('accelerate', () => {
      it('multiplies player ball velocity by multiplier and sets accelerated flag', () => {
        const { effectManager, queueManager, queues, physics, config, balls } = createTestSetup();
        queueManager.enqueue(queues[0], 'accelerate', config.maxQueueSize);

        const result = effectManager.activatePower(0, 'player0', queues, physics, config);

        expect(result).toEqual({ success: true, type: 'accelerate' });
        expect(balls[0].velocity.x).toBe(200); // 100 * 2.0
        expect(balls[0].velocity.y).toBe(100); // 50 * 2.0
        expect(balls[0].accelerated).toBe(true);
      });

      it('adds active effect with full duration', () => {
        const { effectManager, queueManager, queues, physics, config } = createTestSetup();
        queueManager.enqueue(queues[0], 'accelerate', config.maxQueueSize);

        effectManager.activatePower(0, 'player0', queues, physics, config);

        const effects = effectManager.getActiveEffects();
        expect(effects).toHaveLength(1);
        expect(effects[0].type).toBe('accelerate');
        expect(effects[0].targetPlayerId).toBe('player0');
        expect(effects[0].sourcePlayerId).toBe('player0');
        expect(effects[0].remainingTime).toBe(config.powerEffectDuration);
      });
    });

    describe('freeze', () => {
      it('freezes opponent ball', () => {
        const { effectManager, queueManager, queues, physics, config, balls } = createTestSetup();
        queueManager.enqueue(queues[0], 'freeze', config.maxQueueSize);

        const result = effectManager.activatePower(0, 'player0', queues, physics, config);

        expect(result).toEqual({ success: true, type: 'freeze' });
        expect(balls[1].frozen).toBe(true);
      });

      it('targets the opponent (index 1 when player 0 activates)', () => {
        const { effectManager, queueManager, queues, physics, config } = createTestSetup();
        queueManager.enqueue(queues[0], 'freeze', config.maxQueueSize);

        effectManager.activatePower(0, 'player0', queues, physics, config);

        const effects = effectManager.getActiveEffects();
        expect(effects[0].targetPlayerId).toBe('player1');
        expect(effects[0].sourcePlayerId).toBe('player0');
      });

      it('targets the opponent (index 0 when player 1 activates)', () => {
        const { effectManager, queueManager, queues, physics, config, balls } = createTestSetup();
        queueManager.enqueue(queues[1], 'freeze', config.maxQueueSize);

        effectManager.activatePower(1, 'player1', queues, physics, config);

        expect(balls[0].frozen).toBe(true);
        const effects = effectManager.getActiveEffects();
        expect(effects[0].targetPlayerId).toBe('player0');
      });
    });

    describe('darken', () => {
      it('adds active effect for opponent without modifying physics', () => {
        const { effectManager, queueManager, queues, physics, config, balls } = createTestSetup();
        const originalBall0 = { ...balls[0] };
        const originalBall1 = { ...balls[1] };
        queueManager.enqueue(queues[0], 'darken', config.maxQueueSize);

        const result = effectManager.activatePower(0, 'player0', queues, physics, config);

        expect(result).toEqual({ success: true, type: 'darken' });
        // Physics state unchanged
        expect(balls[0].frozen).toBe(originalBall0.frozen);
        expect(balls[1].frozen).toBe(originalBall1.frozen);
        expect(balls[0].accelerated).toBe(originalBall0.accelerated);
      });

      it('targets the opponent for client rendering', () => {
        const { effectManager, queueManager, queues, physics, config } = createTestSetup();
        queueManager.enqueue(queues[0], 'darken', config.maxQueueSize);

        effectManager.activatePower(0, 'player0', queues, physics, config);

        const effects = effectManager.getActiveEffects();
        expect(effects[0].type).toBe('darken');
        expect(effects[0].targetPlayerId).toBe('player1');
      });
    });

    describe('duration reset on same type/same target', () => {
      it('resets duration instead of stacking when same freeze on same target', () => {
        const { effectManager, queueManager, queues, physics, config } = createTestSetup();
        queueManager.enqueue(queues[0], 'freeze', config.maxQueueSize);
        queueManager.enqueue(queues[0], 'freeze', config.maxQueueSize);

        // Activate first freeze
        effectManager.activatePower(0, 'player0', queues, physics, config);
        expect(effectManager.getActiveEffects()).toHaveLength(1);

        // Simulate some time passing
        effectManager.updateEffects(1.5, physics, queues);
        expect(effectManager.getActiveEffects()[0].remainingTime).toBeCloseTo(1.5);

        // Activate second freeze — should reset duration
        effectManager.activatePower(0, 'player0', queues, physics, config);
        const effects = effectManager.getActiveEffects();
        expect(effects).toHaveLength(1); // No stacking
        expect(effects[0].remainingTime).toBe(config.powerEffectDuration); // Reset to full
      });

      it('resets duration for same accelerate on same target', () => {
        const { effectManager, queueManager, queues, physics, config } = createTestSetup();
        queueManager.enqueue(queues[0], 'accelerate', config.maxQueueSize);
        queueManager.enqueue(queues[0], 'accelerate', config.maxQueueSize);

        effectManager.activatePower(0, 'player0', queues, physics, config);
        effectManager.updateEffects(2.0, physics, queues);

        effectManager.activatePower(0, 'player0', queues, physics, config);
        const effects = effectManager.getActiveEffects();
        expect(effects).toHaveLength(1);
        expect(effects[0].remainingTime).toBe(config.powerEffectDuration);
      });

      it('allows different types on same player to coexist', () => {
        const { effectManager, queueManager, queues, physics, config } = createTestSetup();
        queueManager.enqueue(queues[0], 'accelerate', config.maxQueueSize);
        queueManager.enqueue(queues[0], 'freeze', config.maxQueueSize);

        effectManager.activatePower(0, 'player0', queues, physics, config);
        effectManager.activatePower(0, 'player0', queues, physics, config);

        const effects = effectManager.getActiveEffects();
        expect(effects).toHaveLength(2);
        expect(effects[0].type).toBe('accelerate');
        expect(effects[1].type).toBe('freeze');
      });
    });

    it('removes power from queue after activation', () => {
      const { effectManager, queueManager, queues, physics, config } = createTestSetup();
      queueManager.enqueue(queues[0], 'accelerate', config.maxQueueSize);
      queueManager.enqueue(queues[0], 'freeze', config.maxQueueSize);

      effectManager.activatePower(0, 'player0', queues, physics, config);

      // First power was dequeued; only freeze remains
      expect(queues[0].slots).toEqual(['freeze', null, null]);
    });
  });

  describe('updateEffects', () => {
    it('decrements remaining time by dt', () => {
      const { effectManager, queueManager, queues, physics, config } = createTestSetup();
      queueManager.enqueue(queues[0], 'freeze', config.maxQueueSize);
      effectManager.activatePower(0, 'player0', queues, physics, config);

      effectManager.updateEffects(1.0, physics, queues);

      const effects = effectManager.getActiveEffects();
      expect(effects[0].remainingTime).toBeCloseTo(2.0); // 3.0 - 1.0
    });

    it('expires freeze effect and unfreezes ball when remainingTime <= 0', () => {
      const { effectManager, queueManager, queues, physics, config, balls } = createTestSetup();
      queueManager.enqueue(queues[0], 'freeze', config.maxQueueSize);
      effectManager.activatePower(0, 'player0', queues, physics, config);
      expect(balls[1].frozen).toBe(true);

      // Expire the effect
      effectManager.updateEffects(3.0, physics, queues);

      expect(balls[1].frozen).toBe(false);
      expect(effectManager.getActiveEffects()).toHaveLength(0);
    });

    it('expires accelerate effect and clears accelerated flag', () => {
      const { effectManager, queueManager, queues, physics, config, balls } = createTestSetup();
      queueManager.enqueue(queues[0], 'accelerate', config.maxQueueSize);
      effectManager.activatePower(0, 'player0', queues, physics, config);
      expect(balls[0].accelerated).toBe(true);

      // Expire the effect
      effectManager.updateEffects(3.0, physics, queues);

      expect(balls[0].accelerated).toBe(false);
      expect(effectManager.getActiveEffects()).toHaveLength(0);
    });

    it('expires darken effect by removing from active effects', () => {
      const { effectManager, queueManager, queues, physics, config } = createTestSetup();
      queueManager.enqueue(queues[0], 'darken', config.maxQueueSize);
      effectManager.activatePower(0, 'player0', queues, physics, config);
      expect(effectManager.getActiveEffects()).toHaveLength(1);

      // Expire the effect
      effectManager.updateEffects(3.0, physics, queues);

      expect(effectManager.getActiveEffects()).toHaveLength(0);
    });

    it('expires effect within ±1 tick tolerance', () => {
      const { effectManager, queueManager, queues, physics, config } = createTestSetup();
      queueManager.enqueue(queues[0], 'freeze', config.maxQueueSize);
      effectManager.activatePower(0, 'player0', queues, physics, config);

      const tickDt = 1 / config.tickRate; // 1/60

      // Advance time to just under the effect duration (leave 2 ticks worth)
      const advanceTime = config.powerEffectDuration - 2 * tickDt;
      effectManager.updateEffects(advanceTime, physics, queues);

      // Effect should still be active (within tolerance)
      expect(effectManager.getActiveEffects()).toHaveLength(1);
      expect(effectManager.getActiveEffects()[0].remainingTime).toBeGreaterThan(0);

      // Two more ticks should expire it (within ±1 tick tolerance)
      effectManager.updateEffects(tickDt, physics, queues);
      effectManager.updateEffects(tickDt, physics, queues);
      expect(effectManager.getActiveEffects()).toHaveLength(0);
    });

    it('handles multiple effects expiring at different times', () => {
      const { effectManager, queueManager, queues, physics, config, balls } = createTestSetup();
      queueManager.enqueue(queues[0], 'freeze', config.maxQueueSize);
      effectManager.activatePower(0, 'player0', queues, physics, config);

      // Advance 1 second, then add accelerate
      effectManager.updateEffects(1.0, physics, queues);
      queueManager.enqueue(queues[0], 'accelerate', config.maxQueueSize);
      effectManager.activatePower(0, 'player0', queues, physics, config);

      // After 2 more seconds: freeze should expire, accelerate still active
      effectManager.updateEffects(2.0, physics, queues);

      const effects = effectManager.getActiveEffects();
      expect(effects).toHaveLength(1);
      expect(effects[0].type).toBe('accelerate');
      expect(balls[1].frozen).toBe(false); // freeze expired
      expect(balls[0].accelerated).toBe(true); // accelerate still active
    });
  });

  describe('getActiveEffects', () => {
    it('returns empty array initially', () => {
      const { effectManager } = createTestSetup();
      expect(effectManager.getActiveEffects()).toEqual([]);
    });

    it('returns all currently active effects', () => {
      const { effectManager, queueManager, queues, physics, config } = createTestSetup();
      queueManager.enqueue(queues[0], 'freeze', config.maxQueueSize);
      queueManager.enqueue(queues[1], 'darken', config.maxQueueSize);

      effectManager.activatePower(0, 'player0', queues, physics, config);
      effectManager.activatePower(1, 'player1', queues, physics, config);

      const effects = effectManager.getActiveEffects();
      expect(effects).toHaveLength(2);
    });
  });

  describe('clearAllEffects', () => {
    it('removes all active effects', () => {
      const { effectManager, queueManager, queues, physics, config } = createTestSetup();
      queueManager.enqueue(queues[0], 'freeze', config.maxQueueSize);
      queueManager.enqueue(queues[0], 'accelerate', config.maxQueueSize);
      effectManager.activatePower(0, 'player0', queues, physics, config);
      effectManager.activatePower(0, 'player0', queues, physics, config);

      effectManager.clearAllEffects(physics, queues);

      expect(effectManager.getActiveEffects()).toEqual([]);
    });

    it('unfreezes frozen balls', () => {
      const { effectManager, queueManager, queues, physics, config, balls } = createTestSetup();
      queueManager.enqueue(queues[0], 'freeze', config.maxQueueSize);
      effectManager.activatePower(0, 'player0', queues, physics, config);
      expect(balls[1].frozen).toBe(true);

      effectManager.clearAllEffects(physics, queues);

      expect(balls[1].frozen).toBe(false);
    });

    it('clears accelerated flag', () => {
      const { effectManager, queueManager, queues, physics, config, balls } = createTestSetup();
      queueManager.enqueue(queues[0], 'accelerate', config.maxQueueSize);
      effectManager.activatePower(0, 'player0', queues, physics, config);
      expect(balls[0].accelerated).toBe(true);

      effectManager.clearAllEffects(physics, queues);

      expect(balls[0].accelerated).toBe(false);
    });

    it('handles multiple mixed effects', () => {
      const { effectManager, queueManager, queues, physics, config, balls } = createTestSetup();
      queueManager.enqueue(queues[0], 'freeze', config.maxQueueSize);
      queueManager.enqueue(queues[1], 'darken', config.maxQueueSize);
      queueManager.enqueue(queues[0], 'accelerate', config.maxQueueSize);

      effectManager.activatePower(0, 'player0', queues, physics, config);
      effectManager.activatePower(1, 'player1', queues, physics, config);
      effectManager.activatePower(0, 'player0', queues, physics, config);

      effectManager.clearAllEffects(physics, queues);

      expect(effectManager.getActiveEffects()).toEqual([]);
      expect(balls[0].frozen).toBe(false);
      expect(balls[1].frozen).toBe(false);
      expect(balls[0].accelerated).toBe(false);
      expect(balls[1].accelerated).toBe(false);
    });
  });
});
