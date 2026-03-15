// ============================================================
// Player Movement Tests
// ============================================================

import { PlayerMovementSystem } from '../src/player/PlayerMovement';
import { PlayerState, PlayerStance, PlayerRole, TeamId, createDefaultAttributes } from '../src/core/FootballWorld';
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

describe('Player Movement', () => {
  let movement: PlayerMovementSystem;

  beforeEach(() => {
    movement = new PlayerMovementSystem();
  });

  test('player with target velocity should accelerate', () => {
    const player = makePlayer();
    player.targetVelocity = new Vector3(5, 0, 0);

    for (let i = 0; i < 120; i++) { // 1 second at 120Hz
      movement.update(player, 1/120);
    }

    expect(player.currentSpeed).toBeGreaterThan(2); // ~2.5-3 m/s after 1s is realistic
    expect(player.position.x).toBeGreaterThan(1);
  });

  test('player should reach max speed', () => {
    const player = makePlayer();
    player.targetVelocity = new Vector3(20, 0, 0);

    for (let i = 0; i < 600; i++) { // 5 seconds
      movement.update(player, 1/120);
    }

    const maxSpeed = movement.getMaxSpeed({ ...player, stance: PlayerStance.Sprinting } as PlayerState);
    expect(player.currentSpeed).toBeCloseTo(maxSpeed, 0);
  });

  test('player should decelerate when target velocity is zero', () => {
    const player = makePlayer();
    player.currentSpeed = 8;
    player.targetVelocity = new Vector3(0, 0, 0);

    for (let i = 0; i < 240; i++) { // 2 seconds
      movement.update(player, 1/120);
    }

    expect(player.currentSpeed).toBeLessThan(1);
  });

  test('turning should be slower at high speed', () => {
    const standingPlayer = makePlayer();
    standingPlayer.currentSpeed = 0;
    standingPlayer.stance = PlayerStance.Idle;
    const standingRate = movement.getTurnRate(standingPlayer);

    const sprintingPlayer = makePlayer();
    sprintingPlayer.currentSpeed = 9;
    sprintingPlayer.stance = PlayerStance.Sprinting;
    const sprintRate = movement.getTurnRate(sprintingPlayer);

    expect(sprintRate).toBeLessThan(standingRate);
  });

  test('stamina should drain during sprinting', () => {
    const player = makePlayer();
    player.targetVelocity = new Vector3(20, 0, 0);

    for (let i = 0; i < 600; i++) { // 5 seconds
      movement.update(player, 1/120);
    }

    expect(player.stamina).toBeLessThan(1.0);
    expect(player.stamina).toBeGreaterThan(0.5); // shouldn't drain too fast
  });

  test('stopping distance should be proportional to v^2', () => {
    const playerSlow = makePlayer();
    playerSlow.currentSpeed = 4;
    const distSlow = movement.getStoppingDistance(playerSlow);

    const playerFast = makePlayer();
    playerFast.currentSpeed = 8;
    const distFast = movement.getStoppingDistance(playerFast);

    // v^2 ratio = 4, so stopping distance ratio should be ~4
    const ratio = distFast / distSlow;
    expect(ratio).toBeGreaterThan(3);
    expect(ratio).toBeLessThan(5);
  });

  test('locked stance should prevent movement updates', () => {
    const player = makePlayer();
    player.stance = PlayerStance.SlideTackling;
    player.stanceTimer = 0;
    player.targetVelocity = new Vector3(10, 0, 0);

    movement.update(player, 1/120);

    // Stance should still be SlideTackling
    expect(player.stance).toBe(PlayerStance.SlideTackling);
    // Speed should not increase
    expect(player.currentSpeed).toBe(0);
  });
});
