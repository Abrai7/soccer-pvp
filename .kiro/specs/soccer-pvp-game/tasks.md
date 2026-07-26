# Implementation Plan: Soccer PvP Ball Game

## Overview

Implement a browser-based real-time multiplayer soccer game with authoritative server architecture. The server (Node.js + Socket.io) runs physics simulation at 60Hz and broadcasts state to two HTML5 Canvas clients. Players interact only by activating collected power-ups. A rotating gap in the circular arena wall serves as the goal.

## Tasks

- [x] 1. Set up project structure and core interfaces
  - [x] 1.1 Initialize project with TypeScript, Express, Socket.io, and Vitest
    - Create package.json with dependencies: socket.io, socket.io-client, express, uuid
    - Create tsconfig.json with strict mode for server and client
    - Create directory structure: src/server/, src/client/, src/shared/, tests/
    - Set up Vitest config with fast-check for property-based testing
    - _Requirements: 13.1, 13.2, 13.3, 13.4, 13.5, 13.6_

  - [x] 1.2 Define shared data models and interfaces
    - Create src/shared/types.ts with Vec2, BallState, GapState, PowerUpType, PowerUpSpawn, PowerQueue, ActiveEffect, GameState, RoomState, PlayerInfo, GameConfig interfaces
    - Create src/shared/constants.ts with default GameConfig values
    - _Requirements: 1.1, 3.1, 4.4, 5.1, 6.7_

  - [x] 1.3 Implement configuration validation
    - Create src/server/config-validator.ts
    - Validate arenaRadius > 4 * ballRadius
    - Validate gapSize in (0, π)
    - Validate tickRate in [20, 120]
    - Validate matchDuration > 0 and <= 600
    - Validate maxQueueSize >= 1 and <= 10
    - Validate all physics values are positive numbers
    - On failure: report all failing parameters with constraint info, exit non-zero
    - _Requirements: 13.1, 13.2, 13.3, 13.4, 13.5, 13.6, 13.7, 13.8_

  - [x]* 1.4 Write property test for configuration validation
    - **Property 13: Configuration Validation**
    - **Validates: Requirements 13.1, 13.2, 13.3, 13.4, 13.5**

- [x] 2. Implement physics simulation
  - [x] 2.1 Implement vector math utilities
    - Create src/shared/vec2.ts with magnitude, normalize, dot, add, scale, subtract functions
    - Implement normalizeAngle and isAngleInArc helper functions
    - _Requirements: 1.3, 3.2, 3.3_

  - [x]* 2.2 Write property tests for vector math
    - **Property 10: Gap Continuity** (normalizeAngle idempotence)
    - **Validates: Requirements 3.1, 3.2**

  - [x] 2.3 Implement core physics step
    - Create src/server/physics.ts implementing PhysicsSimulation interface
    - Apply gravity to non-frozen balls (y-velocity += gravity * dt)
    - Apply friction multiplier to both velocity components
    - Update positions (position += velocity * dt)
    - Implement circular wall collision detection and reflection
    - Reposition balls inside boundary after collision
    - Cap velocity magnitude to 2000 px/s
    - Clamp dt to 50ms maximum
    - Reset balls to center with zero velocity if NaN/Infinity detected
    - Post-tick verification: ensure balls within arena bounds
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 11.1, 11.2, 11.3, 11.4_

  - [x]* 2.4 Write property tests for physics simulation
    - **Property 1: Ball Containment**
    - **Validates: Requirements 1.3, 1.4, 11.3**

  - [x]* 2.5 Write property test for frozen ball immobility
    - **Property 2: Frozen Ball Immobility**
    - **Validates: Requirements 1.5, 2.3**

  - [x] 2.6 Implement ball-to-ball collision resolution
    - Compute collision normal between overlapping balls
    - Calculate elastic impulse transfer scaled by restitution
    - Apply velocity changes only to non-frozen balls
    - Separate overlapping balls (half each, or full for frozen case)
    - Skip resolution if balls are separating or both frozen or distance is zero
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6_

  - [x]* 2.7 Write property test for ball-to-ball separation
    - **Property 11: Ball-to-Ball Separation**
    - **Validates: Requirements 2.2**

  - [x]* 2.8 Write property test for physics forces application
    - **Property 12: Physics Forces Application**
    - **Validates: Requirements 1.1, 1.2**

  - [x] 2.9 Implement random impulse system
    - Create impulse timer tracking elapsed time
    - Apply random-direction impulse to non-frozen balls when timer triggers
    - Magnitude between 50% and 100% of configured strength
    - Reset timer after application
    - _Requirements: 1.7_

  - [x]* 2.10 Write property test for dt clamping
    - **Property 17: dt Clamping**
    - **Validates: Requirements 11.2**

