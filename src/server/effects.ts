import { ActiveEffect, GameConfig, GapState, PowerQueue, PowerUpType, PowerActivationResult } from '../shared/types.js';
import { PowerQueueManager } from './queue.js';
import { PhysicsSimulation } from './physics.js';

/**
 * Manages power-up effect activation, duration tracking, and expiry.
 * Handles freeze, darken, widen_gap, and block_gap effects.
 */
export class EffectManager {
  private activeEffects: ActiveEffect[] = [];
  private queueManager: PowerQueueManager;
  private originalGapSize: number = 0;
  private gapModified: boolean = false;
  private originalGapRotationSpeed: number = 0;
  private gapSpeedModified: boolean = false;

  constructor(queueManager: PowerQueueManager) {
    this.queueManager = queueManager;
  }

  /**
   * Activates the next power-up from the player's queue.
   */
  activatePower(
    playerIndex: number,
    playerId: string,
    queues: [PowerQueue, PowerQueue],
    physics: PhysicsSimulation,
    config: GameConfig,
    gap?: GapState
  ): PowerActivationResult {
    const queue = queues[playerIndex];

    const powerType = this.queueManager.dequeue(queue, config.maxQueueSize);
    if (powerType === null) {
      return { success: false, reason: 'empty_queue' };
    }

    const opponentIndex = playerIndex === 0 ? 1 : 0;
    const opponentId = queues[opponentIndex].playerId;

    // Determine effect target based on power type
    let targetPlayerId: string;
    const selfTargeted = ['widen_gap', 'block_gap', 'spin_gap', 'move_gap', 'steal_power'];
    const opponentTargeted = ['freeze', 'darken', 'reverse_queue', 'reverse_score', 'magnet'];
    if (selfTargeted.includes(powerType)) {
      targetPlayerId = playerId;
    } else {
      targetPlayerId = opponentId;
    }

    // --- Handle instant effects (no duration, apply immediately and return) ---
    if (powerType === 'reverse_queue') {
      // Reverse the opponent's queue order
      const oppQueue = queues[opponentIndex];
      const nonNull = oppQueue.slots.filter(s => s !== null);
      nonNull.reverse();
      oppQueue.slots = nonNull;
      while (oppQueue.slots.length < config.maxQueueSize) {
        oppQueue.slots.push(null);
      }
      return { success: true, type: powerType };
    }

    if (powerType === 'steal_power') {
      // Steal a random power from opponent's queue
      const oppQueue = queues[opponentIndex];
      const nonNullIndices = oppQueue.slots
        .map((s, i) => s !== null ? i : -1)
        .filter(i => i !== -1);
      if (nonNullIndices.length === 0) {
        // Opponent has no powers — still counts as used but no effect
        return { success: true, type: powerType };
      }
      const stealIdx = nonNullIndices[Math.floor(Math.random() * nonNullIndices.length)];
      const stolenType = oppQueue.slots[stealIdx]!;
      oppQueue.slots[stealIdx] = null;
      // Compact opponent queue
      oppQueue.slots = oppQueue.slots.filter(s => s !== null);
      while (oppQueue.slots.length < config.maxQueueSize) oppQueue.slots.push(null);
      // Add to player's queue
      this.queueManager.enqueue(queues[playerIndex], stolenType, config.maxQueueSize);
      return { success: true, type: powerType };
    }

    if (powerType === 'move_gap') {
      // Instantly move gap to a random angle
      if (gap) {
        gap.angle = Math.random() * 2 * Math.PI;
      }
      return { success: true, type: powerType };
    }

    // --- Handle duration-based effects ---
    // Check if same type already active — reset duration instead of stacking
    const existingEffect = this.activeEffects.find(
      e => e.type === powerType && e.targetPlayerId === targetPlayerId
    );

    // reverse_score lasts 10 seconds, everything else uses config duration
    const effectDuration = powerType === 'reverse_score' ? 10 : config.powerEffectDuration;

    if (existingEffect) {
      existingEffect.remainingTime = effectDuration;
    } else {
      // Apply new effect
      switch (powerType) {
        case 'freeze':
          physics.freezeBall(opponentIndex);
          break;
        case 'darken':
          // Handled client-side via activeEffects broadcast
          break;
        case 'widen_gap':
          if (gap) {
            if (!this.gapModified) {
              this.originalGapSize = gap.size;
              this.gapModified = true;
            }
            gap.size = this.originalGapSize * 2;
          }
          break;
        case 'block_gap':
          if (gap) {
            if (!this.gapModified) {
              this.originalGapSize = gap.size;
              this.gapModified = true;
            }
            gap.size = 0;
          }
          break;
      }

      this.activeEffects.push({
        type: powerType,
        targetPlayerId,
        sourcePlayerId: playerId,
        remainingTime: effectDuration,
      });
    }

    return { success: true, type: powerType };
  }

