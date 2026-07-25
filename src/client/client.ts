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
  updateBallRotations,
} from './renderer.js';

// --- State ---
let currentState: GameState | null = null;
let currentFrameId: number = 0;
let myPlayerIndex: number = -1;
let myPlayerId: string = '';
let currentRoomId: string = '';
let socket: Socket;

// --- Event text (shown between queues) ---
let eventText: string = '';
let eventTextTimer: number = 0;
const EVENT_TEXT_DURATION = 3000; // ms

function setEventText(text: string): void {
  eventText = text;
  eventTextTimer = Date.now() + EVENT_TEXT_DURATION;
}

function getEventText(): string {
  if (Date.now() > eventTextTimer) return '';
  return eventText;
}

// Power type display names
const POWER_DISPLAY_NAMES: Record<string, string> = {
  freeze: '❄ Freeze',
  darken: '● Hide',
  widen_gap: '↔ Stretch',
  block_gap: '🚫 Block',
  reverse_queue: '🔄 Reverse Queue',
  reverse_score: '👑 Reverse Score',
  steal_power: '🫳 Steal Power',
  move_gap: '🎯 Move Gap',
  spin_gap: '🌀 Spin Gap',
  magnet: '🧲 Magnet',
};

// --- DOM Elements ---
const canvas = document.getElementById('game') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
const lobbyEl = document.getElementById('lobby') as HTMLDivElement;
const usernameInput = document.getElementById('username-input') as HTMLInputElement;
const roomInput = document.getElementById('room-input') as HTMLInputElement;
const createBtn = document.getElementById('create-btn') as HTMLButtonElement;
const joinBtn = document.getElementById('join-btn') as HTMLButtonElement;
const statusEl = document.getElementById('status') as HTMLParagraphElement;
const ballRail = document.getElementById('ball-rail') as HTMLDivElement;

// --- Ball Selection ---
let selectedBall = 'Trionda';

ballRail.addEventListener('click', (e: MouseEvent) => {
  const target = (e.target as HTMLElement).closest('.ball-option') as HTMLElement | null;
  if (!target) return;
  const ballName = target.dataset.ball;
  if (!ballName) return;

  selectedBall = ballName;
  ballRail.querySelectorAll('.ball-option').forEach(el => el.classList.remove('selected'));
  target.classList.add('selected');
});

// --- Tutorial Navigation ---
const tutorialBtn = document.getElementById('tutorial-btn') as HTMLButtonElement;
const tutorialSection = document.getElementById('tutorial-section') as HTMLDivElement;
const backFromTutorial = document.getElementById('back-from-tutorial') as HTMLButtonElement;
const tutorialTabs = tutorialSection.querySelectorAll('.tutorial-tabs button');
const tutorialGameplay = document.getElementById('tutorial-gameplay') as HTMLDivElement;
const tutorialPowers = document.getElementById('tutorial-powers') as HTMLDivElement;

tutorialBtn.addEventListener('click', () => {
  lobbyEl.style.display = 'none';
  tutorialSection.classList.add('visible');
});

backFromTutorial.addEventListener('click', () => {
  tutorialSection.classList.remove('visible');
  lobbyEl.style.display = 'flex';
});

tutorialTabs.forEach(tab => {
  tab.addEventListener('click', () => {
    tutorialTabs.forEach(t => t.classList.remove('active'));
    tab.classList.add('active');
    const tabName = (tab as HTMLElement).dataset.tab;
    tutorialGameplay.style.display = tabName === 'gameplay' ? 'block' : 'none';
    tutorialPowers.style.display = tabName === 'powers' ? 'block' : 'none';
  });
});

// --- Power Activation Helper ---
function emitActivateSlot(slotIndex: number): void {
  if (myPlayerIndex < 0) return;
  socket.emit('activate_power', { slotIndex });
}

