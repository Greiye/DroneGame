/* Sound as information: the numbers behind what you hear, pure so they can be tested.
   audio.js plays the sounds through the browser's built-in HRTF panner (direction, including front
   and back and above and below); this module says how loud they are, how walls muffle them, and how
   loud each kind of footfall is. */

// Distance falloff: about 0.5 at 12 m, 0.1 at 50 m, 0.03 at 100 m.
export const falloff = (d) => 1 / (1 + (Math.max(0, d) / 12) ** 1.6);

// Air absorption: far sounds lose their top end (1 near, about 0.26 at 100 m).
export const airLp = (d) => 1 / (1 + Math.max(0, d) / 35);

/* Walls between the ear and the source: each one cuts the level and the top end, so a step behind a
   wall reads as "close but through a wall", not as far away. walls: 0, 1 or 2 (2 or more). */
export function occlusion(walls) {
  const n = Math.max(0, Math.min(2, walls | 0));
  return { gain: [1, 0.45, 0.22][n], cutoff: [20000, 900, 420][n] };
}

/* Footfalls. f: the thump's lowpass (Hz); gain: its level at the source; range: beyond this (metres,
   open ground) it is not played at all; band: an extra bandpassed click (metal feet, a crawler's
   skitter) or 0. */
export const STEP_KIND = {
  soldier: { f: 420, gain: 0.16, range: 35, band: 0 },
  runner: { f: 300, gain: 0.26, range: 45, band: 2600 },
  walker: { f: 190, gain: 0.42, range: 60, band: 1800 },
  heavy: { f: 120, gain: 0.75, range: 90, band: 900 },
  commander: { f: 90, gain: 1, range: 120, band: 700 },
  sniper: { f: 220, gain: 0.3, range: 45, band: 2200 },
  infiltrator: { f: 260, gain: 0.18, range: 30, band: 0 },
  crawler: { f: 1300, gain: 0.22, range: 40, band: 3200 },
};

/* How loud one of a person's steps is (1 = a walking, lightly loaded soldier): sprinting is loud,
   crouching soft, prone silent; load adds weight to each step. */
export function stepLoudness({ speed = 2, stance = 'stand', sprint = false, kg = 8 } = {}) {
  if (stance === 'prone' || speed < 0.8) return 0;
  const gait = sprint ? 1.3 : stance === 'crouch' ? 0.45 : 0.85;
  return gait * Math.min(1.2, 0.4 + kg / 14);
}

// Should a sound of this range be played at all, at distance d through this many walls?
export function audible(d, range, walls = 0) {
  return d <= range * (walls ? occlusion(walls).gain * 1.4 : 1);
}

/* Steps land on each half-turn of a walk cycle's phase. Returns the step count for this phase; a step
   sounds when it differs from the last one seen. */
export const stepIndex = (phase) => Math.floor(phase / Math.PI);

/* The listener's ears from a camera's world matrix (column-major, as three.js stores it): position,
   forward (-Z) and up (+Y), for AudioListener. */
export function earFrame(e) {
  return {
    pos: [e[12], e[13], e[14]],
    fwd: [-e[8], -e[9], -e[10]],
    up: [e[4], e[5], e[6]],
  };
}

/* Wall count from two rays: ear → source (fwd hit distance or null) and source → ear (back hit distance
   or null), over the distance d. One wall when only one surface is in the way or both hits are on the
   same slab; two when the far side's hit is well apart from the near side's (a building between). */
export function wallsBetween(d, fwd, back) {
  if (fwd == null && back == null) return 0;
  if (fwd == null || back == null) return 1;
  const gap = d - fwd - back; // metres of the line inside solid or between the two surfaces
  return gap > 1.5 ? 2 : 1;
}

/* Audio tells: every machine kind has a voice of its own, so you learn what is near before you see it.
   range: beyond this (metres, open ground) the tell is not played; every: [min, max] seconds between
   idle tells; spot: it plays a sting the moment it first sees you; windup: a warning before a heavy
   shot (Longeye's rail charge, Mangonel's winch). Voices are built in audio.js (TELL_VOICE). */
export const TELLS = {
  walker: { range: 70, every: [5, 9], spot: true },
  runner: { range: 55, every: [3, 6], spot: true },
  heavy: { range: 120, every: [4, 7], spot: true },
  sniper: { range: 90, every: [8, 14], spot: false, windup: true },
  infiltrator: { range: 25, every: [9, 15], spot: false },
  commander: { range: 200, every: [6, 10], spot: true },
  crawler: { range: 60, every: [4, 8], spot: true },
  hk: { range: 160, every: [3, 5], spot: true },
  diver: { range: 80, every: [4, 7], spot: true },
  scout: { range: 110, every: [5, 9], spot: true },
  artillery: { range: 140, every: [7, 12], spot: false, windup: true },
  swarmer: { range: 70, every: [2, 4], spot: false },
};

/* Next idle tell for one machine, in seconds (rnd in 0..1). A unit with no tell entry never speaks. */
export function nextTell(type, rnd) {
  const T = TELLS[type];
  if (!T) return Infinity;
  return T.every[0] + (T.every[1] - T.every[0]) * rnd;
}
