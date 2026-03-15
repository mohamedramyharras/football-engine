// ============================================================
// Player Movement System — Locomotion model
//
// Models: acceleration curves, deceleration, turning radius,
// momentum, balance, stamina, body orientation costs,
// stance transitions, reachability
// ============================================================

import { Vector3, clamp, angleDiff, lerp } from '../utils/math.js';
import { PlayerState, PlayerStance } from '../core/FootballWorld.js';

export interface MovementConfig {
  // Speed tiers (m/s) — mapped from attribute 0..1
  walkSpeed: [number, number];         // [min, max] based on attribute
  jogSpeed: [number, number];
  runSpeed: [number, number];
  sprintSpeed: [number, number];

  // Acceleration (m/s^2)
  accelFromStand: [number, number];    // acceleration from standstill
  accelRunning: [number, number];      // acceleration while already moving
  decelNatural: number;                // natural deceleration when no input
  decelBraking: [number, number];      // active braking deceleration
  decelWithBall: number;               // additional decel factor with ball

  // Turning
  turnRateStanding: [number, number];  // rad/s when standing
  turnRateJogging: [number, number];
  turnRateRunning: [number, number];
  turnRateSprinting: [number, number];
  turnPenaltySpeed: number;            // speed lost per radian of turn

  // Balance
  balanceRecoveryRate: number;         // balance recovery per second
  balanceLossPerTurn: number;          // balance cost of turning sharply
  balanceLossPerContact: number;       // base balance cost of physical contact

  // Stamina
  staminaDrainSprint: number;          // stamina drain per second at sprint
  staminaDrainRun: number;
  staminaRecoveryRate: number;         // recovery per second when walking/standing
  staminaSpeedPenalty: number;         // max speed reduction at 0 stamina (fraction)

  // Stance timing
  minStanceTime: Record<string, number>; // minimum time in each stance
}

export const DEFAULT_MOVEMENT_CONFIG: MovementConfig = {
  walkSpeed: [1.4, 1.8],
  jogSpeed: [3.0, 4.0],
  runSpeed: [5.5, 7.2],
  sprintSpeed: [7.5, 9.8],

  accelFromStand: [3.0, 5.0],
  accelRunning: [1.5, 3.0],
  decelNatural: 2.0,
  decelBraking: [6.0, 10.0],
  decelWithBall: 0.85,

  turnRateStanding: [6.0, 9.0],
  turnRateJogging: [4.0, 6.5],
  turnRateRunning: [2.5, 4.0],
  turnRateSprinting: [1.2, 2.0],
  turnPenaltySpeed: 0.5,

  balanceRecoveryRate: 1.5,
  balanceLossPerTurn: 0.15,
  balanceLossPerContact: 0.3,

  staminaDrainSprint: 0.02,
  staminaDrainRun: 0.005,
  staminaRecoveryRate: 0.008,
  staminaSpeedPenalty: 0.25,

  minStanceTime: {
    'Tackling': 0.4,
    'SlideTackling': 0.8,
    'Shooting': 0.35,
    'Passing': 0.25,
    'Heading': 0.3,
    'Fallen': 1.0,
    'GettingUp': 0.5,
    'GKDiving': 0.6,
    'GKRecovering': 0.8,
  },
};

/** Map attribute (0..1) to a value range [min, max] */
function attrMap(attr: number, range: [number, number]): number {
  return lerp(range[0], range[1], clamp(attr, 0, 1));
}

export class PlayerMovementSystem {
  public config: MovementConfig;

  constructor(config: Partial<MovementConfig> = {}) {
    this.config = { ...DEFAULT_MOVEMENT_CONFIG, ...config };
  }

  /** Get max speed for a player based on attributes and stamina.
   * Max speed is the sprint speed cap — stance follows from actual speed, not vice versa. */
  getMaxSpeed(player: PlayerState): number {
    const attr = player.attributes;
    let maxSpeed = attrMap(attr.speed, this.config.sprintSpeed);

    // Stamina penalty
    const staminaPenalty = (1 - player.stamina) * this.config.staminaSpeedPenalty;
    maxSpeed *= (1 - staminaPenalty);

    // Ball control penalty
    if (player.hasBall) {
      maxSpeed *= this.config.decelWithBall;
    }

    return maxSpeed;
  }

