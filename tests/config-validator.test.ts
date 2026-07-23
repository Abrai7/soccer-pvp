import { describe, it, expect } from 'vitest';
import { validateConfig, ConfigValidationError } from '../src/server/config-validator.js';
import { DEFAULT_CONFIG } from '../src/shared/constants.js';
import { GameConfig } from '../src/shared/types.js';

/** Helper to create a config with specific overrides */
function makeConfig(overrides: Partial<GameConfig> = {}): GameConfig {
  return { ...DEFAULT_CONFIG, ...overrides };
}

/** Helper to check if a specific parameter is in the errors */
function hasError(errors: ConfigValidationError[], parameter: string): boolean {
  return errors.some(e => e.parameter === parameter);
}

describe('validateConfig', () => {
  it('should pass with default config', () => {
    const errors = validateConfig(DEFAULT_CONFIG);
    expect(errors).toHaveLength(0);
  });

  describe('arenaRadius validation (Req 13.1)', () => {
    it('should fail when arenaRadius <= 4 * ballRadius', () => {
      const config = makeConfig({ arenaRadius: 60, ballRadius: 15 }); // 60 = 4 * 15, not greater
      const errors = validateConfig(config);
      expect(hasError(errors, 'arenaRadius')).toBe(true);
    });

    it('should fail when arenaRadius < 4 * ballRadius', () => {
      const config = makeConfig({ arenaRadius: 50, ballRadius: 15 });
      const errors = validateConfig(config);
      expect(hasError(errors, 'arenaRadius')).toBe(true);
    });

    it('should pass when arenaRadius > 4 * ballRadius', () => {
      const config = makeConfig({ arenaRadius: 61, ballRadius: 15 });
      const errors = validateConfig(config);
      expect(hasError(errors, 'arenaRadius')).toBe(false);
    });
  });

  describe('gapSize validation (Req 13.2)', () => {
    it('should fail when gapSize is 0', () => {
      const config = makeConfig({ gapSize: 0 });
      const errors = validateConfig(config);
      expect(hasError(errors, 'gapSize')).toBe(true);
    });

    it('should fail when gapSize equals π', () => {
      const config = makeConfig({ gapSize: Math.PI });
      const errors = validateConfig(config);
      expect(hasError(errors, 'gapSize')).toBe(true);
    });

    it('should fail when gapSize > π', () => {
      const config = makeConfig({ gapSize: Math.PI + 0.1 });
      const errors = validateConfig(config);
      expect(hasError(errors, 'gapSize')).toBe(true);
    });

    it('should fail when gapSize is negative', () => {
      const config = makeConfig({ gapSize: -0.5 });
      const errors = validateConfig(config);
      expect(hasError(errors, 'gapSize')).toBe(true);
    });

    it('should pass when gapSize is in (0, π)', () => {
      const config = makeConfig({ gapSize: 1.5 });
      const errors = validateConfig(config);
      expect(hasError(errors, 'gapSize')).toBe(false);
    });
  });

  describe('tickRate validation (Req 13.3)', () => {
    it('should fail when tickRate < 20', () => {
      const config = makeConfig({ tickRate: 19 });
      const errors = validateConfig(config);
      expect(hasError(errors, 'tickRate')).toBe(true);
    });

    it('should fail when tickRate > 120', () => {
      const config = makeConfig({ tickRate: 121 });
      const errors = validateConfig(config);
      expect(hasError(errors, 'tickRate')).toBe(true);
    });

    it('should fail when tickRate is not an integer', () => {
      const config = makeConfig({ tickRate: 60.5 });
      const errors = validateConfig(config);
      expect(hasError(errors, 'tickRate')).toBe(true);
    });

    it('should pass when tickRate is 20', () => {
      const config = makeConfig({ tickRate: 20 });
      const errors = validateConfig(config);
      expect(hasError(errors, 'tickRate')).toBe(false);
    });

    it('should pass when tickRate is 120', () => {
      const config = makeConfig({ tickRate: 120 });
      const errors = validateConfig(config);
      expect(hasError(errors, 'tickRate')).toBe(false);
    });
  });

  describe('matchDuration validation (Req 13.4)', () => {
    it('should fail when matchDuration is 0', () => {
      const config = makeConfig({ matchDuration: 0 });
      const errors = validateConfig(config);
      expect(hasError(errors, 'matchDuration')).toBe(true);
    });

    it('should fail when matchDuration is negative', () => {
      const config = makeConfig({ matchDuration: -10 });
      const errors = validateConfig(config);
      expect(hasError(errors, 'matchDuration')).toBe(true);
    });

    it('should fail when matchDuration > 600', () => {
      const config = makeConfig({ matchDuration: 601 });
      const errors = validateConfig(config);
      expect(hasError(errors, 'matchDuration')).toBe(true);
    });

    it('should pass when matchDuration is 600', () => {
      const config = makeConfig({ matchDuration: 600 });
      const errors = validateConfig(config);
      expect(hasError(errors, 'matchDuration')).toBe(false);
    });

    it('should pass when matchDuration is a positive value <= 600', () => {
      const config = makeConfig({ matchDuration: 90 });
      const errors = validateConfig(config);
      expect(hasError(errors, 'matchDuration')).toBe(false);
    });
  });

  describe('maxQueueSize validation (Req 13.5)', () => {
    it('should fail when maxQueueSize is 0', () => {
      const config = makeConfig({ maxQueueSize: 0 });
      const errors = validateConfig(config);
      expect(hasError(errors, 'maxQueueSize')).toBe(true);
    });

    it('should fail when maxQueueSize > 10', () => {
      const config = makeConfig({ maxQueueSize: 11 });
      const errors = validateConfig(config);
      expect(hasError(errors, 'maxQueueSize')).toBe(true);
    });

    it('should fail when maxQueueSize is not an integer', () => {
      const config = makeConfig({ maxQueueSize: 2.5 });
      const errors = validateConfig(config);
      expect(hasError(errors, 'maxQueueSize')).toBe(true);
    });

    it('should pass when maxQueueSize is 1', () => {
      const config = makeConfig({ maxQueueSize: 1 });
      const errors = validateConfig(config);
      expect(hasError(errors, 'maxQueueSize')).toBe(false);
    });

    it('should pass when maxQueueSize is 10', () => {
      const config = makeConfig({ maxQueueSize: 10 });
      const errors = validateConfig(config);
      expect(hasError(errors, 'maxQueueSize')).toBe(false);
    });
  });

  describe('positive number physics values validation (Req 13.6)', () => {
    const physicsFields = [
      'gravity',
      'friction',
      'restitution',
      'impulseStrength',
      'impulseInterval',
      'gapRotationSpeed',
      'powerSpawnInterval',
      'powerSpawnIntervalSudden',
      'powerEffectDuration',
      'accelerateMultiplier',
    ] as const;

    for (const field of physicsFields) {
      it(`should fail when ${field} is 0`, () => {
        const config = makeConfig({ [field]: 0 });
        const errors = validateConfig(config);
        expect(hasError(errors, field)).toBe(true);
      });

      it(`should fail when ${field} is negative`, () => {
        const config = makeConfig({ [field]: -1 });
        const errors = validateConfig(config);
        expect(hasError(errors, field)).toBe(true);
      });

      it(`should fail when ${field} is NaN`, () => {
        const config = makeConfig({ [field]: NaN });
        const errors = validateConfig(config);
        expect(hasError(errors, field)).toBe(true);
      });

      it(`should fail when ${field} is Infinity`, () => {
        const config = makeConfig({ [field]: Infinity });
        const errors = validateConfig(config);
        expect(hasError(errors, field)).toBe(true);
      });
    }
  });

  describe('collects ALL errors (Req 13.7)', () => {
    it('should report multiple errors when multiple fields are invalid', () => {
      const config = makeConfig({
        arenaRadius: 10,   // fails: not > 4 * ballRadius (15)
        gapSize: -1,       // fails: not in (0, π)
        tickRate: 5,       // fails: not in [20, 120]
        matchDuration: 0,  // fails: not > 0
        maxQueueSize: 0,   // fails: not >= 1
        gravity: -1,       // fails: not positive
      });
      const errors = validateConfig(config);

      expect(hasError(errors, 'arenaRadius')).toBe(true);
      expect(hasError(errors, 'gapSize')).toBe(true);
      expect(hasError(errors, 'tickRate')).toBe(true);
      expect(hasError(errors, 'matchDuration')).toBe(true);
      expect(hasError(errors, 'maxQueueSize')).toBe(true);
      expect(hasError(errors, 'gravity')).toBe(true);
      expect(errors.length).toBeGreaterThanOrEqual(6);
    });

    it('should include parameter name and constraint for each error', () => {
      const config = makeConfig({ tickRate: 5 });
      const errors = validateConfig(config);
      const tickRateError = errors.find(e => e.parameter === 'tickRate');
      expect(tickRateError).toBeDefined();
      expect(tickRateError!.constraint).toBeTruthy();
      expect(tickRateError!.constraint.length).toBeGreaterThan(0);
    });
  });
});
