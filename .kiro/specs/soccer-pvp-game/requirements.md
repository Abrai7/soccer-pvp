# Requirements Document

## Introduction

Soccer PvP is a browser-based real-time multiplayer game where two players each own a soccer ball bouncing inside a circular arena. Physics governs ball movement (gravity, friction, random impulses) while players interact by clicking to parry (timing-based boost on wall/ball collisions) and using keyboard keys (A/S/D) to activate collected power-ups from specific queue slots. A rotating gap in the arena wall serves as the goal — when a ball fully exits through it, that ball's owner scores. Matches last 90 seconds with sudden death on ties. The system uses an authoritative server model with Node.js, Socket.io for real-time communication, and HTML5 Canvas for rendering.

## Glossary

- **Server**: The authoritative Node.js game server that runs physics simulation and manages all game state
- **Client**: The browser-based HTML5 Canvas application that renders game state and captures player input
- **Arena**: The circular playing field with a defined radius boundary
- **Ball**: A circular physics object owned by a player, subject to gravity, friction, and collisions
- **Gap**: A rotating opening in the arena wall through which balls can exit to score
- **Power_Up**: A collectible item spawned on the field that grants a temporary ability when activated
- **Power_Queue**: A per-player FIFO queue of collected power-ups with a maximum of 3 slots
- **Physics_Simulation**: The server-side engine computing ball positions, velocities, and collisions each tick
- **Match_Timer**: The countdown mechanism tracking remaining match time
- **Room_Manager**: The server component that creates/destroys game rooms and routes player messages
- **Game_Engine**: The orchestrator of a single match managing the physics loop, scoring, power-ups, and match flow
- **Scoring_System**: The component that detects goals and manages score state
- **Active_Effect**: A temporary power-up effect with a defined duration applied to a player or ball
- **Match_Phase**: One of the game states: waiting, countdown, playing, sudden_death, or ended
- **Tick**: A single server simulation step executed at a fixed rate (default 60Hz)

## Requirements

### Requirement 1: Arena Physics Simulation

**User Story:** As a player, I want realistic ball physics inside the circular arena, so that gameplay feels dynamic and unpredictable.

#### Acceptance Criteria

1. WHILE the match phase is playing or sudden_death, THE Physics_Simulation SHALL apply downward gravity (default 320 px/s²) to each non-frozen ball's y-velocity every tick
2. WHILE the match phase is playing or sudden_death, THE Physics_Simulation SHALL apply a friction multiplier (default 0.997) to both x and y velocity components of each non-frozen ball every tick to decelerate motion
3. WHILE the match phase is playing or sudden_death, THE Physics_Simulation SHALL update each non-frozen ball's position by adding velocity multiplied by dt each tick
4. WHEN a ball's distance from arena center exceeds the arena radius minus ball radius and the ball is not within the gap arc, THE Physics_Simulation SHALL reflect only the normal component of the ball's velocity off the circular wall normal and apply a restitution factor (default 0.97) to the normal component; the tangential component is preserved unchanged
5. WHEN a ball collides with the arena wall, THE Physics_Simulation SHALL reposition the ball to the boundary so it remains inside the arena
6. WHILE a ball is frozen, THE Physics_Simulation SHALL not modify that ball's position or velocity
7. WHEN the random impulse timer reaches the configured interval (default 1.75 seconds), THE Physics_Simulation SHALL apply a random-direction impulse to each non-frozen ball with total velocity magnitude (sqrt(vx² + vy²)) between 50% and 100% of configured strength (default 270 px/s) and reset the impulse timer to zero
8. THE Physics_Simulation SHALL enforce a minimum speed floor of 65 px/s — if a ball's speed drops below this threshold, it SHALL scale velocity up to the minimum while preserving direction

### Requirement 2: Ball-to-Ball Collision

**User Story:** As a player, I want balls to bounce off each other realistically, so that ball interactions create interesting gameplay dynamics.

#### Acceptance Criteria

1. WHEN two balls overlap (distance between centers is less than the sum of their radii) and the distance is greater than zero, THE Physics_Simulation SHALL resolve the collision using elastic impulse transfer along the collision normal, scaled by the restitution coefficient, applying the velocity change only to non-frozen balls
2. WHEN a ball-to-ball collision is resolved and both balls are non-frozen, THE Physics_Simulation SHALL separate the balls by moving each ball half the overlap distance along the collision normal so their distance equals or exceeds the sum of their radii
3. WHEN a ball-to-ball collision involves exactly one frozen ball, THE Physics_Simulation SHALL not modify the frozen ball's position or velocity, and SHALL move the non-frozen ball the full overlap distance along the collision normal to achieve separation
4. WHEN two balls are already separating (relative velocity along collision normal is negative), THE Physics_Simulation SHALL not apply collision resolution
5. IF both balls are frozen and overlapping, THEN THE Physics_Simulation SHALL skip collision resolution entirely without modifying either ball's position or velocity
6. IF the distance between two ball centers is zero, THEN THE Physics_Simulation SHALL skip collision resolution for that tick

