/* Hacking, modelled loosely on a penetration test:
   1. RECON    — port-scan the machine and fingerprint its services (nmap-style).
   2. EXPLOIT  — pick an exploit that fits one of the services you found. Wrong guesses are noisy.
   3. PAYLOAD  — once you have a shell, choose what to do with it:
                 IFF rewrite (it fights for you), kill switch (it shuts down), or a beacon implant
                 (you see it through walls; quiet).
   The machine runs intrusion detection: a TRACE meter rises while you're connected (faster on
   hardened models and after failed exploits). At 100% you are traced: the link drops, you take a
   feedback shock and nearby machines learn where you are.
   Machine drones speak MAVLink with no authentication; walkers still ship telnet with default
   credentials; heavies are hardened (SSH, signed firmware, a firewall). The Iron Margrave is air-gapped.
   NPC hackers run the same profiles without the UI. */
import * as THREE from 'three';
import { raycast, groups, GROUP } from '../core/physics.js';
import { sfx } from '../core/audio.js';

const LINK = 90;  // m: deck radio range once a session is open
const RELAY = 60; // m: a flying Sparrow within this of the target relays the link

export const EXPLOITS = {
  'default-creds': { name: 'Default credentials (admin:admin)', time: 1.6, svc: ['telnet', 'http'] },
  'weak-key': { name: 'Crack weak SSH key (512-bit RSA)', time: 3.6, svc: ['ssh'] },
  'mqtt-noauth': { name: 'Publish to unauthenticated MQTT topic', time: 1.8, svc: ['mqtt'] },
  'mav-inject': { name: 'Inject MAVLink commands (no signing)', time: 1.4, svc: ['mavlink'] },
  'unsigned-fw': { name: 'Push unsigned firmware update', time: 4.2, svc: ['fwupd'] },
  'can-spoof': { name: 'Spoof CAN bus frames', time: 2.6, svc: ['canbus'] },
  'overflow': { name: 'Stack overflow in web admin (CVE-2029-4410)', time: 3, svc: ['http'] },
};
export const SERVICES = {
  telnet: { port: 23, banner: 'telnetd BusyBox 1.21' },
  ssh: { port: 22, banner: 'OpenSSH 6.2 (legacy keys)' },
  http: { port: 8080, banner: 'skynetd-admin/0.9 httpd' },
  mqtt: { port: 1883, banner: 'MQTT 3.1 broker, anonymous' },
  mavlink: { port: 14550, banner: 'MAVLink v1 telemetry (udp)' },
  fwupd: { port: 8443, banner: 'firmware-update daemon, signature check OFF' },
  canbus: { port: 'can0', banner: 'CAN bus bridge, 500 kbit' },
};
// Per machine: exposed services, how fast intrusion detection traces you (/s), and payload limits.
export const PROFILES = {
  walker: { svc: ['telnet', 'fwupd'], trace: 7 },
  runner: { svc: ['mqtt', 'telnet'], trace: 8 },
  sniper: { svc: ['ssh', 'http'], trace: 10 },
  heavy: { svc: ['ssh', 'fwupd'], trace: 14, firewall: true },
  crawler: { svc: ['canbus', 'http'], trace: 9 },
  hk: { svc: ['mavlink', 'fwupd'], trace: 9 },
  swarmer: { svc: ['mavlink'], trace: 5 },
  infiltrator: { svc: ['ssh', 'mqtt'], trace: 16, firewall: true },
  commander: null, // air-gapped
};
export const PAYLOADS = [
  { id: 'iff', name: 'Rewrite IFF table → fights for you (25 s)', trace: 25 },
  { id: 'halt', name: 'Kill switch → shut down (10 s)', trace: 12 },
  { id: 'beacon', name: 'Implant beacon → tracked through walls (90 s)', trace: 4 },
];
const LOS = groups(0xffff, GROUP.STATIC);
const ip = (id) => `10.66.${(id * 37) % 250}.${(id * 101) % 250 + 2}`;
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/* The player's hack session (one at a time), drawn as a terminal panel. */
export class HackDeck {
  constructor(game) {
    this.game = game;
    this.s = null;
    this.battery = 100;
    this.el = document.getElementById('hack-panel');
    this.el.addEventListener('click', (e) => { const b = e.target.closest('[data-c]'); if (b) this.choose(+b.dataset.c); });
  }
  get active() { return !!this.s; }

