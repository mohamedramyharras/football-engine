// ============================================================
// Vector3 - Core 3D math primitive for the football engine
// All physics/simulation math flows through this
// ============================================================

export class Vector3 {
  constructor(
    public x: number = 0,
    public y: number = 0,
    public z: number = 0
  ) {}

  clone(): Vector3 {
    return new Vector3(this.x, this.y, this.z);
  }

  set(x: number, y: number, z: number): this {
    this.x = x; this.y = y; this.z = z;
    return this;
  }

  copy(v: Vector3): this {
    this.x = v.x; this.y = v.y; this.z = v.z;
    return this;
  }

  add(v: Vector3): Vector3 {
    return new Vector3(this.x + v.x, this.y + v.y, this.z + v.z);
  }

  addInPlace(v: Vector3): this {
    this.x += v.x; this.y += v.y; this.z += v.z;
    return this;
  }

  sub(v: Vector3): Vector3 {
    return new Vector3(this.x - v.x, this.y - v.y, this.z - v.z);
  }

  subInPlace(v: Vector3): this {
    this.x -= v.x; this.y -= v.y; this.z -= v.z;
    return this;
  }

  scale(s: number): Vector3 {
    return new Vector3(this.x * s, this.y * s, this.z * s);
  }

  scaleInPlace(s: number): this {
    this.x *= s; this.y *= s; this.z *= s;
    return this;
  }

  dot(v: Vector3): number {
    return this.x * v.x + this.y * v.y + this.z * v.z;
  }

  cross(v: Vector3): Vector3 {
    return new Vector3(
      this.y * v.z - this.z * v.y,
      this.z * v.x - this.x * v.z,
      this.x * v.y - this.y * v.x
    );
  }

  length(): number {
    return Math.sqrt(this.x * this.x + this.y * this.y + this.z * this.z);
  }

  lengthSq(): number {
    return this.x * this.x + this.y * this.y + this.z * this.z;
  }

  /** Length in XY plane only (ground plane) */
  lengthXY(): number {
    return Math.sqrt(this.x * this.x + this.y * this.y);
  }

  normalize(): Vector3 {
    const len = this.length();
    if (len < 1e-10) return new Vector3(0, 0, 0);
    return this.scale(1 / len);
  }

  normalizeInPlace(): this {
    const len = this.length();
    if (len < 1e-10) { this.x = 0; this.y = 0; this.z = 0; return this; }
    this.x /= len; this.y /= len; this.z /= len;
    return this;
  }

  distanceTo(v: Vector3): number {
    const dx = this.x - v.x, dy = this.y - v.y, dz = this.z - v.z;
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }

  distanceToSq(v: Vector3): number {
    const dx = this.x - v.x, dy = this.y - v.y, dz = this.z - v.z;
    return dx * dx + dy * dy + dz * dz;
  }

  /** Distance in XY plane only */
  distanceToXY(v: Vector3): number {
    const dx = this.x - v.x;
    const dy = this.y - v.y;
    return Math.sqrt(dx * dx + dy * dy);
  }

  lerp(v: Vector3, t: number): Vector3 {
    return new Vector3(
      this.x + (v.x - this.x) * t,
      this.y + (v.y - this.y) * t,
      this.z + (v.z - this.z) * t
    );
  }

  reflect(normal: Vector3): Vector3 {
    const d = 2 * this.dot(normal);
    return this.sub(normal.scale(d));
  }

  projectOnto(v: Vector3): Vector3 {
    const denom = v.lengthSq();
    if (denom < 1e-10) return new Vector3();
    return v.scale(this.dot(v) / denom);
  }

  /** Angle in XY plane (radians, 0=+X, CCW) */
  angleXY(): number {
    return Math.atan2(this.y, this.x);
  }

  /** Angle between this and v (radians) */
  angleTo(v: Vector3): number {
    const d = this.length() * v.length();
    if (d < 1e-10) return 0;
    return Math.acos(Math.max(-1, Math.min(1, this.dot(v) / d)));
  }

  negate(): Vector3 {
    return new Vector3(-this.x, -this.y, -this.z);
  }

  isZero(epsilon: number = 1e-10): boolean {
    return this.lengthSq() < epsilon * epsilon;
  }

  toArray(): [number, number, number] {
    return [this.x, this.y, this.z];
  }

  toString(): string {
    return `(${this.x.toFixed(3)}, ${this.y.toFixed(3)}, ${this.z.toFixed(3)})`;
  }

  static get ZERO(): Vector3 { return new Vector3(0, 0, 0); }
  static get UP(): Vector3 { return new Vector3(0, 0, 1); }
  static get RIGHT(): Vector3 { return new Vector3(1, 0, 0); }
  static get FORWARD(): Vector3 { return new Vector3(0, 1, 0); }

  static fromAngleXY(angle: number, magnitude: number = 1): Vector3 {
    return new Vector3(Math.cos(angle) * magnitude, Math.sin(angle) * magnitude, 0);
  }
}

/** 2D convenience for ground-plane operations */
export class Vector2 {
  constructor(public x: number = 0, public y: number = 0) {}

  clone(): Vector2 { return new Vector2(this.x, this.y); }
  add(v: Vector2): Vector2 { return new Vector2(this.x + v.x, this.y + v.y); }
  sub(v: Vector2): Vector2 { return new Vector2(this.x - v.x, this.y - v.y); }
  scale(s: number): Vector2 { return new Vector2(this.x * s, this.y * s); }
  dot(v: Vector2): number { return this.x * v.x + this.y * v.y; }
  length(): number { return Math.sqrt(this.x * this.x + this.y * this.y); }
  lengthSq(): number { return this.x * this.x + this.y * this.y; }
  normalize(): Vector2 {
    const len = this.length();
    if (len < 1e-10) return new Vector2();
    return this.scale(1 / len);
  }
  distanceTo(v: Vector2): number { return this.sub(v).length(); }
  angleTo(v: Vector2): number { return Math.atan2(v.y - this.y, v.x - this.x); }
  toVector3(z: number = 0): Vector3 { return new Vector3(this.x, this.y, z); }
}

/** Clamp a value between min and max */
export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** Linear interpolation */
export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Smooth step interpolation */
export function smoothstep(a: number, b: number, t: number): number {
  const x = clamp((t - a) / (b - a), 0, 1);
  return x * x * (3 - 2 * x);
}

/** Convert degrees to radians */
export function degToRad(deg: number): number {
  return deg * Math.PI / 180;
}

/** Convert radians to degrees */
export function radToDeg(rad: number): number {
  return rad * 180 / Math.PI;
}

/** Shortest angle difference (radians), result in [-PI, PI] */
export function angleDiff(from: number, to: number): number {
  let d = to - from;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

/** Random float in [min, max) */
export function randomRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

/** Gaussian random (Box-Muller) */
export function gaussianRandom(mean: number = 0, stddev: number = 1): number {
  let u1 = Math.random();
  if (u1 < 1e-15) u1 = 1e-15; // prevent log(0)
  const u2 = Math.random();
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  return mean + z * stddev;
}
