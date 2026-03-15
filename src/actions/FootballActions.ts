// ============================================================
// Football Actions System
//
// Models: passing, shooting, crossing, dribbling, tackling,
// interceptions, blocks, volleys, half-volleys
//
// Actions emerge from body state, geometry, contact quality,
// momentum, timing, pressure, and physics — NOT canned outcomes
// ============================================================

import { Vector3, clamp, gaussianRandom, lerp } from '../utils/math.js';
import { BallState, PlayerState, PlayerStance } from '../core/FootballWorld.js';
import { BallPhysicsSystem } from '../physics/BallPhysics.js';
import { ContactSystem, ContactSurface, ContactType } from '../player/ContactSystem.js';

export enum ActionType {
  ShortPass,
  DrivenPass,
  LoftedPass,
  ThroughBall,
  Switch,
  Cross,
  Shot,
  FinessShot,
  ChipShot,
  KnuckleShot,
  VolleyShot,
  HalfVolleyShot,
  Header,
  DribbleTouch,
  StandingTackle,
  SlidingTackle,
  Interception,
  Block,
  Clearance,
}

export interface ActionConfig {
  // Pass power (m/s impulse base)
  shortPassPower: [number, number];      // [min, max] based on attribute
  drivenPassPower: [number, number];
  loftedPassPower: [number, number];
  throughBallPower: [number, number];
  switchPower: [number, number];
  crossPower: [number, number];

  // Shot power
  shotPower: [number, number];
  volleyPower: [number, number];

  // Loft angles (radians from ground)
  loftedPassAngle: [number, number];     // [min, max]
  crossAngle: [number, number];
  chipAngle: [number, number];

  // Accuracy (base error in radians)
  shortPassError: [number, number];      // [best attr, worst attr]
  drivenPassError: [number, number];
  loftedPassError: [number, number];
  shotError: [number, number];
  crossError: [number, number];
  headerError: [number, number];

  // Spin generation
  curvePassSpin: number;                 // spin rate for curved passes
  topspinShotRate: number;
  backspinLoftRate: number;

  // Dribble
  dribbleTouchDistance: [number, number]; // distance ball moves on dribble touch
  dribbleTouchError: [number, number];

  // Tackle
  tackleReach: number;                   // reach distance for standing tackle
  slideTackleReach: number;
  tackleSuccessBase: number;             // base success probability modifier
  tackleBallWinRadius: number;           // distance to "win" ball from tackle

  // Timing / commitment
  actionCooldown: number;                // min seconds between actions
}

export const DEFAULT_ACTION_CONFIG: ActionConfig = {
  shortPassPower: [12, 18],
  drivenPassPower: [18, 28],
  loftedPassPower: [14, 22],
  throughBallPower: [16, 24],
  switchPower: [20, 30],
  crossPower: [16, 24],

  shotPower: [22, 35],
  volleyPower: [25, 38],

  loftedPassAngle: [0.35, 0.55],
  crossAngle: [0.25, 0.45],
  chipAngle: [0.55, 0.75],

  shortPassError: [0.02, 0.08],
  drivenPassError: [0.03, 0.10],
  loftedPassError: [0.04, 0.12],
  shotError: [0.03, 0.12],
  crossError: [0.04, 0.14],
  headerError: [0.06, 0.16],

  curvePassSpin: 8,
  topspinShotRate: 12,
  backspinLoftRate: 6,

  dribbleTouchDistance: [0.8, 2.0],
  dribbleTouchError: [0.02, 0.10],

  tackleReach: 1.5,
  slideTackleReach: 2.5,
  tackleSuccessBase: 0.5,
  tackleBallWinRadius: 0.5,

  actionCooldown: 0.15,
};

function attrRange(attr: number, range: [number, number]): number {
  return lerp(range[0], range[1], clamp(attr, 0, 1));
}

/** Inverse range — high attr = lower value (for errors) */
function attrRangeInv(attr: number, range: [number, number]): number {
  return lerp(range[1], range[0], clamp(attr, 0, 1));
}

export class FootballActionSystem {
  public config: ActionConfig;
  private ballPhysics: BallPhysicsSystem;
  private contactSystem: ContactSystem;

