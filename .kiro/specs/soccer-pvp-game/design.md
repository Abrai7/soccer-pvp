# Design Document: Soccer PvP Ball Game

## Overview

Soccer PvP is a browser-based real-time multiplayer game where two players each own a soccer ball bouncing inside a circular arena. Players have no direct control over their ball's movement — physics (gravity, friction, random impulses) governs motion. The only player interaction is activating collected power-ups via a single button. A rotating gap in the arena wall serves as the goal; when a ball exits through it, that ball's owner scores. Matches last 90 seconds with sudden death on ties.

The architecture follows an authoritative server model: a Node.js server runs the physics simulation at a fixed tick rate and broadcasts game state to both clients via Socket.io. Clients render the state on HTML5 Canvas and send only power activation events. This eliminates cheating vectors and ensures deterministic gameplay.

## Architecture

```mermaid
graph TD
    subgraph Server ["Node.js Server"]
        RM[Room Manager] --> GE[Game Engine]
        GE --> PS[Physics Simulation]
        GE --> PW[Power-up System]
        GE --> SC[Scoring System]
        GE --> TM[Timer/Match Flow]
        PS --> CD[Collision Detection]
    end

    subgraph Client1 ["Client (Player 1)"]
        C1R[Canvas Renderer]
        C1I[Input Handler]
        C1S[State Interpolator]
    end

    subgraph Client2 ["Client (Player 2)"]
        C2R[Canvas Renderer]
        C2I[Input Handler]
        C2S[State Interpolator]
    end

    RM <-->|Socket.io| C1S
    RM <-->|Socket.io| C2S
    C1I -->|activate_power| RM
    C2I -->|activate_power| RM
```

## Main Game Loop Sequence

```mermaid
sequenceDiagram
    participant S as Server (Game Engine)
    participant P1 as Player 1 Client
    participant P2 as Player 2 Client

    Note over S: Fixed tick (60Hz)
    loop Every Tick
        S->>S: Apply gravity to balls
        S->>S: Apply friction/deceleration
        S->>S: Check random impulse timer
        S->>S: Detect wall collisions
        S->>S: Detect ball-to-ball collision
        S->>S: Detect power-up pickups
        S->>S: Check gap exit (scoring)
        S->>S: Update gap rotation
        S->>S: Update active power effects
        S->>S: Advance match timer
        S->>P1: broadcast(gameState)
        S->>P2: broadcast(gameState)
    end

    P1->>S: activate_power
    S->>S: Dequeue power, apply effect
    S->>P1: broadcast(gameState)
    S->>P2: broadcast(gameState)
```

## Scoring & Reset Sequence

```mermaid
sequenceDiagram
    participant S as Server
    participant P1 as Player 1
    participant P2 as Player 2

    S->>S: Detect ball exits through gap
    S->>S: Determine scoring player
    S->>S: Increment score
    S->>S: Reset both balls to random positions
    S->>S: Clear active power effects
    S->>P1: goal_scored(scoringPlayer, newScore)
    S->>P2: goal_scored(scoringPlayer, newScore)
    Note over S: Brief pause (1s), then resume physics
```

## Components and Interfaces

### Component 1: Room Manager

**Purpose**: Manages multiplayer rooms, player connections, and routes messages between clients and game instances.

```typescript
interface RoomManager {
  createRoom(): string; // returns room code
  joinRoom(roomId: string, playerId: string): JoinResult;
  leaveRoom(roomId: string, playerId: string): void;
  handlePowerActivation(roomId: string, playerId: string): void;
  getRoomState(roomId: string): RoomState | null;
}
```

**Responsibilities**:
- Create/destroy game rooms
- Track player connections and disconnections
- Route power activation events to the correct game engine instance
- Clean up rooms when players leave or game ends

### Component 2: Game Engine

**Purpose**: Orchestrates a single match — owns the physics loop, scoring, power-ups, and match timer.

```typescript
interface GameEngine {
  start(): void;
  stop(): void;
  activatePower(playerId: string): PowerActivationResult;
  getState(): GameState;
  onGoalScored: (callback: (event: GoalEvent) => void) => void;
  onMatchEnd: (callback: (event: MatchEndEvent) => void) => void;
}
```

**Responsibilities**:
- Run fixed-rate physics tick loop
- Manage match phases (countdown, regular time, sudden death, end)
- Coordinate scoring, resets, and power-up spawning
- Produce serializable game state each tick for broadcast

