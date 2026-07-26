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
  // Update mobile event text element
  const mobileEventEl = document.getElementById('mobile-event-text');
  if (mobileEventEl) {
    mobileEventEl.textContent = text;
    setTimeout(() => {
      if (mobileEventEl.textContent === text) {
        mobileEventEl.textContent = '';
      }
    }, EVENT_TEXT_DURATION);
  }
}

function getEventText(): string {
  if (Date.now() > eventTextTimer) return '';
  return eventText;
}

// --- Goal Celebration ---
function showGoalCelebration(): void {
  const el = document.getElementById('goal-celebration');
  if (!el) return;

  // Position the overlay directly over the canvas
  const rect = canvas.getBoundingClientRect();
  el.style.top = rect.top + 'px';
  el.style.left = rect.left + 'px';
  el.style.width = rect.width + 'px';
  el.style.height = rect.height + 'px';

  // Reset animation by removing and re-adding class
  el.classList.remove('active');
  void el.offsetWidth; // force reflow
  el.classList.add('active');
  // Remove after animation completes (2s)
  setTimeout(() => {
    el.classList.remove('active');
  }, 2000);
}

// Power type display names
const POWER_DISPLAY_NAMES: Record<string, string> = {
  freeze: '❄ Freeze',
  darken: '👁 Hide',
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

// --- Power Tutorial Navigation ---
const powerPrevBtn = document.getElementById('power-prev') as HTMLButtonElement;
const powerNextBtn = document.getElementById('power-next') as HTMLButtonElement;
const powersGrid = document.getElementById('powers-grid');
let currentPowerIndex = 0;

function updatePowerNav(): void {
  if (!powersGrid) return;
  const cards = powersGrid.querySelectorAll('.power-card');
  cards.forEach((card, i) => {
    card.classList.toggle('visible', i === currentPowerIndex);
  });
  powerPrevBtn.classList.toggle('hidden', currentPowerIndex === 0);
  powerNextBtn.classList.toggle('hidden', currentPowerIndex === cards.length - 1);
}

if (powerPrevBtn && powerNextBtn) {
  powerPrevBtn.addEventListener('click', () => {
    if (currentPowerIndex > 0) {
      currentPowerIndex--;
      updatePowerNav();
    }
  });
  powerNextBtn.addEventListener('click', () => {
    const cards = powersGrid?.querySelectorAll('.power-card') || [];
    if (currentPowerIndex < cards.length - 1) {
      currentPowerIndex++;
      updatePowerNav();
    }
  });
}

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
      updateMobileSlots();
    }
  });

  // Goal scored event
  socket.on('goal_scored', (event: { scoringPlayerIndex: number; scoringPlayerId: string }) => {
    const isMyGoal = event.scoringPlayerId === myPlayerId;
    const msg = isMyGoal ? '⚽ You scored!' : '⚽ Opponent scored!';
    statusEl.textContent = msg;
    setEventText(msg);
    showGoalCelebration();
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
  // Show mobile power slots on touch devices
  if (mobileSlots && ('ontouchstart' in window || window.innerWidth < 768)) {
    mobileSlots.style.display = 'flex';
  }
  // Recalculate canvas size now that it's visible
  resizeCanvas();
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
  const roomId = roomInput.value.trim().toUpperCase();
  if (!roomId) {
    statusEl.textContent = 'Please enter a room code.';
    return;
  }
  const username = usernameInput.value.trim() || 'Player 2';
  socket.emit('join_room', { roomId, username, ball: selectedBall });
});

// --- Keyboard Input (desktop) ---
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

// --- Parry (click/tap on canvas) ---
canvas.addEventListener('click', (e: MouseEvent) => {
  if (myPlayerIndex < 0) return;
  socket.emit('parry');
});

// Touch support for parry
canvas.addEventListener('touchstart', (e: TouchEvent) => {
  if (myPlayerIndex < 0) return;
  e.preventDefault();
  socket.emit('parry');
}, { passive: false });

