import './styles.css';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { initPhysics, createWorld, phys, raycast } from './core/physics.js';
import { Input } from './core/input.js';
import { Feed, Thermal } from './core/effects.js';
import { initAudio, sfx, motorSound, silenceMotor } from './core/audio.js';
import { createArena } from './world/arena.js';
import { Bot, UP, FLIGHT_MODES } from './bots/bot.js';
import { resolve, computeStats } from './bots/parts.js';
import { Combat } from './game/combat.js';
import { Human, AURA_RADIUS, partAt } from './game/human.js';
import { Mission, generateMission } from './game/missions.js';
import { Enemies, ENEMY_TYPES, ENEMY_WEAPONS } from './enemies/enemies.js';
import { createTransport, randomRoomCode } from './net/transport.js';
import { Session } from './net/session.js';
import { Builder, loadDesigns } from './ui/builder.js';
import { CoverMap } from './ai/cover.js';
import { Hud } from './ui/hud.js';

const $ = (s) => document.querySelector(s);
const FIXED = 1 / 60;
const DEG = Math.PI / 180;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const REBUILD_TIME = 10;

const store = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } },
};
let settings = {};
try { settings = JSON.parse(store.get('skydrone.settings')) || {}; } catch (e) { settings = {}; }
const saveSettings = () => store.set('skydrone.settings', JSON.stringify(settings));