  /** Get turning rate for current state */
  getTurnRate(player: PlayerState): number {
    const agility = player.attributes.agility;
    const speed = player.currentSpeed;

    // Interpolate turn rate based on speed tier
    const sprintThreshold = attrMap(player.attributes.speed, this.config.sprintSpeed) * 0.8;
    const runThreshold = attrMap(player.attributes.speed, this.config.runSpeed) * 0.8;
    const jogThreshold = attrMap(player.attributes.speed, this.config.jogSpeed) * 0.8;

    let turnRate: number;
    if (speed < 0.5) {
      turnRate = attrMap(agility, this.config.turnRateStanding);
    } else if (speed < jogThreshold) {
      turnRate = attrMap(agility, this.config.turnRateJogging);
    } else if (speed < runThreshold) {
      turnRate = attrMap(agility, this.config.turnRateRunning);
    } else {
      turnRate = attrMap(agility, this.config.turnRateSprinting);
    }

    // Balance affects turning
    turnRate *= (0.5 + 0.5 * player.balance);

    return turnRate;
  }

  /** Main update: move a player toward their target velocity */
  update(player: PlayerState, dt: number): void {
    // Check if in a locked stance
    if (this.isStanceLocked(player)) {
      player.stanceTimer += dt;
      // Still apply deceleration during locked stances
      this.applyDeceleration(player, dt);
      return;
    }

    player.stanceTimer += dt;

    // 1. Turn toward target direction
    this.updateFacing(player, dt);

    // 2. Accelerate / decelerate toward target speed
    this.updateSpeed(player, dt);

    // 3. Update position from velocity
    this.updatePosition(player, dt);

    // 4. Update balance
    this.updateBalance(player, dt);

    // 5. Update stamina
    this.updateStamina(player, dt);

    // 6. Update stance from speed
    this.updateStance(player);
  }

  private isStanceLocked(player: PlayerState): boolean {
    const stanceName = PlayerStance[player.stance];
    const minTime = this.config.minStanceTime[stanceName];
    return minTime !== undefined && player.stanceTimer < minTime;
  }

  private updateFacing(player: PlayerState, dt: number): void {
    const targetSpeed = player.targetVelocity.lengthXY();
    if (targetSpeed < 0.1) return;

    const targetAngle = Math.atan2(player.targetVelocity.y, player.targetVelocity.x);
    const diff = angleDiff(player.facingAngle, targetAngle);
    const turnRate = this.getTurnRate(player);
    const maxTurn = turnRate * dt;

    if (Math.abs(diff) <= maxTurn) {
      player.facingAngle = targetAngle;
    } else {
      player.facingAngle += Math.sign(diff) * maxTurn;
    }

    // Normalize angle
    while (player.facingAngle > Math.PI) player.facingAngle -= 2 * Math.PI;
    while (player.facingAngle < -Math.PI) player.facingAngle += 2 * Math.PI;

    // Speed penalty for turning
    if (Math.abs(diff) > 0.3) {
      const penalty = Math.abs(diff) * this.config.turnPenaltySpeed * dt;
      player.currentSpeed = Math.max(0, player.currentSpeed - penalty);
      player.balance = Math.max(0, player.balance - this.config.balanceLossPerTurn * Math.abs(diff) * dt);
    }
  }

  private updateSpeed(player: PlayerState, dt: number): void {
    const targetSpeed = Math.min(player.targetVelocity.lengthXY(), this.getMaxSpeed(player));
    const accel = player.attributes.acceleration;

    if (targetSpeed > player.currentSpeed) {
      // Accelerating
      const accelRate = player.currentSpeed < 0.5
        ? attrMap(accel, this.config.accelFromStand)
        : attrMap(accel, this.config.accelRunning);
      player.currentSpeed = Math.min(targetSpeed, player.currentSpeed + accelRate * dt);
    } else if (targetSpeed < player.currentSpeed) {
      // Decelerating
      const decelRate = attrMap(accel, this.config.decelBraking);
      player.currentSpeed = Math.max(targetSpeed, player.currentSpeed - decelRate * dt);
    }
  }

  private updatePosition(player: PlayerState, dt: number): void {
    const dir = Vector3.fromAngleXY(player.facingAngle);
    player.velocity = dir.scale(player.currentSpeed);
    player.position.addInPlace(player.velocity.scale(dt));
    // Keep on ground
    player.position.z = 0;
  }

  private applyDeceleration(player: PlayerState, dt: number): void {
    player.currentSpeed = Math.max(0, player.currentSpeed - this.config.decelNatural * dt);
    if (player.currentSpeed > 0) {
      // Preserve the existing velocity direction (e.g. slide tackles)
      // rather than reconstructing from facingAngle
      const velLen = player.velocity.lengthXY();
      if (velLen > 0.01) {
        player.velocity = player.velocity.normalize().scale(player.currentSpeed);
      } else {
        const dir = Vector3.fromAngleXY(player.facingAngle);
        player.velocity = dir.scale(player.currentSpeed);
      }
      player.position.addInPlace(player.velocity.scale(dt));
    } else {
      player.velocity.set(0, 0, 0);
    }
  }