### Component 3: Physics Simulation

**Purpose**: Computes ball positions, velocities, and collisions each tick.

```typescript
interface PhysicsSimulation {
  step(dt: number): void;
  applyImpulse(ballIndex: number, impulse: Vec2): void;
  freezeBall(ballIndex: number): void;
  unfreezeBall(ballIndex: number): void;
  accelerateBall(ballIndex: number, multiplier: number): void;
  resetBalls(): void;
  getBallStates(): [BallState, BallState];
}
```

**Responsibilities**:
- Apply gravity each tick
- Detect and resolve ball-wall collisions (circular boundary)
- Detect and resolve ball-to-ball collisions (elastic)
- Apply friction/deceleration
- Apply random impulses at configured intervals
- Handle power-up effects on ball physics (freeze, accelerate)

### Component 4: Power-up System

**Purpose**: Manages power-up spawning, collection, queues, and effect activation/expiry.

```typescript
interface PowerUpSystem {
  update(dt: number, balls: [BallState, BallState]): void;
  collectPowerUp(playerId: string, powerUpId: string): void;
  activateNextPower(playerId: string): PowerEffect | null;
  getQueues(): [PowerQueue, PowerQueue];
  getActivePowerUps(): PowerUpSpawn[];
  getActiveEffects(): ActiveEffect[];
}
```

**Responsibilities**:
- Spawn power-ups at configured intervals (10s regular, 5s sudden death)
- Detect ball-powerup collision (collection)
- Manage per-player 3-slot FIFO queues (discard oldest on overflow)
- Activate powers and track effect duration (3s)
- Remove expired effects

### Component 5: Scoring System

**Purpose**: Detects goals and manages score state.

```typescript
interface ScoringSystem {
  checkGoal(balls: [BallState, BallState], gap: GapState): GoalEvent | null;
  getScores(): [number, number];
  reset(): void;
}
```

**Responsibilities**:
- Determine if a ball has exited through the rotating gap
- Attribute the goal to the correct player
- Track cumulative scores

## Data Models

### Vec2

```typescript
interface Vec2 {
  x: number;
  y: number;
}
```

### BallState

```typescript
interface BallState {
  position: Vec2;
  velocity: Vec2;
  radius: number;
  frozen: boolean;
  accelerated: boolean;
  ownerId: string; // player who owns this ball
}
```

### GapState

```typescript
interface GapState {
  angle: number;       // current rotation angle in radians
  size: number;        // angular width of gap in radians
  rotationSpeed: number; // radians per second
}
```

### PowerUp Types

```typescript
type PowerUpType = 'accelerate' | 'freeze' | 'darken';

interface PowerUpSpawn {
  id: string;
  type: PowerUpType;
  position: Vec2;
  active: boolean; // still on field, not yet collected
}

interface PowerQueue {
  playerId: string;
  slots: (PowerUpType | null)[]; // max 3 slots
}

interface ActiveEffect {
  type: PowerUpType;
  targetPlayerId: string;   // player affected
  sourcePlayerId: string;   // player who activated
  remainingTime: number;    // seconds remaining
}
```

### GameState (broadcast to clients)

```typescript
interface GameState {
  balls: [BallState, BallState];
  gap: GapState;
  scores: [number, number];
  powerUps: PowerUpSpawn[];       // active spawns on field
  queues: [PowerQueue, PowerQueue];
  activeEffects: ActiveEffect[];
  matchPhase: 'waiting' | 'countdown' | 'playing' | 'sudden_death' | 'ended';
  timeRemaining: number;          // seconds
  winner: string | null;
}
```

### RoomState

```typescript
interface RoomState {
  roomId: string;
  players: [PlayerInfo | null, PlayerInfo | null];
  gameState: GameState | null;
}

interface PlayerInfo {
  id: string;
  connected: boolean;
}
```

### Tunable Constants