// ---------- renderer ----------
const canvas = $('#view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
const BASE_PR = Math.min(1.75, devicePixelRatio);
renderer.setPixelRatio(BASE_PR);
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = settings.shadows !== false;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
const camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.03, 4000);
scene.add(camera); // the operator's view model and flashlight hang off the camera
const pipCam = new THREE.PerspectiveCamera(60, 4 / 3, 0.05, 600);
const feed = new Feed(renderer, scene, camera);
feed.setSize(innerWidth, innerHeight, renderer.getPixelRatio());
function applySize() {
  renderer.setSize(innerWidth, innerHeight);
  feed.setSize(innerWidth, innerHeight, renderer.getPixelRatio());
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', applySize);
// Dynamic resolution: drop the render scale when the frame rate sags (e.g. zoomed in on a busy
// city block while aiming down sights) and restore it when there is headroom again.
const dynRes = { t: 0, pr: BASE_PR };
function updateDynamicResolution(dt) {
  if ((dynRes.t += dt) < 1.5) return;
  dynRes.t = 0;
  let pr = dynRes.pr;
  if (fpsAvg < 50) pr = Math.max(BASE_PR * 0.55, pr - 0.15);
  else if (fpsAvg > 59 && pr < BASE_PR) pr = Math.min(BASE_PR, pr + 0.05);
  if (Math.abs(pr - dynRes.pr) < 0.01) return;
  dynRes.pr = pr;
  renderer.setPixelRatio(pr);
  applySize();
}

const input = new Input();
input.bindCanvas(canvas);
input.bindStick($('#stick-l'), 'l');
input.bindStick($('#stick-r'), 'r');
for (const [id, a] of [['#btn-fire1', 'fire1'], ['#btn-fire2', 'fire2'], ['#btn-action', 'action'], ['#btn-jump', 'jump'], ['#btn-boost', 'boost']]) input.bindButton($(id), a);
// Touch fire buttons also drive the operator's actions.
$('#btn-fire1').addEventListener('pointerdown', () => input.touch.held.add('fire'));
$('#btn-fire1').addEventListener('pointerup', () => input.touch.held.delete('fire'));
$('#btn-fire2').addEventListener('pointerdown', () => input.touch.held.add('grenade'));
$('#btn-fire2').addEventListener('pointerup', () => input.touch.held.delete('grenade'));
if (matchMedia('(pointer: coarse)').matches) document.body.classList.add('touch');
addEventListener('touchstart', () => document.body.classList.add('touch'), { once: true, passive: true });

const hud = new Hud();
const builder = new Builder();

// ---------- game state ----------
const game = {
  scene, camera, renderer, input, hud,
  thermal: new Thermal(),
  combat: null, enemies: null, world: null, bot: null, human: null, net: null, mission: null,
  selfId: 'local',
  pilotName: settings.pilot || 'Pilot',
  design: null,
  worldConfig: { kind: 'arena' },
  missionCfg: null,
  enemyCfg: null,
  friendlyFire: false,
  scores: new Map(),
  controlMode: 'human',
  droneState: 'ready',
  rebuildT: 0,
  camMode: settings.cam || 'fpv',
  thirdPerson: false,
  gimbal: 0,
  heatOn: false,
  blackHot: !!settings.blackHot,
  staticOn: settings.static !== false,
  flightMode: settings.flightMode || 'beginner',
  rangeScale: 1,
  agl: null,
  running: false,
  paused: false,
  stats: { kills: 0, operatorDowns: 0, dronesLost: 0, start: 0 },
  lastPos: new THREE.Vector3(),

  ownerOf: (c) => (c ? phys.owners.get(c.handle) : null),
  getFocus: () => (game.controlMode === 'drone' && game.bot ? game.bot.pos : game.human ? game.human.pos : game.lastPos),
  toast: (m, ms) => hud.toast(m, ms),
  operatorPos: () => (game.human?.alive ? game.human.pos : game.world.home),

  supplyPoints() {
    const pts = [];
    if (game.human?.alive) pts.push({ pos: game.human.center, r: AURA_RADIUS + 0.5 });
    for (const h of game.net?.humans.values() || []) if (h.alive) pts.push({ pos: h.center, r: AURA_RADIUS + 0.5 });
    return pts;
  },

  // Everything the machines can shoot at.
  targets() {
    const T = [];
    if (game.human?.alive) T.push({ id: game.selfId, kind: 'human', local: true, alive: true, pos: game.human.center, vel: game.human.vel });
    if (game.bot?.alive) T.push({ id: game.selfId, kind: 'bot', local: true, alive: true, pos: game.bot.pos.clone(), vel: game.bot.preVel });
    for (const [id, h] of game.net?.humans || []) if (h.alive) T.push({ id, kind: 'human', local: false, alive: true, pos: h.center, vel: h.vel });
    for (const [id, r] of game.net?.remotes || []) if (r.alive) T.push({ id, kind: 'bot', local: false, alive: true, pos: r.position.clone(), vel: new THREE.Vector3() });
    return T;
  },

  players() {
    const P = [{ id: game.selfId, human: game.human?.alive ? game.human.pos.clone() : null, bot: game.bot?.alive ? game.bot.pos.clone() : null }];
    for (const [id, h] of game.net?.humans || []) {
      const r = game.net.remotes.get(id);
      P.push({ id, human: h.alive ? h.position.clone() : null, bot: r?.alive ? r.position.clone() : null });
    }
    return P;
  },

  aimDirection(bot) {
    const q = bot.q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), game.gimbal));
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
    // Target Identifier aim assist: bend shots onto a locked target within 6°.
    const lock = hud.lock;
    if (bot.hasTargeting && lock?.alive) {
      const to = lock.center.add(new THREE.Vector3(0, lock.T.kind === 'flyer' ? 0 : 0.3, 0)).sub(bot.pos);
      if (dir.angleTo(to) < 6 * DEG) return to.normalize();
    }
    return dir;
  },

  nearestThreat(pos, r) {
    for (const e of game.enemies?.list || []) if (e.center.distanceTo(pos) < r + 0.8) return e;
    if (game.friendlyFire) for (const p of game.net?.remotes.values() || []) if (p.alive && p.position.distanceTo(pos) < r) return p;
    return null;
  },

  // ---------- damage routing ----------
  hitEnemy(e, dmg, impulse, point) {
    if (!e?.alive) return;
    if (!game.net || game.net.isHost) game.enemies.damage(e, dmg, impulse, point, game.selfId);
    else game.net.send({ t: 'hit', id: e.id, d: dmg, i: impulse.toArray(), p: point.toArray() });
    $('#reticle').classList.add('hit');
    clearTimeout(game._hm);
    game._hm = setTimeout(() => $('#reticle').classList.remove('hit'), 120);
  },
  hitCore(ref, d) { game.mission?.hitCore(ref, d); },
  damagePlayer(id, d, which = 'b') { if (game.friendlyFire) game.net?.t.sendTo(id, { t: 'dmg', d, w: which }); },
  applyLocalDamage(w, d, cause, opts) {
    if (w === 'h') game.human?.damage(d, cause, opts);
    else if (game.bot) game.bot.damage(d * (1 - game.bot.stats.armor), cause);
  },
  applyLocalEmp(w, secs) {
    if (w === 'b' && game.bot) { game.bot.empT = secs; hud.toast('EMP — drone systems down', 1500); }
    if (w === 'h' && game.human) { game.human.flash = 1; hud.toast('EMP blast', 900); }
  },
  damageOwner(o, d, cause, opts = {}) {
    if (o.type === 'human') game.human?.damage(d, cause, opts);
    else if (o.type === 'bot') game.bot?.damage(d * (1 - game.bot.stats.armor), cause);
    else if (o.type === 'rhuman') game.net?.t.sendTo(o.ref.id, { t: 'edmg', w: 'h', d, c: cause, p: partAt(o.ref.position, o.ref.yaw || 0, o.ref.crouch, opts.point) });
    else if (o.type === 'remote') game.net?.t.sendTo(o.ref.id, { t: 'edmg', w: 'b', d, c: cause });
  },
  damageTarget(t, d, cause, opts = {}) {
    if (t.local) game.applyLocalDamage(t.kind === 'human' ? 'h' : 'b', d, cause, opts);
    else game.net?.t.sendTo(t.id, { t: 'edmg', w: t.kind === 'human' ? 'h' : 'b', d, c: cause, p: opts.part });
  },
  enemyBlast(pos, r, dmg, cause) {
    for (const t of game.targets()) {
      const d = t.pos.distanceTo(pos);
      if (d < r) game.damageTarget(t, dmg * (1 - d / r), cause, { part: 'blast', from: pos });
    }
    game.combat.blast(pos, r, dmg);
    game.net?.send({ t: 'eboom', p: pos.toArray().map((v) => +v.toFixed(2)), r, d: dmg });
  },
  enemyEmp(pos, r) {
    for (const t of game.targets()) {
      if (t.pos.distanceTo(pos) > r) continue;
      const secs = t.kind === 'bot' ? 4 : 1;
      if (t.local) game.applyLocalEmp(t.kind === 'bot' ? 'b' : 'h', secs);
      else game.net?.t.sendTo(t.id, { t: 'emp', w: t.kind === 'bot' ? 'b' : 'h', d: secs });
    }
  },
  replayEnemyFire(m) {
    const f = game.enemies?.fire;
    if (!f) return;
    if (m.k === 'line' || m.k === 'rail') f.beam(new THREE.Vector3(...m.a), new THREE.Vector3(...m.b), m.k);
    else f.spawn(m.k, new THREE.Vector3(...m.p), new THREE.Vector3(...m.v), { visual: true });
  },
  announce(text) { hud.toast(text, 1800); game.net?.send({ t: 'ann', text }); },

  onEnemyKilled(e, by) {
    game.mission?.onEnemyKilled(e);
    const name = by === game.selfId ? game.pilotName : game.net?.remotes.get(by)?.name || 'Pilot';
    game.addKill(by, name);
    game.net?.send({ t: 'kill', by, name });
  },
  addKill(by, name) {
    const s = game.scores.get(by) || { name, kills: 0 };
    s.kills++; s.name = name;
    game.scores.set(by, s);
    if (by === game.selfId) { game.stats.kills++; input.rumble(0.4, 120); }
    hud.scores(game);
  },
  onPlayersChanged() {
    for (const [id, r] of game.net?.remotes || []) if (!game.scores.has(id)) game.scores.set(id, { name: r.name, kills: 0 });
    hud.scores(game);
  },

  onBotImpact(bot, dv) {
    document.body.classList.add('shake');
    setTimeout(() => document.body.classList.remove('shake'), 400);
    input.rumble(Math.min(1, dv / 20), 200);
    if (dv > 10) sfx.crash();
  },

  onBotDestroyed(bot, reason) {
    const meshes = [];
    bot.mesh.group.traverse((m) => { if (m.isMesh && !m.userData.noHeat) meshes.push(m); });
    game.combat.explosionFx(bot.pos.clone(), 2);
    sfx.explosion(game.camera.position.distanceTo(bot.pos));
    game.combat.spawnDebris(meshes, bot.pos.clone(), 4, 0.6);
    game.lastPos.copy(bot.pos);
    bot.dispose();
    game.bot = null;
    game.droneState = 'rebuilding';
    game.rebuildT = REBUILD_TIME;
    game.stats.dronesLost++;
    silenceMotor();
    setControl('human');
    hud.toast(`Drone lost: ${reason}. Rebuilding…`, 2500);
    input.rumble(0.8, 400);
  },

  onHumanDown(h, cause) {
    game.stats.operatorDowns++;
    game.lastPos.copy(h.pos);
    if (game.bot) game.bot.destroy('Operator down — link lost');
    game.deadAt = performance.now();
    $('#dead-title').textContent = 'OPERATOR DOWN';
    $('#dead-msg').textContent = cause || 'You were killed';
    $('#dead').hidden = false;
    setControl('human');
    sfx.crash();
  },

  onMissionEnd(win, text) {
    const el = $('#mission-end');
    el.querySelector('.panel').className = `panel end ${win ? 'win' : 'lose'}`;
    $('#me-title').textContent = win ? 'MISSION COMPLETE' : 'MISSION FAILED';
    $('#me-text').textContent = text;
    const mins = Math.floor((performance.now() - game.stats.start) / 60000), secs = Math.floor(((performance.now() - game.stats.start) / 1000) % 60);
    $('#me-stats').innerHTML = `<div><b>${game.stats.kills}</b>machines</div><div><b>${mins}:${String(secs).padStart(2, '0')}</b>time</div><div><b>${game.stats.dronesLost}</b>drones lost</div><div><b>${game.stats.operatorDowns}</b>operator downs</div>`;
    const canNext = !game.net || game.net.isHost;
    $('#btn-next').hidden = !canNext;
    $('#me-wait').hidden = canNext;
    el.hidden = false;
    input.enabled = false;
    document.exitPointerLock?.();
    sfx.beep();
  },

  onWelcome(m) { game._welcome?.(m); },

  onNetClosed(reason) {
    if (!game.running) return;
    leaveGame();
    msg(reason || 'Disconnected from the room.', true);
  },

  startMission(cfg) {
    game.mission?.dispose();
    $('#mission-end').hidden = true;
    input.enabled = !game.paused;
    game.missionCfg = cfg;
    game.world.setTime?.(cfg.time);
    const mods = cfg.mods;
    game.rangeScale = mods.includes('interference') ? 0.6 : 1;
    if (game.enemies) {
      game.enemies.hpScale = mods.includes('elite') ? 1.25 : 1;
      game.enemyCfg.typeBoost = { heavy: mods.includes('elite') ? 2.5 : 1, sniper: mods.includes('elite') ? 2 : 1, swarmer: mods.includes('swarm') ? 4 : 1, hk: mods.includes('air') ? 4 : 1 };
    }
    game.mission = new Mission(game, cfg, !game.net || game.net.isHost);
    game.stats = { kills: 0, operatorDowns: 0, dronesLost: 0, start: performance.now() };
    if (game.human) {
      game.human.flashlight = cfg.time === 'night';
      if (mods.includes('lowammo')) { for (const a of Object.values(game.human.ammo)) a.reserve = Math.floor(a.reserve / 2); game.human.grenades = 2; }
    }
    hud.briefing(game.mission);
  },

  newMission() {
    if (game.net && !game.net.isHost) return;
    const forced = settings.mission && settings.mission !== 'random' ? settings.mission : null;
    const cfg = generateMission(Math.floor(Math.random() * 1e9), forced);
    game.startMission(cfg);
    game.net?.send({ t: 'mnew', mission: cfg });
  },
};