  // Aim check: a machine near the crosshair; within 30 m no sight is needed.
  pick(origin, dir, range = 55) {
    let best = null, bestA = 0.12;
    for (const e of this.game.enemies?.list || []) {
      if (!e.alive) continue;
      const to = e.center.sub(origin), d = to.length();
      if (d > range) continue;
      const a = to.normalize().angleTo(dir);
      // Close machines can be sniffed through walls; farther ones need sight to acquire.
      if (a < bestA && (d < 30 || this.see(origin, e.center, d))) { bestA = a; best = e; }
    }
    return best;
  }
  see(a, b, d) { const h = raycast(a, b.clone().sub(a).normalize(), d, { groups: LOS }); return !h || h.distance > d - 1.2; }

  start(e) {
    if (this.s) return;
    const prof = PROFILES[e.type];
    if (!prof) { this.log1(`${e.T.name}: no network interface — air-gapped. Shoot it.`); this.game.hud.toast('Air-gapped: cannot hack the Commander', 1800); return; }
    if (this.battery < 25) { this.game.hud.toast('Deck battery low — recharge at the ammo crate or a forge', 1600); return; }
    this.battery -= 25;
    const spotted = e.spottedT > 0; // a Sparrow already mapped it: skip most of the scan
    this.s = { e, prof, stage: 'recon', t: 0, dur: spotted ? 0.3 : 1.6, trace: 0, lines: [`$ nmap -sV ${ip(e.id)}`, 'Scanning…'], choices: null, lostT: 0, exploit: null };
    sfx.beep();
    this.render();
  }

  abort(msg) {
    if (!this.s) return;
    this.s.lines.push(msg);
    this.lastLines = this.s.lines.slice(-6);
    this.render(true);
    this.s = null;
  }
  log1(msg) { this.lastLines = [msg]; this.render(true); }

  choose(i) {
    const s = this.s;
    if (!s || !s.choices || !s.choices[i - 1]) return;
    const c = s.choices[i - 1];
    s.choices = null;
    if (s.stage === 'pick-exploit') {
      const fits = s.prof.svc.some((v) => EXPLOITS[c].svc.includes(v)) && !(s.prof.firewall && c === 'default-creds');
      s.lines.push(`> ${EXPLOITS[c].name}`);
      s.stage = 'exploit'; s.t = 0; s.dur = EXPLOITS[c].time; s.exploit = c; s.fits = fits;
    } else if (s.stage === 'pick-payload') {
      const p = PAYLOADS.find((x) => x.id === c);
      s.lines.push(`# ${p.name}`);
      s.stage = 'payload'; s.t = 0; s.dur = 1.2; s.payload = p;
      s.trace += p.trace;
    }
    this.render();
  }

