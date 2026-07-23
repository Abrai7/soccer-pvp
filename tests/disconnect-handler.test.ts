import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DisconnectHandler } from '../src/server/disconnect-handler';
import { Room } from '../src/server/room-manager';
import { GameEngine } from '../src/server/game-engine';
import { GameLoop } from '../src/server/game-loop';
import { DEFAULT_CONFIG } from '../src/shared/constants';
import { MatchEndEvent } from '../src/shared/types';

function createTestRoom(player1 = 'player1', player2 = 'player2'): Room {
  const engine = new GameEngine(DEFAULT_CONFIG, player1, player2);
  const gameLoop = new GameLoop(DEFAULT_CONFIG.tickRate);
  engine.startCountdown();

  return {
    roomId: 'TESTROOM',
    players: [player1, player2],
    engine,
    gameLoop,
  };
}

describe('DisconnectHandler', () => {
  let handler: DisconnectHandler;
  let room: Room;

  beforeEach(() => {
    vi.useFakeTimers();
    handler = new DisconnectHandler();
    room = createTestRoom();
  });

  afterEach(() => {
    handler.cleanup('TESTROOM');
    vi.useRealTimers();
  });

  describe('handleDisconnect', () => {
    it('pauses the game loop on disconnect (Req 9.5)', () => {
      // Start the game loop first
      room.gameLoop!.start(room.engine!, () => {});
      expect(room.gameLoop!.isRunning()).toBe(true);

      handler.handleDisconnect('TESTROOM', 'player1', room);

      expect(room.gameLoop!.isRunning()).toBe(false);
    });

    it('creates a disconnect state with correct player IDs', () => {
      handler.handleDisconnect('TESTROOM', 'player1', room);

      const state = handler.getDisconnectState('TESTROOM');
      expect(state).not.toBeNull();
      expect(state!.disconnectedPlayerId).toBe('player1');
      expect(state!.remainingPlayerId).toBe('player2');
    });

    it('sets 30-second timeout', () => {
      handler.handleDisconnect('TESTROOM', 'player1', room);

      const state = handler.getDisconnectState('TESTROOM');
      expect(state!.timeoutMs).toBe(30_000);
    });

    it('does not create duplicate state if already disconnected', () => {
      handler.handleDisconnect('TESTROOM', 'player1', room);
      handler.handleDisconnect('TESTROOM', 'player2', room);

      const state = handler.getDisconnectState('TESTROOM');
      // Should still be player1 as disconnected
      expect(state!.disconnectedPlayerId).toBe('player1');
    });

    it('correctly identifies remaining player when player2 disconnects', () => {
      handler.handleDisconnect('TESTROOM', 'player2', room);

      const state = handler.getDisconnectState('TESTROOM');
      expect(state!.disconnectedPlayerId).toBe('player2');
      expect(state!.remainingPlayerId).toBe('player1');
    });

    it('marks the room as disconnected', () => {
      expect(handler.isDisconnected('TESTROOM')).toBe(false);
      handler.handleDisconnect('TESTROOM', 'player1', room);
      expect(handler.isDisconnected('TESTROOM')).toBe(true);
    });
  });

  describe('handleReconnect', () => {
    it('resumes the game loop on reconnect (Req 9.6)', () => {
      room.gameLoop!.start(room.engine!, () => {});
      handler.handleDisconnect('TESTROOM', 'player1', room);
      expect(room.gameLoop!.isRunning()).toBe(false);

      handler.handleReconnect('TESTROOM', 'player1', room);
      expect(room.gameLoop!.isRunning()).toBe(true);
    });

    it('clears the disconnect state on reconnect', () => {
      handler.handleDisconnect('TESTROOM', 'player1', room);
      handler.handleReconnect('TESTROOM', 'player1', room);

      expect(handler.getDisconnectState('TESTROOM')).toBeNull();
      expect(handler.isDisconnected('TESTROOM')).toBe(false);
    });

    it('does nothing if wrong player tries to reconnect', () => {
      handler.handleDisconnect('TESTROOM', 'player1', room);
      handler.handleReconnect('TESTROOM', 'player2', room);

      // State should still exist since wrong player tried to reconnect
      expect(handler.getDisconnectState('TESTROOM')).not.toBeNull();
    });

    it('does nothing if no disconnect state exists', () => {
      // Should not throw
      handler.handleReconnect('TESTROOM', 'player1', room);
      expect(handler.getDisconnectState('TESTROOM')).toBeNull();
    });

    it('cancels the timeout timer on reconnect', () => {
      const matchEndCb = vi.fn();
      handler.onMatchEnd(matchEndCb);

      handler.handleDisconnect('TESTROOM', 'player1', room);
      handler.handleReconnect('TESTROOM', 'player1', room);

      // Advance past the 30-second timeout — should NOT trigger
      vi.advanceTimersByTime(31_000);
      expect(matchEndCb).not.toHaveBeenCalled();
    });

    it('preserves exact game state on reconnect (Req 9.6)', () => {
      room.gameLoop!.start(room.engine!, () => {});

      // Get state before disconnect
      const stateBefore = room.engine!.getState();

      handler.handleDisconnect('TESTROOM', 'player1', room);

      // Advance some time (game is paused, state should not change)
      vi.advanceTimersByTime(5000);

      handler.handleReconnect('TESTROOM', 'player1', room);

      // State after reconnect should match state before disconnect
      const stateAfter = room.engine!.getState();
      expect(stateAfter.scores).toEqual(stateBefore.scores);
      expect(stateAfter.matchPhase).toEqual(stateBefore.matchPhase);
      expect(stateAfter.balls[0].position).toEqual(stateBefore.balls[0].position);
      expect(stateAfter.balls[1].position).toEqual(stateBefore.balls[1].position);
    });
  });

  describe('timeout behavior', () => {
    it('declares remaining player as winner on timeout (Req 9.7)', () => {
      const matchEndCb = vi.fn();
      handler.onMatchEnd(matchEndCb);

      handler.handleDisconnect('TESTROOM', 'player1', room);

      // Advance past 30 seconds
      vi.advanceTimersByTime(30_000);

      expect(matchEndCb).toHaveBeenCalledTimes(1);
      const [roomId, event] = matchEndCb.mock.calls[0];
      expect(roomId).toBe('TESTROOM');
      expect(event.winnerId).toBe('player2');
      expect(event.reason).toBe('disconnect_timeout');
    });

    it('declares player1 as winner when player2 times out', () => {
      const matchEndCb = vi.fn();
      handler.onMatchEnd(matchEndCb);

      handler.handleDisconnect('TESTROOM', 'player2', room);

      vi.advanceTimersByTime(30_000);

      const [, event] = matchEndCb.mock.calls[0];
      expect(event.winnerId).toBe('player1');
      expect(event.reason).toBe('disconnect_timeout');
    });

    it('includes final scores in match end event', () => {
      const matchEndCb = vi.fn();
      handler.onMatchEnd(matchEndCb);

      handler.handleDisconnect('TESTROOM', 'player1', room);

      vi.advanceTimersByTime(30_000);

      const [, event]: [string, MatchEndEvent] = matchEndCb.mock.calls[0];
      expect(event.finalScores).toEqual([0, 0]);
    });

    it('cleans up disconnect state after timeout', () => {
      handler.onMatchEnd(() => {});
      handler.handleDisconnect('TESTROOM', 'player1', room);

      vi.advanceTimersByTime(30_000);

      expect(handler.getDisconnectState('TESTROOM')).toBeNull();
      expect(handler.isDisconnected('TESTROOM')).toBe(false);
    });

    it('does not fire timeout before 30 seconds', () => {
      const matchEndCb = vi.fn();
      handler.onMatchEnd(matchEndCb);

      handler.handleDisconnect('TESTROOM', 'player1', room);

      vi.advanceTimersByTime(29_999);
      expect(matchEndCb).not.toHaveBeenCalled();
    });
  });

  describe('getDisconnectState', () => {
    it('returns null when no disconnect is active', () => {
      expect(handler.getDisconnectState('TESTROOM')).toBeNull();
    });

    it('returns state after disconnect', () => {
      handler.handleDisconnect('TESTROOM', 'player1', room);

      const state = handler.getDisconnectState('TESTROOM');
      expect(state).not.toBeNull();
      expect(state!.disconnectedPlayerId).toBe('player1');
      expect(state!.remainingPlayerId).toBe('player2');
      expect(state!.timeoutMs).toBe(30_000);
    });

    it('returns null for unknown room', () => {
      expect(handler.getDisconnectState('UNKNOWN')).toBeNull();
    });
  });

  describe('cleanup', () => {
    it('removes disconnect state and clears timer', () => {
      const matchEndCb = vi.fn();
      handler.onMatchEnd(matchEndCb);

      handler.handleDisconnect('TESTROOM', 'player1', room);
      handler.cleanup('TESTROOM');

      expect(handler.getDisconnectState('TESTROOM')).toBeNull();

      // Timer should be cleared, no callback
      vi.advanceTimersByTime(31_000);
      expect(matchEndCb).not.toHaveBeenCalled();
    });

    it('does nothing for room with no disconnect state', () => {
      // Should not throw
      handler.cleanup('NONEXIST');
    });
  });

  describe('multiple rooms', () => {
    it('handles disconnections in separate rooms independently', () => {
      const room2 = createTestRoom('player3', 'player4');
      (room2 as any).roomId = 'ROOM2';

      handler.handleDisconnect('TESTROOM', 'player1', room);
      handler.handleDisconnect('ROOM2', 'player3', room2);

      expect(handler.isDisconnected('TESTROOM')).toBe(true);
      expect(handler.isDisconnected('ROOM2')).toBe(true);

      // Reconnect in one room
      handler.handleReconnect('TESTROOM', 'player1', room);

      expect(handler.isDisconnected('TESTROOM')).toBe(false);
      expect(handler.isDisconnected('ROOM2')).toBe(true);

      handler.cleanup('ROOM2');
    });
  });
});
