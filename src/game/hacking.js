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

  // Aim check: a machine near the crosshair within range and line of sight.
  pick(origin, dir, range = 55) {
    let best = null, bestA = 0.12;
    for (const e of this.game.enemies?.list || []) {
      if (!e.alive) continue;
      const to = e.center.sub(origin), d = to.length();
      if (d > range) continue;
      const a = to.normalize().angleTo(dir);
      if (a < bestA && this.see(origin, e.center, d)) { bestA = a; best = e; }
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
    this.s = { e, prof, stage: 'recon', t: 0, dur: 1.6, trace: 0, lines: [`$ nmap -sV ${ip(e.id)}`, 'Scanning…'], choices: null, lostT: 0, exploit: null };
    sfx.beep();
    this.render();
  }

  abort(msg) {
    if (!this.s) return;
    this.s.lines.push(msg);
    this.render(true);
    this.s = null;
    setTimeout(() => { if (!this.s) this.el.hidden = true; }, 1800);
  }
  log1(msg) { this.el.hidden = false; this.el.innerHTML = `<pre>${msg}</pre>`; setTimeout(() => { if (!this.s) this.el.hidden = true; }, 2000); }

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
    const s = this.s;
    if (!s) return;
    const e = s.e;
    if (!e.alive) return this.abort('Connection closed: target destroyed.');
    // Keep the link: line of sight and range.
    const d = e.center.distanceTo(h.eye);
    if (d > 70 || !this.see(h.eye, e.center, d)) { if ((s.lostT += dt) > 2) return this.abort('Connection lost (no line of sight).'); }
    else s.lostT = 0;
    if (h.weapon !== 'hack') return this.abort('Session closed.');
    s.trace += s.prof.trace * dt * (s.stage.startsWith('pick') ? 0.15 : 0.5); // time to read and choose
    if (s.trace >= 100) return this.traced(h);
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
      if (s.fits) { s.lines.push(`[+] shell as root@${e.T.name.replace(/\s/g, '').toLowerCase()}`); s.choices = PAYLOADS.map((p) => p.id); s.stage = 'pick-payload'; }
      else {
        s.lines.push('[-] exploit failed — IDS alert raised');
        s.trace += 25;
        this.game.enemies?.alert?.(e, h.pos.clone(), 30);
        const good = Object.keys(EXPLOITS).filter((k) => s.prof.svc.some((v) => EXPLOITS[k].svc.includes(v)) && !(s.prof.firewall && k === 'default-creds'));
        s.choices = shuffle([good[0], ...shuffle(Object.keys(EXPLOITS).filter((k) => !good.includes(k) && k !== s.exploit)).slice(0, 2)]);
        s.stage = 'pick-exploit';
        sfx.beep();
      }
    } else if (s.stage === 'payload' && s.t >= s.dur) {
      this.game.applyHack(e, s.payload.id);
      if (s.payload.id === 'iff') this.game.hackCam = { e, until: performance.now() + 25000 };
      s.lines.push(`[+] payload delivered. ${{ iff: 'Target now treats machines as hostile.', halt: 'Target shutting down.', beacon: 'Beacon live.' }[s.payload.id]}`);
      s.lines.push('logout');
      this.render(true);
      this.s = null;
      setTimeout(() => { if (!this.s) this.el.hidden = true; }, 1800);
      return;
    }
    this.render();
  }

  traced(h) {
    const s = this.s;
    s.lines.push('!! TRACED — counter-intrusion: link burned, position exposed');
    this.render(true);
    this.s = null;
    h.flash = 1;
    h.damage(12, 'Hack feedback', { part: 'head' });
    this.game.enemies?.alert?.(s.e, h.pos.clone(), 90);
    s.e.aggro = true;
    sfx.explosion(20);
    setTimeout(() => { if (!this.s) this.el.hidden = true; }, 2200);
  }

  render(final = false) {
    const s = this.s;
    if (!s && !final) { this.el.hidden = true; return; }
    const S = s || {};
    const lines = (S.lines || []).slice(-7);
    const bar = (k) => `<i style="width:${Math.min(100, k * 100).toFixed(0)}%"></i>`;
    const stage = { recon: 'RECON', 'pick-exploit': 'EXPLOIT', exploit: 'EXPLOIT', 'pick-payload': 'PAYLOAD', payload: 'PAYLOAD' }[S.stage] || '';
    let html = `<div class="hk-head"><b>${S.e ? `${S.e.T.name} · ${ip(S.e.id)}` : ''}</b><span>${stage}</span></div><pre>${lines.join('\n')}</pre>`;
    if (S.stage && !S.stage.startsWith('pick') && S.dur) html += `<div class="hk-bar">${bar(S.t / S.dur)}</div>`;
    const pad = this.input?.device === 'pad', touch = this.input?.device === 'touch';
    const keyName = (i) => (pad ? ['X', 'Y', 'B'][i] : String(i + 1));
    if (S.choices) html += `<div class="hk-choices">${S.choices.map((c, i) => `<button type="button" data-c="${i + 1}">${touch ? '' : `<kbd${pad ? ` class="pad pad-${keyName(i).toLowerCase()}"` : ''}>${keyName(i)}</kbd>`} ${EXPLOITS[c]?.name || PAYLOADS.find((p) => p.id === c).name}</button>`).join('')}</div>`;
    html += `<div class="hk-trace"><span>TRACE</span><div class="hk-bar bad">${bar((S.trace || 0) / 100)}</div></div>`;
    this.el.innerHTML = html;
    this.el.hidden = false;
  }
}

// Simulated hack for NPC hackers: returns seconds needed and success odds for a machine.
export function npcHackPlan(e) {
  const prof = PROFILES[e.type];
  if (!prof) return null;
  const best = Math.min(...Object.values(EXPLOITS).filter((x) => prof.svc.some((v) => x.svc.includes(v))).map((x) => x.time));
  return { time: 1.6 + best + 1.2 + (prof.firewall ? 1.5 : 0), odds: prof.firewall ? 0.55 : 0.85 };
}
