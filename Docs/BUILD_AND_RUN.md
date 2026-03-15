# Build and Run

## Prerequisites
- Node.js v18+ (tested with v24.11.1)
- npm

## Setup
```bash
npm install
```

## Build
```bash
npx tsc
node scripts/bundle.js
```

## Run
Serve the `public/` directory with any HTTP server:
```bash
npx http-server public -p 8080
```
Then open http://localhost:8080 in a browser.

## Development
```bash
npx tsc --watch
```
In another terminal, serve public/ and refresh browser.

## Test
```bash
npm test
```

## Project Structure
```
/src
  /core         — SimulationClock, FootballWorld (state model)
  /physics      — BallPhysics
  /player       — PlayerMovement, ContactSystem
  /actions      — FootballActions (passing, shooting, etc.)
  /goalkeeper   — GoalkeeperSystem
  /ai           — TeamAI (tactical system)
  /match        — MatchEngine (integration)
  /render       — DebugRenderer (Canvas 2D)
  /debug        — (future: telemetry, profiling)
  /config       — (future: data-driven config loading)
  /data         — (future: formation files, tuning presets)
  /utils        — Vector3, math utilities
  main.ts       — Browser entry point
/public
  index.html    — HTML host page
  /dist         — Bundled JS output
/Docs           — All documentation
/tests          — Unit and integration tests
/scripts        — Build tools
```
