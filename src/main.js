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
import { Enemies } from './enemies/terminators.js';
import { createTransport, randomRoomCode } from './net/transport.js';
import { Session } from './net/session.js';
import { Builder, loadDesigns } from './ui/builder.js';
import { Hud } from './ui/hud.js';

const $ = (s) => document.querySelector(s);
const FIXED = 1 / 60;
const DEG = Math.PI / 180;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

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
renderer.setPixelRatio(Math.min(1.75, devicePixelRatio));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = settings.shadows !== false;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
const camera = new THREE.PerspectiveCamera(95, innerWidth / innerHeight, 0.05, 4000);
const pipCam = new THREE.PerspectiveCamera(60, 4 / 3, 0.05, 600);
const feed = new Feed(renderer, scene, camera);
feed.setSize(innerWidth, innerHeight, renderer.getPixelRatio());
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  feed.setSize(innerWidth, innerHeight, renderer.getPixelRatio());
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
});

const input = new Input();
input.bindCanvas(canvas);
input.bindStick($('#stick-l'), 'l');
input.bindStick($('#stick-r'), 'r');
input.bindButton($('#btn-fire1'), 'fire1');
input.bindButton($('#btn-fire2'), 'fire2');
input.bindButton($('#btn-action'), 'action');
if (matchMedia('(pointer: coarse)').matches) document.body.classList.add('touch');
addEventListener('touchstart', () => document.body.classList.add('touch'), { once: true, passive: true });

const hud = new Hud();
const builder = new Builder();

// ---------- game state ----------
const game = {
  scene, camera, renderer, input, hud,
  thermal: new Thermal(),
  combat: null, enemies: null, world: null, bot: null, net: null,
  selfId: 'local',
  pilotName: settings.pilot || 'Pilot',
  design: null,
  worldConfig: { kind: 'arena' },
  friendlyFire: false,
  scores: new Map(),
  camMode: settings.cam || 'fpv',
  gimbal: 0,
  heatOn: false,
  blackHot: !!settings.blackHot,
  staticOn: settings.static !== false,
  flightMode: settings.flightMode || 'beginner',
  agl: null,
  running: false,
  paused: false,
  deadAt: 0,
  lastPos: new THREE.Vector3(),

  ownerOf: (c) => (c ? phys.owners.get(c.handle) : null),
  getFocus: () => (game.bot ? game.bot.pos : game.lastPos),
  toast: (m, ms) => hud.toast(m, ms),

  aimDirection(bot) {
    const q = bot.q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), game.gimbal));
    return new THREE.Vector3(0, 0, -1).applyQuaternion(q);
  },

  nearestThreat(pos, r, bot) {
    for (const e of game.enemies?.list || []) if (e.position.distanceTo(pos) < r + 0.8 || e.position.clone().setY(e.position.y + 1).distanceTo(pos) < r) return e;
    if (game.friendlyFire) for (const p of game.net?.remotes.values() || []) if (p.alive && p.position.distanceTo(pos) < r) return p;
    return null;
  },

  hitEnemy(e, dmg, impulse, point) {
    if (!e?.alive) return;
    if (!game.net || game.net.isHost) game.enemies.damage(e, dmg, impulse, point, game.selfId);
    else game.net.send({ t: 'hit', id: e.id, d: dmg, i: impulse.toArray(), p: point.toArray() });
    $('#reticle').style.borderColor = '#ff4d5e';
    clearTimeout(game._hm);
    game._hm = setTimeout(() => { $('#reticle').style.borderColor = ''; }, 120);
  },

  damagePlayer(id, d) {
    if (game.friendlyFire) game.net?.t.sendTo(id, { t: 'dmg', d });
  },

  onEnemyKilled(e, by) {
    const name = by === game.selfId ? game.pilotName : game.net?.remotes.get(by)?.name || 'Pilot';
    game.addKill(by, name);
    game.net?.send({ t: 'kill', by, name });
  },

  addKill(by, name) {
    const s = game.scores.get(by) || { name, kills: 0 };
    s.kills++; s.name = name;
    game.scores.set(by, s);
    if (by === game.selfId) { hud.toast('TERMINATED', 900); input.rumble(0.4, 150); }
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
    sfx.explosion(0);
    game.combat.spawnDebris(meshes, bot.pos.clone(), 4, 0.6);
    game.lastPos.copy(bot.pos);
    bot.dispose();
    game.bot = null;
    game.deadAt = performance.now();
    silenceMotor();
    $('#dead-title').textContent = reason === 'C4 detonated' ? 'BOOM' : 'DESTROYED';
    $('#dead-msg').textContent = reason;
    $('#dead').hidden = false;
    input.rumble(1, 500);
  },

  onWelcome(m) { game._welcome?.(m); },

  onNetClosed(reason) {
    if (!game.running) return;
    hud.toast(reason || 'Disconnected', 4000);
    leaveGame();
    msg(reason || 'Disconnected from the room.', true);
  },
};

