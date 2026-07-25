import { BallState, GameConfig, GapState, Vec2 } from '../shared/types.js';
import { magnitude, normalize, dot, scale, normalizeAngle, isAngleInArc } from '../shared/vec2.js';

const MAX_VELOCITY = 2000; // px/s
const MAX_DT = 0.05; // 50ms

/**
 * Core physics simulation for the soccer PvP game.
 * Handles gravity, friction, position updates, and circular wall collisions.
 */
export class PhysicsSimulation {
  private balls: [BallState, BallState];
  private config: GameConfig;
  public impulseTimer: { elapsed: number };
  public onBounce: ((ballIndex: number) => void) | null = null;

  constructor(balls: [BallState, BallState], config: GameConfig) {
    this.balls = balls;
    this.config = config;
    this.impulseTimer = { elapsed: 0 };
  }

  /** Run one physics step with the given time delta (seconds). */
  step(dt: number, gap?: GapState): void {
    // Clamp dt to 50ms maximum
    dt = Math.min(dt, MAX_DT);
    if (dt <= 0) return;

    for (const ball of this.balls) {
      if (ball.frozen) continue;

      // Apply gravity
      ball.velocity.y += this.config.gravity * dt;

      // Apply friction (but enforce a minimum speed so balls never stop)
      ball.velocity.x *= this.config.friction;
      ball.velocity.y *= this.config.friction;

      // Enforce minimum speed — balls should always be moving
      const speed = magnitude(ball.velocity);
      const minSpeed = 65; // px/s — minimum speed floor
      if (speed > 0 && speed < minSpeed) {
        const boost = minSpeed / speed;
        ball.velocity.x *= boost;
        ball.velocity.y *= boost;
      }

      // Update position
      ball.position.x += ball.velocity.x * dt;
      ball.position.y += ball.velocity.y * dt;

      // Safety: check for NaN/Infinity and reset if detected
      if (!this.isFiniteVec(ball.position) || !this.isFiniteVec(ball.velocity)) {
        this.resetBall(ball);
        continue;
      }

      // Cap velocity magnitude to 2000 px/s
      this.capVelocity(ball);

      // Wall collision (circular boundary) — skip if ball is in the gap
      this.resolveWallCollision(ball, gap);
    }

    // Ball-to-ball collision
    this.resolveBallCollision();

    // Post-tick verification: ensure balls within arena bounds (but not in the gap)
    this.postTickVerification(gap);
  }

  /** Apply an impulse (velocity change) to a specific ball. */
  applyImpulse(ballIndex: number, impulse: Vec2): void {
    const ball = this.balls[ballIndex];
    if (ball.frozen) return;
    ball.velocity.x += impulse.x;
    ball.velocity.y += impulse.y;
    this.capVelocity(ball);
  }

  /**
   * Apply random impulses to non-frozen balls when the impulse timer triggers.
   * Magnitude is between 50% and 100% of configured impulseStrength.
   * Resets the timer after application. Caps velocity after impulses.
   */
  applyRandomImpulses(dt: number): void {
    this.impulseTimer.elapsed += dt;

    if (this.impulseTimer.elapsed >= this.config.impulseInterval) {
      this.impulseTimer.elapsed = 0;

      for (const ball of this.balls) {
        if (ball.frozen) continue;

        // Random direction
        const angle = Math.random() * 2 * Math.PI;
        // Magnitude between 50% and 100% of configured strength
        const strength = this.config.impulseStrength * (0.5 + Math.random() * 0.5);

        ball.velocity.x += Math.cos(angle) * strength;
        ball.velocity.y += Math.sin(angle) * strength;

        // Cap velocity after impulse
        this.capVelocity(ball);
      }
    }
  }

  /** Freeze a ball (stops all physics updates). */
  freezeBall(ballIndex: number): void {
    this.balls[ballIndex].frozen = true;
  }

  /** Unfreeze a ball (resumes physics updates). */
  unfreezeBall(ballIndex: number): void {
    this.balls[ballIndex].frozen = false;
  }

  /** Multiply a ball's velocity by a multiplier. */
  accelerateBall(ballIndex: number, multiplier: number): void {
    const ball = this.balls[ballIndex];
    ball.velocity.x *= multiplier;
    ball.velocity.y *= multiplier;
    ball.accelerated = true;
    this.capVelocity(ball);
  }

  /** Reset both balls to center with zero velocity. */
  resetBalls(): void {
    for (const ball of this.balls) {
      ball.position = { x: 0, y: 0 };
      ball.velocity = { x: 0, y: 0 };
      ball.frozen = false;
      ball.accelerated = false;
    }
  }

  /** Get current ball states. */
  getBallStates(): [BallState, BallState] {
    return this.balls;
  }