// ---------- operator / drone ----------
function setControl(mode) {
  if (mode === 'drone' && !game.bot) mode = 'human';
  game.controlMode = mode;
  input.scheme = mode === 'drone' ? 'drone' : 'human';
  if (mode === 'human' && game.heatOn) setHeat(false);
  camera.fov = mode === 'drone' && game.bot ? game.bot.P.camera.fov : 75;
  camera.updateProjectionMatrix();
  hud.setMode(game);
}

function spawnHuman() {
  $('#dead').hidden = true;
  game.human?.dispose();
  const sp = game.world.humanSpawn(Math.floor(Math.random() * 6));
  game.human = new Human(game, sp.pos, sp.yaw);
  if (game.missionCfg?.time === 'night') game.human.flashlight = true;
  setControl('human');
}

function deployDrone() {
  const h = game.human;
  if (!h?.alive) return;
  if (game.droneState === 'rebuilding') { hud.toast(`Drone rebuilding: ${Math.ceil(game.rebuildT)} s`, 1000); return; }
  if (game.bot) { setControl(game.controlMode === 'drone' ? 'human' : 'drone'); return; }
  const type = resolve(game.design).loco.type;
  const fwd = new THREE.Vector3(-Math.sin(h.yaw), 0, -Math.cos(h.yaw));
  let pos, vel = h.vel.clone();
  if (type === 'wing') { pos = h.eye.addScaledVector(fwd, 1); vel = fwd.clone().multiplyScalar(14).add(new THREE.Vector3(0, 2.5, 0)); }
  else if (type === 'boat') {
    for (let d = 2; d <= 14 && !pos; d += 1.5) for (const a of [0, 0.5, -0.5, 1, -1]) {
      const p = h.pos.clone().addScaledVector(fwd.clone().applyAxisAngle(UP, a), d);
      const wl = game.world.waterLevelAt(p.x, p.z);
      if (wl > -Infinity && game.world.groundAt(p.x, p.z) < wl - 0.3) { pos = p.setY(wl + 0.3); break; }
    }
    if (!pos) { hud.toast('Boats launch from the water: walk to the pond edge and face it', 2500); return; }
  } else {
    pos = h.pos.clone().addScaledVector(fwd, 1.6);
    const hit = raycast(pos.clone().setY(pos.y + 2), new THREE.Vector3(0, -1, 0), 6);
    pos.y = (hit ? hit.point.y : h.pos.y) + (type === 'quad' ? 0.25 : 0.45);
  }
  game.bot = new Bot(game, game.design, { pos, yaw: h.yaw, vel });
  game.droneState = 'deployed';
  game.gimbal = (type === 'quad' && (game.flightMode === 'acro' || game.flightMode === '3d') ? 25 : { quad: 14, wing: 0, wheels: -4, boat: -2 }[type]) * DEG;
  hud.setupDrone(game.bot);
  game.chase = null;
  setControl('drone');
}

