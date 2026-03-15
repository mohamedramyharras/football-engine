# Gameplay Architecture

## Action Model Philosophy
All football actions emerge from:
1. Body state (position, velocity, facing, balance, stance)
2. Geometry (angles, distances, ball trajectory)
3. Contact quality (surface, timing, pressure, orientation)
4. Physics (impulse, momentum transfer, spin generation)
5. Attributes (skill level modifying error distributions)

NO canned outcomes. NO scripted animations determining success. NO dice rolls independent of physics.

## Contact Quality (Central Concept)
Every ball interaction computes a contact quality 0..1:
- Base quality: 0.7
- Boosted by: player ball control attribute, good orientation, high balance
- Degraded by: ball speed, defender pressure, bad orientation, low balance, poor surface

Additional quality modifiers:
- **Ball height**: aerial balls reduce quality; dropping balls reduce it further
- **Sprint penalty**: 0.035 per m/s of player speed (increased from 0.015)
- **Direction mismatch**: penalty when run direction diverges from incoming ball direction
- **Directional cushioning**: head-on reception easier than from the side
- **Pop-up mechanic**: firm first touches (quality < 0.6) cause ball to pop up off the ground

Quality controls:
- Direction error (Gaussian noise, sigma scales with 1-quality)
- Speed error (Gaussian noise)
- Spin generation (unwanted spin at low quality)
- Whether player retains control

## Passing Model
5 pass types: Short, Driven, Lofted, Through Ball, Switch/Cross
- Power: attribute-dependent range, quadratic scaling (very short passes get much less power)
- Loft: angle from ground (0 for ground, ~0.4 for lofted)
- Curve: side spin applied for swerving passes
- Error: Gaussian noise scaled by attribute (inverse) and contact quality

## Shooting Model
4 shot types with context-based selection:
- **Power/Driven** (default): full power, topspin for dip, standard curve
- **Finesse**: lower power, half error, inside-foot curve for placement
- **Chip**: high loft angle + backspin, used at very close range over GK
- **Knuckle**: maximum power, zero spin, unpredictable flight path at long range

Match engine selects shot type automatically:
- Close range: finesse (placement over power)
- Very close range: chip (loft over diving GK)
- Long range: knuckle (power + unpredictability)
- Default: power/driven

## First Touch / Receiving Model
- Incoming ball velocity partially absorbed (cushion efficiency * quality)
- Redirected toward intended direction with Gaussian error
- Loose touch if quality < 0.4 threshold
- Ball pop-up on firm first touches (quality < 0.6) -- ball lifts off ground
- Balance cost proportional to ball speed and inverse quality

## Tackling Model
### Standing Tackle
- Foul probability based on approach angle + closing speed + skill attribute
- Foul chance ranges from 2% (clean, skilled) to 65% (reckless, unskilled)

### Sliding Tackle
- Inherently riskier than standing tackles
- Aim accuracy affects foul probability
- Velocity-based movement over frames (no teleporting to target position)
- Player travels along slide trajectory with physics-based deceleration

## Goalkeeper Model
Specialized system, not an outfield player variant.
- Angle bisection positioning
- Dive reach envelope (horizontal + vertical, attribute-dependent)
- Reflex speed determines intercept timing
- Catch vs parry decision based on ball speed and handling attribute
- Recovery time after dive

## Tactical AI Model
- Formation: 4-4-2 with normalized positions converted to world coords
- Possession: positions shift with attack offsets
- Out of possession: defense offsets, more compact
- Ball influence: formation shifts toward ball position
- Pressing: closest player to ball accelerates toward it
- Ball carrier: evaluates shoot > pass > dribble based on context

### Coordinated Defensive Shape
- Defensive line: CBs and FBs move as a unit with shared Y position
- Midfield line: CMs and DMs maintain aligned Y position
- Lines compress/expand based on ball position and game state

### Marking System
- Exclusive marking: no two defenders mark the same attacker
- Marking assignments sorted by proximity to ball (closest threats marked first)

### Counter-Attack Detection
- Wired into calculatePositions (not a separate toggle)
- Detects space ahead when possession is won
- Pushes attacking players forward when counter-attack space is identified

## Match Engine Integration
- Offside detection with automatic free kick award
- Shot type selection based on distance/context (close = finesse, very close = chip, long = knuckle)
- Foul tracking in telemetry (offsides counter added)
- Free kick set piece execution: direct shot or pass depending on position/context
- Goal net interaction physics triggered on goals
