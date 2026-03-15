// ============================================================
// Team AI System — Tactical intelligence layer (v2)
//
// Major improvements:
// - Multiple formations (4-4-2, 4-3-3, 3-5-2)
// - Support runs and overlapping movement
// - Coordinated pressing (nearest 2-3 players)
// - Defensive marking assignments
// - Build-up play awareness
// - Attack/defense transition timing
// - Contextual position adjustments (ball zone)
// - Counter-attack detection
// ============================================================

import { Vector3, clamp, lerp, angleDiff } from '../utils/math.js';
import { PlayerState, BallState, TeamId, PlayerRole, MatchState, GoalFrame, PlayerStance } from '../core/FootballWorld.js';

export interface FormationSlot {
  role: PlayerRole;
  basePosition: Vector3;  // normalized: x in [-0.5, 0.5], y in [0, 1]
  attackOffset: Vector3;
  defenseOffset: Vector3;
}

export interface TacticalConfig {
  compactnessDefense: number;
  compactnessAttack: number;
  lineHeight: number;
  pressIntensity: number;

  supportAngleMin: number;
  supportDistanceIdeal: number;
  supportDistanceMax: number;
  runningLaneWidth: number;

  markingDistance: number;
  coverDistance: number;
  pressTriggerDistance: number;
  pressSecondPlayerDist: number;    // how far the cover presser stays
  dropLineSpeed: number;

  transitionAttackSpeed: number;
  transitionDefenseSpeed: number;
  counterAttackThreshold: number;

  passHoldTime: number;
  dribblePreference: number;
  shotDistanceThreshold: number;

  // Support run parameters
  overlapRunChance: number;         // prob of fullback making overlap
  supportRunDistance: number;        // how far ahead to run
  thirdManRunChance: number;

  // Ball zone influence
  ballZoneShiftX: number;           // lateral shift factor toward ball
  ballZoneShiftY: number;           // vertical shift factor toward ball
}

export const DEFAULT_TACTICAL_CONFIG: TacticalConfig = {
  compactnessDefense: 0.7,
  compactnessAttack: 0.5,
  lineHeight: 0.45,
  pressIntensity: 0.6,

  supportAngleMin: 0.5,
  supportDistanceIdeal: 12,
  supportDistanceMax: 25,
  runningLaneWidth: 5,

  markingDistance: 2.0,
  coverDistance: 5.0,
  pressTriggerDistance: 10.0,
  pressSecondPlayerDist: 15.0,
  dropLineSpeed: 3.0,

  transitionAttackSpeed: 5.0,
  transitionDefenseSpeed: 8.0,
  counterAttackThreshold: 15,

  passHoldTime: 0.8,
  dribblePreference: 0.3,
  shotDistanceThreshold: 25,

  overlapRunChance: 0.3,
  supportRunDistance: 8,
  thirdManRunChance: 0.2,

  ballZoneShiftX: 0.20,
  ballZoneShiftY: 0.12,
};

// ==========================
// FORMATIONS
// ==========================

