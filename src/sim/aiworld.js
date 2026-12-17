/* Headless AI world: runs the real machine brains (Enemy / Enemies, behaviour trees, cover, nav, squad
   radio) on a small flat test ground with Rapier, a fixed 30 Hz step and a seeded random stream, and
   records the decisions they make. Same seed -> same squad decisions, so the replay tests catch any
   change to how the machines think.

   Script: {
     name, kind: 'ai', seed, seconds, difficulty?, behavior?,
     walls: [{ x, z, hx, hz, h? }],                 // boxes the machines can hide behind (and nav around)
     machines: [{ type, at: [x, z], weapons?, behavior?, facing?, broken?, post? }],
     player: { hp?, path: [{ t, at: [x, z], crouch?, sprint? }], shots: [{ t, at: <machine index> | 'nearest', dmg, part?, loud? }] }
   }
   The player is scripted: it walks its path and lands the listed hits (if it can see the machine).
   Call initAiWorld() once (Rapier's WASM) before runAiReplay(). */
import * as THREE from 'three';
import { initPhysics, createWorld, phys, R, GROUPS, own, raycast, GROUP, groups } from '../core/physics.js';
import { Enemies } from '../enemies/enemies.js';
import { CoverMap } from '../ai/cover.js';
import { NavGrid } from '../ai/nav.js';
import { AlertMap } from '../ai/alert.js';
import { setAiRand } from '../ai/rng.js';
import { NoiseBoard } from '../ai/noise.js';
import { stream } from './rng.js';

export const AI_HZ = 30;
const SIGHT = groups(0xffff, GROUP.STATIC);
const r2 = (v) => Math.round(v * 100) / 100;

let ready = false;
export async function initAiWorld() { if (!ready) { await initPhysics(); ready = true; } }

function flatWorld(script) {
  const walls = (script.walls || []).map((w) => ({ cx: w.x, cz: w.z, hx: w.hx, hz: w.hz, h: w.h ?? 3, c: 1, s: 0 }));
  const rnd = stream(script.seed, 'ground');
  return {
    seed: script.seed, bounds: script.bounds || 120, time: 'day', fogDensity: 0, floodY: -Infinity,
    groundAt: () => 0, waterLevelAt: () => -Infinity, waterDepthAt: () => 0, deepAt: () => false,
    buildings: walls, blocks: [], trees: [],
    coverSources: () => ({ boxes: walls, posts: [], props: () => [] }),
    randomGroundPoint: () => new THREE.Vector3((rnd() * 2 - 1) * 100, 0, (rnd() * 2 - 1) * 100),
    walls,
  };
}

// Where the scripted player stands at time t (linear between path points).
function pathAt(path, t) {
  if (!path?.length) return { x: 0, z: 0 };
  let a = path[0];
  for (const b of path) {
    if (b.t >= t) {
      const k = b.t > a.t ? (t - a.t) / (b.t - a.t) : 1;
      return { x: a.at[0] + (b.at[0] - a.at[0]) * k, z: a.at[1] + (b.at[1] - a.at[1]) * k, crouch: a.crouch, sprint: a.sprint };
    }
    a = b;
  }
  return { x: a.at[0], z: a.at[1], crouch: a.crouch, sprint: a.sprint };
}

export function runAiReplay(script) {
  if (!ready) throw new Error('runAiReplay: call initAiWorld() first');
  setAiRand(stream(script.seed, 'ai'));
  try { return simulate(script); } finally { setAiRand(null); }
}

