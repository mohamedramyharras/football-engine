// ============================================================
// Match Engine v2 — Full integration with set pieces, improved
// AI, coordinated pressing, and better match flow
// ============================================================

import { Vector3, randomRange } from '../utils/math.js';
import { SimulationClock } from '../core/SimulationClock.js';
import {
  MatchState, MatchPhase, BallState, PlayerState, TeamId, PlayerRole,
  PlayerStance, createDefaultBall, createGoals, createDefaultAttributes,
  DEFAULT_PITCH, PitchConfig
} from '../core/FootballWorld.js';
import { BallPhysicsSystem } from '../physics/BallPhysics.js';
import { PlayerMovementSystem } from '../player/PlayerMovement.js';
import { ContactSystem, ContactSurface } from '../player/ContactSystem.js';
import { FootballActionSystem, ActionType } from '../actions/FootballActions.js';
import { GoalkeeperSystem, GKDecision } from '../goalkeeper/GoalkeeperSystem.js';
import { TeamAISystem, create442Formation, create433Formation } from '../ai/TeamAI.js';
import { PlayerCollisionSystem } from '../physics/PlayerCollision.js';

export interface MatchConfig {
  halfDurationMinutes: number;
  timeScale: number;
}

const DEFAULT_MATCH_CONFIG: MatchConfig = {
  halfDurationMinutes: 3,
  timeScale: 1.0,
};

enum SetPieceType {
  None,
  Kickoff,
  GoalKick,
  Corner,
  ThrowIn,
  FreeKick,
}

interface SetPieceState {
  type: SetPieceType;
  team: TeamId;
  position: Vector3;
  timer: number;        // countdown before ball goes live
  executed: boolean;
}

export class MatchEngine {
  public state: MatchState;
  public clock: SimulationClock;
  public ballPhysics: BallPhysicsSystem;
  public playerMovement: PlayerMovementSystem;
  public contactSystem: ContactSystem;
  public actionSystem: FootballActionSystem;
  public gkSystem: GoalkeeperSystem;
  public homeAI: TeamAISystem;
  public awayAI: TeamAISystem;
  public collisionSystem: PlayerCollisionSystem;
  public matchConfig: MatchConfig;

  public telemetry = {
    ballMaxSpeed: 0,
    totalPasses: 0,
    totalShots: 0,
    totalTackles: 0,
    possession: [0, 0] as [number, number],
    framesSimulated: 0,
    goals: [] as { team: TeamId; time: number; scorer: number }[],
    corners: 0,
    throwIns: 0,
    goalKicks: 0,
    fouls: 0,
    offsides: 0,
  };

  private actionCooldowns: Map<number, number> = new Map();
  private aiTickAccumulator: number = 0;
  private AI_TICK_RATE = 1 / 15;
  private setPiece: SetPieceState = { type: SetPieceType.None, team: TeamId.Home, position: new Vector3(), timer: 0, executed: false };
  private ballCarrierHoldTime: Map<number, number> = new Map();
  private lastPasserTeam: TeamId | null = null; // tracks which team last passed for offside
  private offsideSnapshot: { ballY: number; defenderYs: Map<TeamId, number[]> } | null = null;

  constructor(config: Partial<MatchConfig> = {}) {
    this.matchConfig = { ...DEFAULT_MATCH_CONFIG, ...config };
    this.clock = new SimulationClock({ timeScale: this.matchConfig.timeScale });
    this.ballPhysics = new BallPhysicsSystem();
    this.playerMovement = new PlayerMovementSystem();
    this.contactSystem = new ContactSystem();
    this.actionSystem = new FootballActionSystem(this.ballPhysics, this.contactSystem);
    this.gkSystem = new GoalkeeperSystem();
    // Home: 4-4-2, Away: 4-3-3 (tactical variety!)
    this.homeAI = new TeamAISystem(create442Formation());
    this.awayAI = new TeamAISystem(create433Formation());
    this.collisionSystem = new PlayerCollisionSystem();

    const pitch = DEFAULT_PITCH;
    const [goalA, goalB] = createGoals(pitch);
    const ball = createDefaultBall();

    this.state = {
      phase: MatchPhase.PreKickoff,
      elapsedTime: 0,
      score: [0, 0],
      ball,
      players: [],
      goals: [goalA, goalB],
      pitch,
    };

    this.createTeams();
  }

  private createTeams(): void {
    const homeFormation = create442Formation();
    const awayFormation = create433Formation();
    let id = 0;

    for (const teamId of [TeamId.Home, TeamId.Away]) {
      const attackDir = teamId === TeamId.Home ? 1 : -1;
      const formation = teamId === TeamId.Home ? homeFormation : awayFormation;

      for (let i = 0; i < formation.length; i++) {
        const slot = formation[i];
        const worldX = slot.basePosition.x * this.state.pitch.width;
        const worldY = (slot.basePosition.y - 0.5) * this.state.pitch.length * attackDir;

        const attrs = createDefaultAttributes();
        // Role-based attribute variation
        switch (slot.role) {
          case PlayerRole.Goalkeeper:
            attrs.gkDiving = 0.72 + Math.random() * 0.12;
            attrs.gkHandling = 0.70 + Math.random() * 0.12;
            attrs.gkPositioning = 0.72 + Math.random() * 0.10;
            attrs.gkReflexes = 0.70 + Math.random() * 0.14;
            attrs.speed = 0.50 + Math.random() * 0.10;
            attrs.longPassing = 0.55 + Math.random() * 0.15;
            break;
          case PlayerRole.CenterBack:
            attrs.tackling = 0.75 + Math.random() * 0.12;
            attrs.strength = 0.76 + Math.random() * 0.12;
            attrs.heading = 0.72 + Math.random() * 0.12;
            attrs.speed = 0.58 + Math.random() * 0.12;
            attrs.positioning = 0.72 + Math.random() * 0.10;
            break;
          case PlayerRole.FullBack:
            attrs.speed = 0.72 + Math.random() * 0.12;
            attrs.stamina = 0.78 + Math.random() * 0.10;
            attrs.tackling = 0.68 + Math.random() * 0.12;
            attrs.agility = 0.72 + Math.random() * 0.10;
            break;
          case PlayerRole.DefensiveMidfield:
            attrs.tackling = 0.72 + Math.random() * 0.12;
            attrs.strength = 0.70 + Math.random() * 0.12;
            attrs.shortPassing = 0.72 + Math.random() * 0.10;
            attrs.positioning = 0.74 + Math.random() * 0.10;
            attrs.stamina = 0.76 + Math.random() * 0.10;
            break;
          case PlayerRole.CentralMidfield:
            attrs.shortPassing = 0.72 + Math.random() * 0.14;
            attrs.vision = 0.70 + Math.random() * 0.14;
            attrs.stamina = 0.74 + Math.random() * 0.12;
            attrs.ballControl = 0.72 + Math.random() * 0.12;
            break;
          case PlayerRole.AttackingMidfield:
            attrs.shortPassing = 0.75 + Math.random() * 0.12;
            attrs.vision = 0.74 + Math.random() * 0.12;
            attrs.ballControl = 0.76 + Math.random() * 0.12;
            attrs.shooting = 0.68 + Math.random() * 0.14;
            break;
          case PlayerRole.Winger:
            attrs.speed = 0.80 + Math.random() * 0.10;
            attrs.agility = 0.78 + Math.random() * 0.10;
            attrs.ballControl = 0.72 + Math.random() * 0.12;
            attrs.stamina = 0.72 + Math.random() * 0.10;
            break;
          case PlayerRole.Striker:
            attrs.shooting = 0.76 + Math.random() * 0.14;
            attrs.speed = 0.72 + Math.random() * 0.14;
            attrs.heading = 0.68 + Math.random() * 0.14;
            attrs.composure = 0.70 + Math.random() * 0.14;
            attrs.ballControl = 0.70 + Math.random() * 0.12;
            break;
        }

        const player: PlayerState = {
          id: id++,
          teamId,
          role: slot.role,
          position: new Vector3(worldX, worldY, 0),
          velocity: new Vector3(0, 0, 0),
          facingAngle: attackDir > 0 ? Math.PI / 2 : -Math.PI / 2,
          stance: PlayerStance.Idle,
          stanceTimer: 0,
          stamina: 1.0,
          balance: 1.0,
          hasBall: false,
          controlQuality: 0,
          attributes: attrs,
          currentSpeed: 0,
          targetVelocity: new Vector3(0, 0, 0),
          acceleration: 0,
          tacticalPosition: new Vector3(worldX, worldY, 0),
          tacticalRole: slot.role,
          isMarking: null,
        };

        this.state.players.push(player);
      }
    }
  }

