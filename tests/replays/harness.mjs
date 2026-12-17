/* Replay harness: loads the recorded scripts, runs them headlessly and compares the outcome summaries
   with the stored snapshots. Used by tests/replays/replay.test.mjs (CI) and tools/replay.mjs (update).

   Every replay runs with Math.random, Date.now and performance.now switched off: if the simulation
   ever reaches for one, the replay throws instead of quietly drifting. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const SCRIPTS = path.join(HERE, 'scripts');
export const SNAPSHOTS = path.join(HERE, 'snapshots');

// The game modules read localStorage (loadout standing). Give Node an in-memory one if it has none.
if (!globalThis.localStorage) await import('../unit/setup.mjs');

// input.js wires itself to window events: a minimal browser with one event bus and a pad list we control.
const listeners = new Map();
const fire = (type, ev = {}) => (listeners.get(type) || []).forEach((fn) => fn({ preventDefault() {}, ...ev }));
globalThis.addEventListener ??= (type, fn) => { if (!listeners.has(type)) listeners.set(type, []); listeners.get(type).push(fn); };
globalThis.matchMedia ??= () => ({ matches: false });
globalThis.document ??= { activeElement: null, body: { dataset: {} }, pointerLockElement: null, addEventListener: () => {}, exitPointerLock: () => {}, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] };
let pads = [];
if (!globalThis.navigator?.getGamepads) Object.defineProperty(globalThis, 'navigator', { value: { getGamepads: () => pads }, configurable: true });

const { Input } = await import('../../src/core/input.js');
const { runSkirmish } = await import('../../src/sim/skirmish.js');
const { runDive, HZ } = await import('../../src/sim/dive.js');
// Machine-AI replays run the real Enemy brains on Rapier: load its WASM once, before anything is sealed.
const { initAiWorld, runAiReplay } = await import('../../src/sim/aiworld.js');
await initAiWorld();
const { runSortie } = await import('../../src/sim/sortie.js');

/* Recorded device input -> the Sub's axes, through the real Input class (keyboard and gamepad).
   Script entries: { t, keys: { down: ['KeyC'], up: ['Space'] } } and { t, pad: { buttons: [13], axes: [lx, ly, rx, ry], lt, rt } }
   ({ t, pad: null } unplugs the pad). Held state lasts until the next entry changes it. */
function deviceControls(inputs) {
  listeners.clear(); pads = [];
  const inp = new Input();
  const evs = inputs.map((e) => ({ ...e, tick: Math.round(e.t * HZ) })).sort((a, b) => a.tick - b.tick);
  let i = 0;
  return (tick) => {
    while (i < evs.length && evs[i].tick <= tick) {
      const e = evs[i++];
      for (const code of e.keys?.down || []) fire('keydown', { code });
      for (const code of e.keys?.up || []) fire('keyup', { code });
      if ('pad' in e) pads = e.pad ? [makePad(e.pad)] : [];
    }
    inp.poll();
    return inp.axes('sub');
  };
}
function makePad({ buttons = [], axes = [0, 0, 0, 0], lt = 0, rt = 0 }) {
  return {
    axes,
    buttons: Array.from({ length: 17 }, (_, i) => {
      const v = i === 6 ? lt : i === 7 ? rt : buttons.includes(i) ? 1 : 0;
      return { pressed: v > 0.5, value: v };
    }),
  };
}

// Run a fn with every source of nondeterminism switched off. Two library callers are let through with a
// fixed value: Three.js naming a new object with a random UUID, and Rapier timing its step for its profiler.
// Neither feeds a decision; anything else that reaches for randomness or the clock still throws.
function sealed(fn) {
  const saved = [Math.random, Date.now, globalThis.performance?.now];
  const no = (what) => () => { throw new Error(`replay is not deterministic: the simulation called ${what}`); };
  const noRandom = no('Math.random()');
  Math.random = () => (new Error().stack.includes('generateUUID') ? 0.5 : noRandom()); Date.now = no('Date.now()');
  // Rapier's step times itself for its profiler (never for the physics): it reads a clock of 0.
  const noNow = no('performance.now()');
  if (globalThis.performance) globalThis.performance.now = () => (new Error().stack.includes('rapier3d') ? 0 : noNow());
  try { return fn(); } finally {
    [Math.random, Date.now] = saved;
    if (globalThis.performance) globalThis.performance.now = saved[2];
  }
}

export function runReplay(script) {
  localStorage.clear(); // default standing: the loadout opens the same tiers every run
  if (script.kind === 'dive') {
    const controls = script.device ? deviceControls(script.inputs || []) : null;
    return sealed(() => runDive(script, { controls }));
  }
  if (script.kind === 'skirmish') return sealed(() => runSkirmish(script));
  if (script.kind === 'ai') return sealed(() => runAiReplay(script));
  if (script.kind === 'sortie') return sealed(() => runSortie(script));
  throw new Error(`replay ${script.name}: unknown kind "${script.kind}"`);
}

export function loadScripts(only) {
  return fs.readdirSync(SCRIPTS).filter((f) => f.endsWith('.json')).sort()
    .map((f) => ({ file: f, ...JSON.parse(fs.readFileSync(path.join(SCRIPTS, f), 'utf8')) }))
    .filter((s) => !only || s.name === only || s.file === only);
}

export const snapshotPath = (name) => path.join(SNAPSHOTS, `${name}.json`);
export function readSnapshot(name) {
  try { return JSON.parse(fs.readFileSync(snapshotPath(name), 'utf8')); } catch { return null; }
}
export const format = (summary) => JSON.stringify(summary, null, 2) + '\n';
export function writeSnapshot(summary) { fs.writeFileSync(snapshotPath(summary.name), format(summary)); }

// Every leaf that differs, as "path: expected -> actual".
export function diff(expected, actual, at = '') {
  if (JSON.stringify(expected) === JSON.stringify(actual)) return [];
  const obj = (v) => v && typeof v === 'object';
  if (!obj(expected) || !obj(actual) || Array.isArray(expected) !== Array.isArray(actual)) return [`${at || '(root)'}: ${JSON.stringify(expected)} -> ${JSON.stringify(actual)}`];
  const keys = [...new Set([...Object.keys(expected), ...Object.keys(actual)])];
  return keys.flatMap((k) => diff(expected[k], actual[k], Array.isArray(expected) ? `${at}[${k}]` : at ? `${at}.${k}` : k));
}
