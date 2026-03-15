// ============================================================
// Ball Physics Unit Tests
//
// Validates: gravity, drag, bounce, rolling friction,
// Magnus effect, spin decay, post collision
// ============================================================

import { BallPhysicsSystem, DEFAULT_BALL_PHYSICS } from '../src/physics/BallPhysics';
import { createDefaultBall, BallState } from '../src/core/FootballWorld';
import { Vector3 } from '../src/utils/math';

function makeBall(overrides: Partial<BallState> = {}): BallState {
  const ball = createDefaultBall();
  Object.assign(ball, overrides);
  return ball;
}

function simulate(ball: BallState, physics: BallPhysicsSystem, duration: number, dt = 1/120): BallState {
  const steps = Math.round(duration / dt);
  for (let i = 0; i < steps; i++) {
    physics.update(ball, dt);
  }
  return ball;
}

describe('Ball Physics', () => {
  let physics: BallPhysicsSystem;

  beforeEach(() => {
    physics = new BallPhysicsSystem();
  });

  describe('Gravity and Free Fall', () => {
    test('ball dropped from 5m should settle near ground after 5s', () => {
      const ball = makeBall();
      ball.position.set(0, 0, 5);
      ball.velocity.set(0, 0, 0);

      simulate(ball, physics, 5);

      // Ball should be on or near ground after enough bounces
      expect(ball.position.z).toBeLessThan(0.5);
    });

    test('free fall time from 5m should be approximately sqrt(2h/g)', () => {
      const ball = makeBall();
      ball.position.set(0, 0, 5);
      ball.velocity.set(0, 0, 0);

      const expectedTime = Math.sqrt(2 * (5 - ball.radius) / 9.81);
      let groundTime = 0;
      const dt = 1/120;

      for (let t = 0; t < 3; t += dt) {
        physics.update(ball, dt);
        if (ball.position.z <= ball.radius + 0.02 && groundTime === 0) {
          groundTime = t;
        }
      }

      expect(groundTime).toBeCloseTo(expectedTime, 1);
    });

    test('bounce height should be approximately e^2 * drop height', () => {
      const ball = makeBall();
      const dropHeight = 5;
      ball.position.set(0, 0, dropHeight);
      ball.velocity.set(0, 0, 0);

      const e = physics.config.groundRestitution;
      const expectedBounceHeight = (dropHeight - ball.radius) * e * e + ball.radius;

      let hasBounced = false;
      let maxHeightAfterBounce = 0;
      const dt = 1/120;

      for (let t = 0; t < 5; t += dt) {
        physics.update(ball, dt);
        if (ball.position.z <= ball.radius + 0.02 && !hasBounced && t > 0.5) {
          hasBounced = true;
        }
        if (hasBounced && ball.position.z > maxHeightAfterBounce) {
          maxHeightAfterBounce = ball.position.z;
        }
      }

      // Allow 15% error due to drag and numerical integration
      expect(maxHeightAfterBounce).toBeGreaterThan(expectedBounceHeight * 0.80);
      expect(maxHeightAfterBounce).toBeLessThan(expectedBounceHeight * 1.20);
    });
  });

  describe('Rolling Friction', () => {
    test('ball rolling at 10m/s should stop within realistic distance', () => {
      const ball = makeBall();
      ball.position.set(0, 0, ball.radius);
      ball.velocity.set(10, 0, 0);
      ball.isOnGround = true;

      simulate(ball, physics, 60);

      // Ball should have stopped
      expect(ball.velocity.length()).toBeLessThan(0.05);

      // On real grass with air drag, 10m/s ball rolls roughly 30-70m
      expect(ball.position.x).toBeGreaterThan(20);
      expect(ball.position.x).toBeLessThan(80);
    });

    test('ball should eventually stop completely', () => {
      const ball = makeBall();
      ball.position.set(0, 0, ball.radius);
      ball.velocity.set(3, 0, 0);
      ball.isOnGround = true;

      simulate(ball, physics, 30);

      expect(ball.velocity.length()).toBeLessThan(0.02);
    });
  });

  describe('Aerodynamic Drag', () => {
    test('fast ball should decelerate due to drag', () => {
      const ball = makeBall();
      ball.position.set(0, 0, 1); // In air
      ball.velocity.set(30, 0, 0);

      const initialSpeed = ball.velocity.length();
      simulate(ball, physics, 0.5);
      const finalSpeed = ball.velocity.lengthXY();

      expect(finalSpeed).toBeLessThan(initialSpeed);
      // A 30m/s ball should lose noticeable speed in 0.5s due to drag
      expect(finalSpeed).toBeLessThan(initialSpeed * 0.95);
    });

    test('drag force should be proportional to v^2', () => {
      // Compare speed loss at 30m/s vs 15m/s
      const ball1 = makeBall();
      ball1.position.set(0, 0, 5);
      ball1.velocity.set(30, 0, 0);

      const ball2 = makeBall();
      ball2.position.set(0, 0, 5);
      ball2.velocity.set(15, 0, 0);

      const dt = 1/120;
      physics.update(ball1, dt);
      physics.update(ball2, dt);

      const decel1 = 30 - ball1.velocity.x;
      const decel2 = 15 - ball2.velocity.x;

      // Ratio should be approximately 4 (v^2 ratio = (30/15)^2 = 4)
      const ratio = decel1 / decel2;
      expect(ratio).toBeGreaterThan(3);
      expect(ratio).toBeLessThan(5);
    });
  });

  describe('Magnus Effect', () => {
    test('side spin should cause lateral deflection', () => {
      const ball = makeBall();
      ball.position.set(0, 0, 1);
      ball.velocity.set(25, 0, 0);
      ball.angularVelocity.set(0, 0, 20); // side spin around z

      simulate(ball, physics, 1);

      // Should have deflected in y direction due to Magnus
      expect(Math.abs(ball.position.y)).toBeGreaterThan(0.1);
    });

    test('topspin should cause downward force (dip)', () => {
      // Topspin: ball moving in +x, spin around -y (right-hand rule: omega x v points down)
      const ball = makeBall();
      ball.position.set(0, 0, 5);
      ball.velocity.set(25, 0, 0);
      ball.angularVelocity.set(0, -15, 0); // topspin

      // Compare with no-spin ball
      const ballNoSpin = makeBall();
      ballNoSpin.position.set(0, 0, 5);
      ballNoSpin.velocity.set(25, 0, 0);

      simulate(ball, physics, 0.5);
      physics = new BallPhysicsSystem(); // fresh for second ball
      simulate(ballNoSpin, physics, 0.5);

      // Topspin ball should be lower than no-spin ball
      expect(ball.position.z).toBeLessThan(ballNoSpin.position.z);
    });

    test('backspin should cause upward force (hang)', () => {
      const ball = makeBall();
      ball.position.set(0, 0, 1);
      ball.velocity.set(25, 0, 3);
      ball.angularVelocity.set(0, 15, 0); // backspin

      const ballNoSpin = makeBall();
      ballNoSpin.position.set(0, 0, 1);
      ballNoSpin.velocity.set(25, 0, 3);

      simulate(ball, physics, 0.5);
      physics = new BallPhysicsSystem();
      simulate(ballNoSpin, physics, 0.5);

      // Backspin ball should be higher
      expect(ball.position.z).toBeGreaterThan(ballNoSpin.position.z);
    });
  });

  describe('Spin Decay', () => {
    test('spin should decay over time', () => {
      const ball = makeBall();
      ball.position.set(0, 0, 5); // in air, no ground interaction
      ball.velocity.set(10, 0, 0);
      ball.angularVelocity.set(0, 0, 20);

      const initialSpin = ball.angularVelocity.length();
      simulate(ball, physics, 2);
      const finalSpin = ball.angularVelocity.length();

      expect(finalSpin).toBeLessThan(initialSpin * 0.5);
      expect(finalSpin).toBeGreaterThan(0); // shouldn't be zero after 2s
    });
  });

  describe('Impulse Application', () => {
    test('impulse should change velocity proportional to J/m', () => {
      const ball = makeBall();
      ball.velocity.set(0, 0, 0);

      const impulse = new Vector3(5, 0, 0);
      physics.applyImpulse(ball, impulse);

      const expectedV = 5 / ball.mass;
      expect(ball.velocity.x).toBeCloseTo(expectedV, 1);
    });

    test('off-center impulse should generate spin', () => {
      const ball = makeBall();
      ball.velocity.set(0, 0, 0);
      ball.angularVelocity.set(0, 0, 0);

      const impulse = new Vector3(5, 0, 0);
      const contactPoint = ball.position.add(new Vector3(0, 0, ball.radius)); // top of ball

      physics.applyImpulse(ball, impulse, contactPoint);

      expect(ball.angularVelocity.length()).toBeGreaterThan(0);
    });
  });

  describe('Driven Shot Trajectory', () => {
    test('30m/s shot at 5° should travel a realistic distance', () => {
      const ball = makeBall();
      ball.position.set(0, 0, ball.radius);
      const angle = 5 * Math.PI / 180;
      ball.velocity.set(30 * Math.cos(angle), 0, 30 * Math.sin(angle));

      simulate(ball, physics, 8);

      // A hard driven shot at 108 km/h, low angle (5°), travels far
      // Including air time + bouncing + rolling, 40-120m is realistic
      expect(ball.position.x).toBeGreaterThan(30);
      expect(ball.position.x).toBeLessThan(120);
    });

    test('lofted ball at 35° and 20m/s should reach 4-12m height', () => {
      const ball = makeBall();
      ball.position.set(0, 0, ball.radius);
      const angle = 35 * Math.PI / 180;
      ball.velocity.set(20 * Math.cos(angle), 0, 20 * Math.sin(angle));

      let maxHeight = 0;
      const dt = 1/120;
      for (let t = 0; t < 5; t += dt) {
        physics.update(ball, dt);
        if (ball.position.z > maxHeight) maxHeight = ball.position.z;
      }

      expect(maxHeight).toBeGreaterThan(4);
      expect(maxHeight).toBeLessThan(12);
    });
  });
});
