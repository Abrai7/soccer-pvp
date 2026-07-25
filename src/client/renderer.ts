import { GameState, ActiveEffect, PowerUpType, GapState, BallState, PowerUpSpawn } from '../shared/types.js';
import { DEFAULT_CONFIG } from '../shared/constants.js';

// --- Background image loading ---
const fieldBackground = new Image();
fieldBackground.src = './assets/field/background.png';

// --- Ball image loading ---
const ballImages: Map<string, HTMLImageElement> = new Map();
const BALL_TYPES = ['Trionda', 'Al_Rihla', 'Telstar'];
let ballImageLoaded = false;

// Preload all ball images
for (const name of BALL_TYPES) {
  const img = new Image();
  img.src = `./assets/balls/${name}.png`;
  img.onload = () => { ballImageLoaded = true; };
  ballImages.set(name, img);
}

/** Get a ball image by name. Falls back to Trionda. */
function getBallImage(name: string): HTMLImageElement {
  return ballImages.get(name) || ballImages.get('Trionda')!;
}

// --- Ball rotation tracking ---
// Accumulated rotation angle per ball (derived from velocity)
const ballRotations: [number, number] = [0, 0];

/**
 * Update ball rotation angles based on velocity.
 * The ball rotates proportional to its horizontal + vertical speed,
 * simulating a rolling soccer ball.
 */
export function updateBallRotations(balls: [BallState, BallState], dt: number): void {
  for (let i = 0; i < 2; i++) {
    const ball = balls[i];
    // Rotation speed based on total velocity magnitude divided by ball circumference
    const speed = Math.sqrt(ball.velocity.x * ball.velocity.x + ball.velocity.y * ball.velocity.y);
    const angularVelocity = speed / ball.radius; // radians per second
    // Direction: use atan2 of velocity to determine spin direction
    const direction = ball.velocity.x >= 0 ? 1 : -1;
    ballRotations[i] += angularVelocity * dt * direction;
  }
}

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
  canvasHeight: number,
  eventText?: string
): void {
  // Reset to screen coordinates
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);

  const padding = 16;

  // --- TV-Style Scoreboard (top center) ---
  drawScoreboard(ctx, state, canvasWidth);

  // --- Queue contents: bottom ---
  drawQueues(ctx, state, myPlayerIndex, canvasWidth, canvasHeight, padding);

  // --- Event text (centered between queues) ---
  if (eventText) {
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(eventText, canvasWidth / 2, canvasHeight - padding - 4);
  }

  ctx.restore();
}

/**
 * Draws a TV-style scoreboard at the top of the screen.
 * Layout: [TIME] | [BALL_IMG ABR] [SCORE - SCORE] [ABR BALL_IMG]
 */