  update(dt, h, holding) {
    this.battery = Math.min(100, this.battery + dt * 1.2);
    if (h.weapon === 'hack' && (this.aimT = (this.aimT || 0) - dt) <= 0) {
      this.aimT = 0.25;
      this.aimE = this.pick(this.game.camera.position.clone(), h.forward);
      // Line of sight for the machine list, refreshed at a slow rate.
      this.losCache = new Map((this.near || []).slice(0, 6).map(({ e, d }) => [e, d < 70 && this.see(h.eye, e.center, d)]));
    }
    this.idleTick(dt, h);
    const s = this.s;
    if (!s) return;
    const e = s.e;
    if (!e.alive) return this.abort('Connection closed: target destroyed.');
    // Keep the link: radio range only, no sight needed once connected. A Sparrow in the air relays it.
    const relay = [this.game.bot, ...(this.game.strays || [])].filter((b) => b?.alive && !b.deadBattery && b.pos)
      .reduce((m, b) => Math.min(m, b.pos.distanceTo(e.center)), Infinity);
    const d = e.center.distanceTo(h.eye);
    s.relay = d > LINK && relay < RELAY;
    if (d > LINK && relay >= RELAY) { if ((s.lostT += dt) > 3) return this.abort('Connection lost (out of radio range — fly a Sparrow closer to relay).'); }
    else s.lostT = 0;
    if (h.weapon !== 'hack') return this.abort('Session closed.');
    s.trace += s.prof.trace * dt * (s.stage.startsWith('pick') ? 0.15 : 0.5); // time to read and choose
    if (s.trace >= 100) return this.traced(h);
    // Keystrokes while a stage runs; an alarm chirp as the trace climbs past 70%.
    if (!s.stage.startsWith('pick') && Math.random() < dt * 14) sfx.key();
    if (s.trace > 70 && (s.alarmT = (s.alarmT || 0) - dt) <= 0) { s.alarmT = 1.4; sfx.alarm(); }
    s.t += dt;
    if (s.stage === 'recon' && s.t >= s.dur) {
      for (const v of s.prof.svc) { const S = SERVICES[v]; s.lines.push(`${String(S.port).padEnd(6)} open  ${v.padEnd(8)} ${S.banner}`); }
      if (s.prof.firewall) s.lines.push('note: host firewall drops brute-force logins');
      // Three exploits: at least one that fits, the rest decoys.
      const good = Object.keys(EXPLOITS).filter((k) => s.prof.svc.some((v) => EXPLOITS[k].svc.includes(v)) && !(s.prof.firewall && k === 'default-creds'));
      const bad = Object.keys(EXPLOITS).filter((k) => !good.includes(k));
      s.choices = shuffle([good[Math.floor(Math.random() * good.length)], ...shuffle(bad).slice(0, 2)]);
      s.stage = 'pick-exploit';
    } else if (s.stage === 'exploit' && s.t >= s.dur) {
      if (s.fits) { sfx.ok(); s.lines.push(`[+] shell as root@${e.T.name.replace(/\s/g, '').toLowerCase()}`); s.choices = PAYLOADS.map((p) => p.id); s.stage = 'pick-payload'; }
      else {
        s.lines.push('[-] exploit failed — IDS alert raised');
        s.trace += 25;
        this.game.enemies?.alert?.(e, h.pos.clone(), 30);
        const good = Object.keys(EXPLOITS).filter((k) => s.prof.svc.some((v) => EXPLOITS[k].svc.includes(v)) && !(s.prof.firewall && k === 'default-creds'));
        s.choices = shuffle([good[0], ...shuffle(Object.keys(EXPLOITS).filter((k) => !good.includes(k) && k !== s.exploit)).slice(0, 2)]);
        s.stage = 'pick-exploit';
        sfx.fail();
      }
    } else if (s.stage === 'payload' && s.t >= s.dur) {
      this.game.applyHack(e, s.payload.id);
      if (s.payload.id === 'iff') this.game.hackCam = { e, until: performance.now() + 25000 };
      s.lines.push(`[+] payload delivered. ${{ iff: 'Target now treats machines as hostile.', halt: 'Target shutting down.', beacon: 'Beacon live.' }[s.payload.id]}`);
      s.lines.push('logout');
      sfx.ok();
      this.lastLines = s.lines.slice(-6);
      this.render(true);
      this.s = null;
      return;
    }
    this.render();
  }

  traced(h) {
    const s = this.s;
    s.lines.push('!! TRACED — counter-intrusion: link burned, position exposed');
    this.lastLines = s.lines.slice(-6);
    this.render(true);
    this.s = null;
    h.flash = 1;
    h.damage(12, 'Hack feedback', { part: 'head' });
    this.game.enemies?.alert?.(s.e, h.pos.clone(), 90);
    s.e.aggro = true;
    sfx.explosion(20);
  }

