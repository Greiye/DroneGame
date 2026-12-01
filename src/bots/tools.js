/* Bot tools: target identifier, bomb bay, guns, chainsaw, C4. */
import * as THREE from 'three';
import { sfx } from '../core/audio.js';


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

class Gun extends Tool {
  constructor(...a) { super(...a); this.ammo = this.part.ammo; this.cool = 0; this.reloading = 0; this.flash = 0; }
  update(dt) {
    this.cool -= dt;
    this.flash = Math.max(0, this.flash - dt);
    if (this.reloading > 0) {
      this.reloading -= dt;
      if (this.reloading <= 0) this.ammo = this.part.ammo;
      return 0;
    }
    if (this.input.held(this.key) && this.cool <= 0 && this.bot.alive && this.bot.powered) {
      if (this.ammo <= 0) { this.reloading = this.part.reload; return 0; }
      this.fire();
    }
    return 0;
  }
  fire() {
    const bot = this.bot, p = this.part;
    this.ammo--;
    this.cool = 1 / p.rate;
    if (this.ammo === 0) this.reloading = p.reload;
    const origin = this.info.muzzle.getWorldPosition(new THREE.Vector3());
    const dir = this.game.aimDirection(bot);
    dir.x += (Math.random() - 0.5) * p.spread * 2;
    dir.y += (Math.random() - 0.5) * p.spread * 2;
    dir.z += (Math.random() - 0.5) * p.spread * 2;
    dir.normalize();
    this.game.combat.hitscan(origin, dir, 220, p.damage, bot);
    bot.body.applyImpulse(dir.clone().multiplyScalar(-p.recoil), true);
    this.game.combat.muzzleFlash(origin, p.id === 'tool-revolver');
    sfx.shot(p.id === 'tool-revolver');
    this.game.input.rumble(p.id === 'tool-revolver' ? 0.6 : 0.25, 80);
  }
  refill() { if (this.reloading <= 0) this.ammo = this.part.ammo; }
  hud() { return this.reloading > 0 ? 'RELOAD' : `${this.ammo}/${this.part.ammo}`; }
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

const TOOLS = { target: Target, bomb: BombBay, gun: Gun, saw: Saw, c4: C4 };
export function createTool(bot, info, key) { return new TOOLS[info.tool.kind](bot, info, key); }
