import { PowerQueue, PowerUpType } from '../shared/types.js';

/**
 * Manages per-player power-up queues with FIFO semantics.
 * Handles enqueue (with overflow discard), dequeue (with compaction),
 * and freeze/unfreeze for goal scoring pauses.
 */
export class PowerQueueManager {
  private frozen: boolean = false;

  /**
   * Creates a new power queue for a player with maxSize null-padded slots.
   */
  createQueue(playerId: string, maxSize: number): PowerQueue {
    const slots: (PowerUpType | null)[] = new Array(maxSize).fill(null);
    return { playerId, slots };
  }

  /**
   * Adds a power-up to the queue at the lowest-index null slot.
   * If the queue is full (all slots non-null), discards the oldest (index 0),
   * shifts remaining left, and places the new power-up at the end.
   *
   * No-op if frozen.
   */
  enqueue(queue: PowerQueue, type: PowerUpType, maxSize: number): void {
    if (this.frozen) return;

    const emptyIndex = queue.slots.indexOf(null);
    if (emptyIndex !== -1) {
      queue.slots[emptyIndex] = type;
    } else {
      // Queue full — FIFO discard: remove index 0, shift left, add at end
      queue.slots.shift();
      queue.slots.push(type);
    }
  }

  /**
   * Removes and returns the power-up at the lowest non-null index.
   * Shifts remaining powers toward index 0 and null-pads trailing slots.
   * Returns null if all slots are null or if frozen.
   */
  dequeue(queue: PowerQueue, maxSize: number): PowerUpType | null {
    if (this.frozen) return null;

    const firstPowerIndex = queue.slots.findIndex(s => s !== null);
    if (firstPowerIndex === -1) {
      return null;
    }

    const powerType = queue.slots[firstPowerIndex]!;
    queue.slots[firstPowerIndex] = null;

    // Compact: shift remaining powers left, null-pad
    queue.slots = queue.slots.filter(s => s !== null);
    while (queue.slots.length < maxSize) {
      queue.slots.push(null);
    }

    return powerType;
  }

  /**
   * Returns whether queue operations are currently frozen (during goal scoring).
   */
  isFrozen(): boolean {
    return this.frozen;
  }

  /**
   * Freezes queue operations. Enqueue and dequeue become no-ops while frozen.
   */
  freeze(): void {
    this.frozen = true;
  }

  /**
   * Unfreezes queue operations, allowing enqueue and dequeue to proceed.
   */
  unfreeze(): void {
    this.frozen = false;
  }
}