canvas.style.cursor = 'pointer';

// --- Prevent all scrolling on touch devices during gameplay ---
document.addEventListener('touchmove', (e: TouchEvent) => {
  // Only prevent when game is active (canvas is visible)
  if (canvas.style.display === 'block') {
    e.preventDefault();
  }
}, { passive: false });

// --- Mobile Power Slot Buttons ---
const mobileSlots = document.getElementById('mobile-power-slots') as HTMLDivElement | null;

// Keep mobile slots hidden initially
if (mobileSlots) {
  mobileSlots.style.display = 'none';
}

/** Update mobile slot buttons with current power icons */
function updateMobileSlots(): void {
  if (!mobileSlots || !currentState) return;
  const queue = currentState.queues[myPlayerIndex];
  if (!queue) return;
  const buttons = mobileSlots.querySelectorAll('.mobile-slot');
  const icons: Record<string, string> = {
    freeze: '❄', darken: '👁', widen_gap: '↔', block_gap: '🚫',
    reverse_queue: '🔄', reverse_score: '👑', steal_power: '🫳',
    move_gap: '🎯', spin_gap: '🌀', magnet: '🧲',
  };
  buttons.forEach((btn, i) => {
    const slot = queue.slots[i];
    btn.textContent = slot ? (icons[slot] || '?') : '-';
  });
}

if (mobileSlots) {
  mobileSlots.addEventListener('click', (e: MouseEvent) => {
    const target = (e.target as HTMLElement).closest('[data-slot]') as HTMLElement | null;
    if (!target) return;
    const slot = parseInt(target.dataset.slot || '-1', 10);
    if (slot >= 0 && slot <= 2) {
      emitActivateSlot(slot);
    }
  });
  mobileSlots.addEventListener('touchstart', (e: TouchEvent) => {
    const target = (e.target as HTMLElement).closest('[data-slot]') as HTMLElement | null;
    if (!target) return;
    e.preventDefault();
    const slot = parseInt(target.dataset.slot || '-1', 10);
    if (slot >= 0 && slot <= 2) {
      emitActivateSlot(slot);
    }
  }, { passive: false });
}

// --- Responsive Canvas Sizing ---
function resizeCanvas(): void {
  const isMobileDevice = window.innerWidth < 768;
  // On mobile, reserve space for the power buttons below (approx 70px)
  const reservedHeight = isMobileDevice ? 80 : 0;
  const size = isMobileDevice
    ? Math.min(window.innerWidth - 16, window.innerHeight - reservedHeight - 16)
    : 700;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = size * dpr;
  canvas.height = size * dpr;
  canvas.style.width = size + 'px';
  canvas.style.height = size + 'px';
}
resizeCanvas();
window.addEventListener('resize', resizeCanvas);

const isMobile = () => window.innerWidth < 768;

// --- Canvas Rendering ---

/**
 * Sets up the canvas context with a center-origin coordinate system.
 * After this, (0, 0) is at the center of the canvas.
 */
function setupCanvas(): void {
  const dpr = window.devicePixelRatio || 1;
  ctx.setTransform(1, 0, 0, 1, 0, 0); // Reset transform
  ctx.scale(dpr, dpr); // Scale for device pixel ratio (crisp rendering)
  // Scale to fit arena within canvas (with some padding for scoreboard)
  const arenaRadius = 270; // matches DEFAULT_CONFIG.arenaRadius
  const cssSize = canvas.width / dpr;
  const availableSize = cssSize - 80; // leave room for HUD
  const scale = availableSize / (arenaRadius * 2);
  ctx.translate(cssSize / 2, cssSize / 2);
  if (scale < 1) {
    ctx.scale(scale, scale);
  }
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
    // On mobile, don't render event text on canvas (shown below buttons instead)
    const evText = isMobile() ? undefined : getEventText();
    drawHUD(ctx, currentState, myPlayerIndex, canvas.width, canvas.height, evText);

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
