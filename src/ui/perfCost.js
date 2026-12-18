/* Performance cost of each graphics option, for the cost bars in Settings → Graphics and the ward-size
   slider. Numbers are the share of frame time an option costs over its cheapest choice, as fractions.

   `src: 'measured'` came from bench/levers.mjs (npm run bench:levers): DroneGame's own frame-budget
   bench, headless SwiftShader at 640×360, small ward seed 1337, foot + drone views, toggling one option
   at a time from High. Software rendering under-counts GPU fill cost (shadows, resolution, post passes),
   and its run-to-run noise is about ±6%, so options inside the noise carry an estimate instead
   (`src: 'est'`) with the measured draw-call change kept for the tooltip. Re-run the script after a
   rendering change and paste its suggested table over LEVERS. */

export const BENCH = { date: '2026-12-18', ward: 'small (600 m), seed 1337', renderer: 'SwiftShader 640×360', noise: 0.06 };

// For each control: what each choice costs (frame-time fraction over the cheapest choice), which one is
// cheapest, and the measured draw-call / triangle change where the bench saw one.
export const LEVERS = {
  'perf-scale': {
    name: 'Render resolution', src: 'est', kind: 'select',
    cost: { 0.5: 0, 0.75: 0.18, 1: 0.35, auto: 0.18 },
    note: 'Pixels drawn grow with the square of the resolution; on a GPU-bound machine this is the biggest single dial.',
  },
  'perf-dist': {
    name: 'Draw distance', src: 'measured', kind: 'select',
    cost: { 300: 0, 700: 0.09, 4000: 0.09 }, calls: -0.22, tris: -0.06,
    note: 'Near (300 m) vs Far: −22% draw calls, −6% triangles, −9% frame time. Medium (700 m) already covers a Close Ward, so it only saves on bigger wards.',
  },
  'opt-shadows': {
    name: 'Shadows', src: 'est', kind: 'check', cost: { true: 0.12, false: 0 }, calls: -0.06,
    note: 'Bench: −6% draw calls, frame change inside the noise. A real GPU pays more for the shadow pass (est. 10–20%).',
  },
  'perf-shadowq': {
    name: 'Shadow quality', src: 'est', kind: 'select', cost: { 1024: 0, 2048: 0.04 },
    note: 'A 2048 shadow map has 4× the texels of 1024. Only matters with shadows on.', needs: 'opt-shadows',
  },
  'perf-pixel': {
    name: 'Pixel-art textures', src: 'est', kind: 'check', cost: { true: 0.01, false: 0 },
    note: 'Bench: no measurable change. Texture look, not load.',
  },
  'perf-detail': {
    name: 'Building detail', src: 'est', kind: 'check', cost: { true: 0.03, false: 0 }, tris: -0.04,
    note: 'Bench: −4% triangles, frame change inside the noise.',
  },
  'perf-grow': {
    name: 'Vines & rooftop plants', src: 'measured', kind: 'check', cost: { true: 0.02, false: 0 }, calls: -0.09,
    note: 'Bench: −9% draw calls when off. Helps most on machines short on draw calls (CPU-bound).',
  },
  'perf-grass': {
    name: 'Grass', src: 'est', kind: 'check', cost: { true: 0.03, false: 0 }, calls: -0.06,
    note: 'Bench: −6% draw calls, frame change inside the noise.',
  },
  'perf-grassd': {
    name: 'Grass density', src: 'est', kind: 'select', cost: { 0.3: 0, 0.6: 0.01, 1: 0.02 }, needs: 'perf-grass',
    note: 'More blades per patch. Only matters with grass on.',
  },
  'perf-fx': {
    name: 'Sparks, debris & smoke', src: 'est', kind: 'check', cost: { true: 0.02, false: 0 },
    note: 'Only costs during fights; the bench scene is quiet.',
  },
  'perf-fires': {
    name: 'Fire lighting at night', src: 'est', kind: 'check', cost: { true: 0.03, false: 0 },
    note: 'Extra lights at night; the bench runs in daylight.',
  },
  'perf-pip': {
    name: 'Sparrow-cam viewport', src: 'est', kind: 'check', cost: { true: 0.08, false: 0 }, calls: -0.06,
    note: 'Draws the scene a second time while on foot with the Sparrow out. Bench: −6% draw calls.',
  },
  'opt-dof': {
    name: 'Distance blur', src: 'est', kind: 'check', cost: { true: 0.06, false: 0 },
    note: 'A full-screen post pass.',
  },
  'opt-grade': {
    name: 'World grade', src: 'est', kind: 'select', cost: { 0: 0, 1: 0.02, 2: 0.05, 3: 0.08 },
    note: 'Full-screen post pass; the richer grades do more work per pixel.',
  },
};