function simulate(script) {
  createWorld();
  phys.world.timestep = 1 / AI_HZ;
  const world = flatWorld(script);
  // Ground and walls.
  const ground = phys.world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(0, -0.5, 0));
  phys.world.createCollider(R.ColliderDesc.cuboid(400, 0.5, 400).setCollisionGroups(GROUPS.static), ground);
  for (const w of world.walls) {
    const b = phys.world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(w.cx, w.h / 2, w.cz));
    own(phys.world.createCollider(R.ColliderDesc.cuboid(w.hx, w.h / 2, w.hz).setCollisionGroups(GROUPS.static), b), 'static', null);
  }

  // The scripted player: a kinematic capsule the machines can see, hear and shoot.
  const P = script.player || {};
  const player = { id: 'p1', hp: P.hp ?? 100, maxHp: P.hp ?? 100, alive: true, pos: new THREE.Vector3(), vel: new THREE.Vector3(), noiseT: 0, crouch: false, sprint: false, hitsTaken: 0, damageTaken: 0, shots: 0, hits: 0 };
  const start = pathAt(P.path, 0);
  player.pos.set(start.x, 0, start.z);
  player.body = phys.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(start.x, 0.9, start.z));
  own(phys.world.createCollider(R.ColliderDesc.capsule(0.55, 0.35).setCollisionGroups(GROUPS.bot), player.body), 'human', player);

  const t0 = { tick: 0 };
  const now = () => r2(t0.tick / AI_HZ);
  const kills = [];
  const hurt = (amount, cause) => {
    if (!player.alive || !(amount > 0)) return;
    player.hp -= amount; player.damageTaken += amount; player.hitsTaken++;
    if (player.hp <= 0) { player.hp = 0; player.alive = false; kills.push({ t: now(), victim: 'player', by: cause }); }
  };
  const fx = () => {};
  const game = {
    headless: true, world, scene: new THREE.Scene(), thermal: { add: fx, remove: fx }, camera: { position: new THREE.Vector3(0, 500, 0) },
    combat: { fx: [], tracer: fx, sparks: fx, explosionFx: fx, spawnDebris: fx, puff: fx, empFx: fx },
    damageOwner: (o, dmg, cause) => { if (o?.type === 'human') hurt(dmg, cause); },
    damageTarget: (t, dmg, cause) => { if (t.kind === 'human') hurt(dmg, cause); },
    enemyBlast: (at, r, dmg, cause) => { const d = at.distanceTo(player.pos.clone().setY(0.9)); if (d < r) hurt(dmg * (1 - d / r), cause); },
    enemyEmp: fx,
    onEnemyKilled: (e, by) => kills.push({ t: now(), victim: `${e.type}#${e.id}`, by: by || 'player' }),
  };
  game.cover = new CoverMap(world);
  game.nav = new NavGrid(world);
  game.noise = new NoiseBoard();
  game.alert = new AlertMap(game); // levels rise and spread; reinforcement waves are left out of AI replays
  const mgr = game.enemies = new Enemies(game, true, { difficulty: script.difficulty || 'veteran', behavior: script.behavior || 'patrol', weapons: {}, types: {}, maxCount: 40 });
  mgr.targetCount = 0; // no respawns: only the scripted machines

  // Machines, with fixed ids so every run names them the same.
  const rec = new Map();
  (script.machines || []).forEach((m, i) => {
    const e = mgr.spawn(m.type, new THREE.Vector3(m.at[0], 0.2, m.at[1]), { id: 101 + i, weapons: m.weapons, behavior: m.behavior });
    if (Number.isFinite(m.facing)) e.yaw = (m.facing * Math.PI) / 180; // degrees; 0 faces -z
    for (const part of m.broken || []) mgr.breakPart(e, part); // start with parts already shot off
    if (m.post) e.holdPost = true; // a sentry: stands at its spawn point instead of wandering
    const r = { name: `${m.type}#${e.id}`, e, actions: [], shots: 0, covers: new Set(), lostTrack: 0, sawPlayerAt: null };
    const fire = e.fire.bind(e);
    e.fire = (...a) => { r.shots++; return fire(...a); };
    rec.set(e.id, r);
  });

  const shots = [...(P.shots || [])].sort((a, b) => a.t - b.t);
  let si = 0;
  const ticks = Math.round((script.seconds || 30) * AI_HZ), dt = 1 / AI_HZ;
  for (t0.tick = 0; t0.tick < ticks; t0.tick++) {
    const t = t0.tick / AI_HZ;
    // Player moves along its path.
    if (player.alive) {
      const p = pathAt(P.path, t);
      const prev = player.pos.clone();
      player.pos.set(p.x, 0, p.z);
      player.vel.copy(player.pos).sub(prev).divideScalar(dt);
      player.crouch = !!p.crouch; player.sprint = !!p.sprint;
      player.body.setNextKinematicTranslation({ x: p.x, y: 0.9, z: p.z });
    }
    player.noiseT = Math.max(0, player.noiseT - dt);
    // Scripted hits: only land if the player can see the machine.
    while (si < shots.length && shots[si].t <= t) {
      const s = shots[si++];
      if (!player.alive) continue;
      const eye = player.pos.clone().setY(player.crouch ? 1.0 : 1.6);
      const aimAt = (e) => e.position.clone().setY(e.position.y + (s.part === 'head' ? 1.65 : s.part === 'legs' ? 0.45 : 1.1) * (e.T.scale || 1));
      const clear = (e) => { const p = aimAt(e), d = p.distanceTo(eye); return !raycast(eye, p.clone().sub(eye).normalize(), d, { groups: SIGHT }); };
      // at: a machine's index in the script, or "nearest" (the closest machine in sight).
      const e = s.at === 'nearest'
        ? mgr.list.filter((m) => m.alive && clear(m)).sort((a, b) => a.position.distanceTo(eye) - b.position.distanceTo(eye))[0]
        : mgr.byId(101 + s.at);
      player.shots++;
      if (!e?.alive || !clear(e)) continue;
      const point = aimAt(e), dir = point.clone().sub(eye);
      player.hits++;
      player.noiseT = s.loud === false ? 0 : 0.6;
      mgr.suppress(eye, point);
      mgr.damage(e, s.dmg, dir.clone().multiplyScalar(2), point, 'player');
    }
    const moved = player.vel.length();
    mgr.targets = player.alive ? [{
      id: player.id, kind: 'human', local: true, alive: true, pos: player.pos.clone().setY(player.crouch ? 0.6 : 0.9), vel: player.vel.clone(),
      vis: player.crouch ? 0.6 : 1, noise: player.noiseT > 0, lit: false, noiseR: player.sprint ? 24 : moved < 0.5 ? 0 : player.crouch ? 5 : 10,
    }] : [];
    mgr.update(dt, game.camera.position);
    phys.world.step();
    // Decision log: every change of action, and what each machine knows.
    for (const r of rec.values()) {
      const e = r.e;
      if (!e.alive) continue;
      const a = e.action || 'Idle';
      if (r.actions.at(-1)?.[1] !== a) r.actions.push([now(), a]);
      if (e.cover?.key) r.covers.add(e.cover.key);
      if (e.visible && r.sawPlayerAt === null) r.sawPlayerAt = now();
    }
    if (!player.alive || ![...rec.values()].some((r) => r.e.alive)) { t0.tick++; break; }
  }

  const machines = {};
  for (const r of rec.values()) {
    const e = r.e;
    machines[r.name] = {
      alive: e.alive, hp: r2(Math.max(0, e.hp)), role: e.role || null, broken: e.broken || 0,
      action: e.alive ? e.action : 'Destroyed', sawPlayerAt: r.sawPlayerAt, shots: r.shots, coverSpots: r.covers.size,
      lastSeen: e.lastSeen ? [r2(e.lastSeen.x), r2(e.lastSeen.z)] : null, at: [r2(e.position.x), r2(e.position.z)],
      actions: r.actions.slice(0, 40).map(([t, a]) => `${t} ${a}`),
      ...(e.calledAt !== undefined ? { calledAt: r2(e.calledAt) } : {}), // a scout that got its call out
    };
  }
  const left = [...rec.values()].filter((r) => r.e.alive).length;
  const out = {
    name: script.name, seed: script.seed, seconds: now(), ticks: t0.tick,
    outcome: !player.alive ? 'player-down' : left === 0 ? 'machines-down' : 'standoff',
    player: { hp: r2(player.hp), shots: player.shots, hits: player.hits, hitsTaken: player.hitsTaken, damageTaken: r2(player.damageTaken) },
    kills, machines,
    ...(game.alert.calls ? { scoutCalls: game.alert.calls, alertHere: r2(game.alert.level(player.pos)) } : {}),
  };
  mgr.clear?.();
  return out;
}