  render(final = false) {
    this.dirty = true;
    if (final) this.finalT = 2;
  }

  /* ---------------- Scrying-slate: the tablet UI ----------------
     Built once, refreshed ~10x a second while the hack deck is in hand: ASCII radar, nearest
     machines, a Wireshark-style capture of the machines' chatter, hex dump, and the breach terminal. */
  buildSlate() {
    this.el.innerHTML = `<div class="sl-bezel"><div class="sl-screen">
      <div class="sl-head"><b>SCRYING-SLATE</b><span class="sl-if">wlan0 [monitor] ch 6</span><span class="sl-bat"></span><span class="sl-clock"></span></div>
      <div class="sl-top"><pre class="sl-radar"></pre><div class="sl-near"><div class="sl-cap">NEAREST MACHINES</div><table class="sl-tab"><thead><tr><th>ID</th><th>TYPE</th><th>RNG</th><th>BRG</th><th>ADDR</th><th>SVC</th><th>LOS</th></tr></thead><tbody></tbody></table></div></div>
      <div class="sl-cap">CAPTURE · <span class="sl-cnt"></span></div>
      <table class="sl-pk"><thead><tr><th>No.</th><th>Time</th><th>Source</th><th>Destination</th><th>Proto</th><th>Len</th><th>Info</th></tr></thead><tbody></tbody></table>
      <div class="sl-bot"><pre class="sl-hex"></pre><div class="sl-term"></div></div>
    </div></div>`;
    this.q = (c) => this.el.querySelector(c);
    this.pk = []; this.pkN = 0; this.pkT = 0; this.t0 = performance.now(); this.sweep = 0; this.uiT = 0;
    this.built = true;
  }

  idleTick(dt, h) {
    const g = this.game;
    const show = h.alive && h.weapon === 'hack' && g.controlMode !== 'drone' && !h.vehicle;
    if (!show && !this.s && !(this.finalT > 0)) { if (!this.el.hidden) { this.el.hidden = true; this.el.classList.remove('up'); } return; }
    if (!this.built) this.buildSlate();
    if (this.el.hidden) { this.el.hidden = false; requestAnimationFrame(() => this.el.classList.add('up')); }
    const now = performance.now(); dt = Math.min(0.25, (now - (this.lastNow || now)) / 1000); this.lastNow = now; // wall clock: low frame rates must not thin the capture
    this.finalT = Math.max(0, (this.finalT || 0) - dt);
    this.sweep += dt * 2.2;
    // Traffic: nearby machines chatter on their services; our own probes during a session.
    this.near = (g.enemies?.list || []).filter((e) => e.alive && e.position.distanceTo(h.pos) < 140)
      .map((e) => ({ e, d: e.position.distanceTo(h.pos) })).sort((a, b) => a.d - b.d).slice(0, 12);
    if ((this.pkT -= dt) <= 0) {
      this.pkT = 0.08 + Math.random() * 0.22;
      const p = this.s && Math.random() < 0.65 ? this.sessionPacket() : this.ambientPacket();
      if (p) { p.no = ++this.pkN; p.t = ((performance.now() - this.t0) / 1000).toFixed(3); this.pk.push(p); if (this.pk.length > 40) this.pk.shift(); this.dirty = true; }
    }
    if ((this.uiT -= dt) > 0 && !this.dirty) return;
    this.uiT = 0.1; this.dirty = false;
    this.draw(h);
  }

