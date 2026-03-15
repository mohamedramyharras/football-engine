// ============================================================
// Main Application — Bootstrap the engine and run the match
// Browser entry point — supports Match mode and Ball Lab mode
// ============================================================

import { MatchEngine } from './match/MatchEngine.js';
import { DebugRenderer } from './render/DebugRenderer.js';
import { SimulationClock } from './core/SimulationClock.js';
import { BallLab } from './debug/BallLab.js';

class Application {
  private engine!: MatchEngine;
  private renderer!: DebugRenderer;
  private clock!: SimulationClock;
  private running: boolean = false;
  private paused: boolean = false;
  private mode: 'match' | 'balllab' = 'match';
  private ballLab!: BallLab;

  init(): void {
    document.body.style.margin = '0';
    document.body.style.background = '#111';

    const root = document.createElement('div');
    root.style.fontFamily = 'monospace';
    root.style.color = '#ccc';
    root.style.padding = '10px';
    document.body.appendChild(root);

    // Mode selector
    const modeBar = document.createElement('div');
    modeBar.style.cssText = 'margin-bottom:12px;padding:6px;background:#222;border-radius:4px;';

    const title = document.createElement('span');
    title.textContent = 'Football Simulation Engine ';
    title.style.cssText = 'color:#0f0;font-size:16px;font-weight:bold;margin-right:20px;';
    modeBar.appendChild(title);

    const matchBtn = document.createElement('button');
    matchBtn.textContent = 'Match Mode';
    matchBtn.style.cssText = 'padding:6px 16px;margin-right:8px;cursor:pointer;background:#0a0;color:#fff;border:none;';
    matchBtn.onclick = () => this.switchMode('match', contentDiv);
    modeBar.appendChild(matchBtn);

    const labBtn = document.createElement('button');
    labBtn.textContent = 'Ball Lab';
    labBtn.style.cssText = 'padding:6px 16px;margin-right:8px;cursor:pointer;background:#06a;color:#fff;border:none;';
    labBtn.onclick = () => this.switchMode('balllab', contentDiv);
    modeBar.appendChild(labBtn);

    root.appendChild(modeBar);

    const contentDiv = document.createElement('div');
    root.appendChild(contentDiv);

    // Default: start in match mode
    this.switchMode('match', contentDiv);
  }

  private switchMode(mode: 'match' | 'balllab', container: HTMLElement): void {
    this.running = false;
    this.mode = mode;
    container.innerHTML = '';

    if (mode === 'match') {
      this.initMatch(container);
    } else {
      this.initBallLab(container);
    }
  }

  private initMatch(container: HTMLElement): void {
    this.engine = new MatchEngine({ halfDurationMinutes: 3 });
    this.renderer = new DebugRenderer();
    this.clock = this.engine.clock;

    // Controls
    const controls = document.createElement('div');
    controls.style.marginBottom = '10px';

    const kickoffBtn = document.createElement('button');
    kickoffBtn.textContent = 'Kick Off';
    kickoffBtn.onclick = () => this.engine.kickoff();
    kickoffBtn.style.cssText = 'padding:6px 16px;margin-right:8px;cursor:pointer;';
    controls.appendChild(kickoffBtn);

    const pauseBtn = document.createElement('button');
    pauseBtn.textContent = 'Pause/Resume';
    pauseBtn.onclick = () => { this.paused = !this.paused; };
    pauseBtn.style.cssText = 'padding:6px 16px;margin-right:8px;cursor:pointer;';
    controls.appendChild(pauseBtn);

    const speedLabel = document.createElement('span');
    speedLabel.textContent = ' Speed: ';
    controls.appendChild(speedLabel);

    for (const speed of [0.25, 0.5, 1, 2, 4]) {
      const btn = document.createElement('button');
      btn.textContent = `${speed}x`;
      btn.onclick = () => { this.clock.config.timeScale = speed; };
      btn.style.cssText = 'padding:4px 10px;margin-right:4px;cursor:pointer;';
      controls.appendChild(btn);
    }

    // Toggles
    const toggleDiv = document.createElement('div');
    toggleDiv.style.marginTop = '6px';
    for (const toggle of [
      { label: 'Velocity Vectors', key: 'showVelocityVectors' as const },
      { label: 'Tactical Positions', key: 'showTacticalPositions' as const },
      { label: 'Ball Trail', key: 'showBallTrail' as const },
      { label: 'Player Info', key: 'showPlayerInfo' as const },
    ]) {
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = this.renderer.config[toggle.key] as boolean;
      cb.onchange = () => { (this.renderer.config as any)[toggle.key] = cb.checked; };
      const lbl = document.createElement('label');
      lbl.style.marginRight = '12px';
      lbl.appendChild(cb);
      lbl.appendChild(document.createTextNode(` ${toggle.label}`));
      toggleDiv.appendChild(lbl);
    }
    controls.appendChild(toggleDiv);
    container.appendChild(controls);

    const canvasContainer = document.createElement('div');
    container.appendChild(canvasContainer);
    this.renderer.init(canvasContainer);

    this.running = true;
    this.paused = false;
    this.matchLoop();
  }

  private matchLoop(): void {
    if (!this.running || this.mode !== 'match') return;

    const now = performance.now();
    if (!this.paused) {
      const steps = this.clock.update(now);
      for (let i = 0; i < steps; i++) {
        this.engine.step(this.clock.dt);
      }
    } else {
      this.clock.update(now);
    }

    this.renderer.render(this.engine);
    requestAnimationFrame(() => this.matchLoop());
  }

  private initBallLab(container: HTMLElement): void {
    this.ballLab = new BallLab();
    this.ballLab.init(container);
  }
}

// Boot
window.addEventListener('DOMContentLoaded', () => {
  const app = new Application();
  app.init();
});
