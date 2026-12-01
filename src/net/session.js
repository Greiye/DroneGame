/* Multiplayer session: syncs players, enemies (host-authoritative), hits and effects over a Transport. */
import * as THREE from 'three';
import { R, phys, GROUPS, own, removeBody } from '../core/physics.js';
import { buildBotMesh } from '../bots/meshes.js';

class RemoteBot {
  constructor(game, id, name, design) {
    this.game = game; this.id = id; this.name = name || 'Pilot'; this.buffer = []; this.alive = true;
    this.position = new THREE.Vector3(0, -1000, 0);
    this.build(design);
  }
  build(design) {
    if (this.mesh) this.dispose();
    this.design = design;
    this.mesh = buildBotMesh(design, { color: '#38bdf8' });
    this.game.scene.add(this.mesh.group);
    this.game.thermal.add(this.mesh.group, 0.55);
    const h = this.mesh.half;
    this.body = phys.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -1000, 0));
    own(phys.world.createCollider(R.ColliderDesc.cuboid(h.x, h.y, h.z).setCollisionGroups(GROUPS.remote), this.body), 'remote', this);
  }
  push(m) {
    this.buffer.push({ t: performance.now(), p: new THREE.Vector3(...m.p), q: new THREE.Quaternion(...m.q), alive: m.a, lvl: m.l || 0 });
    if (this.buffer.length > 12) this.buffer.shift();
  }
  update(dt) {
    const renderT = performance.now() - 110, buf = this.buffer;
    while (buf.length > 2 && buf[1].t <= renderT) buf.shift();
    if (!buf.length) return;
    let p = buf[0].p, q = buf[0].q;
    if (buf.length > 1 && renderT > buf[0].t) {
      const a = buf[0], b = buf[1], k = Math.min(1, (renderT - a.t) / Math.max(1, b.t - a.t));
      p = a.p.clone().lerp(b.p, k); q = a.q.clone().slerp(b.q, k);
    }
    const last = buf[buf.length - 1];
    this.alive = last.alive;
    this.position.copy(p);
    this.mesh.group.visible = this.alive;
    this.mesh.group.position.copy(p);
    this.mesh.group.quaternion.copy(q);
    this.body.setNextKinematicTranslation(this.alive ? p : { x: 0, y: -1000, z: 0 });
    this.body.setNextKinematicRotation(q);
    for (const pr of this.mesh.props) pr.rotation[this.mesh.spinAxis] += (this.alive ? 25 + 60 * last.lvl : 0) * dt;
  }
  dispose() {
    this.game.thermal.remove(this.mesh.group);
    this.game.scene.remove(this.mesh.group);
    removeBody(this.body);
  }
}

export class Session {
  constructor(game, transport) {
    this.game = game;
    this.t = transport;
    this.remotes = new Map();
    this.sendT = 0;
    this.enemyT = 0;
    transport.on('message', (from, msg) => this.onMessage(from, msg));
    transport.on('peer-leave', (id) => this.removeRemote(id));
    transport.on('close', (reason) => game.onNetClosed(reason));
  }
  get isHost() { return this.t.isHost; }
  get selfId() { return this.t.selfId; }
  get code() { return this.t.roomCode; }

  send(msg) { this.t.broadcast(msg); }
  fx(fx) { this.t.broadcast({ t: 'fx', fx }); }

  announce() {
    this.send({ t: 'hello', name: this.game.pilotName, design: this.game.design });
  }

  update(dt) {
    const g = this.game;
    this.sendT -= dt;
    if (this.sendT <= 0) {
      this.sendT = 1 / 15;
      const b = g.bot;
      if (b) {
        const t = b.body.translation(), r = b.body.rotation();
        this.send({ t: 's', p: [+t.x.toFixed(3), +t.y.toFixed(3), +t.z.toFixed(3)], q: [+r.x.toFixed(4), +r.y.toFixed(4), +r.z.toFixed(4), +r.w.toFixed(4)], a: b.alive, l: +(b.loco.level || 0).toFixed(2) });
      } else {
        this.send({ t: 's', p: g.lastPos.toArray(), q: [0, 0, 0, 1], a: false, l: 0 });
      }
    }
    if (this.isHost) {
      this.enemyT -= dt;
      if (this.enemyT <= 0) { this.enemyT = 0.1; this.send({ t: 'en', e: g.enemies.snapshot() }); }
    }
    for (const r of this.remotes.values()) r.update(dt);
  }

  remote(id, name, design) {
    let r = this.remotes.get(id);
    if (!r && design) { r = new RemoteBot(this.game, id, name, design); this.remotes.set(id, r); this.game.onPlayersChanged(); }
    return r;
  }
  removeRemote(id) {
    const r = this.remotes.get(id);
    if (r) { r.dispose(); this.remotes.delete(id); this.game.toast(`${r.name} left`); this.game.onPlayersChanged(); }
  }

  onMessage(from, m) {
    if (!m || typeof m !== 'object') return;
    const g = this.game;
    switch (m.t) {
      case 'hello': {
        const isNew = !this.remotes.has(from);
        const r = this.remote(from, m.name, m.design);
        if (r && !isNew) { r.name = m.name; if (JSON.stringify(r.design) !== JSON.stringify(m.design)) r.build(m.design); }
        if (isNew) g.toast(`${m.name || 'A pilot'} joined`);
        this.t.sendTo(from, { t: 'player', name: g.pilotName, design: g.design });
        if (this.isHost) this.t.sendTo(from, { t: 'welcome', world: g.worldConfig, ff: g.friendlyFire, scores: [...g.scores] });
        break;
      }
      case 'player': {
        const r = this.remote(from, m.name, m.design);
        if (r) { r.name = m.name; if (JSON.stringify(r.design) !== JSON.stringify(m.design)) r.build(m.design); }
        g.onPlayersChanged();
        break;
      }
      case 'welcome': g.onWelcome(m); break;
      case 's': this.remotes.get(from)?.push(m); break;
      case 'en': if (!this.isHost) g.enemies?.applySnapshot(m.e); break;
      case 'ekill': if (!this.isHost) g.enemies?.remoteKill(m.id, m.p, m.s); break;
      case 'hit':
        if (this.isHost) {
          const e = g.enemies.byId(m.id);
          if (e) g.enemies.damage(e, m.d, new THREE.Vector3(...m.i), new THREE.Vector3(...m.p), from);
        }
        break;
      case 'dmg':
        if (g.friendlyFire && g.bot?.alive) g.bot.damage(m.d, `Shot by ${this.remotes.get(from)?.name || 'a player'}`);
        break;
      case 'kill': g.addKill(m.by, m.name); break;
      case 'fx': this.onFx(m.fx); break;
      default: break;
    }
  }

  onFx(f) {
    const c = this.game.combat;
    if (!f) return;
    if (f.t === 'shot') { c.tracer(new THREE.Vector3(...f.a), new THREE.Vector3(...f.b)); c.muzzleFlash(new THREE.Vector3(...f.a), false); }
    else if (f.t === 'boom') c.explode(new THREE.Vector3(...f.p), f.r, f.d, f.s, true);
    else if (f.t === 'bomb') c.dropBomb(new THREE.Vector3(...f.p), new THREE.Vector3(...f.v), null, true);
  }

  close() {
    for (const r of this.remotes.values()) r.dispose();
    this.remotes.clear();
    this.t.close();
  }
}
