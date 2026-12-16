/* AI debug overlay (F8, or ?aidebug in the address). For every machine within 120 m of the camera it
   draws, on a 2D canvas over the game:
   - a label: type and id, what it is doing (the behaviour tree's action), its target, and how long
     since it last saw that target against how long it will keep searching (its memory);
   - its sight: a ring at its detection range (or a cone where the machine has a field of view);
   - where it thinks the target is (last sighting), fading as the memory runs out, with a line to it;
   - the cover spot it has picked (box), its peek spot (dot), and any flank or retreat spot.
   Extra fields later AI work fills in (utility scores, morale, senses) are shown when present.
   Pure read-only view: it never changes a machine. */
import * as THREE from 'three';

const RANGE = 120;
const _v = new THREE.Vector3();
const COLORS = { label: '#e8f0ff', sight: 'rgba(255,214,90,0.45)', cone: 'rgba(255,214,90,0.18)', seen: '#ff5a5a', cover: '#5ad1ff', flank: '#c58bff', retreat: '#7dff9a', target: 'rgba(255,90,90,0.7)' };

export class AiDebug {
  constructor() {
    this.on = typeof location !== 'undefined' && new URLSearchParams(location.search).has('aidebug');
    this.canvas = null;
    if (typeof addEventListener === 'function') addEventListener('keydown', (ev) => { if (ev.code === 'F8') { ev.preventDefault?.(); this.toggle(); } });
  }

  toggle(on = !this.on) {
    this.on = on;
    if (this.canvas) this.canvas.style.display = on ? 'block' : 'none';
    this.onToggle?.(on);
  }

