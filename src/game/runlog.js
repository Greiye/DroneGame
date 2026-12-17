/* Run log (for balancing): one record per run, one entry per ward attempt. Kept on this device only
   (localStorage, last 60 runs), exported from Settings as JSON or CSV. Nothing leaves the device
   unless the player downloads the file and sends it. */
const KEY = 'skydrone.runlog', MAX_RUNS = 60;

function load() { try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } }
function save(runs) { try { localStorage.setItem(KEY, JSON.stringify(runs.slice(-MAX_RUNS))); } catch { /* storage full: drop silently */ } }

export class RunLog {
  constructor() { this.run = null; this.ward = null; }

  // A run starts at Play; a resumed run continues the record it came from (matched by id).
  begin(g, resumeId) {
    const runs = load();
    const old = resumeId && runs.find((r) => r.id === resumeId);
    if (old) { this.run = old; this.run.resumed = (this.run.resumed || 0) + 1; this.run.end = null; }
    else {
      this.run = {
        id: `${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`, at: new Date().toISOString(),
        side: g.side, mode: g.mode, coop: g.net ? (g.net.isHost ? 'host' : 'client') : 'solo', players: 1 + (g.net?.remotes?.size || 0),
        role: g.role, upg: [...(g.upg || [])], primary: g.loadout?.primary, secondary: g.loadout?.secondary, gadget: g.loadout?.gadget,
        cunning: [...(g.loadout?.cunning || [])], perf: g.perfPreset, standing0: g.standing, wards: [], end: null,
      };
      runs.push(this.run);
    }
    save(runs.map((r) => (r.id === this.run.id ? this.run : r)));
    return this.run.id;
  }

  wardStart(g, cfg) {
    if (!this.run) return;
    if (this.ward && !this.ward.result) this.wardEnd(g, 'replaced');
    this.ward = {
      ward: (g.mapIndex || 0) + 1, road: g.road?.id || null, wmode: g.wardMode?.key || null, k: g.road?.k || 1, mission: cfg?.type, mods: [...(cfg?.mods || [])], time: cfg?.time,
      t0: performance.now(), money0: g.money, spent: 0,
      s0: { kills: g.stats?.kills || 0, downs: g.stats?.operatorDowns || 0, drones: g.stats?.dronesLost || 0, handoffs: g.stats?.handoffs || 0 },
      bb0: { ...(g.bb || {}) }, result: null,
    };
  }

  spend(amt) { if (this.ward) this.ward.spent += amt; }

  wardEnd(g, result) {
    const w = this.ward; if (!this.run || !w || w.result) return;
    const st = g.stats || {}, bb = g.bb || {};
    const d = (a, b) => (a || 0) - (b || 0);
    const entry = {
      ward: w.ward, road: w.road, k: w.k, mission: w.mission, mods: w.mods, time: w.time, result,
      secs: Math.round((performance.now() - w.t0) / 1000),
      kills: d(st.kills, w.s0.kills), downs: d(st.operatorDowns, w.s0.downs), dronesLost: d(st.dronesLost, w.s0.drones), handoffs: d(st.handoffs, w.s0.handoffs),
      silverIn: g.money - w.money0 + w.spent, silverOut: w.spent, silverEnd: g.money,
      seen: d(bb.seen, w.bb0.seen), traced: d(bb.traced, w.bb0.traced), intrusions: d(bb.intrusions, w.bb0.intrusions), hijacks: d(bb.hijacks, w.bb0.hijacks), drops: d(bb.drops, w.bb0.drops),
      traceMax: Math.round(bb.trace || 0), shepLearned: g.shepherd?.learned ? [...g.shepherd.learned] : [], standing: g.standing,
      fps: Math.round(g.fps || 0),
    };
    w.result = result;
    this.run.wards.push(entry);
    this.flush();
  }

  end(g, how) {
    if (!this.run) return;
    if (this.ward && !this.ward.result) this.wardEnd(g, how);
    this.run.end = how; this.run.standing1 = g.standing;
    this.flush(); this.run = null; this.ward = null;
  }

  flush() { if (!this.run) return; const runs = load(); const i = runs.findIndex((r) => r.id === this.run.id); if (i >= 0) runs[i] = this.run; else runs.push(this.run); save(runs); }

  static all() { return load(); }
  static clear() { try { localStorage.removeItem(KEY); } catch { /* ignore */ } }

  // One row per ward attempt, run fields repeated: opens straight into a spreadsheet.
  static csv() {
    const cols = ['run', 'at', 'side', 'mode', 'coop', 'players', 'role', 'upg', 'primary', 'gadget', 'perf', 'end', 'ward', 'road', 'wmode', 'k', 'mission', 'mods', 'time', 'result', 'secs', 'kills', 'downs', 'dronesLost', 'handoffs', 'silverIn', 'silverOut', 'silverEnd', 'seen', 'traced', 'intrusions', 'hijacks', 'drops', 'traceMax', 'shepLearned', 'standing', 'fps'];
    const esc = (v) => { const s = Array.isArray(v) ? v.join(' ') : v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const rows = [cols.join(',')];
    for (const r of load()) for (const w of r.wards || []) rows.push(cols.map((c) => esc(c === 'run' ? r.id : c in w ? w[c] : r[c])).join(','));
    return rows.join('\n');
  }

  static download(kind = 'json') {
    const body = kind === 'csv' ? RunLog.csv() : JSON.stringify(load(), null, 2);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([body], { type: kind === 'csv' ? 'text/csv' : 'application/json' }));
    a.download = `iron-sparrow-runs-${new Date().toISOString().slice(0, 10)}.${kind}`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
}
