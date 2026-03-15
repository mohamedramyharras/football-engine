# Engine Architecture

## Overview
Custom football-specific simulation engine in TypeScript.
No general-purpose game engine dependency.
Browser-based visualization via HTML5 Canvas.
120Hz fixed-timestep physics simulation.

## Coordinate System
- X axis: pitch width (touchline to touchline)
- Y axis: pitch length (goal to goal)
- Z axis: up (height)
- Origin: center of pitch
- Units: SI (meters, seconds, kilograms, radians)

## System Architecture

```
┌─────────────────────────────────────────────┐
│              Application Loop               │
│  (requestAnimationFrame + fixed timestep)   │
├─────────────────────────────────────────────┤
│            Simulation Clock                 │
│  120Hz fixed dt, accumulator, time scale    │
├─────────────────────────────────────────────┤
│             Match Engine                    │
│  Integrates all systems per step            │
├──────────┬──────────┬──────────┬────────────┤
│Ball      │Player    │Football  │Team AI     │
│Physics   │Movement  │Actions   │            │
│          │          │          │            │
│Gravity   │Accel     │Passing   │Formation   │
│Drag      │Turning   │Shooting  │Pressing    │
│Magnus    │Balance   │Dribble   │Support     │
│Bounce    │Stamina   │Tackling  │Pass select │
│Rolling   │Stance    │          │Shot decide │
│Spin      │Reach     │Contact   │Marking     │
│Post coll │          │System    │            │
├──────────┴──────────┤          ├────────────┤
│                     │          │Goalkeeper  │
│                     │First     │System      │
│                     │Touch     │            │
│                     │Headers   │Positioning │
│                     │Deflect   │Diving      │
│                     │          │Catch/Parry │
├─────────────────────┴──────────┴────────────┤
│            Football World State             │
│  Ball, Players, Pitch, Goals, Match         │
├─────────────────────────────────────────────┤
│          Debug Renderer (Canvas 2D)         │
│  Pitch, players, ball, trail, overlays      │
└─────────────────────────────────────────────┘
```

## Data Flow Per Step
1. SimulationClock determines how many fixed steps to run
2. For each step:
   a. Ball physics update (forces, integration, ground contact)
   b. Post collision checks
   c. AI tick (at 15Hz): formation, pressing, ball carrier decisions
   d. Player movement update (all players)
   e. Goalkeeper update
   f. Ball-player interaction (first touch, possession)
   g. Boundary checks
   h. Goal checks
   i. Telemetry update
3. Renderer draws current state at display refresh rate

## Config / Tuning
All numeric parameters are exposed in config objects:
- BallPhysicsConfig
- MovementConfig
- ContactConfig
- ActionConfig
- GKConfig
- TacticalConfig
- MatchConfig
- RendererConfig

Each can be overridden partially at construction time.

## Key Design Decisions
1. **Fixed timestep**: 120Hz ensures ball physics accuracy, especially bounce/spin
2. **Semi-implicit Euler**: Good stability/speed tradeoff for ball integration
3. **AI at 15Hz**: Reduces computation without losing tactical responsiveness
4. **Gaussian error model**: Actions use Gaussian noise for natural variation
5. **Contact quality**: Central concept — quality 0..1 affects all ball interactions
6. **Stance system**: Player actions lock into stances with minimum durations
7. **No animation dependency**: Physics and actions computed from body state, not animations
