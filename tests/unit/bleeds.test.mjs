import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freshWounds, woundRoll, bleedTick, BLEED_HP, BLEED_CLOT, limbsHurt, triage, applyTreatment, freshMeds, MEDS, woundSummary, BODY_PARTS } from '../../src/game/wounds.js';

const seq = (...v) => { let i = 0; return () => v[i++ % v.length]; };
const fullParts = () => Object.fromEntries(Object.entries(BODY_PARTS).map(([k, p]) => [k, p.max]));

test('a light graze never bleeds; a big hit can bleed heavily', () => {
  const w = freshWounds();
  assert.deepEqual(woundRoll(w, 'torso', 4, () => 0), { bleed: 0, fracture: false });
  assert.equal(woundRoll(w, 'torso', 30, () => 0).bleed, 2);
  assert.equal(w.torso.bleed, 2);
});

test('the roll picks heavy, then light, then nothing', () => {
  // dd 30: heavy chance 0.35, light chance 0.45.
  const roll = (r) => { const w = freshWounds(); woundRoll(w, 'torso', 30, () => r); return w.torso.bleed; };
  assert.equal(roll(0.2), 2);
  assert.equal(roll(0.6), 1);
  assert.equal(roll(0.95), 0);
});

test('conditions only get worse from a hit', () => {
  const w = freshWounds();
  woundRoll(w, 'armL', 30, () => 0.01);
  assert.equal(w.armL.bleed, 2);
  assert.equal(woundRoll(w, 'armL', 8, () => 0.01).bleed, 0);
  assert.equal(w.armL.bleed, 2);
});

test('falls break legs and do not bleed', () => {
  const w = freshWounds();
  const r = woundRoll(w, 'legL', 24, () => 0.1, { cause: 'Fell' });
  assert.deepEqual(r, { bleed: 0, fracture: true });
});

test('a crippled limb is always broken; head and torso never break', () => {
  const w = freshWounds();
  assert.equal(woundRoll(w, 'armR', 6, () => 0.99, { crippled: true }).fracture, true);
  assert.equal(woundRoll(w, 'head', 60, () => 0, { crippled: true }).fracture, false);
  assert.equal(w.head.fracture, false);
});

test('bleed rate adds up, and light bleeds clot after BLEED_CLOT seconds', () => {
  const w = freshWounds();
  w.legL.bleed = 1; w.torso.bleed = 2;
  assert.equal(bleedTick(w, 1), BLEED_HP[1] + BLEED_HP[2]);
  bleedTick(w, BLEED_CLOT);
  assert.equal(w.legL.bleed, 0);
  assert.equal(w.torso.bleed, 2, 'heavy bleeds never clot');
});

test('limbsHurt counts crippled or broken limbs once each', () => {
  const parts = fullParts(), w = freshWounds();
  assert.equal(limbsHurt(parts, w, 'leg'), 0);
  w.legL.fracture = true;
  parts.legL = 0; parts.armR = 0;
  assert.equal(limbsHurt(parts, w, 'leg'), 1);
  assert.equal(limbsHurt(parts, w, 'arm'), 1);
});

test('triage: heavy bleed first, then light, then fracture, then plain damage', () => {
  const w = freshWounds(), kit = { ...freshMeds(), physick: 1 };
  assert.equal(triage(w, kit), null);
  assert.deepEqual(triage(w, kit, { hurt: true }), { item: 'physick', part: null, need: 'hurt' });
  w.armR.fracture = true; w.legL.bleed = 1; w.torso.bleed = 2;
  assert.deepEqual(triage(w, kit), { item: 'tourniquet', part: 'torso', need: 'heavy' });
  w.torso.bleed = 0;
  assert.deepEqual(triage(w, kit), { item: 'bandage', part: 'legL', need: 'light' });
  w.legL.bleed = 0;
  assert.deepEqual(triage(w, kit), { item: 'splint', part: 'armR', need: 'fracture' });
});

test('triage falls back to a physick kit, then to the next need you can treat', () => {
  const w = freshWounds();
  w.torso.bleed = 2; w.armL.fracture = true;
  assert.deepEqual(triage(w, { tourniquet: 0, splint: 0, physick: 1 }), { item: 'physick', part: 'torso', need: 'heavy' });
  assert.deepEqual(triage(w, { tourniquet: 0, splint: 1, physick: 0 }), { item: 'splint', part: 'armL', need: 'fracture' });
  assert.deepEqual(triage(w, { tourniquet: 0, splint: 0, physick: 0 }), { item: null, part: 'torso', need: 'heavy' });
});

test('treatments clear what they treat; a physick kit clears every bleed and one fracture', () => {
  const w = freshWounds();
  w.torso.bleed = 2; w.legR.bleed = 1; w.armL.fracture = true; w.legL.fracture = true;
  assert.deepEqual(applyTreatment(w, { item: 'tourniquet', part: 'torso' }), ['torso']);
  assert.equal(w.legR.bleed, 1);
  assert.deepEqual(applyTreatment(w, { item: 'splint', part: 'armL' }), ['armL']);
  assert.deepEqual(applyTreatment(w, { item: 'physick', part: null }).sort(), ['legL', 'legR']);
  assert.equal(woundSummary(w), '');
});

test('a fresh kit fits the carry limits', () => {
  for (const [k, n] of Object.entries(freshMeds())) assert.ok(n <= MEDS[k].max && n > 0, k);
});

test('woundSummary names each condition', () => {
  const w = freshWounds();
  w.legL.bleed = 2; w.armR.fracture = true;
  assert.equal(woundSummary(w), 'Heavy bleed: left leg · Broken right arm');
});

test('seq helper keeps rolls deterministic', () => {
  const w = freshWounds(), r = seq(0.99, 0.05);
  woundRoll(w, 'legR', 40, r);
  assert.equal(w.legR.bleed, 0);
  assert.equal(w.legR.fracture, true);
});