// In-game redesign: opens the Bot Builder over the game (paused in solo, live in multiplayer).
function openRedesign() {
  if (!game.running || !$('#builder').hidden) return;
  const before = JSON.stringify(currentDesign());
  game.paused = !game.net;
  input.enabled = false;
  document.exitPointerLock?.();
  silenceMotor();
  builder.open(currentDesign(), {
    onSave: (d) => { settings.designId = d.id; saveSettings(); syncDesigns(); hud.toast(`Saved “${d.name}”`, 1200); },
    onClose: () => {
      syncDesigns();
      if (JSON.stringify(game.design) !== before && game.bot) {
        game.bot.dispose(); game.bot = null;
        if (game.droneState === 'deployed') game.droneState = 'ready';
        setControl('human');
        hud.toast('Drone recalled — tap T to deploy the new design', 2200);
      }
      game.net?.announce();
      game.paused = false;
      input.enabled = $('#mission-end').hidden;
      last = performance.now();
    },
  });
}

function setHeat(on) {
  if (on && !(game.controlMode === 'drone' && game.bot?.P.camera.thermal)) { hud.toast('This camera has no thermal sensor'); return; }
  game.heatOn = on;
  game.thermal.set(on);
}

// ---------- main loop ----------
let acc = 0, last = performance.now(), fpsAvg = 60;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  fpsAvg += (1 / Math.max(dt, 1e-3) - fpsAvg) * 0.02;
  input.poll();
  menuPad();
  if (!game.running) return;
  handleActions(dt);

  const simulate = !game.paused || game.net;
  const bot = game.bot, h = game.human;
  const droneCtl = game.controlMode === 'drone' && bot;
  if (simulate) {
    const hin = !droneCtl ? input.human(dt) : { moveX: 0, moveY: 0, lookX: 0, lookY: 0 };
    const axes = droneCtl ? input.axes(bot.type) : null;
    game.enemies.targets = game.targets();
    if (h) {
      h.update(dt, hin, !droneCtl && !game.paused, !droneCtl && !game.thirdPerson);
      if (h.alive && game.world.ammoPos && h.pos.distanceTo(game.world.ammoPos) < 3) h.resupply(dt);
    }
    acc += dt;
    let steps = 0;
    while (acc >= FIXED && steps < 4) {
      game.bot?.step(FIXED, droneCtl ? axes : null);
      game.enemies.update(FIXED);
      phys.world.step(phys.events);
      phys.events.drainCollisionEvents(onCollision);
      game.bot?.postStep();
      acc -= FIXED; steps++;
    }
    if (steps === 4) acc = 0;
    game.mission?.update(dt);
    if (game.droneState === 'rebuilding' && (game.rebuildT -= dt) <= 0) { game.droneState = 'ready'; hud.toast('Drone ready — press T to deploy', 1500); }
    game.combat.update(dt);
    game.world.update(dt, game.getFocus());
    game.net?.update(dt);
    if (!h?.alive && game.deadAt && performance.now() - game.deadAt > 8000) spawnHuman();
  }
  if (game.bot) {
    game.bot.syncMesh(dt);
    if (hud.frame % 4 === 0) {
      const hit = raycast(game.bot.pos, new THREE.Vector3(0, -1, 0), 500, { excludeBody: game.bot.body });
      game.agl = hit ? hit.distance + game.bot.mesh.bottom : null;
      game.bot.agl = hit ? hit.distance + game.bot.mesh.bottom : null;
    }
    const lvl = game.bot.alive && game.bot.powered ? (game.bot.loco.level ?? 0) : 0;
    motorSound(game.paused ? 0 : lvl * (droneCtl ? 1 : 0.3), game.bot.type, game.bot.tools.some((t) => t.on));
  }
  updateCamera(dt);
  if (!game.paused) updateDynamicResolution(dt);
  game.enemies.render(camera.position);
  updateFeed();
  hud.update(game);
  feed.render(now / 1000);
  renderPip();
}
requestAnimationFrame(frame);

// Gamepad on the menu: A / Start = play or resume, B = resume.
function menuPad() {
  if ($('#menu').hidden || !$('#builder').hidden || !input.pad.connected) { game._padA = input.padPressed(0); return; }
  const a = input.padPressed(0) && !game._padA;
  game._padA = input.padPressed(0);
  if (game.running && input.padPressed(1)) resume();
  else if (a || (!game.running && input.pressed('menu'))) { if (game.running) resume(); else startGame(); }
}