  constructor(
    ballPhysics: BallPhysicsSystem,
    contactSystem: ContactSystem,
    config: Partial<ActionConfig> = {},
  ) {
    this.config = { ...DEFAULT_ACTION_CONFIG, ...config };
    this.ballPhysics = ballPhysics;
    this.contactSystem = contactSystem;
  }

  /** Execute a pass action — compute impulse to apply to ball */
  executePass(
    player: PlayerState,
    ball: BallState,
    target: Vector3,
    passType: ActionType,
    curveDirection: number,  // -1 left, 0 straight, 1 right
    defenderPressure: number,
  ): Vector3 {
    const dir = target.sub(player.position);
    const distance = dir.lengthXY();
    const baseDir = dir.normalize();

    // Get power and error based on pass type
    let power: number;
    let errorBase: number;
    let loftAngle = 0;
    let attr: number;

    switch (passType) {
      case ActionType.ShortPass:
        attr = player.attributes.shortPassing;
        power = attrRange(attr, this.config.shortPassPower);
        errorBase = attrRangeInv(attr, this.config.shortPassError);
        break;
      case ActionType.DrivenPass:
        attr = player.attributes.shortPassing;
        power = attrRange(attr, this.config.drivenPassPower);
        errorBase = attrRangeInv(attr, this.config.drivenPassError);
        break;
      case ActionType.LoftedPass:
        attr = player.attributes.longPassing;
        power = attrRange(attr, this.config.loftedPassPower);
        errorBase = attrRangeInv(attr, this.config.loftedPassError);
        loftAngle = attrRange(0.5, this.config.loftedPassAngle);
        break;
      case ActionType.ThroughBall:
        attr = (player.attributes.shortPassing + player.attributes.vision) / 2;
        power = attrRange(attr, this.config.throughBallPower);
        errorBase = attrRangeInv(attr, this.config.drivenPassError);
        break;
      case ActionType.Switch:
        attr = player.attributes.longPassing;
        power = attrRange(attr, this.config.switchPower);
        errorBase = attrRangeInv(attr, this.config.loftedPassError);
        loftAngle = attrRange(0.3, this.config.loftedPassAngle);
        break;
      case ActionType.Cross:
        attr = player.attributes.longPassing;
        power = attrRange(attr, this.config.crossPower);
        errorBase = attrRangeInv(attr, this.config.crossError);
        loftAngle = attrRange(0.5, this.config.crossAngle);
        break;
      default:
        attr = player.attributes.shortPassing;
        power = attrRange(attr, this.config.shortPassPower);
        errorBase = attrRangeInv(attr, this.config.shortPassError);
    }

    // Scale power by distance (better weight — short passes need less, long need more)
    // Quadratic curve: very short passes are gentle, medium are proportional, long max out
    const normDist = clamp(distance / 35, 0, 1);
    const distanceFactor = clamp(0.15 + normDist * 0.85, 0.15, 1.0);
    power *= distanceFactor;

    // Apply errors from pressure, balance, orientation
    const quality = this.contactSystem.calculateContactQuality(
      player, ball, ContactSurface.Instep, defenderPressure
    );
    const errorMult = 1 + (1 - quality) * 2;
    const angleError = gaussianRandom(0, errorBase * errorMult);
    const powerError = 1 + gaussianRandom(0, 0.05 * (1 - quality));

    // Build impulse direction with loft and error
    const cosA = Math.cos(angleError);
    const sinA = Math.sin(angleError);
    const flatDir = new Vector3(
      baseDir.x * cosA - baseDir.y * sinA,
      baseDir.x * sinA + baseDir.y * cosA,
      0
    );

    // Add loft
    const impulseDir = new Vector3(
      flatDir.x * Math.cos(loftAngle),
      flatDir.y * Math.cos(loftAngle),
      Math.sin(loftAngle)
    ).normalize();

    const impulse = impulseDir.scale(power * powerError * ball.mass);

    // Apply curve spin
    if (Math.abs(curveDirection) > 0.1) {
      const spinAxis = new Vector3(0, 0, curveDirection * this.config.curvePassSpin * attr);
      ball.angularVelocity.addInPlace(spinAxis);
    }

    // Set player stance
    player.stance = PlayerStance.Passing;
    player.stanceTimer = 0;

    return impulse;
  }

