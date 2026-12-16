/* Tactical position scoring: how good a nearby spot is for what a machine wants to do there.

   Every candidate (a cover node turned toward the threat) gets named terms, weighted by a profile:
     travel   metres the machine must cover to get there (cost)
     range    metres off its ideal distance to the threat (cost)
     away     metres from the threat (a gain only when falling back)
     flank    how far round the threat the spot sits from where the squad already is, 0 (same side)
              to 1 (behind it); a gain for flankers
     crowd    squadmates or claimed spots within 4 m (cost: don't bunch up for a grenade)
     peek     1 if the peek spot has a clear sight line to the threat (checked with a ray, only for the
              few best spots), else 0; a gain wherever the machine means to shoot from it
   Higher totals are better. The cover check itself (is the spot hidden from the threat?) stays in
   CoverMap.covered: a spot that isn't cover is never chosen, whatever it scores. */

export const PROFILES = {
  cover: { travel: -1, range: -0.6, away: 0, flank: 0, crowd: -6, peek: 6 },
  advance: { travel: -0.7, range: -0.8, away: 0, flank: 0, crowd: -6, peek: 8 },
  flank: { travel: -0.5, range: -0.6, away: 0, flank: 30, crowd: -6, peek: 10 },
  retreat: { travel: -0.4, range: 0, away: 0.8, flank: 0, crowd: -3, peek: 0 },
  overwatch: { travel: -0.4, range: -0.9, away: 0, flank: 0, crowd: -8, peek: 14 },
};

// 0 (spot on the same side of the threat as `from`) .. 1 (straight across from it).
export function flankAngle(spot, threat, from) {
  const ax = spot.x - threat.x, az = spot.z - threat.z, bx = from.x - threat.x, bz = from.z - threat.z;
  const la = Math.hypot(ax, az), lb = Math.hypot(bx, bz);
  if (la < 1e-6 || lb < 1e-6) return 0;
  return (1 - (ax * bx + az * bz) / (la * lb)) / 2;
}

/* Cheap terms for one spot (no rays). q: { from, threat, ideal?, flankFrom?, crowd? (array of {x,z}) } */
export function terms(spot, q) {
  const travel = Math.hypot(spot.x - q.from.x, spot.z - q.from.z);
  const dThreat = Math.hypot(spot.x - q.threat.x, spot.z - q.threat.z);
  let crowd = 0;
  for (const o of q.crowd || []) if (Math.hypot(o.x - spot.x, o.z - spot.z) < 4) crowd++;
  return {
    travel, range: q.ideal === undefined ? 0 : Math.abs(dThreat - q.ideal), away: dThreat,
    flank: q.flankFrom ? flankAngle(spot, q.threat, q.flankFrom) : 0, crowd, peek: 0, dThreat,
  };
}

export function score(t, profile) {
  const w = PROFILES[profile] || PROFILES.cover;
  return w.travel * t.travel + w.range * t.range + w.away * t.away + w.flank * t.flank + w.crowd * t.crowd + w.peek * t.peek;
}