- [x] 3. Checkpoint - Ensure all physics tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 4. Implement scoring system and gap rotation
  - [x] 4.1 Implement gap rotation
    - Create gap update logic: angle += rotationSpeed * dt
    - Normalize angle to [0, 2π) after each update
    - _Requirements: 3.1, 3.2_

  - [x] 4.2 Implement goal detection
    - Create src/server/scoring.ts implementing ScoringSystem interface
    - Check if ball is at/beyond arena boundary
    - Calculate ball's angular position relative to center
    - Check if angle falls within gap arc (handle wrap-around)
    - Handle same-tick tie-breaking (lowest player index wins)
    - _Requirements: 3.3, 3.9_

  - [x]* 4.3 Write property test for goal attribution
    - **Property 6: Goal Attribution**
    - **Validates: Requirements 3.3**

  - [x] 4.4 Implement post-goal reset
    - Reset both balls to random positions (20%-70% of arena radius, 4+ ball radii apart)
    - Set velocity to zero on both balls
    - Clear all active power-up effects atomically with removing uncollected spawns
    - Pause physics for configured reset duration (default 1s)
    - Increment scoring player's score
    - _Requirements: 3.4, 3.5, 3.6, 3.7, 3.8_

  - [x]* 4.4a Write property tests for post-goal state reset
    - **Property 4: Score Monotonicity**
    - **Validates: Requirements 3.4**
    - **Property 16: Post-Goal State Reset**
    - **Validates: Requirements 3.5, 3.6, 5.6**

- [x] 5. Implement power-up system
  - [x] 5.1 Implement power-up spawning
    - Create src/server/powerups.ts implementing PowerUpSystem interface
    - Spawn at configured intervals (10s playing, 5s sudden death)
    - Random position within 70% arena radius
    - Uniform random type selection (accelerate, freeze, darken)
    - _Requirements: 4.1, 4.2, 4.3, 4.4_

  - [x]* 5.2 Write property test for power-up spawn position
    - **Property 14: Power-up Spawn Position Bound**
    - **Validates: Requirements 4.3**

  - [x] 5.3 Implement power-up collection
    - Detect ball-powerup collision (ball radius + 10px)
    - Mark collected power-up as inactive
    - Add to collecting player's queue
    - Handle same-tick tie-breaking (first-evaluated player wins)
    - _Requirements: 4.5, 4.6, 4.7, 4.8_

  - [x]* 5.4 Write property test for power-up uniqueness
    - **Property 9: Power-up Uniqueness**
    - **Validates: Requirements 4.5, 4.6**

  - [x] 5.5 Implement power-up queue management
    - Maintain exactly maxQueueSize slots per player (null-padded)
    - Place in lowest-index null slot when space available
    - FIFO discard on overflow (remove index 0, shift left, add at end)
    - Activation removes lowest non-null, shifts remaining, null-pads
    - Freeze queue during goal scoring
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6_

  - [x]* 5.6 Write property test for queue size invariant
    - **Property 3: Queue Size Invariant**
    - **Validates: Requirements 5.1, 5.2, 5.3, 5.4**

  - [x] 5.7 Implement power-up activation and effects
    - Freeze: freeze opponent's ball
    - Darken: add active effect for opponent client rendering
    - Widen_gap: double gap size temporarily for easier scoring
    - Block_gap: close gap entirely temporarily to prevent scoring
    - Slot-based activation via A/S/D keys (activates specific slot index 0/1/2)
    - Track effect duration, expire after configured time (±1 tick tolerance)
    - Reset duration if same type activated on same target
    - Reject activation if slot is empty (return empty_queue error)
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8, 6.9_

  - [x]* 5.8 Write property test for effect duration bound
    - **Property 7: Effect Duration Bound**
    - **Validates: Requirements 6.4, 6.5**

- [x] 6. Checkpoint - Ensure all power-up and scoring tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 7. Implement match flow and game engine
  - [x] 7.1 Implement match phase state machine
    - Create src/server/game-engine.ts implementing GameEngine interface
    - Implement phase transitions: waiting → countdown → playing → (sudden_death | ended) → ended
    - Countdown: decrement timer, transition to playing when zero
    - Playing: decrement match timer, check scores at zero for ended vs sudden_death
    - Sudden death: no time limit, end on first goal
    - Set winner on transition to ended
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7, 7.8_

  - [x]* 7.2 Write property tests for match flow
    - **Property 5: Phase Ordering**
    - **Validates: Requirements 7.3, 7.4, 7.5, 7.7**
    - **Property 8: Sudden Death Termination**
    - **Validates: Requirements 7.6**

  - [x] 7.3 Implement fixed-rate game loop
    - Run physics step, power-up update, gap rotation, scoring check, match timer each tick
    - Coordinate all subsystems per tick
    - Produce serializable GameState for broadcast
    - _Requirements: 8.1, 8.4_

  - [x] 7.4 Implement rate limiting for power activation
    - Track last successful activation timestamp per player
    - Reject activations within 1 second of last success
    - Allow first activation without constraint
    - _Requirements: 12.1, 12.2, 12.3_

  - [x]* 7.5 Write property test for rate limiting
    - **Property 15: Rate Limiting**
    - **Validates: Requirements 12.1, 12.2**