### Requirement 3: Goal Scoring and Gap Rotation

**User Story:** As a player, I want a rotating goal gap in the arena wall, so that scoring opportunities arise dynamically.

#### Acceptance Criteria

1. WHILE the match phase is playing or sudden_death, THE Game_Engine SHALL rotate the gap at the configured angular speed (default 0.5 radians per second) each tick
2. THE Game_Engine SHALL maintain the gap angle normalized within the range 0 to 2π
3. WHEN a ball's center distance from the arena center equals or exceeds the arena radius plus the ball radius (full circumference must exit through gap) and the ball's angular position relative to the arena center falls within the gap arc (gap angle ± half gap size, handling wrap-around at the 0/2π boundary), THE Scoring_System SHALL register a goal for the owner of that ball
4. WHEN a goal is scored, THE Scoring_System SHALL increment the scoring player's score by one
5. WHEN a goal is scored, THE Game_Engine SHALL reset both balls to random positions at least 20% and no more than 70% of the arena radius from the center, with a minimum separation of 4 ball radii between them, and with zero velocity
6. WHEN a goal is scored, THE Game_Engine SHALL clear all active power-up effects; uncollected power-up spawns SHALL persist on the field and remain collectible after the reset
7. WHEN a goal is scored, THE Server SHALL broadcast a goal_scored event to both clients with the scoring player and updated scores
8. WHEN a goal is scored, THE Game_Engine SHALL pause physics for the configured reset duration (default 1 second) before resuming
9. IF both balls reach the gap arc in the same tick, THEN THE Scoring_System SHALL register a goal only for the ball processed first (lowest player index) and ignore the second ball's exit; this tie-breaking rule SHALL apply only when both balls reach the gap in the same tick, not across different ticks
10. WHEN a goal is scored, THE Game_Engine SHALL reset the gap angle to 3π/2 (top of arena) to prevent positional advantage
11. IF reverse_score effect is active when a goal is scored, THE Game_Engine SHALL attribute the goal to the opponent of the ball's owner instead

### Requirement 4: Power-Up Spawning and Collection

**User Story:** As a player, I want power-ups to appear on the field that I can collect with my ball, so that I have strategic options to influence the match.

#### Acceptance Criteria

1. WHILE the match phase is playing, THE Power_Up system SHALL spawn a new power-up at the configured interval (default 5 seconds)
2. WHILE the match phase is sudden_death, THE Power_Up system SHALL spawn a new power-up at the accelerated interval (default 5 seconds)
3. WHEN spawning a power-up, THE Power_Up system SHALL place it at a random position within 70% of the arena radius from the arena center
4. WHEN spawning a power-up, THE Power_Up system SHALL select the type from freeze, darken, widen_gap, block_gap, reverse_queue, reverse_score, steal_power, move_gap, spin_gap, or magnet with uniform probability (1/10 each)
5. WHEN a ball's distance to a power-up center is less than or equal to the collection radius (ball radius plus 10 pixels), THE Power_Up system SHALL collect that power-up for the ball's owner
6. WHEN a power-up is collected, THE Power_Up system SHALL mark it as inactive on the field so that no other ball can collect it
7. WHEN a power-up is collected, THE Power_Up system SHALL add it to the collecting player's Power_Queue
8. IF two balls are both within collection radius of the same power-up on the same tick, THEN THE Power_Up system SHALL award the power-up to the first-evaluated player by adding it to that player's queue and marking it inactive atomically

### Requirement 5: Power-Up Queue Management

**User Story:** As a player, I want to hold up to three power-ups at once in a predictable order, so that I can plan when to use them.

#### Acceptance Criteria

