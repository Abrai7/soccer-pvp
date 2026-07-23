import { GameConfig, GameState } from '../shared/types.js';
import { GameEngine } from './game-engine.js';

/**
 * GameLoop runs the game engine at a fixed tick rate and broadcasts
 * the serializable game state to consumers via a callback.
 *
 * Requirements: 8.1, 8.4
 */
export class GameLoop {
  private intervalId: ReturnType<typeof setInterval> | null = null;
  private lastTime: number = 0;
  private tickRate: number;

  constructor(tickRate: number) {
    this.tickRate = tickRate;
  }

  /**
   * Starts the fixed-rate game loop.
   * Calls engine.tick(dt) with actual elapsed time each interval,
   * then invokes onTick with the serializable game state.
   */
  start(engine: GameEngine, onTick: (state: GameState) => void): void {
    if (this.intervalId !== null) return; // Already running

    this.lastTime = Date.now();
    const intervalMs = 1000 / this.tickRate;

    this.intervalId = setInterval(() => {
      const now = Date.now();
      const dt = (now - this.lastTime) / 1000; // Convert ms to seconds
      this.lastTime = now;

      // Run engine tick with actual elapsed dt
      engine.tick(dt);

      // Get current state
      const state = engine.getState();

      // Validate serializability (plain data types — JSON.stringify will throw on circular refs or functions)
      JSON.stringify(state);

      // Broadcast state
      onTick(state);
    }, intervalMs);
  }

  /**
   * Stops the game loop by clearing the interval.
   */
  stop(): void {
    if (this.intervalId !== null) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  /**
   * Returns whether the loop is currently running.
   */
  isRunning(): boolean {
    return this.intervalId !== null;
  }
}
