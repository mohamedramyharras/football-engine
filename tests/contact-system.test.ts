// ============================================================
// Contact System Unit Tests
//
// Validates: contact quality, first touch, ball height impact,
// sprint penalty, directional cushioning, headers
// ============================================================

import { ContactSystem, ContactSurface } from '../src/player/ContactSystem';
import { PlayerState, PlayerStance, PlayerRole, TeamId, BallState, createDefaultAttributes, createDefaultBall } from '../src/core/FootballWorld';
import { Vector3 } from '../src/utils/math';

function makePlayer(overrides: Partial<PlayerState> = {}): PlayerState {
  return {
    id: 0,
    teamId: TeamId.Home,
    role: PlayerRole.CentralMidfield,
    position: new Vector3(0, 0, 0),
    velocity: new Vector3(0, 0, 0),
    facingAngle: 0,
    stance: PlayerStance.Idle,
    stanceTimer: 0,
    stamina: 1.0,
    balance: 1.0,
    hasBall: false,
    controlQuality: 0,
    attributes: createDefaultAttributes(),
    currentSpeed: 0,
    targetVelocity: new Vector3(0, 0, 0),
    acceleration: 0,
    tacticalPosition: new Vector3(0, 0, 0),
    tacticalRole: PlayerRole.CentralMidfield,
    isMarking: null,
    ...overrides,
  };
}

function makeBall(overrides: Partial<BallState> = {}): BallState {
  const ball = createDefaultBall();
  Object.assign(ball, overrides);
  return ball;
}

describe('Contact System', () => {
  let contact: ContactSystem;

  beforeEach(() => {
    contact = new ContactSystem();
  });

  describe('Contact Quality', () => {
    test('stationary player facing ball should have high quality', () => {
      const player = makePlayer({ facingAngle: Math.PI }); // facing -X
      const ball = makeBall();
      ball.position.set(-5, 0, 0.11);
      ball.velocity.set(10, 0, 0); // ball coming from -X

      const quality = contact.calculateContactQuality(player, ball, ContactSurface.Instep, 0);
      expect(quality).toBeGreaterThan(0.6);
    });

    test('sprinting player should have lower contact quality', () => {
      const standing = makePlayer({ facingAngle: Math.PI });
      const sprinting = makePlayer({
        facingAngle: Math.PI,
        currentSpeed: 8,
        velocity: new Vector3(-8, 0, 0),
      });

      const ball = makeBall();
      ball.position.set(-2, 0, 0.11);
      ball.velocity.set(10, 0, 0);

      const qStanding = contact.calculateContactQuality(standing, ball, ContactSurface.Instep, 0);
      const qSprinting = contact.calculateContactQuality(sprinting, ball, ContactSurface.Instep, 0);

      expect(qSprinting).toBeLessThan(qStanding);
      // Sprint penalty should be significant at 8 m/s
      expect(qStanding - qSprinting).toBeGreaterThan(0.1);
    });

    test('high aerial ball should degrade contact quality', () => {
      const player = makePlayer({ facingAngle: Math.PI });

      const groundBall = makeBall();
      groundBall.position.set(-2, 0, 0.11);
      groundBall.velocity.set(10, 0, 0);

      const aerialBall = makeBall();
      aerialBall.position.set(-2, 0, 2.5);
      aerialBall.velocity.set(10, 0, -5); // dropping

      const qGround = contact.calculateContactQuality(player, groundBall, ContactSurface.Instep, 0);
      const qAerial = contact.calculateContactQuality(player, aerialBall, ContactSurface.Chest, 0);

      expect(qAerial).toBeLessThan(qGround);
    });

    test('defender pressure should reduce quality', () => {
      const player = makePlayer({ facingAngle: Math.PI });
      const ball = makeBall();
      ball.position.set(-2, 0, 0.11);
      ball.velocity.set(10, 0, 0);

      const qNoPress = contact.calculateContactQuality(player, ball, ContactSurface.Instep, 0);
      const qPressure = contact.calculateContactQuality(player, ball, ContactSurface.Instep, 0.8);

      expect(qPressure).toBeLessThan(qNoPress);
      expect(qNoPress - qPressure).toBeGreaterThan(0.1);
    });

    test('different surfaces have different quality modifiers', () => {
      const player = makePlayer({ facingAngle: Math.PI });
      const ball = makeBall();
      ball.position.set(-2, 0, 0.11);
      ball.velocity.set(5, 0, 0);

      const qInstep = contact.calculateContactQuality(player, ball, ContactSurface.Instep, 0);
      const qShin = contact.calculateContactQuality(player, ball, ContactSurface.Shin, 0);
      const qChest = contact.calculateContactQuality(player, ball, ContactSurface.Chest, 0);

      expect(qInstep).toBeGreaterThan(qChest);
      expect(qChest).toBeGreaterThan(qShin);
    });
  });

  describe('First Touch', () => {
    test('high quality touch should retain control', () => {
      const player = makePlayer({
        facingAngle: Math.PI,
        attributes: { ...createDefaultAttributes(), ballControl: 0.9 },
      });
      const ball = makeBall();
      ball.position.set(-1, 0, 0.11);
      ball.velocity.set(8, 0, 0);

      const result = contact.processFirstTouch(player, ball, new Vector3(-1, 0, 0), ContactSurface.Instep, 0);
      expect(result.controlRetained).toBe(true);
      expect(result.contactQuality).toBeGreaterThan(0.4);
    });

    test('first touch should reduce ball speed', () => {
      const player = makePlayer({ facingAngle: Math.PI });
      const ball = makeBall();
      ball.position.set(-1, 0, 0.11);
      ball.velocity.set(15, 0, 0);

      const result = contact.processFirstTouch(player, ball, new Vector3(-1, 0, 0), ContactSurface.Instep, 0);
      expect(result.newBallVelocity.length()).toBeLessThan(15);
    });

    test('header should generate spin', () => {
      const player = makePlayer({ facingAngle: 0 });
      const ball = makeBall();
      ball.position.set(1, 0, 1.8);
      ball.velocity.set(-5, 0, -3);

      const result = contact.processHeader(player, ball, new Vector3(1, 0, 0), 0, false);
      expect(result.newBallSpin.length()).toBeGreaterThan(0);
    });
  });
});