1. THE Power_Queue SHALL maintain exactly the configured maximum number of slots (default 3), with unused slots set to null and occupied slots ordered from oldest (index 0) to newest (highest index)
2. WHEN a power-up is collected and the queue has an empty slot, THE Power_Queue SHALL place the power-up in the lowest-index null slot
3. WHEN a power-up is collected and the queue is full (all slots non-null), THE Power_Queue SHALL discard the power-up at index 0, shift remaining power-ups toward index 0, and place the new power-up in the last slot
4. WHEN a player activates a power-up at a specific slot index (0, 1, or 2), THE Power_Queue SHALL remove the power-up at that slot, shift remaining power-ups toward index 0, and set vacated trailing slots to null
5. IF a player attempts to activate a power-up at a slot that is null or out of range, THEN THE Server SHALL reject the activation, return an empty_queue error, and not modify game state
6. WHEN a goal is scored, THE Power_Queue SHALL retain all currently queued power-ups for both players without modification; all queue operations (collection, activation) SHALL be frozen during goal scoring and no queue modifications SHALL be allowed

### Requirement 6: Power-Up Activation and Effects

**User Story:** As a player, I want to activate collected power-ups using keyboard keys (A/S/D) to choose which slot to use, gaining temporary advantages or disrupting my opponent.

#### Acceptance Criteria

