# Bugs and Root Causes

## Fixed Bugs

### B001: No player-player collision [FIXED 2026-03-15]
- Players passed through each other
- Root cause: No collision detection between player bodies
- Fix: Implemented momentum-based player collision with balance impact, fall detection, and shielding
- Verified: Player collision unit tests passing

### B006: Idle-to-Sprint acceleration bug [FIXED 2026-03-15]
- Players could not accelerate properly from idle stance to sprint
- Root cause: Stance system transition did not correctly apply acceleration curve from standstill
- Fix: Corrected stance transition logic so acceleration curves apply properly through Idle -> Jog -> Run -> Sprint
- Verified: Player movement unit tests passing (7/7)

### B007: Magnus effect curve direction reversed [FIXED 2026-03-15]
- Ball curved in wrong direction when spin was applied
- Root cause: Cross product order was omega x v instead of v x omega
- Fix: Changed Magnus formula to use v x omega (correct sign convention)
- Verified: Ball physics unit tests passing (15/15)

### B008: Ball rolled too far on grass [FIXED 2026-03-15]
- Ball would roll unrealistically long distances on grass surface
- Root cause: Rolling friction coefficient 0.015 was too low for real grass
- Fix: Increased rolling friction to 0.08, matching real grass deceleration data
- Verified: Ball Lab rolling test and unit tests confirm realistic stopping distances

### B009: Ball bounced too high [FIXED 2026-03-15]
- Bounce height was slightly too generous
- Root cause: Ground restitution 0.60 was too high
- Fix: Reduced to 0.55 for more realistic bounce behavior
- Verified: Ball Lab bounce test and unit tests confirm improved realism

## Open Bugs

### B002: Ball can clip through posts at high speed
- Discrete collision detection may miss thin posts at high velocities
- Root cause: No continuous/swept collision detection
- Fix: Implement swept sphere vs cylinder test or reduce physics dt
- Priority: MEDIUM
- Status: Not yet observed in practice at 120Hz, but theoretically possible

### B003: Goalkeeper recovery not animated
- GK teleports back to position after dive
- Root cause: No recovery state machine with smooth movement
- Fix: Implement GKRecovering stance with crawl-back movement
- Priority: MEDIUM

### B004: Reset after goal is instantaneous
- All players teleport to formation positions
- Root cause: No celebration/reset phase modeled
- Fix: Add brief pause, then gradual reset
- Priority: LOW

### B005: No throw-ins, corners, free kicks
- Ball bouncing off invisible walls at boundaries
- Root cause: Not implemented
- Fix: Implement set piece restart system
- Priority: HIGH

## Needs Investigation
- AI may cause all players to bunch near ball (not yet systematically tested)
- GK dive reach may be too generous or too limited (needs match-context testing)
- Pass power scaling by distance may overshoot (needs observation)
- Dribble touch distance may feel too clean (needs tuning under pressure)
