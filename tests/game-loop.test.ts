import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { GameLoop } from '../src/server/game-loop';
import { GameEngine } from '../src/server/game-engine';
import { DEFAULT_CONFIG } from '../src/shared/constants';
import { GameState } from '../src/shared/types';

describe('GameLoop', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function createEngine(): GameEngine {
    return new GameEngine(DEFAULT_CONFIG, 'player1', 'player2');
  }

  it('calls engine.tick at the expected rate', () => {
    const engine = createEngine();
    const tickSpy = vi.spyOn(engine, 'tick');
    // Use a tick rate that divides evenly into 1000ms
    const tickRate = 50; // 50Hz = 20ms interval
    const loop = new GameLoop(tickRate);
    const onTick = vi.fn();

    loop.start(engine, onTick);

    // Advance exactly 1 second — at 50Hz (20ms interval) = exactly 50 ticks
    vi.advanceTimersByTime(1000);

    expect(tickSpy.mock.calls.length).toBe(50);
    loop.stop();
  });

  it('passes actual elapsed dt to engine.tick', () => {
    const engine = createEngine();
    const tickSpy = vi.spyOn(engine, 'tick');
    const loop = new GameLoop(60);
    const onTick = vi.fn();

    loop.start(engine, onTick);

    // Advance by one interval (~16.67ms)
    vi.advanceTimersByTime(Math.ceil(1000 / 60));

    expect(tickSpy).toHaveBeenCalled();
    const dt = tickSpy.mock.calls[0][0];
    // dt should be approximately 1/60 seconds (allowing for ceiling)
    expect(dt).toBeGreaterThan(0);
    expect(dt).toBeLessThanOrEqual(0.05); // Well under 50ms cap

    loop.stop();
  });

  it('onTick callback receives valid GameState', () => {
    const engine = createEngine();
    const loop = new GameLoop(DEFAULT_CONFIG.tickRate);
    const onTick = vi.fn();

    loop.start(engine, onTick);

    vi.advanceTimersByTime(1000 / DEFAULT_CONFIG.tickRate);

    expect(onTick).toHaveBeenCalledTimes(1);
    const state: GameState = onTick.mock.calls[0][0];

    // Verify GameState structure
    expect(state).toHaveProperty('balls');
    expect(state).toHaveProperty('gap');
    expect(state).toHaveProperty('scores');
    expect(state).toHaveProperty('powerUps');
    expect(state).toHaveProperty('queues');
    expect(state).toHaveProperty('activeEffects');
    expect(state).toHaveProperty('matchPhase');
    expect(state).toHaveProperty('timeRemaining');
    expect(state).toHaveProperty('winner');

    // Verify correct types
    expect(state.balls).toHaveLength(2);
    expect(state.scores).toHaveLength(2);
    expect(state.queues).toHaveLength(2);
    expect(Array.isArray(state.activeEffects)).toBe(true);

    loop.stop();
  });

  it('stop clears the interval', () => {
    const engine = createEngine();
    const tickSpy = vi.spyOn(engine, 'tick');
    const loop = new GameLoop(DEFAULT_CONFIG.tickRate);
    const onTick = vi.fn();

    loop.start(engine, onTick);

    // One tick
    vi.advanceTimersByTime(1000 / DEFAULT_CONFIG.tickRate);
    expect(tickSpy).toHaveBeenCalledTimes(1);

    // Stop the loop
    loop.stop();

    // Advance more time — no more ticks should fire
    vi.advanceTimersByTime(1000);
    expect(tickSpy).toHaveBeenCalledTimes(1);
    expect(onTick).toHaveBeenCalledTimes(1);
  });

  it('GameState serializes to JSON without error', () => {
    const engine = createEngine();
    engine.startCountdown();
    const loop = new GameLoop(DEFAULT_CONFIG.tickRate);
    const states: GameState[] = [];

    loop.start(engine, (state) => {
      states.push(state);
    });

    // Run several ticks
    for (let i = 0; i < 10; i++) {
      vi.advanceTimersByTime(1000 / DEFAULT_CONFIG.tickRate);
    }

    loop.stop();

    // All states should be JSON-serializable
    expect(states.length).toBe(10);
    for (const state of states) {
      expect(() => JSON.stringify(state)).not.toThrow();
      // Verify round-trip
      const parsed = JSON.parse(JSON.stringify(state));
      expect(parsed.balls).toHaveLength(2);
      expect(parsed.matchPhase).toBeDefined();
    }
  });

  it('does not start multiple intervals if start is called twice', () => {
    const engine = createEngine();
    const tickSpy = vi.spyOn(engine, 'tick');
    const loop = new GameLoop(DEFAULT_CONFIG.tickRate);
    const onTick = vi.fn();

    loop.start(engine, onTick);
    loop.start(engine, onTick); // second call should be a no-op

    vi.advanceTimersByTime(1000 / DEFAULT_CONFIG.tickRate);

    // Should only have 1 tick, not 2 (from two intervals)
    expect(tickSpy).toHaveBeenCalledTimes(1);

    loop.stop();
  });

  it('isRunning reflects loop state', () => {
    const engine = createEngine();
    const loop = new GameLoop(DEFAULT_CONFIG.tickRate);
    const onTick = vi.fn();

    expect(loop.isRunning()).toBe(false);

    loop.start(engine, onTick);
    expect(loop.isRunning()).toBe(true);

    loop.stop();
    expect(loop.isRunning()).toBe(false);
  });
});