```typescript
interface GameConfig {
  // Arena
  arenaRadius: number;          // default: 400 pixels
  
  // Balls
  ballRadius: number;           // default: 15 pixels
  ballMass: number;             // default: 1.0
  
  // Physics
  gravity: number;              // default: 400 px/s²
  friction: number;             // default: 0.98 (multiplier per tick)
  restitution: number;          // default: 0.8 (bounce energy retention)
  
  // Random impulses
  impulseInterval: number;      // default: 2 seconds
  impulseStrength: number;      // default: 200 px/s
  
  // Gap
  gapSize: number;              // default: 0.4 radians (~23 degrees)
  gapRotationSpeed: number;     // default: 0.5 radians/s
  
  // Match
  matchDuration: number;        // default: 90 seconds
  goalResetPause: number;       // default: 1 second
  
  // Power-ups
  powerSpawnInterval: number;   // default: 10 seconds (regular)
  powerSpawnIntervalSudden: number; // default: 5 seconds (sudden death)
  powerEffectDuration: number;  // default: 3 seconds
  maxQueueSize: number;         // default: 3
  accelerateMultiplier: number; // default: 2.0
  
  // Server
  tickRate: number;             // default: 60 Hz
}
```

**Validation Rules**:
- `arenaRadius` must be > `ballRadius * 4` (room for two balls plus gap)
- `gapSize` must be in range (0, π) — cannot be zero or half the circle
- `tickRate` must be between 20 and 120
- `matchDuration` must be > 0
- `maxQueueSize` must be >= 1

## Algorithmic Pseudocode

### Physics Step Algorithm

```typescript
function physicsStep(state: GameState, config: GameConfig, dt: number): void {
  for (const ball of state.balls) {
    if (ball.frozen) continue;

    // Apply gravity
    ball.velocity.y += config.gravity * dt;

    // Apply friction
    ball.velocity.x *= config.friction;
    ball.velocity.y *= config.friction;

    // Update position
    ball.position.x += ball.velocity.x * dt;
    ball.position.y += ball.velocity.y * dt;

    // Wall collision (circular boundary)
    const dist = magnitude(ball.position);
    const maxDist = config.arenaRadius - ball.radius;
    if (dist > maxDist) {
      // Reflect velocity off the circular wall normal
      const normal = normalize(ball.position);
      const dotProduct = dot(ball.velocity, normal);
      ball.velocity.x -= 2 * dotProduct * normal.x;
      ball.velocity.y -= 2 * dotProduct * normal.y;
      // Apply restitution (energy loss)
      ball.velocity.x *= config.restitution;
      ball.velocity.y *= config.restitution;
      // Push ball back inside
      ball.position.x = normal.x * maxDist;
      ball.position.y = normal.y * maxDist;
    }
  }

  // Ball-to-ball collision
  resolveBallCollision(state.balls[0], state.balls[1], config);
}
```

**Preconditions:**
- `dt > 0` and `dt <= 1/20` (max 50ms step to prevent tunneling)
- `state.balls` contains exactly 2 valid BallState objects
- `config` has all positive physics values

**Postconditions:**
- Both balls remain within arena bounds: `magnitude(ball.position) <= arenaRadius - ballRadius`
- Frozen balls have unchanged position and velocity
- Energy is conserved or reduced (never increases without external impulse)

**Loop Invariants:**
- After processing each ball: `magnitude(ball.position) <= config.arenaRadius - config.ballRadius`

### Ball-to-Ball Collision Algorithm

```typescript
function resolveBallCollision(a: BallState, b: BallState, config: GameConfig): void {
  const dx = b.position.x - a.position.x;
  const dy = b.position.y - a.position.y;
  const dist = Math.sqrt(dx * dx + dy * dy);
  const minDist = a.radius + b.radius;

  if (dist >= minDist || dist === 0) return; // No collision

  // Normal vector from a to b
  const nx = dx / dist;
  const ny = dy / dist;

  // Relative velocity
  const dvx = a.velocity.x - b.velocity.x;
  const dvy = a.velocity.y - b.velocity.y;

  // Relative velocity along collision normal
  const dvn = dvx * nx + dvy * ny;

  // Don't resolve if balls are separating
  if (dvn < 0) return;

  // Elastic collision impulse (equal mass)
  const impulse = dvn * config.restitution;

  // Apply impulse (skip frozen balls)
  if (!a.frozen) {
    a.velocity.x -= impulse * nx;
    a.velocity.y -= impulse * ny;
  }
  if (!b.frozen) {
    b.velocity.x += impulse * nx;
    b.velocity.y += impulse * ny;
  }

  // Separate overlapping balls
  const overlap = (minDist - dist) / 2;
  if (!a.frozen) {
    a.position.x -= overlap * nx;
    a.position.y -= overlap * ny;
  }
  if (!b.frozen) {
    b.position.x += overlap * nx;
    b.position.y += overlap * ny;
  }
}
```

