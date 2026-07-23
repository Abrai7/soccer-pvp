import { describe, it, expect, beforeEach } from 'vitest';
import { PowerUpSystem } from '../src/server/powerups';
import { GameConfig } from '../src/shared/types';
import { DEFAULT_CONFIG } from '../src/shared/constants';
import { magnitude } from '../src/shared/vec2';

const config: GameConfig = { ...DEFAULT_CONFIG };

describe('PowerUpSystem', () => {
  let system: PowerUpSystem;

  beforeEach(() => {
    system = new PowerUpSystem();
  });

  describe('spawnPowerUp', () => {
    it('returns a power-up with a valid type', () => {
      const validTypes = ['accelerate', 'freeze', 'darken'];
      const powerUp = system.spawnPowerUp(config);
      expect(validTypes).toContain(powerUp.type);
    });

    it('returns a power-up with position within 70% arena radius', () => {
      const maxRadius = config.arenaRadius * 0.7;
      // Run multiple times to cover randomness
      for (let i = 0; i < 100; i++) {
        const powerUp = system.spawnPowerUp(config);
        const dist = magnitude(powerUp.position);
        expect(dist).toBeLessThanOrEqual(maxRadius + 1e-10);
      }
    });

    it('returns a power-up with active = true', () => {
      const powerUp = system.spawnPowerUp(config);
      expect(powerUp.active).toBe(true);
    });

    it('returns a power-up with a unique id', () => {
      const ids = new Set<string>();
      for (let i = 0; i < 50; i++) {
        const powerUp = system.spawnPowerUp(config);
        expect(ids.has(powerUp.id)).toBe(false);
        ids.add(powerUp.id);
      }
    });

    it('type is one of exactly three valid types', () => {
      const types = new Set<string>();
      // Run enough times to statistically hit all types
      for (let i = 0; i < 200; i++) {
        const powerUp = system.spawnPowerUp(config);
        types.add(powerUp.type);
      }
      expect(types.size).toBe(3);
      expect(types.has('accelerate')).toBe(true);
      expect(types.has('freeze')).toBe(true);
      expect(types.has('darken')).toBe(true);
    });
  });

  describe('update - spawning at correct intervals', () => {
    it('does not spawn before the interval is reached (playing phase)', () => {
      // Default interval is 10s
      system.update(5, 'playing', config);
      expect(system.getActivePowerUps()).toHaveLength(0);
    });

    it('spawns a power-up when interval is reached (playing phase)', () => {
      system.update(10, 'playing', config);
      expect(system.getActivePowerUps()).toHaveLength(1);
    });

    it('spawns at the 5s interval during sudden_death', () => {
      system.update(4, 'sudden_death', config);
      expect(system.getActivePowerUps()).toHaveLength(0);

      system.update(1, 'sudden_death', config);
      expect(system.getActivePowerUps()).toHaveLength(1);
    });

    it('does not spawn during waiting, countdown, or ended phases', () => {
      system.update(20, 'waiting', config);
      expect(system.getActivePowerUps()).toHaveLength(0);

      system.update(20, 'countdown', config);
      expect(system.getActivePowerUps()).toHaveLength(0);

      system.update(20, 'ended', config);
      expect(system.getActivePowerUps()).toHaveLength(0);
    });

    it('accumulates time across multiple updates', () => {
      system.update(3, 'playing', config);
      system.update(3, 'playing', config);
      system.update(3, 'playing', config);
      // 9s total, not enough
      expect(system.getActivePowerUps()).toHaveLength(0);

      system.update(1, 'playing', config);
      // 10s total, should spawn
      expect(system.getActivePowerUps()).toHaveLength(1);
    });

    it('spawns multiple power-ups over time', () => {
      system.update(10, 'playing', config);
      system.update(10, 'playing', config);
      system.update(10, 'playing', config);
      expect(system.getActivePowerUps()).toHaveLength(3);
    });

    it('resets leftover time after spawn (does not lose time)', () => {
      // 12s = one spawn at 10s, 2s leftover
      system.update(12, 'playing', config);
      expect(system.getActivePowerUps()).toHaveLength(1);
      expect(system.getSpawnTimer()).toBeCloseTo(2, 5);

      // 8 more seconds should trigger the next one (2 + 8 = 10)
      system.update(8, 'playing', config);
      expect(system.getActivePowerUps()).toHaveLength(2);
    });
  });

  describe('getActivePowerUps', () => {
    it('returns empty array initially', () => {
      expect(system.getActivePowerUps()).toHaveLength(0);
    });

    it('returns spawns that are active', () => {
      system.update(10, 'playing', config);
      const active = system.getActivePowerUps();
      expect(active).toHaveLength(1);
      expect(active[0].active).toBe(true);
    });

    it('does not return inactive power-ups', () => {
      system.update(10, 'playing', config);
      const all = system.getAllPowerUps();
      all[0].active = false; // simulate collection

      expect(system.getActivePowerUps()).toHaveLength(0);
    });
  });

  describe('clearAll', () => {
    it('removes all active power-ups', () => {
      system.update(10, 'playing', config);
      system.update(10, 'playing', config);
      expect(system.getActivePowerUps()).toHaveLength(2);

      system.clearAll();
      expect(system.getActivePowerUps()).toHaveLength(0);
    });

    it('resets the spawn timer', () => {
      system.update(5, 'playing', config);
      expect(system.getSpawnTimer()).toBeCloseTo(5, 5);

      system.clearAll();
      expect(system.getSpawnTimer()).toBe(0);
    });
  });
});
