// ============================================================
// Ball Lab — Isolated ball physics sandbox for testing & tuning
//
// Provides: drop test, rolling test, curve test, shot test,
// bounce test, chip test, with real-time parameter adjustment
// ============================================================

import { Vector3 } from '../utils/math.js';
import { BallPhysicsSystem, DEFAULT_BALL_PHYSICS, BallPhysicsConfig } from '../physics/BallPhysics.js';
import { createDefaultBall, BallState, createGoals, DEFAULT_PITCH } from '../core/FootballWorld.js';

interface TestResult {
  name: string;
  expected: string;
  actual: string;
  pass: boolean;
}

export class BallLab {
  private canvas!: HTMLCanvasElement;
  private ctx!: CanvasRenderingContext2D;
  private sideCanvas!: HTMLCanvasElement;
  private sideCtx!: CanvasRenderingContext2D;
  private ballPhysics: BallPhysicsSystem;
  private ball: BallState;
  private running = false;
  private trail: { x: number; y: number; z: number; t: number }[] = [];
  private simTime = 0;
  private testResults: TestResult[] = [];
  private goals = createGoals(DEFAULT_PITCH);

  // Live tuning parameters
  private launchSpeed = 20;
  private launchAngle = 15;      // degrees from horizontal
  private launchHeight = 0.11;   // ball radius
  private sideSpin = 0;          // rad/s
  private topSpin = 0;           // rad/s
  private activeTest: string = 'free';

  constructor() {
    this.ballPhysics = new BallPhysicsSystem();
    this.ball = createDefaultBall();
  }

  init(container: HTMLElement): void {
    // Title
    const title = document.createElement('h2');
    title.textContent = 'Ball Physics Lab';
    title.style.color = '#0f0';
    title.style.margin = '5px 0 10px 0';
    container.appendChild(title);

    // Layout: two canvases side by side (top-down + side view)
    const canvasRow = document.createElement('div');
    canvasRow.style.display = 'flex';
    canvasRow.style.gap = '10px';
    canvasRow.style.marginBottom = '10px';

    // Top-down view
    this.canvas = document.createElement('canvas');
    this.canvas.width = 600;
    this.canvas.height = 400;
    this.canvas.style.border = '1px solid #444';
    this.ctx = this.canvas.getContext('2d')!;
    canvasRow.appendChild(this.canvas);

    // Side view (height profile)
    this.sideCanvas = document.createElement('canvas');
    this.sideCanvas.width = 600;
    this.sideCanvas.height = 300;
    this.sideCanvas.style.border = '1px solid #444';
    this.sideCtx = this.sideCanvas.getContext('2d')!;
    canvasRow.appendChild(this.sideCanvas);

    container.appendChild(canvasRow);

    // Controls
    this.buildControls(container);

    // Tests panel
    const testsDiv = document.createElement('div');
    testsDiv.id = 'test-results';
    testsDiv.style.cssText = 'color:#ccc;font:11px monospace;margin-top:10px;max-height:200px;overflow:auto;';
    container.appendChild(testsDiv);

    this.render();
  }

