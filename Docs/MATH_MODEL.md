# Math Model

## Coordinate System
Right-handed: X (width), Y (length), Z (up)
Origin at pitch center.

## Key Formulas

### Aerodynamic Drag
F_drag = -0.5 * ρ * Cd * A * |v|² * v̂

### Magnus Force
F_magnus = Cm * (4/3) * π * r³ * ρ * (ω × v)

### Coefficient of Restitution (Ground Bounce)
v_n' = -e * v_n      (normal component)
v_t' = v_t - μ * |v_n| * v̂_t   (tangential friction)

### Rolling Friction
F_roll = μ_r * m * g
Deceleration: a = μ_r * g ≈ 0.147 m/s²

### Contact Quality
q = base + attr*weight - speed_impact - pressure - balance_impact - orientation_impact
Error scale = (1 - q), applied as Gaussian noise

### Gaussian Error Distribution
Used Box-Muller transform:
z = √(-2*ln(u1)) * cos(2π*u2)
value = mean + z * stddev

### Stopping Distance
d = v² / (2 * a_decel)

### Turning Model
angular_change = min(turn_rate * dt, |angle_diff|)
speed_loss = |angle_diff| * turn_penalty * dt

### Ball Trajectory Approximation (for AI)
Without spin: parabolic arc
x(t) = x0 + vx*t
y(t) = y0 + vy*t
z(t) = z0 + vz*t - 0.5*g*t²

With drag: exponential decay on horizontal, numerical integration needed

### Passing Lane Check
Project opponent onto passer→target line.
If projection distance ∈ [0, pass_dist] and perpendicular distance < lane_width → blocked.

### GK Angle Bisection
GK positions on line from goal center toward ball, depth based on ball distance.
Lateral offset = ball_direction.x * narrowing_factor * depth
