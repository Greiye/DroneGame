/* Shared key/value memory with optional time-to-live, ported from Cult Quarry's blackboard.gd.
   Squads use it to share sightings, cover claims and the flanker role. */
export class Blackboard {
  constructor() { this.t = 0; this.data = new Map(); }
  advance(dt) { this.t += dt; }
  put(key, value, ttl = -1) { this.data.set(key, { v: value, exp: ttl > 0 ? this.t + ttl : Infinity }); }
  get(key, def = null) {
    const e = this.data.get(key);
    if (!e) return def;
    if (this.t > e.exp) { this.data.delete(key); return def; }
    return e.v;
  }
  take(key, def = null) { const v = this.get(key, def); this.data.delete(key); return v; }
  delete(key) { this.data.delete(key); }
  // Drop expired entries (call now and then so the map does not grow).
  sweep() { for (const [k, e] of this.data) if (this.t > e.exp) this.data.delete(k); }
}
