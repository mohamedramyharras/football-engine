// ============================================================
// Simulation Clock — Fixed timestep with accumulator
// ============================================================

export interface SimulationTimingConfig {
  /** Fixed simulation timestep in seconds (default: 1/120 = 120Hz physics) */
  fixedDt: number;
  /** Maximum accumulated time before dropping frames (prevents spiral of death) */
  maxAccumulator: number;
  /** Time scale factor (1.0 = real-time, 0.5 = half speed) */
  timeScale: number;
}

export const DEFAULT_TIMING_CONFIG: SimulationTimingConfig = {
  fixedDt: 1 / 120,      // 120Hz physics — needed for accurate ball/contact
  maxAccumulator: 0.1,    // Drop frames if > 100ms behind
  timeScale: 1.0,
};

export class SimulationClock {
  private accumulator: number = 0;
  private totalSimTime: number = 0;
  private stepCount: number = 0;
  private lastWallTime: number = 0;
  private started: boolean = false;

  public config: SimulationTimingConfig;

  constructor(config: Partial<SimulationTimingConfig> = {}) {
    this.config = { ...DEFAULT_TIMING_CONFIG, ...config };
  }

  /** Call once at start */
  start(wallTimeMs: number): void {
    this.lastWallTime = wallTimeMs;
    this.accumulator = 0;
    this.started = true;
  }

  /** Feed wall-clock time, returns number of fixed steps to execute */
  update(wallTimeMs: number): number {
    if (!this.started) {
      this.start(wallTimeMs);
      return 0;
    }

    let wallDelta = (wallTimeMs - this.lastWallTime) / 1000;
    this.lastWallTime = wallTimeMs;

    // Apply time scale
    wallDelta *= this.config.timeScale;

    // Clamp to prevent spiral of death
    if (wallDelta > this.config.maxAccumulator) {
      wallDelta = this.config.maxAccumulator;
    }

    this.accumulator += wallDelta;

    let steps = 0;
    while (this.accumulator >= this.config.fixedDt) {
      this.accumulator -= this.config.fixedDt;
      this.totalSimTime += this.config.fixedDt;
      this.stepCount++;
      steps++;
    }

    return steps;
  }

  /** Interpolation alpha for rendering between physics steps */
  getAlpha(): number {
    return this.accumulator / this.config.fixedDt;
  }

  get dt(): number { return this.config.fixedDt; }
  get time(): number { return this.totalSimTime; }
  get step(): number { return this.stepCount; }

  reset(): void {
    this.accumulator = 0;
    this.totalSimTime = 0;
    this.stepCount = 0;
    this.started = false;
  }
}