  kickoff(): void {
    this.state.phase = MatchPhase.FirstHalf;
    this.state.ball.position.set(0, 0, this.state.ball.radius);
    this.state.ball.velocity.set(0, 0, 0);
    this.state.ball.isInPlay = true;

    const striker = this.state.players.find(
      p => p.teamId === TeamId.Home && p.role === PlayerRole.Striker
    );
    if (striker) {
      this.state.ball.position.set(0, 0, this.state.ball.radius);
      this.state.ball.velocity.set(0, 3, 0);
      this.state.ball.lastTouchedTeam = TeamId.Home;
    }
  }

  /** Start second half */
  startSecondHalf(): void {
    this.state.phase = MatchPhase.SecondHalf;
    this.resetFormationPositions();
    this.state.ball.position.set(0, 0, this.state.ball.radius);
    this.state.ball.velocity.set(0, -3, 0); // Away kicks off second half
    this.state.ball.lastTouchedTeam = TeamId.Away;
  }

  step(dt: number): void {
    const isPlaying = this.state.phase === MatchPhase.FirstHalf || this.state.phase === MatchPhase.SecondHalf;
    if (!isPlaying) {
      // Auto-start second half after halftime
      if (this.state.phase === MatchPhase.HalfTime) {
        this.startSecondHalf();
      }
      return;
    }

    this.state.elapsedTime += dt;
    this.telemetry.framesSimulated++;

    // Handle set piece countdown
    if (this.setPiece.type !== SetPieceType.None) {
      this.setPiece.timer -= dt;
      if (this.setPiece.timer <= 0 && !this.setPiece.executed) {
        this.executeSetPiece();
      }
      return; // Pause normal play during set piece setup
    }

    // Ball physics
    this.ballPhysics.update(this.state.ball, dt);

    const ballSpeed = this.state.ball.velocity.length();
    if (ballSpeed > this.telemetry.ballMaxSpeed) {
      this.telemetry.ballMaxSpeed = ballSpeed;
    }

    // Post collisions and net interaction
    for (const goal of this.state.goals) {
      this.ballPhysics.checkPostCollision(
        this.state.ball, goal.center, goal.width, goal.crossbarHeight, goal.facing
      );
      this.ballPhysics.checkNetInteraction(
        this.state.ball, goal.center, goal.width, goal.crossbarHeight, goal.facing, goal.depth, dt
      );
    }

    // AI tick
    this.aiTickAccumulator += dt;
    if (this.aiTickAccumulator >= this.AI_TICK_RATE) {
      this.aiTickAccumulator -= this.AI_TICK_RATE;
      this.updateAI();
    }

    // Player updates
    for (const player of this.state.players) {
      this.playerMovement.update(player, dt);
      this.playerMovement.expireActionStance(player);
      this.updateActionCooldowns(player, dt);

      // Recover fallen players
      if (player.stance === PlayerStance.Fallen && player.stanceTimer > 1.0) {
        player.stance = PlayerStance.GettingUp;
        player.stanceTimer = 0;
      }
      if (player.stance === PlayerStance.GettingUp && player.stanceTimer > 0.5) {
        player.stance = PlayerStance.Idle;
        player.stanceTimer = 0;
        player.balance = 0.5;
      }
      // GK recovery: after GKRecovering min time, return to GKReady
      if (player.stance === PlayerStance.GKRecovering && player.stanceTimer > 0.8) {
        player.stance = PlayerStance.GKReady;
        player.stanceTimer = 0;
        player.balance = 0.6;
      }
    }

    // Goalkeepers
    this.updateGoalkeepers(dt);

    // Tackle attempts by pressing defenders
    this.attemptTackles(dt);

    // Ball-player interaction
    this.updateBallPlayerInteractions(dt);

    // Player-player collision
    this.collisionSystem.resolveCollisions(this.state.players, dt);

    // Constrain players to pitch
    this.constrainPlayersToPitch();

    // Boundary checks → set pieces
    this.checkBoundaries();

    // Goal checks
    this.checkGoals();

    // Possession tracking
    if (this.state.ball.lastTouchedTeam !== null) {
      this.telemetry.possession[this.state.ball.lastTouchedTeam] += dt;
    }

    // Half time / full time
    const halfDuration = this.matchConfig.halfDurationMinutes * 60;
    if (this.state.phase === MatchPhase.FirstHalf && this.state.elapsedTime >= halfDuration) {
      this.state.phase = MatchPhase.HalfTime;
    } else if (this.state.phase === MatchPhase.SecondHalf && this.state.elapsedTime >= halfDuration * 2) {
      this.state.phase = MatchPhase.FullTime;
    }
  }

  // ========================
  // AI
  // ========================

  private updateAI(): void {
    const homePlayers = this.state.players.filter(p => p.teamId === TeamId.Home);
    const awayPlayers = this.state.players.filter(p => p.teamId === TeamId.Away);
    const ball = this.state.ball;
    const homePoss = ball.lastTouchedTeam === TeamId.Home;
    const awayPoss = ball.lastTouchedTeam === TeamId.Away;

    // Update team positions
    this.homeAI.calculatePositions(homePlayers, ball, this.state, TeamId.Home, homePoss);
    this.awayAI.calculatePositions(awayPlayers, ball, this.state, TeamId.Away, awayPoss);

    // Marking assignments
    if (!homePoss) this.homeAI.assignMarking(homePlayers, awayPlayers, ball);
    if (!awayPoss) this.awayAI.assignMarking(awayPlayers, homePlayers, ball);

    // Get pressers for both teams
    const homePressers = !homePoss ? this.homeAI.selectPressingPlayers(homePlayers, ball) : [];
    const awayPressers = !awayPoss ? this.awayAI.selectPressingPlayers(awayPlayers, ball) : [];

    for (const player of this.state.players) {
      if (player.role === PlayerRole.Goalkeeper) continue;

      // Ball carrier
      if (player.hasBall) {
        const holdTime = (this.ballCarrierHoldTime.get(player.id) || 0) + this.AI_TICK_RATE;
        this.ballCarrierHoldTime.set(player.id, holdTime);
        this.decideBallCarrierAction(player, holdTime);
        continue;
      }

      this.ballCarrierHoldTime.delete(player.id);

      // Pressing
      const pressers = player.teamId === TeamId.Home ? homePressers : awayPressers;
      const isMainPresser = pressers.length > 0 && pressers[0].id === player.id;
      const isCoverPresser = pressers.length > 1 && pressers[1].id === player.id;

      if (isMainPresser) {
        // Direct press: run at ball, but with curve to cut off passing lane
        const toBall = ball.position.sub(player.position);
        const ballCarrier = this.state.players.find(p => p.hasBall);
        if (ballCarrier) {
          // Approach from the goal-side to cut off forward movement
          const goalDir = (player.teamId === TeamId.Home ? this.state.goals[0] : this.state.goals[1]).center;
          const oppGoalSide = goalDir.sub(ballCarrier.position).normalize().scale(1.5);
          const pressTarget = ball.position.add(oppGoalSide);
          player.targetVelocity = pressTarget.sub(player.position).normalize().scale(8.5);
        } else {
          player.targetVelocity = toBall.normalize().scale(8.5);
        }
        continue;
      }

      if (isCoverPresser) {
        // Cover press: cut the most likely passing lane
        const ballCarrier = this.state.players.find(p => p.hasBall);
        if (ballCarrier) {
          const ai = player.teamId === TeamId.Home ? this.homeAI : this.awayAI;
          const carrierTeammates = this.state.players.filter(
            p => p.teamId === ballCarrier.teamId && p.id !== ballCarrier.id
          );
          // Position between ball carrier and their nearest teammate
          let nearestMate: PlayerState | null = null;
          let nearestDist = Infinity;
          for (const m of carrierTeammates) {
            const d = m.position.distanceToXY(ballCarrier.position);
            if (d < nearestDist && d > 3 && d < 20) {
              nearestDist = d;
              nearestMate = m;
            }
          }
          if (nearestMate) {
            // Position on the passing lane between carrier and their nearest option
            const lanePoint = ballCarrier.position.add(nearestMate.position).scale(0.5);
            const toPoint = lanePoint.sub(player.position);
            player.targetVelocity = toPoint.normalize().scale(Math.min(toPoint.lengthXY() * 2, 7));
          } else {
            const toBall = ball.position.sub(player.position);
            player.targetVelocity = toBall.normalize().scale(6);
          }
        } else {
          player.targetVelocity = ball.position.sub(player.position).normalize().scale(6);
        }
        continue;
      }

      // Marking: if assigned to mark someone, track them
      if (player.isMarking !== null && ball.lastTouchedTeam !== player.teamId) {
        const marked = this.state.players.find(p => p.id === player.isMarking);
        if (marked) {
          const toMarked = marked.position.sub(player.position);
          const dist = toMarked.lengthXY();
          if (dist > 2) {
            player.targetVelocity = toMarked.normalize().scale(Math.min(dist * 2, 7));
            continue;
          }
        }
      }

      // Default: move to tactical position
      const toTactical = player.tacticalPosition.sub(player.position);
      const dist = toTactical.lengthXY();

      let targetSpeed: number;
      if (dist < 1.5) {
        targetSpeed = dist * 0.5;
      } else if (dist < 5) {
        targetSpeed = 4;
      } else if (dist < 15) {
        targetSpeed = 6;
      } else {
        targetSpeed = 8; // Sprint to get into position
      }

      if (dist > 0.3) {
        player.targetVelocity = toTactical.normalize().scale(targetSpeed);
      } else {
        player.targetVelocity = new Vector3(0, 0, 0);
        // Face the ball when stationary
        const toBall = ball.position.sub(player.position);
        if (toBall.lengthXY() > 1) {
          player.facingAngle = Math.atan2(toBall.y, toBall.x);
        }
      }
    }
  }

