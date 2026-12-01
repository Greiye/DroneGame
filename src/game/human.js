/* The human operator: first-person shooter with rifle, pistol and grenades. Deploys drones and
   projects a repair aura that recharges, repairs and rearms friendly drones. */
import * as THREE from 'three';
import { R, phys, GROUPS, own, removeBody } from '../core/physics.js';
import { buildHumanoid, buildWeapon, poseHumanoid } from './humanoid.js';
import { buildViewModel, ViewModelAnimator } from './viewmodel.js';
import { sfx } from '../core/audio.js';

const DEG = Math.PI / 180;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const AURA_RADIUS = 5;

export const HUMAN_WEAPONS = {
  rifle: { name: 'Rifle', mag: 30, reserve: 210, rate: 10, auto: true, dmg: 22, spread: 1.6, adsSpread: 0.35, recoil: 1.1, reload: 2.2, range: 400 },
  pistol: { name: 'Pistol', mag: 12, reserve: 72, rate: 5, auto: false, dmg: 30, spread: 1.2, adsSpread: 0.5, recoil: 1.6, reload: 1.4, range: 200 },
};
const GRENADES = 4;
// Sprint is 1.6x the old 7.2 m/s.
export const SPRINT_SPEED = 11.5;

// Body parts. Damage lowers overall HP (scaled by the part) and that part's own health; a part at 0
// is crippled until healed at the ammo crate. Overall HP reaching 0 is death.
export const BODY_PARTS = {
  head: { name: 'Head', max: 40, mult: 2 },
  torso: { name: 'Torso', max: 100, mult: 1 },
  armL: { name: 'Left arm', max: 50, mult: 0.6 },
  armR: { name: 'Right arm', max: 50, mult: 0.6 },
  legL: { name: 'Left leg', max: 60, mult: 0.6 },
  legR: { name: 'Right leg', max: 60, mult: 0.6 },
};
const PART_WEIGHTS = [['torso', 0.45], ['head', 0.09], ['armL', 0.1], ['armR', 0.1], ['legL', 0.13], ['legR', 0.13]];
const randomPart = () => { let r = Math.random(); for (const [k, w] of PART_WEIGHTS) if ((r -= w) <= 0) return k; return 'torso'; };

// Which part a point hits on a standing / crouching body at `feet` facing `yaw`.
export function partAt(feet, yaw, crouch, point) {
  if (!point) return randomPart();
  const h = point.y - feet.y, k = crouch ? 0.68 : 1;
  const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  const side = point.clone().sub(feet).setY(0).dot(right);
  if (h > 1.47 * k) return 'head';
  if (h < 0.85 * k) return side >= 0 ? 'legR' : 'legL';
  if (Math.abs(side) > 0.19) return side >= 0 ? 'armR' : 'armL';
  return 'torso';
}

export class Human {
  constructor(game, pos, yaw) {
    this.game = game;
    this.id = game.selfId;
    this.hp = 100; this.maxHp = 100;
    this.alive = true;
    this.pos = pos.clone();           // feet
    this.vel = new THREE.Vector3();
    this.yaw = yaw; this.pitch = 0;
    this.vy = 0; this.grounded = false;
    this.crouch = false;
    this.hurtT = 99; this.flash = 0;
    this.ammo = Object.fromEntries(Object.entries(HUMAN_WEAPONS).map(([k, w]) => [k, { mag: w.mag, reserve: w.reserve }]));
    this.grenades = GRENADES;
    this.weapon = 'rifle';
    this.cool = 0; this.reloading = 0; this.bloom = 0; this.recoilKick = 0; this.ads = 0; this.swapT = 0;
    this.anim = { phase: 0, move: 0, aim: 1, run: false };
    this.bob = 0;
    this.parts = Object.fromEntries(Object.keys(BODY_PARTS).map((k) => [k, BODY_PARTS[k].max]));
    this.vma = new ViewModelAnimator();
    this.hurt = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 }; // camera jolt spring
    this.wobble = 0; this.headBob = 0;

    this.model = buildHumanoid('soldier');
    this.model.hand.add(buildWeapon('rifle'));
    game.scene.add(this.model.root);
    game.thermal.add(this.model.root, 0.9);

