// ============================================================
// Goalkeeper System — First-class specialized model
//
// Models: positioning, set position, diving, catching vs parry
// vs punch, cross claims, near/far post, recovery, anticipation,
// distribution
// ============================================================

import { Vector3, clamp, lerp, gaussianRandom } from '../utils/math.js';
import { BallState, PlayerState, PlayerStance, GoalFrame, TeamId, PlayerRole } from '../core/FootballWorld.js';

export enum GKAction {
  Positioning,
  SetPosition,
  DiveLeft,
  DiveRight,
  DiveLow,
  DiveHigh,
  Catch,
  Parry,
  Punch,
  Smother,
  ClaimCross,
  Distribute,
  Rush,
  Recover,
}

export enum GKDecision {
  Hold,       // stay in position
  Dive,       // commit to a dive
  Rush,       // come out to meet ball/player
  Claim,      // claim a cross
  Distribute, // kick/throw ball out
}

export interface GKConfig {
  // Positioning
  basePosDepth: number;            // how far off goal line normally (meters)
  maxRushDistance: number;          // max distance to rush out
  positioningSmoothing: number;    // how fast GK adjusts position (0..1 blend per frame)
  angleNarrowingFactor: number;    // how much to narrow angle toward ball

  // Dive
  diveReachLow: [number, number];  // horizontal reach (meters) [min, max by attr]
  diveReachHigh: [number, number];
  diveSpeed: [number, number];     // dive completion time (seconds) [fast, slow]
  diveRecoveryTime: number;        // time to get back up after dive
  diveCommitPoint: number;         // time (s) before shot arrives to commit

  // Save decisions
  catchThreshold: number;          // max ball speed to attempt catch (m/s)
  parryPreference: number;         // tendency to parry vs catch (0..1)
  punchThreshold: number;          // cross speed above which punch is preferred

  // Cross claim
  crossClaimRadius: number;        // max distance to claim a cross
  crossClaimHeight: number;        // jump reach for crosses
  crossDecisionTime: number;       // reaction time for cross decisions

  // Anticipation
  anticipationFactor: [number, number];  // how early GK reads play
  reflexFactor: [number, number];        // reaction speed multiplier

  // Distribution
  throwRange: number;
  goalKickPower: number;
  dropKickPower: number;

  // Smother
  smotherRange: number;            // distance to attempt smother
  smotherSuccessBase: number;      // base success rate
}

export const DEFAULT_GK_CONFIG: GKConfig = {
  basePosDepth: 2.5,
  maxRushDistance: 14,
  positioningSmoothing: 0.08,
  angleNarrowingFactor: 0.85,

  diveReachLow: [1.8, 3.2],
  diveReachHigh: [1.5, 2.8],
  diveSpeed: [0.35, 0.55],
  diveRecoveryTime: 1.2,
  diveCommitPoint: 0.45,

  catchThreshold: 18,
  parryPreference: 0.4,
  punchThreshold: 20,

  crossClaimRadius: 6,
  crossClaimHeight: 2.8,
  crossDecisionTime: 0.3,

  anticipationFactor: [0.3, 0.8],
  reflexFactor: [0.6, 1.0],

  throwRange: 25,
  goalKickPower: 35,
  dropKickPower: 45,

  smotherRange: 2.0,
  smotherSuccessBase: 0.5,
};

export class GoalkeeperSystem {
  public config: GKConfig;

  constructor(config: Partial<GKConfig> = {}) {
    this.config = { ...DEFAULT_GK_CONFIG, ...config };
  }

