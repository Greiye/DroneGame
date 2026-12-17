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
  { id: 'locomotion2', name: 'Transform into (optional)', optional: true },
  { id: 'camera', name: 'Camera' },
  { id: 'tools', name: 'Tools', multi: 2 },
];

export const PARTS = {
  controller: [
    { id: 'ctl-basic', name: 'Basic 2.4 GHz', mass: 0.05, range: 400, desc: 'Light radio. Signal fades past 400 m.' },
    { id: 'ctl-lr', name: 'Long Range 900 MHz', mass: 0.12, range: 1500, desc: 'Tall antenna, 1.5 km range.' },
    { id: 'ctl-lantern', name: 'Lantern-link', mass: 0.07, range: 250, lanternLink: true, desc: 'Short reach on its own, but hops through up to 4 Signal-Lanterns (each relays 220 m).' },
    { id: 'ctl-fibre', name: 'Fibre Spool', mass: 0.25, range: 350, fibre: true, desc: 'Glass thread to the operator: no static, no Witch-static, cannot be hacked. 350 m and not a step further — and the thread leaves a trail machines can follow.' },
  ],
  frame: [
    { id: 'frame-light', name: 'Light', mass: 0.45, hp: 60, armor: 0, ram: 0.8, scale: 1, handling: 1.15, float: 1.2, desc: 'Carbon plates. Fast and fragile.' },
    { id: 'frame-cold', name: 'Cold Frame', mass: 0.5, hp: 45, armor: 0, ram: 0.7, scale: 1, handling: 1.1, float: 1.1, heat: 0.12, cold: true, desc: 'Insulated, heat-sunk shell: barely shows on thermal and machines notice it late. Fragile.' },
    { id: 'frame-sealed', name: 'Sealed Hull', mass: 0.9, hp: 90, armor: 0.15, ram: 1.2, scale: 1.05, handling: 0.95, float: 0.8, sealed: true, desc: 'Gasketed and potted: survives diving. Unsealed flyers drown underwater.' },
    { id: 'frame-barge', name: 'Raft Hull', mass: 4.5, hp: 220, armor: 0.25, ram: 1.4, scale: 2.6, handling: 0.6, float: 14, barge: true, desc: 'A raft-sized hull. With a boat propeller the Falconer can stand on its deck and ride it while piloting. Slow; water only.' },
    { id: 'frame-heavy', name: 'Heavy', mass: 1.4, hp: 160, armor: 0.35, ram: 1.7, scale: 1.15, handling: 0.8, float: 1.6, desc: 'Armoured steel. Rams hard, takes hits.' },
  ],
  battery: [
    { id: 'bat-10', name: '10 mAh', mass: 0.15, capacity: 10, desc: 'Small and light.' },
    { id: 'bat-20', name: '20 mAh', mass: 0.3, capacity: 20, desc: 'Twice the energy, twice the weight.' },
  ],
  locomotion: [
    { id: 'loco-sparrow', name: 'Iron Sparrow · six ducted fans', type: 'quad', shape: 'sparrow', mass: 0.58, thrust: 98, cda: 0.026, propSpeed: 75, desc: 'The Falconers\' own: six shrouded fans on a steel bird frame. Guarded props, steady hover, ~7:1 thrust.' },
    { id: 'loco-quad', name: 'Kestrel · open quad', type: 'quad', mass: 0.5, thrust: 85, cda: 0.021, propSpeed: 75, desc: '5" FPV power: ~7:1 thrust-to-weight on a light build.' },
    { id: 'loco-wheels', name: 'Cart · 4 wheels', type: 'wheels', mass: 0.6, engine: 40, topSpeed: 30, cda: 0.1, desc: 'All-wheel drive. Works on land and underwater.' },
    { id: 'loco-boat', name: 'Skiff · boat propeller', type: 'boat', mass: 0.4, thrust: 24, float: 3.6, desc: 'Hull + prop. Needs water.' },
    { id: 'loco-wing', name: 'Swift · fixed wing', type: 'wing', mass: 0.45, thrust: 34, wingArea: 0.5, float: 0.6, desc: 'Fast and efficient. Must keep airspeed.' },
    // Surface movers (one shared ride-height controller, see locos.js). speed m/s, turn rad/s, power W.
    { id: 'loco-treads', name: 'Sumpter · tank treads', type: 'treads', ground: true, mass: 0.95, speed: 7, turn: 2.2, accel: 8, ride: 0.17, stiff: 90, power: 28, parts: 2, desc: 'Slow, sure-footed, turns on the spot. Shrugs off rough ground.' },
    { id: 'loco-moto', name: 'Courser · two wheels', type: 'moto', ground: true, mass: 0.5, speed: 28, turn: 2.4, speedTurn: true, accel: 14, grip: 0.7, ride: 0.24, power: 30, parts: 2, desc: 'Two wheels, leans into corners. Very fast on streets.' },
    { id: 'loco-biped', name: 'Hollow Man · two legs', type: 'biped', ground: true, mass: 0.75, speed: 4.5, turn: 2.6, accel: 9, ride: 0.55, jump: 4.5, power: 22, parts: 2, desc: 'Walks, steps over clutter, jumps (action).' },
    { id: 'loco-quadruped', name: 'Brachet · four legs', type: 'quadruped', ground: true, mass: 0.8, speed: 10, turn: 2.8, accel: 12, ride: 0.42, jump: 5.5, power: 26, parts: 4, desc: 'Gallops and leaps (action). Agile over rough terrain.' },
    { id: 'loco-spider', name: 'Weaver · eight legs', type: 'spider', ground: true, wall: true, mass: 0.7, speed: 4.5, turn: 3.2, accel: 10, ride: 0.2, power: 24, parts: 8, desc: 'Crawls up walls and across ceilings: walk into a wall to climb it.' },
    { id: 'loco-scorpion', name: 'Manticore · scorpion', type: 'scorpion', ground: true, mass: 0.85, speed: 5, turn: 3, accel: 10, ride: 0.2, sting: 70, power: 24, parts: 8, desc: 'Eight legs and a stinger: action stabs whatever is in front.' },
    { id: 'loco-centipede', name: 'Hundredfoot · centipede', type: 'centipede', ground: true, wall: true, mass: 0.75, speed: 5.5, turn: 2.6, accel: 9, ride: 0.11, power: 22, parts: 8, desc: 'Long, low and creepy. Climbs walls, slips under gaps.' },
    { id: 'loco-sub', name: 'Sub Thrusters', type: 'sub', sealed: true, mass: 0.55, thrust: 26, parts: 2, desc: 'True submarine: ballast holds depth. Space rises, C/Ctrl dives (pad: A or D-pad up rises, D-pad down dives). Useless on land.' },
    { id: 'loco-cable', name: 'Cable-crawler', type: 'cable', ground: true, wall: true, wallSpeed: 1, quiet: true, mass: 0.45, speed: 9, turn: 2.8, accel: 12, ride: 0.1, power: 18, parts: 8, desc: 'Gripper feet for cables, pipes and walls: full speed up a wall, almost silent.' },
    { id: 'loco-avian', name: 'Raven · flapping wings', type: 'avian', air: true, mass: 0.4, thrust: 30, wingArea: 0.45, float: 0.5, parts: 2, desc: 'Flapping wings: quiet, glides, weaker than props.' },
    { id: 'loco-hover', name: 'Wherry · hover skirt', type: 'hover', ground: true, hover: true, mass: 0.6, speed: 18, turn: 2, accel: 8, grip: 0.12, ride: 0.32, stiff: 40, power: 34, float: 3, parts: 1, desc: 'Floats on an air cushion over land and water. Drifts like ice.' },
    { id: 'loco-ball', name: 'Bowl · rolling ball', type: 'ball', ground: true, mass: 0.55, speed: 12, turn: 3.4, accel: 10, grip: 0.8, ride: 0.26, reverse: 0.8, power: 16, parts: 1, desc: 'A drive pod inside a rolling shell. Efficient and hard to tip over.' },
    { id: 'loco-snake', name: 'Adder · snake', type: 'snake', ground: true, swim: true, mass: 0.6, speed: 4.5, turn: 2.8, accel: 7, ride: 0.06, reverse: 0.3, power: 14, float: 1, parts: 1, desc: 'Slithers through grass and swims. Tiny profile, very quiet.' },
    { id: 'loco-hopper', name: 'Jack · pogo hopper', type: 'hopper', ground: true, mass: 0.5, speed: 7, turn: 3, accel: 6, ride: 0.42, hop: 4.2, jump: 7, power: 18, parts: 1, desc: 'Bounds along in hops; action is a big leap onto rooftops.' },
  ],
  camera: [
    { id: 'cam-analog', name: 'Analog FPV', mass: 0.02, analog: true, thermal: false, fov: 100, desc: 'Low latency, static at range.' },
    { id: 'cam-analog-th', name: 'Analog + Thermal', mass: 0.05, analog: true, thermal: true, fov: 100, desc: 'Analog feed with thermal.' },
    { id: 'cam-digital', name: 'Digital HD', mass: 0.04, analog: false, thermal: false, fov: 90, desc: 'Clean picture, freezes when signal drops.' },
    { id: 'cam-digital-th', name: 'Digital + Thermal', mass: 0.07, analog: false, thermal: true, fov: 90, desc: 'HD feed with thermal.' },
    { id: 'cam-sonar', name: 'Sonar', mass: 0.08, analog: false, thermal: false, fov: 90, sonar: true, desc: 'Clear picture underwater and in murk; pings reveal machines within 60 m.' },
    { id: 'cam-periscope', name: 'Periscope Stalk', mass: 0.06, analog: true, thermal: false, fov: 95, periscope: true, desc: 'Camera on a 0.9 m stalk: peek over cover or out of the water while the body stays hidden.' },
  ],
  tools: [
    { id: 'tool-target', name: 'Target Identifier', mass: 0.08, kind: 'target', special: true, desc: 'Special: marks enemies through walls, warns of incoming fire, locks on and gives aim assist.' },
    { id: 'tool-bomb', name: 'Undercarriage Cam + Bomb', mass: 0.5, kind: 'bomb', ammo: 3, desc: 'Down-looking camera and 3 drop bombs.' },
    // The Sparrow's crossbows (ids kept from the old guns so saved designs still load).
    { id: 'tool-pistol', name: 'Crossbow, Repeater', mass: 0.6, kind: 'gun', feed: 'box', damage: 25, rate: 4, ammo: 15, reload: 1.5, recoil: 0.5, spread: 0.012, desc: 'Quick repeating crossbow: 15-bolt box magazine.' },
    { id: 'tool-revolver', name: 'Crossbow, Heavy', mass: 0.9, kind: 'gun', feed: 'drum', damage: 80, rate: 1.1, ammo: 6, reload: 2.5, recoil: 2.2, spread: 0.004, desc: 'Heavy prod, big bolts, big kick: 6-bolt drum.' },
    { id: 'tool-chainsaw', name: 'Chainsaw', mass: 1.0, kind: 'saw', dps: 140, desc: 'Hold to rev. Shreds on contact.' },
    { id: 'tool-rocket', name: 'Rocket Pod', mass: 0.8, kind: 'rocket', ammo: 4, damage: 220, radius: 6, recoil: 9, desc: '4 rockets. Huge blast — and the kick sends your Sparrow reeling.' },
    { id: 'tool-emp', name: 'EMP Emitter', mass: 0.55, kind: 'emp', radius: 13, stun: 5, cooldown: 12, drain: 0.12, desc: 'Pulse stuns machines for 5 s and fries Hornets. Costs 12% battery.' },
    { id: 'tool-lasso', name: 'Tether Lasso', mass: 0.35, kind: 'lasso', range: 30, desc: 'Rope a machine, drag it around, lift and drop it. Press again to release.' },
    { id: 'tool-lantern', name: 'Lantern Dropper', mass: 0.4, kind: 'lantern', ammo: 2, desc: 'Sets down a Signal-Lantern relay (Lantern-link controllers hop through it). 2 per sortie.' },
    { id: 'tool-physick', name: 'Physick Drop', mass: 0.3, kind: 'physick', ammo: 2, desc: 'Drops a physick kit for whoever is below. 2 per sortie.' },
    { id: 'tool-grapple', name: 'Grapple Claw', mass: 0.35, kind: 'grapple', range: 3, desc: 'Grab loot or a body within 3 m and carry or drag it. Press again to let go.' },
    { id: 'tool-c4', name: 'Adhered C4 Proximity Charge', mass: 0.5, kind: 'c4', radius: 9, damage: 400, trigger: 2.8, desc: 'Detonates near enemies. One use.' },
  ],
};