  private decideBallCarrierAction(player: PlayerState, holdTime: number): void {
    const ball = this.state.ball;
    const teammates = this.state.players.filter(p => p.teamId === player.teamId && p.id !== player.id);
    const opponents = this.state.players.filter(p => p.teamId !== player.teamId);
    const attackDir = player.teamId === TeamId.Home ? 1 : -1;
    const attackingGoal = attackDir > 0 ? this.state.goals[1] : this.state.goals[0];
    const ai = player.teamId === TeamId.Home ? this.homeAI : this.awayAI;
    const pressure = this.getDefenderPressure(player, opponents);

    // 1. Shoot if in range and good position
    if (ai.shouldShoot(player, attackingGoal, opponents) && this.canAct(player)) {
      const distToGoal = player.position.distanceToXY(attackingGoal.center);

      // Smart shot targeting: aim AWAY from the goalkeeper
      const oppGK = opponents.find(p => p.role === PlayerRole.Goalkeeper);
      let targetX: number, targetZ: number;

      if (oppGK) {
        // GK position relative to goal center
        const gkOffsetX = oppGK.position.x - attackingGoal.center.x;
        // Aim toward the side the GK is NOT covering
        const aimSide = gkOffsetX > 0.5 ? -1 : gkOffsetX < -0.5 ? 1 : (Math.random() > 0.5 ? 1 : -1);
        targetX = attackingGoal.center.x + aimSide * (attackingGoal.width / 2 - 0.5 - Math.random() * 1.5);
        // Low shots are harder to save than mid-height
        targetZ = Math.random() < 0.4
          ? randomRange(0.3, 0.8)                                    // low driven
          : randomRange(1.2, attackingGoal.crossbarHeight * 0.85);   // upper corner
      } else {
        targetX = attackingGoal.center.x + (Math.random() - 0.5) * attackingGoal.width * 0.6;
        targetZ = randomRange(0.3, attackingGoal.crossbarHeight * 0.8);
      }

      const shotTarget = new Vector3(targetX, attackingGoal.center.y, targetZ);

      // Choose shot type based on context
      let shotType = ActionType.Shot; // default: power/driven
      const isClose = distToGoal < 14;
      const isFar = distToGoal > 22;
      const gkNearCenter = true; // simplified; could check actual GK position

      if (isClose && pressure < 0.4 && player.attributes.shooting > 0.7 && Math.random() < 0.4) {
        // Close range, low pressure, skilled = finesse placement
        shotType = ActionType.FinessShot;
      } else if (isClose && distToGoal < 10 && Math.random() < 0.15) {
        // Very close, try a chip over the diving GK
        shotType = ActionType.ChipShot;
      } else if (isFar && Math.random() < 0.12) {
        // Long range thunderbolt attempt
        shotType = ActionType.KnuckleShot;
      }

      const impulse = this.actionSystem.executeShot(
        player, ball, shotTarget,
        0.75 + Math.random() * 0.25,
        (Math.random() - 0.5) * 0.4,
        0.4 + Math.random() * 0.3,
        pressure,
        shotType,
      );
      this.ballPhysics.applyImpulse(ball, impulse);
      this.registerTouch(player, ball);
      player.hasBall = false;
      player.controlQuality = 0;
      this.telemetry.totalShots++;
      this.setActionCooldown(player);
      return;
    }

    // 2. Pass — prefer passing sooner under pressure
    const passThreshold = pressure > 0.5 ? 5 : 10;
    const passResult = ai.findBestPassTarget(player, teammates, opponents, ball, attackingGoal);

    if (passResult.target && passResult.score > passThreshold && this.canAct(player)) {
      // Choose pass type based on AI recommendation
      let actionType: ActionType;
      let curveDir = 0;

      // Generate curve: skilled passers can bend passes around defenders
      if (player.attributes.shortPassing > 0.65) {
        // Determine if there are defenders near the passing lane
        const passDir = passResult.target.position.sub(player.position).normalize();
        const perpX = -passDir.y;
        // Curve away from nearest defender in the lane
        for (const opp of opponents) {
          const toOpp = opp.position.sub(player.position);
          const proj = toOpp.dot(passDir);
          if (proj > 0 && proj < passResult.target.position.distanceToXY(player.position)) {
            const lateralOff = toOpp.x * perpX + toOpp.y * passDir.x;
            if (Math.abs(lateralOff) < 3) {
              curveDir = lateralOff > 0 ? -0.4 : 0.4; // bend away from defender
              break;
            }
          }
        }
      }
      switch (passResult.passType) {
        case 'driven': actionType = ActionType.DrivenPass; break;
        case 'lofted': actionType = ActionType.LoftedPass; break;
        case 'through': actionType = ActionType.ThroughBall; break;
        default: actionType = ActionType.ShortPass;
      }

      const impulse = this.actionSystem.executePass(
        player, ball, passResult.target.position, actionType,
        curveDir, pressure
      );
      this.ballPhysics.applyImpulse(ball, impulse);
      this.registerTouch(player, ball);
      this.lastPasserTeam = player.teamId; // track for offside
      this.captureOffsideSnapshot(player.teamId); // snapshot positions at moment of pass
      player.hasBall = false;
      player.controlQuality = 0;
      this.telemetry.totalPasses++;
      this.setActionCooldown(player);
      return;
    }

    // 3. Dribble — move into space, not blindly toward goal
    const toGoal = attackingGoal.center.sub(player.position).normalize();
    const faceDir = Vector3.fromAngleXY(player.facingAngle);

    // Find direction with most space (away from nearest opponents)
    let bestDribbleDir = toGoal;
    let bestSpaceScore = -Infinity;
    const candidateDirs = [
      toGoal,
      faceDir,
      new Vector3(toGoal.x + 0.3, toGoal.y, 0).normalize(),  // slight right
      new Vector3(toGoal.x - 0.3, toGoal.y, 0).normalize(),  // slight left
      new Vector3(-toGoal.y, toGoal.x, 0).normalize(),        // perpendicular (wide)
      new Vector3(toGoal.y, -toGoal.x, 0).normalize(),        // perpendicular (wide other side)
    ];
    for (const dir of candidateDirs) {
      const lookAhead = player.position.add(dir.scale(6));
      let spaceScore = 0;
      // Check how close opponents are to this potential position
      for (const opp of opponents) {
        const d = opp.position.distanceToXY(lookAhead);
        if (d < 10) spaceScore -= (10 - d);
      }
      // Bonus for forward progress
      const forwardness = dir.dot(toGoal);
      spaceScore += forwardness * 8;
      if (spaceScore > bestSpaceScore) {
        bestSpaceScore = spaceScore;
        bestDribbleDir = dir;
      }
    }

    // Speed based on pressure — slower when pressured to keep control
    const dribbleSpeed = pressure > 0.6 ? 3.5 : pressure > 0.3 ? 5 : 6.5;
    player.targetVelocity = bestDribbleDir.scale(dribbleSpeed);

    // Dribble touch to push ball ahead
    const toBall = ball.position.sub(player.position);
    if (toBall.lengthXY() > 1.2 && this.canAct(player)) {
      const impulse = this.actionSystem.executeDribbleTouch(
        player, ball, bestDribbleDir, pressure
      );
      this.ballPhysics.applyImpulse(ball, impulse);
      this.registerTouch(player, ball);
      this.setActionCooldown(player);
    }
  }

