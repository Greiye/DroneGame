import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { RunLog } from '../../src/game/runlog.js';

beforeEach(() => localStorage.clear());

const game = (o = {}) => ({
  side: 'falconer', mode: 'solo', net: null, role: 'sapper', upg: new Set(['quiet']), loadout: { primary: 'rifle', secondary: 'pistol', gadget: 'hack', cunning: ['key'] },
  perfPreset: 'low', standing: 10, mapIndex: 0, road: { id: 'iron', k: 1.6 }, money: 100,
  stats: { kills: 0, operatorDowns: 0, dronesLost: 0, handoffs: 0 }, bb: { seen: 0, traced: 0, intrusions: 0, hijacks: 0, drops: 0, trace: 0 },
  shepherd: { learned: new Set(['flank']) }, fps: 58.6, ...o,
});

test('begin records the run setup and stores it', () => {
  const log = new RunLog(), g = game();
  const id = log.begin(g);
  const [run] = RunLog.all();
  assert.equal(run.id, id);
  assert.equal(run.coop, 'solo');
  assert.equal(run.players, 1);
  assert.deepEqual(run.upg, ['quiet']);
  assert.deepEqual(run.cunning, ['key']);
  assert.equal(run.role, 'sapper');
  assert.equal(run.end, null);
  assert.ok(!Number.isNaN(Date.parse(run.at)));
});

test('co-op runs record host/client and the player count', () => {
  const log = new RunLog();
  log.begin(game({ net: { isHost: true, remotes: new Map([['a', 1], ['b', 2]]) } }));
  assert.equal(RunLog.all()[0].coop, 'host');
  assert.equal(RunLog.all()[0].players, 3);
});

test('a ward attempt records deltas, not totals', () => {
  const log = new RunLog(), g = game({ stats: { kills: 5, operatorDowns: 1, dronesLost: 0, handoffs: 0 }, bb: { seen: 2, traced: 0, intrusions: 0, hijacks: 0, drops: 1, trace: 10 } });
  log.begin(g);
  log.wardStart(g, { type: 'raid', mods: ['elite'], time: 'night' });
  g.stats = { kills: 12, operatorDowns: 2, dronesLost: 1, handoffs: 3 };
  g.bb = { seen: 7, traced: 1, intrusions: 2, hijacks: 1, drops: 1, trace: 64.4 };
  log.spend(30);
  g.money = 100 - 30 + 80;
  log.wardEnd(g, 'won');
  const w = RunLog.all()[0].wards[0];
  assert.equal(w.result, 'won');
  assert.equal(w.ward, 1);
  assert.equal(w.road, 'iron');
  assert.equal(w.k, 1.6);
  assert.equal(w.mission, 'raid');
  assert.deepEqual(w.mods, ['elite']);
  assert.deepEqual([w.kills, w.downs, w.dronesLost, w.handoffs], [7, 1, 1, 3]);
  assert.deepEqual([w.seen, w.traced, w.intrusions, w.hijacks, w.drops], [5, 1, 2, 1, 0]);
  assert.equal(w.traceMax, 64);
  assert.equal(w.silverOut, 30);
  assert.equal(w.silverIn, 80);
  assert.equal(w.silverEnd, 150);
  assert.deepEqual(w.shepLearned, ['flank']);
  assert.equal(w.fps, 59);
  assert.ok(Number.isInteger(w.secs) && w.secs >= 0);
});

test('a ward ends once: a second wardEnd is ignored', () => {
  const log = new RunLog(), g = game();
  log.begin(g); log.wardStart(g, { type: 'raid' });
  log.wardEnd(g, 'won'); log.wardEnd(g, 'lost');
  assert.equal(RunLog.all()[0].wards.length, 1);
  assert.equal(RunLog.all()[0].wards[0].result, 'won');
});

test('starting a new ward over an unfinished one closes it as replaced', () => {
  const log = new RunLog(), g = game();
  log.begin(g); log.wardStart(g, { type: 'a' }); log.wardStart(g, { type: 'b' }); log.wardEnd(g, 'won');
  assert.deepEqual(RunLog.all()[0].wards.map((w) => [w.mission, w.result]), [['a', 'replaced'], ['b', 'won']]);
});

test('end closes an open ward with the same reason and clears state', () => {
  const log = new RunLog(), g = game();
  log.begin(g); log.wardStart(g, { type: 'a' });
  g.standing = 4;
  log.end(g, 'quit');
  const run = RunLog.all()[0];
  assert.equal(run.end, 'quit');
  assert.equal(run.standing1, 4);
  assert.equal(run.wards[0].result, 'quit');
  assert.equal(log.run, null);
  log.wardEnd(g, 'won'); log.end(g, 'x'); // no-ops without a run
  assert.equal(RunLog.all().length, 1);
});

test('resuming continues the same record and counts resumes', () => {
  const g = game();
  const a = new RunLog(); const id = a.begin(g); a.wardStart(g, {}); a.wardEnd(g, 'won'); a.end(g, 'saved');
  const b = new RunLog(); assert.equal(b.begin(g, id), id);
  const runs = RunLog.all();
  assert.equal(runs.length, 1);
  assert.equal(runs[0].resumed, 1);
  assert.equal(runs[0].end, null);
  assert.equal(runs[0].wards.length, 1);
});

test('a resume id that is not stored starts a new run', () => {
  const log = new RunLog();
  const id = log.begin(game(), 'missing');
  assert.notEqual(id, 'missing');
  assert.equal(RunLog.all().length, 1);
});

test('only the last 60 runs are kept', () => {
  for (let i = 0; i < 65; i++) new RunLog().begin(game());
  assert.equal(RunLog.all().length, 60);
});

test('corrupt storage reads as no runs', () => {
  localStorage.setItem('skydrone.runlog', '{oops');
  assert.deepEqual(RunLog.all(), []);
  localStorage.setItem('skydrone.runlog', '{"a":1}');
  assert.deepEqual(RunLog.all(), []);
});

test('clear removes everything', () => {
  new RunLog().begin(game());
  RunLog.clear();
  assert.deepEqual(RunLog.all(), []);
});

test('CSV: header plus one row per ward, run fields repeated, values escaped', () => {
  const log = new RunLog(), g = game({ loadout: { primary: 'rifle', gadget: 'hack, deluxe', cunning: [] } });
  log.begin(g);
  log.wardStart(g, { type: 'say "hi"', mods: ['a', 'b'] }); log.wardEnd(g, 'won');
  g.mapIndex = 1; log.wardStart(g, { type: 'b' }); log.wardEnd(g, 'lost');
  const lines = RunLog.csv().split('\n');
  assert.equal(lines.length, 3);
  const head = lines[0].split(',');
  assert.equal(head[0], 'run');
  assert.ok(head.includes('silverEnd'));
  assert.ok(lines[1].startsWith(RunLog.all()[0].id + ','));
  assert.ok(lines[1].includes('"hack, deluxe"'), 'commas are quoted');
  assert.ok(lines[1].includes('"say ""hi"""'), 'quotes are doubled');
  assert.ok(lines[1].includes(',a b,'), 'arrays are space-joined');
  assert.ok(lines[2].includes(',2,'), 'second ward number');
});