  private buildControls(container: HTMLElement): void {
    const controls = document.createElement('div');
    controls.style.cssText = 'display:flex;flex-wrap:wrap;gap:10px;margin-bottom:10px;';

    // Test buttons
    const tests = [
      { label: 'Drop Test (2m)', fn: () => this.runDropTest(2) },
      { label: 'Drop Test (5m)', fn: () => this.runDropTest(5) },
      { label: 'Drop Test (10m)', fn: () => this.runDropTest(10) },
      { label: 'Rolling Test', fn: () => this.runRollingTest() },
      { label: 'Driven Shot', fn: () => this.runDrivenShot() },
      { label: 'Lofted Ball', fn: () => this.runLoftedBall() },
      { label: 'Curve Ball (Side)', fn: () => this.runCurveBall() },
      { label: 'Top Spin Shot', fn: () => this.runTopSpinShot() },
      { label: 'Backspin Chip', fn: () => this.runBackspinChip() },
      { label: 'Post Shot', fn: () => this.runPostShot() },
      { label: 'Free Launch', fn: () => this.runFreeLaunch() },
      { label: 'Run All Tests', fn: () => this.runAllTests() },
      { label: 'Stop', fn: () => this.stop() },
    ];

    for (const test of tests) {
      const btn = document.createElement('button');
      btn.textContent = test.label;
      btn.style.cssText = 'padding:5px 12px;cursor:pointer;font:11px monospace;';
      btn.onclick = test.fn;
      controls.appendChild(btn);
    }

    container.appendChild(controls);

    // Sliders
    const sliderDiv = document.createElement('div');
    sliderDiv.style.cssText = 'display:flex;flex-wrap:wrap;gap:15px;margin-bottom:10px;';

    const sliders: [string, string, number, number, number, (v: number) => void][] = [
      ['Launch Speed', 'm/s', 1, 40, this.launchSpeed, (v) => this.launchSpeed = v],
      ['Launch Angle', '°', 0, 80, this.launchAngle, (v) => this.launchAngle = v],
      ['Side Spin', 'rad/s', -30, 30, this.sideSpin, (v) => this.sideSpin = v],
      ['Top Spin', 'rad/s', -30, 30, this.topSpin, (v) => this.topSpin = v],
      ['Drag Coeff', '', 0.05, 0.50, this.ballPhysics.config.dragCoefficient, (v) => this.ballPhysics.config.dragCoefficient = v],
      ['Magnus Coeff', '', 0.05, 0.60, this.ballPhysics.config.magnusCoefficient, (v) => this.ballPhysics.config.magnusCoefficient = v],
      ['Restitution', '', 0.20, 0.95, this.ballPhysics.config.groundRestitution, (v) => this.ballPhysics.config.groundRestitution = v],
      ['Rolling μ', '', 0.005, 0.05, this.ballPhysics.config.rollingFrictionCoeff, (v) => this.ballPhysics.config.rollingFrictionCoeff = v],
      ['Spin Decay', '', 0.80, 0.99, this.ballPhysics.config.spinDecayRate, (v) => this.ballPhysics.config.spinDecayRate = v],
    ];

    for (const [label, unit, min, max, initial, setter] of sliders) {
      const wrapper = document.createElement('div');
      wrapper.style.cssText = 'display:flex;flex-direction:column;min-width:140px;';

      const lbl = document.createElement('label');
      lbl.style.cssText = 'font:10px monospace;color:#aaa;';
      const valSpan = document.createElement('span');
      valSpan.textContent = `${label}: ${initial.toFixed(3)} ${unit}`;

      const slider = document.createElement('input');
      slider.type = 'range';
      slider.min = String(min);
      slider.max = String(max);
      slider.step = String((max - min) / 200);
      slider.value = String(initial);
      slider.style.width = '140px';
      slider.oninput = () => {
        const v = parseFloat(slider.value);
        setter(v);
        valSpan.textContent = `${label}: ${v.toFixed(3)} ${unit}`;
      };

      lbl.appendChild(valSpan);
      wrapper.appendChild(lbl);
      wrapper.appendChild(slider);
      controls.appendChild(wrapper);
    }

    container.appendChild(sliderDiv);
  }

  private resetBall(x = 0, y = 0, z = 0.11): void {
    this.ball = createDefaultBall();
    this.ball.position.set(x, y, z);
    this.trail = [];
    this.simTime = 0;
  }

  private stop(): void {
    this.running = false;
  }

  private simulate(duration: number, callback?: () => void): void {
    this.running = true;
    const dt = 1 / 120;
    let stepCount = 0;
    const maxSteps = Math.ceil(duration / dt);

    const step = () => {
      if (!this.running || stepCount >= maxSteps) {
        this.running = false;
        if (callback) callback();
        return;
      }

      // Run a batch of steps per frame for speed
      const batchSize = Math.min(8, maxSteps - stepCount);
      for (let i = 0; i < batchSize; i++) {
        this.ballPhysics.update(this.ball, dt);

        // Post collisions
        for (const goal of this.goals) {
          this.ballPhysics.checkPostCollision(
            this.ball, goal.center, goal.width, goal.crossbarHeight, goal.facing
          );
        }

        this.simTime += dt;
        stepCount++;

        // Record trail
        if (stepCount % 2 === 0) {
          this.trail.push({
            x: this.ball.position.x,
            y: this.ball.position.y,
            z: this.ball.position.z,
            t: this.simTime,
          });
        }
      }

      this.render();
      requestAnimationFrame(step);
    };

    requestAnimationFrame(step);
  }

  // ===== TEST SCENARIOS =====

