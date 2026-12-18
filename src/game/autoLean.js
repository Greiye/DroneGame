/* Auto lean: while you aim next to cover, the operator leans out past a corner or rises over a
   barricade, and settles back when you stop aiming. It only produces targets; human.js feeds them
   to the existing lean (Q/E, which always wins) and to the crouch pop-up. Probes are short
   horizontal rays from the eye a few times a second, through a probe function the caller passes in
   (unit tests pass a fake one):
     probe(ox, oy, oz, dx, dz, maxDist, normalOut) -> hit distance or -1 */
import { makeSpring, step, reset } from '../core/spring.js';

export const AUTO_LEAN = {
  ON: true, MAX_SPEED: 1.5,      // only while aiming and nearly still (m/s)
  PROBE_DIST: 1.2, SIDE_OFF: 0.55, FACING_DOT: -0.7, // wall within 1.2 m that you roughly face
  PROBE_EVERY: 0.1, HOLD_T: 0.35, // s
  POP_EYE: 1.45,                  // m: eye height popped up over a barricade (crouch 1.08, stand 1.62)
  POP_EXPOSED_AT: 0.5,            // popped up past this, you are hit and seen as standing
  SPRING: [3, 0.7, 0],
};

export function freshAutoLean() {
  return { t: 0, hold: 0, want: 0, wantPop: 0, lean: 0, pop: 0, n: { x: 0, y: 0, z: 0 }, s: makeSpring(...AUTO_LEAN.SPRING), sp: makeSpring(...AUTO_LEAN.SPRING) };
}

/* s: { on (aiming, slow, grounded, nothing else going on), x, z, feetY, eyeY, yaw, crouched,
        shoulder (-1 left / 1 right: the side to prefer when both are open) } */
export function autoLeanStep(A, dt, s, probe) {
  if (!AUTO_LEAN.ON || !s.on) { A.want = 0; A.wantPop = 0; A.hold = 0; A.t = 0; }
  else if ((A.t -= dt) <= 0) {
    A.t = AUTO_LEAN.PROBE_EVERY;
    const fx = -Math.sin(s.yaw), fz = -Math.cos(s.yaw), rx = -fz, rz = fx;
    const L = AUTO_LEAN.PROBE_DIST, o = AUTO_LEAN.SIDE_OFF;
    let want = 0, pop = 0;
    const d = probe(s.x, s.eyeY, s.z, fx, fz, L, A.n);
    if (d >= 0 && A.n.x * fx + A.n.z * fz < AUTO_LEAN.FACING_DOT) {
      if (s.crouched && probe(s.x, s.feetY + AUTO_LEAN.POP_EYE, s.z, fx, fz, L + 0.3, null) < 0) pop = 1;
      else {
        const rOpen = probe(s.x + rx * o, s.eyeY, s.z + rz * o, fx, fz, L + 0.3, null) < 0;
        const lOpen = probe(s.x - rx * o, s.eyeY, s.z - rz * o, fx, fz, L + 0.3, null) < 0;
        want = rOpen && lOpen ? (s.shoulder < 0 ? -1 : 1) : rOpen ? 1 : lOpen ? -1 : 0;
      }
    }
    if (want || pop) { A.want = want; A.wantPop = pop; A.hold = AUTO_LEAN.HOLD_T; }
    else if ((A.hold -= AUTO_LEAN.PROBE_EVERY) <= 0) { A.want = 0; A.wantPop = 0; }
  }
  A.lean = step(A.s, dt, A.want);
  A.pop = Math.max(0, Math.min(1, step(A.sp, dt, A.wantPop)));
  return A;
}

export function autoLeanReset(A) { A.want = A.wantPop = A.lean = A.pop = A.hold = A.t = 0; reset(A.s); reset(A.sp); }