  ambientPacket() {
    const n = this.near;
    if (!n?.length || Math.random() < 0.12) {
      const a = `10.66.${(Math.random() * 250) | 0}.${(Math.random() * 250) | 0}`;
      return { src: a, dst: 'ff:ff:ff:ff:ff:ff', proto: 'ARP', len: 42, info: `Who has 10.66.0.1? Tell ${a}` };
    }
    const { e } = n[Math.min(n.length - 1, Math.floor(Math.random() ** 2 * n.length))];
    const prof = PROFILES[e.type];
    const me = ip(e.id), sys = (e.id * 7) % 250;
    if (!prof) return { src: me, dst: '—', proto: 'RF', len: 0, info: 'air-gapped: no emissions' };
    const v = prof.svc[Math.floor(Math.random() * prof.svc.length)];
    const P = e.position;
    const T = {
      mavlink: () => (Math.random() < 0.5
        ? { proto: 'MAVLink', len: 17 + 9, info: `HEARTBEAT sys=${sys} type=${e.T.kind === 'flyer' ? 'QUADROTOR' : 'GROUND_ROVER'} armed` }
        : { proto: 'MAVLink', len: 28 + 9, info: `GLOBAL_POSITION_INT x=${P.x.toFixed(0)} z=${P.z.toFixed(0)} alt=${P.y.toFixed(0)}` }),
      mqtt: () => ({ proto: 'MQTT', len: 60 + ((Math.random() * 40) | 0), info: `Publish Message [host/ward/${['tasking', 'contacts', 'muster', 'status'][(Math.random() * 4) | 0]}]` }),
      telnet: () => ({ proto: 'TELNET', len: 66, info: Math.random() < 0.5 ? 'Telnet Data: BusyBox v1.21 login:' : 'Telnet Data: keepalive' }),
      ssh: () => ({ proto: 'SSHv2', len: 90 + ((Math.random() * 300) | 0), info: 'Server: Encrypted packet' }),
      http: () => ({ proto: 'HTTP', len: 200 + ((Math.random() * 200) | 0), info: Math.random() < 0.5 ? 'GET /api/status HTTP/1.1' : 'HTTP/1.1 200 OK (application/json)' }),
      fwupd: () => ({ proto: 'TLSv1.2', len: 120 + ((Math.random() * 900) | 0), info: 'Application Data (fwupd)' }),
      canbus: () => ({ proto: 'CAN', len: 16, info: `ID 0x${(0x100 + ((Math.random() * 0x500) | 0)).toString(16)} DLC 8 ${Array.from({ length: 4 }, () => ((Math.random() * 256) | 0).toString(16).padStart(2, '0')).join(' ')}` }),
    }[v]();
    return { src: me, dst: v === 'mavlink' ? '10.66.0.1' : v === 'canbus' ? 'can0' : `10.66.0.${(e.id % 9) + 1}`, ...T, e };
  }

  sessionPacket() {
    const s = this.s, me = '10.66.250.7', tgt = ip(s.e.id);
    const svc = s.prof.svc, port = () => SERVICES[svc[(Math.random() * svc.length) | 0]].port;
    if (s.stage === 'recon') {
      const pt = Math.random() < 0.3 ? port() : [21, 22, 23, 80, 443, 1883, 8080, 8443, 14550][(Math.random() * 9) | 0];
      return Math.random() < 0.5 ? { src: me, dst: tgt, proto: 'TCP', len: 58, info: `54012 → ${pt} [SYN] Seq=0 Win=1024`, mine: true }
        : { src: tgt, dst: me, proto: 'TCP', len: 54, info: `${pt} → 54012 [${svc.some((v) => SERVICES[v].port === pt) ? 'SYN, ACK' : 'RST, ACK'}]`, mine: true };
    }
    if (s.stage.startsWith('pick')) return { src: me, dst: tgt, proto: 'TCP', len: 54, info: '[TCP Keep-Alive]', mine: true };
    const x = s.exploit;
    const lab = s.stage === 'payload' ? { proto: 'DATA', info: `payload chunk ${((Math.random() * 64) | 0)}/64 → /tmp/.${s.payload?.id}` }
      : { 'default-creds': { proto: 'TELNET', info: 'Telnet Data: admin / admin' }, 'weak-key': { proto: 'SSHv2', info: 'Client: Key Exchange Init (rsa-512)' },
        'mqtt-noauth': { proto: 'MQTT', info: 'Publish Message [host/cmd/override]' }, 'mav-inject': { proto: 'MAVLink', info: 'COMMAND_LONG cmd=MAV_CMD_DO_SET_MODE' },
        'unsigned-fw': { proto: 'TLSv1.2', info: 'POST /fw/upload (unsigned.bin)' }, 'can-spoof': { proto: 'CAN', info: 'ID 0x0A0 DLC 8 de ad be ef' },
        overflow: { proto: 'HTTP', info: 'POST /cgi-bin/admin.cgi (Content-Length: 4096 AAAA…)' } }[x] || { proto: 'TCP', info: '' };
    return Math.random() < 0.7 ? { src: me, dst: tgt, len: 60 + ((Math.random() * 400) | 0), ...lab, mine: true } : { src: tgt, dst: me, proto: 'TCP', len: 54, info: '[ACK]', mine: true };
  }