const byId = new Map(Object.values(PARTS).flat().map((p) => [p.id, p]));
export const part = (id) => byId.get(id);

export const PRESETS = [
  { id: 'preset-racer', name: 'Iron Sparrow', builtin: true, parts: { controller: 'ctl-basic', frame: 'frame-light', battery: 'bat-10', locomotion: 'loco-sparrow', camera: 'cam-analog', tools: [] } },
  { id: 'preset-bomber', name: 'Bomber Quad', builtin: true, parts: { controller: 'ctl-lr', frame: 'frame-light', battery: 'bat-20', locomotion: 'loco-quad', camera: 'cam-analog-th', tools: ['tool-bomb'] } },
  { id: 'preset-gunship', name: 'Bolt-ship Quad', builtin: true, parts: { controller: 'ctl-basic', frame: 'frame-light', battery: 'bat-20', locomotion: 'loco-quad', camera: 'cam-digital-th', tools: ['tool-pistol'] } },
  { id: 'preset-spotter', name: 'Spotter (Target ID)', builtin: true, parts: { controller: 'ctl-lr', frame: 'frame-light', battery: 'bat-20', locomotion: 'loco-quad', camera: 'cam-digital-th', tools: ['tool-target', 'tool-pistol'] } },
  { id: 'preset-rammer', name: 'Heavy Rammer', builtin: true, parts: { controller: 'ctl-basic', frame: 'frame-heavy', battery: 'bat-10', locomotion: 'loco-quad', camera: 'cam-analog', tools: ['tool-chainsaw'] } },
  { id: 'preset-subtruck', name: 'Sub Truck', builtin: true, parts: { controller: 'ctl-lr', frame: 'frame-heavy', battery: 'bat-20', locomotion: 'loco-wheels', camera: 'cam-digital-th', tools: ['tool-revolver'] } },
  { id: 'preset-drift', name: 'Saw Buggy', builtin: true, parts: { controller: 'ctl-basic', frame: 'frame-light', battery: 'bat-10', locomotion: 'loco-wheels', camera: 'cam-analog', tools: ['tool-chainsaw'] } },
  { id: 'preset-barge', name: 'Raft Barge', builtin: true, parts: { controller: 'ctl-basic', frame: 'frame-barge', battery: 'bat-20', locomotion: 'loco-boat', camera: 'cam-digital', tools: [] } },
  { id: 'preset-boat', name: 'Patrol Boat', builtin: true, parts: { controller: 'ctl-basic', frame: 'frame-light', battery: 'bat-20', locomotion: 'loco-boat', camera: 'cam-digital', tools: ['tool-pistol'] } },
  { id: 'preset-spider', name: 'Wall Weaver', builtin: true, parts: { controller: 'ctl-lr', frame: 'frame-light', battery: 'bat-20', locomotion: 'loco-spider', camera: 'cam-analog-th', tools: ['tool-target', 'tool-c4'] } },
  { id: 'preset-scorpion', name: 'Manticore', builtin: true, parts: { controller: 'ctl-basic', frame: 'frame-heavy', battery: 'bat-20', locomotion: 'loco-scorpion', camera: 'cam-digital-th', tools: ['tool-pistol'] } },
  { id: 'preset-moto', name: 'Moto Raider', builtin: true, parts: { controller: 'ctl-lr', frame: 'frame-light', battery: 'bat-10', locomotion: 'loco-moto', camera: 'cam-analog', tools: ['tool-pistol'] } },
  { id: 'preset-tank', name: 'Mini Tank', builtin: true, parts: { controller: 'ctl-basic', frame: 'frame-heavy', battery: 'bat-20', locomotion: 'loco-treads', camera: 'cam-digital', tools: ['tool-rocket'] } },
  { id: 'preset-transformer', name: 'Quad ⇄ Spider', builtin: true, parts: { controller: 'ctl-lr', frame: 'frame-light', battery: 'bat-20', locomotion: 'loco-quad', locomotion2: 'loco-spider', camera: 'cam-analog-th', tools: ['tool-target'] } },
  { id: 'preset-kamikaze', name: 'Kamikaze Wing', builtin: true, parts: { controller: 'ctl-lr', frame: 'frame-light', battery: 'bat-10', locomotion: 'loco-wing', camera: 'cam-analog-th', tools: ['tool-c4'] } },
];