  private updateBalance(player: PlayerState, dt: number): void {
    player.balance = Math.min(1, player.balance + this.config.balanceRecoveryRate * dt);
  }

  private updateStamina(player: PlayerState, dt: number): void {
    const speed = player.currentSpeed;
    const sprintThreshold = attrMap(player.attributes.speed, this.config.sprintSpeed) * 0.7;
    const runThreshold = attrMap(player.attributes.speed, this.config.runSpeed) * 0.7;

    if (speed > sprintThreshold) {
      player.stamina -= this.config.staminaDrainSprint * dt * (1 - player.attributes.stamina * 0.5);
    } else if (speed > runThreshold) {
      player.stamina -= this.config.staminaDrainRun * dt * (1 - player.attributes.stamina * 0.5);
    } else {
      player.stamina += this.config.staminaRecoveryRate * dt * (0.5 + player.attributes.stamina * 0.5);
    }
    player.stamina = clamp(player.stamina, 0, 1);
  }

  private updateStance(player: PlayerState): void {
    // Do NOT overwrite action stances — only update locomotion stances
    const isActionStance = player.stance === PlayerStance.Dribbling
      || player.stance === PlayerStance.Passing
      || player.stance === PlayerStance.Shooting
      || player.stance === PlayerStance.Receiving
      || player.stance === PlayerStance.Heading
      || player.stance === PlayerStance.Shielding
      || player.stance === PlayerStance.Tackling
      || player.stance === PlayerStance.SlideTackling
      || player.stance === PlayerStance.GKReady
      || player.stance === PlayerStance.GKDiving
      || player.stance === PlayerStance.GKRecovering
      || player.stance === PlayerStance.GKDistributing
      || player.stance === PlayerStance.Fallen
      || player.stance === PlayerStance.GettingUp;
    if (isActionStance) return;

    const speed = player.currentSpeed;
    if (speed < 0.3) {
      if (player.stance !== PlayerStance.Idle) {
        player.stance = PlayerStance.Idle;
        player.stanceTimer = 0;
      }
    } else if (speed < attrMap(player.attributes.speed, this.config.jogSpeed) * 0.9) {
      if (player.stance !== PlayerStance.Jogging) {
        player.stance = PlayerStance.Jogging;
        player.stanceTimer = 0;
      }
    } else if (speed < attrMap(player.attributes.speed, this.config.runSpeed) * 0.9) {
      if (player.stance !== PlayerStance.Running) {
        player.stance = PlayerStance.Running;
        player.stanceTimer = 0;
      }
    } else {
      if (player.stance !== PlayerStance.Sprinting) {
        player.stance = PlayerStance.Sprinting;
        player.stanceTimer = 0;
      }
    }
  }

  /** Expire action stances once their min time has elapsed.
   *  Called from the main engine loop to cleanly transition back to locomotion. */
  expireActionStance(player: PlayerState): void {
    const stanceName = PlayerStance[player.stance];
    const minTime = this.config.minStanceTime[stanceName];
    if (minTime === undefined) return; // not an action stance
    if (player.stanceTimer < minTime) return; // still locked

    // GKDiving transitions to GKRecovering, not directly to idle
    if (player.stance === PlayerStance.GKDiving) {
      player.stance = PlayerStance.GKRecovering;
      player.stanceTimer = 0;
      return;
    }

    // All other expired action stances revert to Idle (locomotion updateStance will fix)
    player.stance = PlayerStance.Idle;
    player.stanceTimer = 0;
  }

  /** Get the reachability envelope — how far the player can reach from center */
  getReachRadius(player: PlayerState): number {
    // Base reach is roughly arm length + leg extension
    const baseReach = 1.0; // meters
    // Extended by lunging (costs balance)
    const lungeExtend = 0.5;
    return baseReach + lungeExtend * player.balance;
  }

  /** Calculate stopping distance from current speed */
  getStoppingDistance(player: PlayerState): number {
    const decel = attrMap(player.attributes.acceleration, this.config.decelBraking);
    // v^2 = 2 * a * d → d = v^2 / (2*a)
    return (player.currentSpeed * player.currentSpeed) / (2 * decel);
  }
}