  private registerTouch(player: PlayerState, ball: BallState): void {
    ball.lastTouchedBy = player.id;
    ball.lastTouchedTeam = player.teamId;
  }

  private getDefenderPressure(player: PlayerState, opponents: PlayerState[]): number {
    let pressure = 0;
    for (const opp of opponents) {
      const dist = player.position.distanceToXY(opp.position);
      if (dist < 8) {
        pressure += (1 - dist / 8) * 0.5;
      }
    }
    return Math.min(1, pressure);
  }

  // ========================
  // GOALKEEPERS
  // ========================

  private updateGoalkeepers(dt: number): void {
    for (const player of this.state.players) {
      if (player.role !== PlayerRole.Goalkeeper) continue;

      const goalIdx = player.teamId === TeamId.Home ? 0 : 1;
      const goal = this.state.goals[goalIdx];
      const ball = this.state.ball;

      const ballToGoal = goal.center.sub(ball.position);
      const ballMovingToGoal = ball.velocity.dot(ballToGoal.normalize()) > 5;
      const shotDetected = ballMovingToGoal && ball.velocity.length() > 10;

      // Detect crosses: ball is aerial, moving laterally across the box area
      const inBoxArea = Math.abs(ball.position.y - goal.center.y) < 20
        && Math.abs(ball.position.x) < this.state.pitch.width / 2;
      const crossDetected = inBoxArea && ball.position.z > 1.5
        && Math.abs(ball.velocity.x) > 3 && ball.lastTouchedTeam !== player.teamId;

      // Detect through balls: ball on the ground moving toward goal with no carrier
      const noCarrier = !this.state.players.some(p => p.hasBall);
      const throughBallDetected = noCarrier && !shotDetected
        && ballMovingToGoal && ball.velocity.length() > 5
        && ball.position.z < 0.5 && ball.lastTouchedTeam !== player.teamId;

      // GK with ball: distribute with tactical awareness
      if (player.hasBall) {
        if (player.stanceTimer > 1.2) {
          const teammates = this.state.players.filter(
            p => p.teamId === player.teamId && p.role !== PlayerRole.Goalkeeper
          );
          const opps = this.state.players.filter(p => p.teamId !== player.teamId);
          const ai = player.teamId === TeamId.Home ? this.homeAI : this.awayAI;
          const atkGoal = player.teamId === TeamId.Home ? this.state.goals[1] : this.state.goals[0];
          const gkAttackDir = player.teamId === TeamId.Home ? 1 : -1;

          // Check: are opponents pressing high?
          const oppPressingHigh = opps.filter(
            p => p.role !== PlayerRole.Goalkeeper && Math.abs(p.position.y - goal.center.y) < 25
          ).length >= 3;

          // Check: is there a counter-attack opportunity (fast forward runner)?
          const counterTarget = teammates.find(
            p => (p.role === PlayerRole.Striker || p.role === PlayerRole.Winger)
              && p.currentSpeed > 4
              && (p.position.y - player.position.y) * gkAttackDir > 15
          );

          if (counterTarget && !oppPressingHigh) {
            // Quick throw to start counter-attack
            const dir = counterTarget.position.sub(player.position).normalize();
            const dist = counterTarget.position.distanceToXY(player.position);
            const power = Math.min(dist * 0.7, 18);
            ball.velocity.set(dir.x * power, dir.y * power, 1.0);
            ball.angularVelocity.set(0, 0, 0);
          } else if (!oppPressingHigh) {
            // Short distribution: roll to nearest CB or FB
            const shortTargets = teammates
              .filter(p => p.role === PlayerRole.CenterBack || p.role === PlayerRole.FullBack || p.role === PlayerRole.DefensiveMidfield)
              .filter(p => p.position.distanceToXY(player.position) < 25)
              .sort((a, b) => a.position.distanceToXY(player.position) - b.position.distanceToXY(player.position));
            const target = shortTargets[0];
            if (target) {
              const dir = target.position.sub(player.position).normalize();
              const dist = target.position.distanceToXY(player.position);
              const power = Math.min(dist * 0.8, 10);
              ball.velocity.set(dir.x * power, dir.y * power, 0.2); // ground pass (roll)
            }
          } else {
            // Opponents pressing: long kick to target man or space
            const passResult = ai.findBestPassTarget(player, teammates, opps, ball, atkGoal);
            if (passResult.target) {
              const dir = passResult.target.position.sub(player.position).normalize();
              const dist = passResult.target.position.distanceToXY(player.position);
              const power = Math.min(dist * 0.6, 28);
              const loft = 30 * Math.PI / 180;
              ball.velocity.set(dir.x * power * Math.cos(loft), dir.y * power * Math.cos(loft), power * Math.sin(loft));
            }
          }
          this.registerTouch(player, ball);
          this.lastPasserTeam = player.teamId;
          this.captureOffsideSnapshot(player.teamId);
          player.hasBall = false;
          this.telemetry.totalPasses++;
        }
        return;
      }

      // Compute actual danger level based on ball distance, speed, and direction
      const ballDist = player.position.distanceToXY(ball.position);
      const ballSpeed = ball.velocity.length();
      const ballToGoalDist = ball.position.distanceToXY(goal.center);
      let dangerLevel = 0;
      if (ballToGoalDist < 35) dangerLevel += (35 - ballToGoalDist) / 35 * 0.5;
      if (ballSpeed > 5 && ballMovingToGoal) dangerLevel += Math.min(ballSpeed / 30, 0.3);
      if (ball.lastTouchedTeam !== player.teamId) dangerLevel += 0.2;
      dangerLevel = Math.min(1, dangerLevel);

      const decision = this.gkSystem.decideAction(
        player, ball, goal, shotDetected, crossDetected, throughBallDetected
      );

      if (decision === GKDecision.Dive && shotDetected) {
        const diveResult = this.gkSystem.executeDive(player, ball, goal);
        if (diveResult.saveResult === 'catch') {
          ball.velocity.set(0, 0, 0);
          ball.angularVelocity.set(0, 0, 0);
          ball.position.copy(player.position);
          ball.position.z = 1.0;
          player.hasBall = true;
          player.stance = PlayerStance.GKReady;
          player.stanceTimer = 0;
          this.registerTouch(player, ball);
        } else if (diveResult.saveResult === 'parry') {
          const parryDir = this.gkSystem.getParryDirection(player, ball, goal);
          const parryImpulse = parryDir.scale(ball.velocity.length() * ball.mass * 0.4);
          this.ballPhysics.applyImpulse(ball, parryImpulse);
          this.registerTouch(player, ball);
        }
      } else if (decision === GKDecision.Claim) {
        const claimResult = this.gkSystem.executeClaim(player, ball);
        if (claimResult.result === 'catch') {
          ball.velocity.set(0, 0, 0);
          ball.angularVelocity.set(0, 0, 0);
          ball.position.copy(player.position);
          ball.position.z = 1.0;
          player.hasBall = true;
          player.stance = PlayerStance.GKReady;
          player.stanceTimer = 0;
          this.registerTouch(player, ball);
        } else if (claimResult.result === 'punch') {
          // Punch the ball away — high and wide
          const punchDir = new Vector3(
            (Math.random() - 0.5) * 0.8,
            goal.facing.y * 0.6,
            0.4
          ).normalize();
          const punchImpulse = punchDir.scale(ball.velocity.length() * ball.mass * 0.5);
          this.ballPhysics.applyImpulse(ball, punchImpulse);
          this.registerTouch(player, ball);
        }
      } else if (decision === GKDecision.Rush) {
        this.gkSystem.executeRush(player, ball, goal);
      } else {
        this.gkSystem.updatePositioning(player, ball, goal, dangerLevel, dt);
      }
    }
  }