  ensureCanvas() {
    if (this.canvas || typeof document === 'undefined' || !document.body?.appendChild) return this.canvas;
    const c = document.createElement('canvas');
    Object.assign(c.style, { position: 'fixed', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', zIndex: 40 });
    document.body.appendChild(c);
    this.canvas = c; this.ctx = c.getContext('2d');
    return c;
  }

  // Screen position of a world point, or null when it is behind the camera.
  project(p, camera, w, h) {
    _v.copy(p).project(camera);
    if (_v.z > 1 || _v.z < -1) return null;
    return { x: (_v.x * 0.5 + 0.5) * w, y: (-_v.y * 0.5 + 0.5) * h };
  }

  draw(game, camera) {
    if (!this.on || !game?.enemies || !this.ensureCanvas()) return;
    const c = this.canvas, dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    const w = c.clientWidth, h = c.clientHeight;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const g = this.ctx;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    g.font = '11px ui-monospace, monospace';
    g.lineWidth = 1.2;
    const cam = camera.position;
    let shown = 0;
    for (const e of game.enemies.list) {
      if (!e.alive || e.proxy || e.position.distanceTo(cam) > RANGE) continue;
      shown++;
      for (const s of describe(e)) this.shape(s, camera, w, h);
    }
    g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(8, h - 26, 290, 18);
    g.fillStyle = COLORS.label; g.fillText(`AI debug (F8) · ${shown} machine${shown === 1 ? '' : 's'} within ${RANGE} m${pacing(game.director)}`, 14, h - 13);
  }

  shape(s, camera, w, h) {
    const g = this.ctx;
    if (s.kind === 'label') {
      const p = this.project(s.at, camera, w, h); if (!p) return;
      const lines = s.lines, lw = Math.max(...lines.map((l) => g.measureText(l).width)) + 8;
      g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(p.x - lw / 2, p.y - 14 * lines.length - 4, lw, 14 * lines.length + 4);
      g.fillStyle = COLORS.label; lines.forEach((l, i) => g.fillText(l, p.x - lw / 2 + 4, p.y - 14 * (lines.length - i) + 7));
      return;
    }
    if (s.kind === 'poly') {
      const pts = s.pts.map((q) => this.project(q, camera, w, h));
      if (pts.some((q) => !q)) return;
      g.beginPath(); pts.forEach((q, i) => (i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)));
      if (s.close) g.closePath();
      if (s.fill) { g.fillStyle = s.fill; g.fill(); }
      g.globalAlpha = s.alpha ?? 1; g.strokeStyle = s.color; g.stroke(); g.globalAlpha = 1;
      return;
    }
    if (s.kind === 'dot') {
      const p = this.project(s.at, camera, w, h); if (!p) return;
      g.globalAlpha = s.alpha ?? 1; g.fillStyle = s.color;
      g.beginPath(); g.arc(p.x, p.y, s.r || 4, 0, Math.PI * 2); g.fill(); g.globalAlpha = 1;
    }
  }
}

const ring = (c, r, n = 28) => Array.from({ length: n }, (_, i) => new THREE.Vector3(c.x + Math.cos((i / n) * Math.PI * 2) * r, c.y, c.z + Math.sin((i / n) * Math.PI * 2) * r));
const square = (c, r) => [[-r, -r], [r, -r], [r, r], [-r, r]].map(([x, z]) => new THREE.Vector3(c.x + x, c.y + 0.1, c.z + z));
const fmt = (v) => (Number.isFinite(v) ? v.toFixed(v < 10 ? 1 : 0) : '∞');

/* What the overlay draws for one machine, as plain shapes in world space. Kept free of the canvas so it
   can be unit tested. */
// Footer note on the pacing director (ai/director.js).
export const pacing = (d) => (d ? ` · pacing ${d.phase} · stress ${Math.round(d.level * 100)}%` : '');

export function describe(e) {
  const out = [];
  const foot = e.position.clone().setY(e.position.y + 0.15);
  const head = e.position.clone().setY(e.position.y + (e.T.kind === 'flyer' ? 1.2 : 2.3 * (e.T.scale || 1)));
  // Sight: a cone where the machine has a field of view, else a ring at its detection range (drawn
  // no wider than 40 m so it stays readable).
  const sight = Math.min(40, (e.T.detect || 60) * (e.broken & 1 ? 0.35 : 1));
  if (e.fov) {
    const f = e.forward, a = e.fov / 2, pts = [foot];
    for (let i = 0; i <= 12; i++) { const t = -a + (2 * a * i) / 12; pts.push(foot.clone().add(f.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), t).multiplyScalar(sight))); }
    out.push({ kind: 'poly', pts, close: true, color: COLORS.sight, fill: COLORS.cone });
  } else out.push({ kind: 'poly', pts: ring(foot, sight), close: true, color: COLORS.sight });
  // Facing.
  out.push({ kind: 'poly', pts: [foot, foot.clone().addScaledVector(e.forward, 4)], color: COLORS.sight });
  // Where it believes the target is: solid while in sight, fading over the search memory.
  const mem = e.memory, seenT = e.seenT ?? 99;
  if (e.lastSeen && e.target) {
    const fade = e.visible ? 1 : Number.isFinite(mem) ? Math.max(0.1, 1 - seenT / mem) : 1;
    out.push({ kind: 'dot', at: e.lastSeen, color: COLORS.seen, r: 5, alpha: fade });
    out.push({ kind: 'poly', pts: [head, e.lastSeen], color: e.visible ? COLORS.target : COLORS.seen, alpha: fade });
  }
  if (e.heard && !e.target) out.push({ kind: 'dot', at: e.heard, color: COLORS.sight, r: 4 });
  // Chosen spots.
  const spot = (c, color) => { if (!c?.pos) return; out.push({ kind: 'poly', pts: square(c.pos, 0.6), close: true, color }); out.push({ kind: 'poly', pts: [foot, c.pos.clone().setY(c.pos.y + 0.1)], color, alpha: 0.5 }); if (c.peek) out.push({ kind: 'dot', at: new THREE.Vector3(c.peek.x, c.pos.y + 0.1, c.peek.y), color, r: 3 }); };
  spot(e.cover, COLORS.cover); spot(e.flankTo, COLORS.flank); spot(e.retreat, COLORS.retreat);
  // Label.
  const lines = [`${e.T.name || e.type} #${e.id}${e.role ? ' · ' + e.role : ''}`, e.action || 'Idle'];
  if (e.target) lines.push(`${e.visible ? 'sees' : 'lost'} ${e.target.kind} · ${fmt(e.visible ? 0 : seenT)}/${fmt(mem)} s`);
  if (e.utility) lines.push(Object.entries(e.utility).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(' '));
  if (e.morale !== undefined) lines.push(`morale ${Math.round(e.morale * 100)}%`);
  if (e.closeRanks > 0) lines.push(`closing ranks ${Math.ceil(e.closeRanks)}s`);
  if (e.sense) lines.push(`senses ${e.sense}`);
  if (e.call?.calling) lines.push(`calling a wave in ${Math.ceil(e.call.t)}s`);
  if (e.T?.artillery) lines.push(e.action === 'Shelling' ? 'shelling a mark' : 'no fresh mark: blind');
  const inj = e.inj && Object.entries({ blind: 'blind', lame: 'lame', desperate: 'desperate', clawsOnly: 'claws only', bare: 'plate off' }).filter(([k]) => e.inj[k]).map(([, v]) => v);
  if (inj?.length) lines.push(`hurt: ${inj.join(', ')}`);
  lines.push(`hp ${Math.round(e.hp)}/${Math.round(e.maxHp)}${e.broken ? ' · broken ' + ['head', 'gun arm', 'off arm', 'legs'].filter((_, i) => e.broken & (1 << i)).join(', ') : ''}`);
  out.push({ kind: 'label', at: head, lines });
  return out;
}
