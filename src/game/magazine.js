/* Crossbow magazines and clips (no firearms in Iron Sparrow: every Free Folk and Sparrow weapon that
   used to be a gun is a crossbow fed from a box magazine, a clip or a drum). Pure helpers, shared by
   the Falconer's crossbows (human.js), the Sparrow's crossbow tools (bots/tools.js) and the tests. */

// Colour of a crossbow bolt's streak (repeaters, hand-bows, fanbows, the Sparrow's crossbows, rebels).
export const BOLT_TRACER = 0x8a7350;

// What feeds each crossbow, for names and readouts.
export const FEEDS = { box: 'box magazine', clip: 'clip', drum: 'drum', single: 'single bolt' };

/* Load a magazine from the spare bolts: tops it up to `cap`, never past what is in reserve.
   reserve may be Infinity (a Sparrow's tool reloads from its own hopper). Returns the new counts. */
export function loadMagazine(mag, cap, reserve) {
  const take = Math.max(0, Math.min(cap - mag, reserve));
  return { mag: mag + take, reserve: reserve - take, took: take };
}

/* Loose one bolt from a magazine. Returns the bolts left and whether a reload is due now
   (an empty magazine reloads by itself when there are spares). Firing an empty magazine looses nothing. */
export function looseBolt(mag, reserve = Infinity) {
  if (mag <= 0) return { fired: false, mag: 0, reload: reserve > 0 };
  const left = mag - 1;
  return { fired: true, mag: left, reload: left === 0 && reserve > 0 };
}

// "12/30", or the reload readout while the magazine is out.
export const magReadout = (mag, cap, reloading) => (reloading ? 'RELOAD' : `${mag}/${cap}`);

/* ---------- Magazines as items ----------
   A magazine-fed crossbow (weapons.js `spares`) carries its spare magazines as separate items, each
   with its own bolt count, plus loose bolts in a bolt bag. Ammo state: { mag, reserve, mags }
     mag:     bolts in the magazine that is in the crossbow
     reserve: loose bolts in the bag (thumb them into a magazine to use them)
     mags:    bolt count of each spare magazine in the pouches (0 = an empty magazine)
   Weapons without `spares` (the single-bolt crossbow, the machine side, captured Host weapons) keep
   the old { mag, reserve } and reload straight from the reserve. */

// How long it takes to thumb one loose bolt into a magazine, by feed (seconds).
export const THUMB = { box: 0.3, clip: 0.2, drum: 0.18 };
export const thumbTime = (W) => THUMB[W.feed] ?? 0.3;
// Reload time against W.reload: an empty reload re-spans the string; a tactical one keeps the
// spanned string and stows the part-used magazine. A fast reload (double tap) drops the magazine on
// the ground instead of stowing it: `drop` times the empty or tactical time.
export const RELOAD_K = { empty: 1, tactical: 0.85, drop: 0.7 };
// Handling time before the first thumbed bolt (getting the magazine out and the bag open).
export const THUMB_START = 0.45;

// A fresh issue: the crossbow's magazine full, `spares` spare magazines filled from W.reserve, the rest loose.
export function newAmmo(W, cap = W.mag) {
  const n = W.spares || 0;
  if (!n) return { mag: cap, reserve: W.reserve };
  const full = Math.min(n, Math.floor(W.reserve / cap));
  return { mag: cap, reserve: W.reserve - full * cap, mags: [...Array(full).fill(cap), ...Array(n - full).fill(0)] };
}

// Bolts you carry outside the crossbow: loose bolts plus what is in the spare magazines.
export const spareBolts = (a) => a.reserve + (a.mags ? a.mags.reduce((s, n) => s + n, 0) : 0);

// The fullest spare magazine (first one on a tie), or -1 if every spare is empty.
export function fullestSpare(a) {
  let best = -1;
  (a.mags || []).forEach((n, i) => { if (n > 0 && (best < 0 || n > a.mags[best])) best = i; });
  return best;
}

/* What a reload does now. fast: drop the magazine instead of stowing it (double-tap reload).
   Returns null (nothing to do) or { kind, time, pick }:
     'swap' kinds empty / tactical / fast: change magazines, pick = index of the spare going in;
     'thumb': no loaded spare, so loose bolts go straight into the magazine in the crossbow,
              time = before the first bolt, then thumbTime(W) per bolt;
     'legacy': the old reserve reload (weapons without spare magazines). */
