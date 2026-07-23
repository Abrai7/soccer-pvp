import { createServer as createHttpServer } from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import { Server as SocketIOServer } from 'socket.io';
import { validateConfigOrExit } from './config-validator.js';
import { RoomManager } from './room-manager.js';
import { RateLimiter } from './rate-limiter.js';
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

  io.on('connection', (socket) => {
    // --- create_room ---
    socket.on('create_room', () => {
      const result = roomManager.createRoom(socket.id);
      if (result.error) {
        socket.emit('error', { message: result.error });
        return;
      }
      socket.join(result.roomId);
      socket.emit('room_created', { roomId: result.roomId });
    });

    // --- join_room ---
    socket.on('join_room', ({ roomId }: { roomId: string }) => {
      const result = roomManager.joinRoom(roomId, socket.id);
      if (!result.success) {
        socket.emit('error', { message: result.error });
        return;
      }

      socket.join(roomId);
      socket.emit('joined', { playerIndex: result.playerIndex });

      // If room is full, start the game loop with broadcasting
      if (result.roomFull) {
        const room = roomManager.getRoom(roomId);
        if (room && room.engine && room.gameLoop) {
          const engine = room.engine;
          const gameLoop = room.gameLoop;

          // Wire up goal scored event (Req 3.7)
          engine.onGoalScored((event) => {
            io.to(roomId).emit('goal_scored', event);
          });

          // Wire up match end event (Req 7.8)
          engine.onMatchEnd((event) => {
            io.to(roomId).emit('match_ended', {
              ...event,
              finalState: engine.getState(),
            });
          });

          // Start game loop - broadcast GameState every tick (Req 8.1)
          gameLoop.start(engine, (state: GameState) => {
            io.to(roomId).emit('game_state', state);
          });
        }
      }
    });

    // --- activate_power ---
    socket.on('activate_power', () => {
      // Validate player identity and room membership (Req 8.2, 8.3)
      const playerRoom = roomManager.findPlayerRoom(socket.id);
      if (!playerRoom) {
        // Discard event - player not in a room
        return;
      }

      const { roomId, playerIndex } = playerRoom;
      const room = roomManager.getRoom(roomId);
      if (!room || !room.engine) {
        // Discard event - no active game
        return;
      }

      // Check rate limiter (Req 12.1, 12.2, 12.3)
      if (!rateLimiter.canActivate(socket.id)) {
        return;
      }

      // Activate power
      const result = room.engine.activatePower(playerIndex, socket.id);
      if (result.success) {
        rateLimiter.recordActivation(socket.id);
      }
    });

    // --- disconnect ---
    socket.on('disconnect', () => {
      const playerRoom = roomManager.findPlayerRoom(socket.id);
      if (playerRoom) {
        roomManager.leaveRoom(playerRoom.roomId, socket.id);
      }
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
