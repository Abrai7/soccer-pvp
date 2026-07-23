import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { RateLimiter } from '../src/server/rate-limiter';

describe('RateLimiter', () => {
  let rateLimiter: RateLimiter;

  beforeEach(() => {
    rateLimiter = new RateLimiter();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('first activation is always allowed', () => {
    expect(rateLimiter.canActivate('player1')).toBe(true);
  });

  it('second activation within 1 second is rejected', () => {
    rateLimiter.recordActivation('player1');

    // Advance 500ms — still within the 1s window
    vi.advanceTimersByTime(500);

    expect(rateLimiter.canActivate('player1')).toBe(false);
  });

  it('activation after 1 second is allowed', () => {
    rateLimiter.recordActivation('player1');

    // Advance exactly 1000ms
    vi.advanceTimersByTime(1000);

    expect(rateLimiter.canActivate('player1')).toBe(true);
  });

  it('different players have independent limits', () => {
    rateLimiter.recordActivation('player1');

    // player1 is rate-limited
    expect(rateLimiter.canActivate('player1')).toBe(false);

    // player2 has never activated — should be allowed
    expect(rateLimiter.canActivate('player2')).toBe(true);
  });

  it('reset clears all state', () => {
    rateLimiter.recordActivation('player1');
    rateLimiter.recordActivation('player2');

    // Both are rate-limited
    expect(rateLimiter.canActivate('player1')).toBe(false);
    expect(rateLimiter.canActivate('player2')).toBe(false);

    // Reset
    rateLimiter.reset();

    // Both can activate again (treated as first activation)
    expect(rateLimiter.canActivate('player1')).toBe(true);
    expect(rateLimiter.canActivate('player2')).toBe(true);
  });

  it('activation at exactly 999ms is still rejected', () => {
    rateLimiter.recordActivation('player1');

    vi.advanceTimersByTime(999);

    expect(rateLimiter.canActivate('player1')).toBe(false);
  });

  it('multiple successive activations respect the sliding window', () => {
    // First activation
    rateLimiter.recordActivation('player1');

    // Wait 1 second
    vi.advanceTimersByTime(1000);
    expect(rateLimiter.canActivate('player1')).toBe(true);

    // Record second activation
    rateLimiter.recordActivation('player1');

    // 500ms after second activation — still within window from second activation
    vi.advanceTimersByTime(500);
    expect(rateLimiter.canActivate('player1')).toBe(false);

    // Wait remaining 500ms to reach 1s after second activation
    vi.advanceTimersByTime(500);
    expect(rateLimiter.canActivate('player1')).toBe(true);
  });
});
