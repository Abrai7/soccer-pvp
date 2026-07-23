import { describe, it, expect, beforeEach } from 'vitest';
import { PowerUpSystem } from '../src/server/powerups';
import { BallState, GameConfig, PowerQueue, PowerUpSpawn } from '../src/shared/types';
import { DEFAULT_CONFIG } from '../src/shared/constants';

const config: GameConfig = { ...DEFAULT_CONFIG };

function makeBall(x: number, y: number, ownerId: string = 'player0'): BallState {
  return {
    position: { x, y },
    velocity: { x: 0, y: 0 },
    radius: config.ballRadius,
    frozen: false,
    accelerated: false,
    ownerId,
  };
}

function makeQueue(playerId: string): PowerQueue {
  return {
    playerId,
    slots: [null, null, null],
  };
}

describe('PowerUpSystem - checkCollection', () => {
  let system: PowerUpSystem;

  beforeEach(() => {
    system = new PowerUpSystem();
  });

  it('ball within collection radius collects the power-up', () => {
    // Spawn a power-up at (100, 0)
    const allPowerUps = system.getAllPowerUps();
    const powerUp: PowerUpSpawn = {
      id: 'pu1',
      type: 'accelerate',
      position: { x: 100, y: 0 },
      active: true,
    };
    allPowerUps.push(powerUp);

    // Ball at (100, 0) — distance is 0, well within collectionRadius (ballRadius + 10 = 25)
    const balls: [BallState, BallState] = [
      makeBall(100, 0, 'p0'),
      makeBall(300, 0, 'p1'),
    ];
    const queues: [PowerQueue, PowerQueue] = [makeQueue('p0'), makeQueue('p1')];

    system.checkCollection(balls, queues, config);

    expect(powerUp.active).toBe(false);
    expect(queues[0].slots[0]).toBe('accelerate');
  });

  it('ball outside collection radius does not collect', () => {
    const allPowerUps = system.getAllPowerUps();
    const powerUp: PowerUpSpawn = {
      id: 'pu2',
      type: 'freeze',
      position: { x: 100, y: 0 },
      active: true,
    };
    allPowerUps.push(powerUp);

    // collectionRadius = ballRadius(15) + 10 = 25. Place ball at distance 30 from power-up.
    const balls: [BallState, BallState] = [
      makeBall(130, 0, 'p0'),
      makeBall(300, 0, 'p1'),
    ];
    const queues: [PowerQueue, PowerQueue] = [makeQueue('p0'), makeQueue('p1')];

    system.checkCollection(balls, queues, config);

    expect(powerUp.active).toBe(true);
    expect(queues[0].slots[0]).toBe(null);
    expect(queues[1].slots[0]).toBe(null);
  });

  it('power-up marked inactive after collection', () => {
    const allPowerUps = system.getAllPowerUps();
    const powerUp: PowerUpSpawn = {
      id: 'pu3',
      type: 'darken',
      position: { x: 50, y: 50 },
      active: true,
    };
    allPowerUps.push(powerUp);

    const balls: [BallState, BallState] = [
      makeBall(50, 50, 'p0'),
      makeBall(300, 300, 'p1'),
    ];
    const queues: [PowerQueue, PowerQueue] = [makeQueue('p0'), makeQueue('p1')];

    system.checkCollection(balls, queues, config);

    expect(powerUp.active).toBe(false);
  });

  it('if both balls are in range, player 0 (first-evaluated) wins', () => {
    const allPowerUps = system.getAllPowerUps();
    const powerUp: PowerUpSpawn = {
      id: 'pu4',
      type: 'freeze',
      position: { x: 0, y: 0 },
      active: true,
    };
    allPowerUps.push(powerUp);

    // Both balls at origin — both within collection radius
    const balls: [BallState, BallState] = [
      makeBall(0, 0, 'p0'),
      makeBall(0, 0, 'p1'),
    ];
    const queues: [PowerQueue, PowerQueue] = [makeQueue('p0'), makeQueue('p1')];

    system.checkCollection(balls, queues, config);

    // Player 0 should collect because they are checked first
    expect(powerUp.active).toBe(false);
    expect(queues[0].slots[0]).toBe('freeze');
    expect(queues[1].slots[0]).toBe(null);
  });

  it('already-inactive power-ups are skipped', () => {
    const allPowerUps = system.getAllPowerUps();
    const powerUp: PowerUpSpawn = {
      id: 'pu5',
      type: 'accelerate',
      position: { x: 0, y: 0 },
      active: false, // already collected
    };
    allPowerUps.push(powerUp);

    const balls: [BallState, BallState] = [
      makeBall(0, 0, 'p0'),
      makeBall(0, 0, 'p1'),
    ];
    const queues: [PowerQueue, PowerQueue] = [makeQueue('p0'), makeQueue('p1')];

    system.checkCollection(balls, queues, config);

    // No collection should occur
    expect(powerUp.active).toBe(false);
    expect(queues[0].slots[0]).toBe(null);
    expect(queues[1].slots[0]).toBe(null);
  });

  it('collection at exact boundary of collection radius', () => {
    const collectionRadius = config.ballRadius + 10; // 25
    const allPowerUps = system.getAllPowerUps();
    const powerUp: PowerUpSpawn = {
      id: 'pu6',
      type: 'darken',
      position: { x: 0, y: 0 },
      active: true,
    };
    allPowerUps.push(powerUp);

    // Ball exactly at collection radius distance
    const balls: [BallState, BallState] = [
      makeBall(collectionRadius, 0, 'p0'),
      makeBall(300, 300, 'p1'),
    ];
    const queues: [PowerQueue, PowerQueue] = [makeQueue('p0'), makeQueue('p1')];

    system.checkCollection(balls, queues, config);

    // dist == collectionRadius should still collect (<=)
    expect(powerUp.active).toBe(false);
    expect(queues[0].slots[0]).toBe('darken');
  });

  it('adds to collecting player queue correctly', () => {
    const allPowerUps = system.getAllPowerUps();
    allPowerUps.push(
      { id: 'pu7', type: 'accelerate', position: { x: 10, y: 0 }, active: true },
      { id: 'pu8', type: 'freeze', position: { x: 200, y: 0 }, active: true },
    );

    // Player 0's ball near first power-up, player 1's ball near second
    const balls: [BallState, BallState] = [
      makeBall(10, 0, 'p0'),
      makeBall(200, 0, 'p1'),
    ];
    const queues: [PowerQueue, PowerQueue] = [makeQueue('p0'), makeQueue('p1')];

    system.checkCollection(balls, queues, config);

    expect(queues[0].slots[0]).toBe('accelerate');
    expect(queues[1].slots[0]).toBe('freeze');
  });
});
