/* Bot parts catalogue and stat calculations. Units: kg, N, m, m/s, W. */

export const RHO_AIR = 1.225;
export const G = 9.81;
export const JOULES_PER_MAH = 2000; // game-scaled battery energy
export const TOOL_CAM_MASS = 0.06;  // optional FPV camera attachment per tool

export const SLOTS = [
  { id: 'controller', name: 'Controller' },
  { id: 'frame', name: 'Frame' },
  { id: 'battery', name: 'Battery' },
  { id: 'locomotion', name: 'Locomotion' },
  { id: 'camera', name: 'Camera' },
  { id: 'tools', name: 'Tools', multi: 2 },
];

export const PARTS = {
  controller: [
    { id: 'ctl-basic', name: 'Basic 2.4 GHz', mass: 0.05, range: 400, desc: 'Light radio. Signal fades past 400 m.' },
    { id: 'ctl-lr', name: 'Long Range 900 MHz', mass: 0.12, range: 1500, desc: 'Tall antenna, 1.5 km range.' },
  ],
  frame: [
    { id: 'frame-light', name: 'Light', mass: 0.45, hp: 60, armor: 0, ram: 0.8, scale: 1, handling: 1.15, float: 1.2, desc: 'Carbon plates. Fast and fragile.' },
    { id: 'frame-heavy', name: 'Heavy', mass: 1.4, hp: 160, armor: 0.35, ram: 1.7, scale: 1.15, handling: 0.8, float: 1.6, desc: 'Armoured steel. Rams hard, takes hits.' },
  ],
  battery: [
    { id: 'bat-10', name: '10 mAh', mass: 0.15, capacity: 10, desc: 'Small and light.' },
    { id: 'bat-20', name: '20 mAh', mass: 0.3, capacity: 20, desc: 'Twice the energy, twice the weight.' },
  ],
  locomotion: [
    { id: 'loco-quad', name: 'Quad Drone', type: 'quad', mass: 0.5, thrust: 85, cda: 0.045, propSpeed: 75, desc: '5" FPV power: ~7:1 thrust-to-weight on a light build.' },
    { id: 'loco-wheels', name: '4 Wheels', type: 'wheels', mass: 0.6, engine: 40, topSpeed: 30, cda: 0.1, desc: 'All-wheel drive. Works on land and underwater.' },
    { id: 'loco-boat', name: 'Boat Propeller', type: 'boat', mass: 0.4, thrust: 24, float: 3.6, desc: 'Hull + prop. Needs water.' },
    { id: 'loco-wing', name: 'Fixed Wing + Propeller', type: 'wing', mass: 0.45, thrust: 34, wingArea: 0.5, float: 0.6, desc: 'Fast and efficient. Must keep airspeed.' },
  ],
  camera: [
    { id: 'cam-analog', name: 'Analog FPV', mass: 0.02, analog: true, thermal: false, fov: 100, desc: 'Low latency, static at range.' },
    { id: 'cam-analog-th', name: 'Analog + Thermal', mass: 0.05, analog: true, thermal: true, fov: 100, desc: 'Analog feed with heat vision.' },
    { id: 'cam-digital', name: 'Digital HD', mass: 0.04, analog: false, thermal: false, fov: 90, desc: 'Clean picture, freezes when signal drops.' },
    { id: 'cam-digital-th', name: 'Digital + Thermal', mass: 0.07, analog: false, thermal: true, fov: 90, desc: 'HD feed with heat vision.' },
  ],
  tools: [
    { id: 'tool-target', name: 'Target Identifier', mass: 0.08, kind: 'target', special: true, desc: 'Special: marks enemies through walls, warns of incoming fire, locks on and gives aim assist.' },
    { id: 'tool-bomb', name: 'Undercarriage Cam + Bomb', mass: 0.5, kind: 'bomb', ammo: 3, desc: 'Down-looking camera and 3 drop bombs.' },
    { id: 'tool-pistol', name: 'Gun, Pistol', mass: 0.6, kind: 'gun', damage: 25, rate: 4, ammo: 15, reload: 1.5, recoil: 0.5, spread: 0.012, desc: 'Quick semi-auto, 15 rounds.' },
    { id: 'tool-revolver', name: 'Gun, Revolver', mass: 0.9, kind: 'gun', damage: 80, rate: 1.1, ammo: 6, reload: 2.5, recoil: 2.2, spread: 0.004, desc: 'Big hits, big recoil, 6 rounds.' },
    { id: 'tool-chainsaw', name: 'Chainsaw', mass: 1.0, kind: 'saw', dps: 140, desc: 'Hold to rev. Shreds on contact.' },
    { id: 'tool-rocket', name: 'Rocket Pod', mass: 0.8, kind: 'rocket', ammo: 4, damage: 220, radius: 6, recoil: 9, desc: '4 rockets. Huge blast — and the kick sends your drone reeling.' },
    { id: 'tool-emp', name: 'EMP Emitter', mass: 0.55, kind: 'emp', radius: 13, stun: 5, cooldown: 12, drain: 0.12, desc: 'Pulse stuns machines for 5 s and fries kamikaze drones. Costs 12% battery.' },
    { id: 'tool-lasso', name: 'Tether Lasso', mass: 0.35, kind: 'lasso', range: 30, desc: 'Rope a machine, drag it around, lift and drop it. Press again to release.' },
    { id: 'tool-c4', name: 'Adhered C4 Proximity Charge', mass: 0.5, kind: 'c4', radius: 9, damage: 400, trigger: 2.8, desc: 'Detonates near enemies. One use.' },
  ],
};

