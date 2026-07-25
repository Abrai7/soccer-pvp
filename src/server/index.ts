import { createServer as createHttpServer } from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import { Server as SocketIOServer } from 'socket.io';
import { validateConfigOrExit } from './config-validator.js';
import { RoomManager } from './room-manager.js';
import { RateLimiter } from './rate-limiter.js';
import { DisconnectHandler } from './disconnect-handler.js';
import { DEFAULT_CONFIG } from '../shared/constants.js';
import { GameState } from '../shared/types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Creates and configures the Express + Socket.io server.
 * Validates configuration before accepting connections (Req 13.8).
 * Sets up event handlers for create_room, join_room, activate_power, disconnect.
 * Serves compiled client assets from dist/client (Req 8.1).
 *
 * Requirements: 8.1, 8.2, 8.3, 8.4, 3.7, 7.8, 13.8
 */
export function createServer(port: number) {
  // Requirement 13.8: Validate configuration before accepting connections
  validateConfigOrExit(DEFAULT_CONFIG);

  const app = express();
  const httpServer = createHttpServer(app);
  const io = new SocketIOServer(httpServer, {
    cors: { origin: '*' },
  });

  // Serve compiled client assets from dist/client (Req 8.1)
  const clientDir = path.join(__dirname, '../client');
  app.use(express.static(clientDir));

  // Serve index.html as the default route
  app.get('/', (_req, res) => {
    res.sendFile(path.join(clientDir, 'index.html'));
  });

  const roomManager = new RoomManager();
  const rateLimiter = new RateLimiter();
  const playerUsernames: Map<string, string> = new Map();
  const playerBalls: Map<string, string> = new Map();
  const disconnectHandler = new DisconnectHandler();

  // When disconnect timeout fires, notify the room and clean up
  disconnectHandler.onMatchEnd((roomId, event) => {
    io.to(roomId).emit('match_ended', event);
    const room = roomManager.getRoom(roomId);
    if (room && room.gameLoop) {
      room.gameLoop.stop();
    }
    roomManager.destroyRoom(roomId);
  });

  io.on('connection', (socket) => {
    // --- create_room ---
    socket.on('create_room', ({ username, ball }: { username?: string; ball?: string } = {}) => {
      const playerName = username || 'Player 1';
      const playerBall = ball || 'Trionda';
      const result = roomManager.createRoom(socket.id);
      if (result.error) {
        socket.emit('error', { message: result.error });
        return;
      }
      // Store username and ball choice for this player
      playerUsernames.set(socket.id, playerName);
      playerBalls.set(socket.id, playerBall);
      socket.join(result.roomId);
      socket.emit('room_created', { roomId: result.roomId });
    });

    // --- join_room ---
    socket.on('join_room', ({ roomId, username, ball }: { roomId: string; username?: string; ball?: string }) => {
      const playerName = username || 'Player 2';
      const playerBall = ball || 'Trionda';
      const result = roomManager.joinRoom(roomId, socket.id);
      if (!result.success) {
        // If room is full but there's a pending disconnect, treat as rejoin
        if (result.error === 'room_full') {
          const dState = disconnectHandler.getDisconnectState(roomId);
          if (dState) {
            // Redirect to rejoin logic
            socket.emit('rejoin_redirect', { roomId });
            // Trigger rejoin directly
            const room = roomManager.getRoom(roomId);
            if (room && room.engine) {
              const disconnectedId = dState.disconnectedPlayerId;
              roomManager.replacePlayer(roomId, disconnectedId, socket.id);

              // Transfer username and ball
              const oldUsername = playerUsernames.get(disconnectedId);
              const oldBall = playerBalls.get(disconnectedId);
              if (oldUsername) { playerUsernames.set(socket.id, oldUsername); playerUsernames.delete(disconnectedId); }
              if (oldBall) { playerBalls.set(socket.id, oldBall); playerBalls.delete(disconnectedId); }

              socket.join(roomId);
              disconnectHandler.handleReconnect(roomId, disconnectedId, room);

              const player0Id = room.players[0]!;
              const player1Id = room.players[1]!;
              const names: [string, string] = [
                playerUsernames.get(player0Id) || 'Player 1',
                playerUsernames.get(player1Id) || 'Player 2',
              ];
              const balls: [string, string] = [
                playerBalls.get(player0Id) || 'Trionda',
                playerBalls.get(player1Id) || 'Trionda',
              ];

              const playerIndex = room.players.indexOf(socket.id);
              room.gameLoop!.start(room.engine!, (state: GameState) => {
                io.to(roomId).emit('game_state', { ...state, playerNames: names, playerBalls: balls });
              });

              socket.emit('rejoined', {
                playerIndex,
                roomId,
                state: { ...room.engine!.getState(), playerNames: names, playerBalls: balls },
              });
              // Notify the other player that opponent reconnected
              socket.to(roomId).emit('opponent_reconnected');
              return;
            }
          }
        }
        socket.emit('error', { message: result.error });
        return;
      }

      // Store username and ball choice
      playerUsernames.set(socket.id, playerName);
      playerBalls.set(socket.id, playerBall);

      socket.join(roomId);
      socket.emit('joined', { playerIndex: result.playerIndex });

      // If room is full, start the game loop with broadcasting
      if (result.roomFull) {
        const room = roomManager.getRoom(roomId);
        if (room && room.engine && room.gameLoop) {
          const engine = room.engine;
          const gameLoop = room.gameLoop;

          // Resolve player names and ball choices for this room
          const player0Id = room.players[0]!;
          const player1Id = room.players[1]!;
          const names: [string, string] = [
            playerUsernames.get(player0Id) || 'Player 1',
            playerUsernames.get(player1Id) || 'Player 2',
          ];
          const balls: [string, string] = [
            playerBalls.get(player0Id) || 'Trionda',
            playerBalls.get(player1Id) || 'Trionda',
          ];

          // Wire up goal scored event (Req 3.7)
          engine.onGoalScored((event) => {
            io.to(roomId).emit('goal_scored', event);
          });

          // Wire up match end event (Req 7.8)
          engine.onMatchEnd((event) => {
            io.to(roomId).emit('match_ended', {
              ...event,
              finalState: { ...engine.getState(), playerNames: names, playerBalls: balls },
            });
          });

          // Start game loop - broadcast GameState every tick (Req 8.1)
          gameLoop.start(engine, (state: GameState) => {
            io.to(roomId).emit('game_state', { ...state, playerNames: names, playerBalls: balls });
          });
        }
      }
    });

    // --- activate_power ---
    socket.on('activate_power', ({ slotIndex }: { slotIndex: number }) => {
      const playerRoom = roomManager.findPlayerRoom(socket.id);
      if (!playerRoom) return;

      const { roomId, playerIndex } = playerRoom;
      const room = roomManager.getRoom(roomId);
      if (!room || !room.engine) return;

      if (!rateLimiter.canActivate(socket.id)) return;

      // Validate slot index
      if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex > 2) return;

      const result = room.engine.activatePowerAtSlot(playerIndex, socket.id, slotIndex);
      if (result.success) {
        rateLimiter.recordActivation(socket.id);
        // Broadcast power activation event to both players
        const playerName = playerUsernames.get(socket.id) || 'Player';
        io.to(roomId).emit('power_activated', {
          playerName,
          playerIndex,
          powerType: result.type,
        });
      }
    });

    // --- parry ---
    socket.on('parry', () => {
      const playerRoom = roomManager.findPlayerRoom(socket.id);
      if (!playerRoom) return;

      const { roomId, playerIndex } = playerRoom;
      const room = roomManager.getRoom(roomId);
      if (!room || !room.engine) return;

      room.engine.tryParry(playerIndex);
    });

    // --- disconnect ---
    socket.on('disconnect', () => {
      const playerRoom = roomManager.findPlayerRoom(socket.id);
      if (!playerRoom) return;

      const { roomId } = playerRoom;
      const room = roomManager.getRoom(roomId);

      if (room && room.engine) {
        // Active match — pause game but keep player slot reserved for reconnection
        disconnectHandler.handleDisconnect(roomId, socket.id, room);
        // Notify the remaining player
        io.to(roomId).emit('opponent_disconnected');
        // Don't remove from room — they might reconnect
      } else {
        // Waiting phase — just leave/destroy room
        roomManager.leaveRoom(roomId, socket.id);
      }
    });

    // --- rejoin_room (reconnection) ---
    socket.on('rejoin_room', ({ roomId }: { roomId: string }) => {
      const room = roomManager.getRoom(roomId);
      if (!room || !room.engine) {
        socket.emit('error', { message: 'room_not_found' });
        return;
      }

      // Check if there's a disconnect state for this room
      const disconnectState = disconnectHandler.getDisconnectState(roomId);
      if (!disconnectState) {
        socket.emit('error', { message: 'no_pending_reconnection' });
        return;
      }

      // Find which player slot the disconnected player was in
      const disconnectedId = disconnectState.disconnectedPlayerId;
      const playerIndex = room.players.indexOf(disconnectedId);
      if (playerIndex === -1) {
        socket.emit('error', { message: 'player_not_found' });
        return;
      }

      // Replace old socket ID with new one in room and tracking
      roomManager.replacePlayer(roomId, disconnectedId, socket.id);

      // Transfer username and ball choice
      const oldUsername = playerUsernames.get(disconnectedId);
      const oldBall = playerBalls.get(disconnectedId);
      if (oldUsername) {
        playerUsernames.set(socket.id, oldUsername);
        playerUsernames.delete(disconnectedId);
      }
      if (oldBall) {
        playerBalls.set(socket.id, oldBall);
        playerBalls.delete(disconnectedId);
      }

      // Join the socket.io room
      socket.join(roomId);

      // Resume the game
      disconnectHandler.handleReconnect(roomId, disconnectedId, room);

      // Resolve names and balls for broadcast
      const player0Id = room.players[0]!;
      const player1Id = room.players[1]!;
      const names: [string, string] = [
        playerUsernames.get(player0Id) || 'Player 1',
        playerUsernames.get(player1Id) || 'Player 2',
      ];
      const balls: [string, string] = [
        playerBalls.get(player0Id) || 'Trionda',
        playerBalls.get(player1Id) || 'Trionda',
      ];

      // Restart game loop broadcasting
      room.gameLoop!.start(room.engine!, (state: GameState) => {
        io.to(roomId).emit('game_state', { ...state, playerNames: names, playerBalls: balls });
      });

      // Send the reconnected player their info
      socket.emit('rejoined', {
        playerIndex,
        roomId,
        state: { ...room.engine!.getState(), playerNames: names, playerBalls: balls },
      });
      // Notify the other player that opponent reconnected
      socket.to(roomId).emit('opponent_reconnected');
    });
  });

  // Start listening
  const server = httpServer.listen(port);

  return { app, httpServer: server, io, roomManager, rateLimiter };
}

// If this file is run directly (not imported), start the server
const isMainModule = process.argv[1]?.endsWith('index.ts') || process.argv[1]?.endsWith('index.js');
if (isMainModule) {
  const PORT = parseInt(process.env.PORT || '3000', 10);
  const { httpServer } = createServer(PORT);
  console.log(`Soccer PvP server listening on port ${PORT}`);
}
