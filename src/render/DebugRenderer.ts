// ============================================================
// Debug Renderer — Canvas-based 2D top-down view with overlays
//
// Purpose: Observe, debug, tune, and validate the simulation.
// This is the minimum visualization layer.
// ============================================================

import { MatchEngine } from '../match/MatchEngine.js';
import { Vector3 } from '../utils/math.js';
import { TeamId, PlayerRole, PlayerStance } from '../core/FootballWorld.js';

export interface RendererConfig {
  canvasWidth: number;
  canvasHeight: number;
  pitchColor: string;
  lineColor: string;
  homeColor: string;
  awayColor: string;
  ballColor: string;
  goalColor: string;
  showVelocityVectors: boolean;
  showTacticalPositions: boolean;
  showBallTrail: boolean;
  showPlayerInfo: boolean;
  showDebugOverlay: boolean;
  cameraScale: number;   // pixels per meter
}

const DEFAULT_RENDERER_CONFIG: RendererConfig = {
  canvasWidth: 1200,
  canvasHeight: 800,
  pitchColor: '#2d7d3a',
  lineColor: '#ffffff',
  homeColor: '#e03030',
  awayColor: '#3030e0',
  ballColor: '#ffffff',
  goalColor: '#cccccc',
  showVelocityVectors: true,
  showTacticalPositions: true,
  showBallTrail: true,
  showPlayerInfo: true,
  showDebugOverlay: true,
  cameraScale: 9, // 9 pixels per meter — fits 105m pitch in ~950px
};

export class DebugRenderer {
  private canvas!: HTMLCanvasElement;
  private ctx!: CanvasRenderingContext2D;
  public config: RendererConfig;
  private ballTrail: Vector3[] = [];
  private maxTrailLength = 120;

  constructor(config: Partial<RendererConfig> = {}) {
    this.config = { ...DEFAULT_RENDERER_CONFIG, ...config };
  }

  /** Initialize canvas in the DOM */
  init(container?: HTMLElement): void {
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.config.canvasWidth;
    this.canvas.height = this.config.canvasHeight;
    this.canvas.style.border = '1px solid #333';
    this.canvas.style.background = '#1a1a1a';
    (container || document.body).appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d')!;
  }

  /** Convert world coordinates to screen coordinates */
  worldToScreen(worldX: number, worldY: number): [number, number] {
    const cx = this.canvas.width / 2;
    const cy = this.canvas.height / 2;
    return [
      cx + worldX * this.config.cameraScale,
      cy - worldY * this.config.cameraScale,  // flip Y for screen
    ];
  }

  /** Main render call */
  render(engine: MatchEngine): void {
    const ctx = this.ctx;
    const state = engine.state;

    // Clear
    ctx.fillStyle = '#1a1a1a';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    // Draw pitch
    this.drawPitch(state.pitch);

    // Draw goals
    for (const goal of state.goals) {
      this.drawGoal(goal);
    }

    // Ball trail
    if (this.config.showBallTrail) {
      this.ballTrail.push(state.ball.position.clone());
      if (this.ballTrail.length > this.maxTrailLength) {
        this.ballTrail.shift();
      }
      this.drawBallTrail();
    }

    // Draw tactical positions (ghost markers)
    if (this.config.showTacticalPositions) {
      for (const player of state.players) {
        if (player.role === PlayerRole.Goalkeeper) continue;
        const [sx, sy] = this.worldToScreen(player.tacticalPosition.x, player.tacticalPosition.y);
        ctx.beginPath();
        ctx.arc(sx, sy, 4, 0, Math.PI * 2);
        ctx.fillStyle = player.teamId === TeamId.Home
          ? 'rgba(224, 48, 48, 0.2)'
          : 'rgba(48, 48, 224, 0.2)';
        ctx.fill();
      }
    }

    // Draw players
    for (const player of state.players) {
      this.drawPlayer(player, state.ball);
    }

    // Draw ball
    this.drawBall(state.ball);

    // Debug overlay
    if (this.config.showDebugOverlay) {
      this.drawDebugOverlay(engine);
    }
  }

  private drawPitch(pitch: { length: number; width: number; centerCircleRadius: number; penaltyAreaLength: number; penaltyAreaWidth: number; goalAreaLength: number; goalAreaWidth: number; penaltySpotDistance: number }): void {
    const ctx = this.ctx;
    const s = this.config.cameraScale;
    const halfW = pitch.width / 2;
    const halfL = pitch.length / 2;

    // Pitch fill
    const [x1, y1] = this.worldToScreen(-halfW, halfL);
    const [x2, y2] = this.worldToScreen(halfW, -halfL);
    ctx.fillStyle = this.config.pitchColor;
    ctx.fillRect(x1, y1, x2 - x1, y2 - y1);

    // Pitch outline and center line
    ctx.strokeStyle = this.config.lineColor;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x1, y1, x2 - x1, y2 - y1);

