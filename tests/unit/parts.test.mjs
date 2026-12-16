import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PARTS, PRESETS, SLOTS, part, resolve, computeStats, motorPower, hoverPower, G,
  TRANSFORM_MASS, TRANSFORM_ENDURANCE, TOOL_CAM_MASS, AIR_TYPES, newDesignId, loadDesigns,
} from '../../src/bots/parts.js';

const all = Object.values(PARTS).flat();
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

test('every part id is unique and every part has a positive mass and a name', () => {
  assert.equal(new Set(all.map((p) => p.id)).size, all.length);
  for (const p of all) {
    assert.ok(p.mass > 0, `${p.id} mass`);
    assert.ok(p.name && p.desc, `${p.id} name/desc`);
  }
});

test('part() finds every part by id and returns undefined for unknown ids', () => {
  for (const p of all) assert.equal(part(p.id), p);
  assert.equal(part('nope'), undefined);
});

test('every catalogue category has a slot', () => {
  const slotIds = new Set(SLOTS.map((s) => s.id));
  for (const k of Object.keys(PARTS)) assert.ok(slotIds.has(k), k);
});

test('every flying/driving part has the numbers its physics needs', () => {
  for (const l of PARTS.locomotion) {
    if (['quad', 'boat', 'wing', 'sub', 'avian'].includes(l.type)) assert.ok(l.thrust > 0, `${l.id} thrust`);
    if (l.type === 'quad') assert.ok(l.cda > 0, `${l.id} cda`);
    if (['wing', 'avian'].includes(l.type)) assert.ok(l.wingArea > 0, `${l.id} wingArea`);
    if (l.ground) assert.ok(l.speed > 0 && l.accel > 0 && l.turn > 0, `${l.id} ground stats`);
  }
  for (const b of PARTS.battery) assert.ok(b.capacity > 0);
  for (const c of PARTS.controller) assert.ok(c.range > 0);
  for (const f of PARTS.frame) assert.ok(f.hp > 0 && f.handling > 0 && f.scale > 0);
});

test('every preset references real parts, at most two tools, and has a unique id', () => {
  assert.equal(new Set(PRESETS.map((p) => p.id)).size, PRESETS.length);
  for (const d of PRESETS) {
    const p = d.parts;
    for (const slot of ['controller', 'frame', 'battery', 'locomotion', 'camera']) {
      assert.ok(part(p[slot]), `${d.id}.${slot} = ${p[slot]}`);
      assert.ok(PARTS[slot].includes(part(p[slot])), `${d.id}.${slot} is in the ${slot} category`);
    }
    if (p.locomotion2) assert.ok(PARTS.locomotion.includes(part(p.locomotion2)));
    assert.ok(p.tools.length <= 2);
    for (const t of p.tools) assert.ok(PARTS.tools.includes(part(t)), `${d.id} tool ${t}`);
  }
});

test('every preset produces finite, sane stats', () => {
  for (const d of PRESETS) {
    const s = computeStats(d);
    for (const k of ['mass', 'handling', 'hp', 'armor', 'ram', 'range', 'energy', 'topSpeed', 'endurance', 'speedK']) {
      assert.ok(isNum(s[k]), `${d.id}.${k} = ${s[k]}`);
    }
    assert.ok(s.mass > 0 && s.topSpeed > 0 && s.endurance > 0, d.id);
    assert.ok(s.handling >= 0.3 && s.handling <= 1.6, `${d.id} handling clamp`);
    assert.ok(Array.isArray(s.warnings));
  }
});

test('the default Iron Sparrow can take off and has no takeoff warning', () => {
  const s = computeStats(PRESETS.find((p) => p.id === 'preset-racer'));
  assert.ok(s.twr > 1.5, `twr ${s.twr}`);
  assert.ok(!s.warnings.some((w) => /Too heavy|Low thrust/.test(w)));
});

test('mass is the sum of the parts', () => {
  const d = { parts: { controller: 'ctl-basic', frame: 'frame-light', battery: 'bat-10', locomotion: 'loco-quad', camera: 'cam-analog', tools: ['tool-pistol'] } };
  const expect = 0.05 + 0.45 + 0.15 + 0.5 + 0.02 + 0.6;
  assert.ok(Math.abs(computeStats(d).mass - expect) < 1e-9);
});