const byId = new Map(Object.values(PARTS).flat().map((p) => [p.id, p]));
export const part = (id) => byId.get(id);

export const PRESETS = [
  { id: 'preset-racer', name: 'Freestyle 5"', builtin: true, parts: { controller: 'ctl-basic', frame: 'frame-light', battery: 'bat-10', locomotion: 'loco-quad', camera: 'cam-analog', tools: [] } },
  { id: 'preset-bomber', name: 'Bomber Quad', builtin: true, parts: { controller: 'ctl-lr', frame: 'frame-light', battery: 'bat-20', locomotion: 'loco-quad', camera: 'cam-analog-th', tools: ['tool-bomb'] } },
  { id: 'preset-gunship', name: 'Gunship Quad', builtin: true, parts: { controller: 'ctl-basic', frame: 'frame-light', battery: 'bat-20', locomotion: 'loco-quad', camera: 'cam-digital-th', tools: ['tool-pistol'] } },
  { id: 'preset-spotter', name: 'Spotter (Target ID)', builtin: true, parts: { controller: 'ctl-lr', frame: 'frame-light', battery: 'bat-20', locomotion: 'loco-quad', camera: 'cam-digital-th', tools: ['tool-target', 'tool-pistol'] } },
  { id: 'preset-rammer', name: 'Heavy Rammer', builtin: true, parts: { controller: 'ctl-basic', frame: 'frame-heavy', battery: 'bat-10', locomotion: 'loco-quad', camera: 'cam-analog', tools: ['tool-chainsaw'] } },
  { id: 'preset-subtruck', name: 'Sub Truck', builtin: true, parts: { controller: 'ctl-lr', frame: 'frame-heavy', battery: 'bat-20', locomotion: 'loco-wheels', camera: 'cam-digital-th', tools: ['tool-revolver'] } },
  { id: 'preset-drift', name: 'Saw Buggy', builtin: true, parts: { controller: 'ctl-basic', frame: 'frame-light', battery: 'bat-10', locomotion: 'loco-wheels', camera: 'cam-analog', tools: ['tool-chainsaw'] } },
  { id: 'preset-boat', name: 'Patrol Boat', builtin: true, parts: { controller: 'ctl-basic', frame: 'frame-light', battery: 'bat-20', locomotion: 'loco-boat', camera: 'cam-digital', tools: ['tool-pistol'] } },
  { id: 'preset-kamikaze', name: 'Kamikaze Wing', builtin: true, parts: { controller: 'ctl-lr', frame: 'frame-light', battery: 'bat-10', locomotion: 'loco-wing', camera: 'cam-analog-th', tools: ['tool-c4'] } },
];

