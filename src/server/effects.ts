import { ActiveEffect, GameConfig, PowerQueue, PowerUpType, PowerActivationResult } from '../shared/types.js';
import { PowerQueueManager } from './queue.js';
import { PhysicsSimulation } from './physics.js';

/**
 * Manages power-up effect activation, duration tracking, and expiry.
 * Handles accelerate, freeze, and darken effects with proper stacking/reset behavior.
 */
export class EffectManager {
  private activeEffects: ActiveEffect[] = [];
  private queueManager: PowerQueueManager;

  constructor(queueManager: PowerQueueManager) {
    this.queueManager = queueManager;
  }

  /**
   * Activates the next power-up from the player's queue.
   * Dequeues from the player's queue, applies the effect, and tracks duration.
   * If the same effect type is already active on the same target, resets its duration.
   *
   * Returns { success: false, reason: 'empty_queue' } if the queue is empty.
   */
  activatePower(
    playerIndex: number,
    playerId: string,
    queues: [PowerQueue, PowerQueue],
    physics: PhysicsSimulation,
    config: GameConfig
  ): PowerActivationResult {
    const queue = queues[playerIndex];

    // Dequeue from player's queue
    const powerType = this.queueManager.dequeue(queue, config.maxQueueSize);
    if (powerType === null) {
      return { success: false, reason: 'empty_queue' };
    }

    const opponentIndex = playerIndex === 0 ? 1 : 0;
    const opponentId = queues[opponentIndex].playerId;

    // Determine effect target
    const targetPlayerId = powerType === 'accelerate' ? playerId : opponentId;
    const targetIndex = powerType === 'accelerate' ? playerIndex : opponentIndex;

    // Check if same type already active on same target — reset duration instead of stacking
    const existingEffect = this.activeEffects.find(
      e => e.type === powerType && e.targetPlayerId === targetPlayerId
    );

    if (existingEffect) {
      // Reset remaining time to full duration
      existingEffect.remainingTime = config.powerEffectDuration;
    } else {
      // Apply new effect
      switch (powerType) {
        case 'accelerate':
          physics.accelerateBall(playerIndex, config.accelerateMultiplier);
          break;
        case 'freeze':
          physics.freezeBall(opponentIndex);
          break;
        case 'darken':
          // Darken is handled client-side via activeEffects broadcast
          break;
      }

      // Track new active effect
      this.activeEffects.push({
        type: powerType,
        targetPlayerId,
        sourcePlayerId: playerId,
        remainingTime: config.powerEffectDuration,
      });
    }

    return { success: true, type: powerType };
  }

  /**
   * Updates all active effects by decrementing their remaining time.
   * Expires effects when remainingTime reaches 0 or below:
   * - freeze: unfreezes the target ball
   * - accelerate: clears the accelerated flag
   * - darken: just removes from active effects
   */
  updateEffects(dt: number, physics: PhysicsSimulation, queues: [PowerQueue, PowerQueue]): void {
    const expired: ActiveEffect[] = [];

    for (const effect of this.activeEffects) {
      effect.remainingTime -= dt;

      if (effect.remainingTime <= 0) {
        expired.push(effect);
      }
    }

    // Process expirations
    for (const effect of expired) {
      const targetIndex = this.getPlayerIndex(effect.targetPlayerId, queues);

      switch (effect.type) {
        case 'freeze':
          if (targetIndex !== -1) {
            physics.unfreezeBall(targetIndex);
          }
          break;
        case 'accelerate':
          if (targetIndex !== -1) {
            const balls = physics.getBallStates();
            balls[targetIndex].accelerated = false;
          }
          break;
        case 'darken':
          // Just remove from active effects (client handles rendering)
          break;
      }
    }

    // Remove expired effects
    this.activeEffects = this.activeEffects.filter(e => e.remainingTime > 0);
  }

  /**
   * Returns all currently active effects.
   */
  getActiveEffects(): ActiveEffect[] {
    return this.activeEffects;
  }

  /**
   * Immediately clears all active effects and reverses their physics changes.
   * Used during goal reset to atomically clear all effects.
   */
  clearAllEffects(physics: PhysicsSimulation, queues: [PowerQueue, PowerQueue]): void {
    for (const effect of this.activeEffects) {
      const targetIndex = this.getPlayerIndex(effect.targetPlayerId, queues);

      switch (effect.type) {
        case 'freeze':
          if (targetIndex !== -1) {
            physics.unfreezeBall(targetIndex);
          }
          break;
        case 'accelerate':
          if (targetIndex !== -1) {
            const balls = physics.getBallStates();
            balls[targetIndex].accelerated = false;
          }
          break;
        case 'darken':
          // Just remove from active effects
          break;
      }
    }

    this.activeEffects = [];
  }

  /**
   * Gets the player index (0 or 1) from a player ID by checking the queues.
   * Returns -1 if not found.
   */
  private getPlayerIndex(playerId: string, queues: [PowerQueue, PowerQueue]): number {
    if (queues[0].playerId === playerId) return 0;
    if (queues[1].playerId === playerId) return 1;
    return -1;
  }
}
