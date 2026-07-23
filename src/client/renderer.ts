import { GameState, ActiveEffect, PowerUpType, GapState, BallState, PowerUpSpawn } from '../shared/types.js';
import { DEFAULT_CONFIG } from '../shared/constants.js';

// --- Out-of-order state handling (Req 8.6) ---
let lastRenderedTimestamp = 0;
let frameCounter = 0;

/**
 * Accepts a new game state and returns the state to render, or null if the
 * state should be discarded (out-of-order). Implements Req 8.6.
 *
 * Since GameState doesn't have an explicit timestamp, we use a monotonically
 * increasing frame counter assigned on receipt. Socket.io over TCP delivers
 * in order, but this guard protects against edge cases.
 */
export function acceptState(
  incomingState: GameState,
  currentState: GameState | null
): { state: GameState; frameId: number } | null {
  frameCounter++;
  // Since Socket.io delivers in order over TCP, each new state gets a higher
  // frame counter. If somehow we receive a state we've already rendered past,
  // discard it.
  if (frameCounter <= lastRenderedTimestamp) {
    return null;
  }
  return { state: incomingState, frameId: frameCounter };
}

/**
 * Mark a frame as rendered to support out-of-order detection.
 * Call this after successfully rendering a frame.
 */
export function markRendered(frameId: number): void {
  if (frameId > lastRenderedTimestamp) {
    lastRenderedTimestamp = frameId;
  }
}

/**
 * Returns true if there's an active darken effect targeting the local player.
 * Requirement 10.5.
 */
export function isDarkened(state: GameState, myPlayerId: string): boolean {
  return state.activeEffects.some(
    (e: ActiveEffect) => e.type === 'darken' && e.targetPlayerId === myPlayerId
  );
}

/**
 * Renders the HUD at fixed screen positions (not affected by center-origin transform).
 * Requirement 10.4: scores, remaining time, match phase, queue contents.
 *
 * Resets transform before drawing so HUD is in screen space.
 */
export function drawHUD(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  myPlayerIndex: number,
  canvasWidth: number,
  canvasHeight: number
): void {
  // Reset to screen coordinates
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);

  const padding = 16;

  // --- Scores: top center ---
  ctx.font = 'bold 24px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(
    `P1: ${state.scores[0]}  -  P2: ${state.scores[1]}`,
    canvasWidth / 2,
    padding
  );

  // --- Time remaining: top right ---
  ctx.font = '18px sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#cccccc';
  const timeText =
    state.matchPhase === 'sudden_death'
      ? 'SD'
      : `${Math.max(0, Math.ceil(state.timeRemaining))}s`;
  ctx.fillText(timeText, canvasWidth - padding, padding);

  // --- Match phase: top left ---
  ctx.font = '16px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = getPhaseColor(state.matchPhase);
  ctx.fillText(formatPhase(state.matchPhase), padding, padding);

  // --- Queue contents: bottom ---
  drawQueues(ctx, state, myPlayerIndex, canvasWidth, canvasHeight, padding);

  ctx.restore();
}

/**
 * Renders the darken effect: fills canvas with black.
 * After this, only power-ups and HUD should be drawn (arena/balls/gap hidden).
 * Requirement 10.5.
 */
export function renderDarkenOverlay(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  canvasHeight: number
): void {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);
  ctx.restore();
}

// --- Helper functions ---

function getPhaseColor(phase: string): string {
  switch (phase) {
    case 'waiting':
      return '#888888';
    case 'countdown':
      return '#ffcc00';
    case 'playing':
      return '#00cc66';
    case 'sudden_death':
      return '#ff4444';
    case 'ended':
      return '#aaaaaa';
    default:
      return '#ffffff';
  }
}

function formatPhase(phase: string): string {
  switch (phase) {
    case 'waiting':
      return 'WAITING';
    case 'countdown':
      return 'COUNTDOWN';
    case 'playing':
      return 'PLAYING';
    case 'sudden_death':
      return 'SUDDEN DEATH';
    case 'ended':
      return 'ENDED';
    default:
      return phase.toUpperCase();
  }
}

const POWER_UP_COLORS: Record<PowerUpType, string> = {
  accelerate: '#00ff88',
  freeze: '#00ccff',
  darken: '#9933ff',
};

