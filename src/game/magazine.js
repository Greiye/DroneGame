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
