// ============================================================
// Ball Physics System — The heart of the engine
//
// Models: gravity, drag, Magnus effect, rolling friction,
// ground contact, spin decay, bounce with restitution and
// tangential friction
//
// Coordinate system: Z-up
// Units: SI (meters, seconds, kg, rad/s)
// ============================================================

import { Vector3, clamp } from '../utils/math.js';
import { BallState } from '../core/FootballWorld.js';

export interface BallPhysicsConfig {
  gravity: number;               // m/s^2 (9.81)
  airDensity: number;            // kg/m^3 (1.225 at sea level)

  // Aerodynamic
  dragCoefficient: number;       // Cd for a football (~0.25 smooth, ~0.20 textured)
  crossSectionalArea: number;    // pi * r^2
  magnusCoefficient: number;     // empirical Magnus lift coefficient (~0.25)
  spinDecayRate: number;         // angular velocity decay per second (~0.95 factor)

  // Ground contact
  rollingFrictionCoeff: number;  // rolling resistance coefficient (~0.015 on grass)
  slidingFrictionCoeff: number;  // kinetic friction when ball slides on ground (~0.35)
  groundRestitution: number;     // coefficient of restitution for ground bounce (~0.60)
  groundFrictionOnBounce: number; // tangential friction during bounce (~0.40)

  // Ground model
  groundLevel: number;           // z coordinate of ground (0)

  // Post/crossbar
  postRestitution: number;       // bounce off posts (~0.55)
  postRadius: number;            // standard post radius (0.06m)

  // Thresholds
  minVelocity: number;           // below this, ball stops (m/s)
  minBounceVelocity: number;     // below this vertical speed, ball doesn't bounce
  minSpinRate: number;           // below this, spin zeroed
  groundContactThreshold: number; // z distance to count as "on ground"
}

export const DEFAULT_BALL_PHYSICS: BallPhysicsConfig = {
  gravity: 9.81,
  airDensity: 1.225,

  dragCoefficient: 0.22,
  crossSectionalArea: Math.PI * 0.11 * 0.11,
  magnusCoefficient: 0.25,
  spinDecayRate: 0.92,

  rollingFrictionCoeff: 0.018,
  slidingFrictionCoeff: 0.35,
  groundRestitution: 0.55,
  groundFrictionOnBounce: 0.40,

  groundLevel: 0,

  postRestitution: 0.55,
  postRadius: 0.06,

  minVelocity: 0.01,
  minBounceVelocity: 0.08,
  minSpinRate: 0.05,
  groundContactThreshold: 0.005,
};

export class BallPhysicsSystem {
  public config: BallPhysicsConfig;

  constructor(config: Partial<BallPhysicsConfig> = {}) {
    this.config = { ...DEFAULT_BALL_PHYSICS, ...config };
  }

  /** Main update: advance ball state by dt seconds */
  update(ball: BallState, dt: number): void {
    // 1. Compute forces
    const forces = this.computeForces(ball);

    // 2. Semi-implicit Euler integration for velocity
    const accel = forces.scale(1 / ball.mass);
    ball.velocity.addInPlace(accel.scale(dt));

    // 3. Update position
    ball.position.addInPlace(ball.velocity.scale(dt));

    // 4. Ground collision
    this.handleGroundContact(ball, dt);

    // 5. Spin decay
    this.decaySpin(ball, dt);

    // 6. Rolling friction (when on ground)
    if (ball.isOnGround) {
      this.applyRollingFriction(ball, dt);
      this.applyRollingSpinCoupling(ball, dt);
    }

    // 7. Clamp near-zero
    this.clampSmallValues(ball);

    // 8. Cache computed values
    ball.elevation = ball.position.z - ball.radius;
    ball.isOnGround = ball.elevation <= this.config.groundContactThreshold;
  }