**Preconditions:**
- Both balls have `radius > 0`
- Position values are finite numbers

**Postconditions:**
- After resolution: distance between ball centers >= `a.radius + b.radius`
- Momentum is conserved (adjusted by restitution)
- Frozen balls are not moved or have velocity changed

### Goal Detection Algorithm

```typescript
function checkGoalScored(
  balls: [BallState, BallState],
  gap: GapState,
  config: GameConfig
): GoalEvent | null {
  for (let i = 0; i < balls.length; i++) {
    const ball = balls[i];
    const dist = magnitude(ball.position);
    const maxDist = config.arenaRadius - ball.radius;

    // Ball must be at or beyond the arena boundary
    if (dist < maxDist) continue;

    // Calculate ball's angle relative to arena center
    const ballAngle = Math.atan2(ball.position.y, ball.position.x);

    // Normalize angles to [0, 2π)
    const normalizedBallAngle = normalizeAngle(ballAngle);
    const gapStart = normalizeAngle(gap.angle - gap.size / 2);
    const gapEnd = normalizeAngle(gap.angle + gap.size / 2);

    // Check if ball angle is within gap arc
    if (isAngleInArc(normalizedBallAngle, gapStart, gapEnd)) {
      return {
        scoringPlayerIndex: i,
        scoringPlayerId: ball.ownerId,
        ballPosition: { ...ball.position },
        timestamp: Date.now()
      };
    }
  }
  return null;
}
```

**Preconditions:**
- `gap.angle` is a valid radian value
- `gap.size > 0` and `gap.size < π`
- Ball positions are current (post-physics-step)

**Postconditions:**
- Returns `GoalEvent` if exactly one ball is at the boundary AND within gap arc
- Returns `null` if no ball is exiting through the gap
- The `scoringPlayerIndex` correctly identifies the ball owner

### Gap Rotation Algorithm

```typescript
function updateGap(gap: GapState, dt: number): void {
  gap.angle += gap.rotationSpeed * dt;
  // Keep angle in [0, 2π)
  gap.angle = normalizeAngle(gap.angle);
}
```

**Preconditions:**
- `dt > 0`
- `gap.rotationSpeed` is finite

**Postconditions:**
- `gap.angle` is in range [0, 2π)
- Gap has moved proportionally to elapsed time

### Power-up Spawn & Collection Algorithm

```typescript
function spawnPowerUp(state: GameState, config: GameConfig): PowerUpSpawn {
  const types: PowerUpType[] = ['accelerate', 'freeze', 'darken'];
  const type = types[Math.floor(Math.random() * types.length)];

  // Random position inside arena (with margin)
  const maxRadius = config.arenaRadius * 0.7;
  const angle = Math.random() * 2 * Math.PI;
  const radius = Math.random() * maxRadius;

  return {
    id: generateId(),
    type,
    position: { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius },
    active: true
  };
}

function checkPowerUpCollection(
  balls: [BallState, BallState],
  powerUps: PowerUpSpawn[],
  queues: [PowerQueue, PowerQueue],
  config: GameConfig
): void {
  const collectionRadius = config.ballRadius + 10; // pickup radius

  for (const powerUp of powerUps) {
    if (!powerUp.active) continue;

    for (let i = 0; i < balls.length; i++) {
      const ball = balls[i];
      const dx = ball.position.x - powerUp.position.x;
      const dy = ball.position.y - powerUp.position.y;
      const dist = Math.sqrt(dx * dx + dy * dy);

      if (dist <= collectionRadius) {
        powerUp.active = false;
        enqueuePower(queues[i], powerUp.type, config.maxQueueSize);
        break; // Only one player can collect
      }
    }
  }
}

function enqueuePower(queue: PowerQueue, type: PowerUpType, maxSize: number): void {
  // Find first empty slot
  const emptyIndex = queue.slots.indexOf(null);
  if (emptyIndex !== -1) {
    queue.slots[emptyIndex] = type;
  } else {
    // Queue full — shift left, discard oldest
    queue.slots.shift();
    queue.slots.push(type);
  }
}
```

**Preconditions (spawnPowerUp):**
- `config.arenaRadius > 0`
- Random number generator is available

**Postconditions (spawnPowerUp):**
- Returned spawn position is within 70% of arena radius
- Type is one of the three valid power-up types

**Preconditions (checkPowerUpCollection):**
- Ball positions are current
- PowerUp positions are valid

