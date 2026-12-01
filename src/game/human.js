/* The human operator: first-person shooter with rifle, pistol and grenades. Deploys drones and
   projects a repair aura that recharges, repairs and rearms friendly drones. */
import * as THREE from 'three';
import { R, phys, GROUPS, own, removeBody } from '../core/physics.js';
import { buildHumanoid, buildWeapon, poseHumanoid } from './humanoid.js';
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

function viewModel(kind) {
  const g = new THREE.Group();
  const mat = (c, extra = {}) => new THREE.MeshStandardMaterial({ color: c, metalness: 0.6, roughness: 0.45, ...extra });
  const add = (w, h, d, x, y, z, c, extra) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c, extra)); o.position.set(x, y, z); g.add(o); return o; };
  if (kind === 'rifle') {
    add(0.05, 0.08, 0.5, 0, 0, -0.15, '#24272b');
    add(0.035, 0.12, 0.06, 0, -0.09, -0.12, '#1b1d20');
    add(0.04, 0.09, 0.14, 0, -0.04, 0.14, '#2f3338');
    add(0.045, 0.05, 0.12, 0, 0.07, -0.12, '#0b1218', { roughness: 0.1 });
    add(0.025, 0.025, 0.22, 0, 0.01, -0.48, '#16181b');
    add(0.06, 0.05, 0.08, -0.04, -0.06, 0.0, '#c99a7a', { metalness: 0 });
  } else {
    add(0.035, 0.05, 0.2, 0, 0, -0.08, '#24272b');
    add(0.03, 0.1, 0.05, 0, -0.07, -0.01, '#1b1d20');
    add(0.06, 0.06, 0.08, 0, -0.1, 0.03, '#c99a7a', { metalness: 0 });
  }
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.01, kind === 'rifle' ? -0.6 : -0.2);
  g.add(muzzle);
  g.userData.muzzle = muzzle;
  g.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.userData.noHeat = false; o.userData.heat = 0.5; } });
  return g;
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
    this.vms = { rifle: viewModel('rifle'), pistol: viewModel('pistol') };
    for (const v of Object.values(this.vms)) this.vmGroup.add(v);
    game.camera.add(this.vmGroup);
    this.light = new THREE.SpotLight('#fff6e0', 0, 60, 0.45, 0.5, 1.2);
    this.light.position.set(0.2, -0.1, 0);
    this.light.target.position.set(0, 0, -10);
    game.camera.add(this.light, this.light.target);
    this.showWeapon();
  }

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
    if (this.alive && this.hurtT > 6) this.hp = Math.min(this.maxHp, this.hp + 6 * dt);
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
      const sprint = inp.sprint && inp.moveY > 0.3 && !this.crouch && this.ads < 0.5;
      const speed = swimming ? 2.2 : this.crouch ? 2.2 : sprint ? SPRINT_SPEED : 4.6;
      move.set(inp.moveX, 0, -inp.moveY);
      if (move.lengthSq() > 1) move.normalize();
      move.applyAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw).multiplyScalar(speed);
      this.sprinting = sprint && move.lengthSq() > 1;
      if (inp.jump && (this.grounded || swimming)) { this.vy = swimming ? 3 : 5.2; this.grounded = false; }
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
    this.grounded = this.ctl.computedGrounded();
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
    this.ads += ((active && inp.aim && !this.sprinting ? 1 : 0) - this.ads) * Math.min(1, 14 * dt);
    if (this.reloading > 0) {
      this.reloading -= dt;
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

    // View model sway/bob/recoil.
    this.vmGroup.visible = firstPerson;
    this.bob += dt * sp * 1.6;
    const vm = this.vms[this.weapon];
    const hip = new THREE.Vector3(0.17, -0.17, -0.32), ads = new THREE.Vector3(0, -0.105, -0.26);
    vm.position.lerpVectors(hip, ads, this.ads);
    vm.position.x += Math.sin(this.bob) * 0.012 * (1 - this.ads);
    vm.position.y += Math.abs(Math.cos(this.bob)) * 0.01 * (1 - this.ads) - (this.swapT > 0 ? this.swapT * 0.6 : 0) - (this.reloading > 0 ? 0.08 : 0);
    vm.position.z += this.recoilKick * 0.05;
    vm.rotation.x = this.recoilKick * 0.08 + (this.sprinting ? -0.5 : 0);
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
    if (inp.reload && this.reloading <= 0 && a.mag < W.mag && a.reserve > 0) this.reloading = W.reload;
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
      if (a.mag <= 0) { if (a.reserve > 0) this.reloading = W.reload; else sfx.beep(); return; }
      a.mag--;
      this.cool = 1 / W.rate;
      const spread = (this.ads > 0.5 ? W.adsSpread : W.spread) + this.bloom + (this.vel.length() > 1 ? 0.8 : 0);
      const dir = this.forward;
      const k = Math.tan(spread * DEG);
      dir.add(new THREE.Vector3((Math.random() - 0.5) * k * 2, (Math.random() - 0.5) * k * 2, (Math.random() - 0.5) * k * 2)).normalize();
      const origin = g.camera.position.clone();
      const res = g.combat.hitscan(origin, dir, W.range, W.dmg, this);
      if (res?.headshot) g.hud.toast('HEADSHOT', 500);
      const muzzle = this.vms[this.weapon].userData.muzzle.getWorldPosition(new THREE.Vector3());
      g.combat.muzzleFlash(muzzle, this.weapon === 'rifle');
      sfx.shot(this.weapon === 'pistol');
      this.pitch += W.recoil * DEG * (this.ads > 0.5 ? 0.6 : 1);
      this.yaw += (Math.random() - 0.5) * W.recoil * 0.6 * DEG;
      this.bloom = Math.min(4, this.bloom + 0.35);
      this.recoilKick = 1;
      g.input.rumble(0.25, 60);
      if (a.mag === 0 && a.reserve > 0) this.reloading = W.reload;
    }
  }

  resupply(dt) {
    for (const [k, W] of Object.entries(HUMAN_WEAPONS)) this.ammo[k].reserve = W.reserve;
    this.grenades = GRENADES;
    this.hp = Math.min(this.maxHp, this.hp + 25 * dt);
  }

  damage(d, cause) {
    if (!this.alive || d <= 0) return;
    this.hp -= d;
    this.hurtT = 0;
    this.flash = Math.min(1, this.flash + d / 30);
    this.game.input.rumble(Math.min(1, d / 30), 120);
    if (this.hp <= 0) { this.hp = 0; this.alive = false; this.game.onHumanDown(this, cause); }
  }

  applyCamera(camera) {
    camera.position.copy(this.eye);
    camera.quaternion.setFromEuler(new THREE.Euler(this.pitch + this.recoilKick * 0.01, this.yaw, 0, 'YXZ'));
  }

  dispose() {
    this.game.thermal.remove(this.model.root);
    this.game.scene.remove(this.model.root, this.aura);
    this.game.camera.remove(this.vmGroup, this.light, this.light.target);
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