export function create442Formation(): FormationSlot[] {
  return [
    { role: PlayerRole.Goalkeeper, basePosition: new Vector3(0, 0.05, 0), attackOffset: new Vector3(0, 0.02, 0), defenseOffset: new Vector3(0, 0, 0) },
    { role: PlayerRole.FullBack, basePosition: new Vector3(-0.35, 0.25, 0), attackOffset: new Vector3(-0.05, 0.12, 0), defenseOffset: new Vector3(0.05, -0.05, 0) },
    { role: PlayerRole.CenterBack, basePosition: new Vector3(-0.1, 0.22, 0), attackOffset: new Vector3(0, 0.05, 0), defenseOffset: new Vector3(0, -0.03, 0) },
    { role: PlayerRole.CenterBack, basePosition: new Vector3(0.1, 0.22, 0), attackOffset: new Vector3(0, 0.05, 0), defenseOffset: new Vector3(0, -0.03, 0) },
    { role: PlayerRole.FullBack, basePosition: new Vector3(0.35, 0.25, 0), attackOffset: new Vector3(0.05, 0.12, 0), defenseOffset: new Vector3(-0.05, -0.05, 0) },
    { role: PlayerRole.CentralMidfield, basePosition: new Vector3(-0.2, 0.45, 0), attackOffset: new Vector3(-0.05, 0.08, 0), defenseOffset: new Vector3(0.03, -0.08, 0) },
    { role: PlayerRole.CentralMidfield, basePosition: new Vector3(0.2, 0.45, 0), attackOffset: new Vector3(0.05, 0.08, 0), defenseOffset: new Vector3(-0.03, -0.08, 0) },
    { role: PlayerRole.Winger, basePosition: new Vector3(-0.40, 0.55, 0), attackOffset: new Vector3(-0.05, 0.10, 0), defenseOffset: new Vector3(0.05, -0.15, 0) },
    { role: PlayerRole.Winger, basePosition: new Vector3(0.40, 0.55, 0), attackOffset: new Vector3(0.05, 0.10, 0), defenseOffset: new Vector3(-0.05, -0.15, 0) },
    { role: PlayerRole.Striker, basePosition: new Vector3(-0.08, 0.75, 0), attackOffset: new Vector3(-0.05, 0.08, 0), defenseOffset: new Vector3(0.03, -0.20, 0) },
    { role: PlayerRole.Striker, basePosition: new Vector3(0.08, 0.75, 0), attackOffset: new Vector3(0.05, 0.08, 0), defenseOffset: new Vector3(-0.03, -0.20, 0) },
  ];
}

export function create433Formation(): FormationSlot[] {
  return [
    { role: PlayerRole.Goalkeeper, basePosition: new Vector3(0, 0.05, 0), attackOffset: new Vector3(0, 0.02, 0), defenseOffset: new Vector3(0, 0, 0) },
    { role: PlayerRole.FullBack, basePosition: new Vector3(-0.35, 0.25, 0), attackOffset: new Vector3(-0.05, 0.15, 0), defenseOffset: new Vector3(0.05, -0.05, 0) },
    { role: PlayerRole.CenterBack, basePosition: new Vector3(-0.1, 0.22, 0), attackOffset: new Vector3(0, 0.04, 0), defenseOffset: new Vector3(0, -0.03, 0) },
    { role: PlayerRole.CenterBack, basePosition: new Vector3(0.1, 0.22, 0), attackOffset: new Vector3(0, 0.04, 0), defenseOffset: new Vector3(0, -0.03, 0) },
    { role: PlayerRole.FullBack, basePosition: new Vector3(0.35, 0.25, 0), attackOffset: new Vector3(0.05, 0.15, 0), defenseOffset: new Vector3(-0.05, -0.05, 0) },
    // 3 midfielders: DM, CM, CM
    { role: PlayerRole.DefensiveMidfield, basePosition: new Vector3(0, 0.38, 0), attackOffset: new Vector3(0, 0.05, 0), defenseOffset: new Vector3(0, -0.05, 0) },
    { role: PlayerRole.CentralMidfield, basePosition: new Vector3(-0.18, 0.48, 0), attackOffset: new Vector3(-0.05, 0.10, 0), defenseOffset: new Vector3(0.03, -0.08, 0) },
    { role: PlayerRole.CentralMidfield, basePosition: new Vector3(0.18, 0.48, 0), attackOffset: new Vector3(0.05, 0.10, 0), defenseOffset: new Vector3(-0.03, -0.08, 0) },
    // 3 forwards: LW, ST, RW
    { role: PlayerRole.Winger, basePosition: new Vector3(-0.35, 0.72, 0), attackOffset: new Vector3(-0.05, 0.08, 0), defenseOffset: new Vector3(0.08, -0.22, 0) },
    { role: PlayerRole.Striker, basePosition: new Vector3(0, 0.78, 0), attackOffset: new Vector3(0, 0.06, 0), defenseOffset: new Vector3(0, -0.18, 0) },
    { role: PlayerRole.Winger, basePosition: new Vector3(0.35, 0.72, 0), attackOffset: new Vector3(0.05, 0.08, 0), defenseOffset: new Vector3(-0.08, -0.22, 0) },
  ];
}