    // Center line
    const [clx, cly] = this.worldToScreen(-halfW, 0);
    const [crx, cry] = this.worldToScreen(halfW, 0);
    ctx.beginPath();
    ctx.moveTo(clx, cly);
    ctx.lineTo(crx, cry);
    ctx.stroke();

    // Center circle
    const [ccx, ccy] = this.worldToScreen(0, 0);
    ctx.beginPath();
    ctx.arc(ccx, ccy, pitch.centerCircleRadius * s, 0, Math.PI * 2);
    ctx.stroke();

    // Center spot
    ctx.beginPath();
    ctx.arc(ccx, ccy, 2, 0, Math.PI * 2);
    ctx.fillStyle = this.config.lineColor;
    ctx.fill();

    // Penalty areas (both ends)
    for (const dir of [-1, 1]) {
      const paHalfW = pitch.penaltyAreaWidth / 2;
      const paL = pitch.penaltyAreaLength;
      const [pax1, pay1] = this.worldToScreen(-paHalfW, dir * halfL);
      const [pax2, pay2] = this.worldToScreen(paHalfW, dir * (halfL - paL));
      ctx.strokeRect(
        Math.min(pax1, pax2), Math.min(pay1, pay2),
        Math.abs(pax2 - pax1), Math.abs(pay2 - pay1)
      );

      // Goal area
      const gaHalfW = pitch.goalAreaWidth / 2;
      const gaL = pitch.goalAreaLength;
      const [gax1, gay1] = this.worldToScreen(-gaHalfW, dir * halfL);
      const [gax2, gay2] = this.worldToScreen(gaHalfW, dir * (halfL - gaL));
      ctx.strokeRect(
        Math.min(gax1, gax2), Math.min(gay1, gay2),
        Math.abs(gax2 - gax1), Math.abs(gay2 - gay1)
      );

      // Penalty spot
      const [psx, psy] = this.worldToScreen(0, dir * (halfL - pitch.penaltySpotDistance));
      ctx.beginPath();
      ctx.arc(psx, psy, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawGoal(goal: { center: Vector3; leftPost: Vector3; rightPost: Vector3; crossbarHeight: number; depth: number }): void {
    const ctx = this.ctx;
    const [lx, ly] = this.worldToScreen(goal.leftPost.x, goal.leftPost.y);
    const [rx, ry] = this.worldToScreen(goal.rightPost.x, goal.rightPost.y);

    ctx.strokeStyle = this.config.goalColor;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(lx, ly);
    ctx.lineTo(rx, ry);
    ctx.stroke();

    // Goal depth
    const depthDir = goal.center.y < 0 ? -1 : 1;
    const [dlx, dly] = this.worldToScreen(goal.leftPost.x, goal.leftPost.y + depthDir * goal.depth);
    const [drx, dry] = this.worldToScreen(goal.rightPost.x, goal.rightPost.y + depthDir * goal.depth);
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(200,200,200,0.4)';
    ctx.beginPath();
    ctx.moveTo(lx, ly);
    ctx.lineTo(dlx, dly);
    ctx.lineTo(drx, dry);
    ctx.lineTo(rx, ry);
    ctx.stroke();
  }

  private drawPlayer(player: any, ball: any): void {
    const ctx = this.ctx;
    const [sx, sy] = this.worldToScreen(player.position.x, player.position.y);
    const isGK = player.role === PlayerRole.Goalkeeper;

    // Player circle
    const radius = isGK ? 7 : 6;
    ctx.beginPath();
    ctx.arc(sx, sy, radius, 0, Math.PI * 2);
    ctx.fillStyle = player.teamId === TeamId.Home ? this.config.homeColor : this.config.awayColor;
    if (isGK) {
      ctx.fillStyle = player.teamId === TeamId.Home ? '#ffaa00' : '#00aaff';
    }
    if (player.hasBall) {
      ctx.fillStyle = '#ffffff';
    }
    ctx.fill();
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Facing direction
    const dirLen = 10;
    const dx = Math.cos(player.facingAngle) * dirLen;
    const dy = -Math.sin(player.facingAngle) * dirLen; // screen Y is flipped
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + dx, sy + dy);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Velocity vector
    if (this.config.showVelocityVectors && player.currentSpeed > 0.5) {
      const vScale = 3;
      const vx = player.velocity.x * vScale;
      const vy = -player.velocity.y * vScale;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + vx, sy + vy);
      ctx.strokeStyle = 'rgba(0,255,0,0.5)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Player info
    if (this.config.showPlayerInfo) {
      ctx.font = '9px monospace';
      ctx.fillStyle = '#fff';
      ctx.fillText(`${player.id}`, sx - 3, sy - 10);
    }
  }

  private drawBall(ball: any): void {
    const ctx = this.ctx;
    const [sx, sy] = this.worldToScreen(ball.position.x, ball.position.y);

    // Ball shadow (ground projection)
    if (ball.position.z > ball.radius + 0.05) {
      ctx.beginPath();
      ctx.arc(sx, sy, 4, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.fill();
    }

    // Ball (size varies with height for pseudo-3D effect)
    const heightBonus = Math.max(0, ball.position.z - ball.radius) * 2;
    const ballRadius = 4 + heightBonus;
    const ballScreenY = sy - heightBonus * 3; // offset up when ball is high

    ctx.beginPath();
    ctx.arc(sx, ballScreenY, ballRadius, 0, Math.PI * 2);
    ctx.fillStyle = this.config.ballColor;
    ctx.fill();
    ctx.strokeStyle = '#333';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Ball speed indicator
    const speed = ball.velocity.length();
    if (speed > 1) {
      const vScale = 2;
      const vx = ball.velocity.x * vScale;
      const vy = -ball.velocity.y * vScale;
      ctx.beginPath();
      ctx.moveTo(sx, ballScreenY);
      ctx.lineTo(sx + vx, ballScreenY + vy);
      ctx.strokeStyle = 'rgba(255,255,0,0.6)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  private drawBallTrail(): void {
    if (this.ballTrail.length < 2) return;
    const ctx = this.ctx;

    ctx.beginPath();
    for (let i = 0; i < this.ballTrail.length; i++) {
      const pos = this.ballTrail[i];
      const [sx, sy] = this.worldToScreen(pos.x, pos.y);
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.15)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  private drawDebugOverlay(engine: MatchEngine): void {
    const ctx = this.ctx;
    const state = engine.state;
    const ball = state.ball;
    const tel = engine.telemetry;

    const phaseNames: Record<number, string> = {
      0: 'Pre-Kickoff', 1: '1st Half', 2: 'Half Time',
      3: '2nd Half', 4: 'Full Time',
    };

    const lines = [
      `Phase: ${phaseNames[state.phase] || String(state.phase)}`,
      `Time: ${Math.floor(state.elapsedTime / 60)}:${String(Math.floor(state.elapsedTime % 60)).padStart(2, '0')}`,
      `Score: ${state.score[0]} - ${state.score[1]}`,
      ``,
      `Ball Speed: ${ball.velocity.length().toFixed(1)} m/s (${(ball.velocity.length() * 3.6).toFixed(0)} km/h)`,
      `Ball Height: ${ball.position.z.toFixed(2)} m`,
      `Ball Spin: ${ball.angularVelocity.length().toFixed(1)} rad/s`,
      `Ball Pos: (${ball.position.x.toFixed(1)}, ${ball.position.y.toFixed(1)})`,
      `On Ground: ${ball.isOnGround}`,
      ``,
      `Max Ball Speed: ${(tel.ballMaxSpeed * 3.6).toFixed(0)} km/h`,
      `Passes: ${tel.totalPasses}  Shots: ${tel.totalShots}`,
      `Tackles: ${tel.totalTackles}  Fouls: ${tel.fouls}`,
      `Corners: ${tel.corners}  Throw-ins: ${tel.throwIns}`,
      `Goal Kicks: ${tel.goalKicks}  Offsides: ${tel.offsides}`,
      `Possession: ${this.formatPossession(tel.possession)}`,
      `Frames: ${tel.framesSimulated}`,
    ];

    // Add goal scorers
    if (tel.goals.length > 0) {
      lines.push(``);
      lines.push(`--- Goals ---`);
      for (const g of tel.goals) {
        const min = Math.floor(g.time / 60);
        const teamLabel = g.team === 0 ? 'HOME' : 'AWAY';
        lines.push(`${teamLabel} #${g.scorer} ${min}'`);
      }
    }

    ctx.font = '11px monospace';
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.fillRect(5, 5, 250, lines.length * 14 + 10);

    ctx.fillStyle = '#0f0';
    for (let i = 0; i < lines.length; i++) {
      ctx.fillText(lines[i], 10, 18 + i * 14);
    }
  }

  private formatPossession(poss: [number, number]): string {
    const total = poss[0] + poss[1];
    if (total < 0.01) return '50% - 50%';
    const hp = Math.round(poss[0] / total * 100);
    return `${hp}% - ${100 - hp}%`;
  }
}