  draw(h) {
    const q = this.q, s = this.s;
    q('.sl-bat').textContent = `BAT ${Math.round(this.battery)}%`;
    q('.sl-clock').textContent = new Date().toTimeString().slice(0, 8);
    // Radar: 25 x 13 characters, 120 m radius, forward is up.
    const W = 25, H = 13, R = 120, cx = 12, cy = 6;
    const grid = Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) => {
      const dx = (x - cx) / cx, dy = (y - cy) / cy, rr = Math.hypot(dx, dy);
      if (rr > 1.04) return ' ';
      if (Math.abs(rr - 1) < 0.08 || Math.abs(rr - 0.5) < 0.06) return '·';
      const a = Math.atan2(dx, -dy), sw = ((this.sweep % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      const da = (((a - sw) % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2) - Math.PI;
      if (da < 0 && da > -0.35) return da > -0.12 ? '▓' : '░';
      return ' ';
    }));
    const sy = Math.sin(h.yaw), cyw = Math.cos(h.yaw);
    const glyph = { walker: 'W', runner: 'r', heavy: 'H', sniper: 'A', crawler: 'T', hk: 'V', swarmer: 'h', infiltrator: '?', commander: 'M' };
    for (const { e } of this.near || []) {
      const dx = e.position.x - h.pos.x, dz = e.position.z - h.pos.z;
      const fx = dx * cyw - dz * sy, fz = -(dx * sy + dz * cyw); // right, forward
      const gx = Math.round(cx + (fx / R) * cx), gy = Math.round(cy - (fz / R) * cy);
      if (gy >= 0 && gy < H && gx >= 0 && gx < W) grid[gy][gx] = (s && s.e === e) ? '◆' : (glyph[e.type] || 'x');
    }
    grid[cy][cx] = '@';
    q('.sl-radar').textContent = grid.map((r) => r.join('')).join('\n');
    // Nearest machines.
    const aim = this.aimE;
    q('.sl-tab tbody').innerHTML = (this.near || []).slice(0, 6).map(({ e, d }) => {
      const prof = PROFILES[e.type];
      const brg = ((Math.atan2(e.position.x - h.pos.x, -(e.position.z - h.pos.z)) * 180 / Math.PI + 360) % 360) | 0;
      const cls = s?.e === e ? 'tgt' : aim === e ? 'aim' : e.hackedT > 0 ? 'own' : '';
      return `<tr class="${cls}"><td>${String(e.id).padStart(3, '0')}</td><td>${e.T.name}</td><td>${d.toFixed(0)}m</td><td>${String(brg).padStart(3, '0')}°</td><td>${prof ? ip(e.id) : '—'}</td><td>${prof ? prof.svc.join(',') : 'air-gap'}</td><td>${this.losCache?.get(e) ? '●' : '○'}</td></tr>`;
    }).join('') || '<tr><td colspan="7">no emitters in range</td></tr>';
    // Packets.
    const rows = this.pk.slice(-9);
    q('.sl-cnt').textContent = `${this.pkN} packets · filter: ${s ? `ip.addr == ${ip(s.e.id)}` : 'none'}`;
    q('.sl-pk tbody').innerHTML = rows.map((p) => `<tr class="p-${p.proto.replace(/[^A-Za-z]/g, '').toLowerCase()}${p.mine ? ' mine' : ''}"><td>${p.no}</td><td>${p.t}</td><td>${p.src}</td><td>${p.dst}</td><td>${p.proto}</td><td>${p.len}</td><td>${p.info}</td></tr>`).join('');
    // Hex dump of the newest packet.
    const last = rows[rows.length - 1];
    if (last && last !== this.hexOf) {
      this.hexOf = last;
      const bytes = Array.from(`${last.src}>${last.dst}|${last.info}`).map((c) => c.charCodeAt(0) & 255);
      const lines = [];
      for (let o = 0; o < Math.min(64, bytes.length); o += 16) {
        const b = bytes.slice(o, o + 16);
        lines.push(`${o.toString(16).padStart(4, '0')}  ${b.map((x) => x.toString(16).padStart(2, '0')).join(' ').padEnd(47)}  ${b.map((x) => (x > 31 && x < 127 ? String.fromCharCode(x) : '.')).join('')}`);
      }
      q('.sl-hex').textContent = lines.join('\n');
    }
    // Terminal.
    const S = s || {};
    const bar = (k) => `<i style="width:${Math.min(100, k * 100).toFixed(0)}%"></i>`;
    const stage = { recon: 'RECON', 'pick-exploit': 'EXPLOIT', exploit: 'EXPLOIT', 'pick-payload': 'PAYLOAD', payload: 'PAYLOAD' }[S.stage] || 'IDLE';
    let html = `<div class="hk-head"><b>${S.e ? `${S.e.T.name} · ${ip(S.e.id)}` : aim ? `aimed: ${aim.T.name} · ${PROFILES[aim.type] ? ip(aim.id) : 'air-gapped'}` : 'no target'}</b><span>${stage}</span></div>`;
    const lines = s ? s.lines.slice(-6) : (this.lastLines || ['$ _', 'Aim the slate at a machine within 55 m (30 m through walls) and press Fire. Once in, no sight needed: the link holds to 90 m, farther via a Sparrow.']);
    html += `<pre>${lines.join('\n')}</pre>`;
    if (S.stage && !S.stage.startsWith('pick') && S.dur) html += `<div class="hk-bar">${bar(S.t / S.dur)}</div>`;
    const pad = this.input?.device === 'pad', touch = this.input?.device === 'touch';
    const keyName = (i) => (pad ? ['X', 'Y', 'B'][i] : String(i + 1));
    if (S.choices) html += `<div class="hk-choices">${S.choices.map((c, i) => `<button type="button" data-c="${i + 1}">${touch ? '' : `<kbd${pad ? ` class="pad pad-${keyName(i).toLowerCase()}"` : ''}>${keyName(i)}</kbd>`} ${EXPLOITS[c]?.name || PAYLOADS.find((p) => p.id === c).name}</button>`).join('')}</div>`;
    if (s) html += `<div class="hk-trace"><span>TRACE</span><div class="hk-bar bad">${bar((S.trace || 0) / 100)}</div></div>`;
    if (s) html += `<div class="hk-trace"><span>LINK</span><small>${s.lostT > 0 ? 'SIGNAL LOST ' + (3 - s.lostT).toFixed(1) + 's' : s.relay ? 'RELAY via Sparrow' : 'direct radio'}</small></div>`;
    q('.sl-term').innerHTML = html;
  }
}

// Simulated hack for NPC hackers: returns seconds needed and success odds for a machine.
export function npcHackPlan(e) {
  const prof = PROFILES[e.type];
  if (!prof) return null;
  const best = Math.min(...Object.values(EXPLOITS).filter((x) => prof.svc.some((v) => x.svc.includes(v))).map((x) => x.time));
  return { time: 1.6 + best + 1.2 + (prof.firewall ? 1.5 : 0), odds: prof.firewall ? 0.55 : 0.85 };
}
