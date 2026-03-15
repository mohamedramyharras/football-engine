// ============================================================
// Football Actions Unit Tests
//
// Validates: shot types, passing, tackle foul system
// ============================================================

import { FootballActionSystem, ActionType, DEFAULT_ACTION_CONFIG } from '../src/actions/FootballActions';
import { BallPhysicsSystem } from '../src/physics/BallPhysics';
import { ContactSystem } from '../src/player/ContactSystem';
import { PlayerState, PlayerStance, PlayerRole, TeamId, BallState, createDefaultAttributes, createDefaultBall } from '../src/core/FootballWorld';
import { Vector3 } from '../src/utils/math';

function makePlayer(overrides: Partial<PlayerState> = {}): PlayerState {
  return {
    id: 0,
    teamId: TeamId.Home,
    role: PlayerRole.Striker,
    position: new Vector3(0, 0, 0),
    velocity: new Vector3(0, 0, 0),
    facingAngle: Math.PI / 2,
    stance: PlayerStance.Idle,
    stanceTimer: 0,
    stamina: 1.0,
    balance: 1.0,
    hasBall: true,
    controlQuality: 0.8,
    attributes: createDefaultAttributes(),
    currentSpeed: 0,
    targetVelocity: new Vector3(0, 0, 0),
    acceleration: 0,
    tacticalPosition: new Vector3(0, 0, 0),
    tacticalRole: PlayerRole.Striker,
    isMarking: null,
    ...overrides,
  };
}

function makeBall(overrides: Partial<BallState> = {}): BallState {
  const ball = createDefaultBall();
  Object.assign(ball, overrides);
  return ball;
}

describe('Football Actions', () => {
  let actions: FootballActionSystem;
  let ballPhysics: BallPhysicsSystem;
  let contact: ContactSystem;

  beforeEach(() => {
    ballPhysics = new BallPhysicsSystem();
    contact = new ContactSystem();
    actions = new FootballActionSystem(ballPhysics, contact);
  });

  describe('Shot Types', () => {
    test('finesse shot should have less power than power shot', () => {
      const player = makePlayer();
      const ball = makeBall();
      const target = new Vector3(0, 52.5, 1.2);

      const powerImpulse = actions.executeShot(
        player, ball, target, 0.9, 0, 0.4, 0, ActionType.Shot
      );

      const ball2 = makeBall();
      const finesseImpulse = actions.executeShot(
        player, ball2, target, 0.9, 0, 0, 0, ActionType.FinessShot
      );

      expect(finesseImpulse.length()).toBeLessThan(powerImpulse.length());
    });

    test('chip shot should have high loft', () => {
      const player = makePlayer();
      const ball = makeBall();
      const target = new Vector3(0, 52.5, 1.2);

      const chipImpulse = actions.executeShot(
        player, ball, target, 0.5, 0, 0, 0, ActionType.ChipShot
      );

      // Chip should have significant z component relative to horizontal
      const zRatio = Math.abs(chipImpulse.z) / chipImpulse.lengthXY();
      expect(zRatio).toBeGreaterThan(0.3); // at least 30% vertical vs horizontal
    });

    test('knuckle shot should have zero spin', () => {
      const player = makePlayer();
      const ball = makeBall();
      ball.angularVelocity.set(5, 5, 5);
      const target = new Vector3(0, 52.5, 1.2);

      actions.executeShot(player, ball, target, 0.95, 0, 0, 0, ActionType.KnuckleShot);

      // Knuckle shot zeros all spin
      expect(ball.angularVelocity.length()).toBe(0);
    });
  });

  describe('Passing', () => {
    test('short pass power should scale with distance', () => {
      const player = makePlayer();
      const ballNear = makeBall();
      const ballFar = makeBall();

      const nearTarget = new Vector3(5, 0, 0);
      const farTarget = new Vector3(25, 0, 0);

      const nearImpulse = actions.executePass(player, ballNear, nearTarget, ActionType.ShortPass, 0, 0);
      const farImpulse = actions.executePass(player, ballFar, farTarget, ActionType.ShortPass, 0, 0);

      expect(farImpulse.length()).toBeGreaterThan(nearImpulse.length());
    });

    test('lofted pass should have vertical component', () => {
      const player = makePlayer();
      const ball = makeBall();
      const target = new Vector3(30, 0, 0);

      const impulse = actions.executePass(player, ball, target, ActionType.LoftedPass, 0, 0);

      expect(impulse.z).toBeGreaterThan(0);
    });
  });

  describe('Tackles', () => {
    test('standing tackle should return isFoul field', () => {
      const player = makePlayer({
        position: new Vector3(0, 0, 0),
        facingAngle: 0,
        hasBall: false,
      });
      const target = makePlayer({
        id: 1,
        position: new Vector3(1, 0, 0),
        facingAngle: Math.PI,
        hasBall: true,
      });
      const ball = makeBall();
      ball.position.set(1, 0, 0.11);

      const result = actions.executeStandingTackle(player, ball, target);

      expect(typeof result.isFoul).toBe('boolean');
      expect(typeof result.success).toBe('boolean');
    });

    test('tackle from behind should have higher foul probability', () => {
      // Statistical test: run many tackles from front and behind
      let foulsFront = 0;
      let foulsBehind = 0;
      const N = 500;

      for (let i = 0; i < N; i++) {
        const ball = makeBall();
        ball.position.set(1, 0, 0.11);

        // From front: tackler facing same direction as target
        const frontTackler = makePlayer({
          position: new Vector3(2, 0, 0),
          facingAngle: Math.PI, // facing -X toward target
          hasBall: false,
          attributes: { ...createDefaultAttributes(), tackling: 0.7 },
        });
        const frontTarget = makePlayer({
          id: 1,
          position: new Vector3(1, 0, 0),
          facingAngle: 0, // facing +X (tackler coming from the front)
          hasBall: true,
        });
        const r1 = actions.executeStandingTackle(frontTackler, ball, frontTarget);
        if (r1.isFoul) foulsFront++;

        // From behind: tackler chasing target from behind
        const behindTackler = makePlayer({
          position: new Vector3(0, 0, 0),
          facingAngle: 0, // facing +X toward target's back
          hasBall: false,
          attributes: { ...createDefaultAttributes(), tackling: 0.7 },
        });
        const behindTarget = makePlayer({
          id: 2,
          position: new Vector3(1, 0, 0),
          facingAngle: 0, // facing +X (tackler coming from behind)
          hasBall: true,
        });
        const ball2 = makeBall();
        ball2.position.set(1, 0, 0.11);
        const r2 = actions.executeStandingTackle(behindTackler, ball2, behindTarget);
        if (r2.isFoul) foulsBehind++;
      }

      // Tackled from behind should produce significantly more fouls
      expect(foulsBehind).toBeGreaterThan(foulsFront);
    });

    test('sliding tackle should set SlideTackling stance', () => {
      const player = makePlayer({ position: new Vector3(0, 0, 0) });
      const ball = makeBall();
      ball.position.set(2, 0, 0.11);

      actions.executeSlidingTackle(player, ball, new Vector3(1, 0, 0));

      expect(player.stance).toBe(PlayerStance.SlideTackling);
      // Should give the player velocity (not teleport)
      expect(player.velocity.length()).toBeGreaterThan(0);
    });
  });
});
