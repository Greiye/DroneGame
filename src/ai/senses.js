/* Per-type senses. Each machine type perceives differently, on top of the ward's sense table
   (SENSE_TABLES in enemies.js), so the player learns to fight each one differently:
   - fov: degrees of full sight ahead; outside it a machine sees PERIPHERAL of its range.
   - thermal: sees heat, so darkness and smoke don't hide a body.
   - vibration: feels footfalls through the ground within this many metres, walls or not, when the
     target moves faster than a sneak.
   - sonar: pings through water within this many metres, walls or not, when the target is in the
     water or the machine itself is.
   - hear: multiplier on hearing.
   Pure: enemies.js perceive() reads it; the tests and the F8 overlay read it too. */
export const PERIPHERAL = 0.4;
export const SNEAK_SPEED = 1.6; // m/s: a crouched walk or slower doesn't shake the ground

export const TYPE_SENSES = {
  walker: { fov: 130, sight: 1, hear: 1 },
  heavy: { fov: 110, sight: 0.9, hear: 0.9, sonar: 30 },          // walks the canal bottom
  sniper: { fov: 50, sight: 1.15, hear: 0.8 },                    // a long, narrow scope
  infiltrator: { fov: 140, sight: 1, hear: 1.1, thermal: true, sonar: 35 },
  runner: { fov: 160, sight: 0.9, hear: 1.4 },                    // hunts by ear
  commander: { fov: 150, sight: 1.1, hear: 1.1, thermal: true },
  crawler: { fov: 200, sight: 0.85, hear: 0.9, vibration: 22, sonar: 40 },
  hk: { fov: 360, sight: 1, hear: 0.6, thermal: true },           // gunship sensor ball
  diver: { fov: 240, sight: 1, hear: 0.8, sonar: 45 },            // the sub hunter
  swarmer: { fov: 360, sight: 1, hear: 0.6 },
  scout: { fov: 360, sight: 1.1, hear: 0.8 },                    // Magpie: a spotter's all-round eye
  artillery: { fov: 120, sight: 0.7, hear: 0.8 },                 // Mangonel: aims by its spotters' marks
};
const PLAIN = { fov: 360, sight: 1, hear: 1 };

export const sensesOf = (type) => TYPE_SENSES[type] || PLAIN;

// One line for the F8 overlay, e.g. "50° · thermal · sonar 45 m".
export function senseLabel(S) {
  const p = [`${S.fov}°`];
  if (S.thermal) p.push('thermal');
  if (S.vibration) p.push(`ground ${S.vibration} m`);
  if (S.sonar) p.push(`sonar ${S.sonar} m`);
  return p.join(' · ');
}

/* Share of its sight range a machine gets toward a target: 1 inside its field of view, PERIPHERAL
   outside. forward and to are horizontal-ish vectors {x, z}. */
export function coneFactor(S, forward, to) {
  if (S.fov >= 360) return 1;
  const lt = Math.hypot(to.x, to.z), lf = Math.hypot(forward.x, forward.z);
  if (lt < 1e-6 || lf < 1e-6) return 1;
  const cos = (forward.x * to.x + forward.z * to.z) / (lt * lf);
  return cos >= Math.cos((S.fov / 2) * Math.PI / 180) ? 1 : PERIPHERAL;
}

/* Awareness gained per second from feeling footfalls: 0 for a sneak, rising with speed, fading with distance. */
export function vibrationRate(S, d, speed, onGround) {
  if (!S.vibration || !onGround || d >= S.vibration || speed <= SNEAK_SPEED) return 0;
  return 1.6 * (1 - d / S.vibration) * Math.min(1, (speed - SNEAK_SPEED) / 3);
}

/* Awareness gained per second from a sonar return. */
export function sonarRate(S, d, wet) {
  if (!S.sonar || !wet || d >= S.sonar) return 0;
  return 3 * (1 - d / S.sonar);
}
