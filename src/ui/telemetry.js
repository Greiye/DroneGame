/* Telemetry: a terminal feed in the corner of the HUD that never sits still. Every line is sampled from live
   state (no filler text): the Sparrow's tether and cells, the operator's body, the Song and its Trace, the
   Shepherd, the machines in earshot, the Loom, the ward's water. A new line types itself in every
   0.25-0.9 s; the channels rotate so the feed keeps moving even when nothing happens, and real events
   (hits, kills, toasts) cut in ahead of the rotation. Green phosphor for the Falconers, red for the Host.
   A weak tether corrupts characters; a high Trace makes the feed stutter. */

const ROWS = 8, TYPE_CPS = 90;
const GLITCH = '░▒▓#%&?/\\';
const pad = (v, n) => String(v).padStart(n, ' ');
const hex = (n, k = 2) => (n >>> 0).toString(16).toUpperCase().padStart(k, '0').slice(-k);
const bearing = (dx, dz) => Math.round((((Math.atan2(dx, -dz) * 180) / Math.PI) + 360) % 360);
const CARD = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const card = (deg) => CARD[Math.round(deg / 45) % 8];

export class Telemetry {
  constructor(game, hud) {
    this.game = game; this.hud = hud;
    this.lines = []; this.typing = null; this.next = 0.6; this.ch = 0; this.seq = 0; this.urgent = [];
    this.el = document.createElement('pre'); this.el.id = 'telemetry'; this.el.setAttribute('aria-hidden', 'true');
    document.getElementById('hud')?.appendChild(this.el);
    // Toasts are events: echo them into the feed.
    const toast = hud.toast.bind(hud);
    hud.toast = (msg, ms) => { this.push(`MSG  ${String(msg).toUpperCase().slice(0, 44)}`, 'ev'); return toast(msg, ms); };
    this.unhook = () => { hud.toast = toast; };
    this.last = { hp: null, kills: 0, trace: 0, alive: null };
  }

  push(text, cls = '') { this.urgent.push({ text, cls }); if (this.urgent.length > 4) this.urgent.shift(); }

  stamp() {
    const t = this.game.elapsed ?? performance.now() / 1000;
    const m = Math.floor(t / 60), s = (t % 60).toFixed(2);
    return `${pad(m, 3).replace(/ /g, '0')}:${s.padStart(5, '0')}`;
  }