export function create352Formation(): FormationSlot[] {
  return [
    { role: PlayerRole.Goalkeeper, basePosition: new Vector3(0, 0.05, 0), attackOffset: new Vector3(0, 0.02, 0), defenseOffset: new Vector3(0, 0, 0) },
    // 3 CBs
    { role: PlayerRole.CenterBack, basePosition: new Vector3(-0.2, 0.20, 0), attackOffset: new Vector3(-0.02, 0.05, 0), defenseOffset: new Vector3(0.02, -0.03, 0) },
    { role: PlayerRole.CenterBack, basePosition: new Vector3(0, 0.18, 0), attackOffset: new Vector3(0, 0.04, 0), defenseOffset: new Vector3(0, -0.03, 0) },
    { role: PlayerRole.CenterBack, basePosition: new Vector3(0.2, 0.20, 0), attackOffset: new Vector3(0.02, 0.05, 0), defenseOffset: new Vector3(-0.02, -0.03, 0) },
    // 5 midfield: LWB, CM, DM, CM, RWB
    { role: PlayerRole.FullBack, basePosition: new Vector3(-0.42, 0.42, 0), attackOffset: new Vector3(-0.04, 0.18, 0), defenseOffset: new Vector3(0.05, -0.12, 0) },
    { role: PlayerRole.CentralMidfield, basePosition: new Vector3(-0.15, 0.45, 0), attackOffset: new Vector3(-0.03, 0.10, 0), defenseOffset: new Vector3(0.02, -0.08, 0) },
    { role: PlayerRole.DefensiveMidfield, basePosition: new Vector3(0, 0.38, 0), attackOffset: new Vector3(0, 0.05, 0), defenseOffset: new Vector3(0, -0.05, 0) },
    { role: PlayerRole.CentralMidfield, basePosition: new Vector3(0.15, 0.45, 0), attackOffset: new Vector3(0.03, 0.10, 0), defenseOffset: new Vector3(-0.02, -0.08, 0) },
    { role: PlayerRole.FullBack, basePosition: new Vector3(0.42, 0.42, 0), attackOffset: new Vector3(0.04, 0.18, 0), defenseOffset: new Vector3(-0.05, -0.12, 0) },
    // 2 strikers
    { role: PlayerRole.Striker, basePosition: new Vector3(-0.10, 0.75, 0), attackOffset: new Vector3(-0.05, 0.08, 0), defenseOffset: new Vector3(0.03, -0.20, 0) },
    { role: PlayerRole.Striker, basePosition: new Vector3(0.10, 0.75, 0), attackOffset: new Vector3(0.05, 0.08, 0), defenseOffset: new Vector3(-0.03, -0.20, 0) },
  ];
}

// ==========================
// TEAM AI SYSTEM
// ==========================

/** Which third of the pitch the ball is in */
enum BallZone {
  DefensiveThird,
  MiddleThird,
  AttackingThird,
}

export class TeamAISystem {
  public config: TacticalConfig;
  private formation: FormationSlot[];
  private transitionTimer: number = 0;
  private lastPossession: boolean = false;

  constructor(
    formation: FormationSlot[],
    config: Partial<TacticalConfig> = {},
  ) {
    this.config = { ...DEFAULT_TACTICAL_CONFIG, ...config };
    this.formation = formation;
  }

  setFormation(formation: FormationSlot[]): void {
    this.formation = formation;
  }

  formationToWorld(
    normalizedPos: Vector3,
    pitch: { length: number; width: number },
    teamId: TeamId,
    attackingDirection: number,
  ): Vector3 {
    const worldX = normalizedPos.x * pitch.width;
    const worldY = (normalizedPos.y - 0.5) * pitch.length * attackingDirection;
    return new Vector3(worldX, worldY, 0);
  }

  /** Get which zone the ball is in relative to this team */
  private getBallZone(
    ball: BallState,
    pitch: { length: number; width: number },
    attackDir: number,
  ): BallZone {
    const ballProgress = (ball.position.y * attackDir) / (pitch.length / 2);
    if (ballProgress < -0.33) return BallZone.DefensiveThird;
    if (ballProgress > 0.33) return BallZone.AttackingThird;
    return BallZone.MiddleThird;
  }