  /**
   * Updates all active effects by decrementing their remaining time.
   * Expires effects when remainingTime reaches 0 or below.
   */
  updateEffects(dt: number, physics: PhysicsSimulation, queues: [PowerQueue, PowerQueue], gap?: GapState): void {
    const expired: ActiveEffect[] = [];

    for (const effect of this.activeEffects) {
      effect.remainingTime -= dt;
      if (effect.remainingTime <= 0) {
        expired.push(effect);
      }
    }

    for (const effect of expired) {
      const targetIndex = this.getPlayerIndex(effect.targetPlayerId, queues);

      switch (effect.type) {
        case 'freeze':
          if (targetIndex !== -1) {
            physics.unfreezeBall(targetIndex);
          }
          break;
        case 'darken':
          break;
        case 'widen_gap':
          if (gap) {
            gap.size = this.originalGapSize;
            this.gapModified = false;
          }
          break;
        case 'block_gap':
          if (gap) {
            gap.size = this.originalGapSize;
            this.gapModified = false;
          }
          break;
        case 'spin_gap':
          if (gap) {
            gap.rotationSpeed = this.originalGapRotationSpeed;
            this.gapSpeedModified = false;
          }
          break;
        case 'reverse_score':
          // Just removing from activeEffects is enough
          break;
        case 'magnet':
          // Just removing from activeEffects is enough
          break;
      }
    }

    this.activeEffects = this.activeEffects.filter(e => e.remainingTime > 0);
  }

  /**
   * Returns whether the gap is currently blocked.
   */
  isGapBlocked(): boolean {
    return this.activeEffects.some(e => e.type === 'block_gap');
  }

  /**
   * Returns true if reverse_score is active (goals count for the opponent).
   */
  isReverseScoreActive(): boolean {
    return this.activeEffects.some(e => e.type === 'reverse_score');
  }

  /**
   * Returns true if magnet is active for the given player (pulls toward center).
   */
  isMagnetActive(playerId: string): boolean {
    return this.activeEffects.some(e => e.type === 'magnet' && e.targetPlayerId === playerId);
  }