**Postconditions (checkPowerUpCollection):**
- Collected power-ups are marked `active: false`
- Player queue length never exceeds `maxQueueSize`
- If queue was full, oldest element was discarded

**Preconditions (enqueuePower):**
- `queue.slots` has length <= `maxSize`
- `type` is a valid PowerUpType

**Postconditions (enqueuePower):**
- `queue.slots.length <= maxSize`
- New power is at the end of the queue
- If queue was full, first element was removed (FIFO discard)

### Power Activation Algorithm

```typescript
function activatePower(
  playerId: string,
  playerIndex: number,
  queues: [PowerQueue, PowerQueue],
  physics: PhysicsSimulation,
  activeEffects: ActiveEffect[],
  config: GameConfig
): PowerActivationResult {
  const queue = queues[playerIndex];

  // Find first non-null slot
  const firstPowerIndex = queue.slots.findIndex(s => s !== null);
  if (firstPowerIndex === -1) {
    return { success: false, reason: 'empty_queue' };
  }

  const powerType = queue.slots[firstPowerIndex]!;
  queue.slots[firstPowerIndex] = null;
  // Compact: shift remaining powers left
  queue.slots = queue.slots.filter(s => s !== null);
  while (queue.slots.length < config.maxQueueSize) {
    queue.slots.push(null);
  }

  const opponentIndex = playerIndex === 0 ? 1 : 0;

  // Apply effect
  switch (powerType) {
    case 'accelerate':
      physics.accelerateBall(playerIndex, config.accelerateMultiplier);
      break;
    case 'freeze':
      physics.freezeBall(opponentIndex);
      break;
    case 'darken':
      // Darken is handled client-side via activeEffects broadcast
      break;
  }

  // Track active effect for duration management
  activeEffects.push({
    type: powerType,
    targetPlayerId: powerType === 'accelerate' ? playerId : getOpponentId(playerId),
    sourcePlayerId: playerId,
    remainingTime: config.powerEffectDuration
  });

  return { success: true, type: powerType };
}
```

**Preconditions:**
- `playerIndex` is 0 or 1
- `playerId` matches the player at `playerIndex`
- Physics simulation is running

**Postconditions:**
- If queue was empty: no side effects, returns failure
- If queue had power: first power removed, remaining shifted left
- Effect is applied immediately to physics or tracked for client rendering
- `activeEffects` contains new entry with full duration
- Queue maintains exactly `maxQueueSize` slots (null-padded)

### Match Flow State Machine

```typescript
function updateMatchFlow(state: GameState, config: GameConfig, dt: number): void {
  switch (state.matchPhase) {
    case 'waiting':
      // No action until both players connected
      break;

    case 'countdown':
      state.timeRemaining -= dt;
      if (state.timeRemaining <= 0) {
        state.matchPhase = 'playing';
        state.timeRemaining = config.matchDuration;
      }
      break;

    case 'playing':
      state.timeRemaining -= dt;
      if (state.timeRemaining <= 0) {
        if (state.scores[0] !== state.scores[1]) {
          state.matchPhase = 'ended';
          state.winner = state.scores[0] > state.scores[1]
            ? state.balls[0].ownerId
            : state.balls[1].ownerId;
        } else {
          state.matchPhase = 'sudden_death';
          state.timeRemaining = Infinity;
        }
      }
      break;

    case 'sudden_death':
      // Continues until a goal is scored (handled by scoring system)
      break;

    case 'ended':
      // No updates
      break;
  }
}
```

**Preconditions:**
- `state.matchPhase` is a valid phase
- `dt > 0`

**Postconditions:**
- Phase transitions are deterministic and unidirectional: waiting → countdown → playing → (sudden_death | ended) → ended
- Timer never goes negative in 'playing' phase (clamped to 0)
- Winner is set only when phase transitions to 'ended'
- Sudden death has no time limit

### Random Impulse Algorithm

```typescript
function applyRandomImpulses(
  balls: [BallState, BallState],
  impulseTimer: { elapsed: number },
  config: GameConfig,
  dt: number
): void {
  impulseTimer.elapsed += dt;

  if (impulseTimer.elapsed >= config.impulseInterval) {
    impulseTimer.elapsed = 0;

    for (const ball of balls) {
      if (ball.frozen) continue;

      // Random direction
      const angle = Math.random() * 2 * Math.PI;
      // Magnitude between 50% and 100% of configured strength (applied to total velocity magnitude)
      const strength = config.impulseStrength * (0.5 + Math.random() * 0.5);

      ball.velocity.x += Math.cos(angle) * strength;
      ball.velocity.y += Math.sin(angle) * strength;
    }
  }
}
```