  /** Calculate optimal GK position using angle bisection on an adaptive arc */
  calculateSetPosition(
    gk: PlayerState,
    ball: BallState,
    goal: GoalFrame,
    dangerLevel: number,
  ): Vector3 {
    const ballGroundPos = new Vector3(ball.position.x, ball.position.y, 0);
    const goalCenter = goal.center.clone();
    goalCenter.z = 0;

    const distToBall = ballGroundPos.distanceToXY(goalCenter);

    if (distToBall < 0.5) {
      return goalCenter.add(goal.facing.scale(this.config.basePosDepth * 0.5));
    }

    // Angle bisector: position on the line between ball and goal center
    // but use actual post-to-post angle bisection for correctness
    const toLeftPost = goal.leftPost.sub(ballGroundPos).normalize();
    const toRightPost = goal.rightPost.sub(ballGroundPos).normalize();
    const bisector = toLeftPost.add(toRightPost).normalize();

    // Adaptive depth off goal line based on ball distance
    // Close ball: come out further to narrow angle (up to 8m)
    // Far ball: stay deeper to cover width (2-3m off line)
    let depth: number;
    if (distToBall > 35) {
      depth = 3;
    } else if (distToBall > 20) {
      depth = 3 + (35 - distToBall) / 15 * 3; // 3->6m
    } else if (distToBall > 10) {
      depth = 6 + (20 - distToBall) / 10 * 2; // 6->8m
    } else {
      // Very close — come out aggressively but don't overcommit
      depth = Math.min(distToBall * 0.7, 6);
    }

    // Reduce depth when danger is high (stay closer to goal line for saves)
    if (dangerLevel > 0.7) {
      depth *= 0.6;
    }

    // Compute lateral position using angle bisection
    const toBall = ballGroundPos.sub(goalCenter);
    const dirToBall = toBall.normalize();
    const lateralOffset = dirToBall.x * this.config.angleNarrowingFactor * depth;
    const halfGoalW = goal.width / 2;
    const clampedLateral = clamp(lateralOffset, -halfGoalW + 0.5, halfGoalW - 0.5);

    return new Vector3(
      goalCenter.x + clampedLateral,
      goalCenter.y + goal.facing.y * depth,
      0
    );
  }

  /** Decide what action the GK should take given current state */
  decideAction(
    gk: PlayerState,
    ball: BallState,
    goal: GoalFrame,
    shotDetected: boolean,
    crossDetected: boolean,
    throughBallDetected: boolean,
  ): GKDecision {
    const ballDist = gk.position.distanceToXY(ball.position);
    const ballSpeed = ball.velocity.length();
    const ballToGoal = goal.center.sub(ball.position);
    const ballMovingToGoal = ball.velocity.dot(ballToGoal.normalize()) > 0;

    // Shot coming at goal
    if (shotDetected && ballMovingToGoal && ballSpeed > 8) {
      return GKDecision.Dive;
    }

    // Cross in the air
    if (crossDetected && ball.position.z > 1.5 && ballDist < this.config.crossClaimRadius) {
      return GKDecision.Claim;
    }

    // Through ball — rush out
    if (throughBallDetected && ballDist < this.config.maxRushDistance) {
      return GKDecision.Rush;
    }

    // Smother situation
    if (ballDist < this.config.smotherRange && ballSpeed < 5) {
      return GKDecision.Rush;
    }

    // Has ball — distribute
    if (gk.hasBall) {
      return GKDecision.Distribute;
    }

    return GKDecision.Hold;
  }

