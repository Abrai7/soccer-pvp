import {
  BallState,
  GameConfig,
  GameState,
  GapState,
  GoalEvent,
  MatchEndEvent,
  MatchPhase,
  PowerActivationResult,
  PowerQueue,
  PowerUpSpawn,
  ActiveEffect,
} from '../shared/types.js';
import { PhysicsSimulation } from './physics.js';
import { ScoringSystem } from './scoring.js';
import { PowerUpSystem } from './powerups.js';
import { EffectManager } from './effects.js';
import { PowerQueueManager } from './queue.js';
import { updateGap } from './gap.js';
import { resetAfterGoal, GoalResetContext } from './goal-reset.js';

/**
 * GameEngine orchestrates a single match.
 * Owns the full game state and coordinates all subsystems:
 * physics, scoring, power-ups, effects, gap, and match flow.
 *
 * Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7, 7.8
 */
export class GameEngine {
  // Game state
  private balls: [BallState, BallState];
  private gap: GapState;
  private scores: [number, number] = [0, 0];
  private queues: [PowerQueue, PowerQueue];
  private activeEffects: ActiveEffect[] = [];
  private matchPhase: MatchPhase = 'waiting';
  private timeRemaining: number = 0;
  private winner: string | null = null;

  // Subsystems
  private physics: PhysicsSimulation;
  private scoring: ScoringSystem;
  private powerUpSystem: PowerUpSystem;
  private effectManager: EffectManager;
  private queueManager: PowerQueueManager;

  // Internal state
  private config: GameConfig;
  private goalPauseTimer: number = 0;
  private isPausedForGoal: boolean = false;

  // Parry mechanic: track when each ball last bounced (wall or ball-to-ball)
  private lastBounceTime: [number, number] = [0, 0]; // timestamps in ms
  private static readonly PARRY_WINDOW_MS = 200; // 200ms window to click for parry
  private static readonly PARRY_BOOST = 1.35; // velocity multiplier on successful parry

  // Event callbacks
  private goalScoredCallback: ((event: GoalEvent) => void) | null = null;
  private matchEndCallback: ((event: MatchEndEvent) => void) | null = null;

  constructor(config: GameConfig, player1Id: string, player2Id: string) {
    this.config = config;

    // Initialize balls at center with zero velocity
    this.balls = [
      {
        position: { x: 0, y: 0 },
        velocity: { x: 0, y: 0 },
        radius: config.ballRadius,
        frozen: false,
        accelerated: false,
        ownerId: player1Id,
      },
      {
        position: { x: 0, y: 0 },
        velocity: { x: 0, y: 0 },
        radius: config.ballRadius,
        frozen: false,
        accelerated: false,
        ownerId: player2Id,
      },
    ];

    // Initialize gap
    this.gap = {
      angle: 0,
      size: config.gapSize,
      rotationSpeed: config.gapRotationSpeed,
    };

    // Initialize subsystems
    this.queueManager = new PowerQueueManager();
    this.queues = [
      this.queueManager.createQueue(player1Id, config.maxQueueSize),
      this.queueManager.createQueue(player2Id, config.maxQueueSize),
    ];

    this.physics = new PhysicsSimulation(this.balls, config);
    this.physics.onBounce = (ballIndex: number) => {
      this.recordBounce(ballIndex);
    };
    this.scoring = new ScoringSystem();
    this.powerUpSystem = new PowerUpSystem();
    this.effectManager = new EffectManager(this.queueManager);
  }

  /**
   * Transitions from waiting to countdown phase.
   * Sets the countdown timer to 3 seconds.
   * Requirement 7.2
   */
  startCountdown(): void {
    if (this.matchPhase !== 'waiting') return;
    this.matchPhase = 'countdown';
    this.timeRemaining = 3; // 3 second countdown
  }

  /**
   * Main game loop tick. Called every server tick with dt in seconds.
   * Handles phase-specific logic and subsystem coordination.
   */
  tick(dt: number): void {
    switch (this.matchPhase) {
      case 'waiting':
      case 'ended':
        // No updates during waiting or ended
        break;

      case 'countdown':
        this.tickCountdown(dt);
        break;

      case 'playing':
      case 'sudden_death':
        this.tickActive(dt);
        break;
    }
  }

  /**
   * Activates the next power-up from a player's queue.
   * Returns the result of the activation attempt.
   */
  activatePower(playerIndex: number, playerId: string): PowerActivationResult {
    if (this.matchPhase !== 'playing' && this.matchPhase !== 'sudden_death') {
      return { success: false, reason: 'empty_queue' };
    }

    if (this.isPausedForGoal) {
      return { success: false, reason: 'empty_queue' };
    }

    return this.effectManager.activatePower(
      playerIndex,
      playerId,
      this.queues,
      this.physics,
      this.config,
      this.gap
    );
  }