    this.body = phys.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(pos.x, pos.y + 0.9, pos.z));
    this.collider = own(phys.world.createCollider(R.ColliderDesc.capsule(0.55, 0.3).setCollisionGroups(GROUPS.bot), this.body), 'human', this);
    this.ctl = phys.world.createCharacterController(0.05);
    this.ctl.enableAutostep(0.5, 0.2, false);
    this.ctl.enableSnapToGround(0.5);
    this.ctl.setMaxSlopeClimbAngle(50 * DEG);
    this.ctl.setApplyImpulsesToDynamicBodies(true);

    // Repair aura ring.
    const ring = new THREE.Mesh(new THREE.RingGeometry(AURA_RADIUS - 0.15, AURA_RADIUS, 48), new THREE.MeshBasicMaterial({ color: '#00e5ff', transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2;
    const disc = new THREE.Mesh(new THREE.CircleGeometry(AURA_RADIUS, 48), new THREE.MeshBasicMaterial({ color: '#00e5ff', transparent: true, opacity: 0.08, side: THREE.DoubleSide, depthWrite: false }));
    disc.rotation.x = -Math.PI / 2;
    this.aura = new THREE.Group();
    this.aura.add(ring, disc);
    this.aura.traverse((o) => { o.userData.noHeat = true; });
    game.scene.add(this.aura);

    // First-person view model + flashlight live on the camera.
    this.vmGroup = new THREE.Group();
    this.vms = { rifle: buildViewModel('rifle'), pistol: buildViewModel('pistol') };
    for (const v of Object.values(this.vms)) this.vmGroup.add(v);
    game.camera.add(this.vmGroup);
    this.light = new THREE.SpotLight('#fff6e0', 0, 60, 0.45, 0.5, 1.2);
    this.light.position.set(0.12, -0.08, -1.1);
    this.light.target.position.set(0, 0, -10);
    game.camera.add(this.light, this.light.target);
    // Soft fill so the weapon in your hands stays readable at night (short range: lights only the gun).
    this.vmFill = new THREE.PointLight('#cfd8e6', 0.5, 1.4, 2);
    this.vmFill.position.set(0.05, 0.15, 0.05);
    game.camera.add(this.vmFill);
    this.showWeapon();
  }

  crippled(part) { return this.parts[part] <= 0; }
  get legsHurt() { return (this.crippled('legL') ? 1 : 0) + (this.crippled('legR') ? 1 : 0); }
  get armsHurt() { return (this.crippled('armL') ? 1 : 0) + (this.crippled('armR') ? 1 : 0); }

  get center() { return this.pos.clone().setY(this.pos.y + (this.crouch ? 0.7 : 0.95)); }
  get eye() { return this.pos.clone().setY(this.pos.y + (this.crouch ? 1.1 : 1.62)); }
  get forward() { return new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ')); }

  showWeapon() {
    for (const [k, v] of Object.entries(this.vms)) v.visible = k === this.weapon;
  }

  // inp: human axes; active = player is controlling the human (not the drone).
  update(dt, inp, active, firstPerson) {
    const g = this.game;
    this.hurtT += dt;
    this.flash = Math.max(0, this.flash - dt * 2);
    if (this.alive && this.hurtT > 6) {
      this.hp = Math.min(this.maxHp, this.hp + 6 * dt);
      // Wounded parts heal slowly; crippled ones (0) need the ammo crate's med kit.
      for (const k in this.parts) if (this.parts[k] > 0) this.parts[k] = Math.min(BODY_PARTS[k].max, this.parts[k] + 3 * dt);
    }
    if (!this.alive) { this.vmGroup.visible = false; return; }

    let move = new THREE.Vector3();
    const wl = g.world.waterLevelAt(this.pos.x, this.pos.z);
    const swimming = wl - this.pos.y > 1.3;
    if (active) {
      // Aiming down sights narrows the FOV 75° -> 45°: scale look speed to match so the view
      // does not swim and overshoot while zoomed.
      const zoom = 1 + (Math.tan(22.5 * DEG) / Math.tan(37.5 * DEG) - 1) * this.ads;
      this.yaw -= inp.lookX * zoom;
      this.pitch = clamp(this.pitch - inp.lookY * zoom, -85 * DEG, 85 * DEG);
      this.crouch = inp.crouch && !swimming;
      const legs = this.legsHurt;
      const sprint = inp.sprint && inp.moveY > 0.3 && !this.crouch && this.ads < 0.5 && legs === 0;
      const speed = (swimming ? 2.2 : this.crouch ? 2.2 : sprint ? SPRINT_SPEED : 4.6) * [1, 0.7, 0.5][legs];
      move.set(inp.moveX, 0, -inp.moveY);
      if (move.lengthSq() > 1) move.normalize();
      move.applyAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw).multiplyScalar(speed);
      this.sprinting = sprint && move.lengthSq() > 1;
      if (inp.jump && (this.grounded || swimming) && this.legsHurt < 2) { this.vy = swimming ? 3 : 5.2; this.grounded = false; }
    }
    // Horizontal acceleration feels better than instant velocity.
    this.vel.x += (move.x - this.vel.x) * Math.min(1, (this.grounded ? 12 : 3) * dt);
    this.vel.z += (move.z - this.vel.z) * Math.min(1, (this.grounded ? 12 : 3) * dt);
    this.vy -= 9.81 * dt * (swimming ? 0.2 : 1);
    if (swimming) { this.vy += (wl - 1.4 - this.pos.y) * 3 * dt; this.vy *= 0.9; }
    const desired = { x: this.vel.x * dt, y: this.vy * dt, z: this.vel.z * dt };
    this.ctl.computeColliderMovement(this.collider, desired, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, (c) => {
      const o = g.ownerOf(c); return !o || (o.type !== 'bot' && o.type !== 'grenade' && o.type !== 'bomb');
    });
    const mv = this.ctl.computedMovement();
    const wasGrounded = this.grounded, impact = -this.vy;
    this.grounded = this.ctl.computedGrounded();
    if (this.grounded && !wasGrounded && !swimming && impact > 3) {
      this.vma.land(impact);
      this.hurt.vx -= Math.min(0.8, impact * 0.04);
      if (impact > 10) this.damage((impact - 10) * 7, 'Fell', { part: 'legs' });
    }
    if (this.grounded && this.vy < 0) this.vy = 0;
    const t = this.body.translation();
    const next = { x: t.x + mv.x, y: t.y + mv.y, z: t.z + mv.z };
    this.body.setNextKinematicTranslation(next);
    this.pos.set(next.x, next.y - 0.9, next.z);
    if (this.pos.y < -40) this.damage(999, 'Fell');

    // Weapons.
    this.cool -= dt; this.swapT -= dt;
    this.bloom = Math.max(0, this.bloom - dt * 4);
    this.recoilKick = Math.max(0, this.recoilKick - dt * 10);
    this.ads += ((active && inp.aim && !this.sprinting && this.reloading <= 0 ? 1 : 0) - this.ads) * Math.min(1, 14 * dt);
    if (this.reloading > 0) {
      this.reloading -= dt;
      if (this.reloading > 0 && this.reloadMax) this.reloadP = 1 - this.reloading / this.reloadMax; else this.reloadP = -1;
      if (this.reloading <= 0) {
        const a = this.ammo[this.weapon], W = HUMAN_WEAPONS[this.weapon];
        const take = Math.min(W.mag - a.mag, a.reserve);
        a.mag += take; a.reserve -= take;
      }
    }
    if (active) this.handleWeapons(inp);

    // Body model (visible to others / when piloting the drone).
    const sp = Math.hypot(mv.x, mv.z) / Math.max(dt, 1e-3);
    this.anim.move = Math.min(1, sp / 2);
    this.anim.run = sp > 5;
    this.anim.phase += dt * Math.min(sp, 7) * (this.anim.run ? 2.2 : 3.2);
    this.anim.pilot = g.controlMode === 'drone';
    this.anim.crouch = this.crouch;
    this.anim.aim = 1;
    const m = this.model;
    m.root.position.copy(this.pos);
    m.root.rotation.y = this.yaw;
    poseHumanoid(m, this.anim);
    m.root.visible = !firstPerson;
    this.aura.position.set(this.pos.x, this.pos.y + 0.05, this.pos.z);
    this.aura.visible = !!g.bot;
    this.aura.children[0].material.opacity = 0.35 + Math.sin(performance.now() / 300) * 0.15;

    // View model: recoil springs, look sway, walk/sprint bob, landing dip, reload, swap.
    this.vmGroup.visible = firstPerson;
    const vm = this.vms[this.weapon];
    this.vma.update(vm, {
      kind: this.weapon, dt, ads: this.ads, lookX: active ? inp.lookX : 0, lookY: active ? inp.lookY : 0,
      speed: sp, grounded: this.grounded, sprinting: this.sprinting, crouch: this.crouch,
      reload: this.reloading > 0 ? this.reloadP ?? 0 : -1, swap: Math.max(0, this.swapT / 0.35),
      steady: 1 + this.armsHurt * 0.8 + (this.crippled('head') ? 0.6 : 0) + (this.hp < 30 ? 0.5 : 0),
    });
    // Head bob (limp with a crippled leg) and the hurt-camera spring.
    const moving = this.grounded ? Math.min(1, sp / 4.6) : 0;
    this.headBob += dt * sp * 1.9;
    const calm = 1 - this.ads * 0.75;
    this.camBob = (Math.sin(this.headBob * 2) * 0.022 * (this.sprinting ? 1.6 : 1) - Math.max(0, Math.sin(this.headBob)) * 0.05 * this.legsHurt) * moving * calm;
    this.camRoll = Math.sin(this.headBob) * 0.008 * moving * calm * (this.sprinting ? 1.5 : 1);
    const H = this.hurt;
    for (const ax of ['x', 'y', 'z']) { const v = 'v' + ax; H[v] += (-70 * H[ax] - 11 * H[v]) * dt; H[ax] += H[v] * dt; }
    this.wobble += dt;
    this.light.intensity = this.flashlight ? 40 : 0;
  }

  handleWeapons(inp) {
    const g = this.game;
    if (inp.swap || inp.weapon1 || inp.weapon2) {
      const next = inp.weapon1 ? 'rifle' : inp.weapon2 ? 'pistol' : this.weapon === 'rifle' ? 'pistol' : 'rifle';
      if (next !== this.weapon) { this.weapon = next; this.reloading = 0; this.swapT = 0.35; this.showWeapon(); }
    }
    if (inp.flashlight) this.flashlight = !this.flashlight;
    const W = HUMAN_WEAPONS[this.weapon], a = this.ammo[this.weapon];
    if (inp.reload && this.reloading <= 0 && a.mag < W.mag && a.reserve > 0) this.startReload(W);
    if (inp.grenade && this.grenades > 0 && this.cool <= 0) {
      this.grenades--;
      this.cool = 0.6;
      const dir = this.forward;
      const p = this.eye.addScaledVector(dir, 0.6);
      const v = dir.multiplyScalar(17).add(new THREE.Vector3(0, 3, 0)).add(this.vel);
      g.combat.throwGrenade(p, v, g.selfId);
    }
    const want = W.auto ? inp.fire : inp.firePressed;
    if (want && this.cool <= 0 && this.reloading <= 0 && this.swapT <= 0 && !this.sprinting) {
      if (a.mag <= 0) { if (a.reserve > 0) this.startReload(W); else sfx.beep(); return; }
      a.mag--;
      this.cool = 1 / W.rate;
      const spread = ((this.ads > 0.5 ? W.adsSpread : W.spread) + this.bloom + (this.vel.length() > 1 ? 0.8 : 0)) * [1, 1.8, 2.5][this.armsHurt] + (this.crippled('head') ? 0.6 : 0);
      const dir = this.forward;
      const k = Math.tan(spread * DEG);
      dir.add(new THREE.Vector3((Math.random() - 0.5) * k * 2, (Math.random() - 0.5) * k * 2, (Math.random() - 0.5) * k * 2)).normalize();
      const origin = g.camera.position.clone();
      const res = g.combat.hitscan(origin, dir, W.range, W.dmg, this);
      if (res?.headshot) g.hud.toast('HEADSHOT', 500);
      const muzzle = this.vms[this.weapon].userData.muzzle.getWorldPosition(new THREE.Vector3());
      g.combat.muzzleFlash(muzzle, this.weapon === 'rifle');
      sfx.shot(this.weapon === 'pistol');
      const kick = [1, 1.35, 1.7][this.armsHurt];
      this.pitch += W.recoil * DEG * (this.ads > 0.5 ? 0.5 : 0.8) * kick;
      this.yaw += (Math.random() - 0.5) * W.recoil * 0.6 * DEG * kick;
      this.vma.fire(this.weapon, kick * (this.ads > 0.5 ? 0.6 : 1));
      this.bloom = Math.min(4, this.bloom + 0.35);
      this.recoilKick = 1;
      g.input.rumble(0.25, 60);
      if (a.mag === 0 && a.reserve > 0) this.startReload(W);
    }
  }

  startReload(W) { this.reloadMax = W.reload * (1 + 0.3 * this.armsHurt); this.reloading = this.reloadMax; this.reloadP = 0; }

  resupply(dt) {
    for (const k in this.parts) this.parts[k] = Math.min(BODY_PARTS[k].max, this.parts[k] + 30 * dt);
    for (const [k, W] of Object.entries(HUMAN_WEAPONS)) this.ammo[k].reserve = W.reserve;
    this.grenades = GRENADES;
    this.hp = Math.min(this.maxHp, this.hp + 25 * dt);
  }

  /* opts.part: a BODY_PARTS key, 'blast' (spread over the body), 'legs', or omitted;
     opts.point: hit position (picks the part); opts.from: where the damage came from (camera jolt). */
  damage(d, cause, opts = {}) {
    if (!this.alive || d <= 0) return;
    let part = opts.part;
    if (!part || !(part in BODY_PARTS || part === 'blast' || part === 'legs')) part = partAt(this.pos, this.yaw, this.crouch, opts.point);
    let total;
    if (part === 'blast') {
      for (const [k, f] of [['torso', 0.4], ['legL', 0.2], ['legR', 0.2], ['armL', 0.1], ['armR', 0.1], ['head', 0.05]]) this.hitPart(k, d * f);
      total = d;
    } else if (part === 'legs') {
      this.hitPart('legL', d * 0.5); this.hitPart('legR', d * 0.5);
      total = d * 0.5;
    } else {
      total = d * BODY_PARTS[part].mult * (part === 'head' && this.crippled('head') ? 1.5 : 1);
      this.hitPart(part, d);
    }
    this.hp -= total;
    this.hurtT = 0;
    this.lastHit = part;
    this.flash = Math.min(1, this.flash + total / 30);
    // Camera jolt: snap up and roll away from the hit.
    const j = Math.min(1.2, total / 22) * (part === 'head' ? 1.6 : 1);
    let side = Math.random() - 0.5;
    if (opts.from) side = Math.sign(opts.from.clone().sub(this.pos).dot(new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw)))) || side;
    this.hurt.vx += (0.6 + Math.random() * 0.4) * j;
    this.hurt.vy += (Math.random() - 0.5) * 0.8 * j;
    this.hurt.vz += -side * 1.4 * j;
    this.game.input.rumble(Math.min(1, total / 30), 120);
    if (this.hp <= 0) { this.hp = 0; this.alive = false; this.game.onHumanDown(this, cause); }
  }

  hitPart(k, d) {
    const was = this.parts[k];
    this.parts[k] = Math.max(0, was - d);
    if (was > 0 && this.parts[k] <= 0) this.game.hud.toast(`${BODY_PARTS[k].name.toUpperCase()} CRIPPLED`, 1800);
  }

  applyCamera(camera) {
    const [px, py] = this.vma.camPunch, H = this.hurt, t = this.wobble;
    // Concussion wobble with a crippled head; heavy breathing when badly hurt.
    const daze = (this.crippled('head') ? 1 : 0) + Math.max(0, (30 - this.hp) / 30) * 0.4;
    const wobP = Math.sin(t * 0.9) * 0.02 * daze, wobR = Math.sin(t * 1.3) * 0.035 * daze, wobY = Math.sin(t * 0.7) * 0.012 * daze;
    camera.position.copy(this.eye);
    camera.position.y += this.camBob || 0;
    camera.quaternion.setFromEuler(new THREE.Euler(this.pitch + px + H.x + wobP, this.yaw + py + H.y + wobY, H.z + wobR + (this.camRoll || 0), 'YXZ'));
  }

  dispose() {
    this.game.thermal.remove(this.model.root);
    this.game.scene.remove(this.model.root, this.aura);
    this.game.camera.remove(this.vmGroup, this.light, this.light.target, this.vmFill);
    removeBody(this.body);
    phys.world.removeCharacterController(this.ctl);
  }
}

