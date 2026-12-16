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

/* ---------- Bleeds, fractures and field dressing ----------
   Each part can bleed (1 light, 2 heavy) and an arm or a leg can break. Bleeds drain HP until they
   are treated (a light bleed clots on its own after BLEED_CLOT seconds). A broken leg stops you
   sprinting and slows you like a crippled one; a broken arm shakes your aim and slows reloads.
   w (wound state): { [part]: { bleed: 0|1|2, fracture: bool, clot: seconds the light bleed has run } } */
export const LIMBS = ['armL', 'armR', 'legL', 'legR'];
export const BLEED_HP = [0, 0.6, 2.4]; // HP per second, by bleed level
export const BLEED_CLOT = 30;
export const BLEED_NAME = ['', 'Light bleed', 'Heavy bleed'];
export const freshWounds = () => Object.fromEntries(Object.keys(BODY_PARTS).map((k) => [k, { bleed: 0, fracture: false, clot: 0 }]));

/* What a hit of `dd` (after armour) on part k leaves behind. `rand` is a 0..1 source. A fall breaks
   legs and doesn't bleed; a part knocked to 0 (crippled) is always broken if it is a limb.
   Conditions only get worse here. Returns what is new: { bleed (0 if none new), fracture }. */
export function woundRoll(w, k, dd, rand = Math.random, { cause, crippled = false } = {}) {
  const s = w[k], out = { bleed: 0, fracture: false };
  if (!s || dd <= 0) return out;
  if (cause !== 'Fell' && cause !== 'drowned') {
    const heavy = dd >= 15 ? Math.min(0.45, 0.1 + (dd - 15) / 60) : 0;
    const light = dd >= 5 ? Math.min(0.45, dd / 45) : 0;
    const r = rand();
    const b = r < heavy ? 2 : r < heavy + light ? 1 : 0;
    if (b > s.bleed) { s.bleed = b; s.clot = 0; out.bleed = b; }
  }
  if (LIMBS.includes(k) && !s.fracture) {
    const p = crippled ? 1 : cause === 'Fell' ? Math.min(0.8, dd / 30) : dd >= 20 ? Math.min(0.35, 0.08 + (dd - 20) / 50) : 0;
    if (p >= 1 || (p > 0 && rand() < p)) { s.fracture = true; out.fracture = true; }
  }
  return out;
}

// HP lost per second to every open bleed; advances light-bleed clotting by dt.
export function bleedTick(w, dt) {
  let rate = 0;
  for (const k in w) {
    const s = w[k];
    if (s.bleed === 1 && (s.clot += dt) >= BLEED_CLOT) { s.bleed = 0; s.clot = 0; }
    rate += BLEED_HP[s.bleed];
  }
  return rate;
}

// Arms / legs out of action: crippled (part health 0) or broken. 0, 1 or 2.
export const limbsHurt = (parts, w, side) => [`${side}L`, `${side}R`].reduce((n, k) => n + (parts[k] <= 0 || w?.[k]?.fracture ? 1 : 0), 0);

// Field dressing. time in seconds; max is how many you can carry; start is a fresh kit.
export const MEDS = {
  tourniquet: { name: 'Tourniquet', time: 1.2, max: 2, start: 1 },
  bandage: { name: 'Bandage', time: 1.8, max: 4, start: 2 },
  splint: { name: 'Splint', time: 2.6, max: 2, start: 1 },
  physick: { name: 'Physick kit', time: 1.5 },
};
export const MEDKIT_MAX = 3; // physick kits you can carry
export const freshMeds = () => ({ tourniquet: MEDS.tourniquet.start, bandage: MEDS.bandage.start, splint: MEDS.splint.start });
const TRIAGE_ORDER = ['head', 'torso', 'legL', 'legR', 'armL', 'armR'];

/* The most urgent thing you can treat with what you carry: heavy bleed, then light bleed, then a
   fracture, then plain damage (physick kit only). kit: { tourniquet, bandage, splint, physick }.
   Returns { item, part, need } to treat, { item: null, need } when the worst need has no dressing
   in the kit, or null when nothing needs treating. need: 'heavy' | 'light' | 'fracture' | 'hurt'. */
export function triage(w, kit, { hurt = false } = {}) {
  const has = (i) => (kit[i] || 0) > 0;
  const needs = [
    ['heavy', (s) => s.bleed === 2, ['tourniquet', 'physick']],
    ['light', (s) => s.bleed === 1, ['bandage', 'physick']],
    ['fracture', (s) => s.fracture, ['splint', 'physick']],
  ];
  let short = null;
  for (const [need, test, items] of needs) {
    const part = TRIAGE_ORDER.find((k) => w[k] && test(w[k]));
    if (!part) continue;
    const item = items.find(has);
    if (item) return { item, part, need };
    short ||= { item: null, part, need };
  }
  if (hurt && has('physick')) return { item: 'physick', part: null, need: 'hurt' };
  return short;
}

/* Finish a treatment from triage(). A tourniquet stops a heavy bleed, a bandage a light one, a
   splint sets a fracture; a physick kit stops every bleed and sets the fracture on `part` (or the
   first one it finds). Returns the parts treated. */
export function applyTreatment(w, { item, part }) {
  const done = [];
  if (item === 'tourniquet' || item === 'bandage') { if (w[part]?.bleed) { w[part].bleed = 0; w[part].clot = 0; done.push(part); } }
  else if (item === 'splint') { if (w[part]?.fracture) { w[part].fracture = false; done.push(part); } }
  else if (item === 'physick') {
    for (const k in w) if (w[k].bleed) { w[k].bleed = 0; w[k].clot = 0; done.push(k); }
    const f = w[part]?.fracture ? part : TRIAGE_ORDER.find((k) => w[k]?.fracture);
    if (f) { w[f].fracture = false; if (!done.includes(f)) done.push(f); }
  }
  return done;
}

// "Heavy bleed: left leg · Broken right arm", or '' when nothing is wrong.
export function woundSummary(w) {
  const bits = [];
  for (const k of TRIAGE_ORDER) {
    const s = w[k];
    if (!s) continue;
    if (s.bleed) bits.push(`${BLEED_NAME[s.bleed]}: ${BODY_PARTS[k].name.toLowerCase()}`);
    if (s.fracture) bits.push(`Broken ${BODY_PARTS[k].name.toLowerCase()}`);
  }
  return bits.join(' · ');
}
