import { v4 as uuidv4 } from 'uuid';
import { BallState, GameConfig, PowerQueue, PowerUpSpawn, PowerUpType, MatchPhase } from '../shared/types.js';

/**
 * Power-up system for the Soccer PvP game.
 * Manages spawning of power-ups at configured intervals,
 * with random position within 70% arena radius and uniform type selection.
 */
export class PowerUpSystem {
  private activePowerUps: PowerUpSpawn[] = [];
  private spawnTimer: number = 0;

  /**
   * Updates the spawn timer and spawns a new power-up when the interval is reached.
   * The spawn interval depends on match phase:
   * - 'playing': uses config.powerSpawnInterval (default 10s)
   * - 'sudden_death': uses config.powerSpawnIntervalSudden (default 5s)
   */
  update(dt: number, matchPhase: MatchPhase, config: GameConfig): void {
    if (matchPhase !== 'playing' && matchPhase !== 'sudden_death') {
      return;
    }

    const interval = matchPhase === 'sudden_death'
      ? config.powerSpawnIntervalSudden
      : config.powerSpawnInterval;

    this.spawnTimer += dt;

    if (this.spawnTimer >= interval) {
      this.spawnTimer -= interval;
      const powerUp = this.spawnPowerUp(config);
      this.activePowerUps.push(powerUp);
    }
  }

  /**
   * Creates a new power-up with random type and position within 70% of arena radius.
   */
  spawnPowerUp(config: GameConfig): PowerUpSpawn {
    const types: PowerUpType[] = ['freeze', 'darken', 'widen_gap', 'block_gap', 'reverse_queue', 'reverse_score', 'steal_power', 'move_gap', 'spin_gap', 'magnet'];
    const type = types[Math.floor(Math.random() * types.length)];

    // Random position inside arena (within 70% radius)
    const maxRadius = config.arenaRadius * 0.7;
    const angle = Math.random() * 2 * Math.PI;
    const radius = Math.random() * maxRadius;

    return {
      id: uuidv4(),
      type,
      position: { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius },
      active: true,
    };
  }

  /**
   * Returns all currently active (uncollected) power-ups on the field.
   */
  getActivePowerUps(): PowerUpSpawn[] {
    return this.activePowerUps.filter(p => p.active);
  }

  /**
   * Removes all power-ups from the field.
   */
  clearAll(): void {
    this.activePowerUps = [];
    this.spawnTimer = 0;
  }

  /**
   * Returns the raw list of all spawns (including inactive) for internal use.
   */
  getAllPowerUps(): PowerUpSpawn[] {
    return this.activePowerUps;
  }

  /**
   * Removes inactive (collected) power-ups from the internal list.
   */
  pruneInactive(): void {
    this.activePowerUps = this.activePowerUps.filter(p => p.active);
  }

  /**
   * Returns the current spawn timer value (for testing).
   */
  getSpawnTimer(): number {
    return this.spawnTimer;
  }

  /**
   * Checks for ball-powerup collisions and handles collection.
   * For each active power-up, checks if any ball is within collection radius (ballRadius + 10).
   * If a ball is in range, marks the power-up as inactive and adds its type to the
   * collecting player's queue. Tie-breaking: lowest player index (player 0) wins
   * since it is checked first, then breaks.
   */
  checkCollection(balls: [BallState, BallState], queues: [PowerQueue, PowerQueue], config: GameConfig): void {
    const collectionRadius = config.ballRadius + 10;

    for (const powerUp of this.activePowerUps) {
      if (!powerUp.active) continue;

      for (let i = 0; i < balls.length; i++) {
        const ball = balls[i];
        const dx = ball.position.x - powerUp.position.x;
        const dy = ball.position.y - powerUp.position.y;
        const dist = Math.sqrt(dx * dx + dy * dy);

        if (dist <= collectionRadius) {
          powerUp.active = false;
          // Simple push for now — full queue logic (FIFO discard) is in task 5.5
          const emptyIndex = queues[i].slots.indexOf(null);
          if (emptyIndex !== -1) {
            queues[i].slots[emptyIndex] = powerUp.type;
          } else {
            // Queue full — shift left, discard oldest, add at end
            queues[i].slots.shift();
            queues[i].slots.push(powerUp.type);
          }
          break; // Only one player can collect per power-up
        }
      }
    }
  }
}
