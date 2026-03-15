# Physics Model

## Ball Physics

### Forces Acting on Ball
1. **Gravity**: F = -m*g*ẑ (g = 9.81 m/s²)
2. **Aerodynamic Drag**: F = -0.5 * ρ * Cd * A * |v|² * v̂
   - ρ = 1.225 kg/m³ (air density at sea level)
   - Cd = 0.22 (drag coefficient for textured football)
   - A = π * r² = π * 0.11² ≈ 0.038 m² (cross-sectional area)
3. **Magnus Effect**: F = Cm * (4/3) * pi * r^3 * rho * (v x omega)
   - Cm = 0.25 (empirical Magnus coefficient)
   - omega = angular velocity vector (rad/s)
   - Cross product is v x omega (corrected from omega x v to get proper curve direction)
   - Creates curve/swerve from spin

### Integration
- Semi-implicit Euler: v(t+dt) = v(t) + a*dt, x(t+dt) = x(t) + v(t+dt)*dt
- dt = 1/120 s (120Hz fixed timestep)

### Ground Model
- Ground at z = 0
- Ball-ground contact when z < radius (0.11m)
- Normal restitution: e_n = 0.55 (tuned down from 0.60 for realism)
- Tangential friction on bounce: μ = 0.40
- Rolling friction coefficient: mu_r = 0.08 (grass, tuned up from 0.015 to match real deceleration)
- Ball settles when vertical velocity < 0.08 m/s

### Spin Dynamics
- Spin decay: ω *= 0.92^(dt*60) per frame
- Rolling-spin coupling: spin converges toward pure rolling (ω = v/r)
- Bounce generates spin from tangential friction
- Post contact generates spin from tangent velocity

### Ball Properties
- Mass: 0.43 kg (FIFA standard: 410-450g)
- Radius: 0.11 m (circumference ~69cm, FIFA: 68-70cm)
- Inertia: (2/3) * m * r² (thin spherical shell)

### Post/Crossbar Collision
- Post radius: 0.06 m (standard)
- Restitution: 0.55
- Modeled as cylinder collision
- Generates spin from tangential contact

### Goal Net Interaction
- Ball decelerates inside the net volume (drag-like resistance)
- Bounces off back netting and side netting surfaces
- Settles to ground after energy dissipation
- Integrated into match engine goal detection flow

## Player Physics

### Movement Model
- Acceleration from standstill: 3.0-5.0 m/s^2 (attribute-dependent)
- Acceleration while running: 1.5-3.0 m/s^2
- Braking deceleration: 6.0-10.0 m/s^2
- Sprint speed range: 7.5-9.8 m/s (27-35 km/h)
- Run speed range: 5.5-7.2 m/s
- Jog speed range: 3.0-4.0 m/s
- Idle to Sprint acceleration bug fixed: stance system now correctly transitions through acceleration curve

### Turning
- Turn rate decreases with speed (standing: 6-9 rad/s, sprinting: 1.2-2.0 rad/s)
- Speed penalty proportional to turn angle
- Balance penalty for sharp turns

### Balance and Stamina
- Balance: 0..1, recovers at 1.5/s, lost on turns/contacts
- Stamina: 0..1, drains during sprint (0.02/s), recovers when walking (0.008/s)
- Low stamina reduces max speed by up to 25%

### Player-Player Collision
- Momentum-based collision response between player bodies
- Balance impact from collisions (heavier/stronger players displace lighter ones)
- Fall detection: player falls when balance drops below threshold during contact
- Shielding: ball carrier can protect ball using body positioning

## Contact / First Touch Physics

### Quality Factors
- Base quality: 0.7
- Ball height awareness: aerial balls are harder to control; dropping balls incur additional penalty
- Sprint penalty: 0.035 per m/s of player speed (increased from 0.015 for realism)
- Run-direction vs ball-direction mismatch: penalty when ball arrives from a different angle than player movement
- Directional cushioning: head-on reception is easier than receiving from the side
- Ball pop-up mechanic: firm first touches (quality < 0.6) cause ball to pop up off the ground
- Boosted by: player ball control attribute, good orientation, high balance
- Degraded by: ball speed, defender pressure, bad orientation, low balance, poor surface

## Known Simplifications
- No surface type variation (always grass)
- No wind model
- No altitude effects on air density
- Ball inertia uses thin shell approximation
- No deformation model for ball or ground
- No joint/limb model -- player is a point with facing angle