// Ward size. Frame time fitted to two measured sizes, small 600 m (164 ms) and medium 800 m (239 ms):
// a fixed part plus a part that grows with playable area. Building counts are means over seeds 1–3.
const FIT = { fixed: 87.4, perHa: 3.18 };
const BUILDINGS = [[400, 91], [450, 162], [500, 236], [600, 383], [800, 814]];
const MARGIN = 55;
export const haOf = (span) => Math.max(0, span - 2 * MARGIN) ** 2 / 1e4;
export const ft2Of = (span) => haOf(span) * 1e4 * 10.7639;
export function buildingsOf(span) {
  if (span <= BUILDINGS[0][0]) return Math.round(BUILDINGS[0][1] * haOf(span) / haOf(BUILDINGS[0][0]));
  for (let i = 1; i < BUILDINGS.length; i++) {
    const [s1, b1] = BUILDINGS[i];
    if (span <= s1) { const [s0, b0] = BUILDINGS[i - 1]; return Math.round(b0 + (b1 - b0) * (span - s0) / (s1 - s0)); }
  }
  const [sL, bL] = BUILDINGS.at(-1); return Math.round(bL * haOf(span) / haOf(sL));
}
/** Frame time of a ward this size relative to an 800 m Held Ward (1 = same). */
export const spanFrame = (span) => (FIT.fixed + FIT.perHa * haOf(span)) / (FIT.fixed + FIT.perHa * haOf(800));

const keyOf = (v) => (typeof v === 'boolean' ? String(v) : String(v));
/** The cost (frame fraction over the cheapest choice) of a control at value v, after its `needs`. */
export function leverCost(id, v, values = {}) {
  const L = LEVERS[id]; if (!L) return 0;
  if (L.needs && values[L.needs] === false) return 0;
  return L.cost[keyOf(v)] ?? 0;
}
/** Largest cost any option can have: the full length of a bar. */
export const MAX_COST = Math.max(...Object.values(LEVERS).flatMap((L) => Object.values(L.cost)), 1 - spanFrame(400));

// The High preset (main.js perfPresets().high, grade off, blur off) as control values: 100% load.
export const HIGH = { 'perf-scale': 'auto', 'perf-dist': 4000, 'opt-shadows': true, 'perf-shadowq': 2048, 'perf-pixel': true, 'perf-detail': true, 'perf-grow': true, 'perf-grass': true, 'perf-grassd': 1, 'perf-fx': true, 'perf-fires': true, 'perf-pip': true, 'opt-dof': false, 'opt-grade': 0 };
const product = (values) => Object.keys(LEVERS).reduce((t, id) => t * (1 + leverCost(id, values[id], values)), 1);
/** Estimated frame time of the current settings relative to the High preset on an 800 m ward (1 = same). */
export function totalLoad(values, span = 800) { return (product(values) / product(HIGH)) * spanFrame(span); }

export function tooltipOf(id) {
  const L = LEVERS[id]; if (!L) return '';
  const opts = Object.entries(L.cost).sort((a, b) => a[1] - b[1]).map(([k, c]) => `${k === 'true' ? 'on' : k === 'false' ? 'off' : k}: ${c ? '+' + Math.round(c * 100) + '%' : 'cheapest'}`).join(' · ');
  const meas = [L.calls && `${Math.round(L.calls * 100)}% draw calls`, L.tris && `${Math.round(L.tris * 100)}% triangles`].filter(Boolean).join(', ');
  return `${L.name} — frame time ${opts}${L.src === 'est' ? ' (estimate)' : ' (measured)'}\n${L.note}${meas && !L.note.includes('draw calls') ? `\nBench, cheapest vs High: ${meas}.` : ''}`;
}
export const fmtSpan = (span) => `${span} m · ${haOf(span).toFixed(1)} ha · ${(ft2Of(span) / 1e6).toFixed(2)}M ft² · ~${buildingsOf(span)} buildings`;