  /** Resolve ball-to-ball collision using elastic impulse transfer. */
  private resolveBallCollision(): void {
    const a = this.balls[0];
    const b = this.balls[1];

    // Both frozen — skip entirely
    if (a.frozen && b.frozen) return;

    const dx = b.position.x - a.position.x;
    const dy = b.position.y - a.position.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const minDist = a.radius + b.radius;

    // No collision if not overlapping or centers coincide (avoid division by zero)
    if (dist >= minDist || dist === 0) return;

    // Collision normal from a to b
    const nx = dx / dist;
    const ny = dy / dist;

    // Relative velocity (a relative to b)
    const dvx = a.velocity.x - b.velocity.x;
    const dvy = a.velocity.y - b.velocity.y;

    // Relative velocity along collision normal
    const dvn = dvx * nx + dvy * ny;

    // Don't resolve if balls are separating
    if (dvn < 0) return;

    // Elastic collision impulse scaled by restitution
    const impulse = dvn * this.config.restitution;

    // Apply impulse (skip frozen balls)
    if (!a.frozen) {
      a.velocity.x -= impulse * nx;
      a.velocity.y -= impulse * ny;
    }
    if (!b.frozen) {
      b.velocity.x += impulse * nx;
      b.velocity.y += impulse * ny;
    }

    // Notify bounce for parry mechanic (both balls involved in collision)
    if (this.onBounce) {
      if (!a.frozen) this.onBounce(0);
      if (!b.frozen) this.onBounce(1);
    }

    // Separate overlapping balls
    const overlap = minDist - dist;
    if (!a.frozen && !b.frozen) {
      // Both non-frozen: each moves half the overlap
      const halfOverlap = overlap / 2;
      a.position.x -= halfOverlap * nx;
      a.position.y -= halfOverlap * ny;
      b.position.x += halfOverlap * nx;
      b.position.y += halfOverlap * ny;
    } else if (!a.frozen) {
      // Only a is non-frozen: a moves the full overlap
      a.position.x -= overlap * nx;
      a.position.y -= overlap * ny;
    } else {
      // Only b is non-frozen: b moves the full overlap
      b.position.x += overlap * nx;
      b.position.y += overlap * ny;
    }
  }

  private resolveWallCollision(ball: BallState, gap?: GapState): void {
    const dist = magnitude(ball.position);
    const maxDist = this.config.arenaRadius - ball.radius;

    if (dist > maxDist) {
      // Check if the ball is in the gap — if so, let it pass through (no wall here)
      if (gap && this.isBallInGap(ball, gap)) {
        return; // No wall collision — ball exits through the gap
      }

      // Reflect velocity off the circular wall normal
      const normal = normalize(ball.position);
      const dotProduct = dot(ball.velocity, normal);

      // Only reflect if ball is moving outward
      if (dotProduct > 0) {
        // Remove the outward normal component and reverse it with restitution
        // This preserves tangential velocity and only reduces the bounce component
        const restitution = this.config.restitution;
        ball.velocity.x -= (1 + restitution) * dotProduct * normal.x;
        ball.velocity.y -= (1 + restitution) * dotProduct * normal.y;

        // Notify bounce for parry mechanic
        const ballIndex = this.balls.indexOf(ball);
        if (ballIndex !== -1 && this.onBounce) {
          this.onBounce(ballIndex);
        }
      }

      // Push ball back inside
      ball.position.x = normal.x * maxDist;
      ball.position.y = normal.y * maxDist;
    }
  }

  /** Check if a ball's angular position falls within the gap arc. */
  private isBallInGap(ball: BallState, gap: GapState): boolean {
    const ballAngle = Math.atan2(ball.position.y, ball.position.x);
    const normalizedBallAngle = normalizeAngle(ballAngle);
    const gapStart = normalizeAngle(gap.angle - gap.size / 2);
    const gapEnd = normalizeAngle(gap.angle + gap.size / 2);
    return isAngleInArc(normalizedBallAngle, gapStart, gapEnd);
  }

  private capVelocity(ball: BallState): void {
    const speed = magnitude(ball.velocity);
    if (speed > MAX_VELOCITY) {
      const factor = MAX_VELOCITY / speed;
      ball.velocity.x *= factor;
      ball.velocity.y *= factor;
    }
  }

  private resetBall(ball: BallState): void {
    ball.position = { x: 0, y: 0 };
    ball.velocity = { x: 0, y: 0 };
  }

  private isFiniteVec(v: Vec2): boolean {
    return Number.isFinite(v.x) && Number.isFinite(v.y);
  }

  private postTickVerification(gap?: GapState): void {
    for (const ball of this.balls) {
      const dist = magnitude(ball.position);
      const maxDist = this.config.arenaRadius - ball.radius;
      if (dist > maxDist) {
        // Don't reposition if ball is in the gap (it's exiting for a goal)
        if (gap && this.isBallInGap(ball, gap)) {
          continue;
        }
        // Reposition ball inside boundary
        const normal = normalize(ball.position);
        ball.position.x = normal.x * maxDist;
        ball.position.y = normal.y * maxDist;
      }
    }
  }
}
