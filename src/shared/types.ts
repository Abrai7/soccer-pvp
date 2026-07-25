// Shared data models and interfaces for Soccer PvP

/** 2D vector */
export interface Vec2 {
  x: number;
  y: number;
}

/** State of a single ball in the arena */
export interface BallState {
  position: Vec2;
  velocity: Vec2;
  radius: number;
  frozen: boolean;
  accelerated: boolean;
  ownerId: string;
}

/** State of the rotating gap (goal) */
export interface GapState {
  angle: number;        // current rotation angle in radians [0, 2π)
  size: number;         // angular width of gap in radians
  rotationSpeed: number; // radians per second
}

/** Available power-up types */
export type PowerUpType = 'freeze' | 'darken' | 'widen_gap' | 'block_gap' | 'reverse_queue' | 'reverse_score' | 'steal_power' | 'move_gap' | 'spin_gap' | 'magnet';

/** A power-up spawn on the field */
export interface PowerUpSpawn {
  id: string;
  type: PowerUpType;
  position: Vec2;
  active: boolean; // still on field, not yet collected
}

/** Per-player power-up queue */
export interface PowerQueue {
  playerId: string;
  slots: (PowerUpType | null)[]; // max slots defined by config
}

/** An active power-up effect with a duration */
export interface ActiveEffect {
  type: PowerUpType;
  targetPlayerId: string;   // player affected
  sourcePlayerId: string;   // player who activated
  remainingTime: number;    // seconds remaining
}

/** Match phases */
export type MatchPhase = 'waiting' | 'countdown' | 'playing' | 'sudden_death' | 'ended';

/** Complete game state broadcast to clients each tick */
export interface GameState {
  balls: [BallState, BallState];
  gap: GapState;
  scores: [number, number];
  powerUps: PowerUpSpawn[];
  queues: [PowerQueue, PowerQueue];
  activeEffects: ActiveEffect[];
  matchPhase: MatchPhase;
  timeRemaining: number; // seconds
  winner: string | null;
  playerNames: [string, string]; // usernames for each player
  playerBalls: [string, string]; // ball type names for each player
}

/** Info about a connected player */
export interface PlayerInfo {
  id: string;
  connected: boolean;
}

/** State of a game room */
export interface RoomState {
  roomId: string;
  players: [PlayerInfo | null, PlayerInfo | null];
  gameState: GameState | null;
}

/** Tunable game configuration */
export interface GameConfig {
  // Arena
  arenaRadius: number;

  // Balls
  ballRadius: number;
  ballMass: number;

  // Physics
  gravity: number;
  friction: number;
  restitution: number;

  // Random impulses
  impulseInterval: number;
  impulseStrength: number;

  // Gap
  gapSize: number;
  gapRotationSpeed: number;

  // Match
  matchDuration: number;
  goalResetPause: number;

  // Power-ups
  powerSpawnInterval: number;
  powerSpawnIntervalSudden: number;
  powerEffectDuration: number;
  maxQueueSize: number;
  accelerateMultiplier: number;

  // Server
  tickRate: number;
}

/** Event emitted when a goal is scored */
export interface GoalEvent {
  scoringPlayerIndex: number;
  scoringPlayerId: string;
  ballPosition: Vec2;
  timestamp: number;
}

/** Event emitted when the match ends */
export interface MatchEndEvent {
  winnerId: string | null;
  finalScores: [number, number];
  reason: 'time_up' | 'sudden_death_goal' | 'disconnect_timeout';
}

/** Result of attempting to join a room */
export interface JoinResult {
  success: boolean;
  playerIndex?: number;
  roomFull?: boolean;
  error?: 'room_not_found' | 'room_full' | 'already_in_room';
}

/** Result of attempting to activate a power-up */
export interface PowerActivationResult {
  success: boolean;
  type?: PowerUpType;
  reason?: 'empty_queue' | 'rate_limited';
}

/** Describes the effect produced by an activation */
export interface PowerEffect {
  type: PowerUpType;
  targetPlayerId: string;
  sourcePlayerId: string;
  duration: number;
}
