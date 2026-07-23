/**
 * RateLimiter for power-up activation.
 * Enforces a sliding window of 1 activation per second per player,
 * starting from the last successful activation timestamp.
 *
 * Requirements: 12.1, 12.2, 12.3
 */
export class RateLimiter {
  private lastActivation: Map<string, number> = new Map();

  /** Minimum interval between activations in milliseconds */
  private static readonly RATE_LIMIT_MS = 1000;

  /**
   * Returns true if the player can activate (first time or ≥1 second since last success).
   * Requirement 12.3: First activation in a match always allowed (no prior timestamp).
   * Requirement 12.1: Max one per second per player.
   * Requirement 12.2: Ignore if within rate limit window (< 1s since last success).
   */
  canActivate(playerId: string): boolean {
    const lastTime = this.lastActivation.get(playerId);
    if (lastTime === undefined) {
      return true; // First activation — always allowed (Req 12.3)
    }
    const elapsed = Date.now() - lastTime;
    return elapsed >= RateLimiter.RATE_LIMIT_MS;
  }

  /**
   * Records a successful activation timestamp for the player.
   * Should only be called after a successful activation.
   */
  recordActivation(playerId: string): void {
    this.lastActivation.set(playerId, Date.now());
  }

  /**
   * Clears all tracking state. Used on match start/reset.
   */
  reset(): void {
    this.lastActivation.clear();
  }
}
