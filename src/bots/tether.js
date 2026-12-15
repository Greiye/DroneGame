/* Tether physics: how much of the Falconer's signal survives the way to the Sparrow.
   The line from the source (the Falconer's raised hand, or a Signal-Lantern) to the bird is sampled
   every couple of metres; each sample inside a material adds "lost metres" to the plain distance:
   wet concrete (solid buildings) is worst, hollow halls less, flood water near total, canopy a little.
   A clear line of sight gets a small bonus. Returns { eff, cause } where eff is the effective distance. */

const LOSS = { stone: 9, hall: 3, water: 30, canopy: 1.2 }; // lost metres per metre travelled through it
const CELL = 12;

function grids(world) {
  if (world._tetherGrid) return world._tetherGrid;
  const b = new Map(), t = new Map();
  const put = (m, x0, z0, x1, z1, v) => {
    for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) {
      const k = i * 4096 + j; let a = m.get(k); if (!a) m.set(k, (a = [])); a.push(v);
    }
  };
  for (const bd of world.buildings || []) if (bd.ax !== undefined) put(b, bd.ax, bd.az, bd.bx, bd.bz, bd);
  for (const tr of world.trees || []) { const r = 2.5 * (tr.s || 1); put(t, tr.x - r, tr.z - r, tr.x + r, tr.z + r, tr); }
  world._tetherGrid = { b, t };
  return world._tetherGrid;
}

function inBuilding(bd, x, y, z) {
  if (bd.wrecked || y < bd.y0 - 0.5 || y > bd.y0 + (bd.h || 10)) return false;
  if (bd.c === undefined) return x > bd.ax && x < bd.bx && z > bd.az && z < bd.bz;
  const dx = x - bd.cx, dz = z - bd.cz;
  const lx = dx * bd.c - dz * bd.s, lz = dx * bd.s + dz * bd.c;
  return Math.abs(lx) < bd.hx && Math.abs(lz) < bd.hz;
}

export function tetherPath(world, a, b, wallK = 1) { // wallK: Diversity Ears scale stone/hall loss
  if (!world?.buildings) return { eff: Math.hypot(a.x - b.x, a.z - b.z), cause: null };
  const G = grids(world);
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, len = Math.hypot(dx, dy, dz);
  const flat = Math.hypot(dx, dz);
  const n = Math.min(90, Math.max(2, Math.ceil(len / 2))), step = len / n;
  const lost = { stone: 0, hall: 0, water: 0, canopy: 0 };
  for (let i = 1; i < n; i++) {
    const t = i / n, x = a.x + dx * t, y = a.y + dy * t, z = a.z + dz * t;
    const k = Math.floor(x / CELL) * 4096 + Math.floor(z / CELL);
    if (y < world.waterLevelAt(x, z)) { lost.water += step; continue; }
    let hit = null;
    for (const bd of G.b.get(k) || []) if (inBuilding(bd, x, y, z)) { hit = bd; break; }
    if (hit) { lost[hit.hollow ? 'hall' : 'stone'] += step; continue; }
    for (const tr of G.t.get(k) || []) {
      const r = 2.5 * (tr.s || 1), ty = tr.y ?? world.groundAt(tr.x, tr.z);
      if ((x - tr.x) ** 2 + (z - tr.z) ** 2 < r * r && y > ty + 2 && y < ty + 9 * (tr.s || 1)) { lost.canopy += step; break; }
    }
  }
  let extra = 0, cause = null, worst = 0;
  for (const m in lost) { const e = lost[m] * LOSS[m] * (m === 'stone' || m === 'hall' ? wallK : 1); extra += e; if (e > worst && e > 8) { worst = e; cause = m; } }
  const eff = extra === 0 ? flat * 0.9 : flat + extra; // a clean line of sight carries a little further
  return { eff, cause, clear: extra === 0 };
}