// Remote players' operators.
export class RemoteHuman {
  constructor(game, id, name) {
    this.game = game; this.id = id; this.name = name;
    this.alive = true; this.buffer = []; this.position = new THREE.Vector3(0, -1000, 0); this.vel = new THREE.Vector3();
    this.anim = { phase: 0, move: 0, aim: 1 };
    this.model = buildHumanoid('soldier');
    this.model.hand.add(buildWeapon('rifle'));
    game.scene.add(this.model.root);
    game.thermal.add(this.model.root, 0.9);
    this.body = phys.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -1000, 0));
    own(phys.world.createCollider(R.ColliderDesc.capsule(0.55, 0.3).setCollisionGroups(GROUPS.remote), this.body), 'rhuman', this);
    const ring = new THREE.Mesh(new THREE.RingGeometry(AURA_RADIUS - 0.15, AURA_RADIUS, 48), new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2;
    ring.userData.noHeat = true;
    this.aura = ring;
    game.scene.add(ring);
  }
  get center() { return this.position.clone().setY(this.position.y + 0.95); }
  push(h) {
    this.buffer.push({ t: performance.now(), p: new THREE.Vector3(h[0], h[1], h[2]), yaw: h[3], alive: !!h[4], pilot: !!h[5], crouch: !!h[6], hasBot: !!h[7] });
    if (this.buffer.length > 12) this.buffer.shift();
  }
  update(dt) {
    const renderT = performance.now() - 110, buf = this.buffer;
    while (buf.length > 2 && buf[1].t <= renderT) buf.shift();
    if (!buf.length) return;
    let p = buf[0].p, yaw = buf[0].yaw;
    if (buf.length > 1 && renderT > buf[0].t) {
      const a = buf[0], b = buf[1], k = Math.min(1, (renderT - a.t) / Math.max(1, b.t - a.t));
      p = a.p.clone().lerp(b.p, k);
      yaw = a.yaw + (((b.yaw - a.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * k;
    }
    const last = buf[buf.length - 1];
    const sp = this.position.distanceTo(p) / Math.max(dt, 1e-3);
    this.vel.copy(p).sub(this.position).divideScalar(Math.max(dt, 1e-3));
    this.position.copy(p);
    this.alive = last.alive;
    this.hasBot = last.hasBot;
    Object.assign(this.anim, { move: Math.min(1, sp / 2), run: sp > 5, pilot: last.pilot, crouch: last.crouch });
    this.anim.phase += dt * Math.min(sp, 7) * 3;
    this.yaw = yaw; this.crouch = !!last.crouch;
    const m = this.model;
    m.root.visible = this.alive;
    m.root.position.copy(p);
    m.root.rotation.y = yaw;
    if (!this.alive) m.root.rotation.z = Math.PI / 2;
    else m.root.rotation.z = 0;
    poseHumanoid(m, this.anim);
    this.body.setNextKinematicTranslation(this.alive ? { x: p.x, y: p.y + 0.9, z: p.z } : { x: 0, y: -1000, z: 0 });
    this.aura.position.set(p.x, p.y + 0.05, p.z);
    this.aura.visible = this.alive && this.hasBot;
  }
  dispose() {
    this.game.thermal.remove(this.model.root);
    this.game.scene.remove(this.model.root, this.aura);
    removeBody(this.body);
  }
}
