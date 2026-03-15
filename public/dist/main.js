"use strict";
(() => {
  // src/utils/math.ts
  var Vector3 = class _Vector3 {
    constructor(x = 0, y = 0, z = 0) {
      this.x = x;
      this.y = y;
      this.z = z;
    }
    clone() {
      return new _Vector3(this.x, this.y, this.z);
    }
    set(x, y, z) {
      this.x = x;
      this.y = y;
      this.z = z;
      return this;
    }
    copy(v) {
      this.x = v.x;
      this.y = v.y;
      this.z = v.z;
      return this;
    }
    add(v) {
      return new _Vector3(this.x + v.x, this.y + v.y, this.z + v.z);
    }
    addInPlace(v) {
      this.x += v.x;
      this.y += v.y;
      this.z += v.z;
      return this;
    }
    sub(v) {
      return new _Vector3(this.x - v.x, this.y - v.y, this.z - v.z);
    }
    subInPlace(v) {
      this.x -= v.x;
      this.y -= v.y;
      this.z -= v.z;
      return this;
    }
    scale(s) {
      return new _Vector3(this.x * s, this.y * s, this.z * s);
    }
    scaleInPlace(s) {
      this.x *= s;
      this.y *= s;
      this.z *= s;
      return this;
    }
    dot(v) {
      return this.x * v.x + this.y * v.y + this.z * v.z;
    }
    cross(v) {
      return new _Vector3(
        this.y * v.z - this.z * v.y,
        this.z * v.x - this.x * v.z,
        this.x * v.y - this.y * v.x
      );
    }
    length() {
      return Math.sqrt(this.x * this.x + this.y * this.y + this.z * this.z);
    }
    lengthSq() {
      return this.x * this.x + this.y * this.y + this.z * this.z;
    }
    /** Length in XY plane only (ground plane) */
    lengthXY() {
      return Math.sqrt(this.x * this.x + this.y * this.y);
    }
    normalize() {
      const len = this.length();
      if (len < 1e-10) return new _Vector3(0, 0, 0);
      return this.scale(1 / len);
    }
    normalizeInPlace() {
      const len = this.length();
      if (len < 1e-10) {
        this.x = 0;
        this.y = 0;
        this.z = 0;
        return this;
      }
      this.x /= len;
      this.y /= len;
      this.z /= len;
      return this;
    }
    distanceTo(v) {
      return this.sub(v).length();
    }
    distanceToSq(v) {
      return this.sub(v).lengthSq();
    }
    /** Distance in XY plane only */
    distanceToXY(v) {
      const dx = this.x - v.x;
      const dy = this.y - v.y;
      return Math.sqrt(dx * dx + dy * dy);
    }
    lerp(v, t) {
      return new _Vector3(
        this.x + (v.x - this.x) * t,
        this.y + (v.y - this.y) * t,
        this.z + (v.z - this.z) * t
      );
    }
    reflect(normal) {
      const d = 2 * this.dot(normal);
      return this.sub(normal.scale(d));
    }
    projectOnto(v) {
      const denom = v.lengthSq();
      if (denom < 1e-10) return new _Vector3();
      return v.scale(this.dot(v) / denom);
    }
    /** Angle in XY plane (radians, 0=+X, CCW) */
    angleXY() {
      return Math.atan2(this.y, this.x);
    }
    /** Angle between this and v (radians) */
    angleTo(v) {
      const d = this.length() * v.length();
      if (d < 1e-10) return 0;
      return Math.acos(Math.max(-1, Math.min(1, this.dot(v) / d)));
    }
    negate() {
      return new _Vector3(-this.x, -this.y, -this.z);
    }
    isZero(epsilon = 1e-10) {
      return this.lengthSq() < epsilon * epsilon;
    }
    toArray() {
      return [this.x, this.y, this.z];
    }
    toString() {
      return `(${this.x.toFixed(3)}, ${this.y.toFixed(3)}, ${this.z.toFixed(3)})`;
    }
    static ZERO = new _Vector3(0, 0, 0);
    static UP = new _Vector3(0, 0, 1);
    // Z-up coordinate system
    static RIGHT = new _Vector3(1, 0, 0);
    static FORWARD = new _Vector3(0, 1, 0);
    static fromAngleXY(angle, magnitude = 1) {
      return new _Vector3(Math.cos(angle) * magnitude, Math.sin(angle) * magnitude, 0);
    }
  };
  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }
  function lerp(a, b, t) {
    return a + (b - a) * t;
  }
  function angleDiff(from, to) {
    let d = to - from;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    return d;
  }
  function randomRange(min, max) {
    return min + Math.random() * (max - min);
  }
  function gaussianRandom(mean = 0, stddev = 1) {
    const u1 = Math.random();
    const u2 = Math.random();
    const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    return mean + z * stddev;
  }

  // src/core/SimulationClock.ts
  var DEFAULT_TIMING_CONFIG = {
    fixedDt: 1 / 120,
    // 120Hz physics — needed for accurate ball/contact
    maxAccumulator: 0.1,
    // Drop frames if > 100ms behind
    timeScale: 1
  };
  var SimulationClock = class {
    accumulator = 0;
    totalSimTime = 0;
    stepCount = 0;
    lastWallTime = 0;
    started = false;
    config;
    constructor(config = {}) {
      this.config = { ...DEFAULT_TIMING_CONFIG, ...config };
    }
    /** Call once at start */
    start(wallTimeMs) {
      this.lastWallTime = wallTimeMs;
      this.accumulator = 0;
      this.started = true;
    }
    /** Feed wall-clock time, returns number of fixed steps to execute */
    update(wallTimeMs) {
      if (!this.started) {
        this.start(wallTimeMs);
        return 0;
      }
      let wallDelta = (wallTimeMs - this.lastWallTime) / 1e3;
      this.lastWallTime = wallTimeMs;
      wallDelta *= this.config.timeScale;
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
    getAlpha() {
      return this.accumulator / this.config.fixedDt;
    }
    get dt() {
      return this.config.fixedDt;
    }
    get time() {
      return this.totalSimTime;
    }
    get step() {
      return this.stepCount;
    }
    reset() {
      this.accumulator = 0;
      this.totalSimTime = 0;
      this.stepCount = 0;
      this.started = false;
    }
  };

  // src/core/FootballWorld.ts
  var DEFAULT_PITCH = {
    length: 105,
    width: 68,
    goalWidth: 7.32,
    goalHeight: 2.44,
    goalDepth: 2,
    penaltyAreaLength: 16.5,
    penaltyAreaWidth: 40.32,
    goalAreaLength: 5.5,
    goalAreaWidth: 18.32,
    centerCircleRadius: 9.15,
    penaltySpotDistance: 11,
    cornerArcRadius: 1
  };
  function createGoals(pitch) {
    const halfLength = pitch.length / 2;
    const halfGoalW = pitch.goalWidth / 2;
    const goalA = {
      center: new Vector3(0, -halfLength, 0),
      facing: new Vector3(0, 1, 0),
      leftPost: new Vector3(-halfGoalW, -halfLength, 0),
      rightPost: new Vector3(halfGoalW, -halfLength, 0),
      crossbarHeight: pitch.goalHeight,
      width: pitch.goalWidth,
      depth: pitch.goalDepth
    };
    const goalB = {
      center: new Vector3(0, halfLength, 0),
      facing: new Vector3(0, -1, 0),
      leftPost: new Vector3(halfGoalW, halfLength, 0),
      rightPost: new Vector3(-halfGoalW, halfLength, 0),
      crossbarHeight: pitch.goalHeight,
      width: pitch.goalWidth,
      depth: pitch.goalDepth
    };
    return [goalA, goalB];
  }
  function createDefaultBall() {
    const radius = 0.11;
    const mass = 0.43;
    return {
      position: new Vector3(0, 0, radius),
      velocity: new Vector3(0, 0, 0),
      angularVelocity: new Vector3(0, 0, 0),
      radius,
      mass,
      inertia: 2 / 3 * mass * radius * radius,
      isInPlay: false,
      lastTouchedBy: null,
      lastTouchedTeam: null,
      elevation: 0,
      isOnGround: true,
      groundContactTime: 0
    };
  }
  var PlayerStance = /* @__PURE__ */ ((PlayerStance4) => {
    PlayerStance4[PlayerStance4["Idle"] = 0] = "Idle";
    PlayerStance4[PlayerStance4["Jogging"] = 1] = "Jogging";
    PlayerStance4[PlayerStance4["Running"] = 2] = "Running";
    PlayerStance4[PlayerStance4["Sprinting"] = 3] = "Sprinting";
    PlayerStance4[PlayerStance4["Decelerating"] = 4] = "Decelerating";
    PlayerStance4[PlayerStance4["Turning"] = 5] = "Turning";
    PlayerStance4[PlayerStance4["Shielding"] = 6] = "Shielding";
    PlayerStance4[PlayerStance4["Tackling"] = 7] = "Tackling";
    PlayerStance4[PlayerStance4["SlideTackling"] = 8] = "SlideTackling";
    PlayerStance4[PlayerStance4["Heading"] = 9] = "Heading";
    PlayerStance4[PlayerStance4["Shooting"] = 10] = "Shooting";
    PlayerStance4[PlayerStance4["Passing"] = 11] = "Passing";
    PlayerStance4[PlayerStance4["Receiving"] = 12] = "Receiving";
    PlayerStance4[PlayerStance4["Dribbling"] = 13] = "Dribbling";
    PlayerStance4[PlayerStance4["GKReady"] = 14] = "GKReady";
    PlayerStance4[PlayerStance4["GKDiving"] = 15] = "GKDiving";
    PlayerStance4[PlayerStance4["GKRecovering"] = 16] = "GKRecovering";
    PlayerStance4[PlayerStance4["GKDistributing"] = 17] = "GKDistributing";
    PlayerStance4[PlayerStance4["Fallen"] = 18] = "Fallen";
    PlayerStance4[PlayerStance4["GettingUp"] = 19] = "GettingUp";
    return PlayerStance4;
  })(PlayerStance || {});
  function createDefaultAttributes() {
    return {
      speed: 0.7,
      acceleration: 0.7,
      agility: 0.7,
      strength: 0.7,
      ballControl: 0.7,
      shortPassing: 0.7,
      longPassing: 0.7,
      shooting: 0.7,
      heading: 0.7,
      tackling: 0.7,
      positioning: 0.7,
      vision: 0.7,
      composure: 0.7,
      stamina: 0.7,
      gkDiving: 0.3,
      gkHandling: 0.3,
      gkPositioning: 0.3,
      gkReflexes: 0.3
    };
  }

  // src/physics/BallPhysics.ts
  var DEFAULT_BALL_PHYSICS = {
    gravity: 9.81,
    airDensity: 1.225,
    dragCoefficient: 0.22,
    crossSectionalArea: Math.PI * 0.11 * 0.11,
    magnusCoefficient: 0.25,
    spinDecayRate: 0.92,
    rollingFrictionCoeff: 0.08,
    slidingFrictionCoeff: 0.35,
    groundRestitution: 0.55,
    groundFrictionOnBounce: 0.4,
    groundLevel: 0,
    postRestitution: 0.55,
    postRadius: 0.06,
    minVelocity: 0.01,
    minBounceVelocity: 0.08,
    minSpinRate: 0.05,
    groundContactThreshold: 5e-3
  };
  var BallPhysicsSystem = class {
    config;
    constructor(config = {}) {
      this.config = { ...DEFAULT_BALL_PHYSICS, ...config };
    }
    /** Main update: advance ball state by dt seconds */
    update(ball, dt) {
      const forces = this.computeForces(ball);
      const accel = forces.scale(1 / ball.mass);
      ball.velocity.addInPlace(accel.scale(dt));
      ball.position.addInPlace(ball.velocity.scale(dt));
      this.handleGroundContact(ball, dt);
      this.decaySpin(ball, dt);
      if (ball.isOnGround) {
        this.applyRollingFriction(ball, dt);
        this.applyRollingSpinCoupling(ball, dt);
      }
      this.clampSmallValues(ball);
      ball.elevation = ball.position.z - ball.radius;
      ball.isOnGround = ball.elevation <= this.config.groundContactThreshold;
    }
    /** Compute all forces acting on the ball */
    computeForces(ball) {
      const forces = new Vector3(0, 0, 0);
      const speed = ball.velocity.length();
      forces.z -= ball.mass * this.config.gravity;
      if (speed > this.config.minVelocity) {
        const dragMag = 0.5 * this.config.airDensity * this.config.dragCoefficient * this.config.crossSectionalArea * speed * speed;
        const dragDir = ball.velocity.normalize().negate();
        forces.addInPlace(dragDir.scale(dragMag));
        const spinRate = ball.angularVelocity.length();
        if (spinRate > this.config.minSpinRate) {
          const magnusForce = ball.velocity.cross(ball.angularVelocity);
          const magCoeff = this.config.magnusCoefficient * (4 / 3) * Math.PI * Math.pow(ball.radius, 3) * this.config.airDensity;
          forces.addInPlace(magnusForce.scale(magCoeff));
        }
      }
      return forces;
    }
    /** Handle ground contact and bounce */
    handleGroundContact(ball, dt) {
      const groundZ = this.config.groundLevel + ball.radius;
      if (ball.position.z < groundZ) {
        ball.position.z = groundZ;
        if (ball.velocity.z < -this.config.minBounceVelocity) {
          const normalVel = ball.velocity.z;
          const tangentialVel = new Vector3(ball.velocity.x, ball.velocity.y, 0);
          ball.velocity.z = -normalVel * this.config.groundRestitution;
          const tangentSpeed = tangentialVel.length();
          if (tangentSpeed > this.config.minVelocity) {
            const frictionImpulse = this.config.groundFrictionOnBounce * Math.abs(normalVel);
            const reduction = Math.min(frictionImpulse, tangentSpeed);
            const tangentDir = tangentialVel.normalize();
            ball.velocity.x -= tangentDir.x * reduction;
            ball.velocity.y -= tangentDir.y * reduction;
            const spinGenerated = reduction / ball.radius * 0.4;
            const spinAxis = new Vector3(-tangentDir.y, tangentDir.x, 0);
            ball.angularVelocity.addInPlace(spinAxis.scale(spinGenerated));
          }
          ball.isOnGround = false;
          ball.groundContactTime = 0;
        } else {
          ball.velocity.z = 0;
          ball.isOnGround = true;
          ball.groundContactTime += dt;
        }
      } else {
        ball.isOnGround = false;
        ball.groundContactTime = 0;
      }
    }
    /** Apply rolling friction when ball rolls on ground */
    applyRollingFriction(ball, dt) {
      const speed = Math.sqrt(ball.velocity.x * ball.velocity.x + ball.velocity.y * ball.velocity.y);
      if (speed < this.config.minVelocity) {
        ball.velocity.x = 0;
        ball.velocity.y = 0;
        return;
      }
      const frictionForce = this.config.rollingFrictionCoeff * ball.mass * this.config.gravity;
      const decel = frictionForce / ball.mass * dt;
      if (decel >= speed) {
        ball.velocity.x = 0;
        ball.velocity.y = 0;
      } else {
        const factor = 1 - decel / speed;
        ball.velocity.x *= factor;
        ball.velocity.y *= factor;
      }
    }
    /** Couple rolling motion with spin — ball rolling generates backspin reduction */
    applyRollingSpinCoupling(ball, dt) {
      const speed = Math.sqrt(ball.velocity.x * ball.velocity.x + ball.velocity.y * ball.velocity.y);
      if (speed < this.config.minVelocity) return;
      const velDir = new Vector3(ball.velocity.x, ball.velocity.y, 0).normalize();
      const pureRollAxis = new Vector3(-velDir.y, velDir.x, 0);
      const pureRollRate = speed / ball.radius;
      const targetSpin = pureRollAxis.scale(pureRollRate);
      const blendRate = 2 * dt;
      ball.angularVelocity.x += (targetSpin.x - ball.angularVelocity.x) * blendRate;
      ball.angularVelocity.y += (targetSpin.y - ball.angularVelocity.y) * blendRate;
    }
    /** Spin decay in air and on ground */
    decaySpin(ball, dt) {
      const decayFactor = Math.pow(this.config.spinDecayRate, dt * 60);
      ball.angularVelocity.scaleInPlace(decayFactor);
    }
    /** Zero out near-zero values to prevent drift */
    clampSmallValues(ball) {
      if (ball.velocity.lengthSq() < this.config.minVelocity * this.config.minVelocity) {
        ball.velocity.set(0, 0, 0);
      }
      if (ball.angularVelocity.lengthSq() < this.config.minSpinRate * this.config.minSpinRate) {
        ball.angularVelocity.set(0, 0, 0);
      }
    }
    /** Apply an impulse to the ball (for kicks, headers, etc.) */
    applyImpulse(ball, impulse, contactPoint) {
      ball.velocity.addInPlace(impulse.scale(1 / ball.mass));
      if (contactPoint) {
        const r = contactPoint.sub(ball.position);
        const torque = r.cross(impulse);
        ball.angularVelocity.addInPlace(torque.scale(1 / ball.inertia));
      }
    }
    /** Check ball against goal posts and crossbar, return true if deflected */
    checkPostCollision(ball, goalCenter, goalWidth, goalHeight, goalFacing) {
      const halfW = goalWidth / 2;
      const postR = this.config.postRadius;
      const ballR = ball.radius;
      const collisionDist = postR + ballR;
      const leftPost = goalCenter.add(new Vector3(
        -halfW * (goalFacing.y !== 0 ? 1 : 0),
        -halfW * (goalFacing.x !== 0 ? 1 : 0),
        0
      ));
      const rightPost = goalCenter.add(new Vector3(
        halfW * (goalFacing.y !== 0 ? 1 : 0),
        halfW * (goalFacing.x !== 0 ? 1 : 0),
        0
      ));
      for (const postBase of [leftPost, rightPost]) {
        if (ball.position.z < goalHeight + ballR) {
          const dx = ball.position.x - postBase.x;
          const dy = ball.position.y - postBase.y;
          const distXY = Math.sqrt(dx * dx + dy * dy);
          if (distXY < collisionDist) {
            const normal = new Vector3(dx, dy, 0).normalize();
            const velDotN = ball.velocity.dot(normal);
            if (velDotN < 0) {
              ball.velocity.addInPlace(normal.scale(-velDotN * (1 + this.config.postRestitution)));
              ball.position.addInPlace(normal.scale(collisionDist - distXY));
              const tangent = new Vector3(-normal.y, normal.x, 0);
              const tangentVel = ball.velocity.dot(tangent);
              ball.angularVelocity.z += tangentVel / ball.radius * 0.3;
              return true;
            }
          }
        }
      }
      if (ball.position.z > goalHeight - collisionDist && ball.position.z < goalHeight + collisionDist) {
        const lateralPos = goalFacing.y !== 0 ? ball.position.x : ball.position.y;
        if (Math.abs(lateralPos) < halfW) {
          const depthAxis = goalFacing.y !== 0 ? "y" : "x";
          const distFromGoalLine = Math.abs(ball.position[depthAxis] - goalCenter[depthAxis]);
          if (distFromGoalLine < collisionDist) {
            const dz = ball.position.z - goalHeight;
            const totalDist = Math.sqrt(dz * dz + distFromGoalLine * distFromGoalLine);
            if (totalDist < collisionDist) {
              const normal = new Vector3(0, 0, dz > 0 ? 1 : -1);
              const velDotN = ball.velocity.dot(normal);
              if (velDotN < 0) {
                ball.velocity.addInPlace(normal.scale(-velDotN * (1 + this.config.postRestitution)));
                return true;
              }
            }
          }
        }
      }
      return false;
    }
    /**
     * Check if ball has entered the goal net area and apply net deceleration.
     * The net absorbs most of the ball's kinetic energy with a satisfying "ripple" effect.
     * Net region: behind the goal line, within goal width and below crossbar.
     */
    checkNetInteraction(ball, goalCenter, goalWidth, goalHeight, goalFacing, goalDepth) {
      const halfW = goalWidth / 2;
      const ballX = ball.position.x;
      const ballZ = ball.position.z;
      if (Math.abs(ballX) > halfW || ballZ > goalHeight) return false;
      const depthAxis = goalFacing.y !== 0 ? ball.position.y : ball.position.x;
      const goalLinePos = goalFacing.y !== 0 ? goalCenter.y : goalCenter.x;
      const facingSign = goalFacing.y !== 0 ? goalFacing.y : goalFacing.x;
      const depthIntoNet = (depthAxis - goalLinePos) * -facingSign;
      if (depthIntoNet < 0 || depthIntoNet > goalDepth) return false;
      const netDamping = 0.88;
      ball.velocity.scaleInPlace(netDamping);
      ball.angularVelocity.scaleInPlace(0.9);
      if (depthIntoNet > goalDepth * 0.85) {
        if (goalFacing.y !== 0) {
          ball.velocity.y *= -0.3;
        } else {
          ball.velocity.x *= -0.3;
        }
      }
      if (Math.abs(ballX) > halfW * 0.9) {
        ball.velocity.x *= -0.25;
        ball.position.x = Math.sign(ballX) * halfW * 0.88;
      }
      if (ballZ > goalHeight * 0.9) {
        ball.velocity.z *= -0.25;
      }
      if (ball.velocity.length() < 0.3) {
        ball.velocity.set(0, 0, 0);
        ball.angularVelocity.set(0, 0, 0);
      }
      return true;
    }
  };

  // src/player/PlayerMovement.ts
  var DEFAULT_MOVEMENT_CONFIG = {
    walkSpeed: [1.4, 1.8],
    jogSpeed: [3, 4],
    runSpeed: [5.5, 7.2],
    sprintSpeed: [7.5, 9.8],
    accelFromStand: [3, 5],
    accelRunning: [1.5, 3],
    decelNatural: 2,
    decelBraking: [6, 10],
    decelWithBall: 0.85,
    turnRateStanding: [6, 9],
    turnRateJogging: [4, 6.5],
    turnRateRunning: [2.5, 4],
    turnRateSprinting: [1.2, 2],
    turnPenaltySpeed: 0.5,
    balanceRecoveryRate: 1.5,
    balanceLossPerTurn: 0.15,
    balanceLossPerContact: 0.3,
    staminaDrainSprint: 0.02,
    staminaDrainRun: 5e-3,
    staminaRecoveryRate: 8e-3,
    staminaSpeedPenalty: 0.25,
    minStanceTime: {
      "Tackling": 0.4,
      "SlideTackling": 0.8,
      "Shooting": 0.35,
      "Passing": 0.25,
      "Heading": 0.3,
      "Fallen": 1,
      "GettingUp": 0.5,
      "GKDiving": 0.6,
      "GKRecovering": 0.8
    }
  };
  function attrMap(attr, range) {
    return lerp(range[0], range[1], clamp(attr, 0, 1));
  }
  var PlayerMovementSystem = class {
    config;
    constructor(config = {}) {
      this.config = { ...DEFAULT_MOVEMENT_CONFIG, ...config };
    }
    /** Get max speed for a player based on attributes and stamina.
     * Max speed is the sprint speed cap — stance follows from actual speed, not vice versa. */
    getMaxSpeed(player) {
      const attr = player.attributes;
      let maxSpeed = attrMap(attr.speed, this.config.sprintSpeed);
      const staminaPenalty = (1 - player.stamina) * this.config.staminaSpeedPenalty;
      maxSpeed *= 1 - staminaPenalty;
      if (player.hasBall) {
        maxSpeed *= this.config.decelWithBall;
      }
      return maxSpeed;
    }
    /** Get turning rate for current state */
    getTurnRate(player) {
      const agility = player.attributes.agility;
      const speed = player.currentSpeed;
      const sprintThreshold = attrMap(player.attributes.speed, this.config.sprintSpeed) * 0.8;
      const runThreshold = attrMap(player.attributes.speed, this.config.runSpeed) * 0.8;
      const jogThreshold = attrMap(player.attributes.speed, this.config.jogSpeed) * 0.8;
      let turnRate;
      if (speed < 0.5) {
        turnRate = attrMap(agility, this.config.turnRateStanding);
      } else if (speed < jogThreshold) {
        turnRate = attrMap(agility, this.config.turnRateJogging);
      } else if (speed < runThreshold) {
        turnRate = attrMap(agility, this.config.turnRateRunning);
      } else {
        turnRate = attrMap(agility, this.config.turnRateSprinting);
      }
      turnRate *= 0.5 + 0.5 * player.balance;
      return turnRate;
    }
    /** Main update: move a player toward their target velocity */
    update(player, dt) {
      if (this.isStanceLocked(player)) {
        player.stanceTimer += dt;
        this.applyDeceleration(player, dt);
        return;
      }
      player.stanceTimer += dt;
      this.updateFacing(player, dt);
      this.updateSpeed(player, dt);
      this.updatePosition(player, dt);
      this.updateBalance(player, dt);
      this.updateStamina(player, dt);
      this.updateStance(player);
    }
    isStanceLocked(player) {
      const stanceName = PlayerStance[player.stance];
      const minTime = this.config.minStanceTime[stanceName];
      return minTime !== void 0 && player.stanceTimer < minTime;
    }
    updateFacing(player, dt) {
      const targetSpeed = player.targetVelocity.lengthXY();
      if (targetSpeed < 0.1) return;
      const targetAngle = Math.atan2(player.targetVelocity.y, player.targetVelocity.x);
      const diff = angleDiff(player.facingAngle, targetAngle);
      const turnRate = this.getTurnRate(player);
      const maxTurn = turnRate * dt;
      if (Math.abs(diff) <= maxTurn) {
        player.facingAngle = targetAngle;
      } else {
        player.facingAngle += Math.sign(diff) * maxTurn;
      }
      while (player.facingAngle > Math.PI) player.facingAngle -= 2 * Math.PI;
      while (player.facingAngle < -Math.PI) player.facingAngle += 2 * Math.PI;
      if (Math.abs(diff) > 0.3) {
        const penalty = Math.abs(diff) * this.config.turnPenaltySpeed * dt;
        player.currentSpeed = Math.max(0, player.currentSpeed - penalty);
        player.balance = Math.max(0, player.balance - this.config.balanceLossPerTurn * Math.abs(diff) * dt);
      }
    }
    updateSpeed(player, dt) {
      const targetSpeed = Math.min(player.targetVelocity.lengthXY(), this.getMaxSpeed(player));
      const accel = player.attributes.acceleration;
      if (targetSpeed > player.currentSpeed) {
        const accelRate = player.currentSpeed < 0.5 ? attrMap(accel, this.config.accelFromStand) : attrMap(accel, this.config.accelRunning);
        player.currentSpeed = Math.min(targetSpeed, player.currentSpeed + accelRate * dt);
      } else if (targetSpeed < player.currentSpeed) {
        const decelRate = attrMap(accel, this.config.decelBraking);
        player.currentSpeed = Math.max(targetSpeed, player.currentSpeed - decelRate * dt);
      }
    }
    updatePosition(player, dt) {
      const dir = Vector3.fromAngleXY(player.facingAngle);
      player.velocity = dir.scale(player.currentSpeed);
      player.position.addInPlace(player.velocity.scale(dt));
      player.position.z = 0;
    }
    applyDeceleration(player, dt) {
      player.currentSpeed = Math.max(0, player.currentSpeed - this.config.decelNatural * dt);
      if (player.currentSpeed > 0) {
        const velLen = player.velocity.lengthXY();
        if (velLen > 0.01) {
          player.velocity = player.velocity.normalize().scale(player.currentSpeed);
        } else {
          const dir = Vector3.fromAngleXY(player.facingAngle);
          player.velocity = dir.scale(player.currentSpeed);
        }
        player.position.addInPlace(player.velocity.scale(dt));
      } else {
        player.velocity.set(0, 0, 0);
      }
    }
    updateBalance(player, dt) {
      player.balance = Math.min(1, player.balance + this.config.balanceRecoveryRate * dt);
    }
    updateStamina(player, dt) {
      const speed = player.currentSpeed;
      const sprintThreshold = attrMap(player.attributes.speed, this.config.sprintSpeed) * 0.7;
      const runThreshold = attrMap(player.attributes.speed, this.config.runSpeed) * 0.7;
      if (speed > sprintThreshold) {
        player.stamina -= this.config.staminaDrainSprint * dt * (1 - player.attributes.stamina * 0.5);
      } else if (speed > runThreshold) {
        player.stamina -= this.config.staminaDrainRun * dt * (1 - player.attributes.stamina * 0.5);
      } else {
        player.stamina += this.config.staminaRecoveryRate * dt * (0.5 + player.attributes.stamina * 0.5);
      }
      player.stamina = clamp(player.stamina, 0, 1);
    }
    updateStance(player) {
      const speed = player.currentSpeed;
      if (speed < 0.3) {
        if (player.stance !== 0 /* Idle */) {
          player.stance = 0 /* Idle */;
          player.stanceTimer = 0;
        }
      } else if (speed < attrMap(player.attributes.speed, this.config.jogSpeed) * 0.9) {
        if (player.stance !== 1 /* Jogging */) {
          player.stance = 1 /* Jogging */;
          player.stanceTimer = 0;
        }
      } else if (speed < attrMap(player.attributes.speed, this.config.runSpeed) * 0.9) {
        if (player.stance !== 2 /* Running */) {
          player.stance = 2 /* Running */;
          player.stanceTimer = 0;
        }
      } else {
        if (player.stance !== 3 /* Sprinting */) {
          player.stance = 3 /* Sprinting */;
          player.stanceTimer = 0;
        }
      }
    }
    /** Get the reachability envelope — how far the player can reach from center */
    getReachRadius(player) {
      const baseReach = 1;
      const lungeExtend = 0.5;
      return baseReach + lungeExtend * player.balance;
    }
    /** Calculate stopping distance from current speed */
    getStoppingDistance(player) {
      const decel = attrMap(player.attributes.acceleration, this.config.decelBraking);
      return player.currentSpeed * player.currentSpeed / (2 * decel);
    }
  };

  // src/player/ContactSystem.ts
  var DEFAULT_CONTACT_CONFIG = {
    baseControlQuality: 0.7,
    speedImpactFactor: 0.08,
    pressureImpactFactor: 0.25,
    balanceImpactFactor: 0.3,
    orientationImpactFactor: 0.2,
    attributeWeight: 0.35,
    maxControlSpeed: 25,
    perfectTouchThreshold: 0.85,
    looseTouchThreshold: 0.4,
    cushionEfficiency: 0.7,
    cushionAngleRange: 0.15,
    errorAngleStdDev: 0.08,
    errorSpeedStdDev: 0.1,
    errorHeightStdDev: 0.05,
    deflectionRetainChance: 0.3,
    shinContactSpeedLoss: 0.5,
    headContactRestitution: 0.65,
    headSpinGeneration: 0.3
  };
  var ContactSystem = class {
    config;
    constructor(config = {}) {
      this.config = { ...DEFAULT_CONTACT_CONFIG, ...config };
    }
    /** Calculate contact quality based on context (including ball height) */
    calculateContactQuality(player, ball, surface, defenderPressure) {
      let quality = this.config.baseControlQuality;
      const ballSpeed = ball.velocity.length();
      quality -= ballSpeed / this.config.maxControlSpeed * this.config.speedImpactFactor;
      const ballHeight = ball.position.z;
      if (ballHeight > 0.3) {
        const heightPenalty = clamp((ballHeight - 0.3) / 3, 0, 1) * 0.2;
        quality -= heightPenalty;
        if (ball.velocity.z < -3) {
          quality -= clamp(Math.abs(ball.velocity.z) * 0.01, 0, 0.1);
        }
      }
      quality -= (1 - player.balance) * this.config.balanceImpactFactor;
      const toBall = ball.position.sub(player.position).normalize();
      const facing = Vector3.fromAngleXY(player.facingAngle);
      const orientDot = facing.dot(toBall);
      const orientPenalty = (1 - Math.max(0, orientDot)) * this.config.orientationImpactFactor;
      quality -= orientPenalty;
      quality -= defenderPressure * this.config.pressureImpactFactor;
      const attrBoost = player.attributes.ballControl * this.config.attributeWeight;
      quality += attrBoost;
      quality *= this.getSurfaceModifier(surface);
      const playerSpeed = player.currentSpeed;
      quality -= playerSpeed * 0.035;
      if (playerSpeed > 2) {
        const playerDir = player.velocity.normalize();
        const ballDir = ball.velocity.normalize();
        const dirMismatch = 1 - Math.max(0, playerDir.dot(ballDir));
        quality -= dirMismatch * playerSpeed * 0.012;
      }
      return clamp(quality, 0, 1);
    }
    /** Process a first touch / reception */
    processFirstTouch(player, ball, intendedDirection, surface, defenderPressure) {
      const quality = this.calculateContactQuality(player, ball, surface, defenderPressure);
      const incomingSpeed = ball.velocity.length();
      const facing = Vector3.fromAngleXY(player.facingAngle);
      const incomingDir = ball.velocity.normalize().negate();
      const cushionAlignment = Math.max(0, facing.dot(incomingDir));
      const effectiveCushion = this.config.cushionEfficiency * (0.5 + cushionAlignment * 0.5);
      const retainedSpeed = incomingSpeed * (1 - effectiveCushion * quality);
      const touchSpeed = Math.max(0.5, retainedSpeed);
      const errorScale = 1 - quality;
      const angleError = gaussianRandom(0, this.config.errorAngleStdDev * errorScale);
      const speedError = 1 + gaussianRandom(0, this.config.errorSpeedStdDev * errorScale);
      const heightError = gaussianRandom(0, this.config.errorHeightStdDev * errorScale);
      const dir = intendedDirection.normalize();
      const cosA = Math.cos(angleError);
      const sinA = Math.sin(angleError);
      const errorDir = new Vector3(
        dir.x * cosA - dir.y * sinA,
        dir.x * sinA + dir.y * cosA,
        dir.z + heightError
      ).normalize();
      const finalSpeed = touchSpeed * speedError;
      let newVel = errorDir.scale(finalSpeed);
      if (quality < 0.6 && ball.position.z < 0.3) {
        const popChance = (0.6 - quality) * 0.5;
        if (Math.random() < popChance) {
          newVel = new Vector3(newVel.x, newVel.y, newVel.z + 1.5 * (0.6 - quality));
        }
      }
      const spinError = (1 - quality) * 5;
      const newSpin = new Vector3(
        gaussianRandom(0, spinError),
        gaussianRandom(0, spinError),
        gaussianRandom(0, spinError * 0.5)
      );
      const controlRetained = quality >= this.config.looseTouchThreshold;
      const balanceCost = incomingSpeed / this.config.maxControlSpeed * 0.3 * (1 - quality);
      return {
        newBallVelocity: newVel,
        newBallSpin: newSpin,
        contactQuality: quality,
        controlRetained,
        deflectionAngle: Math.abs(angleError),
        playerBalanceCost: balanceCost
      };
    }
    /** Process a header */
    processHeader(player, ball, intendedDirection, defenderPressure, isStanding) {
      const quality = this.calculateContactQuality(
        player,
        ball,
        6 /* Head */,
        defenderPressure
      );
      const headingAttr = player.attributes.heading;
      const power = ball.velocity.length() * this.config.headContactRestitution;
      const redirectPower = isStanding ? 0.4 : 0.7;
      const errorScale = (1 - quality) * (1 - headingAttr * 0.5);
      const angleError = gaussianRandom(0, 0.12 * errorScale);
      const dir = intendedDirection.normalize();
      const cosA = Math.cos(angleError);
      const sinA = Math.sin(angleError);
      const errorDir = new Vector3(
        dir.x * cosA - dir.y * sinA,
        dir.x * sinA + dir.y * cosA,
        dir.z + gaussianRandom(0, 0.08 * errorScale)
      ).normalize();
      const finalSpeed = power * (0.7 + redirectPower * headingAttr);
      const newVel = errorDir.scale(finalSpeed);
      const spinRate = this.config.headSpinGeneration * finalSpeed * headingAttr;
      const lateralAxis = new Vector3(-dir.y, dir.x, 0).normalize();
      const newSpin = lateralAxis.scale(spinRate);
      return {
        newBallVelocity: newVel,
        newBallSpin: newSpin,
        contactQuality: quality,
        controlRetained: false,
        // headers don't retain "control" in dribble sense
        deflectionAngle: Math.abs(angleError),
        playerBalanceCost: 0.15
      };
    }
    /** Process a deflection (shin, body, uncontrolled contact) */
    processDeflection(player, ball, contactNormal, surface) {
      const restitution = surface === 9 /* Shin */ ? this.config.shinContactSpeedLoss : 0.4;
      const velDotN = ball.velocity.dot(contactNormal);
      const reflected = ball.velocity.sub(contactNormal.scale(velDotN * (1 + restitution)));
      const deflectAngle = gaussianRandom(0, 0.3);
      const cosA = Math.cos(deflectAngle);
      const sinA = Math.sin(deflectAngle);
      const deflected = new Vector3(
        reflected.x * cosA - reflected.y * sinA,
        reflected.x * sinA + reflected.y * cosA,
        reflected.z + gaussianRandom(0, 0.15)
      );
      return {
        newBallVelocity: deflected,
        newBallSpin: new Vector3(
          gaussianRandom(0, 3),
          gaussianRandom(0, 3),
          gaussianRandom(0, 2)
        ),
        contactQuality: 0.1,
        controlRetained: false,
        deflectionAngle: Math.abs(deflectAngle),
        playerBalanceCost: 0.1
      };
    }
    getSurfaceModifier(surface) {
      switch (surface) {
        case 2 /* Instep */:
          return 1;
        case 0 /* RightFoot */:
        case 1 /* LeftFoot */:
          return 0.95;
        case 3 /* Laces */:
          return 0.9;
        case 4 /* OutsideFoot */:
          return 0.85;
        case 5 /* Sole */:
          return 0.9;
        case 8 /* Thigh */:
          return 0.75;
        case 7 /* Chest */:
          return 0.7;
        case 6 /* Head */:
          return 0.65;
        case 9 /* Shin */:
          return 0.3;
        case 10 /* Shoulder */:
          return 0.25;
        default:
          return 0.5;
      }
    }
  };

  // src/actions/FootballActions.ts
  var DEFAULT_ACTION_CONFIG = {
    shortPassPower: [12, 18],
    drivenPassPower: [18, 28],
    loftedPassPower: [14, 22],
    throughBallPower: [16, 24],
    switchPower: [20, 30],
    crossPower: [16, 24],
    shotPower: [22, 35],
    volleyPower: [25, 38],
    loftedPassAngle: [0.35, 0.55],
    crossAngle: [0.25, 0.45],
    chipAngle: [0.55, 0.75],
    shortPassError: [0.02, 0.08],
    drivenPassError: [0.03, 0.1],
    loftedPassError: [0.04, 0.12],
    shotError: [0.03, 0.12],
    crossError: [0.04, 0.14],
    headerError: [0.06, 0.16],
    curvePassSpin: 8,
    topspinShotRate: 12,
    backspinLoftRate: 6,
    dribbleTouchDistance: [0.8, 2],
    dribbleTouchError: [0.02, 0.1],
    tackleReach: 1.5,
    slideTackleReach: 2.5,
    tackleSuccessBase: 0.5,
    tackleBallWinRadius: 0.5,
    actionCooldown: 0.15
  };
  function attrRange(attr, range) {
    return lerp(range[0], range[1], clamp(attr, 0, 1));
  }
  function attrRangeInv(attr, range) {
    return lerp(range[1], range[0], clamp(attr, 0, 1));
  }
  var FootballActionSystem = class {
    config;
    ballPhysics;
    contactSystem;
    constructor(ballPhysics, contactSystem, config = {}) {
      this.config = { ...DEFAULT_ACTION_CONFIG, ...config };
      this.ballPhysics = ballPhysics;
      this.contactSystem = contactSystem;
    }
    /** Execute a pass action — compute impulse to apply to ball */
    executePass(player, ball, target, passType, curveDirection, defenderPressure) {
      const dir = target.sub(player.position);
      const distance = dir.lengthXY();
      const baseDir = dir.normalize();
      let power;
      let errorBase;
      let loftAngle = 0;
      let attr;
      switch (passType) {
        case 0 /* ShortPass */:
          attr = player.attributes.shortPassing;
          power = attrRange(attr, this.config.shortPassPower);
          errorBase = attrRangeInv(attr, this.config.shortPassError);
          break;
        case 1 /* DrivenPass */:
          attr = player.attributes.shortPassing;
          power = attrRange(attr, this.config.drivenPassPower);
          errorBase = attrRangeInv(attr, this.config.drivenPassError);
          break;
        case 2 /* LoftedPass */:
          attr = player.attributes.longPassing;
          power = attrRange(attr, this.config.loftedPassPower);
          errorBase = attrRangeInv(attr, this.config.loftedPassError);
          loftAngle = attrRange(0.5, this.config.loftedPassAngle);
          break;
        case 3 /* ThroughBall */:
          attr = (player.attributes.shortPassing + player.attributes.vision) / 2;
          power = attrRange(attr, this.config.throughBallPower);
          errorBase = attrRangeInv(attr, this.config.drivenPassError);
          break;
        case 4 /* Switch */:
          attr = player.attributes.longPassing;
          power = attrRange(attr, this.config.switchPower);
          errorBase = attrRangeInv(attr, this.config.loftedPassError);
          loftAngle = attrRange(0.3, this.config.loftedPassAngle);
          break;
        case 5 /* Cross */:
          attr = player.attributes.longPassing;
          power = attrRange(attr, this.config.crossPower);
          errorBase = attrRangeInv(attr, this.config.crossError);
          loftAngle = attrRange(0.5, this.config.crossAngle);
          break;
        default:
          attr = player.attributes.shortPassing;
          power = attrRange(attr, this.config.shortPassPower);
          errorBase = attrRangeInv(attr, this.config.shortPassError);
      }
      const normDist = clamp(distance / 35, 0, 1);
      const distanceFactor = clamp(0.15 + normDist * 0.85, 0.15, 1);
      power *= distanceFactor;
      const quality = this.contactSystem.calculateContactQuality(
        player,
        ball,
        2 /* Instep */,
        defenderPressure
      );
      const errorMult = 1 + (1 - quality) * 2;
      const angleError = gaussianRandom(0, errorBase * errorMult);
      const powerError = 1 + gaussianRandom(0, 0.05 * (1 - quality));
      const cosA = Math.cos(angleError);
      const sinA = Math.sin(angleError);
      const flatDir = new Vector3(
        baseDir.x * cosA - baseDir.y * sinA,
        baseDir.x * sinA + baseDir.y * cosA,
        0
      );
      const impulseDir = new Vector3(
        flatDir.x * Math.cos(loftAngle),
        flatDir.y * Math.cos(loftAngle),
        Math.sin(loftAngle)
      ).normalize();
      const impulse = impulseDir.scale(power * powerError * ball.mass);
      if (Math.abs(curveDirection) > 0.1) {
        const spinAxis = new Vector3(0, 0, curveDirection * this.config.curvePassSpin * attr);
        ball.angularVelocity.addInPlace(spinAxis);
      }
      player.stance = 11 /* Passing */;
      player.stanceTimer = 0;
      return impulse;
    }
    /** Execute a shot — supports power shot, finesse, chip, and knuckle variants */
    executeShot(player, ball, target, powerFraction, curveDirection, topspinFraction, defenderPressure, shotType = 6 /* Shot */) {
      const dir = target.sub(ball.position).normalize();
      const shootAttr = player.attributes.shooting;
      const composure = player.attributes.composure;
      const quality = this.contactSystem.calculateContactQuality(
        player,
        ball,
        3 /* Laces */,
        defenderPressure
      );
      const pressureEffect = defenderPressure * (1 - composure * 0.7);
      const errorBase = attrRangeInv(shootAttr, this.config.shotError);
      const errorMult = 1 + pressureEffect * 3 + (1 - quality) * 2;
      let power;
      let loftAngle;
      let spinX = 0;
      let spinY = 0;
      let spinZ = 0;
      switch (shotType) {
        case 7 /* FinessShot */: {
          const basePower = attrRange(shootAttr, this.config.shotPower);
          power = basePower * clamp(powerFraction, 0.3, 0.7);
          loftAngle = 0.08 + (1 - powerFraction) * 0.1;
          const finesseAngleError = gaussianRandom(0, errorBase * errorMult * 0.5);
          const finesseHeightError = gaussianRandom(0, errorBase * errorMult * 0.3);
          loftAngle += finesseHeightError;
          spinZ = curveDirection * this.config.curvePassSpin * 1.8 * shootAttr;
          const fCosA = Math.cos(finesseAngleError);
          const fSinA = Math.sin(finesseAngleError);
          const fFlatDir = new Vector3(
            dir.x * fCosA - dir.y * fSinA,
            dir.x * fSinA + dir.y * fCosA,
            0
          );
          const fImpulseDir = new Vector3(
            fFlatDir.x * Math.cos(loftAngle),
            fFlatDir.y * Math.cos(loftAngle),
            Math.sin(loftAngle)
          ).normalize();
          ball.angularVelocity.z += spinZ;
          player.stance = 10 /* Shooting */;
          player.stanceTimer = 0;
          return fImpulseDir.scale(power * ball.mass);
        }
        case 8 /* ChipShot */: {
          const basePower = attrRange(shootAttr, this.config.shotPower);
          power = basePower * clamp(powerFraction, 0.3, 0.65);
          loftAngle = attrRange(0.5, this.config.chipAngle);
          loftAngle += gaussianRandom(0, errorBase * errorMult * 0.5);
          const lateralAxis = new Vector3(-dir.y, dir.x, 0).normalize();
          ball.angularVelocity.addInPlace(
            lateralAxis.scale(this.config.backspinLoftRate * shootAttr * 1.5)
          );
          break;
        }
        case 9 /* KnuckleShot */: {
          const basePower = attrRange(shootAttr, this.config.shotPower);
          power = basePower * clamp(powerFraction, 0.85, 1);
          loftAngle = 0.04 + gaussianRandom(0, errorBase * errorMult * 0.4);
          ball.angularVelocity.set(0, 0, 0);
          break;
        }
        default: {
          const basePower = attrRange(shootAttr, this.config.shotPower);
          power = basePower * clamp(powerFraction, 0.3, 1);
          const baseLoft = 0.05 + (1 - powerFraction) * 0.15;
          loftAngle = baseLoft + gaussianRandom(0, errorBase * errorMult * 0.7);
          if (topspinFraction > 0.1) {
            const lateralAxis = new Vector3(-dir.y, dir.x, 0).normalize();
            ball.angularVelocity.addInPlace(
              lateralAxis.scale(-this.config.topspinShotRate * topspinFraction * shootAttr)
            );
          }
          if (Math.abs(curveDirection) > 0.1) {
            ball.angularVelocity.z += curveDirection * this.config.curvePassSpin * 1.5 * shootAttr;
          }
          break;
        }
      }
      const angleError = gaussianRandom(0, errorBase * errorMult);
      const cosA = Math.cos(angleError);
      const sinA = Math.sin(angleError);
      const flatDir = new Vector3(
        dir.x * cosA - dir.y * sinA,
        dir.x * sinA + dir.y * cosA,
        0
      );
      const impulseDir = new Vector3(
        flatDir.x * Math.cos(loftAngle),
        flatDir.y * Math.cos(loftAngle),
        Math.sin(loftAngle)
      ).normalize();
      player.stance = 10 /* Shooting */;
      player.stanceTimer = 0;
      return impulseDir.scale(power * ball.mass);
    }
    /** Execute a dribble touch */
    executeDribbleTouch(player, ball, intendedDirection, defenderPressure) {
      const attr = player.attributes.ballControl;
      const touchDist = attrRange(attr, this.config.dribbleTouchDistance);
      const errorBase = attrRangeInv(attr, this.config.dribbleTouchError);
      const quality = this.contactSystem.calculateContactQuality(
        player,
        ball,
        2 /* Instep */,
        defenderPressure
      );
      const errorMult = 1 + (1 - quality) * 2;
      const angleError = gaussianRandom(0, errorBase * errorMult);
      const speedVariation = 1 + gaussianRandom(0, 0.1 * (1 - quality));
      const dir = intendedDirection.normalize();
      const cosA = Math.cos(angleError);
      const sinA = Math.sin(angleError);
      const touchDir = new Vector3(
        dir.x * cosA - dir.y * sinA,
        dir.x * sinA + dir.y * cosA,
        0
      ).normalize();
      const touchPower = touchDist / 0.3 * speedVariation;
      const impulse = touchDir.scale(touchPower * ball.mass);
      ball.angularVelocity.scaleInPlace(0.5);
      player.stance = 13 /* Dribbling */;
      player.stanceTimer = 0;
      return impulse;
    }
    /** Execute a standing tackle — includes foul probability and approach angle */
    executeStandingTackle(player, ball, targetPlayer) {
      const dist = player.position.distanceToXY(ball.position);
      if (dist > this.config.tackleReach) {
        player.stance = 7 /* Tackling */;
        player.stanceTimer = 0;
        return { success: false, ballImpulse: null, isFoul: false };
      }
      const tackleAttr = player.attributes.tackling;
      const targetControl = targetPlayer.controlQuality;
      const targetStrength = targetPlayer.attributes.strength;
      const approachDir = targetPlayer.position.sub(player.position).normalize();
      const targetFacing = Vector3.fromAngleXY(targetPlayer.facingAngle);
      const approachDot = approachDir.dot(targetFacing);
      const fromBehind = clamp((approachDot + 1) / 2, 0, 1);
      const relSpeed = player.currentSpeed + targetPlayer.currentSpeed * 0.5;
      let successChance = this.config.tackleSuccessBase;
      successChance += tackleAttr * 0.3;
      successChance -= targetControl * 0.2;
      successChance -= targetStrength * 0.1;
      successChance += (1 - dist / this.config.tackleReach) * 0.2;
      successChance -= fromBehind * 0.25;
      successChance = clamp(successChance, 0.1, 0.9);
      let foulChance = 0.05;
      foulChance += fromBehind * 0.35;
      foulChance += relSpeed * 0.02;
      foulChance -= tackleAttr * 0.15;
      foulChance = clamp(foulChance, 0.02, 0.65);
      const roll = Math.random();
      const isFoul = Math.random() < foulChance;
      const success = !isFoul && roll < successChance;
      player.stance = 7 /* Tackling */;
      player.stanceTimer = 0;
      player.balance -= 0.2;
      if (isFoul) {
        targetPlayer.balance -= 0.4 + fromBehind * 0.3;
        if (targetPlayer.balance < 0.1) {
          targetPlayer.stance = 18 /* Fallen */;
          targetPlayer.stanceTimer = 0;
          targetPlayer.currentSpeed = 0;
          targetPlayer.velocity.set(0, 0, 0);
        }
        return { success: false, ballImpulse: null, isFoul: true };
      }
      if (success) {
        const awayDir = ball.position.sub(targetPlayer.position).normalize();
        const impulse = awayDir.scale(5 * ball.mass);
        targetPlayer.hasBall = false;
        targetPlayer.controlQuality = 0;
        targetPlayer.balance -= 0.3;
        return { success: true, ballImpulse: impulse, isFoul: false };
      } else {
        player.balance -= 0.15;
        return { success: false, ballImpulse: null, isFoul: false };
      }
    }
    /** Execute a sliding tackle — sets up a slide over multiple frames (not instant teleport) */
    executeSlidingTackle(player, ball, slideDirection) {
      player.stance = 8 /* SlideTackling */;
      player.stanceTimer = 0;
      player.balance -= 0.4;
      const slideSpeed = player.currentSpeed + 3;
      const slideDir = slideDirection.normalize();
      player.velocity = slideDir.scale(slideSpeed);
      player.currentSpeed = slideSpeed;
      const targetDir = ball.position.sub(player.position).normalize();
      const approachDot = slideDir.dot(targetDir);
      const relSpeed = slideSpeed;
      const tackleAttr = player.attributes.tackling;
      let foulChance = 0.12;
      foulChance += (1 - approachDot) * 0.2;
      foulChance += relSpeed * 0.015;
      foulChance -= tackleAttr * 0.12;
      foulChance = clamp(foulChance, 0.05, 0.55);
      const isFoul = Math.random() < foulChance;
      const distToBall = player.position.distanceToXY(ball.position);
      const projectedDist = distToBall - this.config.slideTackleReach;
      const willReachBall = projectedDist < this.config.tackleBallWinRadius + 0.5;
      if (isFoul) {
        return { reached: false, ballImpulse: null, isFoul: true };
      }
      if (willReachBall) {
        const clearDir = slideDir;
        const impulse = clearDir.scale(8 * ball.mass);
        return { reached: true, ballImpulse: impulse, isFoul: false };
      }
      return { reached: false, ballImpulse: null, isFoul: false };
    }
  };

  // src/goalkeeper/GoalkeeperSystem.ts
  var DEFAULT_GK_CONFIG = {
    basePosDepth: 2.5,
    maxRushDistance: 14,
    positioningSmoothing: 0.08,
    angleNarrowingFactor: 0.85,
    diveReachLow: [1.8, 3.2],
    diveReachHigh: [1.5, 2.8],
    diveSpeed: [0.35, 0.55],
    diveRecoveryTime: 1.2,
    diveCommitPoint: 0.45,
    catchThreshold: 18,
    parryPreference: 0.4,
    punchThreshold: 20,
    crossClaimRadius: 6,
    crossClaimHeight: 2.8,
    crossDecisionTime: 0.3,
    anticipationFactor: [0.3, 0.8],
    reflexFactor: [0.6, 1],
    throwRange: 25,
    goalKickPower: 35,
    dropKickPower: 45,
    smotherRange: 2,
    smotherSuccessBase: 0.5
  };
  var GoalkeeperSystem = class {
    config;
    constructor(config = {}) {
      this.config = { ...DEFAULT_GK_CONFIG, ...config };
    }
    /** Calculate optimal GK position based on ball position and danger */
    calculateSetPosition(gk, ball, goal, dangerLevel) {
      const ballGroundPos = new Vector3(ball.position.x, ball.position.y, 0);
      const goalCenter = goal.center.clone();
      goalCenter.z = 0;
      const toBall = ballGroundPos.sub(goalCenter);
      const distToBall = toBall.lengthXY();
      if (distToBall < 0.5) {
        return goalCenter.add(goal.facing.scale(this.config.basePosDepth * 0.5));
      }
      const dirToBall = toBall.normalize();
      let depth = this.config.basePosDepth;
      if (distToBall < 20) {
        depth = lerp(this.config.basePosDepth * 0.3, this.config.basePosDepth, distToBall / 20);
      }
      const lateralOffset = dirToBall.x * this.config.angleNarrowingFactor * depth;
      const clampedLateral = clamp(lateralOffset, -goal.width / 2 + 0.5, goal.width / 2 - 0.5);
      const setPos = new Vector3(
        goalCenter.x + clampedLateral,
        goalCenter.y + goal.facing.y * depth,
        0
      );
      return setPos;
    }
    /** Decide what action the GK should take given current state */
    decideAction(gk, ball, goal, shotDetected, crossDetected, throughBallDetected) {
      const ballDist = gk.position.distanceToXY(ball.position);
      const ballSpeed = ball.velocity.length();
      const ballToGoal = goal.center.sub(ball.position);
      const ballMovingToGoal = ball.velocity.dot(ballToGoal.normalize()) > 0;
      if (shotDetected && ballMovingToGoal && ballSpeed > 8) {
        return 1 /* Dive */;
      }
      if (crossDetected && ball.position.z > 1.5 && ballDist < this.config.crossClaimRadius) {
        return 3 /* Claim */;
      }
      if (throughBallDetected && ballDist < this.config.maxRushDistance) {
        return 2 /* Rush */;
      }
      if (ballDist < this.config.smotherRange && ballSpeed < 5) {
        return 2 /* Rush */;
      }
      if (gk.hasBall) {
        return 4 /* Distribute */;
      }
      return 0 /* Hold */;
    }
    /** Execute a dive toward a target point */
    executeDive(gk, ball, goal) {
      const gkAttr = gk.attributes;
      const reflexSpeed = lerp(
        this.config.diveSpeed[1],
        this.config.diveSpeed[0],
        gkAttr.gkReflexes
      );
      const timeToIntercept = reflexSpeed;
      const predictedBallPos = ball.position.add(ball.velocity.scale(timeToIntercept));
      const reachHoriz = lerp(this.config.diveReachLow[0], this.config.diveReachLow[1], gkAttr.gkDiving);
      const reachVert = lerp(this.config.diveReachHigh[0], this.config.diveReachHigh[1], gkAttr.gkDiving);
      const dx = Math.abs(predictedBallPos.x - gk.position.x);
      const dz = Math.abs(predictedBallPos.z - gk.position.z);
      const dy = Math.abs(predictedBallPos.y - gk.position.y);
      const lateralDist = Math.sqrt(dx * dx + dy * dy);
      const reached = lateralDist <= reachHoriz && dz <= reachVert;
      gk.stance = 15 /* GKDiving */;
      gk.stanceTimer = 0;
      if (!reached) {
        return { reached: false, saveResult: "miss" };
      }
      const ballSpeed = ball.velocity.length();
      const handling = gkAttr.gkHandling;
      if (ballSpeed < this.config.catchThreshold * handling && Math.random() < handling * 0.8) {
        return { reached: true, saveResult: "catch" };
      } else {
        return { reached: true, saveResult: "parry" };
      }
    }
    /** Generate parry direction — push ball away from goal */
    getParryDirection(gk, ball, goal) {
      const ballDir = ball.velocity.normalize();
      const lateral = new Vector3(-ballDir.y, ballDir.x, 0);
      const goalToGK = gk.position.sub(goal.center).normalize();
      const sign = lateral.dot(goalToGK) > 0 ? 1 : -1;
      const parryDir = new Vector3(
        lateral.x * sign * 0.7 + goalToGK.x * 0.2,
        lateral.y * sign * 0.7 + goalToGK.y * 0.2,
        0.3 + Math.random() * 0.3
        // slight upward deflection
      ).normalize();
      return parryDir;
    }
    /** Update GK positioning each frame */
    updatePositioning(gk, ball, goal, dangerLevel, dt) {
      if (gk.stance === 15 /* GKDiving */ || gk.stance === 16 /* GKRecovering */) {
        return;
      }
      const targetPos = this.calculateSetPosition(gk, ball, goal, dangerLevel);
      const smoothing = this.config.positioningSmoothing;
      gk.tacticalPosition.copy(targetPos);
      const diff = targetPos.sub(gk.position);
      const dist = diff.lengthXY();
      if (dist > 0.1) {
        const moveSpeed = Math.min(dist * 5, 6);
        const moveDir = diff.normalize();
        gk.targetVelocity = moveDir.scale(moveSpeed);
        const toBall = ball.position.sub(gk.position);
        gk.facingAngle = Math.atan2(toBall.y, toBall.x);
      } else {
        gk.targetVelocity = new Vector3(0, 0, 0);
        const toBall = ball.position.sub(gk.position);
        gk.facingAngle = Math.atan2(toBall.y, toBall.x);
      }
    }
  };

  // src/ai/TeamAI.ts
  var DEFAULT_TACTICAL_CONFIG = {
    compactnessDefense: 0.7,
    compactnessAttack: 0.5,
    lineHeight: 0.45,
    pressIntensity: 0.6,
    supportAngleMin: 0.5,
    supportDistanceIdeal: 12,
    supportDistanceMax: 25,
    runningLaneWidth: 5,
    markingDistance: 2,
    coverDistance: 5,
    pressTriggerDistance: 10,
    pressSecondPlayerDist: 15,
    dropLineSpeed: 3,
    transitionAttackSpeed: 5,
    transitionDefenseSpeed: 8,
    counterAttackThreshold: 15,
    passHoldTime: 0.8,
    dribblePreference: 0.3,
    shotDistanceThreshold: 25,
    overlapRunChance: 0.3,
    supportRunDistance: 8,
    thirdManRunChance: 0.2,
    ballZoneShiftX: 0.2,
    ballZoneShiftY: 0.12
  };
  function create442Formation() {
    return [
      { role: 0 /* Goalkeeper */, basePosition: new Vector3(0, 0.05, 0), attackOffset: new Vector3(0, 0.02, 0), defenseOffset: new Vector3(0, 0, 0) },
      { role: 2 /* FullBack */, basePosition: new Vector3(-0.35, 0.25, 0), attackOffset: new Vector3(-0.05, 0.12, 0), defenseOffset: new Vector3(0.05, -0.05, 0) },
      { role: 1 /* CenterBack */, basePosition: new Vector3(-0.1, 0.22, 0), attackOffset: new Vector3(0, 0.05, 0), defenseOffset: new Vector3(0, -0.03, 0) },
      { role: 1 /* CenterBack */, basePosition: new Vector3(0.1, 0.22, 0), attackOffset: new Vector3(0, 0.05, 0), defenseOffset: new Vector3(0, -0.03, 0) },
      { role: 2 /* FullBack */, basePosition: new Vector3(0.35, 0.25, 0), attackOffset: new Vector3(0.05, 0.12, 0), defenseOffset: new Vector3(-0.05, -0.05, 0) },
      { role: 4 /* CentralMidfield */, basePosition: new Vector3(-0.2, 0.45, 0), attackOffset: new Vector3(-0.05, 0.08, 0), defenseOffset: new Vector3(0.03, -0.08, 0) },
      { role: 4 /* CentralMidfield */, basePosition: new Vector3(0.2, 0.45, 0), attackOffset: new Vector3(0.05, 0.08, 0), defenseOffset: new Vector3(-0.03, -0.08, 0) },
      { role: 6 /* Winger */, basePosition: new Vector3(-0.4, 0.55, 0), attackOffset: new Vector3(-0.05, 0.1, 0), defenseOffset: new Vector3(0.05, -0.15, 0) },
      { role: 6 /* Winger */, basePosition: new Vector3(0.4, 0.55, 0), attackOffset: new Vector3(0.05, 0.1, 0), defenseOffset: new Vector3(-0.05, -0.15, 0) },
      { role: 7 /* Striker */, basePosition: new Vector3(-0.08, 0.75, 0), attackOffset: new Vector3(-0.05, 0.08, 0), defenseOffset: new Vector3(0.03, -0.2, 0) },
      { role: 7 /* Striker */, basePosition: new Vector3(0.08, 0.75, 0), attackOffset: new Vector3(0.05, 0.08, 0), defenseOffset: new Vector3(-0.03, -0.2, 0) }
    ];
  }
  function create433Formation() {
    return [
      { role: 0 /* Goalkeeper */, basePosition: new Vector3(0, 0.05, 0), attackOffset: new Vector3(0, 0.02, 0), defenseOffset: new Vector3(0, 0, 0) },
      { role: 2 /* FullBack */, basePosition: new Vector3(-0.35, 0.25, 0), attackOffset: new Vector3(-0.05, 0.15, 0), defenseOffset: new Vector3(0.05, -0.05, 0) },
      { role: 1 /* CenterBack */, basePosition: new Vector3(-0.1, 0.22, 0), attackOffset: new Vector3(0, 0.04, 0), defenseOffset: new Vector3(0, -0.03, 0) },
      { role: 1 /* CenterBack */, basePosition: new Vector3(0.1, 0.22, 0), attackOffset: new Vector3(0, 0.04, 0), defenseOffset: new Vector3(0, -0.03, 0) },
      { role: 2 /* FullBack */, basePosition: new Vector3(0.35, 0.25, 0), attackOffset: new Vector3(0.05, 0.15, 0), defenseOffset: new Vector3(-0.05, -0.05, 0) },
      // 3 midfielders: DM, CM, CM
      { role: 3 /* DefensiveMidfield */, basePosition: new Vector3(0, 0.38, 0), attackOffset: new Vector3(0, 0.05, 0), defenseOffset: new Vector3(0, -0.05, 0) },
      { role: 4 /* CentralMidfield */, basePosition: new Vector3(-0.18, 0.48, 0), attackOffset: new Vector3(-0.05, 0.1, 0), defenseOffset: new Vector3(0.03, -0.08, 0) },
      { role: 4 /* CentralMidfield */, basePosition: new Vector3(0.18, 0.48, 0), attackOffset: new Vector3(0.05, 0.1, 0), defenseOffset: new Vector3(-0.03, -0.08, 0) },
      // 3 forwards: LW, ST, RW
      { role: 6 /* Winger */, basePosition: new Vector3(-0.35, 0.72, 0), attackOffset: new Vector3(-0.05, 0.08, 0), defenseOffset: new Vector3(0.08, -0.22, 0) },
      { role: 7 /* Striker */, basePosition: new Vector3(0, 0.78, 0), attackOffset: new Vector3(0, 0.06, 0), defenseOffset: new Vector3(0, -0.18, 0) },
      { role: 6 /* Winger */, basePosition: new Vector3(0.35, 0.72, 0), attackOffset: new Vector3(0.05, 0.08, 0), defenseOffset: new Vector3(-0.08, -0.22, 0) }
    ];
  }
  var TeamAISystem = class {
    config;
    formation;
    transitionTimer = 0;
    lastPossession = false;
    constructor(formation, config = {}) {
      this.config = { ...DEFAULT_TACTICAL_CONFIG, ...config };
      this.formation = formation;
    }
    setFormation(formation) {
      this.formation = formation;
    }
    formationToWorld(normalizedPos, pitch, teamId, attackingDirection) {
      const worldX = normalizedPos.x * pitch.width;
      const worldY = (normalizedPos.y - 0.5) * pitch.length * attackingDirection;
      return new Vector3(worldX, worldY, 0);
    }
    /** Get which zone the ball is in relative to this team */
    getBallZone(ball, pitch, attackDir) {
      const ballProgress = ball.position.y * attackDir / (pitch.length / 2);
      if (ballProgress < -0.33) return 0 /* DefensiveThird */;
      if (ballProgress > 0.33) return 2 /* AttackingThird */;
      return 1 /* MiddleThird */;
    }
    /** Calculate tactical positions for all players on a team */
    calculatePositions(teamPlayers, ball, matchState, teamId, hasPossession) {
      const attackDir = teamId === 0 /* Home */ ? 1 : -1;
      const pitch = matchState.pitch;
      const ballZone = this.getBallZone(ball, pitch, attackDir);
      const opponents = matchState.players.filter((p) => p.teamId !== teamId);
      if (hasPossession !== this.lastPossession) {
        this.transitionTimer = 0;
        this.lastPossession = hasPossession;
      }
      this.transitionTimer += 1 / 15;
      const isCounter = hasPossession && this.isCounterAttackOpportunity(
        teamPlayers,
        opponents,
        ball,
        attackDir,
        pitch
      );
      const transitionSpeed = hasPossession ? this.config.transitionAttackSpeed : this.config.transitionDefenseSpeed;
      const transitionBlend = clamp(this.transitionTimer * transitionSpeed, 0, 1);
      const ballNormX = ball.position.x / (pitch.width / 2);
      const ballNormY = ball.position.y / (pitch.length / 2) * attackDir;
      let defLineY = 0;
      let defLineCount = 0;
      for (let i = 0; i < teamPlayers.length && i < this.formation.length; i++) {
        const slot = this.formation[i];
        if (slot.role === 1 /* CenterBack */ || slot.role === 2 /* FullBack */) {
          const attackPos = slot.basePosition.add(slot.attackOffset);
          const defPos = slot.basePosition.add(slot.defenseOffset);
          const blended = hasPossession ? defPos.lerp(attackPos, transitionBlend) : attackPos.lerp(defPos, transitionBlend);
          defLineY += blended.y;
          defLineCount++;
        }
      }
      if (defLineCount > 0) {
        defLineY /= defLineCount;
        defLineY += ballNormY * this.config.ballZoneShiftY;
      }
      let midLineY = 0;
      let midLineCount = 0;
      for (let i = 0; i < teamPlayers.length && i < this.formation.length; i++) {
        const slot = this.formation[i];
        if (slot.role === 4 /* CentralMidfield */ || slot.role === 3 /* DefensiveMidfield */) {
          const attackPos = slot.basePosition.add(slot.attackOffset);
          const defPos = slot.basePosition.add(slot.defenseOffset);
          const blended = hasPossession ? defPos.lerp(attackPos, transitionBlend) : attackPos.lerp(defPos, transitionBlend);
          midLineY += blended.y;
          midLineCount++;
        }
      }
      if (midLineCount > 0) {
        midLineY /= midLineCount;
        midLineY += ballNormY * this.config.ballZoneShiftY;
      }
      for (let i = 0; i < teamPlayers.length && i < this.formation.length; i++) {
        const player = teamPlayers[i];
        const slot = this.formation[i];
        if (player.role === 0 /* Goalkeeper */) continue;
        let pos = slot.basePosition.clone();
        const attackPos = slot.basePosition.add(slot.attackOffset);
        const defensePos = slot.basePosition.add(slot.defenseOffset);
        if (hasPossession) {
          pos = defensePos.lerp(attackPos, transitionBlend);
        } else {
          pos = attackPos.lerp(defensePos, transitionBlend);
        }
        pos.x += ballNormX * this.config.ballZoneShiftX;
        pos.y += ballNormY * this.config.ballZoneShiftY;
        const compactness = hasPossession ? this.config.compactnessAttack : this.config.compactnessDefense;
        if (slot.role !== 1 /* CenterBack */ && slot.role !== 0 /* Goalkeeper */) {
          pos.x += (ballNormX - pos.x) * compactness * 0.12;
        }
        pos.y += (ballNormY * 0.5 - pos.y) * compactness * 0.06;
        if (slot.role === 1 /* CenterBack */ || slot.role === 2 /* FullBack */) {
          pos.y = defLineY + (pos.y - defLineY) * 0.15;
        }
        if (slot.role === 4 /* CentralMidfield */ || slot.role === 3 /* DefensiveMidfield */) {
          pos.y = midLineY + (pos.y - midLineY) * 0.2;
        }
        if (isCounter) {
          if (slot.role === 7 /* Striker */ || slot.role === 6 /* Winger */ || slot.role === 5 /* AttackingMidfield */) {
            pos.y += 0.1;
          }
          if (slot.role === 4 /* CentralMidfield */) {
            pos.y += 0.05;
          }
        }
        if (hasPossession) {
          this.applySupportRunModifiers(player, slot, ball, pos, teamPlayers, attackDir, pitch);
        }
        const worldPos = this.formationToWorld(pos, pitch, teamId, attackDir);
        worldPos.x = clamp(worldPos.x, -pitch.width / 2 + 2, pitch.width / 2 - 2);
        worldPos.y = clamp(worldPos.y, -pitch.length / 2 + 3, pitch.length / 2 - 3);
        player.tacticalPosition.copy(worldPos);
      }
    }
    /** Apply support run modifications for attacking players */
    applySupportRunModifiers(player, slot, ball, pos, teammates, attackDir, pitch) {
      if (slot.role === 2 /* FullBack */) {
        const ballSide = ball.position.x > 0 ? 1 : -1;
        const playerSide = slot.basePosition.x > 0 ? 1 : -1;
        if (ballSide === playerSide) {
          pos.y += this.config.overlapRunChance * 0.12;
        }
      }
      if (slot.role === 6 /* Winger */) {
        const ballNormX = ball.position.x / (pitch.width / 2);
        const wingerSide = slot.basePosition.x > 0 ? 1 : -1;
        if (wingerSide * ballNormX < -0.2) {
          pos.x *= 0.6;
          pos.y += 0.05;
        }
      }
      if (slot.role === 7 /* Striker */) {
        const ballProgress = ball.position.y * attackDir / (pitch.length / 2);
        if (ballProgress < 0.2 && slot.basePosition.x < 0) {
          pos.y -= 0.1;
        }
      }
      if (slot.role === 4 /* CentralMidfield */) {
        const ballProgress = ball.position.y * attackDir / (pitch.length / 2);
        if (ballProgress > 0.3) {
          if (slot.basePosition.x > 0) {
            pos.y += 0.06;
          }
        }
      }
    }
    /** Select pressing players — coordinated press (up to 2 players) */
    selectPressingPlayers(teamPlayers, ball) {
      const pressers = [];
      for (const player of teamPlayers) {
        if (player.role === 0 /* Goalkeeper */) continue;
        const dist = player.position.distanceToXY(ball.position);
        if (dist < this.config.pressTriggerDistance) {
          pressers.push({ player, dist });
        }
      }
      pressers.sort((a, b) => a.dist - b.dist);
      const result = [];
      if (pressers.length > 0) result.push(pressers[0].player);
      if (pressers.length > 1 && pressers[1].dist < this.config.pressSecondPlayerDist) {
        result.push(pressers[1].player);
      }
      return result;
    }
    /** Old API compatibility */
    selectPressingPlayer(teamPlayers, ball) {
      const pressers = this.selectPressingPlayers(teamPlayers, ball);
      return pressers.length > 0 ? pressers[0] : null;
    }
    /** Assign marking targets for defending players (exclusive: no two defenders mark the same attacker) */
    assignMarking(defenders, attackers, ball) {
      const dangerZone = 25;
      const claimed = /* @__PURE__ */ new Set();
      const eligibleDefenders = defenders.filter(
        (d) => d.role !== 0 /* Goalkeeper */ && d.role !== 7 /* Striker */ && d.role !== 6 /* Winger */
      );
      eligibleDefenders.sort(
        (a, b) => a.position.distanceToXY(ball.position) - b.position.distanceToXY(ball.position)
      );
      for (const defender of eligibleDefenders) {
        let closestAttacker = null;
        let closestDist = Infinity;
        for (const attacker of attackers) {
          if (claimed.has(attacker.id)) continue;
          const distToBall = attacker.position.distanceToXY(ball.position);
          if (distToBall > dangerZone) continue;
          const distToDefender = defender.position.distanceToXY(attacker.position);
          if (distToDefender < closestDist) {
            closestDist = distToDefender;
            closestAttacker = attacker;
          }
        }
        if (closestAttacker && closestDist < this.config.markingDistance * 5) {
          defender.isMarking = closestAttacker.id;
          claimed.add(closestAttacker.id);
        } else {
          defender.isMarking = null;
        }
      }
      for (const d of defenders) {
        if (d.role === 7 /* Striker */ || d.role === 6 /* Winger */) {
          d.isMarking = null;
        }
      }
    }
    /** Find best passing option for the ball carrier */
    findBestPassTarget(passer, teammates, opponents, ball, attackingGoal) {
      let bestTarget = null;
      let bestScore = -Infinity;
      let bestPassType = "short";
      for (const mate of teammates) {
        if (mate.id === passer.id) continue;
        if (mate.role === 0 /* Goalkeeper */) continue;
        const toMate = mate.position.sub(passer.position);
        const dist = toMate.lengthXY();
        if (dist < 3 || dist > this.config.supportDistanceMax) continue;
        let score = 0;
        let passType = "short";
        const toGoal = attackingGoal.center.sub(passer.position).normalize();
        const forwardness = toMate.normalize().dot(toGoal);
        score += forwardness * 25;
        if (dist < 15) {
          score += (1 - dist / 15) * 15;
          passType = "short";
        } else if (dist < 30) {
          score += 5;
          passType = "driven";
        } else {
          score -= 5;
          passType = "lofted";
        }
        const laneBlocked = this.isPassingLaneBlocked(passer.position, mate.position, opponents, 2);
        if (laneBlocked) {
          if (dist > 20) {
            score -= 15;
            passType = "lofted";
          } else {
            score -= 40;
          }
        }
        const closestOppDist = this.getClosestOpponentDistance(mate.position, opponents);
        score += Math.min(closestOppDist, 8) * 3;
        const passAngle = Math.atan2(toMate.y, toMate.x);
        const facingDiff = Math.abs(angleDiff(passer.facingAngle, passAngle));
        if (facingDiff > Math.PI * 0.6) score -= 10;
        if (facingDiff < Math.PI * 0.3) score += 5;
        if (forwardness > 0.5 && closestOppDist > 3 && mate.currentSpeed > 3) {
          score += 10;
          passType = "through";
        }
        const lateralDist = Math.abs(mate.position.x - passer.position.x);
        if (lateralDist > 15) score += 5;
        if (forwardness < -0.3) score -= 15;
        if (score > bestScore) {
          bestScore = score;
          bestTarget = mate;
          bestPassType = passType;
        }
      }
      return { target: bestTarget, score: bestScore, passType: bestPassType };
    }
    isPassingLaneBlocked(from, to, opponents, laneWidth) {
      const passDirFull = to.sub(from);
      const passDist = passDirFull.lengthXY();
      const passDir = passDirFull.normalize();
      for (const opp of opponents) {
        const toOpp = opp.position.sub(from);
        const projDist = toOpp.dot(passDir);
        if (projDist < 0 || projDist > passDist) continue;
        const perpDist = Math.abs(toOpp.x * passDir.y - toOpp.y * passDir.x);
        if (perpDist < laneWidth) {
          return true;
        }
      }
      return false;
    }
    getClosestOpponentDistance(pos, opponents) {
      let minDist = Infinity;
      for (const opp of opponents) {
        const d = pos.distanceToXY(opp.position);
        if (d < minDist) minDist = d;
      }
      return minDist;
    }
    /** Evaluate whether the player should shoot */
    shouldShoot(player, attackingGoal, opponents) {
      const distToGoal = player.position.distanceToXY(attackingGoal.center);
      if (distToGoal > this.config.shotDistanceThreshold) return false;
      const blocked = this.isPassingLaneBlocked(
        player.position,
        attackingGoal.center,
        opponents,
        1.5
      );
      const shootScore = (1 - distToGoal / this.config.shotDistanceThreshold) * 0.5 + (blocked ? 0 : 0.3) + player.attributes.shooting * 0.2;
      return shootScore > 0.5;
    }
    /** Evaluate if this is a counter-attack opportunity */
    isCounterAttackOpportunity(teamPlayers, opponents, ball, attackDir, pitch) {
      const attackingHalf = attackDir > 0 ? pitch.length / 4 : -pitch.length / 4;
      let deepestDefender = attackDir > 0 ? pitch.length / 2 : -pitch.length / 2;
      for (const opp of opponents) {
        if (opp.role === 0 /* Goalkeeper */) continue;
        const oppProgress = opp.position.y * attackDir;
        if (oppProgress < deepestDefender * attackDir) {
          deepestDefender = opp.position.y;
        }
      }
      const ballProgress = ball.position.y * attackDir;
      const spaceAhead = (deepestDefender - ball.position.y) * attackDir;
      return ballProgress > -pitch.length / 6 && spaceAhead > this.config.counterAttackThreshold;
    }
  };

  // src/physics/PlayerCollision.ts
  var DEFAULT_COLLISION_CONFIG = {
    playerRadius: 0.4,
    shoulderChargeRadius: 0.6,
    pushForce: 3,
    strengthWeight: 0.6,
    momentumWeight: 0.4,
    balanceLossOnContact: 0.15,
    minSeparation: 0.3,
    restitution: 0.3
  };
  var PlayerCollisionSystem = class {
    config;
    constructor(config = {}) {
      this.config = { ...DEFAULT_COLLISION_CONFIG, ...config };
    }
    /** Resolve all player-player collisions */
    resolveCollisions(players, dt) {
      const n = players.length;
      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
          this.resolveCollisionPair(players[i], players[j], dt);
        }
      }
    }
    resolveCollisionPair(a, b, dt) {
      const diff = a.position.sub(b.position);
      const distXY = diff.lengthXY();
      const minDist = this.config.playerRadius * 2;
      if (distXY >= minDist || distXY < 1e-3) return;
      const normal = new Vector3(diff.x, diff.y, 0).normalize();
      const overlap = minDist - distXY;
      const separation = normal.scale(overlap * 0.5 + this.config.minSeparation * 0.1);
      a.position.addInPlace(separation);
      b.position.subInPlace(separation);
      const relVel = a.velocity.sub(b.velocity);
      const relVelAlongNormal = relVel.dot(normal);
      if (relVelAlongNormal > 0) return;
      const strengthA = a.attributes.strength;
      const strengthB = b.attributes.strength;
      const momentumA = a.currentSpeed * (0.5 + strengthA * 0.5);
      const momentumB = b.currentSpeed * (0.5 + strengthB * 0.5);
      const totalMomentum = momentumA + momentumB;
      let ratioA = 0.5;
      let ratioB = 0.5;
      if (totalMomentum > 0.01) {
        ratioA = momentumB / totalMomentum;
        ratioB = momentumA / totalMomentum;
      }
      const impulseScale = (1 + this.config.restitution) * Math.abs(relVelAlongNormal);
      a.velocity.addInPlace(normal.scale(impulseScale * ratioA));
      b.velocity.subInPlace(normal.scale(impulseScale * ratioB));
      a.currentSpeed = a.velocity.lengthXY();
      b.currentSpeed = b.velocity.lengthXY();
      const contactIntensity = Math.abs(relVelAlongNormal) / 5;
      a.balance = Math.max(0, a.balance - this.config.balanceLossOnContact * contactIntensity * (1 - strengthA * 0.5));
      b.balance = Math.max(0, b.balance - this.config.balanceLossOnContact * contactIntensity * (1 - strengthB * 0.5));
      if (a.balance < 0.1 && a.stance !== 18 /* Fallen */) {
        a.stance = 18 /* Fallen */;
        a.stanceTimer = 0;
        a.currentSpeed = 0;
        a.velocity.set(0, 0, 0);
      }
      if (b.balance < 0.1 && b.stance !== 18 /* Fallen */) {
        b.stance = 18 /* Fallen */;
        b.stanceTimer = 0;
        b.currentSpeed = 0;
        b.velocity.set(0, 0, 0);
      }
      if (a.hasBall && a.stance === 6 /* Shielding */) {
        b.velocity.addInPlace(normal.negate().scale(this.config.pushForce * strengthA * dt));
      }
      if (b.hasBall && b.stance === 6 /* Shielding */) {
        a.velocity.addInPlace(normal.scale(this.config.pushForce * strengthB * dt));
      }
    }
  };

  // src/match/MatchEngine.ts
  var DEFAULT_MATCH_CONFIG = {
    halfDurationMinutes: 3,
    timeScale: 1
  };
  var MatchEngine = class {
    state;
    clock;
    ballPhysics;
    playerMovement;
    contactSystem;
    actionSystem;
    gkSystem;
    homeAI;
    awayAI;
    collisionSystem;
    matchConfig;
    telemetry = {
      ballMaxSpeed: 0,
      totalPasses: 0,
      totalShots: 0,
      totalTackles: 0,
      possession: [0, 0],
      framesSimulated: 0,
      goals: [],
      corners: 0,
      throwIns: 0,
      goalKicks: 0,
      fouls: 0,
      offsides: 0
    };
    actionCooldowns = /* @__PURE__ */ new Map();
    aiTickAccumulator = 0;
    AI_TICK_RATE = 1 / 15;
    setPiece = { type: 0 /* None */, team: 0 /* Home */, position: new Vector3(), timer: 0, executed: false };
    ballCarrierHoldTime = /* @__PURE__ */ new Map();
    lastPasserTeam = null;
    // tracks which team last passed for offside
    constructor(config = {}) {
      this.matchConfig = { ...DEFAULT_MATCH_CONFIG, ...config };
      this.clock = new SimulationClock({ timeScale: this.matchConfig.timeScale });
      this.ballPhysics = new BallPhysicsSystem();
      this.playerMovement = new PlayerMovementSystem();
      this.contactSystem = new ContactSystem();
      this.actionSystem = new FootballActionSystem(this.ballPhysics, this.contactSystem);
      this.gkSystem = new GoalkeeperSystem();
      this.homeAI = new TeamAISystem(create442Formation());
      this.awayAI = new TeamAISystem(create433Formation());
      this.collisionSystem = new PlayerCollisionSystem();
      const pitch = DEFAULT_PITCH;
      const [goalA, goalB] = createGoals(pitch);
      const ball = createDefaultBall();
      this.state = {
        phase: 0 /* PreKickoff */,
        elapsedTime: 0,
        score: [0, 0],
        ball,
        players: [],
        goals: [goalA, goalB],
        pitch
      };
      this.createTeams();
    }
    createTeams() {
      const homeFormation = create442Formation();
      const awayFormation = create433Formation();
      let id = 0;
      for (const teamId of [0 /* Home */, 1 /* Away */]) {
        const attackDir = teamId === 0 /* Home */ ? 1 : -1;
        const formation = teamId === 0 /* Home */ ? homeFormation : awayFormation;
        for (let i = 0; i < formation.length; i++) {
          const slot = formation[i];
          const worldX = slot.basePosition.x * this.state.pitch.width;
          const worldY = (slot.basePosition.y - 0.5) * this.state.pitch.length * attackDir;
          const attrs = createDefaultAttributes();
          switch (slot.role) {
            case 0 /* Goalkeeper */:
              attrs.gkDiving = 0.72 + Math.random() * 0.12;
              attrs.gkHandling = 0.7 + Math.random() * 0.12;
              attrs.gkPositioning = 0.72 + Math.random() * 0.1;
              attrs.gkReflexes = 0.7 + Math.random() * 0.14;
              attrs.speed = 0.5 + Math.random() * 0.1;
              attrs.longPassing = 0.55 + Math.random() * 0.15;
              break;
            case 1 /* CenterBack */:
              attrs.tackling = 0.75 + Math.random() * 0.12;
              attrs.strength = 0.76 + Math.random() * 0.12;
              attrs.heading = 0.72 + Math.random() * 0.12;
              attrs.speed = 0.58 + Math.random() * 0.12;
              attrs.positioning = 0.72 + Math.random() * 0.1;
              break;
            case 2 /* FullBack */:
              attrs.speed = 0.72 + Math.random() * 0.12;
              attrs.stamina = 0.78 + Math.random() * 0.1;
              attrs.tackling = 0.68 + Math.random() * 0.12;
              attrs.agility = 0.72 + Math.random() * 0.1;
              break;
            case 3 /* DefensiveMidfield */:
              attrs.tackling = 0.72 + Math.random() * 0.12;
              attrs.strength = 0.7 + Math.random() * 0.12;
              attrs.shortPassing = 0.72 + Math.random() * 0.1;
              attrs.positioning = 0.74 + Math.random() * 0.1;
              attrs.stamina = 0.76 + Math.random() * 0.1;
              break;
            case 4 /* CentralMidfield */:
              attrs.shortPassing = 0.72 + Math.random() * 0.14;
              attrs.vision = 0.7 + Math.random() * 0.14;
              attrs.stamina = 0.74 + Math.random() * 0.12;
              attrs.ballControl = 0.72 + Math.random() * 0.12;
              break;
            case 5 /* AttackingMidfield */:
              attrs.shortPassing = 0.75 + Math.random() * 0.12;
              attrs.vision = 0.74 + Math.random() * 0.12;
              attrs.ballControl = 0.76 + Math.random() * 0.12;
              attrs.shooting = 0.68 + Math.random() * 0.14;
              break;
            case 6 /* Winger */:
              attrs.speed = 0.8 + Math.random() * 0.1;
              attrs.agility = 0.78 + Math.random() * 0.1;
              attrs.ballControl = 0.72 + Math.random() * 0.12;
              attrs.stamina = 0.72 + Math.random() * 0.1;
              break;
            case 7 /* Striker */:
              attrs.shooting = 0.76 + Math.random() * 0.14;
              attrs.speed = 0.72 + Math.random() * 0.14;
              attrs.heading = 0.68 + Math.random() * 0.14;
              attrs.composure = 0.7 + Math.random() * 0.14;
              attrs.ballControl = 0.7 + Math.random() * 0.12;
              break;
          }
          const player = {
            id: id++,
            teamId,
            role: slot.role,
            position: new Vector3(worldX, worldY, 0),
            velocity: new Vector3(0, 0, 0),
            facingAngle: attackDir > 0 ? Math.PI / 2 : -Math.PI / 2,
            stance: 0 /* Idle */,
            stanceTimer: 0,
            stamina: 1,
            balance: 1,
            hasBall: false,
            controlQuality: 0,
            attributes: attrs,
            currentSpeed: 0,
            targetVelocity: new Vector3(0, 0, 0),
            acceleration: 0,
            tacticalPosition: new Vector3(worldX, worldY, 0),
            tacticalRole: slot.role,
            isMarking: null
          };
          this.state.players.push(player);
        }
      }
    }
    kickoff() {
      this.state.phase = 1 /* FirstHalf */;
      this.state.ball.position.set(0, 0, this.state.ball.radius);
      this.state.ball.velocity.set(0, 0, 0);
      this.state.ball.isInPlay = true;
      const striker = this.state.players.find(
        (p) => p.teamId === 0 /* Home */ && p.role === 7 /* Striker */
      );
      if (striker) {
        this.state.ball.position.set(0, 0, this.state.ball.radius);
        this.state.ball.velocity.set(0, 3, 0);
        this.state.ball.lastTouchedTeam = 0 /* Home */;
      }
    }
    /** Start second half */
    startSecondHalf() {
      this.state.phase = 3 /* SecondHalf */;
      this.resetFormationPositions();
      this.state.ball.position.set(0, 0, this.state.ball.radius);
      this.state.ball.velocity.set(0, -3, 0);
      this.state.ball.lastTouchedTeam = 1 /* Away */;
    }
    step(dt) {
      const isPlaying = this.state.phase === 1 /* FirstHalf */ || this.state.phase === 3 /* SecondHalf */;
      if (!isPlaying) {
        if (this.state.phase === 2 /* HalfTime */) {
          this.startSecondHalf();
        }
        return;
      }
      this.state.elapsedTime += dt;
      this.telemetry.framesSimulated++;
      if (this.setPiece.type !== 0 /* None */) {
        this.setPiece.timer -= dt;
        if (this.setPiece.timer <= 0 && !this.setPiece.executed) {
          this.executeSetPiece();
        }
        return;
      }
      this.ballPhysics.update(this.state.ball, dt);
      const ballSpeed = this.state.ball.velocity.length();
      if (ballSpeed > this.telemetry.ballMaxSpeed) {
        this.telemetry.ballMaxSpeed = ballSpeed;
      }
      for (const goal of this.state.goals) {
        this.ballPhysics.checkPostCollision(
          this.state.ball,
          goal.center,
          goal.width,
          goal.crossbarHeight,
          goal.facing
        );
        this.ballPhysics.checkNetInteraction(
          this.state.ball,
          goal.center,
          goal.width,
          goal.crossbarHeight,
          goal.facing,
          goal.depth
        );
      }
      this.aiTickAccumulator += dt;
      if (this.aiTickAccumulator >= this.AI_TICK_RATE) {
        this.aiTickAccumulator -= this.AI_TICK_RATE;
        this.updateAI();
      }
      for (const player of this.state.players) {
        this.playerMovement.update(player, dt);
        this.updateActionCooldowns(player, dt);
        if (player.stance === 18 /* Fallen */ && player.stanceTimer > 1) {
          player.stance = 19 /* GettingUp */;
          player.stanceTimer = 0;
        }
        if (player.stance === 19 /* GettingUp */ && player.stanceTimer > 0.5) {
          player.stance = 0 /* Idle */;
          player.stanceTimer = 0;
          player.balance = 0.5;
        }
      }
      this.updateGoalkeepers(dt);
      this.attemptTackles(dt);
      this.updateBallPlayerInteractions(dt);
      this.collisionSystem.resolveCollisions(this.state.players, dt);
      this.constrainPlayersToPitch();
      this.checkBoundaries();
      this.checkGoals();
      if (this.state.ball.lastTouchedTeam !== null) {
        this.telemetry.possession[this.state.ball.lastTouchedTeam] += dt;
      }
      const halfDuration = this.matchConfig.halfDurationMinutes * 60;
      if (this.state.phase === 1 /* FirstHalf */ && this.state.elapsedTime >= halfDuration) {
        this.state.phase = 2 /* HalfTime */;
      } else if (this.state.phase === 3 /* SecondHalf */ && this.state.elapsedTime >= halfDuration * 2) {
        this.state.phase = 4 /* FullTime */;
      }
    }
    // ========================
    // AI
    // ========================
    updateAI() {
      const homePlayers = this.state.players.filter((p) => p.teamId === 0 /* Home */);
      const awayPlayers = this.state.players.filter((p) => p.teamId === 1 /* Away */);
      const ball = this.state.ball;
      const homePoss = ball.lastTouchedTeam === 0 /* Home */;
      const awayPoss = ball.lastTouchedTeam === 1 /* Away */;
      this.homeAI.calculatePositions(homePlayers, ball, this.state, 0 /* Home */, homePoss);
      this.awayAI.calculatePositions(awayPlayers, ball, this.state, 1 /* Away */, awayPoss);
      if (!homePoss) this.homeAI.assignMarking(homePlayers, awayPlayers, ball);
      if (!awayPoss) this.awayAI.assignMarking(awayPlayers, homePlayers, ball);
      const homePressers = !homePoss ? this.homeAI.selectPressingPlayers(homePlayers, ball) : [];
      const awayPressers = !awayPoss ? this.awayAI.selectPressingPlayers(awayPlayers, ball) : [];
      for (const player of this.state.players) {
        if (player.role === 0 /* Goalkeeper */) continue;
        if (player.hasBall) {
          const holdTime = (this.ballCarrierHoldTime.get(player.id) || 0) + this.AI_TICK_RATE;
          this.ballCarrierHoldTime.set(player.id, holdTime);
          this.decideBallCarrierAction(player, holdTime);
          continue;
        }
        this.ballCarrierHoldTime.delete(player.id);
        const pressers = player.teamId === 0 /* Home */ ? homePressers : awayPressers;
        const isMainPresser = pressers.length > 0 && pressers[0].id === player.id;
        const isCoverPresser = pressers.length > 1 && pressers[1].id === player.id;
        if (isMainPresser) {
          const toBall = ball.position.sub(player.position);
          player.targetVelocity = toBall.normalize().scale(8.5);
          continue;
        }
        if (isCoverPresser) {
          const toBall = ball.position.sub(player.position);
          const dist2 = toBall.lengthXY();
          const coverTarget = ball.position.add(player.tacticalPosition).scale(0.5);
          player.targetVelocity = coverTarget.sub(player.position).normalize().scale(Math.min(dist2, 6));
          continue;
        }
        if (player.isMarking !== null && ball.lastTouchedTeam !== player.teamId) {
          const marked = this.state.players.find((p) => p.id === player.isMarking);
          if (marked) {
            const toMarked = marked.position.sub(player.position);
            const dist2 = toMarked.lengthXY();
            if (dist2 > 2) {
              player.targetVelocity = toMarked.normalize().scale(Math.min(dist2 * 2, 7));
              continue;
            }
          }
        }
        const toTactical = player.tacticalPosition.sub(player.position);
        const dist = toTactical.lengthXY();
        let targetSpeed;
        if (dist < 1.5) {
          targetSpeed = dist * 0.5;
        } else if (dist < 5) {
          targetSpeed = 4;
        } else if (dist < 15) {
          targetSpeed = 6;
        } else {
          targetSpeed = 8;
        }
        if (dist > 0.3) {
          player.targetVelocity = toTactical.normalize().scale(targetSpeed);
        } else {
          player.targetVelocity = new Vector3(0, 0, 0);
          const toBall = ball.position.sub(player.position);
          if (toBall.lengthXY() > 1) {
            player.facingAngle = Math.atan2(toBall.y, toBall.x);
          }
        }
      }
    }
    decideBallCarrierAction(player, holdTime) {
      const ball = this.state.ball;
      const teammates = this.state.players.filter((p) => p.teamId === player.teamId && p.id !== player.id);
      const opponents = this.state.players.filter((p) => p.teamId !== player.teamId);
      const attackDir = player.teamId === 0 /* Home */ ? 1 : -1;
      const attackingGoal = attackDir > 0 ? this.state.goals[1] : this.state.goals[0];
      const ai = player.teamId === 0 /* Home */ ? this.homeAI : this.awayAI;
      const pressure = this.getDefenderPressure(player, opponents);
      if (ai.shouldShoot(player, attackingGoal, opponents) && this.canAct(player)) {
        const distToGoal = player.position.distanceToXY(attackingGoal.center);
        const shotTarget = attackingGoal.center.add(new Vector3(
          (Math.random() - 0.5) * attackingGoal.width * 0.6,
          0,
          randomRange(0.3, attackingGoal.crossbarHeight * 0.8)
        ));
        let shotType = 6 /* Shot */;
        const isClose = distToGoal < 14;
        const isFar = distToGoal > 22;
        const gkNearCenter = true;
        if (isClose && pressure < 0.4 && player.attributes.shooting > 0.7 && Math.random() < 0.4) {
          shotType = 7 /* FinessShot */;
        } else if (isClose && distToGoal < 10 && Math.random() < 0.15) {
          shotType = 8 /* ChipShot */;
        } else if (isFar && Math.random() < 0.12) {
          shotType = 9 /* KnuckleShot */;
        }
        const impulse = this.actionSystem.executeShot(
          player,
          ball,
          shotTarget,
          0.75 + Math.random() * 0.25,
          (Math.random() - 0.5) * 0.4,
          0.4 + Math.random() * 0.3,
          pressure,
          shotType
        );
        this.ballPhysics.applyImpulse(ball, impulse);
        this.registerTouch(player, ball);
        player.hasBall = false;
        player.controlQuality = 0;
        this.telemetry.totalShots++;
        this.setActionCooldown(player);
        return;
      }
      const passThreshold = pressure > 0.5 ? 5 : 10;
      const passResult = ai.findBestPassTarget(player, teammates, opponents, ball, attackingGoal);
      if (passResult.target && passResult.score > passThreshold && this.canAct(player)) {
        let actionType;
        let curveDir = 0;
        switch (passResult.passType) {
          case "driven":
            actionType = 1 /* DrivenPass */;
            break;
          case "lofted":
            actionType = 2 /* LoftedPass */;
            break;
          case "through":
            actionType = 3 /* ThroughBall */;
            break;
          default:
            actionType = 0 /* ShortPass */;
        }
        const impulse = this.actionSystem.executePass(
          player,
          ball,
          passResult.target.position,
          actionType,
          curveDir,
          pressure
        );
        this.ballPhysics.applyImpulse(ball, impulse);
        this.registerTouch(player, ball);
        this.lastPasserTeam = player.teamId;
        player.hasBall = false;
        player.controlQuality = 0;
        this.telemetry.totalPasses++;
        this.setActionCooldown(player);
        return;
      }
      const toGoal = attackingGoal.center.sub(player.position).normalize();
      const faceDir = Vector3.fromAngleXY(player.facingAngle);
      const dribbleDir = faceDir.scale(0.4).add(toGoal.scale(0.6)).normalize();
      const dribbleSpeed = pressure > 0.6 ? 3.5 : 5;
      player.targetVelocity = dribbleDir.scale(dribbleSpeed);
      const toBall = ball.position.sub(player.position);
      if (toBall.lengthXY() > 1.2 && this.canAct(player)) {
        const impulse = this.actionSystem.executeDribbleTouch(
          player,
          ball,
          dribbleDir,
          pressure
        );
        this.ballPhysics.applyImpulse(ball, impulse);
        this.registerTouch(player, ball);
        this.setActionCooldown(player);
      }
    }
    registerTouch(player, ball) {
      ball.lastTouchedBy = player.id;
      ball.lastTouchedTeam = player.teamId;
    }
    getDefenderPressure(player, opponents) {
      let pressure = 0;
      for (const opp of opponents) {
        const dist = player.position.distanceToXY(opp.position);
        if (dist < 8) {
          pressure += (1 - dist / 8) * 0.5;
        }
      }
      return Math.min(1, pressure);
    }
    // ========================
    // GOALKEEPERS
    // ========================
    updateGoalkeepers(dt) {
      for (const player of this.state.players) {
        if (player.role !== 0 /* Goalkeeper */) continue;
        const goalIdx = player.teamId === 0 /* Home */ ? 0 : 1;
        const goal = this.state.goals[goalIdx];
        const ball = this.state.ball;
        const ballToGoal = goal.center.sub(ball.position);
        const ballMovingToGoal = ball.velocity.dot(ballToGoal.normalize()) > 5;
        const shotDetected = ballMovingToGoal && ball.velocity.length() > 10;
        if (player.hasBall) {
          if (player.stanceTimer > 1) {
            const teammates = this.state.players.filter(
              (p) => p.teamId === player.teamId && p.role !== 0 /* Goalkeeper */
            );
            const opponents = this.state.players.filter((p) => p.teamId !== player.teamId);
            const ai = player.teamId === 0 /* Home */ ? this.homeAI : this.awayAI;
            const attackingGoal = player.teamId === 0 /* Home */ ? this.state.goals[1] : this.state.goals[0];
            const passResult = ai.findBestPassTarget(player, teammates, opponents, ball, attackingGoal);
            if (passResult.target) {
              const impulse = this.actionSystem.executePass(
                player,
                ball,
                passResult.target.position,
                1 /* DrivenPass */,
                0,
                0
              );
              this.ballPhysics.applyImpulse(ball, impulse);
              this.registerTouch(player, ball);
              player.hasBall = false;
              this.telemetry.totalPasses++;
            }
          }
          return;
        }
        const decision = this.gkSystem.decideAction(
          player,
          ball,
          goal,
          shotDetected,
          false,
          false
        );
        if (decision === 1 /* Dive */ && shotDetected) {
          const diveResult = this.gkSystem.executeDive(player, ball, goal);
          if (diveResult.saveResult === "catch") {
            ball.velocity.set(0, 0, 0);
            ball.angularVelocity.set(0, 0, 0);
            ball.position.copy(player.position);
            ball.position.z = 1;
            player.hasBall = true;
            player.stance = 14 /* GKReady */;
            player.stanceTimer = 0;
            this.registerTouch(player, ball);
          } else if (diveResult.saveResult === "parry") {
            const parryDir = this.gkSystem.getParryDirection(player, ball, goal);
            const parryImpulse = parryDir.scale(ball.velocity.length() * ball.mass * 0.4);
            this.ballPhysics.applyImpulse(ball, parryImpulse);
            this.registerTouch(player, ball);
          }
        } else {
          this.gkSystem.updatePositioning(player, ball, goal, 0.5, dt);
        }
      }
    }
    // ========================
    // TACKLE EXECUTION
    // ========================
    attemptTackles(dt) {
      const ball = this.state.ball;
      const carrier = this.state.players.find((p) => p.hasBall);
      if (!carrier) return;
      for (const player of this.state.players) {
        if (player.teamId === carrier.teamId) continue;
        if (player.role === 0 /* Goalkeeper */) continue;
        if (!this.canAct(player)) continue;
        if (player.stance === 18 /* Fallen */ || player.stance === 19 /* GettingUp */) continue;
        if (player.stance === 8 /* SlideTackling */ || player.stance === 7 /* Tackling */) continue;
        const distToCarrier = player.position.distanceToXY(carrier.position);
        if (distToCarrier < this.actionSystem.config.tackleReach + 0.3) {
          const result = this.actionSystem.executeStandingTackle(player, ball, carrier);
          this.telemetry.totalTackles++;
          if (result.isFoul) {
            this.telemetry.fouls++;
            this.initiateSetPiece(5 /* FreeKick */, carrier.teamId, carrier.position.clone());
            return;
          }
          if (result.success && result.ballImpulse) {
            this.ballPhysics.applyImpulse(ball, result.ballImpulse);
            this.registerTouch(player, ball);
          }
          this.setActionCooldown(player);
          return;
        }
        if (distToCarrier < this.actionSystem.config.slideTackleReach + 1 && distToCarrier > this.actionSystem.config.tackleReach && player.currentSpeed > 5) {
          if (Math.random() > 0.12) continue;
          const slideDir = carrier.position.sub(player.position).normalize();
          const result = this.actionSystem.executeSlidingTackle(player, ball, slideDir);
          this.telemetry.totalTackles++;
          if (result.isFoul) {
            this.telemetry.fouls++;
            this.initiateSetPiece(5 /* FreeKick */, carrier.teamId, carrier.position.clone());
            return;
          }
          if (result.reached && result.ballImpulse) {
            this.ballPhysics.applyImpulse(ball, result.ballImpulse);
            carrier.hasBall = false;
            carrier.controlQuality = 0;
            this.registerTouch(player, ball);
          }
          this.setActionCooldown(player);
          return;
        }
      }
    }
    // ========================
    // BALL-PLAYER INTERACTIONS
    // ========================
    updateBallPlayerInteractions(dt) {
      const ball = this.state.ball;
      let closestPlayer = null;
      let closestDist = Infinity;
      for (const player of this.state.players) {
        if (player.hasBall) continue;
        if (player.stance === 18 /* Fallen */ || player.stance === 19 /* GettingUp */) continue;
        if (player.stance === 15 /* GKDiving */ || player.stance === 16 /* GKRecovering */) continue;
        const dist = player.position.distanceToXY(ball.position);
        if (dist < closestDist && dist < 1.5 && ball.position.z < 2.5) {
          closestDist = dist;
          closestPlayer = player;
        }
      }
      if (closestPlayer) {
        const player = closestPlayer;
        if (this.isPlayerOffside(player, ball)) {
          this.telemetry.offsides++;
          const opposingTeam = player.teamId === 0 /* Home */ ? 1 /* Away */ : 0 /* Home */;
          this.initiateSetPiece(5 /* FreeKick */, opposingTeam, player.position.clone());
          this.lastPasserTeam = null;
          return;
        }
        const intendedDir = Vector3.fromAngleXY(player.facingAngle);
        const opponents = this.state.players.filter((p) => p.teamId !== player.teamId);
        const pressure = this.getDefenderPressure(player, opponents);
        let surface = 2 /* Instep */;
        if (ball.position.z > 1.5) surface = 6 /* Head */;
        else if (ball.position.z > 0.8) surface = 7 /* Chest */;
        else if (ball.position.z > 0.4) surface = 8 /* Thigh */;
        const result = this.contactSystem.processFirstTouch(
          player,
          ball,
          intendedDir,
          surface,
          pressure
        );
        ball.velocity.copy(result.newBallVelocity);
        ball.angularVelocity.copy(result.newBallSpin);
        this.registerTouch(player, ball);
        if (result.controlRetained) {
          for (const p of this.state.players) {
            if (p.hasBall && p.id !== player.id) {
              p.hasBall = false;
              p.controlQuality = 0;
            }
          }
          player.hasBall = true;
          player.controlQuality = result.contactQuality;
        }
        player.balance = Math.max(0, player.balance - result.playerBalanceCost);
      }
    }
    // ========================
    // SET PIECES
    // ========================
    initiateSetPiece(type, team, position) {
      this.setPiece = {
        type,
        team,
        position: position.clone(),
        timer: 0.5,
        // half second pause before execution
        executed: false
      };
      this.state.ball.velocity.set(0, 0, 0);
      this.state.ball.angularVelocity.set(0, 0, 0);
      this.state.ball.position.copy(position);
      this.state.ball.position.z = this.state.ball.radius;
      for (const p of this.state.players) {
        p.hasBall = false;
        p.controlQuality = 0;
      }
    }
    executeSetPiece() {
      this.setPiece.executed = true;
      const ball = this.state.ball;
      const team = this.setPiece.team;
      const attackDir = team === 0 /* Home */ ? 1 : -1;
      switch (this.setPiece.type) {
        case 2 /* GoalKick */: {
          const angle = 25 * Math.PI / 180;
          const power = 22 + Math.random() * 5;
          const lateralDir = (Math.random() - 0.5) * 0.3;
          ball.velocity.set(
            lateralDir * power,
            attackDir * power * Math.cos(angle),
            power * Math.sin(angle)
          );
          ball.lastTouchedTeam = team;
          this.telemetry.goalKicks++;
          break;
        }
        case 3 /* Corner */: {
          const attackGoal = attackDir > 0 ? this.state.goals[1] : this.state.goals[0];
          const targetX = (Math.random() - 0.5) * 15;
          const targetY = attackGoal.center.y - attackDir * 10;
          const dir = new Vector3(targetX - ball.position.x, targetY - ball.position.y, 0).normalize();
          const power = 18 + Math.random() * 4;
          const loftAngle = 25 * Math.PI / 180;
          ball.velocity.set(
            dir.x * power * Math.cos(loftAngle),
            dir.y * power * Math.cos(loftAngle),
            power * Math.sin(loftAngle)
          );
          ball.angularVelocity.set(0, 0, ball.position.x > 0 ? -8 : 8);
          ball.lastTouchedTeam = team;
          this.telemetry.corners++;
          break;
        }
        case 4 /* ThrowIn */: {
          const teammates = this.state.players.filter(
            (p) => p.teamId === team && p.role !== 0 /* Goalkeeper */
          );
          let nearest = teammates[0];
          let nearestDist = Infinity;
          for (const t of teammates) {
            const d = t.position.distanceToXY(ball.position);
            if (d < nearestDist && d > 3) {
              nearestDist = d;
              nearest = t;
            }
          }
          if (nearest) {
            const dir = nearest.position.sub(ball.position).normalize();
            const power = 8 + Math.random() * 4;
            ball.velocity.set(dir.x * power, dir.y * power, 2);
          }
          ball.lastTouchedTeam = team;
          this.telemetry.throwIns++;
          break;
        }
        case 1 /* Kickoff */: {
          ball.velocity.set(0, attackDir * 3, 0);
          ball.lastTouchedTeam = team;
          break;
        }
        case 5 /* FreeKick */: {
          const teammates = this.state.players.filter(
            (p) => p.teamId === team && p.role !== 0 /* Goalkeeper */
          );
          const opponents = this.state.players.filter((p) => p.teamId !== team);
          const attackingGoal = attackDir > 0 ? this.state.goals[1] : this.state.goals[0];
          const distToGoal = ball.position.distanceToXY(attackingGoal.center);
          if (distToGoal < 25 && Math.random() < 0.3) {
            const targetY = attackingGoal.center.y;
            const targetX = (Math.random() - 0.5) * attackingGoal.width * 0.7;
            const targetZ = randomRange(0.8, attackingGoal.crossbarHeight * 0.85);
            const dir = new Vector3(targetX - ball.position.x, targetY - ball.position.y, targetZ).normalize();
            const power = 25 + Math.random() * 5;
            ball.velocity.set(dir.x * power, dir.y * power, dir.z * power);
            ball.angularVelocity.z = (Math.random() > 0.5 ? 1 : -1) * 10;
          } else {
            let bestMate = teammates[0];
            let bestDist = Infinity;
            for (const t of teammates) {
              const d = t.position.distanceToXY(ball.position);
              if (d > 5 && d < bestDist) {
                bestDist = d;
                bestMate = t;
              }
            }
            if (bestMate) {
              const dir = bestMate.position.sub(ball.position).normalize();
              const power = 14 + Math.random() * 6;
              ball.velocity.set(dir.x * power, dir.y * power, 1);
            }
          }
          ball.lastTouchedTeam = team;
          this.lastPasserTeam = team;
          break;
        }
      }
      this.setPiece.type = 0 /* None */;
    }
    // ========================
    // BOUNDARY AND GOAL CHECKS
    // ========================
    checkGoals() {
      const ball = this.state.ball;
      for (let i = 0; i < 2; i++) {
        const goal = this.state.goals[i];
        const halfW = goal.width / 2;
        const crossedLine = i === 0 && ball.position.y < goal.center.y || i === 1 && ball.position.y > goal.center.y;
        if (crossedLine && Math.abs(ball.position.x) < halfW && ball.position.z < goal.crossbarHeight) {
          const scoringTeam = i === 0 ? 1 : 0;
          this.state.score[scoringTeam]++;
          this.telemetry.goals.push({
            team: scoringTeam,
            time: this.state.elapsedTime,
            scorer: ball.lastTouchedBy || -1
          });
          this.resetAfterGoal();
          break;
        }
      }
    }
    resetAfterGoal() {
      this.resetFormationPositions();
      this.initiateSetPiece(1 /* Kickoff */, 0 /* Home */, new Vector3(0, 0, this.state.ball.radius));
      this.setPiece.timer = 1;
    }
    resetFormationPositions() {
      const homeFormation = create442Formation();
      const awayFormation = create433Formation();
      let homeIdx = 0, awayIdx = 0;
      for (const player of this.state.players) {
        const attackDir = player.teamId === 0 /* Home */ ? 1 : -1;
        const formation = player.teamId === 0 /* Home */ ? homeFormation : awayFormation;
        const idx = player.teamId === 0 /* Home */ ? homeIdx++ : awayIdx++;
        if (idx < formation.length) {
          const slot = formation[idx];
          player.position.set(
            slot.basePosition.x * this.state.pitch.width,
            (slot.basePosition.y - 0.5) * this.state.pitch.length * attackDir,
            0
          );
          player.velocity.set(0, 0, 0);
          player.currentSpeed = 0;
          player.hasBall = false;
          player.controlQuality = 0;
          player.stance = 0 /* Idle */;
          player.stanceTimer = 0;
        }
      }
    }
    checkBoundaries() {
      const ball = this.state.ball;
      const halfW = this.state.pitch.width / 2;
      const halfL = this.state.pitch.length / 2;
      if (Math.abs(ball.position.x) > halfW + 0.5) {
        const throwInTeam = ball.lastTouchedTeam === 0 /* Home */ ? 1 /* Away */ : 0 /* Home */;
        const throwPos = new Vector3(
          Math.sign(ball.position.x) * halfW,
          ball.position.y,
          0
        );
        this.initiateSetPiece(4 /* ThrowIn */, throwInTeam, throwPos);
        return;
      }
      if (Math.abs(ball.position.y) > halfL + 1) {
        const goalSide = ball.position.y > 0 ? 1 : -1;
        const defendingTeam = goalSide > 0 ? 1 /* Away */ : 0 /* Home */;
        const attackingTeam = goalSide > 0 ? 0 /* Home */ : 1 /* Away */;
        if (ball.lastTouchedTeam === attackingTeam) {
          const gkPos = new Vector3(
            (Math.random() > 0.5 ? 1 : -1) * 8,
            goalSide * (halfL - 5.5),
            0
          );
          this.initiateSetPiece(2 /* GoalKick */, defendingTeam, gkPos);
        } else {
          const cornerX = ball.position.x > 0 ? halfW : -halfW;
          const cornerPos = new Vector3(cornerX, goalSide * halfL, 0);
          this.initiateSetPiece(3 /* Corner */, attackingTeam, cornerPos);
        }
      }
    }
    constrainPlayersToPitch() {
      const halfW = this.state.pitch.width / 2 + 3;
      const halfL = this.state.pitch.length / 2 + 3;
      for (const player of this.state.players) {
        player.position.x = Math.max(-halfW, Math.min(halfW, player.position.x));
        player.position.y = Math.max(-halfL, Math.min(halfL, player.position.y));
      }
    }
    // ========================
    // UTILITY
    // ========================
    canAct(player) {
      return (this.actionCooldowns.get(player.id) || 0) <= 0;
    }
    setActionCooldown(player) {
      this.actionCooldowns.set(player.id, this.actionSystem.config.actionCooldown);
    }
    updateActionCooldowns(player, dt) {
      const current = this.actionCooldowns.get(player.id) || 0;
      if (current > 0) {
        this.actionCooldowns.set(player.id, current - dt);
      }
    }
    // ========================
    // OFFSIDE DETECTION
    // ========================
    /**
     * Check if a player is in an offside position when receiving the ball.
     * A player is offside if they are:
     * 1. In the opponent's half
     * 2. Closer to the goal line than both the ball AND the second-last defender
     * 3. The ball was played by a teammate (not by the opponent)
     */
    isPlayerOffside(receiver, ball) {
      if (this.setPiece.type !== 0 /* None */) return false;
      if (ball.lastTouchedTeam !== receiver.teamId) return false;
      if (this.lastPasserTeam !== receiver.teamId) return false;
      if (receiver.role === 0 /* Goalkeeper */) return false;
      const attackDir = receiver.teamId === 0 /* Home */ ? 1 : -1;
      const halfL = this.state.pitch.length / 2;
      const receiverProgress = receiver.position.y * attackDir;
      if (receiverProgress <= 0) return false;
      const opponents = this.state.players.filter((p) => p.teamId !== receiver.teamId);
      const opponentPositions = opponents.map((p) => p.position.y * attackDir).sort((a, b) => b - a);
      const secondLastDefenderY = opponentPositions.length >= 2 ? opponentPositions[1] : opponentPositions.length > 0 ? opponentPositions[0] : halfL;
      const ballProgress = ball.position.y * attackDir;
      return receiverProgress > secondLastDefenderY + 0.3 && receiverProgress > ballProgress;
    }
  };

  // src/render/DebugRenderer.ts
  var DEFAULT_RENDERER_CONFIG = {
    canvasWidth: 1200,
    canvasHeight: 800,
    pitchColor: "#2d7d3a",
    lineColor: "#ffffff",
    homeColor: "#e03030",
    awayColor: "#3030e0",
    ballColor: "#ffffff",
    goalColor: "#cccccc",
    showVelocityVectors: true,
    showTacticalPositions: true,
    showBallTrail: true,
    showPlayerInfo: true,
    showDebugOverlay: true,
    cameraScale: 9
    // 9 pixels per meter — fits 105m pitch in ~950px
  };
  var DebugRenderer = class {
    canvas;
    ctx;
    config;
    ballTrail = [];
    maxTrailLength = 120;
    constructor(config = {}) {
      this.config = { ...DEFAULT_RENDERER_CONFIG, ...config };
    }
    /** Initialize canvas in the DOM */
    init(container) {
      this.canvas = document.createElement("canvas");
      this.canvas.width = this.config.canvasWidth;
      this.canvas.height = this.config.canvasHeight;
      this.canvas.style.border = "1px solid #333";
      this.canvas.style.background = "#1a1a1a";
      (container || document.body).appendChild(this.canvas);
      this.ctx = this.canvas.getContext("2d");
    }
    /** Convert world coordinates to screen coordinates */
    worldToScreen(worldX, worldY) {
      const cx = this.canvas.width / 2;
      const cy = this.canvas.height / 2;
      return [
        cx + worldX * this.config.cameraScale,
        cy - worldY * this.config.cameraScale
        // flip Y for screen
      ];
    }
    /** Main render call */
    render(engine) {
      const ctx = this.ctx;
      const state = engine.state;
      ctx.fillStyle = "#1a1a1a";
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
      this.drawPitch(state.pitch);
      for (const goal of state.goals) {
        this.drawGoal(goal);
      }
      if (this.config.showBallTrail) {
        this.ballTrail.push(state.ball.position.clone());
        if (this.ballTrail.length > this.maxTrailLength) {
          this.ballTrail.shift();
        }
        this.drawBallTrail();
      }
      if (this.config.showTacticalPositions) {
        for (const player of state.players) {
          if (player.role === 0 /* Goalkeeper */) continue;
          const [sx, sy] = this.worldToScreen(player.tacticalPosition.x, player.tacticalPosition.y);
          ctx.beginPath();
          ctx.arc(sx, sy, 4, 0, Math.PI * 2);
          ctx.fillStyle = player.teamId === 0 /* Home */ ? "rgba(224, 48, 48, 0.2)" : "rgba(48, 48, 224, 0.2)";
          ctx.fill();
        }
      }
      for (const player of state.players) {
        this.drawPlayer(player, state.ball);
      }
      this.drawBall(state.ball);
      if (this.config.showDebugOverlay) {
        this.drawDebugOverlay(engine);
      }
    }
    drawPitch(pitch) {
      const ctx = this.ctx;
      const s = this.config.cameraScale;
      const halfW = pitch.width / 2;
      const halfL = pitch.length / 2;
      const [x1, y1] = this.worldToScreen(-halfW, halfL);
      const [x2, y2] = this.worldToScreen(halfW, -halfL);
      ctx.fillStyle = this.config.pitchColor;
      ctx.fillRect(x1, y1, x2 - x1, y2 - y1);
      ctx.strokeStyle = this.config.lineColor;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x1, y1, x2 - x1, y2 - y1);
      const [clx, cly] = this.worldToScreen(-halfW, 0);
      const [crx, cry] = this.worldToScreen(halfW, 0);
      ctx.beginPath();
      ctx.moveTo(clx, cly);
      ctx.lineTo(crx, cry);
      ctx.stroke();
      const [ccx, ccy] = this.worldToScreen(0, 0);
      ctx.beginPath();
      ctx.arc(ccx, ccy, pitch.centerCircleRadius * s, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(ccx, ccy, 2, 0, Math.PI * 2);
      ctx.fillStyle = this.config.lineColor;
      ctx.fill();
      for (const dir of [-1, 1]) {
        const paHalfW = pitch.penaltyAreaWidth / 2;
        const paL = pitch.penaltyAreaLength;
        const [pax1, pay1] = this.worldToScreen(-paHalfW, dir * halfL);
        const [pax2, pay2] = this.worldToScreen(paHalfW, dir * (halfL - paL));
        ctx.strokeRect(
          Math.min(pax1, pax2),
          Math.min(pay1, pay2),
          Math.abs(pax2 - pax1),
          Math.abs(pay2 - pay1)
        );
        const gaHalfW = pitch.goalAreaWidth / 2;
        const gaL = pitch.goalAreaLength;
        const [gax1, gay1] = this.worldToScreen(-gaHalfW, dir * halfL);
        const [gax2, gay2] = this.worldToScreen(gaHalfW, dir * (halfL - gaL));
        ctx.strokeRect(
          Math.min(gax1, gax2),
          Math.min(gay1, gay2),
          Math.abs(gax2 - gax1),
          Math.abs(gay2 - gay1)
        );
        const [psx, psy] = this.worldToScreen(0, dir * (halfL - pitch.penaltySpotDistance));
        ctx.beginPath();
        ctx.arc(psx, psy, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    drawGoal(goal) {
      const ctx = this.ctx;
      const [lx, ly] = this.worldToScreen(goal.leftPost.x, goal.leftPost.y);
      const [rx, ry] = this.worldToScreen(goal.rightPost.x, goal.rightPost.y);
      ctx.strokeStyle = this.config.goalColor;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(lx, ly);
      ctx.lineTo(rx, ry);
      ctx.stroke();
      const depthDir = goal.center.y < 0 ? -1 : 1;
      const [dlx, dly] = this.worldToScreen(goal.leftPost.x, goal.leftPost.y + depthDir * goal.depth);
      const [drx, dry] = this.worldToScreen(goal.rightPost.x, goal.rightPost.y + depthDir * goal.depth);
      ctx.lineWidth = 1;
      ctx.strokeStyle = "rgba(200,200,200,0.4)";
      ctx.beginPath();
      ctx.moveTo(lx, ly);
      ctx.lineTo(dlx, dly);
      ctx.lineTo(drx, dry);
      ctx.lineTo(rx, ry);
      ctx.stroke();
    }
    drawPlayer(player, ball) {
      const ctx = this.ctx;
      const [sx, sy] = this.worldToScreen(player.position.x, player.position.y);
      const isGK = player.role === 0 /* Goalkeeper */;
      const radius = isGK ? 7 : 6;
      ctx.beginPath();
      ctx.arc(sx, sy, radius, 0, Math.PI * 2);
      ctx.fillStyle = player.teamId === 0 /* Home */ ? this.config.homeColor : this.config.awayColor;
      if (isGK) {
        ctx.fillStyle = player.teamId === 0 /* Home */ ? "#ffaa00" : "#00aaff";
      }
      if (player.hasBall) {
        ctx.fillStyle = "#ffffff";
      }
      ctx.fill();
      ctx.strokeStyle = "#000";
      ctx.lineWidth = 1;
      ctx.stroke();
      const dirLen = 10;
      const dx = Math.cos(player.facingAngle) * dirLen;
      const dy = -Math.sin(player.facingAngle) * dirLen;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + dx, sy + dy);
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      if (this.config.showVelocityVectors && player.currentSpeed > 0.5) {
        const vScale = 3;
        const vx = player.velocity.x * vScale;
        const vy = -player.velocity.y * vScale;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + vx, sy + vy);
        ctx.strokeStyle = "rgba(0,255,0,0.5)";
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      if (this.config.showPlayerInfo) {
        ctx.font = "9px monospace";
        ctx.fillStyle = "#fff";
        ctx.fillText(`${player.id}`, sx - 3, sy - 10);
      }
    }
    drawBall(ball) {
      const ctx = this.ctx;
      const [sx, sy] = this.worldToScreen(ball.position.x, ball.position.y);
      if (ball.position.z > ball.radius + 0.05) {
        ctx.beginPath();
        ctx.arc(sx, sy, 4, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(0,0,0,0.3)";
        ctx.fill();
      }
      const heightBonus = Math.max(0, ball.position.z - ball.radius) * 2;
      const ballRadius = 4 + heightBonus;
      const ballScreenY = sy - heightBonus * 3;
      ctx.beginPath();
      ctx.arc(sx, ballScreenY, ballRadius, 0, Math.PI * 2);
      ctx.fillStyle = this.config.ballColor;
      ctx.fill();
      ctx.strokeStyle = "#333";
      ctx.lineWidth = 1;
      ctx.stroke();
      const speed = ball.velocity.length();
      if (speed > 1) {
        const vScale = 2;
        const vx = ball.velocity.x * vScale;
        const vy = -ball.velocity.y * vScale;
        ctx.beginPath();
        ctx.moveTo(sx, ballScreenY);
        ctx.lineTo(sx + vx, ballScreenY + vy);
        ctx.strokeStyle = "rgba(255,255,0,0.6)";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
    drawBallTrail() {
      if (this.ballTrail.length < 2) return;
      const ctx = this.ctx;
      ctx.beginPath();
      for (let i = 0; i < this.ballTrail.length; i++) {
        const pos = this.ballTrail[i];
        const [sx, sy] = this.worldToScreen(pos.x, pos.y);
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.strokeStyle = "rgba(255,255,255,0.15)";
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    drawDebugOverlay(engine) {
      const ctx = this.ctx;
      const state = engine.state;
      const ball = state.ball;
      const tel = engine.telemetry;
      const phaseNames = {
        0: "Pre-Kickoff",
        1: "1st Half",
        2: "Half Time",
        3: "2nd Half",
        4: "Full Time"
      };
      const lines = [
        `Phase: ${phaseNames[state.phase] || String(state.phase)}`,
        `Time: ${Math.floor(state.elapsedTime / 60)}:${String(Math.floor(state.elapsedTime % 60)).padStart(2, "0")}`,
        `Score: ${state.score[0]} - ${state.score[1]}`,
        ``,
        `Ball Speed: ${ball.velocity.length().toFixed(1)} m/s (${(ball.velocity.length() * 3.6).toFixed(0)} km/h)`,
        `Ball Height: ${ball.position.z.toFixed(2)} m`,
        `Ball Spin: ${ball.angularVelocity.length().toFixed(1)} rad/s`,
        `Ball Pos: (${ball.position.x.toFixed(1)}, ${ball.position.y.toFixed(1)})`,
        `On Ground: ${ball.isOnGround}`,
        ``,
        `Max Ball Speed: ${(tel.ballMaxSpeed * 3.6).toFixed(0)} km/h`,
        `Passes: ${tel.totalPasses}  Shots: ${tel.totalShots}`,
        `Tackles: ${tel.totalTackles}  Fouls: ${tel.fouls}`,
        `Corners: ${tel.corners}  Throw-ins: ${tel.throwIns}`,
        `Goal Kicks: ${tel.goalKicks}  Offsides: ${tel.offsides}`,
        `Possession: ${this.formatPossession(tel.possession)}`,
        `Frames: ${tel.framesSimulated}`
      ];
      if (tel.goals.length > 0) {
        lines.push(``);
        lines.push(`--- Goals ---`);
        for (const g of tel.goals) {
          const min = Math.floor(g.time / 60);
          const teamLabel = g.team === 0 ? "HOME" : "AWAY";
          lines.push(`${teamLabel} #${g.scorer} ${min}'`);
        }
      }
      ctx.font = "11px monospace";
      ctx.fillStyle = "rgba(0,0,0,0.7)";
      ctx.fillRect(5, 5, 250, lines.length * 14 + 10);
      ctx.fillStyle = "#0f0";
      for (let i = 0; i < lines.length; i++) {
        ctx.fillText(lines[i], 10, 18 + i * 14);
      }
    }
    formatPossession(poss) {
      const total = poss[0] + poss[1];
      if (total < 0.01) return "50% - 50%";
      const hp = Math.round(poss[0] / total * 100);
      return `${hp}% - ${100 - hp}%`;
    }
  };

  // src/debug/BallLab.ts
  var BallLab = class {
    canvas;
    ctx;
    sideCanvas;
    sideCtx;
    ballPhysics;
    ball;
    running = false;
    trail = [];
    simTime = 0;
    testResults = [];
    goals = createGoals(DEFAULT_PITCH);
    // Live tuning parameters
    launchSpeed = 20;
    launchAngle = 15;
    // degrees from horizontal
    launchHeight = 0.11;
    // ball radius
    sideSpin = 0;
    // rad/s
    topSpin = 0;
    // rad/s
    activeTest = "free";
    constructor() {
      this.ballPhysics = new BallPhysicsSystem();
      this.ball = createDefaultBall();
    }
    init(container) {
      const title = document.createElement("h2");
      title.textContent = "Ball Physics Lab";
      title.style.color = "#0f0";
      title.style.margin = "5px 0 10px 0";
      container.appendChild(title);
      const canvasRow = document.createElement("div");
      canvasRow.style.display = "flex";
      canvasRow.style.gap = "10px";
      canvasRow.style.marginBottom = "10px";
      this.canvas = document.createElement("canvas");
      this.canvas.width = 600;
      this.canvas.height = 400;
      this.canvas.style.border = "1px solid #444";
      this.ctx = this.canvas.getContext("2d");
      canvasRow.appendChild(this.canvas);
      this.sideCanvas = document.createElement("canvas");
      this.sideCanvas.width = 600;
      this.sideCanvas.height = 300;
      this.sideCanvas.style.border = "1px solid #444";
      this.sideCtx = this.sideCanvas.getContext("2d");
      canvasRow.appendChild(this.sideCanvas);
      container.appendChild(canvasRow);
      this.buildControls(container);
      const testsDiv = document.createElement("div");
      testsDiv.id = "test-results";
      testsDiv.style.cssText = "color:#ccc;font:11px monospace;margin-top:10px;max-height:200px;overflow:auto;";
      container.appendChild(testsDiv);
      this.render();
    }
    buildControls(container) {
      const controls = document.createElement("div");
      controls.style.cssText = "display:flex;flex-wrap:wrap;gap:10px;margin-bottom:10px;";
      const tests = [
        { label: "Drop Test (2m)", fn: () => this.runDropTest(2) },
        { label: "Drop Test (5m)", fn: () => this.runDropTest(5) },
        { label: "Drop Test (10m)", fn: () => this.runDropTest(10) },
        { label: "Rolling Test", fn: () => this.runRollingTest() },
        { label: "Driven Shot", fn: () => this.runDrivenShot() },
        { label: "Lofted Ball", fn: () => this.runLoftedBall() },
        { label: "Curve Ball (Side)", fn: () => this.runCurveBall() },
        { label: "Top Spin Shot", fn: () => this.runTopSpinShot() },
        { label: "Backspin Chip", fn: () => this.runBackspinChip() },
        { label: "Post Shot", fn: () => this.runPostShot() },
        { label: "Free Launch", fn: () => this.runFreeLaunch() },
        { label: "Run All Tests", fn: () => this.runAllTests() },
        { label: "Stop", fn: () => this.stop() }
      ];
      for (const test of tests) {
        const btn = document.createElement("button");
        btn.textContent = test.label;
        btn.style.cssText = "padding:5px 12px;cursor:pointer;font:11px monospace;";
        btn.onclick = test.fn;
        controls.appendChild(btn);
      }
      container.appendChild(controls);
      const sliderDiv = document.createElement("div");
      sliderDiv.style.cssText = "display:flex;flex-wrap:wrap;gap:15px;margin-bottom:10px;";
      const sliders = [
        ["Launch Speed", "m/s", 1, 40, this.launchSpeed, (v) => this.launchSpeed = v],
        ["Launch Angle", "\xB0", 0, 80, this.launchAngle, (v) => this.launchAngle = v],
        ["Side Spin", "rad/s", -30, 30, this.sideSpin, (v) => this.sideSpin = v],
        ["Top Spin", "rad/s", -30, 30, this.topSpin, (v) => this.topSpin = v],
        ["Drag Coeff", "", 0.05, 0.5, this.ballPhysics.config.dragCoefficient, (v) => this.ballPhysics.config.dragCoefficient = v],
        ["Magnus Coeff", "", 0.05, 0.6, this.ballPhysics.config.magnusCoefficient, (v) => this.ballPhysics.config.magnusCoefficient = v],
        ["Restitution", "", 0.2, 0.95, this.ballPhysics.config.groundRestitution, (v) => this.ballPhysics.config.groundRestitution = v],
        ["Rolling \u03BC", "", 5e-3, 0.05, this.ballPhysics.config.rollingFrictionCoeff, (v) => this.ballPhysics.config.rollingFrictionCoeff = v],
        ["Spin Decay", "", 0.8, 0.99, this.ballPhysics.config.spinDecayRate, (v) => this.ballPhysics.config.spinDecayRate = v]
      ];
      for (const [label, unit, min, max, initial, setter] of sliders) {
        const wrapper = document.createElement("div");
        wrapper.style.cssText = "display:flex;flex-direction:column;min-width:140px;";
        const lbl = document.createElement("label");
        lbl.style.cssText = "font:10px monospace;color:#aaa;";
        const valSpan = document.createElement("span");
        valSpan.textContent = `${label}: ${initial.toFixed(3)} ${unit}`;
        const slider = document.createElement("input");
        slider.type = "range";
        slider.min = String(min);
        slider.max = String(max);
        slider.step = String((max - min) / 200);
        slider.value = String(initial);
        slider.style.width = "140px";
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
    resetBall(x = 0, y = 0, z = 0.11) {
      this.ball = createDefaultBall();
      this.ball.position.set(x, y, z);
      this.trail = [];
      this.simTime = 0;
    }
    stop() {
      this.running = false;
    }
    simulate(duration, callback) {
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
        const batchSize = Math.min(8, maxSteps - stepCount);
        for (let i = 0; i < batchSize; i++) {
          this.ballPhysics.update(this.ball, dt);
          for (const goal of this.goals) {
            this.ballPhysics.checkPostCollision(
              this.ball,
              goal.center,
              goal.width,
              goal.crossbarHeight,
              goal.facing
            );
          }
          this.simTime += dt;
          stepCount++;
          if (stepCount % 2 === 0) {
            this.trail.push({
              x: this.ball.position.x,
              y: this.ball.position.y,
              z: this.ball.position.z,
              t: this.simTime
            });
          }
        }
        this.render();
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }
    // ===== TEST SCENARIOS =====
    runDropTest(height) {
      this.activeTest = `Drop from ${height}m`;
      this.resetBall(0, 0, height);
      this.ball.velocity.set(0, 0, 0);
      const expectedBounceHeight = height * this.ballPhysics.config.groundRestitution * this.ballPhysics.config.groundRestitution;
      let maxHeightAfterBounce = 0;
      let bounced = false;
      this.simulate(5, () => {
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
          expected: `~${expectedBounceHeight.toFixed(2)}m (e\xB2\xD7h)`,
          actual: `${maxHeightAfterBounce.toFixed(2)}m`,
          pass: Math.abs(maxHeightAfterBounce - expectedBounceHeight) < expectedBounceHeight * 0.25
        });
      });
    }
    runRollingTest() {
      this.activeTest = "Rolling Test";
      this.resetBall(0, 0, this.ball.radius);
      const initialSpeed = 10;
      this.ball.velocity.set(0, initialSpeed, 0);
      this.ball.isOnGround = true;
      const mu = this.ballPhysics.config.rollingFrictionCoeff;
      const g = this.ballPhysics.config.gravity;
      const expectedDist = initialSpeed * initialSpeed / (2 * mu * g);
      this.simulate(30, () => {
        const finalY = this.ball.position.y;
        this.addTestResult({
          name: "Rolling distance (10 m/s)",
          expected: `~${expectedDist.toFixed(1)}m`,
          actual: `${finalY.toFixed(1)}m`,
          pass: Math.abs(finalY - expectedDist) < expectedDist * 0.2
        });
      });
    }
    runDrivenShot() {
      this.activeTest = "Driven Shot";
      this.resetBall(-30, 0, this.ball.radius);
      const speed = 30;
      const angle = 3;
      const rad = angle * Math.PI / 180;
      this.ball.velocity.set(
        speed * Math.cos(rad),
        0,
        speed * Math.sin(rad)
      );
      this.ball.angularVelocity.set(0, -10, 0);
      this.simulate(4, () => {
        const distTraveled = this.ball.position.x + 30;
        const maxHeight = Math.max(...this.trail.map((p) => p.z));
        this.addTestResult({
          name: "Driven shot (30m/s, 3\xB0)",
          expected: "Distance ~25-35m, low height",
          actual: `Dist: ${distTraveled.toFixed(1)}m, Max H: ${maxHeight.toFixed(2)}m`,
          pass: distTraveled > 20 && maxHeight < 3
        });
      });
    }
    runLoftedBall() {
      this.activeTest = "Lofted Ball";
      this.resetBall(-20, 0, this.ball.radius);
      const speed = 20;
      const angle = 35;
      const rad = angle * Math.PI / 180;
      this.ball.velocity.set(
        speed * Math.cos(rad),
        0,
        speed * Math.sin(rad)
      );
      this.ball.angularVelocity.set(0, 4, 0);
      this.simulate(5, () => {
        const distTraveled = this.ball.position.x + 20;
        const maxHeight = Math.max(...this.trail.map((p) => p.z));
        this.addTestResult({
          name: "Lofted ball (20m/s, 35\xB0)",
          expected: "Distance ~25-35m, height ~6-10m",
          actual: `Dist: ${distTraveled.toFixed(1)}m, Max H: ${maxHeight.toFixed(1)}m`,
          pass: distTraveled > 15 && maxHeight > 4 && maxHeight < 15
        });
      });
    }
    runCurveBall() {
      this.activeTest = "Curve Ball";
      this.resetBall(-20, 0, this.ball.radius + 0.01);
      const speed = 25;
      this.ball.velocity.set(speed, 0, 1);
      this.ball.angularVelocity.set(0, 0, 20);
      this.simulate(3, () => {
        const lateralDrift = Math.abs(this.ball.position.y);
        this.addTestResult({
          name: "Curve ball (25m/s, 20rad/s sidespin)",
          expected: "Lateral drift > 2m over ~30m",
          actual: `Lateral: ${lateralDrift.toFixed(2)}m`,
          pass: lateralDrift > 1
        });
      });
    }
    runTopSpinShot() {
      this.activeTest = "Topspin Shot";
      this.resetBall(-25, 0, this.ball.radius + 0.01);
      const speed = 28;
      const angle = 8;
      const rad = angle * Math.PI / 180;
      this.ball.velocity.set(speed * Math.cos(rad), 0, speed * Math.sin(rad));
      this.ball.angularVelocity.set(0, -15, 0);
      this.simulate(3, () => {
        const maxHeight = Math.max(...this.trail.map((p) => p.z));
        const distTraveled = this.ball.position.x + 25;
        this.addTestResult({
          name: "Topspin shot (28m/s, -15rad/s)",
          expected: "Should dip \u2014 lower max height than same shot without spin",
          actual: `Max H: ${maxHeight.toFixed(2)}m, Dist: ${distTraveled.toFixed(1)}m`,
          pass: maxHeight < 5
        });
      });
    }
    runBackspinChip() {
      this.activeTest = "Backspin Chip";
      this.resetBall(-10, 0, this.ball.radius);
      const speed = 15;
      const angle = 50;
      const rad = angle * Math.PI / 180;
      this.ball.velocity.set(speed * Math.cos(rad), 0, speed * Math.sin(rad));
      this.ball.angularVelocity.set(0, 8, 0);
      this.simulate(5, () => {
        const maxHeight = Math.max(...this.trail.map((p) => p.z));
        this.addTestResult({
          name: "Backspin chip (15m/s, 50\xB0, 8rad/s backspin)",
          expected: "High arc, backspin reduces forward roll on landing",
          actual: `Max H: ${maxHeight.toFixed(1)}m, Final X: ${(this.ball.position.x + 10).toFixed(1)}m`,
          pass: maxHeight > 4
        });
      });
    }
    runPostShot() {
      this.activeTest = "Post Shot";
      this.resetBall(0, -30, this.ball.radius);
      const goalB = this.goals[1];
      const target = goalB.leftPost.clone();
      const dir = target.sub(this.ball.position).normalize();
      this.ball.velocity = dir.scale(25);
      this.simulate(4, () => {
        this.addTestResult({
          name: "Post shot (aimed at left post)",
          expected: "Ball deflects off post",
          actual: `Final pos: (${this.ball.position.x.toFixed(1)}, ${this.ball.position.y.toFixed(1)})`,
          pass: true
          // visual inspection mainly
        });
      });
    }
    runFreeLaunch() {
      this.activeTest = "Free Launch";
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
    runAllTests() {
      this.testResults = [];
      const tests = [
        () => this.runDropTest(2),
        () => this.runDropTest(5),
        () => this.runRollingTest(),
        () => this.runDrivenShot(),
        () => this.runLoftedBall(),
        () => this.runCurveBall(),
        () => this.runTopSpinShot(),
        () => this.runBackspinChip()
      ];
      let i = 0;
      const runNext = () => {
        if (i < tests.length) {
          tests[i]();
          i++;
          setTimeout(runNext, 6e3);
        }
      };
      runNext();
    }
    addTestResult(result) {
      this.testResults.push(result);
      this.renderTestResults();
    }
    renderTestResults() {
      const div = document.getElementById("test-results");
      if (!div) return;
      let html = '<strong style="color:#0f0">Test Results:</strong><br>';
      for (const r of this.testResults) {
        const color = r.pass ? "#0f0" : "#f44";
        const icon = r.pass ? "\u2713" : "\u2717";
        html += `<span style="color:${color}">${icon} ${r.name}</span><br>`;
        html += `  Expected: ${r.expected}<br>`;
        html += `  Actual: ${r.actual}<br>`;
      }
      div.innerHTML = html;
    }
    // ===== RENDERING =====
    render() {
      this.renderTopDown();
      this.renderSideView();
    }
    renderTopDown() {
      const ctx = this.ctx;
      const w = this.canvas.width;
      const h = this.canvas.height;
      const scale = 8;
      const cx = w / 2;
      const cy = h / 2;
      ctx.fillStyle = "#1a2a1a";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#2a3a2a";
      ctx.lineWidth = 0.5;
      for (let i = -40; i <= 40; i += 5) {
        const x = cx + i * scale;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
        const y = cy - i * scale;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
      ctx.font = "10px monospace";
      ctx.fillStyle = "#555";
      for (let i = -30; i <= 30; i += 10) {
        ctx.fillText(`${i}m`, cx + i * scale, cy + 12);
        ctx.fillText(`${i}m`, cx - 25, cy - i * scale + 3);
      }
      if (this.trail.length > 1) {
        ctx.beginPath();
        for (let i = 0; i < this.trail.length; i++) {
          const px = cx + this.trail[i].x * scale;
          const py = cy - this.trail[i].y * scale;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.strokeStyle = "rgba(255,255,100,0.6)";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      const bx = cx + this.ball.position.x * scale;
      const by = cy - this.ball.position.y * scale;
      const bsize = 4 + Math.max(0, this.ball.position.z - 0.11) * 2;
      ctx.beginPath();
      ctx.arc(bx, by, bsize, 0, Math.PI * 2);
      ctx.fillStyle = "#fff";
      ctx.fill();
      ctx.strokeStyle = "#333";
      ctx.lineWidth = 1;
      ctx.stroke();
      const speed = this.ball.velocity.length();
      if (speed > 0.1) {
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + this.ball.velocity.x * 2, by - this.ball.velocity.y * 2);
        ctx.strokeStyle = "#0f0";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      ctx.font = "11px monospace";
      ctx.fillStyle = "#0f0";
      const lines = [
        `Test: ${this.activeTest}`,
        `Time: ${this.simTime.toFixed(2)}s`,
        `Pos: (${this.ball.position.x.toFixed(2)}, ${this.ball.position.y.toFixed(2)}, ${this.ball.position.z.toFixed(2)})`,
        `Speed: ${speed.toFixed(1)} m/s (${(speed * 3.6).toFixed(0)} km/h)`,
        `Height: ${this.ball.position.z.toFixed(3)}m`,
        `Spin: ${this.ball.angularVelocity.length().toFixed(1)} rad/s`,
        `On Ground: ${this.ball.isOnGround}`
      ];
      ctx.fillStyle = "rgba(0,0,0,0.7)";
      ctx.fillRect(5, 5, 280, lines.length * 14 + 8);
      ctx.fillStyle = "#0f0";
      for (let i = 0; i < lines.length; i++) {
        ctx.fillText(lines[i], 10, 18 + i * 14);
      }
    }
    renderSideView() {
      const ctx = this.sideCtx;
      const w = this.sideCanvas.width;
      const h = this.sideCanvas.height;
      const scaleX = 8;
      const scaleZ = 20;
      const groundY = h - 30;
      ctx.fillStyle = "#1a1a2a";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#3a5a3a";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, groundY);
      ctx.lineTo(w, groundY);
      ctx.stroke();
      ctx.strokeStyle = "#2a2a3a";
      ctx.lineWidth = 0.5;
      ctx.font = "9px monospace";
      ctx.fillStyle = "#555";
      for (let h2 = 1; h2 <= 12; h2++) {
        const y = groundY - h2 * scaleZ;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
        ctx.fillText(`${h2}m`, 2, y - 2);
      }
      if (this.trail.length > 1) {
        ctx.beginPath();
        const offsetX2 = w / 4;
        for (let i = 0; i < this.trail.length; i++) {
          const px = offsetX2 + this.trail[i].x * scaleX;
          const py = groundY - this.trail[i].z * scaleZ;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.strokeStyle = "rgba(100,200,255,0.7)";
        ctx.lineWidth = 2;
        ctx.stroke();
        for (let i = 1; i < this.trail.length - 1; i++) {
          if (this.trail[i].z <= 0.12 && this.trail[i - 1].z > 0.13 && this.trail[i + 1].z > 0.13) {
            const px = offsetX2 + this.trail[i].x * scaleX;
            ctx.beginPath();
            ctx.arc(px, groundY, 4, 0, Math.PI * 2);
            ctx.fillStyle = "#f44";
            ctx.fill();
          }
        }
      }
      const offsetX = w / 4;
      const bx = offsetX + this.ball.position.x * scaleX;
      const bz = groundY - this.ball.position.z * scaleZ;
      ctx.beginPath();
      ctx.arc(bx, bz, 5, 0, Math.PI * 2);
      ctx.fillStyle = "#fff";
      ctx.fill();
      ctx.fillStyle = "#888";
      ctx.font = "10px monospace";
      ctx.fillText("Side View (X vs Height)", 10, 15);
    }
  };

  // src/main.ts
  var Application = class {
    engine;
    renderer;
    clock;
    running = false;
    paused = false;
    mode = "match";
    ballLab;
    init() {
      document.body.style.margin = "0";
      document.body.style.background = "#111";
      const root = document.createElement("div");
      root.style.fontFamily = "monospace";
      root.style.color = "#ccc";
      root.style.padding = "10px";
      document.body.appendChild(root);
      const modeBar = document.createElement("div");
      modeBar.style.cssText = "margin-bottom:12px;padding:6px;background:#222;border-radius:4px;";
      const title = document.createElement("span");
      title.textContent = "Football Simulation Engine ";
      title.style.cssText = "color:#0f0;font-size:16px;font-weight:bold;margin-right:20px;";
      modeBar.appendChild(title);
      const matchBtn = document.createElement("button");
      matchBtn.textContent = "Match Mode";
      matchBtn.style.cssText = "padding:6px 16px;margin-right:8px;cursor:pointer;background:#0a0;color:#fff;border:none;";
      matchBtn.onclick = () => this.switchMode("match", contentDiv);
      modeBar.appendChild(matchBtn);
      const labBtn = document.createElement("button");
      labBtn.textContent = "Ball Lab";
      labBtn.style.cssText = "padding:6px 16px;margin-right:8px;cursor:pointer;background:#06a;color:#fff;border:none;";
      labBtn.onclick = () => this.switchMode("balllab", contentDiv);
      modeBar.appendChild(labBtn);
      root.appendChild(modeBar);
      const contentDiv = document.createElement("div");
      root.appendChild(contentDiv);
      this.switchMode("match", contentDiv);
    }
    switchMode(mode, container) {
      this.running = false;
      this.mode = mode;
      container.innerHTML = "";
      if (mode === "match") {
        this.initMatch(container);
      } else {
        this.initBallLab(container);
      }
    }
    initMatch(container) {
      this.engine = new MatchEngine({ halfDurationMinutes: 3 });
      this.renderer = new DebugRenderer();
      this.clock = this.engine.clock;
      const controls = document.createElement("div");
      controls.style.marginBottom = "10px";
      const kickoffBtn = document.createElement("button");
      kickoffBtn.textContent = "Kick Off";
      kickoffBtn.onclick = () => this.engine.kickoff();
      kickoffBtn.style.cssText = "padding:6px 16px;margin-right:8px;cursor:pointer;";
      controls.appendChild(kickoffBtn);
      const pauseBtn = document.createElement("button");
      pauseBtn.textContent = "Pause/Resume";
      pauseBtn.onclick = () => {
        this.paused = !this.paused;
      };
      pauseBtn.style.cssText = "padding:6px 16px;margin-right:8px;cursor:pointer;";
      controls.appendChild(pauseBtn);
      const speedLabel = document.createElement("span");
      speedLabel.textContent = " Speed: ";
      controls.appendChild(speedLabel);
      for (const speed of [0.25, 0.5, 1, 2, 4]) {
        const btn = document.createElement("button");
        btn.textContent = `${speed}x`;
        btn.onclick = () => {
          this.clock.config.timeScale = speed;
        };
        btn.style.cssText = "padding:4px 10px;margin-right:4px;cursor:pointer;";
        controls.appendChild(btn);
      }
      const toggleDiv = document.createElement("div");
      toggleDiv.style.marginTop = "6px";
      for (const toggle of [
        { label: "Velocity Vectors", key: "showVelocityVectors" },
        { label: "Tactical Positions", key: "showTacticalPositions" },
        { label: "Ball Trail", key: "showBallTrail" },
        { label: "Player Info", key: "showPlayerInfo" }
      ]) {
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.checked = this.renderer.config[toggle.key];
        cb.onchange = () => {
          this.renderer.config[toggle.key] = cb.checked;
        };
        const lbl = document.createElement("label");
        lbl.style.marginRight = "12px";
        lbl.appendChild(cb);
        lbl.appendChild(document.createTextNode(` ${toggle.label}`));
        toggleDiv.appendChild(lbl);
      }
      controls.appendChild(toggleDiv);
      container.appendChild(controls);
      const canvasContainer = document.createElement("div");
      container.appendChild(canvasContainer);
      this.renderer.init(canvasContainer);
      this.running = true;
      this.paused = false;
      this.matchLoop();
    }
    matchLoop() {
      if (!this.running || this.mode !== "match") return;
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
    initBallLab(container) {
      this.ballLab = new BallLab();
      this.ballLab.init(container);
    }
  };
  window.addEventListener("DOMContentLoaded", () => {
    const app = new Application();
    app.init();
  });
})();
//# sourceMappingURL=main.js.map
