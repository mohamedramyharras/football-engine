# Tuning Values

## Ball Physics (BallPhysicsConfig)
| Parameter | Value | Unit | Source/Notes |
|-----------|-------|------|-------------|
| gravity | 9.81 | m/s² | Standard |
| airDensity | 1.225 | kg/m³ | Sea level, 15°C |
| dragCoefficient | 0.22 | - | Textured football, empirical |
| magnusCoefficient | 0.25 | - | Empirical for sports balls |
| spinDecayRate | 0.92 | factor/frame@60Hz | Estimate, needs testing |
| rollingFrictionCoeff | 0.08 | - | Grass, tuned to match real deceleration (was 0.015) |
| slidingFrictionCoeff | 0.35 | - | Grass kinetic friction |
| groundRestitution | 0.55 | - | Ball on grass, tuned down for realism (was 0.60) |
| groundFrictionOnBounce | 0.40 | - | Estimate |
| postRestitution | 0.55 | - | Aluminum post |

## Player Movement (MovementConfig)
| Parameter | Value | Unit | Notes |
|-----------|-------|------|-------|
| sprintSpeed | 7.5-9.8 | m/s | Maps to ~27-35 km/h |
| runSpeed | 5.5-7.2 | m/s | |
| jogSpeed | 3.0-4.0 | m/s | |
| accelFromStand | 3.0-5.0 | m/s² | |
| decelBraking | 6.0-10.0 | m/s² | |
| turnRateSprinting | 1.2-2.0 | rad/s | Very restricted |
| staminaDrainSprint | 0.02 | /s | Full drain in 50s |

## Contact System (ContactConfig)
| Parameter | Value | Notes |
|-----------|-------|-------|
| baseControlQuality | 0.7 | Starting quality before modifiers |
| speedImpactFactor | 0.08 | Per m/s of ball speed |
| pressureImpactFactor | 0.25 | Per unit of defender pressure |
| maxControlSpeed | 25 | m/s, above this = very hard to control |
| looseTouchThreshold | 0.4 | Below this, ball is loose |

## Action System
| Parameter | Value | Unit | Notes |
|-----------|-------|------|-------|
| shotPower | 22-35 | m/s | Maps to ~80-126 km/h |
| shortPassPower | 12-18 | m/s | |
| crossPower | 16-24 | m/s | |
| topspinShotRate | 12 | rad/s | |
| tackleReach | 1.5 | m | Standing tackle |
| slideTackleReach | 2.5 | m | |

## Tuning Status
Ball physics values have been tested and calibrated via Ball Lab and unit tests. Rolling friction and ground restitution were updated based on empirical observation against real grass behavior. Magnus formula corrected from omega x v to v x omega. Player movement and action values remain at initial estimates but produce plausible behavior. Contact and GK values are initial estimates pending further match-context testing.

## Change Log
| Date | Parameter | Old | New | Reason |
|------|-----------|-----|-----|--------|
| 2026-03-15 | rollingFrictionCoeff | 0.015 | 0.08 | Original value too low -- ball rolled unrealistically far on grass |
| 2026-03-15 | groundRestitution | 0.60 | 0.55 | Slightly less bouncy, matches observed grass behavior |
| 2026-03-15 | Magnus formula | omega x v | v x omega | Corrected sign convention for proper curve direction |
