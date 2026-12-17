/* The route (campaign layer). At the start of a run the Eyrie's scouts chalk the way to the Margrave:
   five wards, drawn as a map of nodes. Ward 1 is where the party enters; Wards 2-4 offer three nodes
   each; Ward 5 holds the Iron Margrave, reached by one of two roads. Every node is a road (its trials,
   bounty and what the Eyrie thinks of it) into a ward of a given mode (Close / Held / Sundered / Long
   Dark). From a node only the nodes it is joined to can be taken next, so a route is planned, not just
   picked: the safe Eyrie road in Ward 3 may only be reached through the Iron road in Ward 2.
   Pure data plus one picker; seeded so host, save and resume agree. */
import { ROADS } from './roaddata.js';
import { WARD_MODES, normalizeWardSize } from './wardmodes.js';

const MODE_ODDS = [['medium', 40], ['small', 25], ['large', 25], ['huge', 10]];
const BOSS_ODDS = [['medium', 50], ['small', 30], ['large', 20]]; // the Margrave never hides in the Long Dark
const MODE_TAG = { small: 'Close', medium: 'Held', large: 'Sundered', huge: 'Long Dark' };

function rng(seed) { // mulberry32
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const weighted = (odds, r) => { let x = r() * odds.reduce((s, [, w]) => s + w, 0); for (const [k, w] of odds) if ((x -= w) < 0) return k; return odds[0][0]; };
function shuffle(a, r) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

/* route = { v, seed, cols: [[{ road, size, next: [i...] }]], path: [i per ward entered] } */
export function makeRoute(seed, { standing = 0, startSize = 'medium', wards = 5 } = {}) {
  const r = rng(seed);
  const pool = ROADS.filter((x) => x.id !== 'eyrie' && (!x.unbound || standing < 20)).map((x) => x.id);
  const cols = [[{ road: null, size: normalizeWardSize(startSize), next: [] }]];
  for (let c = 1; c < wards - 1; c++) {
    const ids = shuffle([...pool], r).slice(0, 2);
    ids.splice(Math.floor(r() * 3), 0, 'eyrie'); // the Eyrie's road is always somewhere in the column
    cols.push(ids.map((road) => ({ road, size: weighted(MODE_ODDS, r), next: [] })));
  }
  // Two roads into the Margrave's ward: the Eyrie's, and one harder.
  const hard = shuffle(pool.filter((id) => ROADS.find((x) => x.id === id).mods.length), r)[0] || pool[0];
  cols.push(shuffle(['eyrie', hard], r).map((road) => ({ road, size: weighted(BOSS_ODDS, r), next: [] })));
  // Join each column to the next: every node leads somewhere, every node can be reached.
  for (let c = 0; c < cols.length - 1; c++) {
    const A = cols[c], B = cols[c + 1];
    if (A.length === 1 || B.length < A.length) { for (const n of A) n.next = B.map((_, j) => j); continue; }
    A.forEach((n, i) => {
      const j = Math.min(i, B.length - 1);
      n.next = [j];
      const side = r() < 0.5 ? j - 1 : j + 1;
      if (r() < 0.6 && side >= 0 && side < B.length) n.next.push(side);
    });
    B.forEach((_, j) => { if (!A.some((n) => n.next.includes(j))) A[Math.min(j, A.length - 1)].next.push(j); });
    for (const n of A) n.next.sort((x, y) => x - y);
  }
  return { v: 1, seed, cols, path: [0] };
}

// The node the party stands on, and the nodes it may take next (as indices into the next column).
export const here = (route) => route.cols[route.path.length - 1]?.[route.path[route.path.length - 1]] || null;
export const reachable = (route) => (here(route)?.next || []);
export const nextCol = (route) => route.cols[route.path.length] || null;
export function take(route, j) { route.path.push(j); return route.cols[route.path.length - 1][j]; }
export const isValidRoute = (route) => !!(route && route.v === 1 && Array.isArray(route.cols) && Array.isArray(route.path) && route.path.length >= 1);

export const roadOf = (node) => ROADS.find((x) => x.id === node?.road) || null;
const modeName = (size) => WARD_MODES[size]?.name || size;
const trials = (road, mods) => road?.mods.map((m) => mods[m]?.name).filter(Boolean).join(' · ') || 'no trials';
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// Shows the map; resolves with the chosen index in the next column. Keys 1-n or a click.
export function pickNode(route, { standing = 0, unbound = false, mods = {} } = {}) {
  const col = nextCol(route), opts = reachable(route), at = route.path.length; // the ward to enter is at + 1
  return new Promise((resolve) => {
    const el = document.createElement('div'); el.id = 'roads'; el.className = 'route';
    const W = 100 / route.cols.length;
    const pos = (c, i) => ({ x: (c + 0.5) * W, y: ((i + 0.5) / route.cols[c].length) * 100 });
    const lines = route.cols.slice(0, -1).flatMap((A, c) => A.flatMap((n, i) => n.next.map((j) => {
      const a = pos(c, i), b = pos(c + 1, j);
      const walked = route.path[c] === i && route.path[c + 1] === j;
      const open = c === at - 1 && route.path[c] === i;
      return `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" class="${walked ? 'walked' : open ? 'open' : ''}"/>`;
    })));
    const nodes = route.cols.flatMap((A, c) => A.map((n, i) => {
      const p = pos(c, i), road = roadOf(n);
      const state = route.path[c] === i && c < at ? 'past' : c === at && opts.includes(i) ? 'open' : c < at ? 'gone' : 'ahead';
      const k = state === 'open' ? opts.indexOf(i) + 1 : 0;
      const boss = c === route.cols.length - 1;
      const short = (road?.name || '').replace(/^The /, ''), cap = short.charAt(0).toUpperCase() + short.slice(1);
      const name = c === 0 ? 'Postern' : boss ? `♛ ${cap}` : cap;
      return `<div class="rn ${state}${boss ? ' boss' : ''}" data-c="${c}" data-i="${i}" style="left:${p.x}%;top:${p.y}%" title="${esc(`${boss ? 'The Iron Margrave, by ' : ''}${road?.name || 'Ward 1'} · ${modeName(n.size)} · ${trials(road, mods)}`)}">${k ? `<i>${k}</i>` : ''}<b>${esc(name)}</b><span>${MODE_TAG[n.size] || ''}</span></div>`;
    })).join('');
    const cards = opts.map((j, k) => {
      const n = col[j], road = roadOf(n);
      const boss = at === route.cols.length - 1;
      return `<button type="button" class="road" data-j="${j}"><b>${k + 1} · ${esc(road.name)}${boss ? ' — to the Margrave' : ''}</b><span>${esc(road.s)}</span><span class="mode">${esc(modeName(n.size))}: ${esc(WARD_MODES[n.size]?.blurb || '')}</span><em>${esc(trials(road, mods))} · bounty ×${road.k} · standing ${road.st > 0 ? '+' : ''}${road.st}</em></button>`;
    }).join('');
    el.innerHTML = `<div class="panel"><h2>The road to Ward ${at + 1}</h2><p class="sub">Eyrie standing ${standing}${unbound ? ' · UNBOUND' : ''} · the way to the Margrave, as the scouts chalked it · pick a road (1–${opts.length})</p>`
      + `<div class="route-map"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${lines.join('')}</svg>${nodes}</div>`
      + `<div class="road-list">${cards}</div></div>`;
    document.body.appendChild(el);
    const mark = (j, on) => el.querySelector(`.rn[data-c="${at}"][data-i="${j}"]`)?.classList.toggle('hot', on);
    const done = (j) => { removeEventListener('keydown', key, true); el.remove(); resolve(j); };
    const key = (ev) => { const n = +ev.key; if (n >= 1 && n <= opts.length) { ev.preventDefault(); ev.stopPropagation(); done(opts[n - 1]); } };
    addEventListener('keydown', key, true);
    el.querySelectorAll('.road').forEach((b) => {
      const j = +b.dataset.j;
      b.addEventListener('click', () => done(j));
      for (const [ev, on] of [['mouseenter', true], ['focus', true], ['mouseleave', false], ['blur', false]]) b.addEventListener(ev, () => mark(j, on));
    });
    el.querySelectorAll('.rn.open').forEach((d) => d.addEventListener('click', () => done(+d.dataset.i)));
  });
}
