/* Bot tools: target identifier, bomb bay, guns, chainsaw, C4. */
import * as THREE from 'three';
import { sfx } from '../core/audio.js';
import { BOLT_TRACER, loadMagazine, looseBolt, magReadout } from '../game/magazine.js';


class Tool {
  constructor(bot, info, key) {
    this.bot = bot; this.game = bot.game; this.info = info; this.part = info.tool; this.kind = info.tool.kind; this.key = key;
  }
  get input() { return this.game.input; }
  update() { return 0; }
  hud() { return ''; }
}

class Target extends Tool {
  hud() { return 'AUTO'; }
}

class BombBay extends Tool {
  constructor(...a) { super(...a); this.max = this.part.ammo; this.ammo = this.max; this.cool = 0; }
  update(dt) {
    this.cool -= dt;
    if (this.input.pressed(this.key) && this.ammo > 0 && this.cool <= 0 && this.bot.alive) {
      this.ammo--;
      this.cool = 0.4;
      const p = this.bot.mesh.pipMount.getWorldPosition(new THREE.Vector3());
      p.y -= 0.08;
      this.game.combat.dropBomb(p, this.bot.preVel.clone(), this.bot);
      this.syncBombs();
    }
    return 0;
  }
  syncBombs() { this.bot.mesh.bombs.forEach((b, i) => { b.visible = i < this.ammo; }); }
  refill() { if (this.ammo < this.max) { this.ammo = this.max; this.syncBombs(); } }
  hud() { return `${this.ammo}/${this.max}`; }
}

/* The Sparrow's crossbows (kind 'gun' kept as the internal id): a magazine of bolts, a reload when it runs dry. */
class Gun extends Tool {
  constructor(...a) { super(...a); this.ammo = this.part.ammo; this.cool = 0; this.reloading = 0; this.flash = 0; }
  update(dt) {
    this.cool -= dt;
    this.flash = Math.max(0, this.flash - dt);
    if (this.reloading > 0) {
      this.reloading -= dt;
      if (this.reloading <= 0) { this.ammo = loadMagazine(this.ammo, this.part.ammo, Infinity).mag; sfx.magIn(); }
      return 0;
    }
    if (this.input.held(this.key) && this.cool <= 0 && this.bot.alive && this.bot.powered) {
      if (this.ammo <= 0) { this.reloading = this.part.reload; return 0; }
      this.fire();
    }
    return 0;
  }
  fire(aim = null) {
    const bot = this.bot, p = this.part;
    const shot = looseBolt(this.ammo);
    if (!shot.fired) return;
    this.ammo = shot.mag;
    this.cool = 1 / p.rate;
    if (shot.reload) this.reloading = p.reload;
    const origin = this.info.muzzle.getWorldPosition(new THREE.Vector3());
    const dir = aim ? aim.clone() : this.game.aimDirection(bot);
    dir.x += (Math.random() - 0.5) * p.spread * 2;
    dir.y += (Math.random() - 0.5) * p.spread * 2;
    dir.z += (Math.random() - 0.5) * p.spread * 2;
    dir.normalize();
    this.game.combat.hitscan(origin, dir, 220, p.damage, bot, false, BOLT_TRACER, 70, null, true);
    bot.body.applyImpulse(dir.clone().multiplyScalar(-p.recoil), true);
    sfx.bolt(p.id === 'tool-revolver');
    if (!aim) this.game.input.rumble(p.id === 'tool-revolver' ? 0.6 : 0.25, 80);
  }
  muzzle() { return this.info.muzzle.getWorldPosition(new THREE.Vector3()); }
  refill() { if (this.reloading <= 0) this.ammo = this.part.ammo; }
  hud() { return magReadout(this.ammo, this.part.ammo, this.reloading > 0); }
}

class Saw extends Tool {
  constructor(...a) { super(...a); this.on = false; }
  update(dt) {
    this.on = this.input.held(this.key) && this.bot.alive && this.bot.powered;
    if (!this.on) return 0;
    const tip = this.info.tip.clone().applyQuaternion(this.bot.q).add(this.bot.pos);
    this.game.combat.sawHit(tip, this.bot.q, this.part.dps, dt, this.bot);
    return 25;
  }
  visual() {
    if (this.info.bar) this.info.bar.position.x = this.on ? (Math.random() - 0.5) * 0.012 : 0;
  }
  hud() { return this.on ? 'REV' : 'HOLD'; }
}