  /** Compute all forces acting on the ball */
  private computeForces(ball: BallState): Vector3 {
    const forces = new Vector3(0, 0, 0);
    const speed = ball.velocity.length();

    // Gravity
    forces.z -= ball.mass * this.config.gravity;

    if (speed > this.config.minVelocity) {
      // Aerodynamic drag: F_drag = -0.5 * rho * Cd * A * |v|^2 * v_hat
      const dragMag = 0.5 * this.config.airDensity * this.config.dragCoefficient
        * this.config.crossSectionalArea * speed * speed;
      const dragDir = ball.velocity.normalize().negate();
      forces.addInPlace(dragDir.scale(dragMag));

      // Magnus effect: F_magnus = Cm * (4/3) * pi * r^3 * rho * (v x omega)
      // Note: v × ω gives correct direction (topspin→dip, sidespin→curve)
      const spinRate = ball.angularVelocity.length();
      if (spinRate > this.config.minSpinRate) {
        const magnusForce = ball.velocity.cross(ball.angularVelocity);
        const magCoeff = this.config.magnusCoefficient
          * (4 / 3) * Math.PI * Math.pow(ball.radius, 3)
          * this.config.airDensity;
        forces.addInPlace(magnusForce.scale(magCoeff));
      }
    }

    return forces;
  }

  /** Handle ground contact and bounce */
  private handleGroundContact(ball: BallState, dt: number): void {
    const groundZ = this.config.groundLevel + ball.radius;

    if (ball.position.z < groundZ) {
      // Ball has penetrated ground
      ball.position.z = groundZ;

      if (ball.velocity.z < -this.config.minBounceVelocity) {
        // Bounce
        const normalVel = ball.velocity.z;
        const tangentialVel = new Vector3(ball.velocity.x, ball.velocity.y, 0);

        // Restitution on normal component
        ball.velocity.z = -normalVel * this.config.groundRestitution;

        // Tangential friction on bounce — slows horizontal velocity
        const tangentSpeed = tangentialVel.length();
        if (tangentSpeed > this.config.minVelocity) {
          const frictionImpulse = this.config.groundFrictionOnBounce * Math.abs(normalVel);
          const reduction = Math.min(frictionImpulse, tangentSpeed);
          const tangentDir = tangentialVel.normalize();
          ball.velocity.x -= tangentDir.x * reduction;
          ball.velocity.y -= tangentDir.y * reduction;

          // Bounce generates spin from tangential friction
          // Torque = r x F_friction, simplified:
          const spinGenerated = (reduction / ball.radius) * 0.4;
          // Spin axis perpendicular to tangent direction and up
          const spinAxis = new Vector3(-tangentDir.y, tangentDir.x, 0);
          ball.angularVelocity.addInPlace(spinAxis.scale(spinGenerated));
        }

        ball.isOnGround = false;
        ball.groundContactTime = 0;
      } else {
        // Settle onto ground
        ball.velocity.z = 0;
        ball.isOnGround = true;
        ball.groundContactTime += dt;
      }
    } else {
      ball.isOnGround = false;
      ball.groundContactTime = 0;
    }
  }

  /** Apply rolling friction when ball rolls on ground */
  private applyRollingFriction(ball: BallState, dt: number): void {
    const speed = Math.sqrt(ball.velocity.x * ball.velocity.x + ball.velocity.y * ball.velocity.y);
    if (speed < this.config.minVelocity) {
      ball.velocity.x = 0;
      ball.velocity.y = 0;
      return;
    }

    // Rolling friction force: F = mu_r * m * g
    const frictionForce = this.config.rollingFrictionCoeff * ball.mass * this.config.gravity;
    const decel = frictionForce / ball.mass * dt;

    if (decel >= speed) {
      ball.velocity.x = 0;
      ball.velocity.y = 0;
    } else {
      const factor = 1 - decel / speed;
      ball.velocity.x *= factor;
      ball.velocity.y *= factor;
    }
  }

