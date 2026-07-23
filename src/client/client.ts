import { io, Socket } from 'socket.io-client';
import { GameState } from '../shared/types.js';
import {
  drawArena,
  drawBalls,
  drawPowerUps,
  drawCountdown,
  drawHUD,
  isDarkened,
  renderDarkenOverlay,
  acceptState,
  markRendered,
} from './renderer.js';

// --- State ---
let currentState: GameState | null = null;
let currentFrameId: number = 0;
let myPlayerIndex: number = -1;
let myPlayerId: string = '';
let currentRoomId: string = '';
let socket: Socket;

// --- DOM Elements ---
const canvas = document.getElementById('game') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
const lobbyEl = document.getElementById('lobby') as HTMLDivElement;
const roomInput = document.getElementById('room-input') as HTMLInputElement;
const createBtn = document.getElementById('create-btn') as HTMLButtonElement;
const joinBtn = document.getElementById('join-btn') as HTMLButtonElement;
const powerBtn = document.getElementById('power-btn') as HTMLButtonElement;
const controlsEl = document.getElementById('controls') as HTMLDivElement;
const statusEl = document.getElementById('status') as HTMLParagraphElement;

// --- Power Activation Helper ---
function emitActivatePower(): void {
  if (myPlayerIndex < 0) return; // Not in a game yet
  socket.emit('activate_power');

  // Visual feedback: brief highlight on power button
  powerBtn.classList.add('power-activated');
  setTimeout(() => {
    powerBtn.classList.remove('power-activated');
  }, 150);
}

// --- Socket.io Connection ---
function connect(): void {
  socket = io(window.location.origin);

  socket.on('connect', () => {
    myPlayerId = socket.id ?? '';
    // Remove reconnecting status if it was set from a previous disconnect
    if (statusEl.classList.contains('reconnecting')) {
      statusEl.classList.remove('reconnecting');
      statusEl.textContent = 'Reconnected!';
    } else {
      statusEl.textContent = 'Connected. Create or join a room.';
    }
  });

  // Room created event
  socket.on('room_created', (data: { roomId: string }) => {
    currentRoomId = data.roomId;
    myPlayerIndex = 0; // Room creator is always player 0
    statusEl.textContent = `Room created: ${data.roomId} \u2014 share this code with your opponent!`;
    roomInput.value = data.roomId;
  });

  // Joined room event
  socket.on('joined', (data: { playerIndex: number; roomId?: string }) => {
    myPlayerIndex = data.playerIndex;
    if (data.roomId) {
      currentRoomId = data.roomId;
    }
    statusEl.textContent = currentRoomId
      ? `Joined as Player ${myPlayerIndex + 1} (Room: ${currentRoomId}). Waiting for game to start...`
      : `Joined as Player ${myPlayerIndex + 1}. Waiting for game to start...`;
    showGame();
  });

  // Game state broadcast — with out-of-order guard (Req 8.6)
  socket.on('game_state', (state: GameState) => {
    const accepted = acceptState(state, currentState);
    if (accepted) {
      currentState = accepted.state;
      currentFrameId = accepted.frameId;
      // Show game canvas on first game_state (handles room creator who never gets 'joined')
      if (lobbyEl.style.display !== 'none') {
        showGame();
      }
    }
  });

  // Goal scored event
  socket.on('goal_scored', (event: { scoringPlayerIndex: number; scoringPlayerId: string }) => {
    const isMyGoal = event.scoringPlayerId === myPlayerId;
    statusEl.textContent = isMyGoal ? 'You scored!' : 'Opponent scored!';
  });

  // Match ended event
  socket.on('match_ended', (event: { winnerId: string | null; finalScores: [number, number] }) => {
    if (event.winnerId === null) {
      statusEl.textContent = 'Match ended in a draw!';
    } else if (event.winnerId === myPlayerId) {
      statusEl.textContent = `You win! Final: ${event.finalScores[0]} - ${event.finalScores[1]}`;
    } else {
      statusEl.textContent = `You lose! Final: ${event.finalScores[0]} - ${event.finalScores[1]}`;
    }
  });

  // Error event
  socket.on('error', (data: { message: string }) => {
    statusEl.textContent = `Error: ${data.message}`;
  });

  // Disconnection handling
  socket.on('disconnect', (reason: string) => {
    statusEl.textContent = `Disconnected (${reason}). Attempting to reconnect...`;
    statusEl.classList.add('reconnecting');
  });
}

// --- Lobby UI ---
function showGame(): void {
  lobbyEl.style.display = 'none';
  canvas.style.display = 'block';
  controlsEl.style.display = 'flex';
}

createBtn.addEventListener('click', () => {
  socket.emit('create_room');
});

joinBtn.addEventListener('click', () => {
  const roomId = roomInput.value.trim();
  if (!roomId) {
    statusEl.textContent = 'Please enter a room code.';
    return;
  }
  socket.emit('join_room', { roomId });
});

// --- Power Activation ---
powerBtn.addEventListener('click', () => {
  emitActivatePower();
});

// --- Keyboard Input ---
document.addEventListener('keydown', (e: KeyboardEvent) => {
  // Activate power on spacebar or 'P' key
  if (e.code === 'Space' || e.code === 'KeyP') {
    // Prevent default to avoid scrolling on spacebar
    e.preventDefault();
    emitActivatePower();
  }
});

// --- Canvas Rendering ---

/**
 * Sets up the canvas context with a center-origin coordinate system.
 * After this, (0, 0) is at the center of the canvas.
 */
function setupCanvas(): void {
  ctx.setTransform(1, 0, 0, 1, 0, 0); // Reset transform
  ctx.translate(canvas.width / 2, canvas.height / 2);
}

/**
 * Main render loop. Renders the current game state when available.
 * Implements Req 8.5 (frame skip): requestAnimationFrame inherently renders
 * the latest state on vsync — if currentState changes before render completes,
 * the next frame simply renders the most recent state.
 */
function render(): void {
  // Reset transform and clear
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  if (currentState) {
    const darkened = isDarkened(currentState, myPlayerId);

    if (darkened) {
      // Darken effect (Req 10.5): hide arena/balls/gap, keep power-ups and HUD visible
      renderDarkenOverlay(ctx, canvas.width, canvas.height);

      // Set up center-origin for power-up drawing
      setupCanvas();
      drawPowerUps(ctx, currentState.powerUps);
    } else {
      // Normal rendering: set up center-origin coordinate system
      setupCanvas();

      // Draw arena boundary with gap
      drawArena(ctx, currentState.gap);

      // Draw power-up spawns
      drawPowerUps(ctx, currentState.powerUps);

      // Draw both balls (with frozen overlay if applicable)
      drawBalls(ctx, currentState.balls, myPlayerIndex);

      // Draw countdown number during countdown phase
      if (currentState.matchPhase === 'countdown') {
        drawCountdown(ctx, currentState.timeRemaining);
      }
    }

    // HUD is always rendered (regardless of darken state) - Req 10.4
    drawHUD(ctx, currentState, myPlayerIndex, canvas.width, canvas.height);

    // Mark this frame as rendered for out-of-order detection
    markRendered(currentFrameId);
  } else {
    // No state yet - draw waiting message
    setupCanvas();
    ctx.fillStyle = '#666';
    ctx.font = '18px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Waiting for game state...', 0, 0);
  }

  requestAnimationFrame(render);
}

// --- Exports for testing/external access ---
export { myPlayerIndex, currentState, currentRoomId };

// --- Initialize ---
connect();
requestAnimationFrame(render);
