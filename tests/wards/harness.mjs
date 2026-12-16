/* Seeded ward snapshots: a grid ward is generated from a fixed seed and size, summarised (tile layout
   hash, counts, a few placed things) and compared with a stored JSON file. A failure means the
   generator's output moved; if intended, refresh with `npm run ward:update` and commit the files. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { wardFor } from '../../src/world/grid/ward.js';
import { loadPool } from '../../src/world/grid/pool.node.js';

const POOL = loadPool(); // the committed building files

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'snapshots');
export const CASES = [{ seed: 1337, size: 'medium' }, { seed: 42, size: 'small' }, { seed: 2026, size: 'large' }];
export const nameOf = (c) => `ward-${c.seed}-${c.size}`;
export const snapshotPath = (name) => path.join(DIR, `${name}.json`);

function fnv(arrs) {
  let h = 0x811c9dc5;
  for (const a of arrs) for (let k = 0; k < a.length; k++) { h ^= a[k] & 0xff; h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0');
}
const r2 = (v) => Math.round(v * 100) / 100;
const tally = (xs, key) => Object.fromEntries(Object.entries(xs.reduce((m, x) => ((m[key(x)] = (m[key(x)] || 0) + 1), m), {})).sort());

export function summarise(c) {
  const w = wardFor(c.seed, c.size, { prefabs: POOL }), t = w.tiles;
  return {
    name: nameOf(c), seed: c.seed, size: c.size,
    grid: { x0: w.gx0, z0: w.gz0, nx: w.nx, nz: w.nz },
    hash: { kind: fnv([t.kind]), level: fnv([t.level]), ramp: fnv([t.ramp]), props: fnv([new Int32Array(w.props.flatMap((p) => [p.x * 4, p.z * 4, p.yaw * 1000]))]) },
    districts: w.centres.map((q) => q.kind),
    tiles: tally([...t.kind], (k) => ['lot', 'walk', 'street', 'main', 'alley', 'plaza', 'verge'][k]),
    levels: tally([...t.level], (l) => l),
    ramps: t.ramp.reduce((n, v) => n + (v ? 1 : 0), 0),
    roads: { segments: w.segments.length, junctions: w.junctions.length, arterials: w.arterials.length },
    blocks: w.blocks.length, walls: w.walls.length,
    buildings: { count: w.buildings.length, byStyle: tally(w.buildings, (b) => b.style), first: w.buildings.slice(0, 3).map((b) => ({ x: b.cx, z: b.cz, w: b.w, d: b.d, h: r2(b.h), yaw: r2(b.yaw) })) },
    prefabs: tally(w.buildings.filter((b) => b.prefab), (b) => b.prefab),
    structures: { byKind: tally(w.structures, (q) => q.kind), floors: tally(w.structures.filter((q) => q.floors), (q) => q.floors), first: w.structures.filter((q) => q.deck).slice(0, 3).map((q) => ({ kind: q.kind, x0: r2(q.x0), z0: r2(q.z0), x1: r2(q.x1), z1: r2(q.z1), base: q.base, top: q.top })) },
    sockets: tally(w.sockets.list, (s) => s.t),
    props: tally(w.props, (p) => p.kind),
    checkpoints: w.checkpoints.map((q) => [r2(q.x), r2(q.z)]),
  };
}
export const readSnapshot = (name) => (fs.existsSync(snapshotPath(name)) ? JSON.parse(fs.readFileSync(snapshotPath(name), 'utf8')) : null);
export const format = (s) => `${JSON.stringify(s, null, 2)}\n`;
export const writeSnapshot = (s) => { fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(snapshotPath(s.name), format(s)); };
export function diff(a, b, at = '') {
  if (typeof a !== 'object' || a === null || typeof b !== 'object' || b === null) return JSON.stringify(a) === JSON.stringify(b) ? [] : [`${at}: ${JSON.stringify(a)} -> ${JSON.stringify(b)}`];
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])];
  return keys.flatMap((k) => diff(a[k], b[k], Array.isArray(a) ? `${at}[${k}]` : at ? `${at}.${k}` : k));
}
