// ============================================================
// Football World — Central state container for the simulation
// Coordinate system: X = pitch width, Y = pitch length, Z = up
// Units: meters, seconds, kilograms, radians
// Origin: center of pitch
// ============================================================

import { Vector3 } from '../utils/math.js';

/** Pitch dimensions (meters) — standard FIFA dimensions */
export interface PitchConfig {
  length: number;   // Y axis (goal-to-goal)
  width: number;    // X axis (touchline-to-touchline)
  goalWidth: number;
  goalHeight: number;
  goalDepth: number;
  penaltyAreaLength: number;
  penaltyAreaWidth: number;
  goalAreaLength: number;
  goalAreaWidth: number;
  centerCircleRadius: number;
  penaltySpotDistance: number;
  cornerArcRadius: number;
}

export const DEFAULT_PITCH: PitchConfig = {
  length: 105,
  width: 68,
  goalWidth: 7.32,
  goalHeight: 2.44,
  goalDepth: 2.0,
  penaltyAreaLength: 16.5,
  penaltyAreaWidth: 40.32,
  goalAreaLength: 5.5,
  goalAreaWidth: 18.32,
  centerCircleRadius: 9.15,
  penaltySpotDistance: 11,
  cornerArcRadius: 1,
};

export interface GoalFrame {
  /** Back-center of goal line on the ground */
  center: Vector3;
  /** Direction facing into the pitch (unit vector) */
  facing: Vector3;
  leftPost: Vector3;
  rightPost: Vector3;
  crossbarHeight: number;
  width: number;
  depth: number;
}

export function createGoals(pitch: PitchConfig): [GoalFrame, GoalFrame] {
  const halfLength = pitch.length / 2;
  const halfGoalW = pitch.goalWidth / 2;

  const goalA: GoalFrame = {
    center: new Vector3(0, -halfLength, 0),
    facing: new Vector3(0, 1, 0),
    leftPost: new Vector3(-halfGoalW, -halfLength, 0),
    rightPost: new Vector3(halfGoalW, -halfLength, 0),
    crossbarHeight: pitch.goalHeight,
    width: pitch.goalWidth,
    depth: pitch.goalDepth,
  };

  const goalB: GoalFrame = {
    center: new Vector3(0, halfLength, 0),
    facing: new Vector3(0, -1, 0),
    leftPost: new Vector3(halfGoalW, halfLength, 0),
    rightPost: new Vector3(-halfGoalW, halfLength, 0),
    crossbarHeight: pitch.goalHeight,
    width: pitch.goalWidth,
    depth: pitch.goalDepth,
  };

  return [goalA, goalB];
}

export enum TeamId {
  Home = 0,
  Away = 1,
}

export enum PlayerRole {
  Goalkeeper,
  CenterBack,
  FullBack,
  DefensiveMidfield,
  CentralMidfield,
  AttackingMidfield,
  Winger,
  Striker,
}

export enum MatchPhase {
  PreKickoff,
  FirstHalf,
  HalfTime,
  SecondHalf,
  FullTime,
  ExtraTimeFirst,
  ExtraTimeSecond,
  Penalties,
}

export interface BallState {
  position: Vector3;
  velocity: Vector3;
  angularVelocity: Vector3;    // spin axis * spin rate (rad/s)
  radius: number;              // 0.11 m standard
  mass: number;                // 0.43 kg standard
  inertia: number;             // 2/3 * m * r^2 for thin spherical shell
  isInPlay: boolean;
  lastTouchedBy: number | null; // player id
  lastTouchedTeam: TeamId | null;
  elevation: number;           // cached: position.z - radius (ground clearance)
  isOnGround: boolean;
  groundContactTime: number;   // accumulated time on ground (for rolling friction ramp)
}

export function createDefaultBall(): BallState {
  const radius = 0.11;
  const mass = 0.43;
  return {
    position: new Vector3(0, 0, radius),
    velocity: new Vector3(0, 0, 0),
    angularVelocity: new Vector3(0, 0, 0),
    radius,
    mass,
    inertia: (2 / 3) * mass * radius * radius,
    isInPlay: false,
    lastTouchedBy: null,
    lastTouchedTeam: null,
    elevation: 0,
    isOnGround: true,
    groundContactTime: 0,
  };
}

export enum PlayerStance {
  Idle,
  Jogging,
  Running,
  Sprinting,
  Decelerating,
  Turning,
  Shielding,
  Tackling,
  SlideTackling,
  Heading,
  Shooting,
  Passing,
  Receiving,
  Dribbling,
  GKReady,
  GKDiving,
  GKRecovering,
  GKDistributing,
  Fallen,
  GettingUp,
}

export interface PlayerState {
  id: number;
  teamId: TeamId;
  role: PlayerRole;
  position: Vector3;
  velocity: Vector3;
  facingAngle: number;          // radians in XY plane, 0=+X direction
  stance: PlayerStance;
  stanceTimer: number;          // time in current stance
  stamina: number;              // 0..1
  balance: number;              // 0..1, affected by contacts/turns
  hasBall: boolean;
  controlQuality: number;       // 0..1, how well ball is under control

  // Physical attributes (0..1 normalized, mapped to real units via config)
  attributes: PlayerAttributes;

  // Movement model state
  currentSpeed: number;
  targetVelocity: Vector3;
  acceleration: number;

  // Tactical state
  tacticalPosition: Vector3;    // where AI wants this player
  tacticalRole: PlayerRole;     // may differ from base role in certain situations
  isMarking: number | null;     // id of player being marked
}

export interface PlayerAttributes {
  speed: number;            // max sprint speed
  acceleration: number;     // acceleration force
  agility: number;          // turning speed, change-of-direction
  strength: number;         // shoulder/contact strength
  ballControl: number;      // first touch / control quality
  shortPassing: number;
  longPassing: number;
  shooting: number;
  heading: number;
  tackling: number;
  positioning: number;     // defensive positioning intelligence
  vision: number;          // passing lane recognition
  composure: number;       // performance under pressure
  stamina: number;         // stamina decay rate
  gkDiving: number;
  gkHandling: number;
  gkPositioning: number;
  gkReflexes: number;
}

export function createDefaultAttributes(): PlayerAttributes {
  return {
    speed: 0.7,
    acceleration: 0.7,
    agility: 0.7,
    strength: 0.7,
    ballControl: 0.7,
    shortPassing: 0.7,
    longPassing: 0.7,
    shooting: 0.7,
    heading: 0.7,
    tackling: 0.7,
    positioning: 0.7,
    vision: 0.7,
    composure: 0.7,
    stamina: 0.7,
    gkDiving: 0.3,
    gkHandling: 0.3,
    gkPositioning: 0.3,
    gkReflexes: 0.3,
  };
}

export interface MatchState {
  phase: MatchPhase;
  elapsedTime: number;       // seconds of match time
  score: [number, number];   // [home, away]
  ball: BallState;
  players: PlayerState[];
  goals: [GoalFrame, GoalFrame];
  pitch: PitchConfig;
}