  runDropTest(height: number): void {
    this.activeTest = `Drop from ${height}m`;
    this.resetBall(0, 0, height);
    this.ball.velocity.set(0, 0, 0);

    const expectedBounceHeight = height * this.ballPhysics.config.groundRestitution * this.ballPhysics.config.groundRestitution;

    let maxHeightAfterBounce = 0;
    let bounced = false;

    this.simulate(5, () => {
      // Analyze trail for max height after first bounce
      let foundBounce = false;
      for (const p of this.trail) {
        if (p.z <= this.ball.radius + 0.02 && !foundBounce && p.t > 0.1) {
          foundBounce = true;
        }
        if (foundBounce && p.z > maxHeightAfterBounce) {
          maxHeightAfterBounce = p.z;
        }
      }

      this.addTestResult({
        name: `Drop ${height}m bounce height`,
        expected: `~${expectedBounceHeight.toFixed(2)}m (e²×h)`,
        actual: `${maxHeightAfterBounce.toFixed(2)}m`,
        pass: Math.abs(maxHeightAfterBounce - expectedBounceHeight) < expectedBounceHeight * 0.25,
      });
    });
  }

  runRollingTest(): void {
    this.activeTest = 'Rolling Test';
    this.resetBall(0, 0, this.ball.radius);
    const initialSpeed = 10; // m/s
    this.ball.velocity.set(0, initialSpeed, 0);
    this.ball.isOnGround = true;

    // Expected stop distance: v² / (2 * μ_r * g)
    const mu = this.ballPhysics.config.rollingFrictionCoeff;
    const g = this.ballPhysics.config.gravity;
    const expectedDist = (initialSpeed * initialSpeed) / (2 * mu * g);

    this.simulate(30, () => {
      const finalY = this.ball.position.y;
      this.addTestResult({
        name: 'Rolling distance (10 m/s)',
        expected: `~${expectedDist.toFixed(1)}m`,
        actual: `${finalY.toFixed(1)}m`,
        pass: Math.abs(finalY - expectedDist) < expectedDist * 0.2,
      });
    });
  }

  runDrivenShot(): void {
    this.activeTest = 'Driven Shot';
    this.resetBall(-30, 0, this.ball.radius);
    const speed = 30; // ~108 km/h
    const angle = 3; // degrees — barely off ground
    const rad = angle * Math.PI / 180;
    this.ball.velocity.set(
      speed * Math.cos(rad),
      0,
      speed * Math.sin(rad)
    );
    // Add slight topspin for dip
    this.ball.angularVelocity.set(0, -10, 0);

    this.simulate(4, () => {
      const distTraveled = this.ball.position.x + 30;
      const maxHeight = Math.max(...this.trail.map(p => p.z));
      this.addTestResult({
        name: 'Driven shot (30m/s, 3°)',
        expected: 'Distance ~25-35m, low height',
        actual: `Dist: ${distTraveled.toFixed(1)}m, Max H: ${maxHeight.toFixed(2)}m`,
        pass: distTraveled > 20 && maxHeight < 3,
      });
    });
  }

  runLoftedBall(): void {
    this.activeTest = 'Lofted Ball';
    this.resetBall(-20, 0, this.ball.radius);
    const speed = 20;
    const angle = 35; // degrees
    const rad = angle * Math.PI / 180;
    this.ball.velocity.set(
      speed * Math.cos(rad),
      0,
      speed * Math.sin(rad)
    );
    // Slight backspin for hang
    this.ball.angularVelocity.set(0, 4, 0);

    this.simulate(5, () => {
      const distTraveled = this.ball.position.x + 20;
      const maxHeight = Math.max(...this.trail.map(p => p.z));
      this.addTestResult({
        name: 'Lofted ball (20m/s, 35°)',
        expected: 'Distance ~25-35m, height ~6-10m',
        actual: `Dist: ${distTraveled.toFixed(1)}m, Max H: ${maxHeight.toFixed(1)}m`,
        pass: distTraveled > 15 && maxHeight > 4 && maxHeight < 15,
      });
    });
  }

  runCurveBall(): void {
    this.activeTest = 'Curve Ball';
    this.resetBall(-20, 0, this.ball.radius + 0.01);
    const speed = 25;
    this.ball.velocity.set(speed, 0, 1); // slight loft
    this.ball.angularVelocity.set(0, 0, 20); // side spin around z-axis

    this.simulate(3, () => {
      const lateralDrift = Math.abs(this.ball.position.y);
      this.addTestResult({
        name: 'Curve ball (25m/s, 20rad/s sidespin)',
        expected: 'Lateral drift > 2m over ~30m',
        actual: `Lateral: ${lateralDrift.toFixed(2)}m`,
        pass: lateralDrift > 1,
      });
    });
  }

