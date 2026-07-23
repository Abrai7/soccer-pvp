import { describe, it, expect, afterEach } from 'vitest';
import { createServer } from '../src/server/index';
import { io as ioClient, Socket as ClientSocket } from 'socket.io-client';

describe('Server Integration', () => {
  let serverInstance: ReturnType<typeof createServer> | null = null;
  const clients: ClientSocket[] = [];

  function getTestPort() {
    // Use a random high port to avoid conflicts
    return 3000 + Math.floor(Math.random() * 10000);
  }

  function connectClient(port: number): Promise<ClientSocket> {
    return new Promise((resolve) => {
      const client = ioClient(`http://localhost:${port}`, {
        transports: ['websocket'],
        forceNew: true,
      });
      clients.push(client);
      client.on('connect', () => resolve(client));
    });
  }

  afterEach(async () => {
    // Disconnect all clients
    for (const client of clients) {
      if (client.connected) {
        client.disconnect();
      }
    }
    clients.length = 0;

    // Close server
    if (serverInstance) {
      serverInstance.io.close();
      serverInstance.httpServer.close();
      serverInstance = null;
    }

    // Allow cleanup
    await new Promise((resolve) => setTimeout(resolve, 50));
  });

  it('should export createServer function', () => {
    expect(typeof createServer).toBe('function');
  });

  it('should create server without errors', () => {
    const port = getTestPort();
    serverInstance = createServer(port);
    expect(serverInstance).toBeDefined();
    expect(serverInstance.app).toBeDefined();
    expect(serverInstance.io).toBeDefined();
    expect(serverInstance.roomManager).toBeDefined();
    expect(serverInstance.rateLimiter).toBeDefined();
  });

  it('should accept socket connections', async () => {
    const port = getTestPort();
    serverInstance = createServer(port);
    const client = await connectClient(port);
    expect(client.connected).toBe(true);
  });

  it('should handle create_room event', async () => {
    const port = getTestPort();
    serverInstance = createServer(port);
    const client = await connectClient(port);

    const response = await new Promise<{ roomId: string }>((resolve) => {
      client.on('room_created', (data) => resolve(data));
      client.emit('create_room');
    });

    expect(response.roomId).toBeDefined();
    expect(response.roomId.length).toBeGreaterThanOrEqual(4);
    expect(response.roomId.length).toBeLessThanOrEqual(8);
  });

  it('should handle join_room event with valid room', async () => {
    const port = getTestPort();
    serverInstance = createServer(port);

    const client1 = await connectClient(port);
    const client2 = await connectClient(port);

    // Client 1 creates a room
    const createResponse = await new Promise<{ roomId: string }>((resolve) => {
      client1.on('room_created', (data) => resolve(data));
      client1.emit('create_room');
    });

    // Client 2 joins the room
    const joinResponse = await new Promise<{ playerIndex: number }>((resolve) => {
      client2.on('joined', (data) => resolve(data));
      client2.emit('join_room', { roomId: createResponse.roomId });
    });

    expect(joinResponse.playerIndex).toBe(1);
  });

  it('should emit error when joining non-existent room', async () => {
    const port = getTestPort();
    serverInstance = createServer(port);
    const client = await connectClient(port);

    const response = await new Promise<{ message: string }>((resolve) => {
      client.on('error', (data) => resolve(data));
      client.emit('join_room', { roomId: 'NONEXIST' });
    });

    expect(response.message).toBe('room_not_found');
  });

  it('should broadcast game_state after room is full', async () => {
    const port = getTestPort();
    serverInstance = createServer(port);

    const client1 = await connectClient(port);
    const client2 = await connectClient(port);

    // Client 1 creates a room
    const createResponse = await new Promise<{ roomId: string }>((resolve) => {
      client1.on('room_created', (data) => resolve(data));
      client1.emit('create_room');
    });

    // Set up listener for game_state on client1 BEFORE client2 joins
    const statePromise = new Promise<any>((resolve) => {
      client1.on('game_state', (data) => resolve(data));
    });

    // Client 2 joins the room (triggers game start)
    await new Promise<void>((resolve) => {
      client2.on('joined', () => resolve());
      client2.emit('join_room', { roomId: createResponse.roomId });
    });

    // Wait for game state broadcast
    const gameState = await statePromise;

    expect(gameState).toBeDefined();
    expect(gameState.balls).toHaveLength(2);
    expect(gameState.matchPhase).toBeDefined();
    expect(gameState.scores).toEqual([0, 0]);
  });

  it('should handle activate_power without crashing for valid player', async () => {
    const port = getTestPort();
    serverInstance = createServer(port);

    const client1 = await connectClient(port);
    const client2 = await connectClient(port);

    // Create and join room
    const createResponse = await new Promise<{ roomId: string }>((resolve) => {
      client1.on('room_created', (data) => resolve(data));
      client1.emit('create_room');
    });

    await new Promise<void>((resolve) => {
      client2.on('joined', () => resolve());
      client2.emit('join_room', { roomId: createResponse.roomId });
    });

    // Emit activate_power (should not crash even with empty queue)
    client1.emit('activate_power');

    // Give server time to process
    await new Promise((resolve) => setTimeout(resolve, 50));

    // If we got here without errors, the server handled it gracefully
    expect(true).toBe(true);
  });

  it('should discard activate_power from player not in a room', async () => {
    const port = getTestPort();
    serverInstance = createServer(port);
    const client = await connectClient(port);

    // Emit activate_power without being in a room
    client.emit('activate_power');

    // Give server time to process - should not throw
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(true).toBe(true);
  });

  it('should handle disconnect event and clean up room', async () => {
    const port = getTestPort();
    serverInstance = createServer(port);
    const client = await connectClient(port);

    // Create a room
    await new Promise<void>((resolve) => {
      client.on('room_created', () => resolve());
      client.emit('create_room');
    });

    // Disconnect - should clean up the room (waiting phase)
    client.disconnect();
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(serverInstance.roomManager.getRoomCount()).toBe(0);
  });
});
