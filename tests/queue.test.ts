import { describe, it, expect, beforeEach } from 'vitest';
import { PowerQueueManager } from '../src/server/queue';
import { PowerQueue, PowerUpType } from '../src/shared/types';

describe('PowerQueueManager', () => {
  let manager: PowerQueueManager;
  const maxSize = 3;

  beforeEach(() => {
    manager = new PowerQueueManager();
  });

  describe('createQueue', () => {
    it('creates a queue with all null slots', () => {
      const queue = manager.createQueue('player1', maxSize);
      expect(queue.playerId).toBe('player1');
      expect(queue.slots).toEqual([null, null, null]);
      expect(queue.slots).toHaveLength(maxSize);
    });

    it('creates a queue with correct size for different maxSize', () => {
      const queue = manager.createQueue('player1', 5);
      expect(queue.slots).toHaveLength(5);
      expect(queue.slots.every(s => s === null)).toBe(true);
    });
  });

  describe('enqueue', () => {
    it('places power-up in lowest null slot (index 0 when empty)', () => {
      const queue = manager.createQueue('player1', maxSize);
      manager.enqueue(queue, 'accelerate', maxSize);
      expect(queue.slots).toEqual(['accelerate', null, null]);
    });

    it('places power-up in lowest null slot (index 1 when first occupied)', () => {
      const queue = manager.createQueue('player1', maxSize);
      manager.enqueue(queue, 'accelerate', maxSize);
      manager.enqueue(queue, 'freeze', maxSize);
      expect(queue.slots).toEqual(['accelerate', 'freeze', null]);
    });

    it('fills all slots sequentially', () => {
      const queue = manager.createQueue('player1', maxSize);
      manager.enqueue(queue, 'accelerate', maxSize);
      manager.enqueue(queue, 'freeze', maxSize);
      manager.enqueue(queue, 'darken', maxSize);
      expect(queue.slots).toEqual(['accelerate', 'freeze', 'darken']);
    });

    it('discards oldest (index 0) on overflow and adds new at end', () => {
      const queue = manager.createQueue('player1', maxSize);
      manager.enqueue(queue, 'accelerate', maxSize);
      manager.enqueue(queue, 'freeze', maxSize);
      manager.enqueue(queue, 'darken', maxSize);
      // Queue is full, enqueue one more
      manager.enqueue(queue, 'accelerate', maxSize);
      expect(queue.slots).toEqual(['freeze', 'darken', 'accelerate']);
    });

    it('maintains exactly maxSize slots after overflow', () => {
      const queue = manager.createQueue('player1', maxSize);
      manager.enqueue(queue, 'accelerate', maxSize);
      manager.enqueue(queue, 'freeze', maxSize);
      manager.enqueue(queue, 'darken', maxSize);
      manager.enqueue(queue, 'accelerate', maxSize);
      manager.enqueue(queue, 'freeze', maxSize);
      expect(queue.slots).toHaveLength(maxSize);
    });

    it('places in lowest null slot when there is a gap in the middle', () => {
      const queue: PowerQueue = { playerId: 'p1', slots: ['accelerate', null, 'darken'] };
      manager.enqueue(queue, 'freeze', maxSize);
      expect(queue.slots).toEqual(['accelerate', 'freeze', 'darken']);
    });
  });

  describe('dequeue', () => {
    it('returns null when all slots are null', () => {
      const queue = manager.createQueue('player1', maxSize);
      const result = manager.dequeue(queue, maxSize);
      expect(result).toBeNull();
    });

    it('returns first non-null power-up and shifts remaining', () => {
      const queue = manager.createQueue('player1', maxSize);
      manager.enqueue(queue, 'accelerate', maxSize);
      manager.enqueue(queue, 'freeze', maxSize);
      manager.enqueue(queue, 'darken', maxSize);

      const result = manager.dequeue(queue, maxSize);
      expect(result).toBe('accelerate');
      expect(queue.slots).toEqual(['freeze', 'darken', null]);
    });

    it('shifts remaining powers toward index 0 and null-pads', () => {
      const queue = manager.createQueue('player1', maxSize);
      manager.enqueue(queue, 'freeze', maxSize);
      manager.enqueue(queue, 'darken', maxSize);

      manager.dequeue(queue, maxSize);
      expect(queue.slots).toEqual(['darken', null, null]);
    });

    it('dequeues until empty', () => {
      const queue = manager.createQueue('player1', maxSize);
      manager.enqueue(queue, 'accelerate', maxSize);
      manager.enqueue(queue, 'freeze', maxSize);

      expect(manager.dequeue(queue, maxSize)).toBe('accelerate');
      expect(manager.dequeue(queue, maxSize)).toBe('freeze');
      expect(manager.dequeue(queue, maxSize)).toBeNull();
    });

    it('maintains exactly maxSize slots after dequeue', () => {
      const queue = manager.createQueue('player1', maxSize);
      manager.enqueue(queue, 'accelerate', maxSize);
      manager.enqueue(queue, 'freeze', maxSize);
      manager.enqueue(queue, 'darken', maxSize);

      manager.dequeue(queue, maxSize);
      expect(queue.slots).toHaveLength(maxSize);

      manager.dequeue(queue, maxSize);
      expect(queue.slots).toHaveLength(maxSize);
    });
  });

  describe('queue always has exactly maxSize slots', () => {
    it('after creation', () => {
      const queue = manager.createQueue('p1', maxSize);
      expect(queue.slots).toHaveLength(maxSize);
    });

    it('after multiple enqueues within capacity', () => {
      const queue = manager.createQueue('p1', maxSize);
      manager.enqueue(queue, 'accelerate', maxSize);
      expect(queue.slots).toHaveLength(maxSize);
      manager.enqueue(queue, 'freeze', maxSize);
      expect(queue.slots).toHaveLength(maxSize);
    });

    it('after overflow enqueue', () => {
      const queue = manager.createQueue('p1', maxSize);
      manager.enqueue(queue, 'accelerate', maxSize);
      manager.enqueue(queue, 'freeze', maxSize);
      manager.enqueue(queue, 'darken', maxSize);
      manager.enqueue(queue, 'accelerate', maxSize);
      expect(queue.slots).toHaveLength(maxSize);
    });

    it('after dequeue', () => {
      const queue = manager.createQueue('p1', maxSize);
      manager.enqueue(queue, 'accelerate', maxSize);
      manager.dequeue(queue, maxSize);
      expect(queue.slots).toHaveLength(maxSize);
    });

    it('after mixed enqueue and dequeue operations', () => {
      const queue = manager.createQueue('p1', maxSize);
      manager.enqueue(queue, 'accelerate', maxSize);
      manager.enqueue(queue, 'freeze', maxSize);
      manager.dequeue(queue, maxSize);
      manager.enqueue(queue, 'darken', maxSize);
      manager.enqueue(queue, 'accelerate', maxSize);
      manager.enqueue(queue, 'freeze', maxSize); // overflow
      manager.dequeue(queue, maxSize);
      expect(queue.slots).toHaveLength(maxSize);
    });
  });

  describe('freeze/unfreeze', () => {
    it('starts unfrozen', () => {
      expect(manager.isFrozen()).toBe(false);
    });

    it('freeze sets frozen state', () => {
      manager.freeze();
      expect(manager.isFrozen()).toBe(true);
    });

    it('unfreeze clears frozen state', () => {
      manager.freeze();
      manager.unfreeze();
      expect(manager.isFrozen()).toBe(false);
    });

    it('enqueue is a no-op when frozen', () => {
      const queue = manager.createQueue('player1', maxSize);
      manager.freeze();
      manager.enqueue(queue, 'accelerate', maxSize);
      expect(queue.slots).toEqual([null, null, null]);
    });

    it('dequeue returns null when frozen', () => {
      const queue = manager.createQueue('player1', maxSize);
      manager.enqueue(queue, 'accelerate', maxSize);
      manager.freeze();
      const result = manager.dequeue(queue, maxSize);
      expect(result).toBeNull();
      // Queue unchanged
      expect(queue.slots).toEqual(['accelerate', null, null]);
    });

    it('operations resume after unfreeze', () => {
      const queue = manager.createQueue('player1', maxSize);
      manager.enqueue(queue, 'accelerate', maxSize);
      manager.freeze();

      // No-op while frozen
      manager.enqueue(queue, 'freeze', maxSize);
      expect(queue.slots).toEqual(['accelerate', null, null]);

      manager.unfreeze();

      // Works after unfreeze
      manager.enqueue(queue, 'freeze', maxSize);
      expect(queue.slots).toEqual(['accelerate', 'freeze', null]);

      const result = manager.dequeue(queue, maxSize);
      expect(result).toBe('accelerate');
    });
  });
});