  // ========================
  // TACKLE EXECUTION
  // ========================

  private attemptTackles(dt: number): void {
    const ball = this.state.ball;

    // Find ball carrier
    const carrier = this.state.players.find(p => p.hasBall);
    if (!carrier) return;

    // Find opponents near the ball carrier who could attempt a tackle
    for (const player of this.state.players) {
      if (player.teamId === carrier.teamId) continue;
      if (player.role === PlayerRole.Goalkeeper) continue;
      if (!this.canAct(player)) continue;
      if (player.stance === PlayerStance.Fallen || player.stance === PlayerStance.GettingUp) continue;
      if (player.stance === PlayerStance.SlideTackling || player.stance === PlayerStance.Tackling) continue;

      const distToCarrier = player.position.distanceToXY(carrier.position);

      // Standing tackle range
      if (distToCarrier < this.actionSystem.config.tackleReach + 0.3) {
        const result = this.actionSystem.executeStandingTackle(player, ball, carrier);
        this.telemetry.totalTackles++;

        if (result.isFoul) {
          this.telemetry.fouls++;
          // Award free kick to attacked team
          this.initiateSetPiece(SetPieceType.FreeKick, carrier.teamId, carrier.position.clone());
          return; // stop processing tackles this frame
        }

        if (result.success && result.ballImpulse) {
          this.ballPhysics.applyImpulse(ball, result.ballImpulse);
          this.registerTouch(player, ball);
        }

        this.setActionCooldown(player);
        return; // one tackle attempt per frame
      }

      // Sliding tackle: slightly further range, but only when sprinting toward carrier
      if (distToCarrier < this.actionSystem.config.slideTackleReach + 1.0
        && distToCarrier > this.actionSystem.config.tackleReach
        && player.currentSpeed > 5) {
        // Only attempt sliding tackles occasionally (1 in 8 chance per eligible frame)
        if (Math.random() > 0.12) continue;

        const slideDir = carrier.position.sub(player.position).normalize();
        const result = this.actionSystem.executeSlidingTackle(player, ball, slideDir);
        this.telemetry.totalTackles++;

        if (result.isFoul) {
          this.telemetry.fouls++;
          this.initiateSetPiece(SetPieceType.FreeKick, carrier.teamId, carrier.position.clone());
          return;
        }

        if (result.reached && result.ballImpulse) {
          this.ballPhysics.applyImpulse(ball, result.ballImpulse);
          carrier.hasBall = false;
          carrier.controlQuality = 0;
          this.registerTouch(player, ball);
        }

        this.setActionCooldown(player);
        return;
      }
    }
  }

  // ========================
  // BALL-PLAYER INTERACTIONS
  // ========================

  private updateBallPlayerInteractions(dt: number): void {
    const ball = this.state.ball;
    let closestPlayer: PlayerState | null = null;
    let closestDist = Infinity;

    // Find closest eligible player
    for (const player of this.state.players) {
      if (player.hasBall) continue;
      if (player.stance === PlayerStance.Fallen || player.stance === PlayerStance.GettingUp) continue;
      if (player.stance === PlayerStance.GKDiving || player.stance === PlayerStance.GKRecovering) continue;

      const dist = player.position.distanceToXY(ball.position);
      if (dist < closestDist && dist < 1.5 && ball.position.z < 2.5) {
        closestDist = dist;
        closestPlayer = player;
      }
    }

    if (closestPlayer) {
      const player = closestPlayer;

      // Offside check — if receiving from a teammate's pass
      if (this.isPlayerOffside(player, ball)) {
        // Offside! Award free kick to opposing team
        this.telemetry.offsides++;
        const opposingTeam = player.teamId === TeamId.Home ? TeamId.Away : TeamId.Home;
        this.initiateSetPiece(SetPieceType.FreeKick, opposingTeam, player.position.clone());
        this.lastPasserTeam = null;
        return;
      }

      const intendedDir = Vector3.fromAngleXY(player.facingAngle);
      const opponents = this.state.players.filter(p => p.teamId !== player.teamId);
      const pressure = this.getDefenderPressure(player, opponents);

      // Choose surface based on ball height
      let surface = ContactSurface.Instep;
      if (ball.position.z > 1.5) surface = ContactSurface.Head;
      else if (ball.position.z > 0.8) surface = ContactSurface.Chest;
      else if (ball.position.z > 0.4) surface = ContactSurface.Thigh;

      const result = this.contactSystem.processFirstTouch(
        player, ball, intendedDir, surface, pressure
      );

      ball.velocity.copy(result.newBallVelocity);
      ball.angularVelocity.copy(result.newBallSpin);
      this.registerTouch(player, ball);

      if (result.controlRetained) {
        // Release ball from any previous holder
        for (const p of this.state.players) {
          if (p.hasBall && p.id !== player.id) {
            p.hasBall = false;
            p.controlQuality = 0;
          }
        }
        player.hasBall = true;
        player.controlQuality = result.contactQuality;
      }

      player.balance = Math.max(0, player.balance - result.playerBalanceCost);
    }
  }

  // ========================
  // SET PIECES
  // ========================

  private initiateSetPiece(type: SetPieceType, team: TeamId, position: Vector3): void {
    this.setPiece = {
      type,
      team,
      position: position.clone(),
      timer: type === SetPieceType.Kickoff ? 0.8 : 1.2, // longer pause to allow repositioning
      executed: false,
    };

    // Stop ball
    this.state.ball.velocity.set(0, 0, 0);
    this.state.ball.angularVelocity.set(0, 0, 0);
    this.state.ball.position.copy(position);
    this.state.ball.position.z = this.state.ball.radius;

    // Release any ball holder
    for (const p of this.state.players) {
      p.hasBall = false;
      p.controlQuality = 0;
    }

    // Position players for set piece
    this.positionPlayersForSetPiece(type, team, position);
  }