class C4 extends Tool {
  constructor(...a) { super(...a); this.armed = 0; this.used = false; this.blink = 0; }
  update(dt) {
    if (this.used || !this.bot.alive) return 0;
    const near = this.game.nearestThreat(this.bot.pos, this.part.trigger, this.bot);
    if (this.input.pressed(this.key) || (near && this.armed === 0)) this.armed = 0.0001;
    if (this.armed > 0) {
      const before = this.armed;
      this.armed += dt;
      if (Math.floor(before / 0.2) !== Math.floor(this.armed / 0.2)) sfx.beep();
      if (this.armed > 0.6) this.detonate();
    }
    return 0;
  }
  detonate() {
    this.used = true;
    const pos = this.bot.pos.clone();
    this.game.combat.explode(pos, this.part.radius, this.part.damage, this.bot.id);
    this.bot.destroy('C4 detonated');
  }
  visual(dt) {
    this.blink += dt * (this.armed > 0 ? 12 : 2);
    if (this.info.led) this.info.led.visible = Math.sin(this.blink * Math.PI) > 0;
  }
  hud() { return this.used ? 'USED' : this.armed > 0 ? 'ARMED!' : 'PROX'; }
}

class Rocket extends Tool {
  constructor(...a) { super(...a); this.ammo = this.part.ammo; this.cool = 0; }
  update(dt) {
    this.cool -= dt;
    if (this.input.pressed(this.key) && this.ammo > 0 && this.cool <= 0 && this.bot.alive && this.bot.powered) {
      this.ammo--; this.cool = 0.8;
      const bot = this.bot, p = this.part;
      const origin = (this.info.muzzle || this.info.group).getWorldPosition(new THREE.Vector3());
      const dir = this.game.aimDirection(bot);
      this.game.combat.fireRocket(origin.addScaledVector(dir, 0.4), dir.clone().multiplyScalar(55).add(bot.preVel), bot.id, p.damage, p.radius);
      // The launch kick sends the drone reeling.
      bot.body.applyImpulse(dir.clone().multiplyScalar(-p.recoil), true);
      bot.body.applyTorqueImpulse({ x: (Math.random() - 0.5) * 0.6, y: (Math.random() - 0.5) * 0.4, z: (Math.random() - 0.5) * 0.6 }, true);
      bot.blastT = 0.3;
      sfx.shot(true);
      this.game.input.rumble(0.9, 250);
    }
    return 0;
  }
  refill() { this.ammo = this.part.ammo; }
  hud() { return `${this.ammo}/${this.part.ammo}`; }
}

class Emp extends Tool {
  constructor(...a) { super(...a); this.cool = 0; }
  update(dt) {
    this.cool -= dt;
    if (this.input.pressed(this.key) && this.cool <= 0 && this.bot.alive && this.bot.powered) {
      const p = this.part, bot = this.bot;
      this.cool = p.cooldown;
      bot.energy = Math.max(0, bot.energy - bot.stats.energy * p.drain);
      this.game.combat.empFx(bot.pos.clone(), p.radius);
      this.game.empMachines(bot.pos.clone(), p.radius, p.stun);
      this.game.input.rumble(0.5, 200);
    }
    return 0;
  }
  refill() { this.cool = 0; }
  hud() { return this.cool > 0 ? `${Math.ceil(this.cool)}s` : 'READY'; }
}

class Lasso extends Tool {
  constructor(...a) {
    super(...a);
    this.target = null;
    this.line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: '#d8c38a' }));
    this.line.visible = false;
    this.line.frustumCulled = false;
    this.game.scene.add(this.line);
  }
  update(dt) {
    const bot = this.bot, g = this.game;
    if (this.input.pressed(this.key) && bot.alive) {
      if (this.target) { g.releaseTether(this.target); this.target = null; }
      else {
        const dir = g.aimDirection(bot);
        let best = null, bestA = 0.16;
        for (const e of g.enemies?.list || []) {
          const to = e.center.sub(bot.pos);
          if (to.length() > this.part.range) continue;
          const a = dir.angleTo(to);
          if (a < bestA) { bestA = a; best = e; }
        }
        if (best) { this.target = best; this.len = Math.max(3, Math.min(12, best.center.distanceTo(bot.pos))); g.tetherMachine(best, this.len); sfx.beep(); }
      }
    }
    const e = this.target;
    if (e && (!e.alive || !bot.alive)) { this.target = null; }
    if (this.target) {
      const c = e.center, to = c.clone().sub(bot.pos), d = to.length();
      // Rope tension pulls the drone toward heavy machines.
      if (d > this.len) {
        const m = { diver: 2, swarmer: 1, scout: 1, artillery: 30, runner: 5, walker: 7, sniper: 7, crawler: 12, hk: 20, heavy: 35, commander: 200 }[e.type] || 10;
        const share = m / (m + bot.mass * 3);
        bot.body.applyImpulse(to.normalize().multiplyScalar((d - this.len) * 40 * share * dt * bot.mass), true);
      }
      const pos = this.line.geometry.attributes.position;
      pos.setXYZ(0, bot.pos.x, bot.pos.y - 0.1, bot.pos.z); pos.setXYZ(1, c.x, c.y, c.z); pos.needsUpdate = true;
    }
    this.line.visible = !!this.target;
    return this.target ? 6 : 0;
  }
  hud() { return this.target ? 'ROPED' : 'READY'; }
  dispose() { if (this.target) this.game.releaseTether(this.target); this.game.scene.remove(this.line); }
}

