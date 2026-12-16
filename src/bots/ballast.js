/* The submarine's ballast and depth hold, as pure maths (no three.js, no Rapier) so the Sub
   locomotion in bot.js and the deterministic dive replay run the same numbers.
   Units: metres, seconds, kilograms, newtons. Up is +y. */

// How fast the dive input moves the depth setpoint (m/s at full stick or a held button).
export const DIVE_RATE = 3;

/* Move the depth setpoint by the dive input. It never leaves the water (wl - 0.15), never goes
   into the bed (floor), and never runs more than a metre ahead of the hull. */
export function subDepthStep(depth, dive, dt, { floor, y, wl }) {
  const lo = Math.max(floor, y - 1), hi = Math.min(wl - 0.15, y + 1);
  return Math.min(hi, Math.max(lo, depth + (dive || 0) * DIVE_RATE * dt));
}

/* Vertical ballast force: cancels gravity and the hull's generic buoyancy (floatF), springs toward
   the depth setpoint, and cancels the generic water drag so the spring sets the damping.
   The game applies it as an impulse of force * dt * submerged. */
export function subBallastForce({ m, G, floatF, depth, y, vy, submerged }) {
  return m * G - floatF + m * (12 * (depth - y) - 3 * vy) + vy * m * 2.2 * submerged;
}

// Thrust along the flattened heading (reverse is weaker; boost adds 35%).
export function subThrust(throttle, thrust, boost = false, eff = 1) {
  return (throttle || 0) * (throttle > 0 ? 1 : 0.6) * thrust * (boost ? 1.35 : 1) * eff;
}

// Battery draw of the sub this step (watts): thrusters, ballast pumps, idle electronics.
export const subPower = (T, dive) => Math.abs(T) * 2.2 + Math.abs(dive || 0) * 4 + 3;