export function resolve(design, opts = {}) {
  const p = design.parts;
  const loco2 = p.locomotion2 && p.locomotion2 !== p.locomotion ? part(p.locomotion2) : null;
  return {
    loco2,
    locoActive: opts.loco ? part(opts.loco) : null,
    controller: part(p.controller) || PARTS.controller[0],
    frame: part(p.frame) || PARTS.frame[0],
    battery: part(p.battery) || PARTS.battery[0],
    get loco() { return this.locoActive || part(p.locomotion) || PARTS.locomotion[0]; },
    camera: part(p.camera) || PARTS.camera[0],
    tools: (p.tools || []).map(part).filter(Boolean).slice(0, 2),
  };
}

export const motorPower = (thrustN) => 0.55 * Math.pow(Math.abs(thrustN), 1.5) + 2;
export const hoverPower = (weightN) => motorPower(weightN);

export const AIR_TYPES = new Set(['quad', 'wing', 'avian']);
export const TRANSFORM_MASS = 0.15;
export const TRANSFORM_ENDURANCE = 0.82; // extra joints and actuators: more weight, more breakpoints

export function computeStats(design, activeLoco) {
  const r = resolve(design, { loco: activeLoco });
  const all = [r.controller, r.frame, r.battery, part(design.parts.locomotion) || PARTS.locomotion[0], r.camera, ...r.tools];
  if (r.loco2) all.push(r.loco2, { mass: TRANSFORM_MASS });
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
  } else if (t === 'sub') {
    out.topSpeed = Math.sqrt(r.loco.thrust / (mass * 0.12)) * 1.8;
    out.endurance = energy / (r.loco.thrust * 2.2 + 4) / 60;
    out.notes = 'Holds depth on ballast. Space rises, C dives (pad: D-pad up/down).';
  } else if (t === 'avian') {
    out.twr = r.loco.thrust / W;
    out.topSpeed = 18 * Math.min(1.2, out.twr / 2);
    out.endurance = energy / (0.5 * Math.pow(W, 1.45) + 3) / 60;
    if (out.twr < 1.1) out.warnings.push('Wings too weak for this weight.');
  } else if (r.loco.ground) {
    out.speedK = Math.min(1.15, 1.5 / Math.sqrt(Math.max(0.5, mass)));
    out.topSpeed = r.loco.speed * out.speedK;
    out.accel = r.loco.accel;
    out.endurance = energy / ((r.loco.power || 20) * 0.6 + 3) / 60;
    if (r.loco.wall) out.notes = 'Climbs walls.';
  }
  out.speedK ??= 1;
  out.sealed = !!(r.frame.sealed || r.loco.sealed);
  if (r.controller.fibre) out.notes = (out.notes ? out.notes + ' ' : '') + `Fibre: hard ${r.controller.range} m leash.`;
  if (r.camera.periscope && t === 'wing') out.warnings.push('A periscope on a wing is all drag.');
  if (r.loco2) {
    out.endurance *= TRANSFORM_ENDURANCE;
    out.energy *= TRANSFORM_ENDURANCE;
    out.transform = r.loco2.name;
    out.notes = (out.notes ? out.notes + ' ' : '') + `Transforms into ${r.loco2.name} (−${Math.round((1 - TRANSFORM_ENDURANCE) * 100)}% endurance).`;
  }
  if (r.tools.some((x) => x.kind === 'bomb') && !AIR_TYPES.has(t)) out.warnings.push('Bombs work best from the air.');
  if (r.tools.length === 0) out.warnings.push('No tools: you can still ram enemies.');
  if (!r.tools.some((x) => x.kind === 'target')) out.notes = (out.notes ? out.notes + ' ' : '') + 'No Target Identifier: enemies are not marked.';
  return out;
}

export function newDesignId() {
  return 'd-' + Math.random().toString(36).slice(2, 9);
}

// Saved designs (presets + the player's own). Lives here, not in the Builder UI module,
// so the menu/game can list designs without loading the builder chunk.
export function loadDesigns() {
  let custom = [];
  try { custom = JSON.parse(localStorage.getItem('skydrone.designs')) || []; } catch (e) { custom = []; }
  return [...PRESETS, ...custom.filter((d) => d && d.parts)];
}
