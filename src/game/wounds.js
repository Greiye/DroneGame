/* How a hit lands on a Falconer: which body part, how armour soaks it, what reaches the HP bar.
   Pure (no three.js) so Node can load it for the unit tests and the deterministic replays.
   human.js uses these for every hit, so a replay measures the same rules the game plays by. */

// Body parts. Damage lowers overall HP (scaled by the part) and that part's own health; a part at 0
// is crippled until healed at the ammo crate. Overall HP reaching 0 is death.
export const BODY_PARTS = {
  head: { name: 'Head', max: 40, mult: 2 },
  torso: { name: 'Torso', max: 100, mult: 1 },
  armL: { name: 'Left arm', max: 50, mult: 0.6 },
  armR: { name: 'Right arm', max: 50, mult: 0.6 },
  legL: { name: 'Left leg', max: 60, mult: 0.6 },
  legR: { name: 'Right leg', max: 60, mult: 0.6 },
};
export const PART_WEIGHTS = [['torso', 0.45], ['head', 0.09], ['armL', 0.1], ['armR', 0.1], ['legL', 0.13], ['legR', 0.13]];

// A part picked by weight. `rand` is a 0..1 source: Math.random in the game, a seeded stream in a replay.
export function randomPart(rand = Math.random) {
  let r = rand();
  for (const [k, w] of PART_WEIGHTS) if ((r -= w) <= 0) return k;
  return 'torso';
}

/* The part at height `h` above the feet, `side` metres right of the body's centre line (negative: left).
   Crouching squashes the body to 68%. */
export function partAtHeight(h, side, crouch = false) {
  const k = crouch ? 0.68 : 1;
  if (h > 1.47 * k) return 'head';
  if (h < 0.85 * k) return side >= 0 ? 'legR' : 'legL';
  if (Math.abs(side) > 0.19) return side >= 0 ? 'armR' : 'armL';
  return 'torso';
}

/* Spread one hit of `d` over the body and let each part's armour soak its share first.
   part: a BODY_PARTS key, 'blast' (spread over the body) or 'legs'.
   armor: per-part { protect, dur, lattice? } from loadoutStats(); its dur is used up in place.
   Returns { total (HP lost), hits: [{ k, dd (part damage), broke (armour just ran out) }] }. */
export function woundHit(d, part, armor, { cause, headCrippled = false } = {}) {
  const shares = part === 'blast' ? [['torso', 0.4, 1], ['legL', 0.2, 1], ['legR', 0.2, 1], ['armL', 0.1, 1], ['armR', 0.1, 1], ['head', 0.05, 1]]
    : part === 'legs' ? [['legL', 0.5, 0.5], ['legR', 0.5, 0.5]]
    : [[part, 1, BODY_PARTS[part].mult * (part === 'head' && headCrippled ? 1.5 : 1)]];
  let total = 0;
  const hits = [];
  for (const [k, f, mult] of shares) {
    let dd = d * f, broke = false;
    const a = armor?.[k];
    if (a && a.dur > 0 && cause !== 'Fell') {
      const soak = Math.min(a.dur, dd * a.protect);
      a.dur -= soak; dd -= soak;
      broke = a.dur <= 0;
    }
    if (a?.lattice && cause !== 'Fell') dd *= 1 - a.lattice; // Bone-lattice never wears out
    hits.push({ k, dd, broke });
    total += dd * mult;
  }
  return { total, hits };
}