**Preconditions:**
- `config.impulseInterval > 0`
- `config.impulseStrength > 0`

**Postconditions:**
- Impulses applied only when timer exceeds interval
- Frozen balls are not affected
- Impulse direction is uniformly random
- Impulse magnitude is between 50% and 100% of configured strength

## Key Functions with Formal Specifications

### Function: magnitude(v: Vec2): number

```typescript
function magnitude(v: Vec2): number {
  return Math.sqrt(v.x * v.x + v.y * v.y);
}
```

**Preconditions:**
- `v.x` and `v.y` are finite numbers

**Postconditions:**
- Returns value >= 0
- Returns 0 if and only if `v.x === 0 && v.y === 0`
- Result equals √(x² + y²)

**Loop Invariants:** N/A

### Function: normalizeAngle(angle: number): number

```typescript
function normalizeAngle(angle: number): number {
  let result = angle % (2 * Math.PI);
  if (result < 0) result += 2 * Math.PI;
  return result;
}
```

**Preconditions:**
- `angle` is a finite number

**Postconditions:**
- Returns value in range [0, 2π)
- `normalizeAngle(a) === normalizeAngle(a + 2πk)` for any integer k

**Loop Invariants:** N/A

### Function: isAngleInArc(angle, start, end): boolean

```typescript
function isAngleInArc(angle: number, start: number, end: number): boolean {
  // Handles wrap-around at 0/2π boundary
  if (start <= end) {
    return angle >= start && angle <= end;
  } else {
    // Arc wraps around 0
    return angle >= start || angle <= end;
  }
}
```

**Preconditions:**
- All angles are normalized to [0, 2π)

**Postconditions:**
- Returns true if angle is within the arc from start to end (going clockwise)
- Correctly handles wrap-around at the 0/2π boundary

**Loop Invariants:** N/A

## Example Usage

### Server Setup

```typescript
// server.ts
import { Server } from 'socket.io';
import { createGameEngine } from './engine';
import { RoomManager } from './rooms';

const io = new Server(3000, { cors: { origin: '*' } });
const rooms = new RoomManager();

io.on('connection', (socket) => {
  socket.on('create_room', () => {
    const roomId = rooms.createRoom();
    socket.join(roomId);
    rooms.joinRoom(roomId, socket.id);
    socket.emit('room_created', { roomId });
  });

  socket.on('join_room', ({ roomId }) => {
    const result = rooms.joinRoom(roomId, socket.id);
    if (result.success) {
      socket.join(roomId);
      socket.emit('joined', { playerIndex: result.playerIndex });
      // Start game when both players are in
      if (result.roomFull) {
        rooms.startGame(roomId, (state) => {
          io.to(roomId).emit('game_state', state);
        });
      }
    }
  });

  socket.on('activate_power', () => {
    const room = rooms.findPlayerRoom(socket.id);
    if (room) {
      rooms.handlePowerActivation(room.roomId, socket.id);
    }
  });
});
```

### Client Rendering

```typescript
// client.ts
import { io } from 'socket.io-client';

const socket = io('http://localhost:3000');
const canvas = document.getElementById('game') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;

let currentState: GameState | null = null;
let myPlayerIndex: number = -1;

socket.on('game_state', (state: GameState) => {
  currentState = state;
});

// Render loop
function render() {
  if (!currentState) { requestAnimationFrame(render); return; }

  const { balls, gap, powerUps, activeEffects } = currentState;

  // Check if darkened
  const isDarkened = activeEffects.some(
    e => e.type === 'darken' && e.targetPlayerId === myPlayerId
  );

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  if (isDarkened) {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    // Power-ups remain visible during darken effect
    drawPowerUps(ctx, powerUps);
  } else {
    drawArena(ctx, gap);
    drawBalls(ctx, balls);
    drawPowerUps(ctx, powerUps);
  }

  drawHUD(ctx, currentState); // Always show score/timer
  requestAnimationFrame(render);
}

// Power activation — the only player input
document.getElementById('power-btn')!.addEventListener('click', () => {
  socket.emit('activate_power');
});

render();
```

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Ball Containment