  /** Calculate tactical positions for all players on a team */
  calculatePositions(
    teamPlayers: PlayerState[],
    ball: BallState,
    matchState: MatchState,
    teamId: TeamId,
    hasPossession: boolean,
  ): void {
    const attackDir = teamId === TeamId.Home ? 1 : -1;
    const pitch = matchState.pitch;
    const ballZone = this.getBallZone(ball, pitch, attackDir);
    const opponents = matchState.players.filter(p => p.teamId !== teamId);

    // Track transition state
    if (hasPossession !== this.lastPossession) {
      this.transitionTimer = 0;
      this.lastPossession = hasPossession;
    }
    this.transitionTimer += 1 / 15; // called at AI tick rate

    // Counter-attack detection — push the team higher if there's space
    const isCounter = hasPossession && this.isCounterAttackOpportunity(
      teamPlayers, opponents, ball, attackDir, pitch
    );

    // Transition blend: how much we've shifted to new phase
    const transitionSpeed = hasPossession
      ? this.config.transitionAttackSpeed
      : this.config.transitionDefenseSpeed;
    const transitionBlend = clamp(this.transitionTimer * transitionSpeed, 0, 1);

    // Ball influence on shape
    const ballNormX = ball.position.x / (pitch.width / 2);
    const ballNormY = (ball.position.y / (pitch.length / 2)) * attackDir;

    // ---- Defensive Line Coordination ----
    // Compute a unified defensive line Y for CBs and FBs (they move as a unit)
    let defLineY = 0;
    let defLineCount = 0;
    for (let i = 0; i < teamPlayers.length && i < this.formation.length; i++) {
      const slot = this.formation[i];
      if (slot.role === PlayerRole.CenterBack || slot.role === PlayerRole.FullBack) {
        const attackPos = slot.basePosition.add(slot.attackOffset);
        const defPos = slot.basePosition.add(slot.defenseOffset);
        const blended = hasPossession
          ? defPos.lerp(attackPos, transitionBlend)
          : attackPos.lerp(defPos, transitionBlend);
        defLineY += blended.y;
        defLineCount++;
      }
    }
    if (defLineCount > 0) {
      defLineY /= defLineCount;
      // Shift defensive line based on ball zone
      defLineY += ballNormY * this.config.ballZoneShiftY;
    }

    // ---- Midfield Line Coordination ----
    let midLineY = 0;
    let midLineCount = 0;
    for (let i = 0; i < teamPlayers.length && i < this.formation.length; i++) {
      const slot = this.formation[i];
      if (slot.role === PlayerRole.CentralMidfield || slot.role === PlayerRole.DefensiveMidfield) {
        const attackPos = slot.basePosition.add(slot.attackOffset);
        const defPos = slot.basePosition.add(slot.defenseOffset);
        const blended = hasPossession
          ? defPos.lerp(attackPos, transitionBlend)
          : attackPos.lerp(defPos, transitionBlend);
        midLineY += blended.y;
        midLineCount++;
      }
    }
    if (midLineCount > 0) {
      midLineY /= midLineCount;
      midLineY += ballNormY * this.config.ballZoneShiftY;
    }

    for (let i = 0; i < teamPlayers.length && i < this.formation.length; i++) {
      const player = teamPlayers[i];
      const slot = this.formation[i];

      if (player.role === PlayerRole.Goalkeeper) continue;

      // Base position with attack/defense blend via transition
      let pos = slot.basePosition.clone();
      const attackPos = slot.basePosition.add(slot.attackOffset);
      const defensePos = slot.basePosition.add(slot.defenseOffset);

      if (hasPossession) {
        pos = defensePos.lerp(attackPos, transitionBlend);
      } else {
        pos = attackPos.lerp(defensePos, transitionBlend);
      }

      // Ball zone influence — shift shape toward ball
      pos.x += ballNormX * this.config.ballZoneShiftX;
      pos.y += ballNormY * this.config.ballZoneShiftY;

      // Compactness — pull toward ball
      const compactness = hasPossession
        ? this.config.compactnessAttack
        : this.config.compactnessDefense;

      // Only midfielders and attackers compress laterally
      if (slot.role !== PlayerRole.CenterBack && slot.role !== PlayerRole.Goalkeeper) {
        pos.x += (ballNormX - pos.x) * compactness * 0.12;
      }

      // Vertical compactness
      pos.y += (ballNormY * 0.5 - pos.y) * compactness * 0.06;

      // ---- Enforce coordinated defensive line ----
      if (slot.role === PlayerRole.CenterBack || slot.role === PlayerRole.FullBack) {
        // Snap Y to the coordinated defensive line, keep individual X spread
        pos.y = defLineY + (pos.y - defLineY) * 0.15;
      }

      // ---- Enforce coordinated midfield line ----
      if (slot.role === PlayerRole.CentralMidfield || slot.role === PlayerRole.DefensiveMidfield) {
        pos.y = midLineY + (pos.y - midLineY) * 0.2;
      }

      // Counter-attack: push attackers and wide players higher when space detected
      if (isCounter) {
        if (slot.role === PlayerRole.Striker || slot.role === PlayerRole.Winger
          || slot.role === PlayerRole.AttackingMidfield) {
          pos.y += 0.10; // push forward aggressively
        }
        if (slot.role === PlayerRole.CentralMidfield) {
          pos.y += 0.05; // midfield pushes up too
        }
      }

      // Support run adjustments for players in possession
      if (hasPossession) {
        this.applySupportRunModifiers(player, slot, ball, pos, teamPlayers, attackDir, pitch);
      }

      // Convert to world
      const worldPos = this.formationToWorld(pos, pitch, teamId, attackDir);

      // Clamp to pitch
      worldPos.x = clamp(worldPos.x, -pitch.width / 2 + 2, pitch.width / 2 - 2);
      worldPos.y = clamp(worldPos.y, -pitch.length / 2 + 3, pitch.length / 2 - 3);

      player.tacticalPosition.copy(worldPos);
    }
  }