test('tool cameras add mass only for tools actually fitted', () => {
  const base = { controller: 'ctl-basic', frame: 'frame-light', battery: 'bat-10', locomotion: 'loco-quad', camera: 'cam-analog', tools: ['tool-pistol'] };
  const m0 = computeStats({ parts: base }).mass;
  const s = computeStats({ parts: { ...base, toolCams: ['tool-pistol', 'tool-bomb'] } });
  assert.deepEqual(s.toolCams, ['tool-pistol']);
  assert.ok(Math.abs(s.mass - m0 - TOOL_CAM_MASS) < 1e-9);
});

test('quad physics: thrust-to-weight, hover power and endurance follow the formulas', () => {
  const d = PRESETS.find((p) => p.id === 'preset-racer');
  const s = computeStats(d);
  const W = s.mass * G;
  assert.ok(Math.abs(s.twr - part('loco-sparrow').thrust / W) < 1e-9);
  assert.ok(Math.abs(s.endurance - s.energy / hoverPower(W) / 60) < 1e-9);
});

test('a quad on the raft hull is sluggish and says so', () => {
  const d = { parts: { controller: 'ctl-fibre', frame: 'frame-barge', battery: 'bat-20', locomotion: 'loco-quad', camera: 'cam-sonar', tools: ['tool-chainsaw', 'tool-rocket'] } };
  const s = computeStats(d);
  assert.ok(s.twr >= 1.05 && s.twr < 1.5, `twr ${s.twr}`);
  assert.ok(s.warnings.some((w) => /Low thrust-to-weight/.test(w)));
});

test('flapping wings too weak for the weight warn', () => {
  const s = computeStats({ parts: { controller: 'ctl-fibre', frame: 'frame-heavy', battery: 'bat-20', locomotion: 'loco-avian', camera: 'cam-sonar', tools: ['tool-chainsaw', 'tool-rocket'] } });
  assert.ok(s.twr < 1.1);
  assert.ok(s.warnings.some((w) => /Wings too weak/.test(w)));
});

test('more weight means a slower, shorter-lived quad', () => {
  const light = computeStats({ parts: { controller: 'ctl-basic', frame: 'frame-light', battery: 'bat-20', locomotion: 'loco-quad', camera: 'cam-analog', tools: [] } });
  const heavy = computeStats({ parts: { controller: 'ctl-basic', frame: 'frame-heavy', battery: 'bat-20', locomotion: 'loco-quad', camera: 'cam-analog', tools: ['tool-revolver'] } });
  assert.ok(heavy.mass > light.mass);
  assert.ok(heavy.topSpeed < light.topSpeed);
  assert.ok(heavy.endurance < light.endurance);
  assert.ok(heavy.handling < light.handling);
});

test('a bigger battery lasts longer', () => {
  const mk = (b) => computeStats({ parts: { controller: 'ctl-basic', frame: 'frame-light', battery: b, locomotion: 'loco-treads', camera: 'cam-analog', tools: [] } });
  assert.ok(mk('bat-20').endurance > mk('bat-10').endurance);
});

test('a transforming build pays mass and endurance', () => {
  const base = { controller: 'ctl-lr', frame: 'frame-light', battery: 'bat-20', locomotion: 'loco-quad', camera: 'cam-analog-th', tools: ['tool-target'] };
  const plain = computeStats({ parts: base });
  const tr = computeStats({ parts: { ...base, locomotion2: 'loco-spider' } });
  assert.ok(Math.abs(tr.mass - (plain.mass + part('loco-spider').mass + TRANSFORM_MASS)) < 1e-9);
  assert.ok(Math.abs(tr.energy - plain.energy * TRANSFORM_ENDURANCE) < 1e-9);
  assert.equal(tr.transform, part('loco-spider').name);
  assert.match(tr.notes, /Transforms into/);
});

test('the same locomotion in both slots is not a transform', () => {
  const r = resolve({ parts: { locomotion: 'loco-quad', locomotion2: 'loco-quad', tools: [] } });
  assert.equal(r.loco2, null);
});

test('computeStats can be asked for the other form of a transformer', () => {
  const d = PRESETS.find((p) => p.id === 'preset-transformer');
  const asSpider = computeStats(d, 'loco-spider');
  assert.equal(asSpider.twr, undefined, 'ground form has no thrust-to-weight');
  assert.match(asSpider.notes, /Climbs walls/);
  assert.ok(computeStats(d).twr > 1);
});

test('resolve falls back to the first part of each slot for unknown ids and caps tools at two', () => {
  const r = resolve({ parts: { controller: 'x', frame: 'x', battery: 'x', locomotion: 'x', camera: 'x', tools: ['tool-pistol', 'bogus', 'tool-bomb', 'tool-emp'] } });
  assert.equal(r.controller, PARTS.controller[0]);
  assert.equal(r.frame, PARTS.frame[0]);
  assert.equal(r.battery, PARTS.battery[0]);
  assert.equal(r.loco, PARTS.locomotion[0]);
  assert.equal(r.camera, PARTS.camera[0]);
  assert.deepEqual(r.tools.map((t) => t.id), ['tool-pistol', 'tool-bomb']);
});