*For any* game state after a physics step, the magnitude of each ball's position SHALL be less than or equal to the arena radius minus the ball radius (balls never escape the arena except through the gap). If a ball violates this bound, it SHALL be repositioned to the boundary and all special states (frozen, accelerated) SHALL be cleared.

**Validates: Requirements 1.3, 1.4, 11.3**

### Property 2: Frozen Ball Immobility

*For any* ball where frozen is true, neither the physics step nor ball-to-ball collision resolution SHALL modify that ball's position or velocity.

**Validates: Requirements 1.5, 2.3**

### Property 3: Queue Size Invariant

*For any* sequence of power-up collections and activations, each player's Power_Queue SHALL always have exactly maxQueueSize slots (some may be null), and powers SHALL be ordered first-in-first-out.

**Validates: Requirements 5.1, 5.2, 5.3, 5.4**

### Property 4: Score Monotonicity

*For any* game state transition, each player's score SHALL only increase (never decrease) over the course of a match.

**Validates: Requirements 3.4**

### Property 5: Phase Ordering

*For any* sequence of match phase transitions, the phase SHALL progress only in the order: waiting → countdown → playing → (sudden_death | ended) → ended, with no backward transitions.

**Validates: Requirements 7.3, 7.4, 7.5, 7.7**

### Property 6: Goal Attribution

*For any* ball that exits through the gap, the goal SHALL be attributed to the owner of that specific ball (the ownerId field on the exiting ball).

**Validates: Requirements 3.3**

### Property 7: Effect Duration Bound

*For any* active power-up effect, it SHALL expire after exactly powerEffectDuration seconds with a tolerance of plus or minus one tick, and SHALL be removed from the active effects list upon expiry.

**Validates: Requirements 6.4, 6.5**

### Property 8: Sudden Death Termination

*For any* goal scored while the match phase is sudden_death, the match SHALL immediately transition to the ended phase and declare the scoring player as winner.

**Validates: Requirements 7.6**

### Property 9: Power-up Uniqueness

*For any* spawned power-up on the field, it SHALL be collectible by at most one player — once collected and marked inactive, no other ball interaction can collect it again.

**Validates: Requirements 4.5, 4.6**

### Property 10: Gap Continuity

*For any* gap state and positive dt, the gap angle after update SHALL equal the previous angle plus rotationSpeed times dt, normalized to [0, 2π), with no discontinuities.

**Validates: Requirements 3.1, 3.2**

### Property 11: Ball-to-Ball Separation

*For any* two balls after collision resolution, the distance between their centers SHALL be greater than or equal to the sum of their radii.

**Validates: Requirements 2.2**

### Property 12: Physics Forces Application

*For any* non-frozen ball during a physics step, gravity SHALL increase the y-velocity by gravity times dt, and friction SHALL multiply each velocity component by the friction coefficient.

**Validates: Requirements 1.1, 1.2**

### Property 13: Configuration Validation

*For any* GameConfig object, if arenaRadius is not greater than 4 times ballRadius, or gapSize is not in (0, π), or tickRate is not in [20, 120], or matchDuration is not greater than 0, or maxQueueSize is less than 1, the validation function SHALL reject the configuration.

**Validates: Requirements 13.1, 13.2, 13.3, 13.4, 13.5**

### Property 14: Power-up Spawn Position Bound

*For any* spawned power-up, the magnitude of its position SHALL be less than or equal to 70% of the arena radius.

**Validates: Requirements 4.3**

### Property 15: Rate Limiting

*For any* sequence of power activation attempts by a single player, activations within one second of the previous successful activation SHALL be rejected without modifying game state.

**Validates: Requirements 12.1, 12.2**

### Property 16: Post-Goal State Reset

*For any* goal event, after the reset both balls SHALL be positioned inside the arena with zero velocity, the active effects list SHALL be empty, all uncollected power-up spawns SHALL be removed (atomically with effects clearing), and all queue operations SHALL be frozen during the goal scoring process.

**Validates: Requirements 3.5, 3.6, 5.6**

### Property 17: dt Clamping

*For any* physics step where the provided dt exceeds 50 milliseconds, the Physics_Simulation SHALL clamp dt to 50 milliseconds before computing.

**Validates: Requirements 11.2**

### Property 18: GameState Serialization Round-Trip

*For any* valid GameState object, serializing to JSON and deserializing back SHALL produce an equivalent object (round-trip property).

**Validates: Requirements 8.3**

## Error Handling

### Error Scenario 1: Player Disconnection