  /** Move players into realistic positions for the upcoming set piece */
  private positionPlayersForSetPiece(type: SetPieceType, team: TeamId, ballPos: Vector3): void {
    const pitch = this.state.pitch;
    const halfW = pitch.width / 2;
    const halfL = pitch.length / 2;
    const attackDir = team === TeamId.Home ? 1 : -1;
    const teamPlayers = this.state.players.filter(p => p.teamId === team);
    const oppPlayers = this.state.players.filter(p => p.teamId !== team);

    switch (type) {
      case SetPieceType.Corner: {
        const attackGoal = attackDir > 0 ? this.state.goals[1] : this.state.goals[0];
        const goalY = attackGoal.center.y;
        const cornerSide = ballPos.x > 0 ? 1 : -1;
        const outfield = teamPlayers.filter(p => p.role !== PlayerRole.Goalkeeper);

        // Attacking positions for corner
        const attackPositions = [
          new Vector3(cornerSide * 2, goalY - attackDir * 2, 0),      // near post
          new Vector3(-cornerSide * 3, goalY - attackDir * 3, 0),     // far post
          new Vector3(0, goalY - attackDir * 5, 0),                   // penalty spot area
          new Vector3(cornerSide * 5, goalY - attackDir * 8, 0),     // edge of box runner
          new Vector3(-cornerSide * 5, goalY - attackDir * 8, 0),    // edge of box runner
          new Vector3(cornerSide * 3, goalY - attackDir * 12, 0),    // short corner option
          new Vector3(0, goalY - attackDir * 16, 0),                  // deep position
        ];
        // 2-3 players stay back for counter protection
        const stayBackPositions = [
          new Vector3(-cornerSide * 10, goalY - attackDir * 30, 0),
          new Vector3(cornerSide * 10, goalY - attackDir * 30, 0),
          new Vector3(0, goalY - attackDir * 40, 0),
        ];

        let atkIdx = 0, stayIdx = 0;
        for (const p of outfield) {
          if (p.role === PlayerRole.CenterBack || p.role === PlayerRole.DefensiveMidfield) {
            // Defenders stay back
            if (stayIdx < stayBackPositions.length) {
              p.tacticalPosition.copy(stayBackPositions[stayIdx]);
              p.position.copy(stayBackPositions[stayIdx++]);
            }
          } else {
            if (atkIdx < attackPositions.length) {
              p.tacticalPosition.copy(attackPositions[atkIdx]);
              p.position.copy(attackPositions[atkIdx++]);
            }
          }
        }

        // Defending team: zonal marking in the box
        const defGoalY = attackGoal.center.y;
        const zonalPositions = [
          new Vector3(-3, defGoalY - attackDir * 1, 0),  // near post zone
          new Vector3(-1, defGoalY - attackDir * 3, 0),
          new Vector3(1, defGoalY - attackDir * 3, 0),   // central zone
          new Vector3(3, defGoalY - attackDir * 3, 0),
          new Vector3(5, defGoalY - attackDir * 1, 0),   // far post zone
          new Vector3(0, defGoalY - attackDir * 6, 0),   // edge of 6-yard box
          new Vector3(-6, defGoalY - attackDir * 8, 0),  // edge of penalty area
          new Vector3(6, defGoalY - attackDir * 8, 0),
        ];
        let defIdx = 0;
        for (const p of oppPlayers) {
          if (p.role === PlayerRole.Goalkeeper) continue;
          if (defIdx < zonalPositions.length) {
            p.tacticalPosition.copy(zonalPositions[defIdx]);
            p.position.copy(zonalPositions[defIdx++]);
          }
        }
        break;
      }

      case SetPieceType.GoalKick: {
        const gkGoal = attackDir > 0 ? this.state.goals[0] : this.state.goals[1];
        const gkY = gkGoal.center.y;
        // Short goal kick setup: CBs split wide near 18-yard box
        const outfield = teamPlayers.filter(p => p.role !== PlayerRole.Goalkeeper);
        const shortPositions = [
          new Vector3(-12, gkY + attackDir * 14, 0),     // LCB wide
          new Vector3(12, gkY + attackDir * 14, 0),      // RCB wide
          new Vector3(-25, gkY + attackDir * 22, 0),     // LFB high & wide
          new Vector3(25, gkY + attackDir * 22, 0),      // RFB high & wide
          new Vector3(0, gkY + attackDir * 12, 0),       // DM drops between CBs
          new Vector3(-10, gkY + attackDir * 30, 0),     // LCM
          new Vector3(10, gkY + attackDir * 30, 0),      // RCM
          new Vector3(-20, gkY + attackDir * 38, 0),     // LW
          new Vector3(20, gkY + attackDir * 38, 0),      // RW
          new Vector3(0, gkY + attackDir * 40, 0),       // ST
        ];
        for (let i = 0; i < outfield.length && i < shortPositions.length; i++) {
          outfield[i].tacticalPosition.copy(shortPositions[i]);
          outfield[i].position.copy(shortPositions[i]);
        }
        break;
      }

      case SetPieceType.FreeKick: {
        const attackGoal = attackDir > 0 ? this.state.goals[1] : this.state.goals[0];
        const distToGoal = ballPos.distanceToXY(attackGoal.center);

        // Wall for defending team (9.15m from ball)
        if (distToGoal < 35) {
          const dirToGoal = attackGoal.center.sub(ballPos).normalize();
          const wallCenter = ballPos.add(dirToGoal.scale(9.15));
          const wallPerp = new Vector3(-dirToGoal.y, dirToGoal.x, 0);
          const numWallPlayers = distToGoal < 22 ? 5 : distToGoal < 28 ? 4 : 3;
          const spacing = 0.6;

          let wallIdx = 0;
          for (const p of oppPlayers) {
            if (p.role === PlayerRole.Goalkeeper) continue;
            if (wallIdx >= numWallPlayers) break;
            const offset = (wallIdx - (numWallPlayers - 1) / 2) * spacing;
            const wallPos = wallCenter.add(wallPerp.scale(offset));
            p.tacticalPosition.copy(wallPos);
            p.position.copy(wallPos);
            wallIdx++;
          }
        }
        break;
      }

      case SetPieceType.ThrowIn: {
        // Position 2-3 options near the thrower
        const outfield = teamPlayers.filter(p => p.role !== PlayerRole.Goalkeeper);
        const throwSide = Math.sign(ballPos.x);
        const nearPos = [
          ballPos.add(new Vector3(-throwSide * 3, attackDir * 3, 0)),   // short to feet
          ballPos.add(new Vector3(-throwSide * 2, attackDir * 10, 0)),  // down the line
          ballPos.add(new Vector3(-throwSide * 8, -attackDir * 3, 0)),  // back option
        ];
        // Move 3 nearest players to throw-in options
        const sorted = outfield
          .map(p => ({ p, d: p.position.distanceToXY(ballPos) }))
          .sort((a, b) => a.d - b.d);
        for (let i = 0; i < Math.min(3, sorted.length); i++) {
          sorted[i].p.tacticalPosition.copy(nearPos[i]);
        }
        break;
      }

      case SetPieceType.Kickoff: {
        // All players in own half — use resetFormationPositions
        this.resetFormationPositions();
        break;
      }
    }
  }