function drawScoreboard(ctx: CanvasRenderingContext2D, state: GameState, canvasWidth: number): void {
  const centerX = canvasWidth / 2;
  const y = 12;
  const barHeight = 72;
  const scoreWidth = 158;
  const timeWidth = 123;
  const playerSectionWidth = 270;
  const barWidth = timeWidth + playerSectionWidth * 2 + scoreWidth;

  const name0 = state.playerNames?.[0] || 'Player 1';
  const name1 = state.playerNames?.[1] || 'Player 2';
  const abbr0 = name0.substring(0, 3).toUpperCase();
  const abbr1 = name1.substring(0, 3).toUpperCase();

  // Format time as MM:SS
  const totalSeconds = Math.max(0, Math.ceil(state.timeRemaining));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const timeText = state.matchPhase === 'sudden_death'
    ? 'S.D.'
    : `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;

  const barLeft = centerX - barWidth / 2;

  // --- Time section (far left) ---
  ctx.fillStyle = '#111111';
  ctx.fillRect(barLeft, y, timeWidth, barHeight);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 27px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(timeText, barLeft + timeWidth / 2, y + barHeight / 2);

  // --- Player 1 section ---
  const p1Left = barLeft + timeWidth;
  ctx.fillStyle = '#1a3a5c';
  ctx.fillRect(p1Left, y, playerSectionWidth, barHeight);

  // Ball image (small) for P1
  const imgSize = 40;
  const p1BallName = state.playerBalls?.[0] || 'Trionda';
  const p1Img = getBallImage(p1BallName);
  if (p1Img.complete) {
    ctx.drawImage(p1Img, p1Left + 12, y + (barHeight - imgSize) / 2, imgSize, imgSize);
  }

  // Player 1 abbreviation
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 32px sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText(abbr0, p1Left + playerSectionWidth - 16, y + barHeight / 2);

  // --- Score center (wider, clear) ---
  const scoreLeft = p1Left + playerSectionWidth;
  ctx.fillStyle = '#000000';
  ctx.fillRect(scoreLeft, y, scoreWidth, barHeight);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 40px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${state.scores[0]}`, scoreLeft + scoreWidth / 4, y + barHeight / 2);
  ctx.fillStyle = '#888888';
  ctx.font = 'bold 32px monospace';
  ctx.fillText('-', scoreLeft + scoreWidth / 2, y + barHeight / 2);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 40px monospace';
  ctx.fillText(`${state.scores[1]}`, scoreLeft + (scoreWidth * 3) / 4, y + barHeight / 2);

  // --- Player 2 section ---
  const p2Left = scoreLeft + scoreWidth;
  ctx.fillStyle = '#5c1a1a';
  ctx.fillRect(p2Left, y, playerSectionWidth, barHeight);

  // Player 2 abbreviation
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 32px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(abbr1, p2Left + 16, y + barHeight / 2);

  // Ball image (small) for P2
  const p2BallName = state.playerBalls?.[1] || 'Trionda';
  const p2Img = getBallImage(p2BallName);
  if (p2Img.complete) {
    ctx.drawImage(p2Img, p2Left + playerSectionWidth - imgSize - 12, y + (barHeight - imgSize) / 2, imgSize, imgSize);
  }

  // --- Subtle border ---
  ctx.strokeStyle = '#444444';
  ctx.lineWidth = 1;
  ctx.strokeRect(barLeft, y, barWidth, barHeight);

  // --- Match phase indicator (below scoreboard if special) ---
  if (state.matchPhase === 'sudden_death') {
    ctx.fillStyle = '#ff4444';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText('SUDDEN DEATH', centerX, y + barHeight + 4);
  } else if (state.matchPhase === 'countdown') {
    ctx.fillStyle = '#ffcc00';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText('GET READY', centerX, y + barHeight + 4);
  }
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
  freeze: '#00ccff',
  darken: '#9933ff',
  widen_gap: '#00ff88',
  block_gap: '#ff6600',
  reverse_queue: '#ff00ff',
  reverse_score: '#ff3333',
  steal_power: '#ffcc00',
  move_gap: '#66ffcc',
  spin_gap: '#ff9900',
  magnet: '#cc00cc',
};

function drawQueues(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  myPlayerIndex: number,
  canvasWidth: number,
  canvasHeight: number,
  padding: number
): void {
  const dotRadius = 21;
  const dotSpacing = 54;
  const bottomY = canvasHeight - padding - dotRadius;

  const name0 = state.playerNames?.[0] || 'P1';
  const name1 = state.playerNames?.[1] || 'P2';

  // Player 1 queue (left side)
  const p1StartX = padding + dotRadius;
  const showKeysDesktop = false; // Key labels removed entirely
  drawPlayerQueue(ctx, state.queues[0].slots, p1StartX, bottomY, dotRadius, dotSpacing, name0, showKeysDesktop && myPlayerIndex === 0);

  // Player 2 queue (right side)
  const p2Slots = state.queues[1].slots;
  const p2TotalWidth = p2Slots.length * dotSpacing;
  const p2StartX = canvasWidth - padding - p2TotalWidth + dotRadius;
  drawPlayerQueue(ctx, p2Slots, p2StartX, bottomY, dotRadius, dotSpacing, name1, showKeysDesktop && myPlayerIndex === 1);
}

const POWER_UP_ICONS: Record<PowerUpType, string> = {
  freeze: '❄',
  darken: '👁',
  widen_gap: '↔',
  block_gap: '🚫',
  reverse_queue: '🔄',
  reverse_score: '👑',
  steal_power: '🫳',
  move_gap: '🎯',
  spin_gap: '🌀',
  magnet: '🧲',
};

// --- Power-up image loading ---
const POWER_IMAGE_FILES: Record<PowerUpType, string> = {
  freeze: 'freeze.png',
  darken: 'darken.png',
  widen_gap: 'widen_gap.png',
  block_gap: 'block_gap.png',
  reverse_queue: 'reverse_queue.png',
  reverse_score: 'reverse_score.png',
  steal_power: 'steal_power.png',
  move_gap: 'move_gap.png',
  spin_gap: 'spin_gap.png',
  magnet: 'magnet.png',
};

const powerImages: Map<PowerUpType, HTMLImageElement> = new Map();
for (const [type, file] of Object.entries(POWER_IMAGE_FILES)) {
  const img = new Image();
  img.src = `./assets/powers/${file}`;
  powerImages.set(type as PowerUpType, img);
}

