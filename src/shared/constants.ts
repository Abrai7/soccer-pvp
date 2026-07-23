import { GameConfig } from './types.js';

/** Default game configuration values */
export const DEFAULT_CONFIG: GameConfig = {
  // Arena
  arenaRadius: 300,           // pixels (smaller for better visibility)

  // Balls
  ballRadius: 50,             // pixels (smaller for visibility of exit)
  ballMass: 1.0,

  // Physics
  gravity: 400,               // px/s²
  friction: 0.998,            // multiplier per tick (very light drag)
  restitution: 1.0,           // perfect elastic bounces off walls

  // Random impulses
  impulseInterval: 1.5,       // seconds (more frequent kicks)
  impulseStrength: 350,       // px/s (stronger kicks to keep balls moving)

  // Gap
  gapSize: 0.4,              // radians (~34 degrees, sized for ball to fully exit)
  gapRotationSpeed: 0.5,     // radians/s

  // Match
  matchDuration: 90,          // seconds
  goalResetPause: 1,          // seconds

  // Power-ups
  powerSpawnInterval: 5,      // seconds (regular play)
  powerSpawnIntervalSudden: 5, // seconds (sudden death)
  powerEffectDuration: 3,     // seconds
  maxQueueSize: 3,
  accelerateMultiplier: 2.0,

  // Server
  tickRate: 60,               // Hz
};
