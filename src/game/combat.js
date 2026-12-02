/* Weapons, explosions, debris and visual effects. */
import * as THREE from 'three';
import { R, phys, GROUPS, own, removeBody, raycast, v3 } from '../core/physics.js';
import { sfx } from '../core/audio.js';

function radialTexture(inner, outer) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, inner); grd.addColorStop(1, outer);
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Combat {
  constructor(game) {
    this.game = game;
    this.fx = [];
    this.bombs = [];
    this.grenades = [];
    this.rockets = [];
    this.debris = [];
    this.sawAccum = new Map();
    this.flashTex = radialTexture('rgba(255,240,200,1)', 'rgba(255,120,20,0)');
    this.smokeTex = radialTexture('rgba(90,90,90,0.8)', 'rgba(60,60,60,0)');
    this.sparkMat = new THREE.PointsMaterial({ color: '#ffd27a', size: 0.12, transparent: true, depthWrite: false });
  }
  get scene() { return this.game.scene; }

  // ---------- guns ----------
  hitscan(origin, dir, range, damage, shooter, remote = false) {
    const hit = raycast(origin, dir, range, {
      excludeBody: shooter?.body,
      filter: (c) => { const o = this.game.ownerOf(c); return !o || (o.type !== 'bomb' && o.type !== 'grenade'); },
    });
    const end = hit ? hit.point : origin.clone().addScaledVector(dir, range);
    this.tracer(origin, end);
    if (hit) { this.sparks(hit.point, hit.normal, 8); sfx.hit(); }
    this.game.enemies?.suppress(origin, end);
    if (remote) return null;
    this.game.enemies?.noise(origin, 70);
    let headshot = false;
    if (hit?.owner) {
      const o = hit.owner;
      if (o.type === 'enemy') {
        const e = o.ref;
        headshot = e.T.kind === 'humanoid' && hit.point.y > e.headY;
        this.game.hitEnemy(e, damage * (headshot ? 2.5 : 1), dir.clone().multiplyScalar(damage * 0.05), hit.point);
      } else if (o.type === 'remote') this.game.damagePlayer(o.ref.id, damage, 'b');
      else if (o.type === 'rhuman') this.game.damagePlayer(o.ref.id, damage, 'h');
      else if (o.type === 'core') this.game.hitCore(o.ref, damage);
      else if (o.type === 'gate') this.game.gates?.damage(o.ref, damage, true);
      else if (o.type === 'merc') this.game.hitMerc(o.ref, damage);
      else if (o.type === 'vine') { this.game.world.removeVine?.(o.ref); this.game.net?.send({ t: 'cut', p: hit.point.toArray(), r: 1 }); this.leaves(hit.point); }
      else if (o.type === 'prop' || o.type === 'debris') hit.collider.parent()?.applyImpulseAtPoint(dir.clone().multiplyScalar(damage * 0.03), hit.point, true);
    }
    this.game.net?.fx({ t: 'shot', a: origin.toArray().map((v) => +v.toFixed(2)), b: end.toArray().map((v) => +v.toFixed(2)) });
    return { hit, headshot };
  }

  // Physics push + fireball, no damage.
  blast(pos, radius, power = 150) {
    this.explosionFx(pos, radius);
    this.game.enemies?.noise(pos, 90);
    const cam = this.game.camera.position;
    sfx.explosion(cam.distanceTo(pos));
    this.game.input.rumble(Math.max(0.15, 1 - cam.distanceTo(pos) / 60), 300);
    const seen = new Set();
    phys.world.intersectionsWithShape(pos, { x: 0, y: 0, z: 0, w: 1 }, new R.Ball(radius), (c) => {
      const b = c.parent();
      if (!b || !b.isDynamic() || seen.has(b.handle)) return true;
      seen.add(b.handle);
      const bp = v3(b.translation());
      const k = Math.max(0, 1 - bp.distanceTo(pos) / radius);
      const dir = bp.sub(pos).normalize(); dir.y += 0.4; dir.normalize();
      b.applyImpulse(dir.multiplyScalar(Math.min(b.mass(), 30) * 16 * k * Math.min(2, power / 150)), true);
      return true;
    });
    if (this.game.bot) this.game.bot.blastT = 0.4;
  }

  // ---------- explosions (player weapons) ----------
  explode(pos, radius, damage, sourceId, remote = false) {
    this.blast(pos, radius, damage);
    // Our own bot and operator take blast damage (always from our own, from others only with friendly fire).
    if (sourceId === this.game.selfId || !remote || this.game.friendlyFire) {
      const own = sourceId === this.game.selfId ? 0.3 : 0.6;
      const bot = this.game.bot;
      if (bot?.alive) {
        const d = bot.pos.distanceTo(pos);
        if (d < radius) bot.damage(damage * Math.pow(1 - d / radius, 2) * own * (1 - bot.stats.armor), 'Blown up');
      }
      const h = this.game.human;
      if (h?.alive) {
        const d = h.center.distanceTo(pos);
        if (d < radius) h.damage(damage * Math.pow(1 - d / radius, 2) * own * 1.2, 'Caught in a blast', { part: 'blast', from: pos });
      }
    }
    if (remote) {
      for (const b of [...this.bombs, ...this.grenades]) if (b.remote && v3(b.body.translation()).distanceTo(pos) < 4) b.done = true;
      return;
    }
    for (const e of this.game.enemies.list) {
      const d = e.center.distanceTo(pos);
      if (d < radius + 0.5) {
        const k = 1 - Math.min(1, d / radius);
        const dir = e.position.clone().sub(pos).normalize(); dir.y += 0.6;
        this.game.hitEnemy(e, damage * (0.3 + 0.7 * k), dir.normalize().multiplyScalar(6 + 10 * k), pos);
      }
    }
    this.game.mission?.blastCores(pos, radius, damage);
    for (const m of this.game.mercs?.list || []) { const d = m.center.distanceTo(pos); if (d < radius) this.game.hitMerc(m, damage * (1 - d / radius)); }
    if (this.game.world.cut?.(pos, radius * 0.5)) this.game.net?.send({ t: 'cut', p: pos.toArray(), r: radius * 0.5 });
    this.game.net?.fx({ t: 'boom', p: pos.toArray().map((v) => +v.toFixed(2)), r: radius, d: damage, s: sourceId });
  }

  // ---------- bombs & grenades ----------
  dropBomb(pos, vel, owner, remote = false) {
    const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.07, 4, 8), new THREE.MeshStandardMaterial({ color: '#3f4a2a' }));
    this.scene.add(mesh);
    const body = phys.world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(pos.x, pos.y, pos.z)
      .setLinvel(vel.x, vel.y, vel.z).setCcdEnabled(true).setAngularDamping(2));
    const bomb = { mesh, body, owner: owner?.id, t: 0, remote, done: false };
    own(phys.world.createCollider(R.ColliderDesc.ball(0.05).setMass(0.3).setCollisionGroups(GROUPS.proj)
      .setActiveEvents(R.ActiveEvents.COLLISION_EVENTS), body), 'bomb', bomb);
    this.bombs.push(bomb);
    this.game.thermal.add(mesh, 0.3);
    if (!remote) this.game.net?.fx({ t: 'bomb', p: pos.toArray(), v: vel.toArray() });
    return bomb;
  }
  bombContact(bomb) {
    if (bomb.t > 0.12 && !bomb.done && !bomb.remote) this.detonate(bomb);
  }
  detonate(bomb) {
    bomb.done = true;
    this.explode(v3(bomb.body.translation()), 7, 180, bomb.owner);
  }

  throwGrenade(pos, vel, ownerId, remote = false) {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), new THREE.MeshStandardMaterial({ color: '#3b4a2c', roughness: 0.7 }));
    this.scene.add(mesh);
    const body = phys.world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(pos.x, pos.y, pos.z)
      .setLinvel(vel.x, vel.y, vel.z).setCcdEnabled(true).setAngularDamping(1).setLinearDamping(0.1));
    const g = { mesh, body, owner: ownerId, t: 0, fuse: 2.6, remote, done: false };
    own(phys.world.createCollider(R.ColliderDesc.ball(0.07).setMass(0.4).setRestitution(0.35).setFriction(0.8)
      .setCollisionGroups(GROUPS.proj), body), 'grenade', g);
    this.grenades.push(g);
    this.game.thermal.add(mesh, 0.4);
    if (!remote) this.game.net?.fx({ t: 'gren', p: pos.toArray(), v: vel.toArray() });
    return g;
  }

  // ---------- chainsaw ----------
  sawHit(tip, q, dps, dt, shooter) {
    const hitEnemies = new Set();
    phys.world.intersectionsWithShape(tip, q, new R.Cuboid(0.15, 0.15, 0.32), (c) => {
      const o = this.game.ownerOf(c);
      if (!o) return true;
      if (o.type === 'enemy' && !hitEnemies.has(o.ref)) {
        hitEnemies.add(o.ref);
        this.game.hitEnemy(o.ref, dps * dt, shooter.forward.multiplyScalar(0.3), tip);
        if (Math.random() < 0.5) this.sparks(tip, new THREE.Vector3(0, 1, 0), 4);
      } else if (o.type === 'remote' || o.type === 'rhuman') {
        const key = o.ref.id + o.type;
        const acc = (this.sawAccum.get(key) || 0) + dps * dt;
        if (acc > 10) { this.game.damagePlayer(o.ref.id, acc, o.type === 'rhuman' ? 'h' : 'b'); this.sawAccum.set(key, 0); } else this.sawAccum.set(key, acc);
      } else if (o.type === 'merc') {
        this.game.hitMerc(o.ref, dps * dt);
      } else if (o.type === 'vine') {
        this.game.world.removeVine?.(o.ref); this.leaves(tip);
      } else if (o.type === 'core') {
        this.game.hitCore(o.ref, dps * dt);
        if (Math.random() < 0.4) this.sparks(tip, new THREE.Vector3(0, 1, 0), 3);
      } else if (o.type === 'prop' || o.type === 'debris') {
        c.parent()?.applyImpulse(shooter.forward.multiplyScalar(0.4), true);
        if (Math.random() < 0.3) this.sparks(tip, new THREE.Vector3(0, 1, 0), 3);
      } else if (o.type !== 'bot' && Math.random() < 0.2) this.sparks(tip, new THREE.Vector3(0, 1, 0), 2);
      return true;
    }, undefined, undefined, undefined, shooter.body);
  }

  // ---------- debris ----------
  spawnDebris(meshes, center, strength, heat = 0.8) {
    for (const m of meshes) {
      m.updateWorldMatrix(true, false);
      const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
      m.matrixWorld.decompose(p, q, s);
      m.geometry.computeBoundingBox();
      const size = m.geometry.boundingBox.getSize(new THREE.Vector3()).multiply(s);
      const off = m.geometry.boundingBox.getCenter(new THREE.Vector3()).multiply(s).applyQuaternion(q);
      m.removeFromParent();
      this.scene.add(m);
      m.position.copy(p); m.quaternion.copy(q); m.scale.copy(s);
      const body = phys.world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(p.x + off.x, p.y + off.y, p.z + off.z).setRotation(q).setLinearDamping(0.1));
      own(phys.world.createCollider(R.ColliderDesc.cuboid(Math.max(0.03, size.x / 2), Math.max(0.03, size.y / 2), Math.max(0.03, size.z / 2))
        .setDensity(400).setFriction(0.8).setCollisionGroups(GROUPS.debris), body), 'debris', null);
      const dir = p.clone().sub(center); dir.y = Math.abs(dir.y) + 0.5; dir.normalize();
      body.applyImpulse(dir.multiplyScalar(strength * body.mass() * (0.6 + Math.random() * 0.8)), true);
      body.setAngvel({ x: (Math.random() - 0.5) * 12, y: (Math.random() - 0.5) * 12, z: (Math.random() - 0.5) * 12 }, true);
      // Mesh pivot differs from geometry centre; keep that offset.
      const d = { mesh: m, body, t: 0, heat, local: off.clone().applyQuaternion(q.clone().invert()).negate() };
      this.game.thermal.remove(m);
      this.game.thermal.add(m, heat);
      this.debris.push(d);
    }
    while (this.debris.length > 160) this.removeDebris(this.debris.shift());
  }
  removeDebris(d) {
    this.game.thermal.remove(d.mesh);
    this.scene.remove(d.mesh);
    removeBody(d.body);
  }

  // ---------- effects ----------
  tracer(a, b) {
    const g = new THREE.BufferGeometry().setFromPoints([a, b]);
    const line = new THREE.Line(g, new THREE.LineBasicMaterial({ color: '#ffe08a', transparent: true, opacity: 0.9 }));
    this.scene.add(line);
    this.fx.push({ obj: line, life: 0.08, max: 0.08, kind: 'fade' });
  }
  sparks(p, n, count) {
    const pts = [], vel = [];
    for (let i = 0; i < count; i++) {
      pts.push(p.clone());
      vel.push(n.clone().multiplyScalar(2 + Math.random() * 3).add(new THREE.Vector3((Math.random() - 0.5) * 4, Math.random() * 3, (Math.random() - 0.5) * 4)));
    }
    const g = new THREE.BufferGeometry().setFromPoints(pts);
    const obj = new THREE.Points(g, this.sparkMat);
    this.scene.add(obj);
    this.fx.push({ obj, life: 0.4, max: 0.4, kind: 'sparks', vel });
  }
  muzzleFlash(p, big) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.flashTex, blending: THREE.AdditiveBlending, depthWrite: false }));
    s.position.copy(p); s.scale.setScalar(big ? 0.6 : 0.35);
    const light = new THREE.PointLight('#ffb347', big ? 8 : 4, 6);
    light.position.copy(p);
    this.scene.add(s, light);
    this.fx.push({ obj: s, life: 0.05, max: 0.05, kind: 'fade' }, { obj: light, life: 0.06, max: 0.06, kind: 'light', base: light.intensity });
  }
  explosionFx(pos, radius) {
    const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.flashTex, blending: THREE.AdditiveBlending, depthWrite: false }));
    flash.position.copy(pos);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshBasicMaterial({ color: '#ff8c2a', transparent: true }));
    ball.position.copy(pos);
    const light = new THREE.PointLight('#ff9d4d', 60, radius * 6);
    light.position.copy(pos);
    this.scene.add(flash, ball, light);
    this.game.thermal.add(ball, 1);
    this.fx.push(
      { obj: flash, life: 0.35, max: 0.35, kind: 'grow', size: radius * 3 },
      { obj: ball, life: 0.6, max: 0.6, kind: 'ball', size: radius * 0.8 },
      { obj: light, life: 0.5, max: 0.5, kind: 'light', base: 60 },
    );
    for (let i = 0; i < 10; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.smokeTex, transparent: true, depthWrite: false }));
      s.position.copy(pos).add(new THREE.Vector3((Math.random() - 0.5) * radius * 0.6, Math.random() * radius * 0.3, (Math.random() - 0.5) * radius * 0.6));
      s.userData.rise = 1 + Math.random() * 2;
      this.scene.add(s);
      this.fx.push({ obj: s, life: 3 + Math.random() * 2, max: 5, kind: 'smoke', size: radius * (0.6 + Math.random() * 0.6) });
    }
  }

  // Player rocket: flies straight, explodes on contact.
  fireRocket(pos, vel, ownerId, dmg, radius, remote = false) {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.35, 8), new THREE.MeshStandardMaterial({ color: '#4a4f3a' }));
    mesh.geometry.rotateX(Math.PI / 2);
    const flame = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.flashTex, blending: THREE.AdditiveBlending, depthWrite: false }));
    flame.scale.setScalar(0.5);
    this.scene.add(mesh, flame);
    this.game.thermal.add(mesh, 1);
    this.rockets.push({ mesh, flame, pos: pos.clone(), vel: vel.clone(), owner: ownerId, dmg, radius, life: 6, remote, smokeT: 0 });
    if (!remote) this.game.net?.fx({ t: 'rkt', p: pos.toArray().map((v) => +v.toFixed(2)), v: vel.toArray().map((v) => +v.toFixed(2)), d: dmg, r: radius });
  }
  leaves(pos) {
    const pts = [], vel = [];
    for (let i = 0; i < 14; i++) { pts.push(pos.clone()); vel.push(new THREE.Vector3((Math.random() - 0.5) * 4, Math.random() * 3, (Math.random() - 0.5) * 4)); }
    const obj = new THREE.Points(new THREE.BufferGeometry().setFromPoints(pts), new THREE.PointsMaterial({ color: '#4f7a33', size: 0.08 }));
    this.scene.add(obj);
    this.fx.push({ obj, life: 0.8, max: 0.8, kind: 'sparks', vel });
  }

  empFx(pos, radius) {
    const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), new THREE.MeshBasicMaterial({ color: '#7dd3fc', wireframe: true, transparent: true }));
    ball.position.copy(pos);
    const light = new THREE.PointLight('#7dd3fc', 30, radius * 4);
    light.position.copy(pos);
    this.scene.add(ball, light);
    this.fx.push({ obj: ball, life: 0.6, max: 0.6, kind: 'ball', size: radius }, { obj: light, life: 0.4, max: 0.4, kind: 'light', base: 30 });
    sfx.beep();
  }
  puff(pos) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.smokeTex, transparent: true, depthWrite: false }));
    s.position.copy(pos); s.userData.rise = 0.5;
    this.scene.add(s);
    this.fx.push({ obj: s, life: 1.2, max: 1.2, kind: 'smoke', size: 0.8 });
  }

  update(dt) {
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      r.life -= dt;
      r.vel.y -= 1.5 * dt;
      const step = r.vel.clone().multiplyScalar(dt), len = step.length();
      const bot = this.game.bot;
      const hit = len > 0 ? raycast(r.pos, step.clone().divideScalar(len), len, { excludeBody: bot && bot.id === r.owner ? bot.body : undefined, filter: (c) => { const o = this.game.ownerOf(c); return !o || (o.type !== 'bomb' && o.type !== 'grenade'); } }) : null;
      if (hit || r.life <= 0) {
        const at = hit ? hit.point : r.pos;
        if (!r.remote) this.explode(at, r.radius, r.dmg, r.owner);
        this.game.thermal.remove(r.mesh);
        this.scene.remove(r.mesh, r.flame);
        this.rockets.splice(i, 1);
        continue;
      }
      r.pos.add(step);
      r.mesh.position.copy(r.pos); r.mesh.lookAt(r.pos.clone().add(r.vel));
      r.flame.position.copy(r.pos).addScaledVector(r.vel.clone().normalize(), -0.25);
      if ((r.smokeT -= dt) <= 0) { r.smokeT = 0.04; this.puff(r.pos.clone()); }
    }
    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const g = this.grenades[i];
      g.t += dt;
      if (!g.done && g.t >= g.fuse) { g.done = true; if (!g.remote) this.explode(v3(g.body.translation()), 7, 220, g.owner); }
      if (g.done || g.t > g.fuse + 1) {
        this.game.thermal.remove(g.mesh); this.scene.remove(g.mesh); removeBody(g.body);
        this.grenades.splice(i, 1);
        continue;
      }
      const t = g.body.translation();
      g.mesh.position.set(t.x, t.y, t.z);
    }
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i];
      f.life -= dt;
      const k = Math.max(0, f.life / f.max);
      const o = f.obj;
      if (f.kind === 'fade') o.material.opacity = k;
      else if (f.kind === 'light') o.intensity = f.base * k;
      else if (f.kind === 'grow') { o.scale.setScalar(f.size * (1.2 - k)); o.material.opacity = k; }
      else if (f.kind === 'ball') { o.scale.setScalar(f.size * (1.1 - k * 0.7)); o.material.opacity = k; }
      else if (f.kind === 'smoke') { o.position.y += o.userData.rise * dt; o.scale.setScalar(f.size * (1.6 - k)); o.material.opacity = k * 0.7; }
      else if (f.kind === 'sparks') {
        const a = o.geometry.attributes.position;
        f.vel.forEach((v, j) => { v.y -= 9.8 * dt; a.setXYZ(j, a.getX(j) + v.x * dt, a.getY(j) + v.y * dt, a.getZ(j) + v.z * dt); });
        a.needsUpdate = true;
      }
      if (f.life <= 0) {
        this.scene.remove(o);
        if (f.kind === 'ball') this.game.thermal.remove(o);
        o.geometry?.dispose();
        if (o.material && o.material !== this.sparkMat) o.material.dispose();
        this.fx.splice(i, 1);
      }
    }
    for (let i = this.bombs.length - 1; i >= 0; i--) {
      const b = this.bombs[i];
      b.t += dt;
      if (!b.done && b.t > 8) { if (b.remote) b.done = true; else this.detonate(b); }
      if (b.done) {
        this.game.thermal.remove(b.mesh);
        this.scene.remove(b.mesh);
        removeBody(b.body);
        this.bombs.splice(i, 1);
        continue;
      }
      const t = b.body.translation(), r = b.body.rotation();
      b.mesh.position.set(t.x, t.y, t.z);
      b.mesh.quaternion.set(r.x, r.y, r.z, r.w);
    }
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.t += dt;
      if (d.t > 30) { this.removeDebris(d); this.debris.splice(i, 1); continue; }
      if (Math.floor(d.t) !== Math.floor(d.t - dt)) this.game.thermal.setHeat(d.mesh, Math.max(0.2, d.heat * (1 - d.t / 20)));
      if (d.body.isSleeping()) continue;
      const t = d.body.translation(), r = d.body.rotation();
      d.mesh.quaternion.set(r.x, r.y, r.z, r.w);
      d.mesh.position.set(t.x, t.y, t.z).add(d.local.clone().applyQuaternion(d.mesh.quaternion));
    }
  }

  clear() {
    for (const f of this.fx) this.scene.remove(f.obj);
    for (const b of [...this.bombs, ...this.grenades]) { this.scene.remove(b.mesh); removeBody(b.body); }
    this.grenades = [];
    for (const d of this.debris) this.removeDebris(d);
    this.fx = []; this.bombs = []; this.debris = [];
  }
}