  /** Couple rolling motion with spin — ball rolling generates backspin reduction */
  private applyRollingSpinCoupling(ball: BallState, dt: number): void {
    const speed = Math.sqrt(ball.velocity.x * ball.velocity.x + ball.velocity.y * ball.velocity.y);
    if (speed < this.config.minVelocity) return;

    // Pure rolling: omega = v / r, axis perpendicular to velocity direction
    const velDir = new Vector3(ball.velocity.x, ball.velocity.y, 0).normalize();
    const pureRollAxis = new Vector3(-velDir.y, velDir.x, 0);
    const pureRollRate = speed / ball.radius;

    // Blend actual spin toward pure rolling spin
    const targetSpin = pureRollAxis.scale(pureRollRate);
    const blendRate = 2.0 * dt; // how fast spin converges to pure rolling
    ball.angularVelocity.x += (targetSpin.x - ball.angularVelocity.x) * blendRate;
    ball.angularVelocity.y += (targetSpin.y - ball.angularVelocity.y) * blendRate;
  }

  /** Spin decay in air and on ground */
  private decaySpin(ball: BallState, dt: number): void {
    const decayFactor = Math.pow(this.config.spinDecayRate, dt * 60); // normalized to 60Hz
    ball.angularVelocity.scaleInPlace(decayFactor);
  }

  /** Zero out near-zero values to prevent drift */
  private clampSmallValues(ball: BallState): void {
    if (ball.velocity.lengthSq() < this.config.minVelocity * this.config.minVelocity) {
      ball.velocity.set(0, 0, 0);
    }
    if (ball.angularVelocity.lengthSq() < this.config.minSpinRate * this.config.minSpinRate) {
      ball.angularVelocity.set(0, 0, 0);
    }
  }

  /** Apply an impulse to the ball (for kicks, headers, etc.) */
  applyImpulse(ball: BallState, impulse: Vector3, contactPoint?: Vector3): void {
    // Linear impulse: delta_v = J / m
    ball.velocity.addInPlace(impulse.scale(1 / ball.mass));

    // Angular impulse from off-center contact
    if (contactPoint) {
      const r = contactPoint.sub(ball.position);
      const torque = r.cross(impulse);
      // delta_omega = torque / I
      ball.angularVelocity.addInPlace(torque.scale(1 / ball.inertia));
    }
  }

  /** Check ball against goal posts and crossbar, return true if deflected */
  checkPostCollision(ball: BallState, goalCenter: Vector3, goalWidth: number, goalHeight: number, goalFacing: Vector3): boolean {
    const halfW = goalWidth / 2;
    const postR = this.config.postRadius;
    const ballR = ball.radius;
    const collisionDist = postR + ballR;

    // Left post
    const leftPost = goalCenter.add(new Vector3(
      -halfW * (goalFacing.y !== 0 ? 1 : 0),
      -halfW * (goalFacing.x !== 0 ? 1 : 0),
      0
    ));

    // Right post
    const rightPost = goalCenter.add(new Vector3(
      halfW * (goalFacing.y !== 0 ? 1 : 0),
      halfW * (goalFacing.x !== 0 ? 1 : 0),
      0
    ));

    // Check each post (as vertical cylinder)
    for (const postBase of [leftPost, rightPost]) {
      if (ball.position.z < goalHeight + ballR) {
        const dx = ball.position.x - postBase.x;
        const dy = ball.position.y - postBase.y;
        const distXY = Math.sqrt(dx * dx + dy * dy);

        if (distXY < collisionDist) {
          // Deflect off post
          const normal = new Vector3(dx, dy, 0).normalize();
          const velDotN = ball.velocity.dot(normal);
          if (velDotN < 0) {
            // Reflect velocity with restitution
            ball.velocity.addInPlace(normal.scale(-velDotN * (1 + this.config.postRestitution)));
            // Push out of collision
            ball.position.addInPlace(normal.scale(collisionDist - distXY));
            // Generate spin from post contact
            const tangent = new Vector3(-normal.y, normal.x, 0);
            const tangentVel = ball.velocity.dot(tangent);
            ball.angularVelocity.z += tangentVel / ball.radius * 0.3;
            return true;
          }
        }
      }
    }

    // Crossbar (horizontal cylinder at z = goalHeight)
    if (ball.position.z > goalHeight - collisionDist && ball.position.z < goalHeight + collisionDist) {
      // Check if within goal width
      const lateralPos = goalFacing.y !== 0
        ? ball.position.x
        : ball.position.y;

      if (Math.abs(lateralPos) < halfW) {
        // Check distance along goal-facing axis
        const depthAxis = goalFacing.y !== 0 ? 'y' : 'x';
        const distFromGoalLine = Math.abs(ball.position[depthAxis] - goalCenter[depthAxis]);

        if (distFromGoalLine < collisionDist) {
          const dz = ball.position.z - goalHeight;
          const totalDist = Math.sqrt(dz * dz + distFromGoalLine * distFromGoalLine);

          if (totalDist < collisionDist) {
            // Proper cylindrical normal: includes both vertical and depth components
            const depthDist = ball.position[depthAxis] - goalCenter[depthAxis];
            const normal = new Vector3(
              depthAxis === 'x' ? depthDist : 0,
              depthAxis === 'y' ? depthDist : 0,
              dz
            ).normalize();
            const velDotN = ball.velocity.dot(normal);
            if (velDotN < 0) {
              ball.velocity.addInPlace(normal.scale(-velDotN * (1 + this.config.postRestitution)));
              return true;
            }
          }
        }
      }
    }

    return false;
  }