  private executeSetPiece(): void {
    this.setPiece.executed = true;
    const ball = this.state.ball;
    const team = this.setPiece.team;
    const attackDir = team === TeamId.Home ? 1 : -1;
    const teamPlayers = this.state.players.filter(p => p.teamId === team);
    const opponents = this.state.players.filter(p => p.teamId !== team);
    const attackingGoal = attackDir > 0 ? this.state.goals[1] : this.state.goals[0];

    switch (this.setPiece.type) {
      case SetPieceType.GoalKick: {
        // Decision: short build-up (65%) vs long kick (35%)
        const outfield = teamPlayers.filter(p => p.role !== PlayerRole.Goalkeeper);
        const useShort = Math.random() < 0.65;

        if (useShort) {
          // Find the nearest CB or FB who is in a safe position
          const safeTargets = outfield
            .filter(p => p.role === PlayerRole.CenterBack || p.role === PlayerRole.FullBack || p.role === PlayerRole.DefensiveMidfield)
            .sort((a, b) => a.position.distanceToXY(ball.position) - b.position.distanceToXY(ball.position));
          const target = safeTargets[0] || outfield[0];
          if (target) {
            const dir = target.position.sub(ball.position).normalize();
            const dist = target.position.distanceToXY(ball.position);
            const power = Math.min(dist * 0.8, 12); // gentle pass
            ball.velocity.set(dir.x * power, dir.y * power, 0.5);
          }
        } else {
          // Long goal kick targeting a striker or winger
          const longTargets = outfield
            .filter(p => p.role === PlayerRole.Striker || p.role === PlayerRole.Winger)
            .sort((a, b) => b.position.distanceToXY(ball.position) - a.position.distanceToXY(ball.position));
          const target = longTargets[0];
          const angle = 28 * Math.PI / 180;
          const power = 22 + Math.random() * 5;
          if (target) {
            const dir = target.position.sub(ball.position).normalize();
            ball.velocity.set(dir.x * power * Math.cos(angle), dir.y * power * Math.cos(angle), power * Math.sin(angle));
          } else {
            ball.velocity.set((Math.random() - 0.5) * 5, attackDir * power * Math.cos(angle), power * Math.sin(angle));
          }
        }
        ball.lastTouchedTeam = team;
        this.lastPasserTeam = team;
        this.captureOffsideSnapshot(team);
        this.telemetry.goalKicks++;
        break;
      }

      case SetPieceType.Corner: {
        // Corner delivery types: inswinger (50%), outswinger (25%), near post (15%), short (10%)
        const goalY = attackingGoal.center.y;
        const cornerSide = ball.position.x > 0 ? 1 : -1;
        const roll = Math.random();

        let targetX: number, targetY: number, power: number, loftAngle: number, spinZ: number;

        if (roll < 0.50) {
          // Inswinger — curves toward goal, 6-yard box area
          targetX = (Math.random() - 0.5) * 6;
          targetY = goalY - attackDir * (3 + Math.random() * 4);
          power = 20 + Math.random() * 4;
          loftAngle = 22 * Math.PI / 180;
          spinZ = cornerSide > 0 ? -10 : 10; // inswing
        } else if (roll < 0.75) {
          // Outswinger — curves away from goal, edge of 6-yard box
          targetX = -cornerSide * (2 + Math.random() * 4);
          targetY = goalY - attackDir * (5 + Math.random() * 5);
          power = 19 + Math.random() * 4;
          loftAngle = 25 * Math.PI / 180;
          spinZ = cornerSide > 0 ? 8 : -8; // outswing
        } else if (roll < 0.90) {
          // Near post — driven, low, fast to near post
          targetX = cornerSide * 2;
          targetY = goalY - attackDir * 2;
          power = 24 + Math.random() * 3;
          loftAngle = 12 * Math.PI / 180;
          spinZ = 0;
        } else {
          // Short corner — to nearby teammate
          const shortTarget = teamPlayers
            .filter(p => p.role !== PlayerRole.Goalkeeper && p.position.distanceToXY(ball.position) < 15)
            .sort((a, b) => a.position.distanceToXY(ball.position) - b.position.distanceToXY(ball.position))[0];
          if (shortTarget) {
            const dir = shortTarget.position.sub(ball.position).normalize();
            ball.velocity.set(dir.x * 10, dir.y * 10, 0.5);
            ball.angularVelocity.set(0, 0, 0);
          } else {
            // Fallback to inswinger
            targetX = 0;
            targetY = goalY - attackDir * 5;
            power = 20;
            loftAngle = 22 * Math.PI / 180;
            spinZ = cornerSide > 0 ? -10 : 10;
          }
          ball.lastTouchedTeam = team;
          this.lastPasserTeam = team;
          this.telemetry.corners++;
          break;
        }

        const dir = new Vector3(targetX - ball.position.x, targetY - ball.position.y, 0).normalize();
        ball.velocity.set(
          dir.x * power * Math.cos(loftAngle),
          dir.y * power * Math.cos(loftAngle),
          power * Math.sin(loftAngle)
        );
        ball.angularVelocity.set(0, 0, spinZ);
        ball.lastTouchedTeam = team;
        this.lastPasserTeam = team;
        this.telemetry.corners++;
        break;
      }

      case SetPieceType.ThrowIn: {
        // Find 3 options: short to feet, down the line, back option
        const outfield = teamPlayers.filter(p => p.role !== PlayerRole.Goalkeeper);
        const throwSide = Math.sign(ball.position.x);

        // Sort candidates by distance, excluding too close (<2m) and too far (>25m)
        const candidates = outfield
          .filter(p => {
            const d = p.position.distanceToXY(ball.position);
            return d > 2 && d < 25;
          })
          .sort((a, b) => a.position.distanceToXY(ball.position) - b.position.distanceToXY(ball.position));

        if (candidates.length > 0) {
          // Check if any candidate is making a run forward
          const forwardRunner = candidates.find(p => p.currentSpeed > 3 && (p.position.y - ball.position.y) * attackDir > 0);
          // Prefer open player (lowest pressure)
          let bestTarget = candidates[0];
          let bestScore = -Infinity;
          for (const c of candidates.slice(0, 5)) {
            const pressure = this.getDefenderPressure(c, opponents);
            const forwardness = (c.position.y - ball.position.y) * attackDir;
            const score = (1 - pressure) * 10 + forwardness * 0.3 - c.position.distanceToXY(ball.position) * 0.2;
            if (score > bestScore) {
              bestScore = score;
              bestTarget = c;
            }
          }

          const target = forwardRunner || bestTarget;
          const dir = target.position.sub(ball.position);
          const dist = dir.lengthXY();
          const normDir = dir.normalize();
          const power = Math.min(dist * 1.2, 14);
          // Throw-ins cannot have spin, must come from behind the head with both hands
          ball.velocity.set(normDir.x * power, normDir.y * power, Math.max(1.5, dist * 0.15));
          ball.angularVelocity.set(0, 0, 0); // no spin on throw-ins
        }
        ball.lastTouchedTeam = team;
        // No offside from throw-ins (handled in offside check)
        this.telemetry.throwIns++;
        break;
      }

      case SetPieceType.Kickoff: {
        // Short pass backward to nearest midfielder
        const outfield = teamPlayers.filter(p => p.role !== PlayerRole.Goalkeeper);
        // Find nearest CM or DM behind the ball
        const midfielders = outfield
          .filter(p => p.role === PlayerRole.CentralMidfield || p.role === PlayerRole.DefensiveMidfield)
          .sort((a, b) => a.position.distanceToXY(ball.position) - b.position.distanceToXY(ball.position));
        const target = midfielders[0] || outfield[0];
        if (target) {
          const dir = target.position.sub(ball.position).normalize();
          ball.velocity.set(dir.x * 5, dir.y * 5, 0);
        } else {
          ball.velocity.set(0, -attackDir * 4, 0); // safe backward pass
        }
        ball.lastTouchedTeam = team;
        this.lastPasserTeam = team;
        this.captureOffsideSnapshot(team);
        break;
      }

      case SetPieceType.FreeKick: {
        const distToGoal = ball.position.distanceToXY(attackingGoal.center);
        const angleToGoal = Math.abs(Math.atan2(
          attackingGoal.center.x - ball.position.x,
          (attackingGoal.center.y - ball.position.y) * attackDir
        ));

        if (distToGoal < 30 && angleToGoal < 0.8 && Math.random() < 0.45) {
          // Direct free kick shot — aim for top corners, curl over/around wall
          const side = Math.random() > 0.5 ? 1 : -1;
          const targetX = side * (attackingGoal.width / 2 - 0.5);
          const targetZ = randomRange(1.5, attackingGoal.crossbarHeight - 0.3);
          const dir = new Vector3(
            targetX - ball.position.x,
            attackingGoal.center.y - ball.position.y,
            targetZ
          ).normalize();
          const power = 26 + Math.random() * 4;
          ball.velocity.set(dir.x * power, dir.y * power, dir.z * power);
          // Curve — skilled free kick takers bend it around the wall
          ball.angularVelocity.set(0, -4, side * 12);
        } else if (distToGoal < 35) {
          // Delivery into box — like a corner but from wider angle
          const targetX = (Math.random() - 0.5) * 12;
          const targetY = attackingGoal.center.y - attackDir * (5 + Math.random() * 8);
          const dir = new Vector3(targetX - ball.position.x, targetY - ball.position.y, 0).normalize();
          const power = 18 + Math.random() * 4;
          const loft = 25 * Math.PI / 180;
          ball.velocity.set(dir.x * power * Math.cos(loft), dir.y * power * Math.cos(loft), power * Math.sin(loft));
          ball.angularVelocity.set(0, 0, (Math.random() - 0.5) * 8);
        } else {
          // Long-range: pass to best available teammate
          const ai = team === TeamId.Home ? this.homeAI : this.awayAI;
          const outfield = teamPlayers.filter(p => p.role !== PlayerRole.Goalkeeper);
          const passResult = ai.findBestPassTarget(
            outfield[0] || teamPlayers[0], outfield, opponents, ball, attackingGoal
          );
          if (passResult.target) {
            const dir = passResult.target.position.sub(ball.position).normalize();
            const dist = passResult.target.position.distanceToXY(ball.position);
            const power = Math.min(dist * 0.9, 20);
            ball.velocity.set(dir.x * power, dir.y * power, dist > 20 ? 3 : 0.5);
          }
        }
        ball.lastTouchedTeam = team;
        this.lastPasserTeam = team;
        this.captureOffsideSnapshot(team);
        break;
      }
    }

    this.setPiece.type = SetPieceType.None;
  }

