# Soccer PvP

A browser-based real-time multiplayer soccer game where two players each own a ball bouncing inside a circular arena. Physics controls ball movement while players interact through timing-based parries and power-ups. Score by getting your ball through the rotating gap in the arena wall.

## How to Play

**Objective:** Score more goals than your opponent within 90 seconds. Your ball must fully exit through the rotating gap in the arena wall to score.

**Controls:**

| Action | Desktop | Mobile |
|--------|---------|--------|
| Parry (boost ball on bounce) | Click on arena | Tap on arena |
| Activate power slot 1 | A key | Tap button 1 |
| Activate power slot 2 | S key | Tap button 2 |
| Activate power slot 3 | D key | Tap button 3 |

**Tips:**
- Time your parry clicks right when your ball bounces off a wall or the opponent's ball (200ms window)
- Collect power-ups by moving your ball over them
- Choose which power to activate strategically — you can pick any slot, not just the first

## Tech Stack

- **Server:** Node.js, Express, Socket.io, TypeScript
- **Client:** HTML5 Canvas, TypeScript, Socket.io Client
- **Build:** esbuild (client bundler), tsc (server compiler)
- **Testing:** Vitest, fast-check (property-based testing)

## Getting Started

```bash
# Clone the repository
git clone https://github.com/Abrai7/soccer-pvp.git
cd soccer-pvp

# Install dependencies
npm install

# Build server and client
npm run build

# Start the server
npm start
```

Open `http://localhost:3000` in two browser windows to play.

## Scripts

| Script | Description |
|--------|-------------|
| `npm run build` | Builds both server and client |
| `npm run build:server` | Compiles server TypeScript to `dist/` |
| `npm run build:client` | Bundles client with esbuild and copies assets to `dist/client/` |
| `npm start` | Starts the production server |
| `npm run dev` | Starts the development server with tsx (auto-reload) |
| `npm test` | Runs all tests once |
| `npm run test:watch` | Runs tests in watch mode |

## Features

**Real-Time Multiplayer**
- Authoritative server architecture — all game logic runs server-side
- 60Hz tick rate with Socket.io WebSocket communication
- Room-based matchmaking with shareable room codes
- Disconnect/reconnect handling with 15-second timeout

**Physics**
- Gravity, friction, and elastic wall bounces inside a circular arena
- Ball-to-ball collisions with proper separation
- Random impulses keep balls in constant motion
- Minimum speed floor prevents balls from stopping

**Parry Mechanic**
- Click/tap the arena within 200ms of a bounce to boost your ball's speed by 1.35x
- Rewards timing and engagement without direct ball control

**10 Power-Ups**
- ❄ **Freeze** — freezes opponent's ball for 3s
- 👁 **Hide** — opponent can't see the board for 3s
- ↔ **Stretch** — doubles gap size for 3s
- 🚫 **Block** — closes gap entirely for 3s
- 🔄 **Reverse Queue** — reverses opponent's power queue (instant)
- 👑 **Reverse Score** — goals count for opponent for 10s
- 🫳 **Steal Power** — steals a random power from opponent (instant)
- 🎯 **Move Gap** — teleports gap to random position (instant)
- 🌀 **Spin Gap** — triples gap rotation speed for 3s
- 🧲 **Magnet** — pulls opponent's ball toward center for 3s

**Mobile Support**
- Responsive canvas that scales to any screen size
- Touch controls for parry and power activation
- Device pixel ratio rendering for crisp visuals
- Prevented zoom and scroll during gameplay

**Customization**
- Username input with 3-letter abbreviation on scoreboard
- Ball skin selection (Trionda, Al Rihla, Telstar)
- TV-style scoreboard with ball images and player names

## Project Structure

```
src/
├── server/          # Authoritative game server
│   ├── index.ts         # Express + Socket.io entry point
│   ├── game-engine.ts   # Match orchestrator
│   ├── physics.ts       # Physics simulation
│   ├── scoring.ts       # Goal detection
│   ├── powerups.ts      # Power-up spawning & collection
│   ├── effects.ts       # Power-up activation & duration
│   ├── queue.ts         # Power queue management
│   ├── gap.ts           # Gap rotation
│   ├── room-manager.ts  # Room creation & player tracking
│   ├── game-loop.ts     # Fixed-rate tick loop
│   ├── rate-limiter.ts  # Input rate limiting
│   ├── disconnect-handler.ts  # Reconnection logic
│   ├── goal-reset.ts    # Post-goal state reset
│   └── config-validator.ts    # Startup config validation
├── client/          # Browser client
│   ├── index.html       # Game page with lobby & tutorial
│   ├── client.ts        # Socket.io connection & input handling
│   └── renderer.ts      # Canvas rendering (arena, balls, HUD)
├── shared/          # Shared between server & client
│   ├── types.ts         # TypeScript interfaces
│   ├── constants.ts     # Default game configuration
│   └── vec2.ts          # Vector math utilities
└── assets/          # Game assets
    ├── balls/           # Ball skin images (500x500 PNG)
    ├── powers/          # Power-up icon images
    └── field/           # Arena background & celebration images
```

## Contributing

This project is maintained by:

- **GitHub:** [Abrai7](https://github.com/Abrai7)
- **Email:** [abraham.orta7@gmail.com](mailto:abraham.orta7@gmail.com)

Feel free to open issues or reach out with suggestions.

## License

All rights reserved. This source code and associated assets are proprietary. No part of this project may be reproduced, distributed, or used without explicit permission from the author.