test('sealed comes from a sealed frame or sealed locomotion', () => {
  const mk = (frame, loco) => computeStats({ parts: { controller: 'ctl-basic', frame, battery: 'bat-10', locomotion: loco, camera: 'cam-analog', tools: [] } }).sealed;
  assert.equal(mk('frame-light', 'loco-quad'), false);
  assert.equal(mk('frame-sealed', 'loco-quad'), true);
  assert.equal(mk('frame-light', 'loco-sub'), true);
});

test('warnings and notes for tools', () => {
  const mk = (loco, tools, extra = {}) => computeStats({ parts: { controller: 'ctl-basic', frame: 'frame-light', battery: 'bat-10', locomotion: loco, camera: 'cam-analog', tools, ...extra } });
  assert.ok(mk('loco-treads', ['tool-bomb']).warnings.some((w) => /Bombs work best from the air/.test(w)));
  assert.ok(!mk('loco-quad', ['tool-bomb']).warnings.some((w) => /Bombs/.test(w)));
  assert.ok(mk('loco-quad', []).warnings.some((w) => /No tools/.test(w)));
  assert.match(mk('loco-quad', ['tool-pistol']).notes, /No Target Identifier/);
  assert.doesNotMatch(mk('loco-quad', ['tool-target']).notes || '', /No Target Identifier/);
  assert.match(mk('loco-quad', [], { controller: 'ctl-fibre' }).notes, /Fibre: hard 350 m leash/);
  assert.ok(mk('loco-wing', [], { camera: 'cam-periscope' }).warnings.some((w) => /periscope/.test(w)));
});

test('floating: frame and locomotion buoyancy against mass', () => {
  const cart = computeStats({ parts: { controller: 'ctl-basic', frame: 'frame-light', battery: 'bat-20', locomotion: 'loco-wheels', camera: 'cam-analog', tools: ['tool-pistol'] } });
  assert.equal(cart.floats, false);
  assert.match(cart.notes, /Sinks and drives along the bottom/);
  assert.equal(computeStats(PRESETS.find((p) => p.id === 'preset-barge')).floats, true);
  assert.equal(computeStats(PRESETS.find((p) => p.id === 'preset-boat')).floats, true);
});

test('no boat build in the catalogue is heavy enough to sink', () => {
  // The heaviest boat build (heavy frame, every heavy part) still floats, so the
  // "Overloaded hull" warning cannot appear with today's parts. Guarding it keeps that visible.
  const s = computeStats({ parts: { controller: 'ctl-fibre', frame: 'frame-heavy', battery: 'bat-20', locomotion: 'loco-boat', camera: 'cam-sonar', tools: ['tool-chainsaw', 'tool-revolver'], toolCams: ['tool-chainsaw', 'tool-revolver'] } });
  assert.equal(s.floats, true);
});

test('motor power grows faster than thrust and has a 2 W idle floor', () => {
  assert.equal(motorPower(0), 2);
  assert.ok(motorPower(20) / motorPower(10) > 2);
  assert.equal(motorPower(-10), motorPower(10));
});

test('AIR_TYPES lists the flying locomotion types', () => {
  for (const t of AIR_TYPES) assert.ok(PARTS.locomotion.some((l) => l.type === t), t);
  assert.ok(!AIR_TYPES.has('wheels'));
});

test('newDesignId makes short, distinct ids', () => {
  const ids = new Set(Array.from({ length: 200 }, newDesignId));
  assert.ok(ids.size > 195);
  for (const id of ids) assert.match(id, /^d-[a-z0-9]{1,7}$/);
});

test('loadDesigns lists the presets plus valid saved designs, and survives junk', () => {
  localStorage.clear();
  assert.deepEqual(loadDesigns(), PRESETS);
  localStorage.setItem('skydrone.designs', JSON.stringify([{ id: 'd-1', parts: PRESETS[0].parts }, null, { id: 'bad' }]));
  const ds = loadDesigns();
  assert.equal(ds.length, PRESETS.length + 1);
  assert.equal(ds.at(-1).id, 'd-1');
  localStorage.setItem('skydrone.designs', '{not json');
  assert.deepEqual(loadDesigns(), PRESETS);
  localStorage.clear();
});