  /**
   * Activates a power-up at a specific slot index (0, 1, or 2).
   * Removes that specific slot and applies its effect.
   */
  activatePowerAtSlot(
    playerIndex: number,
    playerId: string,
    slotIndex: number,
    queues: [PowerQueue, PowerQueue],
    physics: PhysicsSimulation,
    config: GameConfig,
    gap?: GapState
  ): PowerActivationResult {
    const queue = queues[playerIndex];

    // Check if the slot has a power-up
    if (slotIndex < 0 || slotIndex >= queue.slots.length || queue.slots[slotIndex] === null) {
      return { success: false, reason: 'empty_queue' };
    }

    const powerType = queue.slots[slotIndex]!;

    // Remove from slot, shift remaining left, null-pad
    queue.slots[slotIndex] = null;
    const nonNull = queue.slots.filter(s => s !== null);
    queue.slots = nonNull;
    while (queue.slots.length < config.maxQueueSize) {
      queue.slots.push(null);
    }

    // Apply the effect
    const opponentIndex = playerIndex === 0 ? 1 : 0;
    const opponentId = queues[opponentIndex].playerId;

    // --- Handle instant effects ---
    if (powerType === 'reverse_queue') {
      const oppQueue = queues[opponentIndex];
      const oppNonNull = oppQueue.slots.filter(s => s !== null);
      oppNonNull.reverse();
      oppQueue.slots = oppNonNull;
      while (oppQueue.slots.length < config.maxQueueSize) oppQueue.slots.push(null);
      return { success: true, type: powerType };
    }

    if (powerType === 'steal_power') {
      const oppQueue = queues[opponentIndex];
      const nonNullIndices = oppQueue.slots.map((s, i) => s !== null ? i : -1).filter(i => i !== -1);
      if (nonNullIndices.length > 0) {
        const stealIdx = nonNullIndices[Math.floor(Math.random() * nonNullIndices.length)];
        const stolenType = oppQueue.slots[stealIdx]!;
        oppQueue.slots[stealIdx] = null;
        oppQueue.slots = oppQueue.slots.filter(s => s !== null);
        while (oppQueue.slots.length < config.maxQueueSize) oppQueue.slots.push(null);
        this.queueManager.enqueue(queues[playerIndex], stolenType, config.maxQueueSize);
      }
      return { success: true, type: powerType };
    }

    if (powerType === 'move_gap') {
      if (gap) {
        gap.angle = Math.random() * 2 * Math.PI;
      }
      return { success: true, type: powerType };
    }

    // --- Duration-based effects ---
    let targetPlayerId: string;
    const selfTargeted = ['widen_gap', 'block_gap', 'spin_gap'];
    if (selfTargeted.includes(powerType)) {
      targetPlayerId = playerId;
    } else {
      targetPlayerId = opponentId;
    }

    const existingEffect = this.activeEffects.find(
      e => e.type === powerType && e.targetPlayerId === targetPlayerId
    );

    const effectDuration = powerType === 'reverse_score' ? 10 : config.powerEffectDuration;

    if (existingEffect) {
      existingEffect.remainingTime = effectDuration;
    } else {
      switch (powerType) {
        case 'freeze':
          physics.freezeBall(opponentIndex);
          break;
        case 'darken':
          break;
        case 'widen_gap':
          if (gap) {
            if (!this.gapModified) {
              this.originalGapSize = gap.size;
              this.gapModified = true;
            }
            gap.size = this.originalGapSize * 2;
          }
          break;
        case 'block_gap':
          if (gap) {
            if (!this.gapModified) {
              this.originalGapSize = gap.size;
              this.gapModified = true;
            }
            gap.size = 0;
          }
          break;
        case 'spin_gap':
          if (gap) {
            if (!this.gapSpeedModified) {
              this.originalGapRotationSpeed = gap.rotationSpeed;
              this.gapSpeedModified = true;
            }
            gap.rotationSpeed = this.originalGapRotationSpeed * 3;
          }
          break;
        case 'reverse_score':
          // Tracked via activeEffects — game engine checks for this
          break;
        case 'magnet':
          // Tracked via activeEffects — physics applies pull toward center for opponent
          break;
      }

      this.activeEffects.push({
        type: powerType,
        targetPlayerId,
        sourcePlayerId: playerId,
        remainingTime: effectDuration,
      });
    }

    return { success: true, type: powerType };
  }

  /**
   * Returns all currently active effects.
   */
  getActiveEffects(): ActiveEffect[] {
    return this.activeEffects;
  }

  /**
   * Immediately clears all active effects and reverses their changes.
   */
  clearAllEffects(physics: PhysicsSimulation, queues: [PowerQueue, PowerQueue], gap?: GapState): void {
    for (const effect of this.activeEffects) {
      const targetIndex = this.getPlayerIndex(effect.targetPlayerId, queues);

      switch (effect.type) {
        case 'freeze':
          if (targetIndex !== -1) {
            physics.unfreezeBall(targetIndex);
          }
          break;
        case 'darken':
          break;
        case 'widen_gap':
        case 'block_gap':
          if (gap) {
            gap.size = this.originalGapSize;
            this.gapModified = false;
          }
          break;
        case 'spin_gap':
          if (gap) {
            gap.rotationSpeed = this.originalGapRotationSpeed;
            this.gapSpeedModified = false;
          }
          break;
        case 'reverse_score':
        case 'magnet':
          break;
      }
    }

    this.activeEffects = [];
  }

  private getPlayerIndex(playerId: string, queues: [PowerQueue, PowerQueue]): number {
    if (queues[0].playerId === playerId) return 0;
    if (queues[1].playerId === playerId) return 1;
    return -1;
  }
}