  /**
   * Activates a power-up at a specific slot index in the player's queue.
   */
  activatePowerAtSlot(playerIndex: number, playerId: string, slotIndex: number): PowerActivationResult {
    if (this.matchPhase !== 'playing' && this.matchPhase !== 'sudden_death') {
      return { success: false, reason: 'empty_queue' };
    }

    if (this.isPausedForGoal) {
      return { success: false, reason: 'empty_queue' };
    }

    return this.effectManager.activatePowerAtSlot(
      playerIndex,
      playerId,
      slotIndex,
      this.queues,
      this.physics,
      this.config,
      this.gap
    );
  }

  /**
   * Attempt a parry. If the player's ball has bounced (wall or ball-to-ball)
   * within the last 200ms, apply a 2x velocity boost.
   */
  tryParry(playerIndex: number): boolean {
    if (this.matchPhase !== 'playing' && this.matchPhase !== 'sudden_death') return false;
    if (this.isPausedForGoal) return false;

    const ball = this.balls[playerIndex];
    if (ball.frozen) return false;

    const now = Date.now();
    const lastBounce = this.lastBounceTime[playerIndex];
    if (now - lastBounce <= GameEngine.PARRY_WINDOW_MS) {
      // Successful parry — boost velocity
      ball.velocity.x *= GameEngine.PARRY_BOOST;
      ball.velocity.y *= GameEngine.PARRY_BOOST;
      // Reset bounce time so parry can't be double-triggered
      this.lastBounceTime[playerIndex] = 0;
      return true;
    }
    return false;
  }

  /**
   * Record that a ball just bounced (called by physics during collision detection).
   */
  recordBounce(playerIndex: number): void {
    this.lastBounceTime[playerIndex] = Date.now();
  }

  /**
   * Returns the current serializable game state for broadcast.
   */
  getState(): GameState {
    return {
      balls: this.balls,
      gap: this.gap,
      scores: this.scores,
      powerUps: this.powerUpSystem.getActivePowerUps(),
      queues: this.queues,
      activeEffects: this.effectManager.getActiveEffects(),
      matchPhase: this.matchPhase,
      timeRemaining: this.timeRemaining,
      winner: this.winner,
      playerNames: ['Player 1', 'Player 2'], // overridden by server broadcast
      playerBalls: ['Trionda', 'Trionda'], // overridden by server broadcast
    };
  }

  /**
   * Registers a callback for goal scored events.
   */
  onGoalScored(callback: (event: GoalEvent) => void): void {
    this.goalScoredCallback = callback;
  }

  /**
   * Registers a callback for match end events.
   */
  onMatchEnd(callback: (event: MatchEndEvent) => void): void {
    this.matchEndCallback = callback;
  }

  /**
   * Returns current match phase (for testing/inspection).
   */
  getMatchPhase(): MatchPhase {
    return this.matchPhase;
  }

  /**
   * Returns whether the engine is paused for goal reset.
   */
  isGoalPaused(): boolean {
    return this.isPausedForGoal;
  }

  // ---------- Private methods ----------

  /**
   * Countdown phase: decrement timer, transition to playing when zero.
   * Requirement 7.3
   */
  private tickCountdown(dt: number): void {
    this.timeRemaining -= dt;
    if (this.timeRemaining <= 0) {
      this.matchPhase = 'playing';
      this.timeRemaining = this.config.matchDuration;
    }
  }

  /**
   * Active phase (playing or sudden_death): runs all game subsystems.
   */
  private tickActive(dt: number): void {
    // If paused for goal reset, just decrement the pause timer
    if (this.isPausedForGoal) {
      this.goalPauseTimer -= dt;
      if (this.goalPauseTimer <= 0) {
        this.isPausedForGoal = false;
        this.queueManager.unfreeze();
      }
      return;
    }

    // Run physics step (pass gap so wall collision knows where the opening is)
    this.physics.step(dt, this.gap);

    // Apply magnet effect — pull targeted ball toward center
    for (let i = 0; i < 2; i++) {
      const ball = this.balls[i];
      if (this.effectManager.isMagnetActive(ball.ownerId) && !ball.frozen) {
        // Apply strong pull toward center (0,0)
        const magnetStrength = 1500; // px/s² toward center (strong pull)
        const dist = Math.sqrt(ball.position.x * ball.position.x + ball.position.y * ball.position.y);
        if (dist > 0) {
          ball.velocity.x -= (ball.position.x / dist) * magnetStrength * dt;
          ball.velocity.y -= (ball.position.y / dist) * magnetStrength * dt;
        }
      }
    }

    // Apply random impulses
    this.physics.applyRandomImpulses(dt);

    // Update gap rotation
    updateGap(this.gap, dt);

    // Check power-up collection
    this.powerUpSystem.checkCollection(this.balls, this.queues, this.config);

    // Check for goals
    const goalEvent = this.scoring.checkGoal(this.balls, this.gap, this.config);
    if (goalEvent) {
      this.handleGoal(goalEvent);
      return; // Don't process more this tick after goal
    }

    // Update effects
    this.effectManager.updateEffects(dt, this.physics, this.queues, this.gap);

    // Update match timer (only in playing phase)
    if (this.matchPhase === 'playing') {
      this.timeRemaining -= dt;
      if (this.timeRemaining <= 0) {
        this.timeRemaining = 0;
        this.handleMatchTimerExpired();
      }
    }

    // Spawn power-ups
    this.powerUpSystem.update(dt, this.matchPhase, this.config);
  }

