/* Velocity-gated locomotion states for the operator: Idle, Start, Move, Stop, Pivot and two
   landings. Pure logic (no THREE), stepped once a frame after the character controller moves, so
   unit tests can drive it with scripted velocity traces. It writes:
     state / t       the current state and how long it has run
     w[]             per-state blend weights that ease in over BLEND_T (poses never snap)
     speedK          target-speed multiplier (a stumble slows you)
     brake           true while pivoting: shed speed instead of pushing toward the new direction
   bodyFeel.js turns the weights into lean and dip; human.js reads speedK and brake. */

export const GAIT = {
  AFFECTS_MOVE: true,      // false = visuals only (no pivot brake, no stumble slowdown)
  BLEND_T: 0.15,           // s to 95% into a state
  IDLE_SPEED: 0.35,        // m/s, below = Idle
  INPUT_ON: 0.2, INPUT_OFF: 0.15, // stick/keys hysteresis
  START_MAX_T: 0.25, START_DONE_K: 0.6, // Start ends at 60% of the target speed
  STOP_MIN_SPEED: 1.5, STOP_MAX_T: 0.3,
  PIVOT_DOT: -0.5,         // input direction vs velocity direction
  PIVOT_MIN_SPEED: 4.0,    // m/s
  PIVOT_T: 0.18, PIVOT_DECEL: 28, PIVOT_COOLDOWN: 0.35,
  LAND_MIN_VY: 3.0,        // m/s, matches the landing threshold in human.js
  STUMBLE_VY: 7.5,         // m/s, about a 2.9 m drop; a flat jump lands near 5.6
  LAND_LIGHT_T: 0.12, STUMBLE_T: 0.45, STUMBLE_SPEED_K: 0.55,
};

export const IDLE = 0, START = 1, MOVE = 2, STOP = 3, PIVOT = 4, LAND_LIGHT = 5, STUMBLE = 6;
export const STATE_NAMES = ['Idle', 'Start', 'Move', 'Stop', 'Pivot', 'Land_Light', 'Land_Stumble'];

export function freshGait() {
  return { state: IDLE, t: 0, cd: 0, stumbleT: GAIT.STUMBLE_T, w: [1, 0, 0, 0, 0, 0, 0], speedK: 1, brake: false };
}

function enter(G, s) { G.state = s; G.t = 0; }

// Where a finished transient (landing, pivot) hands back to.
function settle(G, inMag, speed, target) {
  if (inMag >= GAIT.INPUT_ON) enter(G, speed >= GAIT.START_DONE_K * target ? MOVE : START);
  else enter(G, speed > GAIT.STOP_MIN_SPEED ? STOP : IDLE);
}

/* s: { inMag (0..1), inX, inZ (world input direction, any length), vx, vz (measured m/s),
        target (m/s the input is asking for), grounded, land (touchdown impact m/s, 0 if none),
        stumbleK (1 normal, 0.5 with spring-shanks) } */
export function gaitStep(G, dt, s) {
  if (!(dt > 0)) return G;
  G.t += dt; G.cd = Math.max(0, G.cd - dt);
  const speed = Math.hypot(s.vx, s.vz), inMag = s.inMag || 0, target = Math.max(0.5, s.target || 0);

  if (s.land >= GAIT.LAND_MIN_VY) {
    if (s.land >= GAIT.STUMBLE_VY) { enter(G, STUMBLE); G.stumbleT = GAIT.STUMBLE_T * (s.stumbleK ?? 1); }
    else if (G.state !== STUMBLE) enter(G, LAND_LIGHT);
  }

  switch (G.state) {
    case STUMBLE: if (G.t >= G.stumbleT) settle(G, inMag, speed, target); break;
    case LAND_LIGHT: if (G.t >= GAIT.LAND_LIGHT_T) settle(G, inMag, speed, target); break;
    case PIVOT: if (G.t >= GAIT.PIVOT_T || speed < GAIT.IDLE_SPEED) { G.cd = GAIT.PIVOT_COOLDOWN; enter(G, inMag >= GAIT.INPUT_ON ? START : IDLE); } break;
    case IDLE: if (inMag >= GAIT.INPUT_ON) enter(G, START); break;
    case START:
      if (inMag < GAIT.INPUT_OFF) enter(G, speed > GAIT.STOP_MIN_SPEED ? STOP : IDLE);
      else if (speed >= GAIT.START_DONE_K * target || G.t >= GAIT.START_MAX_T) enter(G, MOVE);
      break;
    case MOVE: if (inMag < GAIT.INPUT_OFF) enter(G, speed > GAIT.STOP_MIN_SPEED ? STOP : IDLE); break;
    case STOP:
      if (inMag >= GAIT.INPUT_ON) enter(G, speed >= GAIT.START_DONE_K * target ? MOVE : START);
      else if (speed < GAIT.IDLE_SPEED || G.t >= GAIT.STOP_MAX_T) enter(G, IDLE);
      break;
  }

  // Pivot: input sharply against the way you are already moving fast.
  if (s.grounded && G.cd <= 0 && (G.state === START || G.state === MOVE || G.state === STOP) && speed > GAIT.PIVOT_MIN_SPEED && inMag >= GAIT.INPUT_ON) {
    const il = Math.hypot(s.inX, s.inZ);
    if (il > 1e-6 && (s.inX * s.vx + s.inZ * s.vz) / (il * speed) < GAIT.PIVOT_DOT) enter(G, PIVOT);
  }

  const a = 1 - Math.exp((-dt * 3) / GAIT.BLEND_T);
  for (let i = 0; i < G.w.length; i++) G.w[i] += ((i === G.state ? 1 : 0) - G.w[i]) * a;
  G.speedK = 1 - G.w[STUMBLE] * (1 - GAIT.STUMBLE_SPEED_K);
  G.brake = G.state === PIVOT;
  return G;
}