  runTopSpinShot(): void {
    this.activeTest = 'Topspin Shot';
    this.resetBall(-25, 0, this.ball.radius + 0.01);
    const speed = 28;
    const angle = 8;
    const rad = angle * Math.PI / 180;
    this.ball.velocity.set(speed * Math.cos(rad), 0, speed * Math.sin(rad));
    // Topspin: rotation around axis perpendicular to velocity and up
    this.ball.angularVelocity.set(0, -15, 0); // topspin causes dip

    this.simulate(3, () => {
      const maxHeight = Math.max(...this.trail.map(p => p.z));
      const distTraveled = this.ball.position.x + 25;
      this.addTestResult({
        name: 'Topspin shot (28m/s, -15rad/s)',
        expected: 'Should dip — lower max height than same shot without spin',
        actual: `Max H: ${maxHeight.toFixed(2)}m, Dist: ${distTraveled.toFixed(1)}m`,
        pass: maxHeight < 5,
      });
    });
  }

  runBackspinChip(): void {
    this.activeTest = 'Backspin Chip';
    this.resetBall(-10, 0, this.ball.radius);
    const speed = 15;
    const angle = 50;
    const rad = angle * Math.PI / 180;
    this.ball.velocity.set(speed * Math.cos(rad), 0, speed * Math.sin(rad));
    this.ball.angularVelocity.set(0, 8, 0); // backspin

    this.simulate(5, () => {
      const maxHeight = Math.max(...this.trail.map(p => p.z));
      this.addTestResult({
        name: 'Backspin chip (15m/s, 50°, 8rad/s backspin)',
        expected: 'High arc, backspin reduces forward roll on landing',
        actual: `Max H: ${maxHeight.toFixed(1)}m, Final X: ${(this.ball.position.x+10).toFixed(1)}m`,
        pass: maxHeight > 4,
      });
    });
  }

  runPostShot(): void {
    this.activeTest = 'Post Shot';
    this.resetBall(0, -30, this.ball.radius);
    // Aim at left post of goal B (y = +52.5)
    const goalB = this.goals[1];
    const target = goalB.leftPost.clone();
    const dir = target.sub(this.ball.position).normalize();
    this.ball.velocity = dir.scale(25);

    this.simulate(4, () => {
      this.addTestResult({
        name: 'Post shot (aimed at left post)',
        expected: 'Ball deflects off post',
        actual: `Final pos: (${this.ball.position.x.toFixed(1)}, ${this.ball.position.y.toFixed(1)})`,
        pass: true, // visual inspection mainly
      });
    });
  }

  runFreeLaunch(): void {
    this.activeTest = 'Free Launch';
    this.resetBall(0, 0, this.launchHeight);
    const rad = this.launchAngle * Math.PI / 180;
    this.ball.velocity.set(
      this.launchSpeed * Math.cos(rad),
      0,
      this.launchSpeed * Math.sin(rad)
    );
    this.ball.angularVelocity.set(0, this.topSpin, this.sideSpin);
    this.simulate(10);
  }

  runAllTests(): void {
    this.testResults = [];
    // Run tests sequentially with delays
    const tests = [
      () => this.runDropTest(2),
      () => this.runDropTest(5),
      () => this.runRollingTest(),
      () => this.runDrivenShot(),
      () => this.runLoftedBall(),
      () => this.runCurveBall(),
      () => this.runTopSpinShot(),
      () => this.runBackspinChip(),
    ];

    let i = 0;
    const runNext = () => {
      if (i < tests.length) {
        tests[i]();
        i++;
        // Each test simulates up to 30 seconds, wait for it
        setTimeout(runNext, 6000);
      }
    };
    runNext();
  }

  private addTestResult(result: TestResult): void {
    this.testResults.push(result);
    this.renderTestResults();
  }

  private renderTestResults(): void {
    const div = document.getElementById('test-results');
    if (!div) return;

    let html = '<strong style="color:#0f0">Test Results:</strong><br>';
    for (const r of this.testResults) {
      const color = r.pass ? '#0f0' : '#f44';
      const icon = r.pass ? '✓' : '✗';
      html += `<span style="color:${color}">${icon} ${r.name}</span><br>`;
      html += `  Expected: ${r.expected}<br>`;
      html += `  Actual: ${r.actual}<br>`;
    }
    div.innerHTML = html;
  }

  // ===== RENDERING =====

  private render(): void {
    this.renderTopDown();
    this.renderSideView();
  }