// ---------- DOM: bars, tooltips and the total bar (browser only) ----------
const level = (c) => (c >= 0.15 ? 'hi' : c >= 0.05 ? 'mid' : 'lo');
function bar(c, est) {
  const b = document.createElement('span');
  b.className = `pcost ${level(c)}${est ? ' est' : ''}`;
  b.innerHTML = '<i></i>';
  b.firstChild.style.width = `${Math.round(100 * Math.min(1, c / MAX_COST))}%`;
  return b;
}
let tip = null;
function showTip(el, text) {
  if (!tip) { tip = document.createElement('div'); tip.id = 'pcost-tip'; tip.setAttribute('role', 'tooltip'); document.body.appendChild(tip); }
  tip.textContent = text; tip.hidden = false;
  const r = el.getBoundingClientRect();
  tip.style.left = `${Math.min(window.innerWidth - 300, Math.max(8, r.left))}px`;
  tip.style.top = `${r.bottom + 6}px`;
}
const hideTip = () => { if (tip) tip.hidden = true; };

/** Put a cost bar beside each graphics option and the ward-size slider; read(id) gives a control's value. */
export function mountCostBars({ read, span }) {
  const bars = new Map();
  for (const [id, L] of Object.entries(LEVERS)) {
    const el = document.getElementById(id); if (!el) continue;
    const host = el.closest('label.check') || el.closest('.row') || el.parentElement;
    const b = bar(0, L.src === 'est'); b.tabIndex = 0; b.setAttribute('aria-label', `${L.name} performance cost`);
    const on = () => showTip(b, tooltipOf(id) + `\nNow: +${Math.round(100 * leverCost(id, read(id), readAll()))}% frame time.`);
    b.addEventListener('mouseenter', on); b.addEventListener('focus', on);
    b.addEventListener('mouseleave', hideTip); b.addEventListener('blur', hideTip);
    host.appendChild(b); bars.set(id, b);
  }
  const readAll = () => Object.fromEntries(Object.keys(LEVERS).map((id) => [id, read(id)]));
  // total bar at the top of the graphics pane
  const pane = document.getElementById('perf-preset')?.closest('.stab');
  let total = null;
  if (pane) {
    total = document.createElement('div'); total.id = 'pcost-total'; total.tabIndex = 0;
    total.innerHTML = '<div class="pt-head"><span>Estimated load</span><b></b></div><span class="pcost wide"><i></i></span>';
    const on = () => showTip(total, `Estimated frame time of these settings on this ward size, against the High preset on an 800 m Held Ward (100%).\nBars: green under 5%, amber 5–15%, red over 15% of frame time. Striped bars are estimates; solid ones were measured (${BENCH.renderer}, ${BENCH.ward}).`);
    total.addEventListener('mouseenter', on); total.addEventListener('focus', on);
    total.addEventListener('mouseleave', hideTip); total.addEventListener('blur', hideTip);
    pane.prepend(total);
  }
  const spanBar = document.getElementById('city-span-row') && bar(0, false);
  if (spanBar) {
    spanBar.tabIndex = 0;
    const on = () => { const s = span(); showTip(spanBar, `Ward size — ${fmtSpan(s)}\nFrame time ${Math.round(100 * spanFrame(s))}% of an 800 m ward (fitted to measured 600 m and 800 m wards). Measured at 450 m vs 600 m: −32% draw calls, −51% triangles. Patrols scale with the area.`); };
    spanBar.addEventListener('mouseenter', on); spanBar.addEventListener('focus', on);
    spanBar.addEventListener('mouseleave', hideTip); spanBar.addEventListener('blur', hideTip);
    document.getElementById('city-span-row').appendChild(spanBar);
  }
  const update = () => {
    const v = readAll();
    for (const [id, b] of bars) {
      const c = leverCost(id, v[id], v), L = LEVERS[id];
      b.className = `pcost ${level(c)}${L.src === 'est' ? ' est' : ''}`;
      b.firstChild.style.width = `${Math.round(100 * Math.min(1, c / MAX_COST))}%`;
    }
    const s = span();
    if (spanBar) { const c = Math.max(0, spanFrame(s) - spanFrame(400)); spanBar.className = `pcost ${level(c)}`; spanBar.firstChild.style.width = `${Math.round(100 * Math.min(1, c / MAX_COST))}%`; }
    if (total) {
      const t = totalLoad(v, s);
      total.querySelector('b').textContent = `${Math.round(100 * t)}%`;
      const i = total.querySelector('i'); i.style.width = `${Math.round(100 * Math.min(1, t / 1.3))}%`;
      i.parentElement.className = `pcost wide ${t > 0.9 ? 'hi' : t > 0.6 ? 'mid' : 'lo'}`;
    }
  };
  update();
  return update;
}