  /** Apply support run modifications for attacking players */
  private applySupportRunModifiers(
    player: PlayerState,
    slot: FormationSlot,
    ball: BallState,
    pos: Vector3,
    teammates: PlayerState[],
    attackDir: number,
    pitch: { length: number; width: number },
  ): void {
    // Fullbacks: overlap run if on same side as ball
    if (slot.role === PlayerRole.FullBack) {
      const ballSide = ball.position.x > 0 ? 1 : -1;
      const playerSide = slot.basePosition.x > 0 ? 1 : -1;
      if (ballSide === playerSide) {
        // Push forward for overlap
        pos.y += this.config.overlapRunChance * 0.12;
      }
    }

    // Wingers: cut inside or stretch wide based on ball position
    if (slot.role === PlayerRole.Winger) {
      const ballNormX = ball.position.x / (pitch.width / 2);
      const wingerSide = slot.basePosition.x > 0 ? 1 : -1;
      // If ball is on opposite side, winger tucks in (create triangle)
      if (wingerSide * ballNormX < -0.2) {
        pos.x *= 0.6; // tuck toward center
        pos.y += 0.05; // push slightly forward
      }
    }

    // Strikers: one drops deep, other stretches
    if (slot.role === PlayerRole.Striker) {
      const ballProgress = ball.position.y * attackDir / (pitch.length / 2);
      if (ballProgress < 0.2 && slot.basePosition.x < 0) {
        // One striker drops to link play
        pos.y -= 0.10;
      }
    }

    // Midfielders: stagger positions to create passing triangles
    if (slot.role === PlayerRole.CentralMidfield) {
      const ballProgress = ball.position.y * attackDir / (pitch.length / 2);
      if (ballProgress > 0.3) {
        // Push one CM forward as late runner
        if (slot.basePosition.x > 0) {
          pos.y += 0.06;
        }
      }
    }
  }

  /** Select pressing players — coordinated press (up to 2 players) */
  selectPressingPlayers(
    teamPlayers: PlayerState[],
    ball: BallState,
  ): PlayerState[] {
    const pressers: { player: PlayerState; dist: number }[] = [];

    for (const player of teamPlayers) {
      if (player.role === PlayerRole.Goalkeeper) continue;
      const dist = player.position.distanceToXY(ball.position);
      if (dist < this.config.pressTriggerDistance) {
        pressers.push({ player, dist });
      }
    }

    // Sort by distance
    pressers.sort((a, b) => a.dist - b.dist);

    // First player presses directly, second provides cover
    const result: PlayerState[] = [];
    if (pressers.length > 0) result.push(pressers[0].player);
    if (pressers.length > 1 && pressers[1].dist < this.config.pressSecondPlayerDist) {
      result.push(pressers[1].player);
    }

    return result;
  }