  /** Execute a shot — supports power shot, finesse, chip, and knuckle variants */
  executeShot(
    player: PlayerState,
    ball: BallState,
    target: Vector3,
    powerFraction: number,     // 0..1 how hard
    curveDirection: number,
    topspinFraction: number,   // 0..1 (0 = no topspin, 1 = max topspin)
    defenderPressure: number,
    shotType: ActionType = ActionType.Shot,
  ): Vector3 {
    const dir = target.sub(ball.position).normalize();
    const shootAttr = player.attributes.shooting;
    const composure = player.attributes.composure;

    // Quality determines accuracy
    const quality = this.contactSystem.calculateContactQuality(
      player, ball, ContactSurface.Laces, defenderPressure
    );

    // Pressure and composure
    const pressureEffect = defenderPressure * (1 - composure * 0.7);
    const errorBase = attrRangeInv(shootAttr, this.config.shotError);
    const errorMult = 1 + pressureEffect * 3 + (1 - quality) * 2;

    let power: number;
    let loftAngle: number;
    let spinX = 0;
    let spinY = 0;
    let spinZ = 0;

    switch (shotType) {
      case ActionType.FinessShot: {
        // Finesse/placement: lower power, higher accuracy, inside-foot curve
        const basePower = attrRange(shootAttr, this.config.shotPower);
        power = basePower * clamp(powerFraction, 0.3, 0.7); // capped power
        loftAngle = 0.08 + (1 - powerFraction) * 0.10; // slight lift
        // Finesse has half the error of a power shot
        const finesseAngleError = gaussianRandom(0, errorBase * errorMult * 0.5);
        const finesseHeightError = gaussianRandom(0, errorBase * errorMult * 0.3);
        loftAngle += finesseHeightError;
        // Natural curve toward far post
        spinZ = curveDirection * this.config.curvePassSpin * 1.8 * shootAttr;
        // Build and return early for finesse
        const fCosA = Math.cos(finesseAngleError);
        const fSinA = Math.sin(finesseAngleError);
        const fFlatDir = new Vector3(
          dir.x * fCosA - dir.y * fSinA,
          dir.x * fSinA + dir.y * fCosA,
          0
        );
        const fImpulseDir = new Vector3(
          fFlatDir.x * Math.cos(loftAngle),
          fFlatDir.y * Math.cos(loftAngle),
          Math.sin(loftAngle)
        ).normalize();
        ball.angularVelocity.z += spinZ;
        player.stance = PlayerStance.Shooting;
        player.stanceTimer = 0;
        return fImpulseDir.scale(power * ball.mass);
      }

      case ActionType.ChipShot: {
        // High loft, backspin, less power
        const basePower = attrRange(shootAttr, this.config.shotPower);
        power = basePower * clamp(powerFraction, 0.3, 0.65);
        loftAngle = attrRange(0.5, this.config.chipAngle); // 0.55-0.75 rad (31-43°)
        loftAngle += gaussianRandom(0, errorBase * errorMult * 0.5);
        // Backspin to make it float
        const lateralAxis = new Vector3(-dir.y, dir.x, 0).normalize();
        ball.angularVelocity.addInPlace(
          lateralAxis.scale(this.config.backspinLoftRate * shootAttr * 1.5)
        );
        break;
      }

      case ActionType.KnuckleShot: {
        // Maximum power, zero spin — unpredictable swerve from drag
        const basePower = attrRange(shootAttr, this.config.shotPower);
        power = basePower * clamp(powerFraction, 0.85, 1.0); // has to be powerful
        loftAngle = 0.04 + gaussianRandom(0, errorBase * errorMult * 0.4);
        // Kill all spin intentionally
        ball.angularVelocity.set(0, 0, 0);
        break;
      }

      default: {
        // Standard power/driven shot
        const basePower = attrRange(shootAttr, this.config.shotPower);
        power = basePower * clamp(powerFraction, 0.3, 1.0);
        const baseLoft = 0.05 + (1 - powerFraction) * 0.15;
        loftAngle = baseLoft + gaussianRandom(0, errorBase * errorMult * 0.7);
        // Topspin for driven shots
        if (topspinFraction > 0.1) {
          const lateralAxis = new Vector3(-dir.y, dir.x, 0).normalize();
          ball.angularVelocity.addInPlace(
            lateralAxis.scale(-this.config.topspinShotRate * topspinFraction * shootAttr)
          );
        }
        // Side curve
        if (Math.abs(curveDirection) > 0.1) {
          ball.angularVelocity.z += curveDirection * this.config.curvePassSpin * 1.5 * shootAttr;
        }
        break;
      }
    }

    const angleError = gaussianRandom(0, errorBase * errorMult);
    const cosA = Math.cos(angleError);
    const sinA = Math.sin(angleError);
    const flatDir = new Vector3(
      dir.x * cosA - dir.y * sinA,
      dir.x * sinA + dir.y * cosA,
      0
    );

    const impulseDir = new Vector3(
      flatDir.x * Math.cos(loftAngle),
      flatDir.y * Math.cos(loftAngle),
      Math.sin(loftAngle)
    ).normalize();

    player.stance = PlayerStance.Shooting;
    player.stanceTimer = 0;

    return impulseDir.scale(power * ball.mass);
  }

