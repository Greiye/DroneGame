/* Noise as a shared signal. Gunfire, blasts and engines go on one board that every faction listens to:
   idle machines and Free Folk crews both turn toward a loud fight, so a player can draw a patrol onto a
   crew, or move unheard while a fight's noise covers them. Crossbows, claws and blades make no noise
   here, so a quiet kill stays quiet.
   Pure: emit() records a noise, heard() finds the loudest fresh one a listener can hear. */

// How far each machine weapon is heard, in metres (by projectile kind). Missing kinds are silent.
export const LOUD = { hitscan: 110, rocket: 130, rail: 90, bolt: 80, emp: 45, shell: 160 };
export const BLAST_R = 140;
export const loudness = (W) => LOUD[W?.proj] || 0;

const MERGE_S = 0.75, MERGE_R2 = 10 * 10, MAX = 64;

export class NoiseBoard {
  constructor() { this.list = []; this.seq = 0; }

  // A burst of fire from one spot is one noise: shots within 10 m and 0.75 s refresh it.
  emit(pos, r, now, side = null) {
    if (!(r > 0)) return null;
    this.prune(now);
    for (const n of this.list) {
      if (n.side === side && now - n.t < MERGE_S && (n.x - pos.x) ** 2 + (n.z - pos.z) ** 2 < MERGE_R2) { n.t = now; n.r = Math.max(n.r, r); return n; }
    }
    const n = { id: ++this.seq, x: pos.x, y: pos.y || 0, z: pos.z, r, t: now, side };
    this.list.push(n);
    if (this.list.length > MAX) this.list.shift();
    return n;
  }

  // Old noises go; so does the whole board if the clock restarted (a new ward).
  prune(now, keep = 2) { if (this.list.length) this.list = this.list.filter((n) => n.t <= now && now - n.t <= keep); }

  /* The noise a listener at `pos` hears best: fresh (maxAge s), within its radius times `hear`, and
     not from `skipSide`. Returns { n, d, k } with k the loudness left at that distance (0..1), or null. */
  heard(pos, now, hear = 1, { skipSide, minD = 0, maxAge = 1 } = {}) {
    let best = null;
    for (const n of this.list) {
      if (now < n.t || now - n.t > maxAge || (skipSide !== undefined && n.side === skipSide)) continue;
      const d = Math.hypot(n.x - pos.x, n.z - pos.z), r = n.r * hear;
      if (d < minD || d >= r) continue;
      const k = 1 - d / r;
      if (!best || k > best.k) best = { n, d, k };
    }
    return best;
  }
}

/* Where a crew that heard a fight goes to wait for the salvage: on the line from it to the noise,
   `short` metres short of it (or where it stands, if it is already that close). */
export function approachPoint(from, n, short = 25) {
  const dx = n.x - from.x, dz = n.z - from.z, d = Math.hypot(dx, dz);
  if (d <= short) return { x: from.x, z: from.z };
  const k = (d - short) / d;
  return { x: from.x + dx * k, z: from.z + dz * k };
}
