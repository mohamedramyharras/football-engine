// ============================================================
// Contact / First Touch System
//
// Models: ball-foot contact, receiving, trapping, cushioning,
// heading, body contact with ball, imperfect touches,
// pressure degradation, deflections
// ============================================================

import { Vector3, clamp, gaussianRandom } from '../utils/math.js';
import { BallState, PlayerState, PlayerStance } from '../core/FootballWorld.js';

export enum ContactSurface {
  RightFoot,
  LeftFoot,
  Instep,
  Laces,
  OutsideFoot,
  Sole,
  Head,
  Chest,
  Thigh,
  Shin,
  Shoulder,
}

export enum ContactType {
  FirstTouch,
  Trap,
  Cushion,
  Volley,
  HalfVolley,
  Header,
  Block,
  Deflection,
  Tackle,
}

export interface ContactResult {
  newBallVelocity: Vector3;
  newBallSpin: Vector3;
  contactQuality: number;       // 0..1 how clean the contact was
  controlRetained: boolean;     // did the player keep the ball?
  deflectionAngle: number;     // how far from intended direction
  playerBalanceCost: number;   // balance penalty to player
}

export interface ContactConfig {
  // Control quality factors
  baseControlQuality: number;         // base quality for a standing player
  speedImpactFactor: number;          // how much ball speed degrades control
  pressureImpactFactor: number;       // how much defender proximity degrades control
  balanceImpactFactor: number;        // how much low balance degrades control
  orientationImpactFactor: number;    // how much bad orientation degrades control
  attributeWeight: number;             // how much player skill affects outcome

  // First touch
  maxControlSpeed: number;            // ball speed above which control degrades significantly
  perfectTouchThreshold: number;      // quality above which touch is "perfect"
  looseTouchThreshold: number;        // quality below which ball becomes loose

  // Cushioning
  cushionEfficiency: number;          // how much energy is absorbed in a cushion
  cushionAngleRange: number;          // max angle deviation in cushion

  // Error model
  errorAngleStdDev: number;          // base angle error standard deviation (radians)
  errorSpeedStdDev: number;          // base speed error standard deviation (fraction)
  errorHeightStdDev: number;         // base height error standard deviation

  // Deflection
  deflectionRetainChance: number;    // base chance to retain after deflection
  shinContactSpeedLoss: number;      // speed retained on shin contact

  // Heading
  headContactRestitution: number;    // energy transfer for headers
  headSpinGeneration: number;        // how much spin headers generate
}

export const DEFAULT_CONTACT_CONFIG: ContactConfig = {
  baseControlQuality: 0.7,
  speedImpactFactor: 0.08,
  pressureImpactFactor: 0.25,
  balanceImpactFactor: 0.3,
  orientationImpactFactor: 0.2,
  attributeWeight: 0.35,

  maxControlSpeed: 25,
  perfectTouchThreshold: 0.85,
  looseTouchThreshold: 0.4,

  cushionEfficiency: 0.7,
  cushionAngleRange: 0.15,

  errorAngleStdDev: 0.08,
  errorSpeedStdDev: 0.1,
  errorHeightStdDev: 0.05,

  deflectionRetainChance: 0.3,
  shinContactSpeedLoss: 0.5,

  headContactRestitution: 0.65,
  headSpinGeneration: 0.3,
};

export class ContactSystem {
  public config: ContactConfig;

  constructor(config: Partial<ContactConfig> = {}) {
    this.config = { ...DEFAULT_CONTACT_CONFIG, ...config };
  }

