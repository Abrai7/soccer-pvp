import { describe, it, expect, beforeEach } from 'vitest';
import { RoomManager } from '../src/server/room-manager';

describe('RoomManager', () => {
  let rm: RoomManager;

  beforeEach(() => {
    rm = new RoomManager();
  });

  describe('createRoom', () => {
    it('creates a room and returns a room ID (Req 9.1)', () => {
      const result = rm.createRoom('player1');
      expect(result.error).toBeUndefined();
      expect(result.roomId).toBeDefined();
      expect(result.roomId!.length).toBeGreaterThanOrEqual(4);
      expect(result.roomId!.length).toBeLessThanOrEqual(8);
      expect(result.roomId).toMatch(/^[A-Z0-9]+$/);
    });

    it('generates unique room IDs for multiple rooms', () => {
      const ids = new Set<string>();
      for (let i = 0; i < 50; i++) {
        const result = rm.createRoom(`player-${i}`);
        expect(result.roomId).toBeDefined();
        ids.add(result.roomId!);
      }
      expect(ids.size).toBe(50);
    });

    it('returns already_in_room error if player is already in a room (Req 9.8)', () => {
      rm.createRoom('player1');
      const result = rm.createRoom('player1');
      expect(result.error).toBe('already_in_room');
      expect(result.roomId).toBeUndefined();
    });

    it('adds the creating player to the room', () => {
      const result = rm.createRoom('player1');
      const room = rm.getRoom(result.roomId!);
      expect(room).not.toBeNull();
      expect(room!.players[0]).toBe('player1');
      expect(room!.players[1]).toBeNull();
    });
  });

  describe('joinRoom', () => {
    it('allows a second player to join an existing room (Req 9.2)', () => {
      const { roomId } = rm.createRoom('player1') as { roomId: string };
      const result = rm.joinRoom(roomId, 'player2');
      expect(result.success).toBe(true);
      expect(result.playerIndex).toBe(1);
      expect(result.roomFull).toBe(true);
    });

    it('returns room_not_found for non-existent room (Req 9.3)', () => {
      const result = rm.joinRoom('NONEXIST', 'player1');
      expect(result.success).toBe(false);
      expect(result.error).toBe('room_not_found');
    });

    it('returns room_full when room already has 2 players (Req 9.4)', () => {
      const { roomId } = rm.createRoom('player1') as { roomId: string };
      rm.joinRoom(roomId, 'player2');
      const result = rm.joinRoom(roomId, 'player3');
      expect(result.success).toBe(false);
      expect(result.error).toBe('room_full');
    });

    it('returns already_in_room if player is already in another room (Req 9.8)', () => {
      rm.createRoom('player1');
      const { roomId } = rm.createRoom('player2') as { roomId: string };
      const result = rm.joinRoom(roomId, 'player1');
      expect(result.success).toBe(false);
      expect(result.error).toBe('already_in_room');
    });

    it('creates a GameEngine and GameLoop when room becomes full', () => {
      const { roomId } = rm.createRoom('player1') as { roomId: string };
      rm.joinRoom(roomId, 'player2');
      const room = rm.getRoom(roomId);
      expect(room!.engine).not.toBeNull();
      expect(room!.gameLoop).not.toBeNull();
    });

    it('starts countdown when both players join', () => {
      const { roomId } = rm.createRoom('player1') as { roomId: string };
      rm.joinRoom(roomId, 'player2');
      const room = rm.getRoom(roomId);
      expect(room!.engine!.getMatchPhase()).toBe('countdown');
    });

    it('does not create engine when only one player has joined', () => {
      const { roomId } = rm.createRoom('player1') as { roomId: string };
      const room = rm.getRoom(roomId);
      expect(room!.engine).toBeNull();
      expect(room!.gameLoop).toBeNull();
    });
  });

  describe('leaveRoom', () => {
    it('destroys room when player leaves during waiting phase (Req 9.9)', () => {
      const { roomId } = rm.createRoom('player1') as { roomId: string };
      rm.leaveRoom(roomId, 'player1');
      expect(rm.getRoom(roomId)).toBeNull();
      expect(rm.getRoomCount()).toBe(0);
    });

    it('removes player from room after game has started', () => {
      const { roomId } = rm.createRoom('player1') as { roomId: string };
      rm.joinRoom(roomId, 'player2');
      rm.leaveRoom(roomId, 'player2');
      const room = rm.getRoom(roomId);
      expect(room).not.toBeNull();
      expect(room!.players[1]).toBeNull();
    });

    it('clears player room tracking on leave', () => {
      const { roomId } = rm.createRoom('player1') as { roomId: string };
      rm.leaveRoom(roomId, 'player1');
      expect(rm.findPlayerRoom('player1')).toBeNull();
    });

    it('does nothing for non-existent room', () => {
      // Should not throw
      rm.leaveRoom('NONEXIST', 'player1');
    });

    it('does nothing for player not in the room', () => {
      const { roomId } = rm.createRoom('player1') as { roomId: string };
      rm.leaveRoom(roomId, 'player2');
      const room = rm.getRoom(roomId);
      expect(room!.players[0]).toBe('player1');
    });
  });

  describe('findPlayerRoom', () => {
    it('returns room info for a player in a room', () => {
      const { roomId } = rm.createRoom('player1') as { roomId: string };
      const found = rm.findPlayerRoom('player1');
      expect(found).not.toBeNull();
      expect(found!.roomId).toBe(roomId);
      expect(found!.playerIndex).toBe(0);
    });

    it('returns correct playerIndex for second player', () => {
      const { roomId } = rm.createRoom('player1') as { roomId: string };
      rm.joinRoom(roomId, 'player2');
      const found = rm.findPlayerRoom('player2');
      expect(found).not.toBeNull();
      expect(found!.roomId).toBe(roomId);
      expect(found!.playerIndex).toBe(1);
    });

    it('returns null for a player not in any room', () => {
      expect(rm.findPlayerRoom('unknown')).toBeNull();
    });

    it('returns null after player leaves', () => {
      const { roomId } = rm.createRoom('player1') as { roomId: string };
      rm.leaveRoom(roomId, 'player1');
      expect(rm.findPlayerRoom('player1')).toBeNull();
    });
  });

  describe('getRoom', () => {
    it('returns room for a valid room ID', () => {
      const { roomId } = rm.createRoom('player1') as { roomId: string };
      const room = rm.getRoom(roomId);
      expect(room).not.toBeNull();
      expect(room!.roomId).toBe(roomId);
    });

    it('returns null for an invalid room ID', () => {
      expect(rm.getRoom('NOPE')).toBeNull();
    });
  });

  describe('destroyRoom', () => {
    it('removes the room completely', () => {
      const { roomId } = rm.createRoom('player1') as { roomId: string };
      rm.joinRoom(roomId, 'player2');
      rm.destroyRoom(roomId);
      expect(rm.getRoom(roomId)).toBeNull();
      expect(rm.getRoomCount()).toBe(0);
    });

    it('cleans up player tracking for all players in room', () => {
      const { roomId } = rm.createRoom('player1') as { roomId: string };
      rm.joinRoom(roomId, 'player2');
      rm.destroyRoom(roomId);
      expect(rm.findPlayerRoom('player1')).toBeNull();
      expect(rm.findPlayerRoom('player2')).toBeNull();
    });

    it('does nothing for non-existent room', () => {
      // Should not throw
      rm.destroyRoom('NONEXIST');
    });

    it('allows players to create/join new rooms after room is destroyed', () => {
      const { roomId } = rm.createRoom('player1') as { roomId: string };
      rm.destroyRoom(roomId);
      const result = rm.createRoom('player1');
      expect(result.roomId).toBeDefined();
      expect(result.error).toBeUndefined();
    });
  });

  describe('integration scenarios', () => {
    it('full room lifecycle: create, join, start, leave, destroy', () => {
      // Player 1 creates
      const { roomId } = rm.createRoom('p1') as { roomId: string };
      expect(rm.getRoomCount()).toBe(1);

      // Player 2 joins
      const joinResult = rm.joinRoom(roomId, 'p2');
      expect(joinResult.success).toBe(true);
      expect(joinResult.roomFull).toBe(true);

      // Game should be initialized
      const room = rm.getRoom(roomId);
      expect(room!.engine).not.toBeNull();

      // Destroy room
      rm.destroyRoom(roomId);
      expect(rm.getRoomCount()).toBe(0);
      expect(rm.findPlayerRoom('p1')).toBeNull();
      expect(rm.findPlayerRoom('p2')).toBeNull();
    });

    it('player cannot join own room again', () => {
      const { roomId } = rm.createRoom('player1') as { roomId: string };
      const result = rm.joinRoom(roomId, 'player1');
      expect(result.success).toBe(false);
      expect(result.error).toBe('already_in_room');
    });

    it('waiting room destroyed on creator disconnect frees the room ID', () => {
      const { roomId } = rm.createRoom('player1') as { roomId: string };
      rm.leaveRoom(roomId, 'player1');
      // Room is gone
      expect(rm.getRoom(roomId)).toBeNull();
      // Another player can create a room
      const result = rm.createRoom('player2');
      expect(result.roomId).toBeDefined();
    });
  });
});
