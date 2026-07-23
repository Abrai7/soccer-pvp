import { GameConfig } from '../shared/types.js';

/** A single configuration validation error */
export interface ConfigValidationError {
  parameter: string;
  constraint: string;
}

/**
 * Validates a GameConfig object against all configuration constraints.
 * Collects ALL errors rather than failing on the first one.
 * 
 * @returns An array of validation errors. Empty array means config is valid.
 */
export function validateConfig(config: GameConfig): ConfigValidationError[] {
  const errors: ConfigValidationError[] = [];

  // Requirement 13.1: arenaRadius must be > 4 * ballRadius
  if (typeof config.arenaRadius !== 'number' || !isFinite(config.arenaRadius) ||
      typeof config.ballRadius !== 'number' || !isFinite(config.ballRadius) ||
      config.arenaRadius <= 4 * config.ballRadius) {
    errors.push({
      parameter: 'arenaRadius',
      constraint: 'must be greater than 4 * ballRadius',
    });
  }

  // Requirement 13.2: gapSize must be in (0, π)
  if (typeof config.gapSize !== 'number' || !isFinite(config.gapSize) ||
      config.gapSize <= 0 || config.gapSize >= Math.PI) {
    errors.push({
      parameter: 'gapSize',
      constraint: 'must be greater than 0 and less than π',
    });
  }

  // Requirement 13.3: tickRate must be integer in [20, 120]
  if (typeof config.tickRate !== 'number' || !Number.isInteger(config.tickRate) ||
      config.tickRate < 20 || config.tickRate > 120) {
    errors.push({
      parameter: 'tickRate',
      constraint: 'must be an integer between 20 and 120 inclusive',
    });
  }

  // Requirement 13.4: matchDuration must be > 0 and <= 600
  if (typeof config.matchDuration !== 'number' || !isFinite(config.matchDuration) ||
      config.matchDuration <= 0 || config.matchDuration > 600) {
    errors.push({
      parameter: 'matchDuration',
      constraint: 'must be greater than 0 and no greater than 600',
    });
  }

  // Requirement 13.5: maxQueueSize must be integer >= 1 and <= 10
  if (typeof config.maxQueueSize !== 'number' || !Number.isInteger(config.maxQueueSize) ||
      config.maxQueueSize < 1 || config.maxQueueSize > 10) {
    errors.push({
      parameter: 'maxQueueSize',
      constraint: 'must be an integer between 1 and 10 inclusive',
    });
  }

  // Requirement 13.6: All physics values must be positive numbers
  const positiveNumberFields: Array<{ name: keyof GameConfig; label: string }> = [
    { name: 'gravity', label: 'gravity' },
    { name: 'friction', label: 'friction' },
    { name: 'restitution', label: 'restitution' },
    { name: 'impulseStrength', label: 'impulseStrength' },
    { name: 'impulseInterval', label: 'impulseInterval' },
    { name: 'gapRotationSpeed', label: 'gapRotationSpeed' },
    { name: 'powerSpawnInterval', label: 'powerSpawnInterval' },
    { name: 'powerSpawnIntervalSudden', label: 'powerSpawnIntervalSudden' },
    { name: 'powerEffectDuration', label: 'powerEffectDuration' },
    { name: 'accelerateMultiplier', label: 'accelerateMultiplier' },
  ];

  for (const field of positiveNumberFields) {
    const value = config[field.name];
    if (typeof value !== 'number' || !isFinite(value) || value <= 0) {
      errors.push({
        parameter: field.label,
        constraint: 'must be a positive number',
      });
    }
  }

  return errors;
}

/**
 * Validates the config and exits with non-zero status code if invalid.
 * Reports ALL failing parameters before exiting.
 */
export function validateConfigOrExit(config: GameConfig): void {
  const errors = validateConfig(config);

  if (errors.length > 0) {
    console.error('Configuration validation failed:');
    for (const error of errors) {
      console.error(`  - ${error.parameter}: ${error.constraint}`);
    }
    process.exit(1);
  }
}