  /**
   * Check if ball has entered the goal net area and apply net deceleration.
   * The net absorbs most of the ball's kinetic energy with a satisfying "ripple" effect.
   * Net region: behind the goal line, within goal width and below crossbar.
   */
  checkNetInteraction(
    ball: BallState,
    goalCenter: Vector3,
    goalWidth: number,
    goalHeight: number,
    goalFacing: Vector3,
    goalDepth: number,
    dt: number = 1 / 120,
  ): boolean {
    const halfW = goalWidth / 2;
    const ballX = ball.position.x;
    const ballZ = ball.position.z;

    // Is the ball within the goal frame (x within posts, z below crossbar)?
    if (Math.abs(ballX) > halfW || ballZ > goalHeight) return false;

    // Is the ball behind the goal line? (within net depth)
    const depthAxis = goalFacing.y !== 0 ? ball.position.y : ball.position.x;
    const goalLinePos = goalFacing.y !== 0 ? goalCenter.y : goalCenter.x;
    const facingSign = goalFacing.y !== 0 ? goalFacing.y : goalFacing.x;

    // Ball is "inside" net if it has crossed the goal line going away from pitch
    const depthIntoNet = (depthAxis - goalLinePos) * (-facingSign);
    if (depthIntoNet < 0 || depthIntoNet > goalDepth) return false;

    // Ball is inside the net region — apply net deceleration
    // The net rapidly absorbs energy: exponential damping
    // Time-correct net damping: damp = base^(dt*120) so behavior is frame-rate independent
    // At 120Hz each sub-step dt≈1/120, giving the original 0.88 factor per sub-step
    const netDampBase = 0.88;
    const netDamping = Math.pow(netDampBase, dt * 120);
    ball.velocity.scaleInPlace(netDamping);
    ball.angularVelocity.scaleInPlace(Math.pow(0.9, dt * 120));

    // Back of the net: elastic bounce if ball reaches the back
    if (depthIntoNet > goalDepth * 0.85) {
      // Reverse the depth-axis velocity (bounce off back net)
      if (goalFacing.y !== 0) {
        ball.velocity.y *= -0.3;
      } else {
        ball.velocity.x *= -0.3;
      }
    }

    // Side netting: bounce off sides
    if (Math.abs(ballX) > halfW * 0.9) {
      ball.velocity.x *= -0.25;
      ball.position.x = Math.sign(ballX) * halfW * 0.88;
    }

    // Top netting: bounce down
    if (ballZ > goalHeight * 0.9) {
      ball.velocity.z *= -0.25;
    }

    // Ball should settle near the ground inside the net
    if (ball.velocity.length() < 0.3) {
      ball.velocity.set(0, 0, 0);
      ball.angularVelocity.set(0, 0, 0);
    }

    return true;
  }
}
