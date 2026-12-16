/* Scouts and spotter-bound artillery (docs/BACKLOG.md, machine behaviour depth 2 and 3).
   - A Magpie scout that sees the party starts a call. Shoot it down within CALL_S seconds, or the
     sector's alert level rises a step and a hunt wave is sent to where it called from.
   - While it watches, it marks the target's position for Mangonels. A Mangonel can only shell a fresh
     mark; with no scouts left alive to mark for it, it is blind and holds its fire.
   Pure: ScoutCall and MarkBoard hold the state, shellVelocity() aims a lobbed shot. */

export const CALL_S = 3;        // seconds a scout takes to call in a wave
export const CALL_COOLDOWN = 40; // after a call, it can't call again for this long
export const MARK_EVERY = 1;    // seconds between marks while a scout has its target in view
export const MARK_FRESH = 8;    // a Mangonel only shells marks younger than this
const G = 9.81;

/* One scout's call. update(dt, sees) returns 'start' when a call begins, 'sent' when it goes through,
   or null. Losing sight mid-call doesn't stop it: the call is already on the air. */
export class ScoutCall {
  constructor() { this.t = 0; this.cool = 0; this.calls = 0; }
  get calling() { return this.t > 0; }
  update(dt, sees) {
    if (this.cool > 0) this.cool = Math.max(0, this.cool - dt);
    if (this.t > 0) {
      this.t -= dt;
      if (this.t <= 0) { this.t = 0; this.cool = CALL_COOLDOWN; this.calls++; return 'sent'; }
      return null;
    }
    if (sees && this.cool <= 0) { this.t = CALL_S; return 'start'; }
    return null;
  }
}

/* Marks laid by scouts. fresh() gives the newest mark in range of a gun, with its age. */
export class MarkBoard {
  constructor() { this.list = []; }
  put(pos, now, by = null) {
    this.list = this.list.filter((m) => m.t <= now && now - m.t <= MARK_FRESH && m.by !== by);
    this.list.push({ x: pos.x, y: pos.y || 0, z: pos.z, t: now, by });
  }
  fresh(now, from, range = Infinity, maxAge = MARK_FRESH) {
    let best = null;
    for (const m of this.list) {
      const age = now - m.t;
      if (age < 0 || age > maxAge || !m.by?.alive) continue; // a dead scout's marks go with it
      if (from && Math.hypot(m.x - from.x, m.z - from.z) > range) continue;
      if (!best || m.t > best.t) best = { ...m, age };
    }
    return best;
  }
}

// How far a shell lands from the mark: older marks and longer shots scatter more.
export const scatterOf = (age, d) => 2 + age * 1.2 + d * 0.015;

/* Launch velocity for a lobbed shell from `a` to land on `b`: flight time grows with range
   (1.6 to 4.5 s), so it arcs high over walls. */
export function shellVelocity(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  const T = Math.min(4.5, Math.max(1.6, Math.hypot(dx, dz) / 35));
  return { x: dx / T, y: (dy + 0.5 * G * T * T) / T, z: dz / T, T };
}
