import { GameConfig } from './types.js';

/** Default game configuration values */
export const DEFAULT_CONFIG: GameConfig = {
  // Arena
  arenaRadius: 270,           // pixels (with gap from scoreboard)

  // Balls
  ballRadius: 50,             // pixels (smaller for visibility of exit)
  ballMass: 1.0,

  // Physics
  gravity: 320,               // px/s² (midpoint: energetic but not frantic)
  friction: 0.997,            // multiplier per tick
  restitution: 0.97,          // near-elastic bounces

  // Random impulses
  impulseInterval: 1.75,      // seconds
  impulseStrength: 270,       // px/s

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
