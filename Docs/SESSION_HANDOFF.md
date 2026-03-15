# Session Handoff

## Last Session: 2026-03-15 (Build, Test, Tune, Ball Lab)

## What Was Done
- Built and verified engine running in browser (TypeScript + esbuild)
- Expanded from 12 to 14 source files covering all core domains
- Added player collision system: momentum-based response, balance impact, fall detection, shielding
- Created Ball Lab: isolated physics sandbox with 8 test scenarios and real-time parameter sliders
- Built debug renderer: top-down Canvas 2D with velocity vectors, tactical positions, ball trail, score/telemetry overlay
- Browser entry point with Match Mode + Ball Lab mode, speed controls, toggle overlays
- Wrote and passed 36 unit tests (15 ball physics, 14 math, 7 player movement)
- Tuned ball physics: rolling friction 0.015 -> 0.08, ground restitution 0.60 -> 0.55
- Corrected Magnus effect formula from omega x v to v x omega
- Fixed Idle-to-Sprint acceleration bug in stance system

## What Works
- All 14 source files compiled, integrated, and running in browser
- Ball physics produce realistic behavior (verified via Ball Lab and unit tests)
- Player movement is physically plausible with correct acceleration curves
- Match engine runs full matches: kickoff, play, goals, resets
- Team AI maintains 4-4-2 shape with ball-influenced positioning
- Goalkeeper positions, dives, catches/parries
- Player collisions with momentum exchange and balance effects
- Debug renderer shows all key information
- 36/36 unit tests passing

## What Does NOT Work Yet
- No set pieces (throw-ins, corners, free kicks)
- No offside system
- Only 4-4-2 formation
- No user input (player control)
- No net interaction
- No sound or animation beyond dots
- AI behavior not yet systematically tuned (may bunch or be too passive)
- GK dive reach not calibrated against match scenarios
- Contact quality model not tested under match pressure conditions

## To Continue Immediately
1. Run `npm test` to verify all 36 tests still pass
2. Open browser, run Match Mode -- observe AI behavior over several minutes
3. Look for: player bunching, unrealistic passing, GK positioning issues
4. Run Ball Lab to verify physics if any ball constants were changed
5. Begin AI tuning: adjust pressing triggers, pass selection weights, positioning offsets
6. Test GK dive reach with targeted shooting scenarios
7. Start implementing set pieces (throw-ins first, then corners)

## Key Files to Edit Next
- src/ai/TeamAI.ts -- tune tactical behavior, pressing, pass selection
- src/goalkeeper/Goalkeeper.ts -- calibrate dive reach, positioning
- src/contact/ContactSystem.ts -- test under match pressure conditions
- src/match/MatchEngine.ts -- add set piece restart logic

## Architecture Reminder
SimClock -> MatchEngine -> [BallPhysics, PlayerMovement, ContactSystem, Actions, GK, TeamAI, PlayerCollision] -> DebugRenderer

## Known Gotchas
- esbuild is the bundler (replaced the simple custom bundler from initial build)
- Browser requires serving from HTTP (not file://) for ES modules
- Ball Lab and Match Mode are separate modes in the browser entry point
- Rolling friction at 0.08 is much higher than textbook values but matches real grass behavior