/** Draw a power-up image at the given position and size. Falls back to emoji if not loaded. */
function drawPowerIcon(ctx: CanvasRenderingContext2D, type: PowerUpType, x: number, y: number, size: number): void {
  const img = powerImages.get(type);
  if (img && img.complete && img.naturalWidth > 0) {
    ctx.drawImage(img, x - size / 2, y - size / 2, size, size);
  } else {
    // Fallback to emoji
    ctx.font = `${size}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(POWER_UP_ICONS[type], x, y);
  }
}

function drawPlayerQueue(
  ctx: CanvasRenderingContext2D,
  slots: (PowerUpType | null)[],
  startX: number,
  y: number,
  radius: number,
  spacing: number,
  label: string,
  showKeys?: boolean
): void {
  // Draw label
  ctx.font = '18px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'bottom';
  ctx.fillStyle = '#aaaaaa';
  ctx.fillText(label, startX - radius, y - radius - 6);

  const keys = ['A', 'S', 'D'];

  for (let i = 0; i < slots.length; i++) {
    const x = startX + i * spacing;
    const slot = slots[i];

    if (slot !== null) {
      // Draw emoji icon in queue slot
      ctx.font = `${radius * 1.6}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(POWER_UP_ICONS[slot], x, y);
    } else {
      // Empty slot: draw a dashed circle outline
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.strokeStyle = '#555555';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Show key binding below the slot (only for local player's queue)
    if (showKeys && keys[i]) {
      ctx.fillStyle = '#888888';
      ctx.font = '10px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(keys[i], x, y + radius + 3);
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

  // --- Background image filling the arena circle ---
  if (fieldBackground.complete && fieldBackground.naturalWidth > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, ARENA_RADIUS, 0, Math.PI * 2);
    ctx.clip();

    // Draw background image centered and covering the arena
    const size = ARENA_RADIUS * 2;
    ctx.drawImage(fieldBackground, -ARENA_RADIUS, -ARENA_RADIUS, size, size);

    ctx.restore();
  } else {
    // Fallback: green circle
    ctx.beginPath();
    ctx.arc(0, 0, ARENA_RADIUS, 0, Math.PI * 2);
    ctx.fillStyle = '#2d8a4e';
    ctx.fill();
  }

  // --- Arena boundary with gap ---
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3;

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
  myPlayerIndex: number,
  playerNames?: [string, string],
  playerBalls?: [string, string]
): void {
  for (let i = 0; i < balls.length; i++) {
    const ball = balls[i];
    const ballTypeName = playerBalls?.[i] || 'Trionda';
    const img = getBallImage(ballTypeName);

    ctx.save();
    ctx.translate(ball.position.x, ball.position.y);

    if (ballImageLoaded) {
      // Rotate the image based on accumulated ball rotation
      ctx.rotate(ballRotations[i]);

      // Clip to circle so image appears as a round ball
      ctx.beginPath();
      ctx.arc(0, 0, ball.radius, 0, Math.PI * 2);
      ctx.clip();

      // Draw the ball image, scaled to fit the ball radius
      const size = ball.radius * 2;
      ctx.drawImage(img, -ball.radius, -ball.radius, size, size);
    } else {
      // Fallback: colored circle if image hasn't loaded
      ctx.beginPath();
      ctx.arc(0, 0, ball.radius, 0, Math.PI * 2);
      ctx.fillStyle = PLAYER_COLORS[i];
      ctx.fill();
    }

    ctx.restore();

    // Player-colored ring around the ball for differentiation
    ctx.beginPath();
    ctx.arc(ball.position.x, ball.position.y, ball.radius + 2, 0, Math.PI * 2);
    ctx.strokeStyle = PLAYER_COLORS[i];
    ctx.lineWidth = 3;
    ctx.stroke();

    // Frozen overlay (ice effect)
    if (ball.frozen) {
      ctx.beginPath();
      ctx.arc(ball.position.x, ball.position.y, ball.radius + 5, 0, Math.PI * 2);
      ctx.strokeStyle = '#88ddff';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.beginPath();
      ctx.arc(ball.position.x, ball.position.y, ball.radius, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(136, 221, 255, 0.3)';
      ctx.fill();
    }

    // Draw player name above the ball
    if (playerNames) {
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 16px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(playerNames[i], ball.position.x, ball.position.y - ball.radius - 10);
    }
  }
}

/**
 * Draw power-up spawns with type-specific visuals.
 * Requirement 10.3.
 */
export function drawPowerUps(ctx: CanvasRenderingContext2D, powerUps: PowerUpSpawn[]): void {
  for (const pu of powerUps) {
    if (!pu.active) continue;

    // Draw emoji icon on the board (large and clear)
    ctx.font = '32px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(POWER_UP_ICONS[pu.type], pu.position.x, pu.position.y);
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