  /** Execute a dive toward a target point */
  executeDive(
    gk: PlayerState,
    ball: BallState,
    goal: GoalFrame,
  ): { reached: boolean; saveResult: 'catch' | 'parry' | 'miss' } {
    const gkAttr = gk.attributes;
    const reflexSpeed = lerp(
      this.config.diveSpeed[1],
      this.config.diveSpeed[0],
      gkAttr.gkReflexes
    );

    // Predict where ball will be using arc simulation (gravity + drag + Magnus)
    // Use time-to-goal-plane as prediction horizon, not dive speed
    const ballToGoalDist = Math.abs(ball.position.y - goal.center.y);
    const ballSpeedToGoal = Math.abs(ball.velocity.y);
    const timeToGoal = ballSpeedToGoal > 1 ? ballToGoalDist / ballSpeedToGoal : reflexSpeed;
    const timeToIntercept = Math.min(timeToGoal, 1.5); // cap at 1.5s
    const predictedBallPos = this.predictBallArc(ball, timeToIntercept);

    // Can GK reach it?
    const reachHoriz = lerp(this.config.diveReachLow[0], this.config.diveReachLow[1], gkAttr.gkDiving);
    const reachVert = lerp(this.config.diveReachHigh[0], this.config.diveReachHigh[1], gkAttr.gkDiving);

    const dx = Math.abs(predictedBallPos.x - gk.position.x);
    const dz = Math.abs(predictedBallPos.z - gk.position.z);
    const dy = Math.abs(predictedBallPos.y - gk.position.y);

    const lateralDist = Math.sqrt(dx * dx + dy * dy);
    const reached = lateralDist <= reachHoriz && dz <= reachVert;

    // Set dive stance
    gk.stance = PlayerStance.GKDiving;
    gk.stanceTimer = 0;

    if (!reached) {
      return { reached: false, saveResult: 'miss' };
    }

    // Determine catch vs parry
    const ballSpeed = ball.velocity.length();
    const handling = gkAttr.gkHandling;

    if (ballSpeed < this.config.catchThreshold * handling && Math.random() < handling * 0.8) {
      // Catch
      return { reached: true, saveResult: 'catch' };
    } else {
      // Parry
      return { reached: true, saveResult: 'parry' };
    }
  }

  /** Generate parry direction — push ball away from goal */
  getParryDirection(
    gk: PlayerState,
    ball: BallState,
    goal: GoalFrame,
  ): Vector3 {
    // Prefer parrying wide and up/over rather than back into danger
    const ballDir = ball.velocity.normalize();

    // Push perpendicular to ball direction and away from goal center
    const lateral = new Vector3(-ballDir.y, ballDir.x, 0);
    const goalToGK = gk.position.sub(goal.center).normalize();

    // Choose which side to parry based on GK position relative to goal center
    const sign = lateral.dot(goalToGK) > 0 ? 1 : -1;

    const parryDir = new Vector3(
      lateral.x * sign * 0.7 + goalToGK.x * 0.2,
      lateral.y * sign * 0.7 + goalToGK.y * 0.2,
      0.3 + Math.random() * 0.3 // slight upward deflection
    ).normalize();

    return parryDir;
  }

  /** Update GK positioning each frame */
  updatePositioning(
    gk: PlayerState,
    ball: BallState,
    goal: GoalFrame,
    dangerLevel: number,
    dt: number,
  ): void {
    if (gk.stance === PlayerStance.GKDiving || gk.stance === PlayerStance.GKRecovering) {
      return; // Don't reposition during dive/recovery
    }

    const targetPos = this.calculateSetPosition(gk, ball, goal, dangerLevel);
    gk.tacticalPosition.copy(targetPos);

    const diff = targetPos.sub(gk.position);
    const dist = diff.lengthXY();

    if (dist > 0.15) {
      // Speed scales with distance — urgent repositioning when far out of position
      const urgency = dangerLevel > 0.5 ? 1.5 : 1.0;
      const moveSpeed = Math.min(dist * 6 * urgency, 7); // up to 7 m/s repositioning
      const moveDir = diff.normalize();
      gk.targetVelocity = moveDir.scale(moveSpeed);
    } else {
      // Close enough — stop and set (crucial for shot-stopping readiness)
      gk.targetVelocity = new Vector3(0, 0, 0);
      gk.currentSpeed = 0;
      gk.velocity.set(0, 0, 0);
    }

    // Always face the ball
    const toBall = ball.position.sub(gk.position);
    if (toBall.lengthXY() > 0.5) {
      gk.facingAngle = Math.atan2(toBall.y, toBall.x);
    }
  }

