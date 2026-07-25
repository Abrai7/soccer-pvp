import { JoinResult } from '../shared/types.js';
import { DEFAULT_CONFIG } from '../shared/constants.js';
import { GameEngine } from './game-engine.js';
import { GameLoop } from './game-loop.js';

/**
 * Internal room structure tracking players, engine, and game loop.
 */
export interface Room {
  roomId: string;
  players: [string | null, string | null];
  engine: GameEngine | null;
  gameLoop: GameLoop | null;
}

/**
 * RoomManager manages multiplayer rooms, player connections,
 * and routes messages between clients and game instances.
 *
 * Requirements: 9.1, 9.2, 9.3, 9.4, 9.8, 9.9
 */
export class RoomManager {
  private rooms: Map<string, Room> = new Map();
  private playerToRoom: Map<string, string> = new Map();

  private static readonly ROOM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  private static readonly ROOM_CODE_LENGTH = 6;

  /**
   * Creates a new room and adds the player to it.
   * Returns the generated room ID (4-8 alphanumeric chars).
   * Returns null with error if the player is already in a room.
   *
   * Requirement 9.1: Generate unique room ID, 4-8 alphanumeric chars.
   * Requirement 9.8: Return error if player already in a room.
   */
  createRoom(playerId: string): { roomId: string; error?: undefined } | { roomId?: undefined; error: 'already_in_room' } {
    // Check if player is already in a room (Req 9.8)
    if (this.playerToRoom.has(playerId)) {
      return { error: 'already_in_room' };
    }

    // Generate unique room code
    const roomId = this.generateUniqueRoomCode();

    // Create the room
    const room: Room = {
      roomId,
      players: [playerId, null],
      engine: null,
      gameLoop: null,
    };

    this.rooms.set(roomId, room);
    this.playerToRoom.set(playerId, roomId);

    return { roomId };
  }

  /**
   * Joins a player to an existing room.
   * Returns JoinResult with success/error info.
   *
   * Requirement 9.2: Verify room exists and has fewer than 2 players.
   * Requirement 9.3: Return room_not_found if room doesn't exist.
   * Requirement 9.4: Return room_full if room already has 2 players.
   * Requirement 9.8: Return already_in_room if player is in another room.
   */
  joinRoom(roomId: string, playerId: string): JoinResult {
    // Check if player is already in a room (Req 9.8)
    if (this.playerToRoom.has(playerId)) {
      return { success: false, error: 'already_in_room' };
    }

    // Check if room exists (Req 9.3)
    const room = this.rooms.get(roomId);
    if (!room) {
      return { success: false, error: 'room_not_found' };
    }

    // Check if room is full (Req 9.4)
    const emptySlot = room.players.indexOf(null);
    if (emptySlot === -1) {
      return { success: false, error: 'room_full' };
    }

    // Add player to the room
    room.players[emptySlot as 0 | 1] = playerId;
    this.playerToRoom.set(playerId, roomId);

    const roomFull = room.players[0] !== null && room.players[1] !== null;

    // If room is now full, create the game engine and game loop
    if (roomFull) {
      const player1Id = room.players[0]!;
      const player2Id = room.players[1]!;

      room.engine = new GameEngine(DEFAULT_CONFIG, player1Id, player2Id);
      room.gameLoop = new GameLoop(DEFAULT_CONFIG.tickRate);

      // Start the countdown
      room.engine.startCountdown();
    }

    return {
      success: true,
      playerIndex: emptySlot,
      roomFull,
    };
  }

  /**
   * Removes a player from a room.
   * If the match phase is waiting (before opponent joins), destroy the room entirely.
   *
   * Requirement 9.9: Destroy room if player disconnects during waiting phase.
   */
  leaveRoom(roomId: string, playerId: string): void {
    const room = this.rooms.get(roomId);
    if (!room) return;

    const playerIndex = room.players.indexOf(playerId);
    if (playerIndex === -1) return;

    // Remove player from tracking
    this.playerToRoom.delete(playerId);

    // If no engine exists (waiting phase), destroy the room entirely (Req 9.9)
    if (!room.engine) {
      this.destroyRoom(roomId);
      return;
    }

    // Otherwise just remove the player from the slot
    room.players[playerIndex as 0 | 1] = null;
  }

  /**
   * Finds which room a player is in.
   * Returns the roomId and playerIndex, or null if not in any room.
   */
  findPlayerRoom(playerId: string): { roomId: string; playerIndex: number } | null {
    const roomId = this.playerToRoom.get(playerId);
    if (!roomId) return null;

    const room = this.rooms.get(roomId);
    if (!room) return null;

    const playerIndex = room.players.indexOf(playerId);
    if (playerIndex === -1) return null;

    return { roomId, playerIndex };
  }

  /**
   * Returns the room state or null if not found.
   */
  getRoom(roomId: string): Room | null {
    return this.rooms.get(roomId) ?? null;
  }

  /**
   * Destroys a room entirely, cleaning up engine, game loop, and player mappings.
   */
  destroyRoom(roomId: string): void {
    const room = this.rooms.get(roomId);
    if (!room) return;

    // Stop game loop if running
    if (room.gameLoop) {
      room.gameLoop.stop();
    }

    // Remove all players from tracking
    for (const playerId of room.players) {
      if (playerId) {
        this.playerToRoom.delete(playerId);
      }
    }

    // Remove the room
    this.rooms.delete(roomId);
  }

  /**
   * Returns the number of active rooms (for testing/monitoring).
   */
  getRoomCount(): number {
    return this.rooms.size;
  }

  /**
   * Replaces an old player ID with a new one in a room (for reconnection).
   * Updates both the room's player slot and the playerToRoom mapping.
   */
  replacePlayer(roomId: string, oldPlayerId: string, newPlayerId: string): boolean {
    const room = this.rooms.get(roomId);
    if (!room) return false;

    const playerIndex = room.players.indexOf(oldPlayerId);
    if (playerIndex === -1) return false;

    room.players[playerIndex as 0 | 1] = newPlayerId;
    this.playerToRoom.delete(oldPlayerId);
    this.playerToRoom.set(newPlayerId, roomId);
    return true;
  }

  // ---------- Private methods ----------

  /**
   * Generates a unique room code (4-8 alphanumeric characters).
   * Retries until a unique code is produced.
   */
  private generateUniqueRoomCode(): string {
    let code: string;
    let attempts = 0;
    do {
      code = this.generateRoomCode();
      attempts++;
      // Safety: if somehow all codes are taken (extremely unlikely), increase length
      if (attempts > 100) {
        code = this.generateRoomCode(8);
        break;
      }
    } while (this.rooms.has(code));
    return code;
  }

  private generateRoomCode(length: number = RoomManager.ROOM_CODE_LENGTH): string {
    let code = '';
    for (let i = 0; i < length; i++) {
      const index = Math.floor(Math.random() * RoomManager.ROOM_CODE_CHARS.length);
      code += RoomManager.ROOM_CODE_CHARS[index];
    }
    return code;
  }
}