// ---------- spawning ----------
function spawnBot() {
  $('#dead').hidden = true;
  if (game.bot) game.bot.dispose();
  const type = resolve(game.design).loco.type;
  const sp = game.world.spawnFor(type);
  // Don't stack players on the same pad.
  if (game.net) sp.pos.x += (Math.random() - 0.5) * 3;
  game.bot = new Bot(game, game.design, sp);
  game.gimbal = (type === 'quad' && (game.flightMode === 'acro' || game.flightMode === '3d') ? 25 : { quad: 14, wing: 0, wheels: -4, boat: -2 }[type]) * DEG;
  camera.fov = game.bot.P.camera.fov;
  camera.updateProjectionMatrix();
  if (game.heatOn && !game.bot.P.camera.thermal) setHeat(false);
  hud.setup(game.bot);
  game.chase = null;
}

function setHeat(on) {
  if (on && !game.bot?.P.camera.thermal) { hud.toast('This camera has no thermal sensor'); return; }
  game.heatOn = on;
  game.thermal.set(on);
}

// ---------- main loop ----------
let acc = 0, last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  input.poll();
  menuPad();
  if (!game.running) return;
  handleActions();

  const simulate = !game.paused || game.net;
  if (simulate) {
    const axes = game.bot ? input.axes(game.bot.type) : null;
    acc += dt;
    let steps = 0;
    while (acc >= FIXED && steps < 4) {
      game.bot?.step(FIXED, axes);
      game.enemies.update(FIXED);
      phys.world.step(phys.events);
      phys.events.drainCollisionEvents(onCollision);
      game.bot?.postStep();
      acc -= FIXED; steps++;
    }
    if (steps === 4) acc = 0;
    game.combat.update(dt);
    game.world.update(dt, game.getFocus());
    game.net?.update(dt);
  }
  const bot = game.bot;
  if (bot) {
    bot.syncMesh(dt);
    if (hud.frame % 4 === 0) {
      const hit = raycast(bot.pos, new THREE.Vector3(0, -1, 0), 500, { excludeBody: bot.body });
      game.agl = hit ? hit.distance + bot.mesh.bottom : null;
    }
    const lvl = bot.alive && bot.powered ? (bot.loco.level ?? 0) : 0;
    motorSound(game.paused ? 0 : lvl, bot.type, bot.tools.some((t) => t.on));
  }
  updateCamera(dt);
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
  if (a.type === 'bot' && b?.type === 'enemy') {
    const bot = a.ref, speed = bot.preVel.length();
    if (speed > 3.5) {
      const dmg = speed * bot.mass * bot.P.frame.ram * 5.5;
      game.hitEnemy(b.ref, dmg, bot.preVel.clone().multiplyScalar(0.6), bot.pos.clone());
      game.combat.sparks(bot.pos.clone(), new THREE.Vector3(0, 1, 0), 10);
    }
  }
}

