/* Machine enemies: terminator endoskeletons (GPU-instanced), crawler bots, aerial HK gunships and
   kamikaze FPV drones. The host runs the AI; other peers show interpolated proxies. */
import * as THREE from 'three';
import { R, phys, GROUPS, GROUP, groups, own, removeBody, raycast } from '../core/physics.js';
import { buildHumanoid, buildWeapon, poseHumanoid, HEAT } from '../game/humanoid.js';
import { EnemyFire } from './fire.js';

const DEG = Math.PI / 180;
const LOS_GROUPS = groups(0xffff, GROUP.STATIC);

export const ENEMY_TYPES = {
  walker: { name: 'T-Walker', kind: 'humanoid', style: 'terminator', hp: 100, walk: 1.4, run: 3.8, detect: 120, scale: 1, weapons: ['plasma'], tint: '#a3aab3', keep: [20, 60], weight: 38 },
  runner: { name: 'T-Runner', kind: 'humanoid', style: 'runner', hp: 60, walk: 2.0, run: 8, detect: 90, scale: 0.95, weapons: ['melee', 'emp'], all: true, tint: '#9fb4d4', keep: [0, 1.3], weight: 14 },
  heavy: { name: 'T-Heavy', kind: 'humanoid', style: 'heavy', hp: 420, walk: 1.0, run: 2.3, detect: 140, scale: 1.35, weapons: ['minigun', 'rocket'], tint: '#7a8089', keep: [15, 70], weight: 9 },
  sniper: { name: 'T-Sniper', kind: 'humanoid', style: 'sniper', hp: 80, walk: 1.3, run: 3.2, detect: 260, scale: 1, weapons: ['railgun'], tint: '#b5ad98', keep: [70, 200], weight: 6 },
  commander: { name: 'T-Commander', kind: 'humanoid', style: 'commander', hp: 2500, walk: 1.1, run: 2.6, detect: 200, scale: 1.8, weapons: ['rocket', 'plasma'], all: true, tint: '#c9ccd1', keep: [25, 80], weight: 0, boss: true },
  crawler: { name: 'T-Crawler bot', kind: 'crawler', hp: 180, walk: 3, run: 7, detect: 120, scale: 1, weapons: ['minigun', 'plasma'], tint: '#4b5058', keep: [12, 50], weight: 12 },
  hk: { name: 'Aerial HK', kind: 'flyer', hp: 220, speed: 16, detect: 220, weapons: ['plasma', 'rocket'], all: true, alt: [22, 40], keep: [30, 70], radius: 1.1, weight: 6 },
  swarmer: { name: 'Kamikaze FPV', kind: 'flyer', hp: 12, speed: 30, detect: 200, weapons: ['kamikaze'], alt: [8, 25], keep: [0, 0], radius: 0.35, small: true, weight: 5, group: [3, 5], cap: 0.25 },
};
export const TYPE_IDS = Object.keys(ENEMY_TYPES);
export const TETHER_MASS = { swarmer: 1, runner: 5, walker: 7, sniper: 7, crawler: 12, hk: 20, heavy: 35, commander: 200 };

export const ENEMY_WEAPONS = {
  plasma: { name: 'Plasma rifles', range: 120, gap: 0.14, burst: 3, pause: 1.7, dmg: 9, speed: 75, proj: 'bolt' },
  minigun: { name: 'Miniguns', range: 95, gap: 0.07, burst: 22, pause: 2.4, dmg: 3.2, proj: 'hitscan', spread: 3.5 },
  rocket: { name: 'Rocket launchers', range: 170, gap: 0, burst: 1, pause: 4, dmg: 70, splash: 5, speed: 32, proj: 'rocket', homing: 1.1 },
  railgun: { name: 'Railguns', range: 280, gap: 0, burst: 1, pause: 4.5, charge: 1.4, dmg: 80, proj: 'rail' },
  emp: { name: 'EMP grenades', range: 30, gap: 0, burst: 1, pause: 7, splash: 7, speed: 17, proj: 'emp' },
  melee: { name: 'Melee strikes', range: 1.9, gap: 0, burst: 1, pause: 1.0, dmg: 22, proj: 'melee' },
  kamikaze: { name: 'Kamikaze drones', range: 2.4, gap: 0, burst: 1, pause: 1, dmg: 95, splash: 5, proj: 'kamikaze', always: true },
};

export const DIFFICULTY = {
  recruit: { name: 'Recruit', spread: 6, dmg: 0.6, react: 0.9, lead: 0.3 },
  veteran: { name: 'Veteran', spread: 3, dmg: 1, react: 0.5, lead: 0.7 },
  terminator: { name: 'Terminator', spread: 1.4, dmg: 1.4, react: 0.25, lead: 1 },
};
export const BEHAVIORS = {
  wander: 'Passive — just walk around, never attack',
  patrol: 'Patrol — wander, attack what they see',
  hunt: 'Hunters — track players down',
  swarm: 'Swarm — everything converges on you',
};

