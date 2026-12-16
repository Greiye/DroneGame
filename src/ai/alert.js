/* Area alert levels. The map is split into 120 m sectors, each with a level from 0 to 3:
   0 CALM · 1 SUSPICIOUS · 2 ALERT · 3 LOCKDOWN.
   Machines dying, machines spotting someone, gunfire and explosions raise the sector (and a little of
   its neighbours); it cools down over time once things go quiet.
   Higher levels make machines in the sector notice things faster, and from ALERT up the host sends
   hunting reinforcements from the factory, when the pacing director (director.js) allows a wave.
   A scout's call (call()) raises a sector a whole step and sends a wave to the scout's position. */
import { rand } from './rng.js';
const SECTOR = 120;
export const ALERT_NAMES = ['CALM', 'SUSPICIOUS', 'ALERT', 'LOCKDOWN'];

export class AlertMap {
  constructor(game) {
    this.game = game;
    this.cells = new Map(); // key -> { lvl, reinforceT, sent }
  }
  key(x, z) { return `${Math.floor(x / SECTOR)},${Math.floor(z / SECTOR)}`; }
  cell(x, z) { const k = this.key(x, z); let c = this.cells.get(k); if (!c) { c = { lvl: 0, reinforceT: 20, sent: 0, x: (Math.floor(x / SECTOR) + 0.5) * SECTOR, z: (Math.floor(z / SECTOR) + 0.5) * SECTOR }; this.cells.set(k, c); } return c; }
  level(pos) { return this.cells.get(this.key(pos.x, pos.z))?.lvl || 0; }
  raise(pos, amt) {
    const c = this.cell(pos.x, pos.z);
    c.lvl = Math.min(3, c.lvl + amt);
    // Word spreads a little to neighbouring sectors.
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = this.cell(pos.x + dx * SECTOR, pos.z + dz * SECTOR); n.lvl = Math.min(3, n.lvl + amt * 0.25); }
  }
  // A Magpie scout's call (ai/spotters.js): the sector goes up a whole step and the next hunt wave,
  // sent at once when the pacing director allows, heads for where the scout called from.
  call(pos) {
    const c = this.cell(pos.x, pos.z);
    this.raise(pos, Math.floor(c.lvl) + 1 - c.lvl);
    c.callAt = { x: pos.x, z: pos.z }; c.reinforceT = 0;
    this.calls = (this.calls || 0) + 1;
  }
  update(dt) {
    const g = this.game, host = !g.net || g.net.isHost;
    for (const c of this.cells.values()) {
      c.lvl = Math.max(0, c.lvl - dt * (c.lvl > 2 ? 0.008 : 0.015)); // lockdowns linger
      if (!host || (c.lvl < 2 && !c.callAt) || !g.enemies) { c.sent = Math.max(0, c.sent - dt * 0.02); continue; }
      const crowd = g.enemies.list.length >= (g.enemies.targetCount || 40) * 1.25 + 4; // don't flood the map
      const dir = g.director; // pacing (ai/director.js): no new waves while the player recovers
      if ((c.reinforceT -= dt) <= 0 && c.sent < 6 && !crowd && (!dir || dir.allowWave())) {
        const base = c.lvl >= 3 ? 35 : 55;
        c.reinforceT = dir ? dir.delay(base) : base;
        const n = dir ? dir.size(c.lvl >= 3 ? 3 : 2) : c.lvl >= 3 ? 3 : 2;
        dir?.sent();
        const at = c.callAt ? { x: c.callAt.x, y: 0, z: c.callAt.z } : { x: c.x, y: 0, z: c.z }, spread = c.callAt ? 15 : 40;
        c.callAt = null;
        const f = g.warfront?.factoryDoor;
        for (let i = 0; i < n; i++) {
          const e = g.enemies.spawnRandom(g.enemies.pickType(), f ? { near: f, rMin: 4, rMax: 25, behavior: 'hunt' } : { behavior: 'hunt' });
          if (e) { e.heard = new e.position.constructor(at.x + (rand() - 0.5) * spread, 0, at.z + (rand() - 0.5) * spread); e.heard.y = g.world.groundAt(e.heard.x, e.heard.z); e.heardT = 0; }
        }
        c.sent += n;
        if (g.human && this.level(g.human.pos) >= 2) g.hud.toast(`Machine reinforcements dispatched — area ${ALERT_NAMES[Math.floor(c.lvl)]}`, 2000);
      }
    }
  }
}