function onCollision(h1, h2, started) {
  if (!started) return;
  const a = phys.owners.get(h1), b = phys.owners.get(h2);
  pair(a, b); pair(b, a);
}
function pair(a, b) {
  if (!a) return;
  if (a.type === 'bomb') game.combat.bombContact(a.ref);
  if (a.type === 'bot' && (b?.type === 'enemy' || b?.type === 'core')) {
    const bot = a.ref, speed = bot.preVel.length();
    if (speed > 3.5) {
      const dmg = speed * bot.mass * bot.P.frame.ram * 5.5;
      if (b.type === 'enemy') game.hitEnemy(b.ref, dmg, bot.preVel.clone().multiplyScalar(0.6), bot.pos.clone());
      else game.hitCore(b.ref, dmg);
      game.combat.sparks(bot.pos.clone(), new THREE.Vector3(0, 1, 0), 10);
    }
  }
}

const HOLD_REDESIGN = 0.5; // seconds the deploy button must be held to open the Bot Builder
function handleActions(dt) {
  if (!$('#builder').hidden) { if (input.pressed('menu')) builder.close(); return; }
  if (input.pressed('menu')) { $('#menu').hidden ? openMenu() : resume(); }
  if (game.paused || !$('#mission-end').hidden) { game.deployHold = 0; return; }
  if (input.pressed('redeploy')) deployDrone();
  // Deploy button: tap = deploy / switch, hold = redesign the drone.
  if (input.held('deploy')) {
    game.deployHold = (game.deployHold || 0) + dt;
    if (game.deployHold >= HOLD_REDESIGN && !game.holdFired) { game.holdFired = true; openRedesign(); }
  } else {
    if (game.deployHold > 0 && !game.holdFired) deployDrone();
    game.deployHold = 0; game.holdFired = false;
  }
  const hold = `${Math.round(Math.min(100, ((game.holdFired ? 0 : game.deployHold || 0) / HOLD_REDESIGN) * 100))}%`;
  if (hold !== game._holdCss) { game._holdCss = hold; $('#drone-chip').style.setProperty('--hold', hold); }
  if (input.pressed('respawn') && !game.human?.alive && performance.now() - game.deadAt > 3000) spawnHuman();
  const drone = game.controlMode === 'drone' && game.bot;
  if (drone) {
    if (input.pressed('view')) { game.camMode = game.camMode === 'fpv' ? 'chase' : 'fpv'; settings.cam = game.camMode; saveSettings(); }
    if (input.pressed('heat')) setHeat(!game.heatOn);
    if (input.pressed('static')) { game.staticOn = !game.staticOn; settings.static = game.staticOn; saveSettings(); hud.toast(`Analog static ${game.staticOn ? 'on' : 'off'}`, 900); }
    if (input.pressed('mode') && game.bot.type === 'quad') {
      const i = FLIGHT_MODES.findIndex((m) => m.id === game.flightMode);
      const m = FLIGHT_MODES[(i + 1) % FLIGHT_MODES.length];
      game.flightMode = m.id; settings.flightMode = m.id; saveSettings();
      if (game.bot.loco.thr !== undefined) game.bot.loco.thr = Math.max(0, Math.abs(game.bot.loco.thrust) / game.bot.P.loco.thrust);
      hud.toast(`${m.name.toUpperCase()} — ${m.desc}`, 1800);
    }
    const w = input.takeWheel();
    if (w) game.gimbal = clamp(game.gimbal - w * 0.0006, -80 * DEG, 40 * DEG);
    if (input.held('tiltUp')) game.gimbal = clamp(game.gimbal + 0.02, -80 * DEG, 40 * DEG);
    if (input.held('tiltDown')) game.gimbal = clamp(game.gimbal - 0.02, -80 * DEG, 40 * DEG);
  } else {
    if (input.pressed('view')) game.thirdPerson = !game.thirdPerson;
    const w = input.takeWheel();
    if (w && game.human) { game.human.weapon = game.human.weapon === 'rifle' ? 'pistol' : 'rifle'; game.human.swapT = 0.35; game.human.reloading = 0; game.human.showWeapon(); }
  }
}

// ---------- camera ----------
const chaseCfg = { quad: [3, 1.0], wing: [5, 1.3], wheels: [3.2, 1.2], boat: [4.2, 1.6] };
const camFilter = (c) => { const o = game.ownerOf(c); return !o || (o.type !== 'enemy' && o.type !== 'debris' && o.type !== 'prop' && o.type !== 'bot' && o.type !== 'human'); };
function updateCamera(dt) {
  const bot = game.bot, h = game.human;
  if (bot) bot.mesh.group.visible = true;
  if (game.controlMode === 'drone' && bot) {
    const s = bot.P.frame.scale;
    if (game.camMode === 'fpv') {
      bot.mesh.camMount.getWorldPosition(camera.position);
      camera.quaternion.copy(bot.q).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), game.gimbal));
      bot.mesh.group.visible = false;
      return;
    }
    const [dist, height] = chaseCfg[bot.type];
    const fwd = bot.forward; fwd.y = 0;
    if (fwd.lengthSq() < 1e-4) fwd.set(0, 0, -1);
    fwd.normalize();
    const target = bot.pos.clone().addScaledVector(UP, 0.35 * s);
    let desired = bot.pos.clone().addScaledVector(fwd, -dist * s).addScaledVector(UP, height * s);
    const toCam = desired.clone().sub(target);
    const len = toCam.length();
    const hit = raycast(target, toCam.normalize(), len, { excludeBody: bot.body, filter: camFilter });
    if (hit) desired = target.clone().addScaledVector(toCam, Math.max(0.3, hit.distance - 0.25));
    if (!game.chase || game.chase.distanceTo(desired) > 30) game.chase = desired.clone();
    else game.chase.lerp(desired, 1 - Math.exp(-8 * dt));
    camera.position.copy(game.chase);
    camera.lookAt(target.addScaledVector(fwd, 2).addScaledVector(UP, Math.tan(game.gimbal) * 2));
    return;
  }
  if (!h) return;
  if (!h.alive) {
    camera.position.lerp(h.pos.clone().add(new THREE.Vector3(3, 4, 3)), 1 - Math.exp(-2 * dt));
    camera.lookAt(h.pos);
    return;
  }
  const fov = 75 - 30 * h.ads;
  if (Math.abs(camera.fov - fov) > 0.1) { camera.fov = fov; camera.updateProjectionMatrix(); }
  h.applyCamera(camera);
  if (game.thirdPerson) {
    const back = h.forward.multiplyScalar(-3.2);
    const right = new THREE.Vector3(Math.cos(h.yaw), 0, -Math.sin(h.yaw)).multiplyScalar(0.7);
    const eye = h.eye;
    const want = eye.clone().add(back).add(right).add(new THREE.Vector3(0, 0.3, 0));
    const dir = want.clone().sub(eye); const len = dir.length();
    const hit = raycast(eye, dir.normalize(), len, { excludeBody: h.body, filter: camFilter });
    camera.position.copy(hit ? eye.addScaledVector(dir, Math.max(0.3, hit.distance - 0.2)) : want);
  }
}

