/* Second-order damped spring, tuned by three readable numbers instead of stiffness/damping:
     f     frequency in Hz: how fast it responds
     zeta  damping: 0 rings forever, under 1 overshoots, 1 settles with no overshoot
     r     response: 0 eases in, 1 moves at once, above 1 overshoots the start, below 0 anticipates
   State is plain numbers, so stepping it allocates nothing. Used for procedural body lean, gear
   sway and hit flinches (bodyFeel.js). The k2 clamp keeps it stable on long frames. */

export function makeSpring(f, zeta, r = 0, x0 = 0) {
  return tune({ y: x0, v: 0, xp: x0, k1: 0, k2: 0, k3: 0 }, f, zeta, r);
}

// Retune in place (e.g. a heavier kit slows the spring); keeps position and velocity.
export function tune(s, f, zeta, r = 0) {
  const w = 2 * Math.PI * f;
  s.k1 = zeta / (Math.PI * f);
  s.k2 = 1 / (w * w);
  s.k3 = (r * zeta) / w;
  return s;
}

// Advance toward target x; returns the new value.
export function step(s, dt, x) {
  if (!(dt > 0)) return s.y;
  const xd = (x - s.xp) / dt;
  s.xp = x;
  const k2 = Math.max(s.k2, (dt * dt) / 2 + (dt * s.k1) / 2, dt * s.k1);
  s.y += dt * s.v;
  s.v += (dt * (x + s.k3 * xd - s.y - s.k1 * s.v)) / k2;
  return s.y;
}

// Impulse on the velocity: landings, hits, footfalls.
export function kick(s, dv) { s.v += dv; }

export function reset(s, x = 0) { s.y = s.xp = x; s.v = 0; }