  /** Calculate contact quality based on context (including ball height) */
  calculateContactQuality(
    player: PlayerState,
    ball: BallState,
    surface: ContactSurface,
    defenderPressure: number,  // 0..1
  ): number {
    let quality = this.config.baseControlQuality;

    // Ball speed impact
    const ballSpeed = ball.velocity.length();
    quality -= (ballSpeed / this.config.maxControlSpeed) * this.config.speedImpactFactor;

    // Ball height impact — aerial balls are much harder to control
    const ballHeight = ball.position.z;
    if (ballHeight > 0.3) {
      // Progressively harder: chest height costs ~0.05, head height costs ~0.12, high ball ~0.20
      const heightPenalty = clamp((ballHeight - 0.3) / 3.0, 0, 1) * 0.20;
      quality -= heightPenalty;
      // Falling balls are even harder (high negative vz)
      if (ball.velocity.z < -3) {
        quality -= clamp(Math.abs(ball.velocity.z) * 0.01, 0, 0.10);
      }
    }

    // Player balance
    quality -= (1 - player.balance) * this.config.balanceImpactFactor;

    // Orientation — how well facing the ball
    const toBall = ball.position.sub(player.position).normalize();
    const facing = Vector3.fromAngleXY(player.facingAngle);
    const orientDot = facing.dot(toBall);
    const orientPenalty = (1 - Math.max(0, orientDot)) * this.config.orientationImpactFactor;
    quality -= orientPenalty;

    // Defender pressure
    quality -= defenderPressure * this.config.pressureImpactFactor;

    // Player attribute boost
    const attrBoost = player.attributes.ballControl * this.config.attributeWeight;
    quality += attrBoost;

    // Surface modifier
    quality *= this.getSurfaceModifier(surface);

    // Player momentum impact — sprinting reception is much harder (increased from 0.015)
    const playerSpeed = player.currentSpeed;
    quality -= playerSpeed * 0.035;

    // Extra penalty when player's run direction mismatches ball direction
    if (playerSpeed > 2) {
      const playerDir = player.velocity.normalize();
      const ballDir = ball.velocity.normalize();
      const dirMismatch = 1 - Math.max(0, playerDir.dot(ballDir));
      quality -= dirMismatch * playerSpeed * 0.012;
    }

    return clamp(quality, 0, 1);
  }

  /** Process a first touch / reception */
  processFirstTouch(
    player: PlayerState,
    ball: BallState,
    intendedDirection: Vector3,
    surface: ContactSurface,
    defenderPressure: number,
  ): ContactResult {
    const quality = this.calculateContactQuality(player, ball, surface, defenderPressure);

    // Base: redirect ball in intended direction at reduced speed
    const incomingSpeed = ball.velocity.length();

    // Directional cushioning: easier to cushion a ball coming toward you vs from the side
    const facing = Vector3.fromAngleXY(player.facingAngle);
    const incomingDir = ball.velocity.normalize().negate(); // direction ball comes from
    const cushionAlignment = Math.max(0, facing.dot(incomingDir)); // 1 = head-on, 0 = from side
    const effectiveCushion = this.config.cushionEfficiency * (0.5 + cushionAlignment * 0.5);
    const retainedSpeed = incomingSpeed * (1 - effectiveCushion * quality);
    const touchSpeed = Math.max(0.5, retainedSpeed);

    // Error based on quality
    const errorScale = 1 - quality;
    const angleError = gaussianRandom(0, this.config.errorAngleStdDev * errorScale);
    const speedError = 1 + gaussianRandom(0, this.config.errorSpeedStdDev * errorScale);
    const heightError = gaussianRandom(0, this.config.errorHeightStdDev * errorScale);

    // Rotate intended direction by error
    const dir = intendedDirection.normalize();
    const cosA = Math.cos(angleError);
    const sinA = Math.sin(angleError);
    const errorDir = new Vector3(
      dir.x * cosA - dir.y * sinA,
      dir.x * sinA + dir.y * cosA,
      dir.z + heightError
    ).normalize();

    const finalSpeed = touchSpeed * speedError;
    let newVel = errorDir.scale(finalSpeed);

    // Ball pop-up: on a firm first touch (quality < 0.6) the ball may bobble up slightly
    if (quality < 0.6 && ball.position.z < 0.3) {
      const popChance = (0.6 - quality) * 0.5;
      if (Math.random() < popChance) {
        newVel = new Vector3(newVel.x, newVel.y, newVel.z + 1.5 * (0.6 - quality));
      }
    }

    // Spin — quality affects how much unwanted spin
    const spinError = (1 - quality) * 5;
    const newSpin = new Vector3(
      gaussianRandom(0, spinError),
      gaussianRandom(0, spinError),
      gaussianRandom(0, spinError * 0.5)
    );

    const controlRetained = quality >= this.config.looseTouchThreshold;
    const balanceCost = (incomingSpeed / this.config.maxControlSpeed) * 0.3 * (1 - quality);

    return {
      newBallVelocity: newVel,
      newBallSpin: newSpin,
      contactQuality: quality,
      controlRetained,
      deflectionAngle: Math.abs(angleError),
      playerBalanceCost: balanceCost,
    };
  }