function updateFeed() {
  const u = feed.u, bot = game.bot, h = game.human;
  const drone = game.controlMode === 'drone' && bot;
  const fpv = drone && game.camMode === 'fpv';
  const cam = bot?.P.camera;
  const ratio = drone ? bot.signalRatio : 0;
  const lost = drone && bot.lost && bot.alive;
  u.analog.value = fpv && cam.analog && game.staticOn ? 1 : 0;
  let st = 0.05 + 0.9 * smooth(0.55, 1, ratio);
  if (drone && bot.energy < bot.stats.energy * 0.1) st += 0.12;
  if (drone) st += bot.flash * 0.35 + (bot.empT > 0 ? 0.6 : 0);
  u.staticAmt.value = lost ? 0.93 : clamp(st, 0, 0.95);
  u.pixelate.value = fpv && !cam.analog && game.staticOn ? smooth(0.7, 1, ratio) * 0.5 + (bot.empT > 0 ? 0.4 : 0) : 0;
  feed.frozen = !!(fpv && !cam.analog && lost);
  u.thermal.value = game.heatOn && drone ? 1 : 0;
  u.blackHot.value = game.blackHot ? 1 : 0;
  const wl = game.world ? game.world.waterLevelAt(camera.position.x, camera.position.z) : -Infinity;
  u.underwater.value = camera.position.y < wl ? 1 : 0;
  u.damage.value = drone ? bot.flash : h ? h.flash : 0;
  feed.vignette = !!drone;
}

function renderPip() {
  const bot = game.bot;
  const frameEl = $('#pip-frame');
  if (!bot?.mesh.pipMount || frameEl.hidden) return;
  const r = frameEl.getBoundingClientRect();
  bot.mesh.pipMount.getWorldPosition(pipCam.position);
  const fwd = bot.forward; fwd.y = 0; fwd.normalize();
  pipCam.up.copy(fwd);
  pipCam.lookAt(pipCam.position.x, pipCam.position.y - 1, pipCam.position.z);
  pipCam.aspect = r.width / r.height;
  pipCam.updateProjectionMatrix();
  const wasVis = bot.mesh.group.visible;
  bot.mesh.group.visible = false;
  renderer.setScissorTest(true);
  renderer.setViewport(r.left, innerHeight - r.bottom, r.width, r.height);
  renderer.setScissor(r.left, innerHeight - r.bottom, r.width, r.height);
  renderer.render(scene, pipCam);
  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, innerWidth, innerHeight);
  bot.mesh.group.visible = wasVis;
}

// ---------- start / stop ----------
async function startGame() {
  if (game.running) return;
  initAudio();
  readMenu();
  const mode = settings.mp || 'solo';
  const btn = $('#btn-play');
  btn.disabled = true;
  loading('Starting…');
  try {
    let worldConfig = { kind: 'arena' };
    let missionCfg = null;
    createWorld(); // physics first, so remote players arriving early have somewhere to live
    game.enemyCfg = enemyConfig();
    if (mode !== 'solo') {
      const t = await createTransport(settings.netKind || 'peerjs', { url: settings.wsUrl });
      if (mode === 'host') {
        loading('Opening room…');
        await t.host(randomRoomCode());
      } else {
        const code = ($('#room-code').value || '').trim().toUpperCase();
        if (!code) throw new Error('Enter a room code to join.');
        loading(`Joining ${code}…`);
        await t.join(code);
      }
      game.net = new Session(game, t);
      game.selfId = t.selfId;
      if (mode === 'join') {
        const welcome = new Promise((res, rej) => { game._welcome = res; setTimeout(() => rej(new Error('Host did not answer.')), 12000); });
        game.net.announce();
        const w = await welcome;
        worldConfig = w.world || worldConfig;
        missionCfg = w.mission;
        if (w.enemyCfg) game.enemyCfg = w.enemyCfg;
        game.friendlyFire = !!w.ff;
        for (const [id, s] of w.scores || []) game.scores.set(id, s);
      } else game.friendlyFire = $('#ff').checked;
    } else game.selfId = 'local';

    loading('Building world…');
    game.worldConfig = worldConfig;
    game.world = createArena(game);
    game.cover = new CoverMap(game.world);
    game.combat = new Combat(game);
    const isAuthority = !game.net || game.net.isHost;
    game.enemies = new Enemies(game, isAuthority, game.enemyCfg);
    spawnHuman();
    game.enemies.targets = game.targets();
    game.scores.set(game.selfId, { name: game.pilotName, kills: game.scores.get(game.selfId)?.kills || 0 });
    if (isAuthority) {
      game.enemies.populate(game.enemyCfg.count);
      const forced = settings.mission && settings.mission !== 'random' ? settings.mission : null;
      missionCfg = generateMission(Math.floor(Math.random() * 1e9), forced);
    }
    game.droneState = 'ready';
    game.startMission(missionCfg);
    if (game.net?.isHost) game.net.announce();
    hud.scores(game);
    game.running = true;
    game.paused = false;
    input.enabled = true;
    $('#menu').hidden = true;
    $('#hud').hidden = false;
    $('#btn-resume').hidden = false;
    $('#btn-leave').hidden = false;
    $('#btn-play').hidden = true;
    if (game.net) $('#room-info').innerHTML = `Room code: <b>${game.net.code}</b>`;
    if (game.net?.isHost) setTimeout(() => hud.toast(`Room ${game.net.code} — share this code`, 4000), 9500);
    msg('');
  } catch (err) {
    console.error(err);
    msg(err.message || String(err), true);
    game.net?.close(); game.net = null;
  } finally {
    btn.disabled = false;
    loading(null);
  }
}