// Signal-Lantern relay: set down on the ground below, stays for the rest of the sortie.
class LanternDrop extends Tool {
  constructor(...a) { super(...a); this.ammo = this.part.ammo; this.cool = 0; }
  update(dt) {
    this.cool -= dt;
    if (this.input.pressed(this.key) && this.ammo > 0 && this.cool <= 0 && this.bot.alive) {
      const w = this.game.world, p = this.bot.pos.clone();
      p.y = Math.max(w.groundAt(p.x, p.z), w.waterLevelAt(p.x, p.z));
      if (this.bot.pos.y - p.y > 40) { this.game.hud?.toast('Too high to set a lantern down', 1000); return 0; }
      this.ammo--; this.cool = 0.6;
      this.game.placeLantern(p);
      this.sync();
    }
    return 0;
  }
  sync() { (this.info.lamps || []).forEach((l, i) => { l.visible = i < this.ammo; }); }
  refill() { this.ammo = this.part.ammo; this.sync(); }
  hud() { return `${this.ammo}/${this.part.ammo}`; }
}

// Physick drop: lets a kit fall for whoever is below.
class PhysickDrop extends Tool {
  constructor(...a) { super(...a); this.ammo = this.part.ammo; this.cool = 0; this.n = 0; }
  update(dt) {
    this.cool -= dt;
    if (this.input.pressed(this.key) && this.ammo > 0 && this.cool <= 0 && this.bot.alive && this.game.loot) {
      this.ammo--; this.cool = 0.5;
      const p = this.bot.pos.clone(); p.y -= 0.2;
      this.game.loot.add(`ph${this.game.selfId}-${Date.now()}-${this.n++}`, 'medkit', p, Math.random, true);
      sfx.clamp();
      this.sync();
      this.game.hud?.toast('Physick kit dropped', 900);
    }
    return 0;
  }
  sync() { (this.info.kits || []).forEach((k, i) => { k.visible = i < this.ammo; }); }
  refill() { this.ammo = this.part.ammo; this.sync(); }
  hud() { return `${this.ammo}/${this.part.ammo}`; }
}

// Grapple claw: grab the nearest loot (or body) and carry it; bodies drag along the ground.
class Grapple extends Tool {
  constructor(...a) { super(...a); this.held = null; this.close = 0; }
  update(dt) {
    const bot = this.bot, loot = this.game.loot;
    if (this.input.pressed(this.key) && bot.alive) {
      if (this.held) this.drop();
      else if (loot) {
        const it = loot.nearest(bot.pos, this.part.range);
        if (it) { this.held = it; sfx.clamp(); } else { this.game.hud?.toast('Nothing in reach of the claw', 800); sfx.servo(0.4); }
      }
    }
    const it = this.held;
    if (it && (!loot?.items.has(it.id) || !bot.alive)) { this.held = null; }
    if (this.held) {
      const w = this.game.world, p = bot.pos.clone();
      const gy = w.groundAt(p.x, p.z);
      // Heavy things (bodies) drag; light kit hangs under the claw.
      p.y = it.kind === 'body' ? Math.max(gy, Math.min(p.y - 0.6, gy + 0.3)) : Math.max(gy + 0.02, p.y - 0.35);
      if (it.kind === 'body') p.addScaledVector(bot.forward, -0.6);
      it.falling = false; it.g.position.copy(p); it.pos.copy(p);
      if (it.kind === 'body') bot.body.applyImpulse(bot.preVel.clone().multiplyScalar(-bot.mass * 1.5 * dt), true);
    }
    this.close += ((this.held ? 1 : 0) - this.close) * Math.min(1, 10 * dt);
    return this.held ? (it.kind === 'body' ? 14 : 5) : 0;
  }
  drop() { const it = this.held; this.held = null; sfx.clamp(); if (it?.kind !== 'body') this.game.loot?.fall?.(it); }
  visual() { this.info.claw?.children.forEach((p) => { p.children[0].rotation.z = 0.5 - this.close * 0.6; }); }
  hud() { return this.held ? 'HOLDING' : 'OPEN'; }
  dispose() { this.held = null; }
}

const TOOLS = { target: Target, bomb: BombBay, gun: Gun, saw: Saw, c4: C4, rocket: Rocket, emp: Emp, lasso: Lasso, lantern: LanternDrop, physick: PhysickDrop, grapple: Grapple };
export function createTool(bot, info, key) { return new TOOLS[info.tool.kind](bot, info, key); }