// ---------- non-humanoid meshes ----------
const m = (geo, color, opts = {}) => { const o = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, metalness: 0.7, roughness: 0.4, ...opts })); o.castShadow = true; return o; };
const eyeMat = { emissive: '#ff0000', emissiveIntensity: 4 };
function buildCrawler() {
  const g = new THREE.Group();
  const body = m(new THREE.BoxGeometry(1.1, 0.4, 1.6), '#3a3f47'); body.position.y = 0.55; g.add(body);
  for (const x of [-0.62, 0.62]) for (const z of [-0.55, 0, 0.55]) { const w = m(new THREE.CylinderGeometry(0.24, 0.24, 0.18, 12), '#151515'); w.rotation.z = Math.PI / 2; w.position.set(x, 0.24, z); g.add(w); }
  const turret = new THREE.Group(); turret.position.y = 0.85; g.add(turret);
  turret.add(m(new THREE.CylinderGeometry(0.32, 0.38, 0.25, 10), '#2a2d33'));
  const eye = m(new THREE.BoxGeometry(0.3, 0.06, 0.04), '#ff1a1a', eyeMat); eye.position.set(0, 0.05, -0.36); turret.add(eye);
  for (const x of [-0.12, 0.12]) { const b = m(new THREE.CylinderGeometry(0.04, 0.04, 0.8, 8), '#1f2125'); b.rotation.x = Math.PI / 2; b.position.set(x, 0, -0.6); turret.add(b); }
  g.userData.turret = turret;
  return g;
}
function buildFlyer(small) {
  const g = new THREE.Group();
  if (small) {
    g.add(m(new THREE.BoxGeometry(0.18, 0.07, 0.24), '#111'));
    for (const [x, z] of [[0.18, 0.18], [-0.18, 0.18], [0.18, -0.18], [-0.18, -0.18]]) {
      const p = m(new THREE.BoxGeometry(0.28, 0.006, 0.03), '#888'); p.position.set(x, 0.05, z); g.add(p); (g.userData.props ||= []).push(p);
    }
    const eye = m(new THREE.BoxGeometry(0.05, 0.03, 0.02), '#ff1a1a', eyeMat); eye.position.set(0, 0, -0.13); g.add(eye);
    const warhead = m(new THREE.CylinderGeometry(0.05, 0.05, 0.2, 8), '#5a4a2a'); warhead.rotation.x = Math.PI / 2; warhead.position.y = -0.06; g.add(warhead);
    return g;
  }
  const hull = m(new THREE.SphereGeometry(0.9, 14, 10), '#2e3239'); hull.scale.set(1.1, 0.45, 1.5); g.add(hull);
  for (const x of [-1.25, 1.25]) {
    const pod = m(new THREE.CylinderGeometry(0.32, 0.38, 0.5, 12), '#3a3f47'); pod.position.set(x, 0.05, 0); g.add(pod);
    const glow = m(new THREE.CircleGeometry(0.3, 12), '#ffae42', { emissive: '#ff8a00', emissiveIntensity: 3 }); glow.rotation.x = Math.PI / 2; glow.position.set(x, -0.21, 0); glow.userData.heat = 1; g.add(glow);
  }
  const eye = m(new THREE.BoxGeometry(0.5, 0.08, 0.05), '#ff1a1a', eyeMat); eye.position.set(0, 0.05, -1.3); g.add(eye);
  const gun = m(new THREE.CylinderGeometry(0.06, 0.06, 0.9, 8), '#1f2125'); gun.rotation.x = Math.PI / 2; gun.position.set(0, -0.35, -0.8); g.add(gun);
  return g;
}

// ---------- GPU-instanced humanoid renderer ----------
class Instanced {
  constructor(game, style, tint, max) {
    this.tpl = buildHumanoid(style);
    this.max = max;
    this.weapons = {};
    this.meshes = this.tpl.parts.map((p) => this.make(p.mesh.geometry, p.mesh.material, HEAT[p.mat], p.mat === 'chrome' || p.mat === 'gold' ? tint : null));
    this.game = game;
  }
  make(geo, mat, heat, tint) {
    const im = new THREE.InstancedMesh(geo, mat, this.max);
    im.count = 0; im.castShadow = true; im.frustumCulled = false;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (tint) { const c = new THREE.Color(tint); for (let i = 0; i < this.max; i++) im.setColorAt(i, c); }
    im.userData.heat = heat;
    this.gameScene().add(im);
    this.gameThermal().add(im, heat);
    return im;
  }
  gameScene() { return Instanced.scene; }
  gameThermal() { return Instanced.thermal; }
  weaponMesh(kind) {
    if (!this.weapons[kind]) {
      const w = buildWeapon(kind);
      w.updateMatrixWorld(true);
      // Flatten the weapon group into instanced parts with their local matrices.
      this.weapons[kind] = [];
      w.traverse((o) => { if (o.isMesh) this.weapons[kind].push({ im: this.make(o.geometry, o.material, 0.5), local: o.matrixWorld.clone() }); });
    }
    return this.weapons[kind];
  }
  pose(e) {
    const t = this.tpl;
    t.root.position.copy(e.position);
    t.root.rotation.set(0, e.yaw, 0);
    t.root.scale.setScalar(e.T.scale);
    poseHumanoid(t, e.anim);
    t.root.updateMatrixWorld(true);
  }
  render(list, camPos) {
    let n = 0;
    const wCounts = {};
    for (const e of list) {
      if (n >= this.max) break;
      if (e.position.distanceToSquared(camPos) > 700 * 700) continue;
      this.pose(e);
      this.tpl.parts.forEach((p, j) => this.meshes[j].setMatrixAt(n, p.mesh.matrixWorld));
      if (e.weaponModel) {
        const parts = this.weaponMesh(e.weaponModel);
        const k = wCounts[e.weaponModel] || 0;
        const hand = this.tpl.hand.matrixWorld;
        for (const wp of parts) wp.im.setMatrixAt(k, new THREE.Matrix4().multiplyMatrices(hand, wp.local));
        wCounts[e.weaponModel] = k + 1;
      }
      n++;
    }
    for (const im of this.meshes) { im.count = n; im.instanceMatrix.needsUpdate = true; }
    for (const [kind, parts] of Object.entries(this.weapons)) for (const wp of parts) { wp.im.count = wCounts[kind] || 0; wp.im.instanceMatrix.needsUpdate = true; }
  }
  // Real meshes in world space for death debris.
  debris(e) {
    this.pose(e);
    return this.tpl.parts.map((p) => {
      const mesh = new THREE.Mesh(p.mesh.geometry, p.mesh.material);
      p.mesh.matrixWorld.decompose(mesh.position, mesh.quaternion, mesh.scale);
      this.gameScene().add(mesh);
      mesh.userData.keepGeometry = true;
      return mesh;
    });
  }
  dispose() {
    for (const im of [...this.meshes, ...Object.values(this.weapons).flat().map((w) => w.im)]) { this.gameThermal().remove(im); this.gameScene().remove(im); }
  }
}

