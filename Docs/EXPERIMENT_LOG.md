# Experiment Log

## EXP-000: Project Bootstrap (2026-03-15)
- Created full project structure
- Implemented all 12 core source files (later expanded to 14)
- All physics formulas in initial form
- Build pipeline established: TypeScript + esbuild

## EXP-001: Unit Test Suite -- Ball Physics (2026-03-15)
- **Tests written**: 15 ball physics unit tests
- **Result**: All 15 passing
- **Scope**: Gravity, drag (v-squared), Magnus effect (v x omega), bounce restitution, rolling friction, spin decay, post collision
- **Findings**:
  - Rolling friction coefficient 0.015 was far too low -- ball rolled unrealistically far. Increased to 0.08, now matches real grass deceleration
  - Ground restitution 0.60 was slightly too bouncy. Reduced to 0.55 for more realistic bounce behavior
  - Magnus formula had wrong cross-product order (omega x v instead of v x omega). Corrected to v x omega -- curve direction now physically correct

## EXP-002: Unit Test Suite -- Math/Vector (2026-03-15)
- **Tests written**: 14 math/vector unit tests
- **Result**: All 14 passing
- **Scope**: Vector3/Vector2 operations (add, subtract, scale, dot, cross, normalize, length, distance, lerp, etc.)
- **Findings**: Math library is solid, all operations produce correct results

## EXP-003: Unit Test Suite -- Player Movement (2026-03-15)
- **Tests written**: 7 player movement unit tests
- **Result**: All 7 passing
- **Scope**: Acceleration curves, deceleration, turning rate vs speed, balance, stamina, stance transitions
- **Findings**:
  - Discovered and fixed Idle-to-Sprint acceleration bug in stance system
  - Acceleration curves produce plausible sprint times
  - Turn rate reduction at speed works correctly
  - Balance and stamina drain/recovery within expected ranges

## EXP-004: Ball Lab Visual Verification (2026-03-15)
- **Tool**: Ball Lab sandbox with 8 test scenarios
- **Scenarios tested**: Drop/bounce, rolling, curved free kick, driven shot, lob, backspin, post deflection, chip
- **UI**: Real-time parameter sliders for all ball physics constants
- **Result**: Ball behavior visually plausible across all scenarios after tuning

## Summary of Test Results (2026-03-15)
| Suite | Tests | Passing | Failing |
|-------|-------|---------|---------|
| Ball Physics | 15 | 15 | 0 |
| Math/Vector | 14 | 14 | 0 |
| Player Movement | 7 | 7 | 0 |
| **Total** | **36** | **36** | **0** |

## Next Experiments Planned

### EXP-005: Player Sprint Acceleration
- Time from standstill to max speed
- Purpose: Validate acceleration curves against real player data

### EXP-006: Pass Accuracy Under Pressure
- Same pass at 0%, 50%, 100% pressure
- Measure angle error distribution
- Purpose: Validate contact quality degradation

### EXP-007: GK Dive Coverage
- Shoot at various goal locations
- Map GK save probability by position
- Purpose: Validate dive reach envelope

### EXP-008: AI Behavior Observation
- Run full match, observe team shape, pressing triggers, pass selection
- Purpose: Identify AI bunching, passivity, or unrealistic behavior

### EXP-009: Match Statistics Collection
- Run multiple full matches, collect goals, possession, pass completion
- Purpose: Validate overall match realism