  // ---------- channels: each returns a line from live state, or null if it has nothing to say ----------
  channels() {
    const g = this.game, h = g.human, b = g.bot, drone = g.controlMode === 'drone' && b;
    const C = [];
    if (b?.alive) {
      C.push(() => {
        const q = 1 - Math.min(1, b.signalRatio || 0), dbm = Math.round(-38 - (1 - q) * 62 + (Math.random() - 0.5) * 3);
        const cause = b._tl?.cause ? ` VIA ${String(b._tl.cause).toUpperCase()}` : '';
        return [`LINK ${dbm}dBm Q${pad(Math.round(q * 100), 3)}%${b.relays ? ` R${b.relays}` : ''}${b.fibreTail ? ' FIBRE' : ''}${cause}`, q < 0.35 ? 'warn' : ''];
      });
      C.push(() => {
        const e = b.energy / (b.stats?.energy || 1), cells = 6, v = 3.3 + e * 0.9;
        const cs = Array.from({ length: 3 }, (_, i) => (v - Math.random() * 0.03 - i * 0.005).toFixed(2)).join(' ');
        return [`CELL ${cs} ${(v * cells).toFixed(1)}V ${pad(Math.round(e * 100), 3)}%`, e < 0.2 ? 'warn' : ''];
      });
      C.push(() => {
        const p = b.pos, sp = b.preVel?.length?.() || 0, gy = g.world.groundAt(p.x, p.z);
        return [`NAV  ALT ${pad((p.y - gy).toFixed(1), 5)}m SPD ${pad(sp.toFixed(1), 4)}m/s X${Math.round(p.x)} Z${Math.round(p.z)}`, ''];
      });
      if (drone) C.push(() => {
        const cam = b.parts?.camera ?? 100, fr = Math.round(58 + Math.random() * 4 - (100 - cam) * 0.2);
        return [`CAM  ${fr}fps ${cam < 60 ? 'DMG ' + Math.round(cam) + '%' : 'OK'} ${b.P?.camera?.thermal ? 'THERM' : 'VIS'} ${hex(Math.random() * 65535, 4)}`, cam < 40 ? 'warn' : ''];
      });
    }
    if (h?.alive) {
      C.push(() => {
        const sp = Math.hypot(h.vel.x, h.vel.z), bpm = Math.round(68 + sp * 9 + (1 - h.hp / h.maxHp) * 45 + (h.noiseT > 0 ? 18 : 0) + Math.random() * 4);
        const br = h.under ? ` O2 ${Math.round((h.breath ?? 1) * 100)}%` : '';
        return [`BIO  HR ${bpm} VIG ${pad(Math.round(h.hp), 3)}/${h.maxHp} ${String(h.stance || 'stand').toUpperCase()}${h.swimNow ? ' SWIM' : h.wetT > 0 ? ' WET' : ''}${br}`, h.hp < 35 ? 'warn' : ''];
      });
      C.push(() => {
        const vis = h.visibility?.() ?? 1, alert = g.alert?.level?.(h.pos) ?? 0;
        return [`SIG  VIS ${vis.toFixed(2)} NOISE ${h.noiseT > 0 ? 'HOT' : 'LOW'} ALERT ${pad(Math.round(alert * 100), 3)}%`, vis > 1.2 || alert > 0.6 ? 'warn' : ''];
      });
    }
    const s = g.song;
    if (s) {
      C.push(() => {
        const st = s.m?.down ? 'MAST DOWN' : s.jammed?.(h?.pos) ? 'JAMMED' : `HOP ${s.hopT?.toFixed?.(2) ?? '?'}s`;
        return [`SONG TRACE ${pad(Math.round(s.trace || 0), 3)} FLOOR ${Math.round(s.floor || 0)} WAVES ${s.waves?.length || 0} ${st}`, (s.trace || 0) > 75 ? 'warn' : ''];
      });
      C.push(() => {
        const w = s.waves?.[s.waves.length - 1]; if (!w) return null;
        const bytes = Array.from({ length: 6 }, (_, i) => hex(Math.abs(Math.sin(w.pos.x * (i + 3) + w.pos.z * (i + 7) + this.seq) * 255)));
        return [`RX   ${hex(this.seq * 37, 4)} ${bytes.join(' ')} GOSSIP ${card(bearing(w.pos.x - (h?.pos.x || 0), w.pos.z - (h?.pos.z || 0)))}`, 'dim'];
      });
    }
    const sh = g.shepherd;
    if (sh?.ready && sh.tier >= 1) C.push(() => [`SHEP ${sh.label.split(' · ')[0]} ${String(sh.state || '').toUpperCase()} WRITS ${sh.writs || 0}${sh.learned?.size ? ' CTR ' + [...sh.learned].map((k) => k.toUpperCase()).join('/') : ''}${sh.failT > 0 ? ` FAILOVER ${Math.ceil(sh.failT)}s` : ''}`, sh.state === 'Response' ? 'warn' : '']);
    const E = g.enemies?.list;
    if (E && h) {
      C.push(() => {
        let near = null, nd = Infinity, hunt = 0, alive = 0;
        for (const e of E) { if (!e.alive) continue; alive++; if (e.target) hunt++; const d = e.position.distanceTo(h.pos); if (d < nd) { nd = d; near = e; } }
        if (!near) return [`WARD 0 MACHINES · QUIET`, 'dim'];
        const brg = bearing(near.position.x - h.pos.x, near.position.z - h.pos.z);
        return [`CONT ${alive} UP ${hunt} HUNTING · ${String(near.T?.name || near.type).toUpperCase()} ${Math.round(nd)}m ${pad(brg, 3)}° ${card(brg)}`, nd < 25 ? 'warn' : ''];
      });
    }
    if (g.loom?.active) C.push(() => [`LOOM THREAD ${Math.floor(g.loom.thread)} TRACE ${Math.floor(g.loom.trace)} BRIARS ${g.loom.briars.length}`, g.loom.trace > 40 ? 'warn' : '']);
    if (h && g.world?.waterLevelAt) C.push(() => {
      const wl = g.world.waterLevelAt(h.pos.x, h.pos.z), d = wl > -Infinity ? wl - h.pos.y : null;
      return d === null ? null : [`H2O  LEVEL ${wl.toFixed(2)} DEPTH ${Math.max(0, d).toFixed(2)}m ${d > 1.3 ? 'SWIM' : d > 0.2 ? 'WADE' : 'DRY'}`, 'dim'];
    });
    C.push(() => {
      const fps = Math.round(this.game.fps || 60), heap = performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null;
      return [`SYS  ${fps}fps${heap ? ` HEAP ${heap}MB` : ''} SEQ ${hex(this.seq, 4)} ${this.stamp()}`, 'dim'];
    });
    return C;
  }