1. WHEN a player presses A, S, or D (desktop) or taps a power slot button (mobile), THE Client SHALL emit an activate_power event with the corresponding slot index (0, 1, or 2) to activate a specific power-up from their queue
2. WHEN a player activates a freeze power-up, THE Game_Engine SHALL freeze the opponent's ball for the effect duration, preventing all physics-driven movement
3. WHEN a player activates a darken power-up, THE Server SHALL broadcast an active effect that causes the opponent's client to hide the arena, balls, and power-ups from view while keeping the HUD visible
4. WHEN a player activates a widen_gap power-up, THE Game_Engine SHALL double the gap size for the effect duration
5. WHEN a player activates a block_gap power-up, THE Game_Engine SHALL set the gap size to zero for the effect duration, preventing any goals
6. WHEN a player activates a reverse_queue power-up, THE Game_Engine SHALL instantly reverse the order of the opponent's power queue (no duration)
7. WHEN a player activates a reverse_score power-up, THE Game_Engine SHALL activate a 10-second effect where any goal scored counts for the opponent instead
8. WHEN a player activates a steal_power power-up, THE Game_Engine SHALL instantly remove a random power from the opponent's queue and add it to the activating player's queue (no duration, no effect if opponent's queue is empty)
9. WHEN a player activates a move_gap power-up, THE Game_Engine SHALL instantly teleport the gap to a random angle (no duration)
10. WHEN a player activates a spin_gap power-up, THE Game_Engine SHALL triple the gap rotation speed for the effect duration
11. WHEN a player activates a magnet power-up, THE Game_Engine SHALL apply a strong pull force (1500 px/s²) toward the arena center on the opponent's ball for the effect duration
12. WHEN a duration-based power-up effect expires, THE Game_Engine SHALL reverse the effect (unfreeze ball, restore gap size/speed, remove darken)
13. THE Game_Engine SHALL enforce a power-up effect duration of 3 seconds (except reverse_score which is 10 seconds) with a tolerance of plus or minus one tick
14. IF a player activates a power-up of the same type as an already active effect on the same target, THEN THE Game_Engine SHALL reset that effect's remaining time rather than stacking
15. WHEN a player activates a specific slot that is empty (null), THE Server SHALL reject the activation without modifying game state

### Requirement 7: Match Flow and Timer

**User Story:** As a player, I want matches with defined phases and time limits, so that games have structure and reach a conclusion.

#### Acceptance Criteria

1. WHILE the match phase is waiting, THE Game_Engine SHALL not run physics or spawn power-ups
2. WHEN both players connect to a room, THE Game_Engine SHALL transition from waiting to countdown phase and start the countdown timer at the configured duration (default 3 seconds)
3. WHEN the countdown phase timer reaches zero, THE Game_Engine SHALL transition to the playing phase and start the match timer at the configured duration (default 90 seconds)
4. WHEN the match timer reaches zero and scores are unequal and the current phase is playing, THE Game_Engine SHALL transition to the ended phase and declare the higher-scoring player as winner
5. WHEN the match timer reaches zero and scores are tied, THE Game_Engine SHALL transition to the sudden_death phase with no time limit
6. WHILE the match phase is sudden_death, WHEN a goal is scored, THE Game_Engine SHALL transition to the ended phase within the same tick and declare the scoring player as winner
7. THE Game_Engine SHALL enforce that match phase transitions follow the order: waiting to countdown to playing to either sudden_death or ended to ended
8. WHEN the match phase transitions to ended, THE Server SHALL broadcast the final game state including the winner identifier to both clients

### Requirement 8: Real-Time Networking

**User Story:** As a player, I want smooth real-time gameplay with my opponent, so that we both experience the same match state.

#### Acceptance Criteria

1. WHILE the match phase is countdown, playing, or sudden_death, THE Server SHALL broadcast the complete GameState to both connected clients every tick (default 60Hz)
2. WHEN a client sends an activate_power event, THE Server SHALL validate the player's identity and room membership before processing
3. IF an activate_power event fails identity or room membership validation, THEN THE Server SHALL discard the event without modifying game state
4. THE Server SHALL serialize the GameState as a JSON structure containing no circular references, no function values, and no undefined values
5. WHEN the Server broadcasts game state, THE Client SHALL render the received state on the HTML5 Canvas; IF the Client cannot render before the next state broadcast arrives, THE Client SHALL skip rendering and process the most recent state instead
6. WHEN the Client receives a game state with a timestamp older than the most recently rendered state, THE Client SHALL discard the out-of-order state without rendering it

### Requirement 9: Room Management

**User Story:** As a player, I want to create or join game rooms, so that I can play against a specific opponent.

#### Acceptance Criteria

1. WHEN a player requests room creation, THE Room_Manager SHALL generate a room identifier that is unique among all active rooms, between 4 and 8 alphanumeric characters in length, and add the player to that room
2. WHEN a player requests to join a room, THE Room_Manager SHALL verify the room exists and has fewer than two players before admitting the player
3. IF a player attempts to join a non-existent room, THEN THE Room_Manager SHALL return a room_not_found error
4. IF a player attempts to join a full room, THEN THE Room_Manager SHALL return a room_full error
5. WHEN a player disconnects during an active match, THE Server SHALL pause physics simulation, the match timer, and power-up spawning, and start a 15-second reconnection timer
6. IF the disconnected player reconnects within the timeout, THEN THE Server SHALL resume physics simulation, the match timer, and power-up spawning from the exact state at the moment of disconnection
7. IF the reconnection timeout expires, THEN THE Server SHALL always declare the remaining connected player as winner and end the match regardless of current scores
8. IF a player who is already in a room requests to create or join another room, THEN THE Room_Manager SHALL return an already_in_room error without modifying any room state
9. IF a player disconnects while the match phase is waiting (before opponent joins), THEN THE Room_Manager SHALL destroy the entire room, remove all players from it, and release the room identifier, requiring all affected players to create or join new rooms

### Requirement 10: Client Rendering

**User Story:** As a player, I want a clear visual display of the arena, balls, power-ups, and match information, so that I can follow the game.

#### Acceptance Criteria

1. THE Client SHALL render the circular arena boundary with a background field image, with the rotating gap rendered as a break in the boundary arc at the current gap angle and size
2. THE Client SHALL render both balls as PNG images with rotation effect and a colored ring for player differentiation (e.g., Player 1 blue ring, Player 2 red ring)
3. THE Client SHALL render active power-up spawns on the field at their positions with emoji icons indicating their type
4. THE Client SHALL display a TV-style scoreboard HUD showing remaining time (MM:SS format), ball images, 3-letter uppercase abbreviations of player usernames, and current scores for both players, along with each player's power-up queue contents
5. WHILE a darken effect is currently active and targets the local player, THE Client SHALL hide the arena boundary, balls, and gap while keeping the HUD (scores, timer, queue) and power-up spawns visible
6. THE Client SHALL render frozen balls with a distinct visual state (e.g., ice overlay or color change) to indicate they are immobilized
7. THE Client SHALL render the countdown phase with a visible countdown number displayed at the center of the arena
8. THE Client SHALL display event text (goals scored, powers activated) between the player queues for 3 seconds

### Requirement 11: Physics Safety and Stability

**User Story:** As a player, I want the game to remain stable even under extreme physics conditions, so that matches never break due to simulation errors.

#### Acceptance Criteria

1. IF a ball's velocity or position component (x or y) becomes NaN or infinite, THEN THE Physics_Simulation SHALL reset that ball to the arena center (0, 0) with zero velocity and clear any frozen or accelerated state on that ball
2. IF a server tick dt exceeds 50 milliseconds, THEN THE Physics_Simulation SHALL clamp dt to 50 milliseconds and discard any excess elapsed time to prevent tunneling
3. WHEN the Physics_Simulation completes a tick, THE Physics_Simulation SHALL verify that each ball's position magnitude is less than or equal to arena radius minus ball radius, and if violated, reposition the ball to the nearest point on the arena boundary facing inward and clear any frozen or accelerated state on that ball
4. THE Physics_Simulation SHALL cap each ball's velocity magnitude to a maximum of 2000 pixels per second; IF a ball's speed exceeds this limit, THEN THE Physics_Simulation SHALL scale the velocity vector down to 2000 pixels per second while preserving direction

### Requirement 12: Input Rate Limiting

**User Story:** As a player, I want fair gameplay where no one can spam power-up activations, so that matches remain balanced.

#### Acceptance Criteria

1. THE Server SHALL limit power-up activation to a maximum of one per second per player, using a sliding window starting from the last successful activation timestamp
2. IF a player sends an activate_power event within the rate limit window (less than 1 second since their last successful activation), THEN THE Server SHALL ignore the event without modifying game state and without sending an acknowledgment to the client
3. WHEN a player sends their first activate_power event in a match, THE Server SHALL process it without rate limit constraint

### Requirement 13: Game Configuration Validation

**User Story:** As a developer, I want game configuration values validated at startup, so that the server never runs with invalid parameters.

#### Acceptance Criteria

1. THE Server SHALL validate that arena radius is a positive number greater than four times the ball radius
2. THE Server SHALL validate that gap size is a numeric value greater than zero and less than π radians
3. THE Server SHALL validate that tick rate is an integer between 20 and 120 inclusive
4. THE Server SHALL validate that match duration is a positive number greater than zero and no greater than 600 seconds
5. THE Server SHALL validate that maximum queue size is an integer of at least 1 and no greater than 10
6. THE Server SHALL validate that gravity, friction, restitution, impulse strength, impulse interval, gap rotation speed, power spawn intervals, power effect duration, and accelerate multiplier are positive numbers
7. IF any configuration value fails validation, THEN THE Server SHALL refuse to start, report all failing parameters with the parameter name and the constraint that was violated, and exit with a non-zero status code; all three actions (refuse start, report errors, exit non-zero) SHALL succeed together — if any part fails, server behavior is undefined
8. WHEN the Server process starts, THE Server SHALL complete all configuration validation before accepting any client connections

### Requirement 14: Parry Mechanic

**User Story:** As a player, I want to time my clicks to boost my ball when it bounces, so that I have direct influence over ball speed.

#### Acceptance Criteria

1. WHEN a ball bounces off a wall or collides with the opponent's ball, THE Game_Engine SHALL record the bounce timestamp for that ball
2. WHEN a player clicks (desktop) or taps (mobile) the arena within 200ms of their ball's last bounce, THE Game_Engine SHALL multiply that ball's velocity by 1.35 (parry boost)
3. AFTER a successful parry, THE Game_Engine SHALL reset the bounce timestamp to prevent double-triggering from the same bounce
4. IF a ball is frozen, THEN parry attempts SHALL be rejected

### Requirement 15: Username and Ball Selection

**User Story:** As a player, I want to choose a username and ball skin, so that I can personalize my experience.

#### Acceptance Criteria

1. THE Client SHALL provide input fields for username and ball selection before creating or joining a room
2. THE Server SHALL store each player's username and ball choice and include them in every GameState broadcast as playerNames and playerBalls
3. THE Client SHALL render the selected ball image on each player's ball and display the username above it
4. THE Client SHALL display player abbreviations (first 3 letters uppercase) and ball images in the TV-style scoreboard

### Requirement 16: Mobile Support

**User Story:** As a mobile player, I want to play the game on my phone with touch controls.

#### Acceptance Criteria

1. THE Client SHALL detect touch devices and display power activation buttons below the canvas
2. THE Client SHALL accept tap events on the canvas as parry input
3. THE Client SHALL resize the canvas responsively to fit the device viewport
4. THE Client SHALL prevent scrolling and zooming during gameplay
5. THE Client SHALL render the canvas at device pixel ratio for crisp display on retina screens

### Requirement 17: Goal Celebration

**User Story:** As a player, I want a visual celebration when a goal is scored.

#### Acceptance Criteria

1. WHEN a goal is scored, THE Client SHALL display a goal celebration image centered over the canvas
2. THE celebration SHALL fade in over 0.5 seconds, remain visible for 1 second, and fade out over 0.5 seconds (2 seconds total)

### Requirement 18: Opponent Disconnect Notification

**User Story:** As a player, I want to know when my opponent disconnects so I don't think there's a server error.

#### Acceptance Criteria

1. WHEN the opponent disconnects during an active match, THE Server SHALL notify the remaining player via an opponent_disconnected event
2. THE Client SHALL display a modal informing the player that the opponent disconnected and is waiting to reconnect
3. WHEN the opponent reconnects, THE Server SHALL notify the remaining player via an opponent_reconnected event and THE Client SHALL hide the modal