  /** Execute a dribble touch */
  executeDribbleTouch(
    player: PlayerState,
    ball: BallState,
    intendedDirection: Vector3,
    defenderPressure: number,
  ): Vector3 {
    const attr = player.attributes.ballControl;
    const touchDist = attrRange(attr, this.config.dribbleTouchDistance);
    const errorBase = attrRangeInv(attr, this.config.dribbleTouchError);

    const quality = this.contactSystem.calculateContactQuality(
      player, ball, ContactSurface.Instep, defenderPressure
    );

    const errorMult = 1 + (1 - quality) * 2;
    const angleError = gaussianRandom(0, errorBase * errorMult);
    const speedVariation = 1 + gaussianRandom(0, 0.1 * (1 - quality));

    const dir = intendedDirection.normalize();
    const cosA = Math.cos(angleError);
    const sinA = Math.sin(angleError);
    const touchDir = new Vector3(
      dir.x * cosA - dir.y * sinA,
      dir.x * sinA + dir.y * cosA,
      0
    ).normalize();

    // Touch power: enough to move ball touchDist ahead at reasonable speed
    const touchPower = (touchDist / 0.3) * speedVariation; // simplified
    const impulse = touchDir.scale(touchPower * ball.mass);

    // Low spin on dribble touches
    ball.angularVelocity.scaleInPlace(0.5);

    player.stance = PlayerStance.Dribbling;
    player.stanceTimer = 0;

    return impulse;
  }