  /**
   * Handles a goal being scored:
   * - Increments score
   * - Resets balls
   * - Clears effects and power-ups
   * - Pauses physics for goalResetPause
   * - In sudden_death: ends match immediately
   *
   * Requirements: 3.4-3.8, 7.6
   */
  private handleGoal(goalEvent: GoalEvent): void {
    // Check if reverse_score is active — if so, goal counts for the opponent
    if (this.effectManager.isReverseScoreActive()) {
      const opponentIndex = goalEvent.scoringPlayerIndex === 0 ? 1 : 0;
      this.scores[opponentIndex]++;
    } else {
      this.scores[goalEvent.scoringPlayerIndex]++;
    }

    // Emit goal scored event
    if (this.goalScoredCallback) {
      this.goalScoredCallback(goalEvent);
    }

    // In sudden death, end the match immediately
    if (this.matchPhase === 'sudden_death') {
      this.matchPhase = 'ended';
      this.winner = goalEvent.scoringPlayerId;
      this.timeRemaining = 0;
      if (this.matchEndCallback) {
        this.matchEndCallback({
          winnerId: this.winner,
          finalScores: [...this.scores] as [number, number],
          reason: 'sudden_death_goal',
        });
      }
      return;
    }

    // Perform post-goal reset (balls, effects)
    this.effectManager.clearAllEffects(this.physics, this.queues, this.gap);
    // Power-ups remain on the board after a goal

    // Reset gap to top position (3π/2 = pointing up) to avoid positional advantage
    this.gap.angle = 3 * Math.PI / 2;

    // Reset balls to random positions
    const resetContext: GoalResetContext = {
      balls: this.balls,
      config: this.config,
      activeEffects: this.activeEffects,
      powerUps: [],
      scores: [0, 0], // dummy — we already incremented above
      scoringPlayerIndex: goalEvent.scoringPlayerIndex,
    };
    // We only want the ball position reset logic, not the score increment again
    // So we do the reset manually:
    this.resetBallPositions();

    // Freeze queue operations during goal pause
    this.queueManager.freeze();

    // Start goal pause
    this.isPausedForGoal = true;
    this.goalPauseTimer = this.config.goalResetPause;
  }

  /**
   * Resets ball positions after a goal (random positions, zero velocity).
   * Requirements 3.5
   */
  private resetBallPositions(): void {
    const minRadius = this.config.arenaRadius * 0.2;
    const maxRadius = this.config.arenaRadius * 0.7;
    const minSeparation = 4 * this.config.ballRadius;

    let pos0 = this.randomPosition(minRadius, maxRadius);
    let pos1 = this.randomPosition(minRadius, maxRadius);

    let attempts = 0;
    while (this.distance(pos0, pos1) < minSeparation && attempts < 100) {
      pos1 = this.randomPosition(minRadius, maxRadius);
      attempts++;
    }

    // Fallback: place on opposite sides
    if (this.distance(pos0, pos1) < minSeparation) {
      const r = this.config.arenaRadius * 0.5;
      pos0 = { x: -r, y: 0 };
      pos1 = { x: r, y: 0 };
    }

    this.balls[0].position = pos0;
    this.balls[1].position = pos1;
    this.balls[0].velocity = { x: 0, y: 0 };
    this.balls[1].velocity = { x: 0, y: 0 };
    this.balls[0].frozen = false;
    this.balls[0].accelerated = false;
    this.balls[1].frozen = false;
    this.balls[1].accelerated = false;
  }

  /**
   * Handles match timer expiring.
   * Requirements 7.4, 7.5
   */
  private handleMatchTimerExpired(): void {
    if (this.scores[0] !== this.scores[1]) {
      // Unequal scores: higher-scoring player wins
      this.matchPhase = 'ended';
      this.winner = this.scores[0] > this.scores[1]
        ? this.balls[0].ownerId
        : this.balls[1].ownerId;
      if (this.matchEndCallback) {
        this.matchEndCallback({
          winnerId: this.winner,
          finalScores: [...this.scores] as [number, number],
          reason: 'time_up',
        });
      }
    } else {
      // Tied: enter sudden death
      this.matchPhase = 'sudden_death';
      this.timeRemaining = Infinity;
    }
  }

  private randomPosition(minRadius: number, maxRadius: number): { x: number; y: number } {
    const r = minRadius + Math.random() * (maxRadius - minRadius);
    const angle = Math.random() * 2 * Math.PI;
    return { x: Math.cos(angle) * r, y: Math.sin(angle) * r };
  }

  private distance(a: { x: number; y: number }, b: { x: number; y: number }): number {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    return Math.sqrt(dx * dx + dy * dy);
  }
}