- [x] 8. Implement room management and networking
  - [x] 8.1 Implement Room Manager
    - Create src/server/room-manager.ts implementing RoomManager interface
    - Generate unique room codes (4-8 alphanumeric characters)
    - Track player connections per room (max 2)
    - Handle create, join, leave operations
    - Return appropriate errors: room_not_found, room_full, already_in_room
    - Destroy room if player disconnects during waiting phase
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.8, 9.9_

  - [x] 8.2 Implement disconnection and reconnection handling
    - Pause physics, match timer, and power-up spawning on disconnect
    - Start 15-second reconnection timer
    - Resume from exact state on reconnect
    - Declare connected player as winner on timeout
    - _Requirements: 9.5, 9.6, 9.7_

  - [x] 8.3 Implement Socket.io server integration
    - Create src/server/index.ts as main entry point
    - Validate configuration before accepting connections
    - Set up Socket.io event handlers: create_room, join_room, activate_power, disconnect
    - Broadcast GameState every tick to room members
    - Broadcast goal_scored events
    - Broadcast final state with winner on match end
    - Validate player identity and room membership on activate_power
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 3.7, 7.8, 13.8_

  - [x]* 8.4 Write property test for GameState serialization
    - **Property 18: GameState Serialization Round-Trip**
    - **Validates: Requirements 8.3**

- [x] 9. Checkpoint - Ensure server tests pass end-to-end
  - Ensure all tests pass, ask the user if questions arise.

- [x] 10. Implement client rendering
  - [x] 10.1 Create HTML page and Canvas setup
    - Create src/client/index.html with canvas element and power activation button
    - Create src/client/client.ts with Socket.io client connection
    - Set up canvas sizing and coordinate system (center-origin)
    - _Requirements: 10.1, 10.4_

  - [x] 10.2 Implement arena and game element rendering
    - Draw circular arena boundary with gap as a break in the arc
    - Draw both balls with distinct player colors (blue/red)
    - Draw frozen balls with ice visual overlay
    - Draw power-up spawns with type-specific visuals
    - Draw countdown number at arena center during countdown phase
    - _Requirements: 10.1, 10.2, 10.3, 10.6, 10.7_

  - [x] 10.3 Implement HUD and darken effect rendering
    - Render scores, remaining time, match phase, and queue contents
    - Implement darken effect: hide arena/balls/gap, keep HUD and power-ups visible
    - Handle out-of-order state by discarding older timestamps
    - Skip rendering if next state arrives before current render completes
    - _Requirements: 10.4, 10.5, 8.5, 8.6_

  - [x] 10.4 Implement client input handling and Socket.io events
    - Wire power activation button to emit activate_power event
    - Listen for game_state, room_created, joined, goal_scored events
    - Store player index and render accordingly
    - _Requirements: 8.2, 6.3_

- [x] 11. Wire everything together and integration test
  - [x] 11.1 Create Express static file server for client assets
    - Serve compiled client files from Express
    - Set up build script to compile client TypeScript
    - _Requirements: 8.1_

  - [x] 11.2 End-to-end wiring and smoke test
    - Verify two clients can connect, create/join room, play a full match
    - Verify goal scoring triggers correct reset and broadcast
    - Verify power-up collection, queueing, and activation work through network
    - Verify disconnection/reconnection flow
    - Write integration tests using simulated Socket.io connections
    - _Requirements: 8.1, 8.2, 9.1, 9.2, 9.5, 9.6, 9.7_

- [x] 12. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Post-implementation changes: Physics tuned (gravity 320, friction 0.997, restitution 0.97), 6 new power types added, parry mechanic added, mobile support added, username/ball selection added, goal celebration added, background field image added, TV-style scoreboard added, goal scoring requires full ball exit, power-ups persist after goals, gap resets to top on goal, opponent disconnect modal added, reconnection timeout is 15 seconds
- Tasks marked with `*` are optional and can be skipped for faster MVP
- Each task references specific requirements for traceability
- Checkpoints ensure incremental validation
- Property tests validate universal correctness properties from the design document
- Unit tests validate specific examples and edge cases
- The server is authoritative — all game logic runs server-side
- TypeScript is used throughout (server and client)
- Vitest with fast-check is the testing stack

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2"] },
    { "id": 2, "tasks": ["1.3", "2.1"] },
    { "id": 3, "tasks": ["1.4", "2.2", "2.3"] },
    { "id": 4, "tasks": ["2.4", "2.5", "2.6", "2.9"] },
    { "id": 5, "tasks": ["2.7", "2.8", "2.10", "4.1"] },
    { "id": 6, "tasks": ["4.2", "4.4"] },
    { "id": 7, "tasks": ["4.3", "4.4a", "5.1"] },
    { "id": 8, "tasks": ["5.2", "5.3", "5.5"] },
    { "id": 9, "tasks": ["5.4", "5.6", "5.7"] },
    { "id": 10, "tasks": ["5.8", "7.1"] },
    { "id": 11, "tasks": ["7.2", "7.3", "7.4"] },
    { "id": 12, "tasks": ["7.5", "8.1"] },
    { "id": 13, "tasks": ["8.2", "8.3"] },
    { "id": 14, "tasks": ["8.4", "10.1"] },
    { "id": 15, "tasks": ["10.2", "10.3", "10.4"] },
    { "id": 16, "tasks": ["11.1"] },
    { "id": 17, "tasks": ["11.2"] }
  ]
}
```