function handleActions() {
  if (input.pressed('menu')) { $('#menu').hidden ? openMenu() : resume(); }
  if (game.paused) return;
  if (input.pressed('view')) { game.camMode = game.camMode === 'fpv' ? 'chase' : 'fpv'; settings.cam = game.camMode; saveSettings(); }
  if (input.pressed('heat')) setHeat(!game.heatOn);
  if (input.pressed('mode') && game.bot?.type === 'quad') {
    const i = FLIGHT_MODES.findIndex((m) => m.id === game.flightMode);
    const m = FLIGHT_MODES[(i + 1) % FLIGHT_MODES.length];
    game.flightMode = m.id; settings.flightMode = m.id; saveSettings();
    if (game.bot.loco.thr !== undefined) game.bot.loco.thr = Math.max(0, Math.abs(game.bot.loco.thrust) / game.bot.P.loco.thrust);
    hud.toast(`${m.name.toUpperCase()} — ${m.desc}`, 1800);
  }
  if (input.pressed('static')) { game.staticOn = !game.staticOn; settings.static = game.staticOn; saveSettings(); hud.toast(`Analog static ${game.staticOn ? 'on' : 'off'}`, 900); }
  if (input.pressed('respawn') && (!game.bot || !game.bot.alive || performance.now() - game.deadAt > 500)) spawnBot();
  const w = input.takeWheel();
  if (w) game.gimbal = clamp(game.gimbal - w * 0.0006, -80 * DEG, 40 * DEG);
  if (input.held('tiltUp')) game.gimbal = clamp(game.gimbal + 0.02, -80 * DEG, 40 * DEG);
  if (input.held('tiltDown')) game.gimbal = clamp(game.gimbal - 0.02, -80 * DEG, 40 * DEG);
}

// ---------- camera ----------
const chaseCfg = { quad: [3, 1.0], wing: [5, 1.3], wheels: [3.2, 1.2], boat: [4.2, 1.6] };
function updateCamera(dt) {
  const bot = game.bot;
  if (!bot) {
    camera.lookAt(game.lastPos);
    return;
  }
  const s = bot.P.frame.scale;
  if (game.camMode === 'fpv') {
    bot.mesh.camMount.getWorldPosition(camera.position);
    camera.quaternion.copy(bot.q).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), game.gimbal));
    bot.mesh.group.visible = false;
    return;
  }
  bot.mesh.group.visible = true;
  const [dist, height] = chaseCfg[bot.type];
  const fwd = bot.forward; fwd.y = 0;
  if (fwd.lengthSq() < 1e-4) fwd.set(0, 0, -1);
  fwd.normalize();
  const target = bot.pos.clone().addScaledVector(UP, 0.35 * s);
  let desired = bot.pos.clone().addScaledVector(fwd, -dist * s).addScaledVector(UP, height * s);
  // Keep the camera out of walls.
  const toCam = desired.clone().sub(target);
  const len = toCam.length();
  const hit = raycast(target, toCam.normalize(), len, { excludeBody: bot.body, filter: (c) => { const o = game.ownerOf(c); return !o || (o.type !== 'enemy' && o.type !== 'debris' && o.type !== 'prop'); } });
  if (hit) desired = target.clone().addScaledVector(toCam, Math.max(0.3, hit.distance - 0.25));
  if (!game.chase || game.chase.distanceTo(desired) > 30) game.chase = desired.clone();
  else game.chase.lerp(desired, 1 - Math.exp(-8 * dt));
  camera.position.copy(game.chase);
  camera.lookAt(target.addScaledVector(fwd, 2).addScaledVector(UP, Math.tan(game.gimbal) * 2));
}