**Condition**: A player's WebSocket connection drops during an active match
**Response**: Pause the game, notify remaining player, start 30-second reconnection timer
**Recovery**: If player reconnects within timeout, resume game. If timeout expires, declare remaining player as winner.

### Error Scenario 2: Invalid Power Activation

**Condition**: Player sends `activate_power` event when their queue is empty
**Response**: Server ignores the event, returns `{ success: false, reason: 'empty_queue' }`
**Recovery**: No state change. Client can display "No powers available" feedback.

### Error Scenario 3: Room Not Found

**Condition**: Player attempts to join a non-existent or full room
**Response**: Return `{ success: false, reason: 'room_not_found' | 'room_full' }`
**Recovery**: Client shows error message and prompts to create new room or try different code.

### Error Scenario 4: Physics Instability

**Condition**: Ball velocity or position becomes NaN or exceeds safe bounds
**Response**: Server detects infinite/NaN values during tick, resets affected ball to center with zero velocity
**Recovery**: Game continues with ball at safe position. Log warning for debugging.

### Error Scenario 5: Tick Lag Spike

**Condition**: Server tick takes longer than expected (dt > 100ms)
**Response**: Clamp dt to maximum safe value (50ms) to prevent physics tunneling
**Recovery**: Game may appear to slow down briefly but remains stable. Multiple sub-steps if needed.

## Testing Strategy

### Unit Testing Approach

Test individual algorithms in isolation:
- **Physics step**: Verify gravity application, friction reduction, wall collision reflection
- **Ball collision**: Verify energy transfer, separation, frozen ball immunity
- **Goal detection**: Verify angle calculations, gap boundary detection
- **Power queue**: Verify FIFO ordering, overflow discard, activation
- **Match flow**: Verify state transitions, timer countdown, sudden death trigger

Framework: Jest or Vitest

### Property-Based Testing Approach

Use property-based testing to verify invariants across random inputs:

**Property Test Library**: fast-check

Key properties to test:
- Balls never escape arena bounds after any physics step
- Queue size never exceeds max after any sequence of collections
- Score only increases after goal events
- Angle normalization is idempotent: `normalize(normalize(x)) === normalize(x)`
- Ball collision preserves total momentum (within restitution bounds)
- Power effects expire within tolerance of configured duration

### Integration Testing Approach

Test full game flow with simulated Socket.io connections:
- Two clients join room → game starts
- Goal scored → scores update, balls reset
- Power collected → appears in queue
- Power activated → effect applied and expires
- Timer expires → correct phase transition
- Disconnection → pause and reconnect flow

## Performance Considerations

- **Tick Rate**: 60Hz server tick provides smooth physics without excessive CPU or bandwidth. Each tick broadcasts ~500 bytes of state.
- **State Serialization**: GameState is kept flat and minimal — no nested references, no functions. JSON serialization is fast.
- **Collision Detection**: With only 2 balls and a circular arena, collision detection is O(1) per tick. No spatial partitioning needed.
- **Network Bandwidth**: At 60Hz with ~500 bytes per message, each client receives ~30KB/s. Well within WebSocket limits.
- **Client Interpolation**: Clients can interpolate between received states for visual smoothness if latency causes gaps.
- **Power-up Count**: Maximum active power-ups on field is bounded (old ones can expire or be collected), keeping iteration costs constant.

## Security Considerations

- **Authoritative Server**: All game logic runs server-side. Clients cannot manipulate physics, scores, or power-ups.
- **Input Validation**: Only valid event is `activate_power`. Server validates player identity and room membership before processing.
- **Rate Limiting**: Power activation limited to 1 per second per player to prevent spam.
- **Room Access**: Room codes are short-lived and can only be used once (2 players max).
- **No Sensitive Data**: Game state contains only positions, velocities, and scores. No PII is transmitted.

## Dependencies

| Package | Purpose | Version |
|---------|---------|---------|
| socket.io | Real-time bidirectional communication (server) | ^4.x |
| socket.io-client | Client-side socket connection | ^4.x |
| express | HTTP server for serving static client files | ^4.x |
| uuid | Generate unique room and power-up IDs | ^9.x |

**Dev Dependencies:**
| Package | Purpose | Version |
|---------|---------|---------|
| typescript | Type safety and compilation | ^5.x |
| vitest | Unit and property-based testing | ^1.x |
| fast-check | Property-based test generation | ^3.x |
| @types/node | Node.js type definitions | ^20.x |