  /**
   * Predict ball position using simplified physics arc (gravity + drag).
   * Uses Euler steps for accuracy with curved trajectories.
   */
  private predictBallArc(ball: BallState, time: number): Vector3 {
    const GRAVITY = 9.81;
    const DRAG_COEFF = 0.22;
    const AIR_DENSITY = 1.225;
    const CROSS_SECTION = Math.PI * ball.radius * ball.radius;
    const MAGNUS_COEFF = 0.25;

    // Simulate in small steps
    const steps = Math.max(4, Math.ceil(time / 0.01));
    const stepDt = time / steps;
    let px = ball.position.x, py = ball.position.y, pz = ball.position.z;
    let vx = ball.velocity.x, vy = ball.velocity.y, vz = ball.velocity.z;
    const wx = ball.angularVelocity.x, wy = ball.angularVelocity.y, wz = ball.angularVelocity.z;

    for (let i = 0; i < steps; i++) {
      const speed = Math.sqrt(vx * vx + vy * vy + vz * vz);
      if (speed > 0.01) {
        // Drag
        const dragMag = 0.5 * AIR_DENSITY * DRAG_COEFF * CROSS_SECTION * speed * speed;
        const invSpeed = 1 / speed;
        const dragFx = -vx * invSpeed * dragMag;
        const dragFy = -vy * invSpeed * dragMag;
        const dragFz = -vz * invSpeed * dragMag;

        // Magnus: F = Cm * (4/3) * pi * r^3 * rho * (v x omega)
        const magCoeff = MAGNUS_COEFF * (4 / 3) * Math.PI * Math.pow(ball.radius, 3) * AIR_DENSITY;
        const mx = (vy * wz - vz * wy) * magCoeff;
        const my = (vz * wx - vx * wz) * magCoeff;
        const mz = (vx * wy - vy * wx) * magCoeff;

        const invMass = 1 / ball.mass;
        vx += (dragFx + mx) * invMass * stepDt;
        vy += (dragFy + my) * invMass * stepDt;
        vz += (dragFz + mz - GRAVITY * ball.mass) * invMass * stepDt;
      } else {
        vz -= GRAVITY * stepDt;
      }

      px += vx * stepDt;
      py += vy * stepDt;
      pz += vz * stepDt;

      // Ground clamp
      if (pz < ball.radius) {
        pz = ball.radius;
        if (vz < 0) vz = -vz * 0.55; // approximate bounce
      }
    }

    return new Vector3(px, py, pz);
  }

  /** Execute a cross claim — rush toward the ball to catch/punch an aerial cross */
  executeClaim(
    gk: PlayerState,
    ball: BallState,
  ): { success: boolean; result: 'catch' | 'punch' | 'miss' } {
    const gkAttr = gk.attributes;
    const ballDist = gk.position.distanceToXY(ball.position);

    // GK jumps to claim — check reach vs ball height
    const jumpReach = this.config.crossClaimHeight * (0.7 + gkAttr.gkDiving * 0.3);
    const canReach = ball.position.z <= jumpReach && ballDist < this.config.crossClaimRadius;

    gk.stance = PlayerStance.GKDiving;
    gk.stanceTimer = 0;

    if (!canReach) {
      return { success: false, result: 'miss' };
    }

    // Catch vs punch based on ball speed and handling
    const ballSpeed = ball.velocity.length();
    if (ballSpeed < this.config.punchThreshold * gkAttr.gkHandling && Math.random() < gkAttr.gkHandling * 0.6) {
      return { success: true, result: 'catch' };
    } else {
      return { success: true, result: 'punch' };
    }
  }

  /** Execute a rush — sprint off the line to smother the ball */
  executeRush(
    gk: PlayerState,
    ball: BallState,
    goal: GoalFrame,
  ): void {
    const toBall = ball.position.sub(gk.position);
    const dist = toBall.lengthXY();
    if (dist > 0.3) {
      const rushSpeed = Math.min(dist * 4, 7.5);
      gk.targetVelocity = toBall.normalize().scale(rushSpeed);
    }
    // Face the ball
    gk.facingAngle = Math.atan2(toBall.y, toBall.x);
  }
}