  /** Old API compatibility */
  selectPressingPlayer(
    teamPlayers: PlayerState[],
    ball: BallState,
  ): PlayerState | null {
    const pressers = this.selectPressingPlayers(teamPlayers, ball);
    return pressers.length > 0 ? pressers[0] : null;
  }

  /** Assign marking targets for defending players (exclusive: no two defenders mark the same attacker) */
  assignMarking(
    defenders: PlayerState[],
    attackers: PlayerState[],
    ball: BallState,
  ): void {
    const dangerZone = 25; // meters from ball to consider marking
    const claimed = new Set<number>(); // attacker IDs already assigned

    // Sort defenders by proximity to ball — closest defenders get first pick
    const eligibleDefenders = defenders.filter(d =>
      d.role !== PlayerRole.Goalkeeper &&
      d.role !== PlayerRole.Striker &&
      d.role !== PlayerRole.Winger
    );
    // Sort defenders by proximity to nearest attacker — closest gets first pick
    eligibleDefenders.sort((a, b) => {
      const aMinDist = Math.min(...attackers.map(att => a.position.distanceToXY(att.position)));
      const bMinDist = Math.min(...attackers.map(att => b.position.distanceToXY(att.position)));
      return aMinDist - bMinDist;
    });

    for (const defender of eligibleDefenders) {
      let closestAttacker: PlayerState | null = null;
      let closestDist = Infinity;

      for (const attacker of attackers) {
        if (claimed.has(attacker.id)) continue; // already being marked
        const distToBall = attacker.position.distanceToXY(ball.position);
        if (distToBall > dangerZone) continue;

        const distToDefender = defender.position.distanceToXY(attacker.position);
        if (distToDefender < closestDist) {
          closestDist = distToDefender;
          closestAttacker = attacker;
        }
      }

      if (closestAttacker && closestDist < this.config.markingDistance * 5) {
        defender.isMarking = closestAttacker.id;
        claimed.add(closestAttacker.id);
      } else {
        defender.isMarking = null;
      }
    }

    // Clear marking for non-eligible players
    for (const d of defenders) {
      if (d.role === PlayerRole.Striker || d.role === PlayerRole.Winger) {
        d.isMarking = null;
      }
    }
  }

  /** Find best passing option for the ball carrier */
  findBestPassTarget(
    passer: PlayerState,
    teammates: PlayerState[],
    opponents: PlayerState[],
    ball: BallState,
    attackingGoal: GoalFrame,
  ): { target: PlayerState | null; score: number; passType: 'short' | 'driven' | 'lofted' | 'through' } {
    let bestTarget: PlayerState | null = null;
    let bestScore = -Infinity;
    let bestPassType: 'short' | 'driven' | 'lofted' | 'through' = 'short';

    for (const mate of teammates) {
      if (mate.id === passer.id) continue;

      const toMate = mate.position.sub(passer.position);
      const dist = toMate.lengthXY();
      if (dist < 3 || dist > this.config.supportDistanceMax) continue;

      let score = 0;
      let passType: 'short' | 'driven' | 'lofted' | 'through' = 'short';

      // 1. Forward progress
      const toGoal = attackingGoal.center.sub(passer.position).normalize();
      const forwardness = toMate.normalize().dot(toGoal);
      score += forwardness * 25;

      // 2. Distance preference by zone
      if (dist < 15) {
        score += (1 - dist / 15) * 15; // short passes preferred when close
        passType = 'short';
      } else if (dist < 30) {
        score += 5;
        passType = 'driven';
      } else {
        score -= 5;
        passType = 'lofted';
      }

      // 3. Passing lane check
      const laneBlocked = this.isPassingLaneBlocked(passer.position, mate.position, opponents, 2.0);
      if (laneBlocked) {
        if (dist > 20) {
          score -= 15; // can try lofted over top
          passType = 'lofted';
        } else {
          score -= 40; // short pass blocked = bad
        }
      }

      // 4. Receiver space
      const closestOppDist = this.getClosestOpponentDistance(mate.position, opponents);
      score += Math.min(closestOppDist, 8) * 3;

      // 5. Facing angle — easier to pass in facing direction
      const passAngle = Math.atan2(toMate.y, toMate.x);
      const facingDiff = Math.abs(angleDiff(passer.facingAngle, passAngle));
      if (facingDiff > Math.PI * 0.6) score -= 10;
      if (facingDiff < Math.PI * 0.3) score += 5;

      // 6. Through ball opportunity: teammate making a run with space behind defense
      if (forwardness > 0.5 && closestOppDist > 3 && mate.currentSpeed > 3) {
        score += 10;
        passType = 'through';
      }

      // 7. Width bonus — spread play not just through center
      const lateralDist = Math.abs(mate.position.x - passer.position.x);
      if (lateralDist > 15) score += 5;

      // 8. Backward penalty — allow under pressure, penalize otherwise
      if (forwardness < -0.3) {
        // GK back-pass is acceptable under pressure
        if (mate.role === PlayerRole.Goalkeeper) {
          score -= 5; // mild penalty, not prohibitive
        } else {
          score -= 10; // back-pass to outfield player penalized more
        }
      }

      if (score > bestScore) {
        bestScore = score;
        bestTarget = mate;
        bestPassType = passType;
      }
    }

    return { target: bestTarget, score: bestScore, passType: bestPassType };
  }