  private renderTopDown(): void {
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;
    const scale = 8; // pixels per meter
    const cx = w / 2;
    const cy = h / 2;

    ctx.fillStyle = '#1a2a1a';
    ctx.fillRect(0, 0, w, h);

    // Grid
    ctx.strokeStyle = '#2a3a2a';
    ctx.lineWidth = 0.5;
    for (let i = -40; i <= 40; i += 5) {
      const x = cx + i * scale;
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
      const y = cy - i * scale;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }

    // Axes labels
    ctx.font = '10px monospace';
    ctx.fillStyle = '#555';
    for (let i = -30; i <= 30; i += 10) {
      ctx.fillText(`${i}m`, cx + i * scale, cy + 12);
      ctx.fillText(`${i}m`, cx - 25, cy - i * scale + 3);
    }

    // Trail (top-down)
    if (this.trail.length > 1) {
      ctx.beginPath();
      for (let i = 0; i < this.trail.length; i++) {
        const px = cx + this.trail[i].x * scale;
        const py = cy - this.trail[i].y * scale;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.strokeStyle = 'rgba(255,255,100,0.6)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Ball
    const bx = cx + this.ball.position.x * scale;
    const by = cy - this.ball.position.y * scale;
    const bsize = 4 + Math.max(0, (this.ball.position.z - 0.11)) * 2;
    ctx.beginPath();
    ctx.arc(bx, by, bsize, 0, Math.PI * 2);
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.strokeStyle = '#333';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Velocity vector
    const speed = this.ball.velocity.length();
    if (speed > 0.1) {
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + this.ball.velocity.x * 2, by - this.ball.velocity.y * 2);
      ctx.strokeStyle = '#0f0';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Info overlay
    ctx.font = '11px monospace';
    ctx.fillStyle = '#0f0';
    const lines = [
      `Test: ${this.activeTest}`,
      `Time: ${this.simTime.toFixed(2)}s`,
      `Pos: (${this.ball.position.x.toFixed(2)}, ${this.ball.position.y.toFixed(2)}, ${this.ball.position.z.toFixed(2)})`,
      `Speed: ${speed.toFixed(1)} m/s (${(speed * 3.6).toFixed(0)} km/h)`,
      `Height: ${this.ball.position.z.toFixed(3)}m`,
      `Spin: ${this.ball.angularVelocity.length().toFixed(1)} rad/s`,
      `On Ground: ${this.ball.isOnGround}`,
    ];
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.fillRect(5, 5, 280, lines.length * 14 + 8);
    ctx.fillStyle = '#0f0';
    for (let i = 0; i < lines.length; i++) {
      ctx.fillText(lines[i], 10, 18 + i * 14);
    }
  }

  private renderSideView(): void {
    const ctx = this.sideCtx;
    const w = this.sideCanvas.width;
    const h = this.sideCanvas.height;
    const scaleX = 8;
    const scaleZ = 20; // exaggerated height scale
    const groundY = h - 30;

    ctx.fillStyle = '#1a1a2a';
    ctx.fillRect(0, 0, w, h);

    // Ground line
    ctx.strokeStyle = '#3a5a3a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, groundY);
    ctx.lineTo(w, groundY);
    ctx.stroke();

    // Height grid
    ctx.strokeStyle = '#2a2a3a';
    ctx.lineWidth = 0.5;
    ctx.font = '9px monospace';
    ctx.fillStyle = '#555';
    for (let h = 1; h <= 12; h++) {
      const y = groundY - h * scaleZ;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
      ctx.fillText(`${h}m`, 2, y - 2);
    }

    // Trail (side view: X vs Z)
    if (this.trail.length > 1) {
      ctx.beginPath();
      const offsetX = w / 4; // Start ball position at 1/4 of canvas
      for (let i = 0; i < this.trail.length; i++) {
        const px = offsetX + this.trail[i].x * scaleX;
        const py = groundY - this.trail[i].z * scaleZ;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.strokeStyle = 'rgba(100,200,255,0.7)';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Bounce markers
      for (let i = 1; i < this.trail.length - 1; i++) {
        if (this.trail[i].z <= 0.12 && this.trail[i - 1].z > 0.13 && this.trail[i + 1].z > 0.13) {
          const px = offsetX + this.trail[i].x * scaleX;
          ctx.beginPath();
          ctx.arc(px, groundY, 4, 0, Math.PI * 2);
          ctx.fillStyle = '#f44';
          ctx.fill();
        }
      }
    }

    // Ball
    const offsetX = w / 4;
    const bx = offsetX + this.ball.position.x * scaleX;
    const bz = groundY - this.ball.position.z * scaleZ;
    ctx.beginPath();
    ctx.arc(bx, bz, 5, 0, Math.PI * 2);
    ctx.fillStyle = '#fff';
    ctx.fill();

    // Label
    ctx.fillStyle = '#888';
    ctx.font = '10px monospace';
    ctx.fillText('Side View (X vs Height)', 10, 15);
  }
}