function leaveGame() {
  game.running = false;
  game.bot?.dispose(); game.bot = null;
  game.human?.dispose(); game.human = null;
  game.mission?.dispose(); game.mission = null;
  game.enemies?.clear(); game.enemies = null;
  game.combat?.clear(); game.combat = null;
  game.world?.dispose(); game.world = null; game.cover = null;
  game.net?.close(); game.net = null;
  game.scores.clear();
  game.thermal.set(false); game.heatOn = false;
  game.thermal.items.clear();
  silenceMotor();
  document.exitPointerLock?.();
  $('#hud').hidden = true;
  $('#dead').hidden = true;
  $('#mission-end').hidden = true;
  $('#menu').hidden = false;
  $('#btn-resume').hidden = true;
  $('#btn-leave').hidden = true;
  $('#btn-play').hidden = false;
  $('#room-info').textContent = '';
  syncMenu();
}

function openMenu() {
  if (!game.running) return;
  game.paused = true;
  input.enabled = false;
  document.exitPointerLock?.();
  $('#menu').hidden = false;
  silenceMotor();
}
function resume() {
  if (!game.running) return;
  readMenu();
  $('#menu').hidden = true;
  game.paused = false;
  input.enabled = $('#mission-end').hidden;
  last = performance.now();
}

function loading(text) {
  $('#loading').hidden = !text;
  if (text) $('#loading-msg').textContent = text;
}
function msg(text, err) {
  const el = $('#menu-msg');
  el.textContent = text; el.classList.toggle('err', !!err);
}

// ---------- menu ----------
function enemyConfig() {
  const types = {}, weapons = {};
  document.querySelectorAll('#enemy-types input').forEach((c) => { types[c.dataset.k] = c.checked; });
  document.querySelectorAll('#enemy-weapons input').forEach((c) => { weapons[c.dataset.k] = c.checked; });
  const count = +$('#enemy-count').value;
  return { count, maxCount: Math.max(100, count), behavior: $('#enemy-behavior').value, difficulty: $('#enemy-difficulty').value, types, weapons };
}

function buildEnemyChecks() {
  const saved = settings.enemy || {};
  const t = $('#enemy-types'), w = $('#enemy-weapons');
  t.innerHTML = '<h4>Machine types</h4>' + Object.entries(ENEMY_TYPES).filter(([, T]) => !T.boss)
    .map(([k, T]) => `<label class="check"><input type="checkbox" data-k="${k}" ${saved.types?.[k] === false ? '' : 'checked'}> ${T.name}</label>`).join('');
  w.innerHTML = '<h4>Machine weapons</h4>' + Object.entries(ENEMY_WEAPONS).filter(([, W]) => !W.always)
    .map(([k, W]) => `<label class="check"><input type="checkbox" data-k="${k}" ${saved.weapons?.[k] === false ? '' : 'checked'}> ${W.name}</label>`).join('');
  $('#enemy-unlock').checked = !!saved.unlock;
  $('#enemy-count').max = saved.unlock ? 250 : 100;
  $('#enemy-count').value = saved.count ?? 40;
  $('#enemy-behavior').value = saved.behavior || 'patrol';
  $('#enemy-difficulty').value = saved.difficulty || 'veteran';
  syncCountLabel();
}
function syncCountLabel() {
  const n = +$('#enemy-count').value;
  $('#enemy-count-label').textContent = n > 100 ? `${n} (heavy load)` : n === 0 ? '0 (mission machines only)' : n;
}