// --- Socket.io Connection ---
function connect(): void {
  socket = io(window.location.origin);

  socket.on('connect', () => {
    myPlayerId = socket.id ?? '';
    // If we were in a game and reconnected, attempt to rejoin
    if (statusEl.classList.contains('reconnecting') && currentRoomId) {
      statusEl.classList.remove('reconnecting');
      statusEl.textContent = 'Reconnecting to match...';
      socket.emit('rejoin_room', { roomId: currentRoomId });
    } else {
      statusEl.textContent = 'Connected. Create or join a room.';
    }
  });

  // Rejoin success — resume the game with current state
  socket.on('rejoined', (data: { playerIndex: number; roomId: string; state: GameState }) => {
    myPlayerIndex = data.playerIndex;
    currentRoomId = data.roomId;
    currentState = data.state;
    currentFrameId = 1; // Reset frame tracking for fresh render
    statusEl.textContent = 'Reconnected! Match resumed.';
    // Ensure lobby and tutorial are hidden and canvas is visible
    lobbyEl.style.display = 'none';
    tutorialSection.classList.remove('visible');
    canvas.style.display = 'block';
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
    const msg = isMyGoal ? '⚽ You scored!' : '⚽ Opponent scored!';
    statusEl.textContent = msg;
    setEventText(msg);
  });

  // Power activated event
  socket.on('power_activated', (event: { playerName: string; playerIndex: number; powerType: string }) => {
    const powerName = POWER_DISPLAY_NAMES[event.powerType] || event.powerType;
    setEventText(`${event.playerName} used ${powerName}`);
  });

  // Match ended event
  socket.on('match_ended', (event: { winnerId: string | null; finalScores: [number, number]; finalState?: GameState }) => {
    const names = event.finalState?.playerNames || currentState?.playerNames || ['Player 1', 'Player 2'];
    let winnerText: string;
    if (event.winnerId === null) {
      winnerText = "It's a draw!";
    } else if (event.winnerId === myPlayerId) {
      winnerText = '🏆 You win!';
    } else {
      winnerText = 'You lose!';
    }
    showMatchEndModal(winnerText, `${names[0]}: ${event.finalScores[0]}  -  ${names[1]}: ${event.finalScores[1]}`);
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

  // Opponent disconnect/reconnect notifications
  const opponentDisconnectModal = document.getElementById('opponent-disconnect-modal') as HTMLDivElement;

  socket.on('opponent_disconnected', () => {
    opponentDisconnectModal.classList.add('visible');
  });

  socket.on('opponent_reconnected', () => {
    opponentDisconnectModal.classList.remove('visible');
  });
}

// --- Lobby UI ---
function showGame(): void {
  lobbyEl.style.display = 'none';
  canvas.style.display = 'block';
}

// --- Match End Modal ---
const matchEndModal = document.getElementById('match-end-modal') as HTMLDivElement;
const modalWinner = document.getElementById('modal-winner') as HTMLParagraphElement;
const modalScore = document.getElementById('modal-score') as HTMLParagraphElement;
const backToLobbyBtn = document.getElementById('back-to-lobby-btn') as HTMLButtonElement;

function showMatchEndModal(winnerText: string, scoreText: string): void {
  modalWinner.textContent = winnerText;
  modalScore.textContent = scoreText;
  matchEndModal.classList.add('visible');
}

backToLobbyBtn.addEventListener('click', () => {
  // Full page reload to cleanly reset all state and return to lobby
  window.location.reload();
});

createBtn.addEventListener('click', () => {
  const username = usernameInput.value.trim() || 'Player 1';
  socket.emit('create_room', { username, ball: selectedBall });
});

joinBtn.addEventListener('click', () => {
  const roomId = roomInput.value.trim();
  if (!roomId) {
    statusEl.textContent = 'Please enter a room code.';
    return;
  }
  const username = usernameInput.value.trim() || 'Player 2';
  socket.emit('join_room', { roomId, username, ball: selectedBall });
});

// --- Keyboard Input ---
document.addEventListener('keydown', (e: KeyboardEvent) => {
  // Don't intercept keys when typing in an input field
  if (document.activeElement instanceof HTMLInputElement) return;

  // A/S/D keys to activate power-ups in slots 0/1/2
  if (e.code === 'KeyA') {
    e.preventDefault();
    emitActivateSlot(0);
  }
  if (e.code === 'KeyS') {
    e.preventDefault();
    emitActivateSlot(1);
  }
  if (e.code === 'KeyD') {
    e.preventDefault();
    emitActivateSlot(2);
  }
});

// --- Parry (click to parry) ---
canvas.addEventListener('click', () => {
  if (myPlayerIndex < 0) return;
  socket.emit('parry');
});

canvas.style.cursor = 'pointer';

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

      // Update ball rotation angles based on velocity (for rolling effect)
      updateBallRotations(currentState.balls, 1 / 60);

      // Draw both balls (with frozen overlay if applicable)
      drawBalls(ctx, currentState.balls, myPlayerIndex, currentState.playerNames, currentState.playerBalls);

      // Draw countdown number during countdown phase
      if (currentState.matchPhase === 'countdown') {
        drawCountdown(ctx, currentState.timeRemaining);
      }
    }

    // HUD is always rendered (regardless of darken state) - Req 10.4
    drawHUD(ctx, currentState, myPlayerIndex, canvas.width, canvas.height, getEventText());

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