  // ========================
  // BOUNDARY AND GOAL CHECKS
  // ========================

  private checkGoals(): void {
    const ball = this.state.ball;
    for (let i = 0; i < 2; i++) {
      const goal = this.state.goals[i];
      const halfW = goal.width / 2;

      const crossedLine = (i === 0 && ball.position.y < goal.center.y) ||
        (i === 1 && ball.position.y > goal.center.y);

      if (crossedLine &&
        Math.abs(ball.position.x) < halfW &&
        ball.position.z < goal.crossbarHeight) {
        const scoringTeam = i === 0 ? 1 : 0;
        this.state.score[scoringTeam]++;

        this.telemetry.goals.push({
          team: scoringTeam as TeamId,
          time: this.state.elapsedTime,
          scorer: ball.lastTouchedBy || -1,
        });

        this.resetAfterGoal(scoringTeam as TeamId);
        break;
      }
    }
  }

  private resetAfterGoal(scoringTeam: TeamId): void {
    this.resetFormationPositions();
    // Conceding team kicks off (opposite of scoring team)
    const kickoffTeam = scoringTeam === TeamId.Home ? TeamId.Away : TeamId.Home;
    this.initiateSetPiece(SetPieceType.Kickoff, kickoffTeam, new Vector3(0, 0, this.state.ball.radius));
    this.setPiece.timer = 1.0; // longer pause after goal
  }

  private resetFormationPositions(): void {
    const homeFormation = create442Formation();
    const awayFormation = create433Formation();
    let homeIdx = 0, awayIdx = 0;

    for (const player of this.state.players) {
      const attackDir = player.teamId === TeamId.Home ? 1 : -1;
      const formation = player.teamId === TeamId.Home ? homeFormation : awayFormation;
      const idx = player.teamId === TeamId.Home ? homeIdx++ : awayIdx++;
      if (idx < formation.length) {
        const slot = formation[idx];
        player.position.set(
          slot.basePosition.x * this.state.pitch.width,
          (slot.basePosition.y - 0.5) * this.state.pitch.length * attackDir,
          0
        );
        player.velocity.set(0, 0, 0);
        player.currentSpeed = 0;
        player.hasBall = false;
        player.controlQuality = 0;
        player.stance = PlayerStance.Idle;
        player.stanceTimer = 0;
      }
    }
  }

  private checkBoundaries(): void {
    const ball = this.state.ball;
    const halfW = this.state.pitch.width / 2;
    const halfL = this.state.pitch.length / 2;

    // Touchline (sideline) → Throw-in
    if (Math.abs(ball.position.x) > halfW + 0.5) {
      const throwInTeam = ball.lastTouchedTeam === TeamId.Home ? TeamId.Away : TeamId.Home;
      const throwPos = new Vector3(
        Math.sign(ball.position.x) * halfW,
        ball.position.y,
        0
      );
      this.initiateSetPiece(SetPieceType.ThrowIn, throwInTeam, throwPos);
      return;
    }

    // Goal line → Goal kick or Corner
    if (Math.abs(ball.position.y) > halfL + 1) {
      const goalSide = ball.position.y > 0 ? 1 : -1; // which goal line
      const defendingTeam = goalSide > 0 ? TeamId.Away : TeamId.Home;
      const attackingTeam = goalSide > 0 ? TeamId.Home : TeamId.Away;

      if (ball.lastTouchedTeam === attackingTeam) {
        // Attacking team touched last → Goal kick for defending team
        const gkPos = new Vector3(
          (Math.random() > 0.5 ? 1 : -1) * 8,
          goalSide * (halfL - 5.5),
          0
        );
        this.initiateSetPiece(SetPieceType.GoalKick, defendingTeam, gkPos);
      } else {
        // Defending team touched last → Corner for attacking team
        const cornerX = ball.position.x > 0 ? halfW : -halfW;
        const cornerPos = new Vector3(cornerX, goalSide * halfL, 0);
        this.initiateSetPiece(SetPieceType.Corner, attackingTeam, cornerPos);
      }
    }
  }

  private constrainPlayersToPitch(): void {
    const halfW = this.state.pitch.width / 2 + 3; // allow run slightly off
    const halfL = this.state.pitch.length / 2 + 3;
    for (const player of this.state.players) {
      player.position.x = Math.max(-halfW, Math.min(halfW, player.position.x));
      player.position.y = Math.max(-halfL, Math.min(halfL, player.position.y));
    }
  }

  // ========================
  // UTILITY
  // ========================

  private canAct(player: PlayerState): boolean {
    return (this.actionCooldowns.get(player.id) || 0) <= 0;
  }

  private setActionCooldown(player: PlayerState): void {
    this.actionCooldowns.set(player.id, this.actionSystem.config.actionCooldown);
  }

  private updateActionCooldowns(player: PlayerState, dt: number): void {
    const current = this.actionCooldowns.get(player.id) || 0;
    if (current > 0) {
      this.actionCooldowns.set(player.id, current - dt);
    }
  }

  // ========================
  // OFFSIDE DETECTION
  // ========================

  /**
   * Capture positions at the moment a pass is made, for correct offside judgment.
   */
  private captureOffsideSnapshot(passingTeam: TeamId): void {
    const defenderYs = new Map<TeamId, number[]>();
    for (const teamId of [TeamId.Home, TeamId.Away]) {
      const opponents = this.state.players.filter(p => p.teamId === teamId);
      const attackDir = teamId === TeamId.Home ? 1 : -1;
      // Store raw Y positions (not transformed) for each team
      defenderYs.set(teamId, opponents.map(p => p.position.y));
    }
    this.offsideSnapshot = {
      ballY: this.state.ball.position.y,
      defenderYs,
    };
  }

  /**
   * Check if a player is in an offside position when receiving the ball.
   * Uses the snapshot of positions captured at the moment the pass was played.
   */
  private isPlayerOffside(
    receiver: PlayerState,
    ball: BallState,
  ): boolean {
    // Not offside from throw-ins, goal kicks, corners
    if (this.setPiece.type !== SetPieceType.None) return false;

    // Only check if the ball was last played by the receiver's own team
    if (ball.lastTouchedTeam !== receiver.teamId) return false;
    if (this.lastPasserTeam !== receiver.teamId) return false;
    if (!this.offsideSnapshot) return false;

    // GKs can't be offside
    if (receiver.role === PlayerRole.Goalkeeper) return false;

    const attackDir = receiver.teamId === TeamId.Home ? 1 : -1;

    // Use snapshot positions (at moment of pass) for offside judgment
    const receiverProgressAtPass = receiver.position.y * attackDir; // approximate: receiver moves during flight
    // For a more accurate check, we'd need to snapshot receiver positions too,
    // but using current position is the standard approximation

    // Must be in opponent's half at time of pass
    if (receiverProgressAtPass <= 0) return false;

    // Find second-last defender from snapshot
    const opposingTeam = receiver.teamId === TeamId.Home ? TeamId.Away : TeamId.Home;
    const defYs = this.offsideSnapshot.defenderYs.get(opposingTeam);
    if (!defYs || defYs.length < 2) return false;

    const defProgressSorted = defYs
      .map(y => y * attackDir)
      .sort((a, b) => b - a);

    const secondLastDefenderProgress = defProgressSorted.length >= 2
      ? defProgressSorted[1]
      : defProgressSorted[0];

    // Ball position at moment of pass
    const ballProgressAtPass = this.offsideSnapshot.ballY * attackDir;

    // Offside: receiver ahead of both second-last defender and ball at moment of pass
    return receiverProgressAtPass > secondLastDefenderProgress + 0.3 && receiverProgressAtPass > ballProgressAtPass;
  }
}