function designs() { return loadDesigns(); }
function currentDesign() {
  const list = designs();
  return list.find((d) => d.id === settings.designId) || list[0];
}
function syncDesigns() {
  const sel = $('#design-select');
  const list = designs();
  sel.innerHTML = list.map((d) => `<option value="${d.id}">${d.builtin ? '★ ' : ''}${d.name}</option>`).join('');
  game.design = currentDesign();
  sel.value = game.design.id;
  const s = computeStats(game.design);
  const P = resolve(game.design);
  $('#design-summary').textContent = `${P.loco.name} · ${P.frame.name} frame · ${s.mass.toFixed(2)} kg · ${Math.round(s.topSpeed * 3.6)} km/h${P.tools.length ? ' · ' + P.tools.map((t) => t.name).join(', ') : ''}`;
}
function syncMenu() {
  $('#pilot').value = game.pilotName;
  syncDesigns();
  const mp = settings.mp || 'solo';
  document.querySelectorAll('#mp-seg button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mp === mp)));
  $('#join-opts').hidden = mp !== 'join';
  $('#ff-opt').hidden = mp !== 'host';
  $('#opt-static').checked = game.staticOn;
  $('#flight-mode').value = game.flightMode;
  $('#opt-blackhot').checked = game.blackHot;
  $('#opt-shadows').checked = settings.shadows !== false;
  $('#opt-sens').value = settings.sens || 1;
  $('#opt-invert').checked = !!settings.invert;
  $('#opt-fs').checked = settings.fullscreen ?? matchMedia('(pointer: coarse)').matches;
  $('#mission-select').value = settings.mission || 'random';
  $('#net-kind').value = settings.netKind || 'peerjs';
  $('#ws-url').value = settings.wsUrl || '';
  $('#ws-url').hidden = $('#net-kind').value !== 'websocket';
}
function readMenu() {
  game.pilotName = ($('#pilot').value || 'Pilot').trim().slice(0, 16);
  settings.pilot = game.pilotName;
  game.staticOn = $('#opt-static').checked; settings.static = game.staticOn;
  game.flightMode = $('#flight-mode').value; settings.flightMode = game.flightMode;
  game.blackHot = $('#opt-blackhot').checked; settings.blackHot = game.blackHot;
  settings.shadows = $('#opt-shadows').checked;
  renderer.shadowMap.enabled = settings.shadows;
  settings.sens = +$('#opt-sens').value; input.sensitivity = settings.sens;
  settings.invert = $('#opt-invert').checked; input.invertY = settings.invert;
  settings.fullscreen = $('#opt-fs').checked;
  settings.mission = $('#mission-select').value;
  settings.netKind = $('#net-kind').value;
  settings.wsUrl = $('#ws-url').value.trim();
  const ec = enemyConfig();
  settings.enemy = { ...ec, unlock: $('#enemy-unlock').checked };
  saveSettings();
}

$('#design-select').addEventListener('change', (e) => {
  settings.designId = e.target.value; saveSettings(); syncDesigns();
  if (game.running && game.bot) { game.bot.dispose(); game.bot = null; game.droneState = 'ready'; setControl('human'); hud.toast('New design ready — press T to deploy'); }
  if (game.running) game.net?.announce();
});
$('#btn-builder').addEventListener('click', () => {
  $('#menu').hidden = true;
  builder.open(currentDesign(), {
    onSave: (d) => { settings.designId = d.id; saveSettings(); syncDesigns(); msg(`Saved “${d.name}”.`); },
    onClose: () => {
      $('#menu').hidden = false;
      syncDesigns();
      if (game.running && game.bot) { game.bot.dispose(); game.bot = null; game.droneState = 'ready'; setControl('human'); }
      if (game.running) game.net?.announce();
    },
  });
});
document.querySelectorAll('#mp-seg button').forEach((b) => b.addEventListener('click', () => {
  if (game.running) { msg('Leave the current game to change multiplayer mode.', true); return; }
  readMenu();
  settings.mp = b.dataset.mp; saveSettings(); syncMenu();
}));
$('#enemy-unlock').addEventListener('change', (e) => {
  $('#enemy-count').max = e.target.checked ? 250 : 100;
  if (!e.target.checked && +$('#enemy-count').value > 100) $('#enemy-count').value = 100;
  syncCountLabel(); readMenu();
});
$('#enemy-count').addEventListener('input', syncCountLabel);
$('#net-kind').addEventListener('change', () => { $('#ws-url').hidden = $('#net-kind').value !== 'websocket'; readMenu(); });
['#ws-url', '#pilot', '#flight-mode', '#opt-fs', '#opt-static', '#opt-blackhot', '#opt-shadows', '#opt-sens', '#opt-invert', '#mission-select', '#enemy-count', '#enemy-behavior', '#enemy-difficulty']
  .forEach((s) => $(s).addEventListener('change', readMenu));
document.querySelector('#enemy-types').addEventListener('change', readMenu);
document.querySelector('#enemy-weapons').addEventListener('change', readMenu);
$('#btn-play').addEventListener('click', startGame);
$('#btn-resume').addEventListener('click', resume);
$('#btn-leave').addEventListener('click', leaveGame);
$('#btn-respawn').addEventListener('click', () => { if (!game.human?.alive) spawnHuman(); });
$('#btn-menu').addEventListener('click', openMenu);
$('#btn-view').addEventListener('click', () => { if (game.controlMode === 'drone') game.camMode = game.camMode === 'fpv' ? 'chase' : 'fpv'; else game.thirdPerson = !game.thirdPerson; });
$('#btn-heat').addEventListener('click', () => setHeat(!game.heatOn));
input.bindButton($('#btn-deploy'), 'deploy'); // tap = deploy, hold = redesign
input.bindButton($('#btn-reload'), 'reload');
const latch = (id, key) => $(id).addEventListener('pointerdown', (e) => { e.preventDefault(); input[key] = !input[key]; $(id).classList.toggle('on', input[key]); });
latch('#btn-aim', 'aimToggle');
latch('#btn-crouch', 'crouchToggle');

// ---------- full screen ----------
const fsEl = document.documentElement;
const canFullscreen = !!(fsEl.requestFullscreen || fsEl.webkitRequestFullscreen);
const isFullscreen = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
function setFullscreen(on) {
  if (!canFullscreen) {
    const t = 'Full screen is not available in this browser: use its menu → Add to Home Screen and open the game from there';
    if (game.running) hud.toast(t, 3500); else msg(t);
    return;
  }
  if (on && !isFullscreen()) {
    const req = fsEl.requestFullscreen ? fsEl.requestFullscreen({ navigationUI: 'hide' }) : fsEl.webkitRequestFullscreen();
    Promise.resolve(req).then(() => screen.orientation?.lock?.('landscape')).catch(() => {});
  } else if (!on && isFullscreen()) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
}
const syncFsButtons = () => { const on = isFullscreen(); $('#btn-fs').classList.toggle('on', on); $('#btn-fs-menu').textContent = on ? '⛶ Exit full screen' : '⛶ Full screen'; };
document.addEventListener('fullscreenchange', syncFsButtons);
document.addEventListener('webkitfullscreenchange', syncFsButtons);
$('#btn-fs').addEventListener('click', () => setFullscreen(!isFullscreen()));
$('#btn-fs-menu').addEventListener('click', () => setFullscreen(!isFullscreen()));
// Starting or resuming a game goes full screen when the setting is on (needs this click as the gesture).
for (const id of ['#btn-play', '#btn-resume']) $(id).addEventListener('click', () => { if ($('#opt-fs').checked) setFullscreen(true); });
$('#btn-next').addEventListener('click', () => game.newMission());
$('#btn-end-menu').addEventListener('click', () => { $('#mission-end').hidden = true; openMenu(); });

buildEnemyChecks();
syncMenu();
input.sensitivity = settings.sens || 1;
input.invertY = !!settings.invert;
loading('Loading physics…');
initPhysics().then(() => loading(null)).catch((e) => { loading(null); msg('Physics failed to load: ' + e.message, true); });

// Dev/test hook.
window.__game = game;
window.__fps = () => fpsAvg;
