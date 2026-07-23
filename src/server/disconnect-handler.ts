import { MatchEndEvent } from '../shared/types.js';
import { Room } from './room-manager.js';
import { GameLoop } from './game-loop.js';

/**
 * Tracks the state of a player disconnection within a room.
 */
export interface DisconnectState {
  disconnectedPlayerId: string;
  remainingPlayerId: string;
  timeoutTimer: ReturnType<typeof setTimeout>;
  timeoutMs: number;
}

/**
 * DisconnectHandler manages player disconnections and reconnections
 * during active matches. When a player disconnects:
 * 1. Physics, match timer, and power-up spawning are paused (game loop stopped)
 * 2. A 30-second reconnection timer starts
 * 3. If the player reconnects, the game resumes from the exact state
 * 4. If timeout expires, the remaining connected player wins
 *
 * Requirements: 9.5, 9.6, 9.7
 */
export class DisconnectHandler {
  private disconnectStates: Map<string, DisconnectState> = new Map();
  private static readonly RECONNECT_TIMEOUT_MS = 30_000;

  private matchEndCallback: ((roomId: string, event: MatchEndEvent) => void) | null = null;

  /**
   * Registers a callback for when a match ends due to disconnect timeout.
   */
  onMatchEnd(callback: (roomId: string, event: MatchEndEvent) => void): void {
    this.matchEndCallback = callback;
  }

  /**
   * Handles a player disconnecting during an active match.
   * Pauses the game loop and starts the reconnection timer.
   *
   * Requirement 9.5: Pause physics, match timer, and power-up spawning on disconnect.
   */
  handleDisconnect(roomId: string, playerId: string, room: Room): void {
    // Don't handle if already tracking a disconnect for this room
    if (this.disconnectStates.has(roomId)) return;

    // Determine the remaining player
    const remainingPlayerId = room.players[0] === playerId
      ? room.players[1]
      : room.players[0];

    if (!remainingPlayerId) return;

    // Pause the game loop (stops physics, match timer, power-up spawning)
    if (room.gameLoop) {
      room.gameLoop.stop();
    }

    // Start 30-second reconnection timer
    const timeoutTimer = setTimeout(() => {
      this.handleTimeout(roomId, room);
    }, DisconnectHandler.RECONNECT_TIMEOUT_MS);

    const state: DisconnectState = {
      disconnectedPlayerId: playerId,
      remainingPlayerId,
      timeoutTimer,
      timeoutMs: DisconnectHandler.RECONNECT_TIMEOUT_MS,
    };

    this.disconnectStates.set(roomId, state);
  }

  /**
   * Handles a player reconnecting to an active match.
   * Resumes the game loop from the exact state at time of disconnection.
   *
   * Requirement 9.6: Resume from exact state on reconnect.
   */
  handleReconnect(roomId: string, playerId: string, room: Room): void {
    const state = this.disconnectStates.get(roomId);
    if (!state) return;

    // Only the disconnected player can reconnect
    if (state.disconnectedPlayerId !== playerId) return;

    // Clear the timeout timer
    clearTimeout(state.timeoutTimer);

    // Remove disconnect state
    this.disconnectStates.delete(roomId);

    // Resume the game loop from exact state (engine state was preserved)
    if (room.gameLoop && room.engine) {
      room.gameLoop.start(room.engine, () => {});
    }
  }

  /**
   * Returns the current disconnect state for a room, or null if no active disconnect.
   */
  getDisconnectState(roomId: string): DisconnectState | null {
    return this.disconnectStates.get(roomId) ?? null;
  }

  /**
   * Checks if a room currently has a disconnected player.
   */
  isDisconnected(roomId: string): boolean {
    return this.disconnectStates.has(roomId);
  }

  /**
   * Cleans up disconnect state for a room (e.g., when the room is destroyed).
   */
  cleanup(roomId: string): void {
    const state = this.disconnectStates.get(roomId);
    if (state) {
      clearTimeout(state.timeoutTimer);
      this.disconnectStates.delete(roomId);
    }
  }

  // ---------- Private methods ----------

  /**
   * Handles the reconnection timeout expiring.
   * Declares the remaining connected player as winner and ends the match.
   *
   * Requirement 9.7: Declare connected player as winner on timeout.
   */
  private handleTimeout(roomId: string, room: Room): void {
    const state = this.disconnectStates.get(roomId);
    if (!state) return;

    // End the match — declare remaining player as winner
    if (room.engine) {
      const gameState = room.engine.getState();
      const matchEndEvent: MatchEndEvent = {
        winnerId: state.remainingPlayerId,
        finalScores: gameState.scores,
        reason: 'disconnect_timeout',
      };

      // Emit match end event
      if (this.matchEndCallback) {
        this.matchEndCallback(roomId, matchEndEvent);
      }
    }

    // Clean up disconnect state
    this.disconnectStates.delete(roomId);
  }
}
