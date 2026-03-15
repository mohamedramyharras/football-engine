// ============================================================
// Player Collision System
//
// Models: body-body contact, shoulder charges, jostling,
// shielding, collision response with momentum transfer
// ============================================================

import { Vector3, clamp } from '../utils/math.js';
import { PlayerState, PlayerStance } from '../core/FootballWorld.js';

export interface CollisionConfig {
  playerRadius: number;          // collision radius (meters)
  shoulderChargeRadius: number;  // extended radius during shoulder charge
  pushForce: number;             // base push force
  strengthWeight: number;        // how much strength attribute matters
  momentumWeight: number;        // how much current speed matters
  balanceLossOnContact: number;  // balance reduction on collision
  minSeparation: number;         // minimum distance to maintain
  restitution: number;           // collision bounciness
}

export const DEFAULT_COLLISION_CONFIG: CollisionConfig = {
  playerRadius: 0.4,
  shoulderChargeRadius: 0.6,
  pushForce: 3.0,
  strengthWeight: 0.6,
  momentumWeight: 0.4,
  balanceLossOnContact: 0.15,
  minSeparation: 0.3,
  restitution: 0.3,
};

export class PlayerCollisionSystem {
  public config: CollisionConfig;

  constructor(config: Partial<CollisionConfig> = {}) {
    this.config = { ...DEFAULT_COLLISION_CONFIG, ...config };
  }

  /** Resolve all player-player collisions */
  resolveCollisions(players: PlayerState[], dt: number): void {
    const n = players.length;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        this.resolveCollisionPair(players[i], players[j], dt);
      }
    }
  }

  private resolveCollisionPair(a: PlayerState, b: PlayerState, dt: number): void {
    const diff = a.position.sub(b.position);
    const distXY = diff.lengthXY();
    const minDist = this.config.playerRadius * 2;

    if (distXY >= minDist || distXY < 0.001) return;

    // Collision detected — compute response
    const normal = new Vector3(diff.x, diff.y, 0).normalize();
    const overlap = minDist - distXY;

    // Separate players (position correction)
    const separation = normal.scale(overlap * 0.5 + this.config.minSeparation * 0.1);
    a.position.addInPlace(separation);
    b.position.subInPlace(separation);

    // Momentum-based response
    const relVel = a.velocity.sub(b.velocity);
    const relVelAlongNormal = relVel.dot(normal);

    // Only resolve if approaching
    if (relVelAlongNormal > 0) return;

    // Strength comparison determines who "wins"
    const strengthA = a.attributes.strength;
    const strengthB = b.attributes.strength;
    const momentumA = a.currentSpeed * (0.5 + strengthA * 0.5);
    const momentumB = b.currentSpeed * (0.5 + strengthB * 0.5);
    const totalMomentum = momentumA + momentumB;

    let ratioA = 0.5;
    let ratioB = 0.5;
    if (totalMomentum > 0.01) {
      ratioA = momentumB / totalMomentum; // stronger B pushes A less
      ratioB = momentumA / totalMomentum; // stronger A pushes B less
    }

    // Apply impulse
    const impulseScale = (1 + this.config.restitution) * Math.abs(relVelAlongNormal);
    a.velocity.addInPlace(normal.scale(impulseScale * ratioA));
    b.velocity.subInPlace(normal.scale(impulseScale * ratioB));

    // Update speeds to match new velocity
    a.currentSpeed = a.velocity.lengthXY();
    b.currentSpeed = b.velocity.lengthXY();

    // Balance impact
    const contactIntensity = Math.abs(relVelAlongNormal) / 5;
    a.balance = Math.max(0, a.balance - this.config.balanceLossOnContact * contactIntensity * (1 - strengthA * 0.5));
    b.balance = Math.max(0, b.balance - this.config.balanceLossOnContact * contactIntensity * (1 - strengthB * 0.5));

    // If balance drops very low, player falls
    if (a.balance < 0.1 && a.stance !== PlayerStance.Fallen) {
      a.stance = PlayerStance.Fallen;
      a.stanceTimer = 0;
      a.currentSpeed = 0;
      a.velocity.set(0, 0, 0);
    }
    if (b.balance < 0.1 && b.stance !== PlayerStance.Fallen) {
      b.stance = PlayerStance.Fallen;
      b.stanceTimer = 0;
      b.currentSpeed = 0;
      b.velocity.set(0, 0, 0);
    }

    // Shielding bonus: if player with ball is shielding, they resist more
    if (a.hasBall && a.stance === PlayerStance.Shielding) {
      b.velocity.addInPlace(normal.negate().scale(this.config.pushForce * strengthA * dt));
    }
    if (b.hasBall && b.stance === PlayerStance.Shielding) {
      a.velocity.addInPlace(normal.scale(this.config.pushForce * strengthB * dt));
    }
  }
}