function updateFeed() {
  const u = feed.u, bot = game.bot;
  const cam = bot?.P.camera;
  const fpv = game.camMode === 'fpv' && bot;
  const ratio = bot ? bot.signalRatio : 0;
  const lost = bot?.lost && bot.alive;
  u.analog.value = fpv && cam.analog && game.staticOn ? 1 : 0;
  let st = 0.05 + 0.9 * smooth(0.55, 1, ratio);
  if (bot && bot.energy < bot.stats.energy * 0.1) st += 0.12;
  if (bot) st += bot.flash * 0.35;
  u.staticAmt.value = lost ? 0.93 : clamp(st, 0, 0.95);
  u.pixelate.value = fpv && !cam.analog && game.staticOn ? smooth(0.7, 1, ratio) * 0.5 : 0;
  feed.frozen = !!(fpv && !cam.analog && lost);
  u.thermal.value = game.heatOn ? 1 : 0;
  u.blackHot.value = game.blackHot ? 1 : 0;
  const wl = game.world ? game.world.waterLevelAt(camera.position.x, camera.position.z) : -Infinity;
  u.underwater.value = camera.position.y < wl ? 1 : 0;
  u.damage.value = bot ? bot.flash : 0;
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
    createWorld(); // physics first, so remote players arriving early have somewhere to live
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
        game.friendlyFire = !!w.ff;
        for (const [id, s] of w.scores || []) game.scores.set(id, s);
      } else {
        game.friendlyFire = $('#ff').checked;
      }
    } else game.selfId = 'local';

    loading('Building world…');
    game.worldConfig = worldConfig;
    game.world = createArena(game);
    game.combat = new Combat(game);
    const isAuthority = !game.net || game.net.isHost;
    game.enemies = new Enemies(game, isAuthority);
    if (isAuthority) game.enemies.populate(14);
    game.scores.set(game.selfId, { name: game.pilotName, kills: game.scores.get(game.selfId)?.kills || 0 });
    spawnBot();
    if (game.net?.isHost) game.net.announce();
    hud.scores(game);
    game.running = true;
    game.paused = false;
    $('#menu').hidden = true;
    $('#hud').hidden = false;
    $('#btn-resume').hidden = false;
    $('#btn-leave').hidden = false;
    $('#btn-play').hidden = true;
    if (game.net) {
      $('#room-info').innerHTML = `Room code: <b>${game.net.code}</b>`;
      hud.toast(game.net.isHost ? `Room ${game.net.code} — share this code` : `Joined room ${game.net.code}`, 4000);
    } else hud.toast('Hunt the terminators · Esc for menu', 3000);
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
  game.enemies?.clear(); game.enemies = null;
  game.combat?.clear(); game.combat = null;
  game.world?.dispose(); game.world = null;
  game.net?.close(); game.net = null;
  game.scores.clear();
  game.thermal.set(false); game.heatOn = false;
  game.thermal.items.clear();
  silenceMotor();
  $('#hud').hidden = true;
  $('#dead').hidden = true;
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
  $('#menu').hidden = false;
  silenceMotor();
}
function resume() {
  if (!game.running) return;
  readMenu();
  $('#menu').hidden = true;
  game.paused = false;
  input.enabled = true;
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
  $('#design-summary').textContent = `${P.loco.name} · ${P.frame.name} frame · ${s.mass.toFixed(2)} kg · ${Math.round(s.topSpeed * 3.6)} km/h · ${s.endurance.toFixed(1)} min${P.tools.length ? ' · ' + P.tools.map((t) => t.name).join(', ') : ''}`;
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
  settings.netKind = $('#net-kind').value;
  settings.wsUrl = $('#ws-url').value.trim();
  saveSettings();
}

$('#design-select').addEventListener('change', (e) => {
  settings.designId = e.target.value; saveSettings(); syncDesigns();
  if (game.running) { spawnBot(); game.net?.announce(); }
});
$('#btn-builder').addEventListener('click', () => {
  $('#menu').hidden = true;
  builder.open(currentDesign(), {
    onSave: (d) => { settings.designId = d.id; saveSettings(); syncDesigns(); msg(`Saved “${d.name}”.`); },
    onClose: () => {
      $('#menu').hidden = false;
      syncDesigns();
      if (game.running) { spawnBot(); game.net?.announce(); }
    },
  });
});
document.querySelectorAll('#mp-seg button').forEach((b) => b.addEventListener('click', () => {
  if (game.running) { msg('Leave the current game to change multiplayer mode.', true); return; }
  readMenu();
  settings.mp = b.dataset.mp; saveSettings(); syncMenu();
}));
$('#net-kind').addEventListener('change', () => { $('#ws-url').hidden = $('#net-kind').value !== 'websocket'; readMenu(); });
['#ws-url', '#pilot'].forEach((s) => $(s).addEventListener('change', readMenu));
['#flight-mode', '#opt-static', '#opt-blackhot', '#opt-shadows'].forEach((s) => $(s).addEventListener('change', readMenu));
$('#btn-play').addEventListener('click', startGame);
$('#btn-resume').addEventListener('click', resume);
$('#btn-leave').addEventListener('click', leaveGame);
$('#btn-respawn').addEventListener('click', spawnBot);
$('#btn-menu').addEventListener('click', openMenu);
$('#btn-view').addEventListener('click', () => { game.camMode = game.camMode === 'fpv' ? 'chase' : 'fpv'; });
$('#btn-heat').addEventListener('click', () => setHeat(!game.heatOn));
$('#btn-boost').addEventListener('pointerdown', () => input.touch.held.add('boost'));
['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => $('#btn-boost').addEventListener(ev, () => input.touch.held.delete('boost')));


syncMenu();
loading('Loading physics…');
initPhysics().then(() => loading(null)).catch((e) => { loading(null); msg('Physics failed to load: ' + e.message, true); });

// Dev/test hook.
window.__game = game;