export function resolve(design) {
  const p = design.parts;
  return {
    controller: part(p.controller) || PARTS.controller[0],
    frame: part(p.frame) || PARTS.frame[0],
    battery: part(p.battery) || PARTS.battery[0],
    loco: part(p.locomotion) || PARTS.locomotion[0],
    camera: part(p.camera) || PARTS.camera[0],
    tools: (p.tools || []).map(part).filter(Boolean).slice(0, 2),
  };
}

export const motorPower = (thrustN) => 0.55 * Math.pow(Math.abs(thrustN), 1.5) + 2;
export const hoverPower = (weightN) => motorPower(weightN);

export function computeStats(design) {
  const r = resolve(design);
  const all = [r.controller, r.frame, r.battery, r.loco, r.camera, ...r.tools];
  const toolCams = (design.parts.toolCams || []).filter((id) => r.tools.some((t) => t.id === id));
  const mass = all.reduce((s, x) => s + x.mass, 0) + toolCams.length * TOOL_CAM_MASS;
  const W = mass * G;
  const energy = r.battery.capacity * JOULES_PER_MAH;
  const handling = Math.max(0.3, Math.min(1.6, (1.7 - mass / 3.2) * r.frame.handling));
  const floatMass = r.frame.float + (r.loco.float || 0);
  const out = {
    mass, handling, hp: r.frame.hp, armor: r.frame.armor, ram: mass * r.frame.ram,
    range: r.controller.range, energy, floats: floatMass >= mass, warnings: [], toolCams,
  };
  const t = r.loco.type;
  if (t === 'quad') {
    out.twr = r.loco.thrust / W;
    // Full-throttle level flight: horizontal thrust component balances drag.
    const T = r.loco.thrust, horiz = out.twr > 1 ? Math.sqrt(Math.max(0, T * T - W * W)) : 0;
    out.topSpeed = Math.sqrt(horiz / (0.5 * RHO_AIR * r.loco.cda * r.frame.scale));
    out.endurance = energy / hoverPower(W) / 60;
    if (out.twr < 1.05) out.warnings.push('Too heavy to take off — lighten the build.');
    else if (out.twr < 1.5) out.warnings.push('Low thrust-to-weight: sluggish climbs.');
  } else if (t === 'wheels') {
    out.topSpeed = r.loco.topSpeed * Math.min(1, 1.6 / Math.sqrt(mass));
    out.endurance = energy / (r.loco.engine * 0.12 * out.topSpeed * 0.5 + 3) / 60;
    out.accel = r.loco.engine / mass;
    if (!out.floats) out.notes = 'Sinks and drives along the bottom underwater.';
  } else if (t === 'boat') {
    out.topSpeed = Math.sqrt(r.loco.thrust / (mass * 0.12)) * 2.2;
    out.endurance = energy / (r.loco.thrust * 2.5 + 3) / 60;
    if (!out.floats) out.warnings.push('Overloaded hull — it will sink (works as a submarine).');
  } else if (t === 'wing') {
    out.twr = r.loco.thrust / W;
    out.stallSpeed = Math.sqrt((2 * W) / (RHO_AIR * r.loco.wingArea * 1.2));
    out.topSpeed = Math.sqrt(r.loco.thrust / (0.5 * RHO_AIR * r.loco.wingArea * 0.035));
    out.endurance = energy / (r.loco.thrust * 0.6 * 3 + 3) / 60;
    if (out.stallSpeed > 13) out.warnings.push('High stall speed — hard to keep airborne.');
  }
  if (r.tools.some((x) => x.kind === 'bomb') && t !== 'quad' && t !== 'wing') out.warnings.push('Bombs work best from the air.');
  if (r.tools.length === 0) out.warnings.push('No tools: you can still ram enemies.');
  if (!r.tools.some((x) => x.kind === 'target')) out.notes = (out.notes ? out.notes + ' ' : '') + 'No Target Identifier: enemies are not marked.';
  return out;
}

export function newDesignId() {
  return 'd-' + Math.random().toString(36).slice(2, 9);
}