  /** Execute a standing tackle — includes foul probability and approach angle */
  executeStandingTackle(
    player: PlayerState,
    ball: BallState,
    targetPlayer: PlayerState,
  ): { success: boolean; ballImpulse: Vector3 | null; isFoul: boolean } {
    const dist = player.position.distanceToXY(ball.position);
    if (dist > this.config.tackleReach) {
      player.stance = PlayerStance.Tackling;
      player.stanceTimer = 0;
      return { success: false, ballImpulse: null, isFoul: false };
    }

    const tackleAttr = player.attributes.tackling;
    const targetControl = targetPlayer.controlQuality;
    const targetStrength = targetPlayer.attributes.strength;

    // Approach angle: tackling from behind is harder and more dangerous
    const approachDir = targetPlayer.position.sub(player.position).normalize();
    const targetFacing = Vector3.fromAngleXY(targetPlayer.facingAngle);
    const approachDot = approachDir.dot(targetFacing); // +1 = from behind, -1 = from front
    const fromBehind = clamp((approachDot + 1) / 2, 0, 1); // 0 = front, 1 = behind

    // Relative velocity (closing speed)
    const relSpeed = player.currentSpeed + targetPlayer.currentSpeed * 0.5;

    // Success probability
    let successChance = this.config.tackleSuccessBase;
    successChance += tackleAttr * 0.3;
    successChance -= targetControl * 0.2;
    successChance -= targetStrength * 0.1;
    successChance += (1 - dist / this.config.tackleReach) * 0.2;
    successChance -= fromBehind * 0.25; // much harder from behind
    successChance = clamp(successChance, 0.1, 0.9);

    // Foul probability
    let foulChance = 0.05; // baseline 5% foul rate
    foulChance += fromBehind * 0.35; // tackling from behind is very risky
    foulChance += relSpeed * 0.02; // higher closing speed = more risk
    foulChance -= tackleAttr * 0.15; // better tacklers foul less
    foulChance = clamp(foulChance, 0.02, 0.65);

    const roll = Math.random();
    const isFoul = Math.random() < foulChance;
    const success = !isFoul && roll < successChance;

    player.stance = PlayerStance.Tackling;
    player.stanceTimer = 0;
    player.balance -= 0.2;

    if (isFoul) {
      // Foul: target goes down, ball stays with them or goes loose
      targetPlayer.balance -= 0.4 + fromBehind * 0.3;
      if (targetPlayer.balance < 0.1) {
        targetPlayer.stance = PlayerStance.Fallen;
        targetPlayer.stanceTimer = 0;
        targetPlayer.currentSpeed = 0;
        targetPlayer.velocity.set(0, 0, 0);
      }
      return { success: false, ballImpulse: null, isFoul: true };
    }

    if (success) {
      // Ball dislodged — apply impulse away from target player
      const awayDir = ball.position.sub(targetPlayer.position).normalize();
      const impulse = awayDir.scale(5 * ball.mass);
      targetPlayer.hasBall = false;
      targetPlayer.controlQuality = 0;
      targetPlayer.balance -= 0.3;
      return { success: true, ballImpulse: impulse, isFoul: false };
    } else {
      // Failed — balance cost
      player.balance -= 0.15;
      return { success: false, ballImpulse: null, isFoul: false };
    }
  }

  /** Execute a sliding tackle — sets up a slide over multiple frames (not instant teleport) */
  executeSlidingTackle(
    player: PlayerState,
    ball: BallState,
    slideDirection: Vector3,
  ): { reached: boolean; ballImpulse: Vector3 | null; isFoul: boolean } {
    player.stance = PlayerStance.SlideTackling;
    player.stanceTimer = 0;
    player.balance -= 0.4;

    // Instead of teleporting, give the player a velocity in the slide direction.
    // The player movement system will handle the actual displacement over frames
    // while the SlideTackling stance locks them from other actions.
    const slideSpeed = player.currentSpeed + 3; // slide carries momentum + committed burst
    const slideDir = slideDirection.normalize();
    player.velocity = slideDir.scale(slideSpeed);
    player.currentSpeed = slideSpeed;

    // Approach angle for foul calculation
    const targetDir = ball.position.sub(player.position).normalize();
    const approachDot = slideDir.dot(targetDir); // how well aimed at ball
    const relSpeed = slideSpeed;

    // Foul probability — sliding is inherently riskier
    const tackleAttr = player.attributes.tackling;
    let foulChance = 0.12; // higher baseline than standing
    foulChance += (1 - approachDot) * 0.2; // badly aimed slides are fouls
    foulChance += relSpeed * 0.015;
    foulChance -= tackleAttr * 0.12;
    foulChance = clamp(foulChance, 0.05, 0.55);

    const isFoul = Math.random() < foulChance;

    // Check if the slide trajectory passes near the ball
    const distToBall = player.position.distanceToXY(ball.position);
    const projectedDist = distToBall - this.config.slideTackleReach;
    const willReachBall = projectedDist < this.config.tackleBallWinRadius + 0.5;

    if (isFoul) {
      return { reached: false, ballImpulse: null, isFoul: true };
    }

    if (willReachBall) {
      const clearDir = slideDir;
      const impulse = clearDir.scale(8 * ball.mass);
      return { reached: true, ballImpulse: impulse, isFoul: false };
    }

    return { reached: false, ballImpulse: null, isFoul: false };
  }
}