  isPassingLaneBlocked(
    from: Vector3,
    to: Vector3,
    opponents: PlayerState[],
    laneWidth: number,
  ): boolean {
    const passDirFull = to.sub(from);
    const passDist = passDirFull.lengthXY();
    const passDir = passDirFull.normalize();

    for (const opp of opponents) {
      const toOpp = opp.position.sub(from);
      const projDist = toOpp.dot(passDir);
      if (projDist < 0 || projDist > passDist) continue;

      const perpDist = Math.abs(toOpp.x * passDir.y - toOpp.y * passDir.x);
      if (perpDist < laneWidth) {
        return true;
      }
    }
    return false;
  }

  getClosestOpponentDistance(pos: Vector3, opponents: PlayerState[]): number {
    let minDist = Infinity;
    for (const opp of opponents) {
      const d = pos.distanceToXY(opp.position);
      if (d < minDist) minDist = d;
    }
    return minDist;
  }

  /** Evaluate whether the player should shoot */
  shouldShoot(
    player: PlayerState,
    attackingGoal: GoalFrame,
    opponents: PlayerState[],
  ): boolean {
    const distToGoal = player.position.distanceToXY(attackingGoal.center);
    if (distToGoal > this.config.shotDistanceThreshold) return false;

    const blocked = this.isPassingLaneBlocked(
      player.position, attackingGoal.center, opponents, 1.5
    );

    const shootScore = (1 - distToGoal / this.config.shotDistanceThreshold) * 0.5
      + (blocked ? 0 : 0.3)
      + player.attributes.shooting * 0.2;

    return shootScore > 0.5;
  }

  /** Evaluate if this is a counter-attack opportunity */
  isCounterAttackOpportunity(
    teamPlayers: PlayerState[],
    opponents: PlayerState[],
    ball: BallState,
    attackDir: number,
    pitch: { length: number; width: number },
  ): boolean {
    // Find the deepest OUTFIELD defender of the opposing team (closest to their own goal)
    // In our coordinate system, "deepest" means highest y*attackDir (furthest back from our perspective)
    const halfL = pitch.length / 2;
    let lastDefenderProgress = -halfL; // initialize to opponent goal line (in attack progress coords)
    for (const opp of opponents) {
      if (opp.role === PlayerRole.Goalkeeper) continue;
      const oppProgress = opp.position.y * attackDir;
      // We want the opponent who is DEEPEST (most negative in attack progress = closest to their goal)
      if (oppProgress > lastDefenderProgress) {
        lastDefenderProgress = oppProgress;
      }
    }

    // Space behind the last defender line = distance from last defender to their goal line
    // In attack progress coords, the opponent's goal is at halfL
    const spaceBeforeDef = halfL - lastDefenderProgress;

    // Ball should be in our half or middle third
    const ballProgress = ball.position.y * attackDir;

    // Counter-attack: ball in middle third and opponent defensive line is high (space behind them)
    return ballProgress > -pitch.length / 6 && spaceBeforeDef > this.config.counterAttackThreshold;
  }
}