  // Events the rotation should not wait for.
  watch() {
    const g = this.game, h = g.human;
    if (h) {
      if (this.last.hp !== null && h.hp < this.last.hp - 4) this.push(`HIT  -${Math.round(this.last.hp - h.hp)} VIG ${Math.round(h.hp)} · BODY STRUCK`, 'warn');
      this.last.hp = h.hp;
    }
    const k = g.killLog?.length || 0;
    if (k > this.last.kills) this.push(`KILL #${k} CONFIRMED${g.killLog[k - 1]?.drone ? ' · BY SPARROW' : ''}`, 'ev');
    this.last.kills = k;
    const tr = Math.floor((g.song?.trace || 0) / 25);
    if (tr > this.last.trace) this.push(`TRACE CROSSED ${tr * 25} · THE WARD LISTENS`, 'warn');
    this.last.trace = tr;
  }

  update(dt, on) {
    if (this.el.hidden === !!on) this.el.hidden = !on;
    if (!on) return;
    this.watch();
    const g = this.game, b = g.bot, trace = g.song?.trace || 0;
    // Typing the newest line.
    if (this.typing) {
      this.ch += dt * TYPE_CPS * (trace > 75 && Math.random() < 0.3 ? 0.2 : 1);
      if (this.ch >= this.typing.text.length) { this.lines.push(this.typing); this.typing = null; if (this.lines.length > ROWS) this.lines.shift(); }
    } else if ((this.next -= dt) <= 0) {
      this.next = 0.25 + Math.random() * 0.65;
      let ln = this.urgent.shift();
      if (!ln) {
        const C = this.channels();
        for (let i = 0; i < C.length && !ln; i++) { const r = C[(this.seq + i) % C.length](); if (r && r[0].slice(0, 4) !== this.lastTag) ln = { text: r[0], cls: r[1] }; }
        if (ln) this.lastTag = ln.text.slice(0, 4);
      }
      if (ln) { this.seq++; ln.text = `${this.stamp().slice(-8)} ${ln.text}`; this.typing = ln; this.ch = 0; }
    }
    // A weak tether corrupts what comes over it.
    const bad = g.controlMode === 'drone' && b?.alive ? Math.max(0, (b.signalRatio || 0) - 0.55) * 1.6 : 0;
    const corrupt = (t) => (bad > 0 ? t.replace(/[^ ]/g, (c) => (Math.random() < bad * 0.25 ? GLITCH[(Math.random() * GLITCH.length) | 0] : c)) : t);
    const esc = (t) => t.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
    const rows = this.lines.map((l, i) => `<span class="tl ${l.cls}" style="opacity:${(0.35 + (0.65 * (i + 1)) / this.lines.length).toFixed(2)}">${esc(corrupt(l.text))}</span>`);
    if (this.typing) rows.push(`<span class="tl ${this.typing.cls} cur">${esc(corrupt(this.typing.text.slice(0, Math.floor(this.ch))))}<i>█</i></span>`);
    const html = rows.join('');
    if (html !== this._html) { this._html = html; this.el.innerHTML = html; }
  }

  dispose() { this.unhook?.(); this.el.remove(); }
}