  /** Process a header */
  processHeader(
    player: PlayerState,
    ball: BallState,
    intendedDirection: Vector3,
    defenderPressure: number,
    isStanding: boolean,
  ): ContactResult {
    const quality = this.calculateContactQuality(
      player, ball, ContactSurface.Head, defenderPressure
    );

    // Headers: more about redirection than control
    const headingAttr = player.attributes.heading;
    const power = ball.velocity.length() * this.config.headContactRestitution;
    const redirectPower = isStanding ? 0.4 : 0.7; // jumping headers are stronger

    const errorScale = (1 - quality) * (1 - headingAttr * 0.5);
    const angleError = gaussianRandom(0, 0.12 * errorScale);

    const dir = intendedDirection.normalize();
    const cosA = Math.cos(angleError);
    const sinA = Math.sin(angleError);
    const errorDir = new Vector3(
      dir.x * cosA - dir.y * sinA,
      dir.x * sinA + dir.y * cosA,
      dir.z + gaussianRandom(0, 0.08 * errorScale)
    ).normalize();

    const finalSpeed = power * (0.7 + redirectPower * headingAttr);
    const newVel = errorDir.scale(finalSpeed);

    // Headers generate backspin/topspin
    const spinRate = this.config.headSpinGeneration * finalSpeed * headingAttr;
    const lateralAxis = new Vector3(-dir.y, dir.x, 0).normalize();
    const newSpin = lateralAxis.scale(spinRate);

    return {
      newBallVelocity: newVel,
      newBallSpin: newSpin,
      contactQuality: quality,
      controlRetained: false, // headers don't retain "control" in dribble sense
      deflectionAngle: Math.abs(angleError),
      playerBalanceCost: 0.15,
    };
  }

  /** Process a deflection (shin, body, uncontrolled contact) */
  processDeflection(
    player: PlayerState,
    ball: BallState,
    contactNormal: Vector3,
    surface: ContactSurface,
  ): ContactResult {
    const restitution = surface === ContactSurface.Shin
      ? this.config.shinContactSpeedLoss
      : 0.4;

    // Reflect with restitution
    const velDotN = ball.velocity.dot(contactNormal);
    const reflected = ball.velocity.sub(contactNormal.scale(velDotN * (1 + restitution)));

    // Large random deflection
    const deflectAngle = gaussianRandom(0, 0.3);
    const cosA = Math.cos(deflectAngle);
    const sinA = Math.sin(deflectAngle);
    const deflected = new Vector3(
      reflected.x * cosA - reflected.y * sinA,
      reflected.x * sinA + reflected.y * cosA,
      reflected.z + gaussianRandom(0, 0.15)
    );

    return {
      newBallVelocity: deflected,
      newBallSpin: new Vector3(
        gaussianRandom(0, 3),
        gaussianRandom(0, 3),
        gaussianRandom(0, 2)
      ),
      contactQuality: 0.1,
      controlRetained: false,
      deflectionAngle: Math.abs(deflectAngle),
      playerBalanceCost: 0.1,
    };
  }

  private getSurfaceModifier(surface: ContactSurface): number {
    switch (surface) {
      case ContactSurface.Instep: return 1.0;
      case ContactSurface.RightFoot:
      case ContactSurface.LeftFoot: return 0.95;
      case ContactSurface.Laces: return 0.9;
      case ContactSurface.OutsideFoot: return 0.85;
      case ContactSurface.Sole: return 0.9;
      case ContactSurface.Thigh: return 0.75;
      case ContactSurface.Chest: return 0.7;
      case ContactSurface.Head: return 0.65;
      case ContactSurface.Shin: return 0.3;
      case ContactSurface.Shoulder: return 0.25;
      default: return 0.5;
    }
  }
}
