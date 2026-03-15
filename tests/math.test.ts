// ============================================================
// Vector3 / Math Utilities Tests
// ============================================================

import { Vector3, Vector2, clamp, lerp, angleDiff, gaussianRandom, degToRad, radToDeg } from '../src/utils/math';

describe('Vector3', () => {
  test('add returns correct result', () => {
    const a = new Vector3(1, 2, 3);
    const b = new Vector3(4, 5, 6);
    const c = a.add(b);
    expect(c.x).toBe(5);
    expect(c.y).toBe(7);
    expect(c.z).toBe(9);
  });

  test('sub returns correct result', () => {
    const a = new Vector3(5, 7, 9);
    const b = new Vector3(1, 2, 3);
    const c = a.sub(b);
    expect(c.x).toBe(4);
    expect(c.y).toBe(5);
    expect(c.z).toBe(6);
  });

  test('cross product is correct', () => {
    const x = new Vector3(1, 0, 0);
    const y = new Vector3(0, 1, 0);
    const z = x.cross(y);
    expect(z.x).toBeCloseTo(0);
    expect(z.y).toBeCloseTo(0);
    expect(z.z).toBeCloseTo(1);
  });

  test('dot product is correct', () => {
    const a = new Vector3(1, 2, 3);
    const b = new Vector3(4, 5, 6);
    expect(a.dot(b)).toBe(32);
  });

  test('normalize produces unit vector', () => {
    const v = new Vector3(3, 4, 0);
    const n = v.normalize();
    expect(n.length()).toBeCloseTo(1);
    expect(n.x).toBeCloseTo(0.6);
    expect(n.y).toBeCloseTo(0.8);
  });

  test('normalize of zero vector returns zero', () => {
    const v = new Vector3(0, 0, 0);
    const n = v.normalize();
    expect(n.length()).toBe(0);
  });

  test('reflect works correctly', () => {
    const v = new Vector3(1, -1, 0);
    const normal = new Vector3(0, 1, 0);
    const reflected = v.reflect(normal);
    expect(reflected.x).toBeCloseTo(1);
    expect(reflected.y).toBeCloseTo(1);
  });

  test('distanceTo computes Euclidean distance', () => {
    const a = new Vector3(0, 0, 0);
    const b = new Vector3(3, 4, 0);
    expect(a.distanceTo(b)).toBeCloseTo(5);
  });

  test('fromAngleXY creates correct vector', () => {
    const v = Vector3.fromAngleXY(0, 5);
    expect(v.x).toBeCloseTo(5);
    expect(v.y).toBeCloseTo(0);
    expect(v.z).toBe(0);

    const v2 = Vector3.fromAngleXY(Math.PI / 2, 3);
    expect(v2.x).toBeCloseTo(0);
    expect(v2.y).toBeCloseTo(3);
  });
});

describe('Math Utilities', () => {
  test('clamp works correctly', () => {
    expect(clamp(5, 0, 10)).toBe(5);
    expect(clamp(-1, 0, 10)).toBe(0);
    expect(clamp(15, 0, 10)).toBe(10);
  });

  test('lerp interpolates correctly', () => {
    expect(lerp(0, 10, 0.5)).toBe(5);
    expect(lerp(0, 10, 0)).toBe(0);
    expect(lerp(0, 10, 1)).toBe(10);
  });

  test('angleDiff returns shortest angle in [-PI, PI]', () => {
    expect(angleDiff(0, Math.PI / 2)).toBeCloseTo(Math.PI / 2);
    expect(angleDiff(0, -Math.PI / 2)).toBeCloseTo(-Math.PI / 2);
    // Wrapping: from 350° to 10° should be +20° not -340°
    expect(angleDiff(degToRad(350), degToRad(10))).toBeCloseTo(degToRad(20));
  });

  test('degToRad and radToDeg are inverses', () => {
    expect(radToDeg(degToRad(45))).toBeCloseTo(45);
    expect(degToRad(radToDeg(1))).toBeCloseTo(1);
  });

  test('gaussianRandom produces values near mean', () => {
    // Statistical test: 100 samples should have mean near 0
    let sum = 0;
    const N = 1000;
    for (let i = 0; i < N; i++) sum += gaussianRandom(0, 1);
    const mean = sum / N;
    expect(Math.abs(mean)).toBeLessThan(0.2); // loose bound
  });
});