export function reloadPlan(a, W, cap = W.mag, { fast = false } = {}) {
  if (!a.mags) return a.mag < cap && a.reserve > 0 ? { kind: 'legacy', time: W.reload, pick: -1 } : null;
  const pick = fullestSpare(a);
  if (pick >= 0 && (a.mag === 0 || a.mags[pick] > a.mag)) {
    const base = a.mag === 0 ? RELOAD_K.empty : RELOAD_K.tactical;
    if (fast) return { kind: 'fast', time: W.reload * base * RELOAD_K.drop, pick };
    return { kind: a.mag === 0 ? 'empty' : 'tactical', time: W.reload * base, pick };
  }
  if (a.mag < cap && a.reserve > 0) return { kind: 'thumb', time: THUMB_START, pick: -1 };
  return null;
}

/* Finish a magazine change: the spare at `pick` goes in. A tactical or empty reload stows the old
   magazine in that pouch; a fast one drops it (returned as `dropped`, its bolt count). */
export function swapMagazine(a, pick, kind) {
  const old = a.mag, incoming = a.mags[pick];
  if (kind === 'fast') { a.mags.splice(pick, 1); a.mag = incoming; return { dropped: old }; }
  a.mags[pick] = old; a.mag = incoming;
  return { dropped: null };
}

// Finish a legacy reload (tops the magazine up from the reserve).
export function finishLegacy(a, cap) {
  const r = loadMagazine(a.mag, cap, a.reserve);
  a.mag = r.mag; a.reserve = r.reserve;
  return r.took;
}

// One loose bolt thumbed into the magazine in the crossbow. Returns true if one went in.
export function thumbBolt(a, cap) {
  if (a.reserve <= 0 || a.mag >= cap) return false;
  a.mag++; a.reserve--;
  return true;
}

/* Packing: one loose bolt into a spare magazine, finishing the fullest unfinished one first.
   Returns the index packed, or -1 (no loose bolts, or every spare is full). */
export function packBolt(a, cap) {
  if (!a.mags || a.reserve <= 0) return -1;
  let best = -1;
  a.mags.forEach((n, i) => { if (n < cap && (best < 0 || n > a.mags[best])) best = i; });
  if (best < 0) return -1;
  a.mags[best]++; a.reserve--;
  return best;
}
export const canPack = (a, cap) => !!a.mags && a.reserve > 0 && a.mags.some((n) => n < cap);

/* Pick up a dropped magazine: back into a pouch while there is room (`slots` pouches), otherwise its
   bolts go in the bag and the empty magazine is left behind. Returns 'pouch' or 'bag'. */
export function pickUpMagazine(a, n, cap, slots) {
  if (!a.mags) { a.reserve += n; return 'bag'; }
  if (a.mags.length < slots) { a.mags.push(Math.min(n, cap)); a.reserve += Math.max(0, n - cap); return 'pouch'; }
  a.reserve += n;
  return 'bag';
}

// A gunsmith refit changed the magazine size: magazines never hold more than they can, extra bolts go loose.
export function fitCapacity(a, cap) {
  if (a.mag > cap) { a.reserve += a.mag - cap; a.mag = cap; }
  if (a.mags) a.mags = a.mags.map((n) => { if (n > cap) { a.reserve += n - cap; return cap; } return n; });
}

// Halve what you carry (the "low ammo" mutator): half the loose bolts and half the spare magazines.
export function halveAmmo(a) {
  a.reserve = Math.floor(a.reserve / 2);
  if (a.mags) a.mags = a.mags.slice(0, Math.ceil(a.mags.length / 2));
}

/* Mag check. Feeling the magazine gives a rough count; holding the check long enough counts it.
   magFeel: the words for a magazine at `mag` of `cap`. */
export function magFeel(mag, cap) {
  const f = mag / cap;
  return mag <= 0 ? 'Empty' : f >= 1 ? 'Full' : f > 0.75 ? 'Nearly full' : f > 0.45 ? 'About half' : f > 0.15 ? 'Less than half' : 'Almost empty';
}
// Seconds of holding the check before you know the exact count.
export const COUNT_TIME = 1.1;

// The pouches at a glance: "2 full · 1 part · 1 empty · 24 loose".
export function spareSummary(a, cap) {
  if (!a.mags) return a.reserve > 0 ? `${a.reserve} spare` : 'no spare bolts';
  const full = a.mags.filter((n) => n >= cap).length, empty = a.mags.filter((n) => n <= 0).length, part = a.mags.length - full - empty;
  const bits = [];
  if (full) bits.push(`${full} full`);
  if (part) bits.push(`${part} part`);
  if (empty) bits.push(`${empty} empty`);
  if (a.reserve > 0) bits.push(`${a.reserve} loose`);
  return bits.length ? bits.join(' · ') : 'no spare bolts';
}