let nextId = 1;

// ---------- one enemy ----------
class Enemy {
  constructor(mgr, type, pos, opts = {}) {
    this.mgr = mgr;
    this.type = type;
    this.T = ENEMY_TYPES[type];
    this.id = opts.id ?? nextId++;
    this.proxy = !!opts.proxy;
    this.maxHp = this.T.hp * (opts.hpScale || 1);
    this.hp = this.maxHp;
    this.alive = true;
    this.position = pos.clone();
    this.vel = new THREE.Vector3();
    this.yaw = Math.random() * Math.PI * 2;
    this.vy = 0;
    this.state = 'wander';
    this.behavior = opts.behavior || null;
    this.anchor = opts.anchor || null;
    this.target = null; this.lastSeen = null; this.seenT = 99;
    this.thinkT = Math.random() * 0.3; this.idle = Math.random() * 2; this.stuck = 0; this.strafeT = 0; this.strafeDir = 1;
    this.anim = { phase: Math.random() * 10, move: 0, aim: 0, run: false, swing: 0 };
    this.buffer = [];
    this.weapons = (opts.weapons || mgr.pickWeapons(this.T)).map((w) => ({ id: w, W: ENEMY_WEAPONS[w], left: ENEMY_WEAPONS[w].burst, cd: Math.random() * 2, charge: 0 }));
    const gunModel = this.weapons.find((w) => ['plasma', 'minigun', 'rocket', 'railgun'].includes(w.id));
    const guns = ['plasma', 'minigun', 'rocket', 'railgun'];
    this.weaponModel = this.T.kind === 'humanoid' ? (gunModel?.id || (this.proxy ? this.T.weapons.find((w) => guns.includes(w)) : null)) : null;
    this.alt = this.T.alt ? this.T.alt[0] + Math.random() * (this.T.alt[1] - this.T.alt[0]) : 0;
    const s = this.T.scale || 1;
    if (this.T.kind === 'flyer') {
      this.position.y = Math.max(this.position.y, mgr.game.world.groundAt(pos.x, pos.z) + this.alt);
      this.body = phys.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(this.position.x, this.position.y, this.position.z));
      this.collider = own(phys.world.createCollider(R.ColliderDesc.ball(this.T.radius).setCollisionGroups(GROUPS.enemy).setActiveEvents(R.ActiveEvents.COLLISION_EVENTS), this.body), 'enemy', this);
      this.centerY = 0;
    } else {
      this.centerY = this.T.kind === 'crawler' ? 0.5 : 0.95 * s;
      this.body = phys.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(pos.x, pos.y + this.centerY, pos.z));
      const desc = this.T.kind === 'crawler' ? R.ColliderDesc.cuboid(0.6, 0.38, 0.8) : R.ColliderDesc.capsule(0.62 * s, 0.3 * s);
      this.collider = own(phys.world.createCollider(desc.setCollisionGroups(GROUPS.enemy).setActiveEvents(R.ActiveEvents.COLLISION_EVENTS), this.body), 'enemy', this);
    }
    if (this.T.kind !== 'humanoid') {
      this.mesh = this.T.kind === 'crawler' ? buildCrawler() : buildFlyer(this.T.small);
      mgr.game.scene.add(this.mesh);
      mgr.game.thermal.add(this.mesh, 0.85);
    }
    this.sync();
  }

  get center() { return this.position.clone().setY(this.position.y + (this.T.kind === 'flyer' ? 0 : this.centerY)); }
  get eye() { return this.position.clone().setY(this.position.y + (this.T.kind === 'flyer' ? 0 : this.T.kind === 'crawler' ? 0.9 : 1.75 * (this.T.scale || 1))); }
  get forward() { return new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); }

  // ---------- AI ----------
  // Awareness builds up over time; it depends on distance, line of sight, the target's stance,
  // movement and noise, foliage cover, night and fog. Swarm behaviour skips stealth entirely.
  perceive(dtp = 0.3) {
    const mgr = this.mgr, cfg = mgr.cfg, world = mgr.game.world;
    const beh = this.behavior || cfg.behavior;
    const targets = mgr.targets;
    this.aw ||= {};
    if (this.stunT > 0) { this.visible = false; return; }
    if (beh === 'wander' && !this.aggro) { this.target = null; return; }
    const eye = this.eye;
    const night = world.time === 'night' ? 0.5 : world.time === 'dusk' ? 0.8 : 1;
    const fogD = world.fogDensity || 0;
    let best = null, bestScore = Infinity, bestVisible = false;
    for (const t of targets) {
      const key = t.kind + t.id;
      const d = t.pos.distanceTo(eye);
      const range = this.T.detect * 1.3;
      let aw = this.aw[key] || 0;
      if (beh === 'swarm' || (this.aggro && d < this.T.detect * 2 && aw < 1 && this.aggroKey === key)) aw = Math.max(aw, 1);
      const see = d < range && this.canSee(eye, t.pos, d);
      if (see) {
        const fog = Math.exp(-fogD * d * 1.4);
        const light = t.lit ? 1 : night;
        const rate = 2.2 * (t.vis ?? 1) * light * fog * Math.max(0, 1 - d / range) ** 1.2;
        aw += rate * dtp;
      } else aw -= 0.18 * dtp;
      if (t.noise && d < 90) aw += 0.6 * dtp * (1 - d / 90); // heard gunfire
      aw = Math.max(0, Math.min(1.5, aw));
      this.aw[key] = aw;
      if (aw < 1 && !(beh === 'hunt' && aw > 0.2)) continue;
      const visible = see && aw >= 1;
      const score = d * (visible ? 1 : 2.5);
      if (score < bestScore) { bestScore = score; best = t; bestVisible = visible; }
    }
    if (best) {
      const key = best.kind + best.id;
      if (this.targetKey !== key) { this.reactT = DIFFICULTY[cfg.difficulty].react; this.targetKey = key; }
      this.target = best;
      this.visible = bestVisible;
      if (bestVisible || beh === 'swarm') { this.lastSeen = best.pos.clone(); this.seenT = 0; }
      else if ((this.huntT = (this.huntT || 0) - dtp) <= 0) {
        // Investigate roughly where it was noticed.
        this.huntT = 4;
        this.lastSeen = best.pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 25, 0, (Math.random() - 0.5) * 25));
      }
    } else { this.visible = false; if (this.seenT > 8) { this.target = null; this.targetKey = null; } }
  }

  canSee(from, to, d) {
    const dir = to.clone().sub(from);
    const hit = raycast(from, dir.normalize(), d, { groups: LOS_GROUPS });
    return !hit || hit.distance > d - 1.5;
  }

  think(dt) {
    const mgr = this.mgr;
    this.seenT += dt;
    if ((this.thinkT -= dt) <= 0) { this.perceive(0.3 - this.thinkT); this.thinkT = 0.3; }
    // Target snapshots are rebuilt every frame: refresh ours so we aim at where it is now.
    if (this.target) this.target = mgr.targets.find((x) => x.kind + x.id === this.targetKey) || null;
    const t = this.target;
    let goal = null, run = false, face = null;
    this.anim.aim = Math.max(0, this.anim.aim - dt * 2);
    if (t && t.alive) {
      const d = t.pos.distanceTo(this.position);
      const [kMin, kMax] = this.T.keep;
      const see = this.visible;
      if (!see || d > kMax) { goal = this.lastSeen || t.pos; run = d > kMax * 1.5 || this.T.keep[1] < 2; }
      else if (d < kMin) goal = this.position.clone().sub(t.pos).setLength(10).add(this.position);
      else if (this.T.kind === 'humanoid' && this.type === 'walker') {
        if ((this.strafeT -= dt) <= 0) { this.strafeT = 2 + Math.random() * 2; this.strafeDir = Math.random() < 0.5 ? -1 : 1; }
        const side = new THREE.Vector3(-this.forward.z, 0, this.forward.x).multiplyScalar(this.strafeDir * 6);
        goal = this.position.clone().add(side);
      }
      if (see) { face = t.pos; this.anim.aim = 1; this.engage(t, d, dt); }
    } else if (mgr.objective && (this.behavior === 'objective' || mgr.cfg.behavior === 'swarm')) {
      goal = mgr.objective;
    }
    if (!goal && !t) goal = this.wanderGoal(dt);
    return { goal, run, face };
  }

  wanderGoal(dt) {
    const world = this.mgr.game.world;
    if (!this.wp || this.position.distanceTo(this.wp) < 2.5) {
      if ((this.idle -= dt) > 0) return null;
      const base = this.anchor || this.position;
      for (let i = 0; i < 6; i++) {
        const a = Math.random() * Math.PI * 2, d = this.anchor ? 5 + Math.random() * 25 : 15 + Math.random() * 45;
        const p = base.clone().add(new THREE.Vector3(Math.cos(a) * d, 0, Math.sin(a) * d));
        const B = this.mgr.game.world.bounds || 330;
        if (Math.abs(p.x) > B || Math.abs(p.z) > B) continue;
        if (this.T.kind !== 'flyer' && world.waterLevelAt(p.x, p.z) > -Infinity) continue;
        this.wp = p; break;
      }
      this.idle = 1 + Math.random() * 3;
    }
    return this.wp;
  }

  engage(t, d, dt) {
    const mgr = this.mgr, diff = DIFFICULTY[mgr.cfg.difficulty];
    if ((this.reactT -= dt) > 0) return;
    const toT = t.pos.clone().sub(this.position); toT.y = 0;
    const facing = this.T.kind === 'flyer' || this.forward.angleTo(toT.normalize()) < 30 * DEG;
    for (const w of this.weapons) {
      const W = w.W;
      w.cd -= dt;
      if (d > W.range * (W.proj === 'melee' || W.proj === 'kamikaze' ? 1 : 1.05) || !facing) { w.charge = 0; continue; }
      if (w.cd > 0) continue;
      if (W.proj === 'rail' && w.charge < W.charge) {
        w.charge += dt;
        mgr.laser(this, t.pos);
        continue;
      }
      this.fire(w, t, d, diff);
      w.charge = 0;
      w.left--;
      if (w.left <= 0) { w.left = W.burst; w.cd = W.pause * (0.8 + Math.random() * 0.4); } else w.cd = W.gap;
      if (!this.alive) return;
      break; // one weapon per tick
    }
  }

  fire(w, t, d, diff) {
    const W = w.W, mgr = this.mgr, fire = mgr.fire;
    const muzzle = this.T.kind === 'flyer' ? this.position.clone().add(new THREE.Vector3(0, -0.4, 0)) : this.eye.addScaledVector(this.forward, 0.5).add(new THREE.Vector3(0, -0.25, 0));
    const travel = W.speed ? d / W.speed : 0;
    const aim = t.pos.clone().addScaledVector(t.vel || new THREE.Vector3(), travel * diff.lead);
    const dir = aim.sub(muzzle).normalize();
    const spread = (W.spread || 0) + diff.spread;
    dir.add(new THREE.Vector3((Math.random() - 0.5), (Math.random() - 0.5), (Math.random() - 0.5)).multiplyScalar(Math.tan(spread * DEG) * 2)).normalize();
    const dmg = (W.dmg || 0) * diff.dmg;
    switch (W.proj) {
      case 'bolt': fire.spawn('bolt', muzzle, dir.multiplyScalar(W.speed), { dmg }); break;
      case 'rocket': fire.spawn('rocket', muzzle, dir.multiplyScalar(W.speed), { dmg, splash: W.splash, target: t, homing: W.homing }); break;
      case 'emp': { const v = dir.multiplyScalar(W.speed); v.y += 4; fire.spawn('emp', muzzle, v, { splash: W.splash }); break; }
      case 'hitscan': fire.hitscan(muzzle, dir, W.range, dmg, 'line'); break;
      case 'rail': fire.hitscan(muzzle, dir, W.range, dmg, 'rail'); break;
      case 'melee': this.anim.swing = 1.2; mgr.game.damageTarget(t, dmg, 'Torn apart'); break;
      case 'kamikaze': mgr.game.enemyBlast(this.position.clone(), W.splash, dmg, 'Kamikaze drone'); mgr.kill(this, null, null, true, true); break;
      default: break;
    }
  }

  // ---------- movement ----------
  update(dt) {
    if (this.proxy) return this.interpolate(dt);
    if (this.stunT > 0) {
      this.stunT -= dt;
      if (this.T.kind === 'flyer') { this.vel.y -= 9.8 * dt; this.position.addScaledVector(this.vel, dt); const gy = this.mgr.game.world.groundAt(this.position.x, this.position.z) + 0.5; if (this.position.y < gy) { this.mgr.kill(this, null, null, false, true); return; } this.body.setNextKinematicTranslation(this.position); }
      this.anim.aim = 0; this.anim.move = 0;
      this.sync(dt);
      return;
    }
    if (this.tether) return this.tethered(dt);
    const { goal, run, face } = this.think(dt);
    if (!this.alive) return;
    if (this.T.kind === 'flyer') return this.fly(dt, goal, face);
    const ctl = this.mgr.controller;
    let vel = new THREE.Vector3();
    const speed = run ? this.T.run : this.T.walk;
    if (goal) {
      const dir = goal.clone().sub(this.position); dir.y = 0;
      if (dir.lengthSq() > 0.25) vel = dir.normalize().multiplyScalar(speed);
    }
    const lookAt = face || (vel.lengthSq() > 0.01 ? this.position.clone().add(vel) : null);
    if (lookAt) {
      const want = Math.atan2(-(lookAt.x - this.position.x), -(lookAt.z - this.position.z));
      const dy = ((want - this.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      this.yaw += Math.sign(dy) * Math.min(Math.abs(dy), 3 * dt);
      if (!face && Math.abs(dy) > 1) vel.multiplyScalar(0.3);
    }
    this.vy = Math.max(-20, this.vy - 9.81 * dt);
    const desired = { x: vel.x * dt, y: this.vy * dt, z: vel.z * dt };
    ctl.computeColliderMovement(this.collider, desired, R.QueryFilterFlags.EXCLUDE_SENSORS);
    const mv = ctl.computedMovement();
    if (ctl.computedGrounded()) {
      if (this.vy < -10 && this.mgr.isHost) this.mgr.damage(this, (-this.vy - 8) * 12, new THREE.Vector3(0, 2, 0), this.position.clone(), this.droppedBy || null);
      this.vy = 0;
    }
    const tr = this.body.translation();
    const next = { x: tr.x + mv.x, y: tr.y + mv.y, z: tr.z + mv.z };
    this.body.setNextKinematicTranslation(next);
    this.position.set(next.x, next.y - this.centerY, next.z);
    this.vel.set(mv.x / dt, mv.y / dt, mv.z / dt);
    const want = Math.hypot(desired.x, desired.z), got = Math.hypot(mv.x, mv.z);
    if (want > 0.001 && got < want * 0.3) { if ((this.stuck += dt) > 1.2) { this.wp = null; this.idle = 0; this.stuck = 0; if (this.lastSeen) this.lastSeen = null; } }
    else this.stuck = 0;
    if (this.position.y < -60) this.mgr.kill(this, null, null, true);
    this.animate(dt, got / dt, run);
  }

  // Roped by a drone's lasso: dragged toward (or hung beneath) the drone.
  tethered(dt) {
    const tt = this.tether;
    const anchor = tt.anchor();
    if (!anchor || (tt.t -= dt) <= 0) { this.tether = null; return; }
    const c = this.center;
    const to = anchor.clone().sub(c);
    const d = to.length();
    const ground = this.mgr.game.world.groundAt(this.position.x, this.position.z);
    const k = Math.min(1, 6 / (TETHER_MASS[this.type] || 10)); // light machines are easy to drag
    let next = this.position.clone();
    if (d > tt.len) next.addScaledVector(to.normalize(), (d - tt.len) * k);
    else if (this.T.kind !== 'flyer') next.y = Math.max(ground, next.y - 4 * dt);
    if (this.T.kind !== 'flyer') next.y = Math.max(ground, next.y);
    this.vy = (next.y - this.position.y) / Math.max(dt, 1e-3);
    this.position.copy(next);
    this.body.setNextKinematicTranslation({ x: next.x, y: next.y + this.centerY, z: next.z });
    this.anim.move = 1; this.anim.run = true; this.anim.aim = 0;
    this.animate(dt, 4, true);
  }

  fly(dt, goal, face) {
    const world = this.mgr.game.world;
    const p = this.position;
    let target = goal ? goal.clone() : p.clone();
    const ground = world.groundAt(p.x, p.z);
    if (this.target && face) {
      if (this.type === 'swarmer') target = this.target.pos.clone();
      else { target = this.target.pos.clone(); target.y += 10; const off = p.clone().sub(this.target.pos).setY(0).setLength(this.T.keep[0] + 10); target.add(off); }
    } else target.y = ground + this.alt;
    target.y = Math.max(target.y, ground + (this.type === 'swarmer' && this.target ? 0.5 : 4));
    const want = target.sub(p);
    const dist = want.length();
    const speed = this.T.speed * (this.target ? 1 : 0.5);
    const desired = dist > 0.5 ? want.multiplyScalar(Math.min(speed, dist * 2) / dist) : new THREE.Vector3();
    // Climb over obstacles ahead.
    if (desired.lengthSq() > 1) {
      const ahead = raycast(p, desired.clone().normalize(), Math.max(6, desired.length() * 0.8), { groups: LOS_GROUPS });
      if (ahead) desired.y = Math.max(desired.y, speed * 0.8);
    }
    this.vel.lerp(desired, Math.min(1, 2.5 * dt));
    p.addScaledVector(this.vel, dt);
    this.body.setNextKinematicTranslation(p);
    const look = face || (this.vel.lengthSq() > 1 ? p.clone().add(this.vel) : null);
    if (look) {
      const wantYaw = Math.atan2(-(look.x - p.x), -(look.z - p.z));
      const dy = ((wantYaw - this.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      this.yaw += Math.sign(dy) * Math.min(Math.abs(dy), 2.5 * dt);
    }
    this.animate(dt, this.vel.length(), false);
  }

  interpolate(dt) {
    const renderT = performance.now() - 120, buf = this.buffer;
    while (buf.length > 2 && buf[1].t <= renderT) buf.shift();
    if (!buf.length) return;
    let p = buf[0].p, yaw = buf[0].yaw;
    if (buf.length > 1 && renderT > buf[0].t) {
      const a = buf[0], b = buf[1], k = Math.min(1, (renderT - a.t) / Math.max(1, b.t - a.t));
      p = a.p.clone().lerp(b.p, k);
      yaw = a.yaw + (((b.yaw - a.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * k;
    }
    const last = buf[buf.length - 1];
    const prev = this.position.clone();
    this.position.copy(p);
    this.yaw = yaw;
    this.anim.aim = last.aim ? 1 : 0;
    this.body.setNextKinematicTranslation({ x: p.x, y: p.y + this.centerY, z: p.z });
    this.animate(dt, prev.distanceTo(p) / Math.max(dt, 1e-3), last.run);
  }

  animate(dt, speed, run) {
    const a = this.anim;
    a.move = Math.min(1, speed / 1.2);
    a.run = run || speed > 3;
    a.phase += dt * Math.min(speed, 8) * (a.run ? 2.2 : 3.4);
    a.swing = Math.max(0, a.swing - dt * 4);
    this.sync(dt);
  }

  sync(dt = 0) {
    if (!this.mesh) return;
    this.mesh.position.copy(this.position);
    this.mesh.rotation.set(0, this.yaw, 0);
    if (this.T.kind === 'flyer') {
      this.mesh.rotation.x = -Math.min(0.5, this.vel.length() * 0.02);
      for (const p of this.mesh.userData.props || []) p.rotation.y += 60 * dt;
    }
  }

  remove() {
    if (this.mesh) { this.mgr.game.thermal.remove(this.mesh); this.mgr.game.scene.remove(this.mesh); }
    removeBody(this.body);
  }
}

// ---------- manager ----------
export class Enemies {
  constructor(game, isHost, cfg) {
    this.game = game;
    this.isHost = isHost;
    this.cfg = cfg;
    this.list = [];
    this.targetCount = 0;
    this.respawnT = 0;
    this.targets = [];
    this.objective = null;
    this.hpScale = 1;
    this.fire = new EnemyFire(game);
    this.renderers = {};
    this.lasers = [];
    Instanced.scene = game.scene;
    Instanced.thermal = game.thermal;
    this.controller = phys.world.createCharacterController(0.05);
    this.controller.enableAutostep(0.45, 0.25, false);
    this.controller.enableSnapToGround(0.6);
    this.controller.setMaxSlopeClimbAngle(50 * DEG);
    this.controller.setApplyImpulsesToDynamicBodies(true);
  }

  renderer(type) {
    const T = ENEMY_TYPES[type];
    if (!this.renderers[type]) this.renderers[type] = new Instanced(this.game, T.style, T.tint, Math.max(64, (this.cfg.maxCount || 100) + 40));
    return this.renderers[type];
  }

  pickWeapons(T) {
    const on = (w) => this.cfg.weapons[w] !== false || ENEMY_WEAPONS[w].always;
    const list = T.weapons.filter(on);
    if (!list.length) return this.cfg.weapons.melee !== false && T.kind === 'humanoid' ? ['melee'] : [];
    if (T.all) return list;
    const main = [list[Math.floor(Math.random() * list.length)]];
    if (T.kind === 'humanoid' && this.cfg.weapons.melee !== false && !main.includes('melee')) main.push('melee');
    return main;
  }

  pickType() {
    const n = (t) => this.list.filter((e) => e.type === t).length;
    const pool = TYPE_IDS.filter((t) => ENEMY_TYPES[t].weight > 0 && this.cfg.types[t] !== false
      && !(ENEMY_TYPES[t].cap && n(t) >= ENEMY_TYPES[t].cap * Math.max(this.targetCount, 20) * (this.cfg.typeBoost?.[t] || 1)));
    if (!pool.length) return 'walker';
    let r = Math.random() * pool.reduce((s, t) => s + ENEMY_TYPES[t].weight * (this.cfg.typeBoost?.[t] || 1), 0);
    for (const t of pool) { r -= ENEMY_TYPES[t].weight * (this.cfg.typeBoost?.[t] || 1); if (r <= 0) return t; }
    return pool[0];
  }

  populate(count) {
    this.targetCount = count;
    while (this.list.length < count) this.spawnRandom();
  }

  spawn(type, pos, opts = {}) {
    if (this.list.length >= (this.cfg.maxCount || 100) + 60) return null;
    const e = new Enemy(this, type, pos, { hpScale: this.hpScale, ...opts });
    this.list.push(e);
    return e;
  }

  spawnRandom(type = this.pickType(), opts = {}) {
    let p = null;
    for (let i = 0; i < 10 && !p; i++) {
      const c = opts.near ? opts.near.clone().add(new THREE.Vector3().setFromCylindricalCoords(opts.rMin + Math.random() * (opts.rMax - opts.rMin), Math.random() * Math.PI * 2, 0)) : null;
      const B = this.game.world.bounds || 330;
      const q = c && Math.abs(c.x) < B && Math.abs(c.z) < B && this.game.world.waterLevelAt(c.x, c.z) === -Infinity ? c.setY(this.game.world.groundAt(c.x, c.z)) : this.game.world.randomGroundPoint();
      if (!q) continue;
      if (!opts.near && this.targets.some((t) => t.pos.distanceTo(q) < 70)) continue;
      p = q;
    }
    if (!p) return null;
    const T = ENEMY_TYPES[type];
    if (T.group) {
      const n = T.group[0] + Math.floor(Math.random() * (T.group[1] - T.group[0] + 1));
      let first = null;
      for (let i = 0; i < n; i++) { const e = this.spawn(type, p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 6, 0, (Math.random() - 0.5) * 6)), opts); first ||= e; }
      return first;
    }
    return this.spawn(type, p.add(new THREE.Vector3(0, 0.2, 0)), opts);
  }

  spawnWave(n, near, behavior = 'swarm') {
    for (let i = 0; i < n; i++) this.spawnRandom(this.pickType(), { near, rMin: 90, rMax: 170, behavior });
  }

  update(dt, camPos) {
    const near = (e) => this.targets.some((t) => t.pos.distanceToSquared(e.position) < 300 * 300);
    this.tick = (this.tick || 0) + 1;
    for (const e of [...this.list]) {
      if (!e.alive) continue;
      if (e.proxy) { e.update(dt); continue; }
      // Stagger AI: nearby machines run at 30 Hz, distant ones at 10 Hz, spread across steps.
      e.acc = (e.acc || 0) + dt;
      const every = near(e) ? 2 : 6;
      if ((this.tick + e.id) % every) continue;
      e.update(Math.min(e.acc, 0.12));
      e.acc = 0;
    }
    if (this.isHost && this.list.length < this.targetCount) {
      if ((this.respawnT -= dt) <= 0) { this.spawnRandom(); this.respawnT = 2.5; }
    }
    this.fire.update(dt);
  }

  render(camPos) {
    const byType = {};
    for (const e of this.list) if (e.alive && e.T.kind === 'humanoid') (byType[e.type] ||= []).push(e);
    for (const t of Object.keys({ ...byType, ...this.renderers })) this.renderer(t).render(byType[t] || [], camPos);
    for (const l of this.lasers) this.game.scene.remove(l);
    this.lasers.length = 0;
    for (const req of this.laserReq || []) {
      const g = new THREE.BufferGeometry().setFromPoints([req.a, req.b]);
      const line = new THREE.Line(g, new THREE.LineBasicMaterial({ color: '#ff2020', transparent: true, opacity: 0.6 }));
      this.game.scene.add(line);
      this.lasers.push(line);
    }
    this.laserReq = [];
  }

  laser(e, to) { (this.laserReq ||= []).push({ a: e.eye, b: to.clone() }); }

  // Host only. Returns true if the enemy died.
  damage(e, amount, impulse, point, by) {
    if (!e.alive) return false;
    e.hp -= amount;
    e.aggro = true;
    // Being hit reveals the nearest player to the machine.
    let near = null, nd = Infinity;
    for (const t of this.targets) { const d = t.pos.distanceTo(e.position); if (d < nd) { nd = d; near = t; } }
    if (near) { e.aw ||= {}; e.aw[near.kind + near.id] = 1.2; e.aggroKey = near.kind + near.id; }
    if (e.hp <= 0) { this.kill(e, impulse, point); this.game.onEnemyKilled(e, by); return true; }
    if (impulse && e.T.kind !== 'flyer') e.vy = Math.max(e.vy, Math.min(4, impulse.y * 0.3));
    return false;
  }

  kill(e, impulse, point, silent, explode) {
    if (!e.alive) return;
    e.alive = false;
    const idx = this.list.indexOf(e);
    if (idx >= 0) this.list.splice(idx, 1);
    if (!silent || explode) {
      const center = point || e.center;
      const strength = impulse ? Math.min(14, 3 + impulse.length()) : 5;
      let meshes;
      if (e.T.kind === 'humanoid') meshes = this.renderer(e.type).debris(e);
      else { meshes = []; e.mesh.traverse((o) => { if (o.isMesh) meshes.push(o); }); }
      this.game.combat.spawnDebris(meshes, center, strength, 0.85);
      if (e.T.kind === 'flyer') this.game.combat.explosionFx(e.position.clone(), e.T.small ? 2 : 4);
    }
    e.remove();
    if (this.isHost) this.game.net?.send({ t: 'ekill', id: e.id, p: (point || e.position).toArray().map((v) => +v.toFixed(2)), s: impulse ? impulse.length() : 5, x: explode ? 1 : 0 });
  }

  byId(id) { return this.list.find((e) => e.id === id); }

  // EMP: stun machines in range; kamikaze drones drop out of the sky.
  emp(pos, r, secs, by) {
    for (const e of [...this.list]) {
      if (!e.alive || e.center.distanceTo(pos) > r) continue;
      e.stunT = secs * (e.T.boss ? 0.3 : 1);
      e.vel.set(0, 0, 0);
      this.damage(e, e.T.small ? 999 : 12, new THREE.Vector3(0, 1, 0), e.center, by);
    }
  }
  tether(e, anchor, len, secs, by) { if (e?.alive) { e.tether = { anchor, len, t: secs }; e.droppedBy = by; } }
  release(e) { if (e) e.tether = null; }

  // ---------- networking ----------
  snapshot() {
    const r = (v) => Math.round(v * 10) / 10;
    return this.list.map((e) => [e.id, TYPE_IDS.indexOf(e.type), r(e.position.x), r(e.position.y), r(e.position.z), Math.round(e.yaw * 100) / 100, (e.anim.aim > 0.5 ? 1 : 0) | (e.anim.run ? 2 : 0) | (e.stunT > 0 ? 4 : 0), Math.round((e.hp / e.maxHp) * 9)]);
  }
  applySnapshot(arr) {
    const seen = new Set(), now = performance.now();
    for (const [id, ti, x, y, z, yaw, flags, hp] of arr) {
      seen.add(id);
      let e = this.byId(id);
      if (!e) { e = new Enemy(this, TYPE_IDS[ti], new THREE.Vector3(x, y, z), { id, proxy: true, weapons: [] }); this.list.push(e); }
      e.hp = (hp / 9) * e.maxHp;
      e.buffer.push({ t: now, p: new THREE.Vector3(x, y, z), yaw, aim: flags & 1, run: !!(flags & 2) });
      if (e.buffer.length > 10) e.buffer.shift();
    }
    for (const e of [...this.list]) if (!seen.has(e.id)) this.kill(e, null, null, true);
  }
  remoteKill(id, p, s, x) {
    const e = this.byId(id);
    if (e) this.kill(e, new THREE.Vector3(0, s, 0), new THREE.Vector3(...p), false, !!x);
  }

  clear() {
    for (const e of this.list) e.remove();
    this.list = [];
    for (const r of Object.values(this.renderers)) r.dispose();
    this.renderers = {};
    this.fire.clear();
    for (const l of this.lasers) this.game.scene.remove(l);
    phys.world.removeCharacterController(this.controller);
  }
}