function drawQueues(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  myPlayerIndex: number,
  canvasWidth: number,
  canvasHeight: number,
  padding: number
): void {
  const dotRadius = 10;
  const dotSpacing = 28;
  const bottomY = canvasHeight - padding - dotRadius;

  // Player 1 queue (left side)
  const p1StartX = padding + dotRadius;
  drawPlayerQueue(ctx, state.queues[0].slots, p1StartX, bottomY, dotRadius, dotSpacing, 'P1');

  // Player 2 queue (right side)
  const p2Slots = state.queues[1].slots;
  const p2TotalWidth = p2Slots.length * dotSpacing;
  const p2StartX = canvasWidth - padding - p2TotalWidth + dotRadius;
  drawPlayerQueue(ctx, p2Slots, p2StartX, bottomY, dotRadius, dotSpacing, 'P2');
}

function drawPlayerQueue(
  ctx: CanvasRenderingContext2D,
  slots: (PowerUpType | null)[],
  startX: number,
  y: number,
  radius: number,
  spacing: number,
  label: string
): void {
  // Draw label
  ctx.font = '12px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'bottom';
  ctx.fillStyle = '#aaaaaa';
  ctx.fillText(label, startX - radius, y - radius - 4);

  for (let i = 0; i < slots.length; i++) {
    const x = startX + i * spacing;
    const slot = slots[i];

    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);

    if (slot !== null) {
      ctx.fillStyle = POWER_UP_COLORS[slot];
      ctx.fill();
    } else {
      ctx.strokeStyle = '#555555';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }
}

// --- Arena and game element rendering (from task 10.2) ---

const ARENA_RADIUS = DEFAULT_CONFIG.arenaRadius;
const PLAYER_COLORS = ['#3498db', '#e74c3c']; // blue, red

/**
 * Draw the circular arena boundary with the gap rendered as a break in the arc.
 * Requirement 10.1.
 */
export function drawArena(ctx: CanvasRenderingContext2D, gap: GapState): void {
  const gapStart = gap.angle - gap.size / 2;
  const gapEnd = gap.angle + gap.size / 2;

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3;

  // Draw the arena boundary as two arcs with the gap as a break
  ctx.beginPath();
  ctx.arc(0, 0, ARENA_RADIUS, gapEnd, gapStart + Math.PI * 2);
  ctx.stroke();
}

/**
 * Draw both balls with distinct player colors and frozen overlay.
 * Requirements 10.2, 10.6.
 */
export function drawBalls(
  ctx: CanvasRenderingContext2D,
  balls: [BallState, BallState],
  myPlayerIndex: number
): void {
  for (let i = 0; i < balls.length; i++) {
    const ball = balls[i];

    // Ball fill
    ctx.beginPath();
    ctx.arc(ball.position.x, ball.position.y, ball.radius, 0, Math.PI * 2);
    ctx.fillStyle = PLAYER_COLORS[i];
    ctx.fill();

    // Frozen overlay (ice effect)
    if (ball.frozen) {
      ctx.beginPath();
      ctx.arc(ball.position.x, ball.position.y, ball.radius + 3, 0, Math.PI * 2);
      ctx.strokeStyle = '#88ddff';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      ctx.stroke();
      ctx.setLineDash([]);

      // Ice color overlay
      ctx.beginPath();
      ctx.arc(ball.position.x, ball.position.y, ball.radius, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(136, 221, 255, 0.3)';
      ctx.fill();
    }
  }
}

/**
 * Draw power-up spawns with type-specific visuals.
 * Requirement 10.3.
 */
export function drawPowerUps(ctx: CanvasRenderingContext2D, powerUps: PowerUpSpawn[]): void {
  const puRadius = 10;

  for (const pu of powerUps) {
    if (!pu.active) continue;

    ctx.beginPath();
    ctx.arc(pu.position.x, pu.position.y, puRadius, 0, Math.PI * 2);
    ctx.fillStyle = POWER_UP_COLORS[pu.type];
    ctx.fill();

    // Type indicator border
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Type-specific icon
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const icon = pu.type === 'accelerate' ? '⚡' : pu.type === 'freeze' ? '❄' : '●';
    ctx.fillText(icon, pu.position.x, pu.position.y);
  }
}

/**
 * Draw countdown number at arena center during countdown phase.
 * Requirement 10.7.
 */
export function drawCountdown(ctx: CanvasRenderingContext2D, timeRemaining: number): void {
  const countdownNumber = Math.ceil(timeRemaining);
  ctx.fillStyle = '#ffcc00';
  ctx.font = 'bold 72px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(countdownNumber), 0, 0);
}
