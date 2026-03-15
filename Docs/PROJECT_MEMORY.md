# Football Simulation Engine — Project Memory

## Project Identity
A hyper-realistic football simulation engine. The engine IS the product.
Benchmark: surpass FIFA/Frostbite in physics realism, especially ball physics, first touch, and body movement.

## Stack
- TypeScript + Node.js
- HTML5 Canvas for debug visualization
- Custom engine — no Unity/Unreal/Godot/Three.js
- 120Hz fixed timestep physics
- Z-up coordinate system, SI units (meters, seconds, kg, radians)

## Architecture
See ENGINE_ARCHITECTURE.md for full details.

## Key Files
- src/utils/math.ts — Vector3, Vector2, math utilities
- src/core/SimulationClock.ts — Fixed timestep with accumulator
- src/core/FootballWorld.ts — Central state (pitch, ball, players, match)
- src/physics/BallPhysics.ts — Drag, Magnus, bounce, rolling friction, spin, post collision
- src/player/PlayerMovement.ts — Acceleration curves, turning, balance, stamina
- src/player/ContactSystem.ts — First touch, receiving, deflections, headers
- src/actions/FootballActions.ts — Passing, shooting, dribbling, tackling
- src/goalkeeper/GoalkeeperSystem.ts — Positioning, diving, catch/parry/punch
- src/ai/TeamAI.ts — Formation, spacing, pressing, pass selection, shot decision
- src/match/MatchEngine.ts — Integrates all systems, runs match simulation
- src/render/DebugRenderer.ts — Canvas 2D top-down debug view
- src/main.ts — Browser entry point

## Current Phase
Phase 1-2 complete: stack, structure, core engine runtime.
Moving to Phase 3: Ball Lab (testing and tuning ball physics).

## Key Decisions
- 120Hz physics needed for accurate ball+contact simulation
- AI decisions at 15Hz (lower frequency than physics)
- Z-up coordinate system (X=width, Y=length, Z=up)
- Semi-implicit Euler integration for ball physics
- Gaussian error model for contact quality/action accuracy
- Formation positions stored as normalized 0..1 coordinates
