import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  LOADOUT_WEAPONS, ARMOR, CYBER, CUNNING, DEFAULT_LOADOUT, SECTION_PARTS, COMFORT_KG, RUST_HEAL, SLATE_W, POWER_OK,
  normalize, loadoutStats, tierOpen,
} from '../../src/game/loadout.js';

beforeEach(() => localStorage.clear()); // standing 10: Lance open, bench closed
const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

test('catalogue ids are unique within each list', () => {
  const lists = [...Object.values(LOADOUT_WEAPONS), ...Object.values(ARMOR), ...Object.values(CYBER), CUNNING];
  for (const l of lists) assert.equal(new Set(l.map((x) => x.id)).size, l.length);
});

test('armor and graft sections match the body-part map', () => {
  assert.deepEqual(Object.keys(ARMOR).sort(), Object.keys(SECTION_PARTS).sort());
  assert.deepEqual(Object.keys(CYBER).sort(), Object.keys(SECTION_PARTS).sort());
});

test('normalize(undefined) is the default loadout plus a role and no upgrades', () => {
  const l = normalize();
  assert.equal(l.primary, DEFAULT_LOADOUT.primary);
  assert.deepEqual(l.armor, DEFAULT_LOADOUT.armor);
  assert.equal(l.role, 'falconer');
  assert.deepEqual(l.upg, []);
  assert.deepEqual(l.cunning, ['key']);
});

test('normalize does not mutate its input or the default', () => {
  const input = { primary: 'shotgun', armor: { head: ['visor'] } };
  const snap = JSON.stringify(input), def = JSON.stringify(DEFAULT_LOADOUT);
  normalize(input);
  assert.equal(JSON.stringify(input), snap);
  assert.equal(JSON.stringify(DEFAULT_LOADOUT), def);
});

test('unknown weapons fall back to the default for that slot', () => {
  const l = normalize({ primary: 'railgun', secondary: 'nope', gadget: 'jetpack' });
  assert.equal(l.primary, 'rifle');
  assert.equal(l.secondary, 'pistol');
  assert.equal(l.gadget, 'hack');
});

test('the same gun cannot be both primary and secondary', () => {
  assert.equal(normalize({ primary: 'shotgun', secondary: 'shotgun' }).secondary, 'none');
});

test('unknown armor and grafts are removed per section; missing sections come from the default', () => {
  const l = normalize({ armor: { head: ['helmet', 'tinfoil'], torso: ['plates'] }, cyber: { arms: ['grip-hands', 'laser-fist'] } });
  assert.deepEqual(l.armor.head, ['helmet']);
  assert.deepEqual(l.armor.torso, ['plates']);
  assert.deepEqual(l.armor.legs, DEFAULT_LOADOUT.armor.legs);
  assert.deepEqual(l.cyber.arms, ['grip-hands']);
  assert.deepEqual(l.cyber.head, []);
});

test('upgrade ids: strings only, de-duplicated', () => {
  assert.deepEqual(normalize({ upg: ['quiet', 'quiet', 3, null, 'perch'] }).upg, ['quiet', 'perch']);
  assert.deepEqual(normalize({ upg: 'quiet' }).upg, []);
});

test('cunning tools: unknown and duplicate ids are dropped, tiers gate by standing', () => {
  assert.deepEqual(normalize({ cunning: ['ear', 'ear', 'bogus', 'tapper'] }).cunning, ['ear', 'tapper']);
  // standing 10: Lance open (harp), bench closed (honey)
  assert.deepEqual(normalize({ cunning: ['harp', 'honey'] }).cunning, ['harp']);
  localStorage.setItem('skydrone.eyrie', '-10');
  assert.deepEqual(normalize({ cunning: ['harp', 'ear'] }).cunning, ['ear'], 'Lance closed below 0');
  localStorage.setItem('skydrone.eyrie', '40');
  assert.deepEqual(normalize({ cunning: ['honey'] }).cunning, ['honey'], 'bench open at 30+');
});

test('tierOpen thresholds', () => {
  assert.equal(tierOpen(undefined, -100), true);
  assert.equal(tierOpen('pocket', -100), true);
  assert.equal(tierOpen('lance', 0), true);
  assert.equal(tierOpen('lance', -1), false);
  assert.equal(tierOpen('lance', -40), true, 'Unbound buys Lance kit on the black market');
  assert.equal(tierOpen('bench', 29), false);
  assert.equal(tierOpen('bench', 30), true);
  assert.equal(tierOpen('bench', -60), false);
});

test('roles normalize to a known role', () => {
  assert.equal(normalize({ role: 'sapper' }).role, 'sapper');
  assert.equal(normalize({ role: 'wizard' }).role, 'falconer');
});

test('weight adds up weapons, armor, grafts and deck tools', () => {
  const s = loadoutStats(DEFAULT_LOADOUT);
  // rifle 3.4 + pistol 0.9 + hack 1.2 + helmet 1.3 + vest 2.4 + kneepads 0.6 + key 0.2
  close(s.kg, 10.0);
  assert.deepEqual(s.weapons, ['rifle', 'pistol', 'hack']);
});

test('over the comfortable load the operator slows, down to a 55% floor', () => {
  close(loadoutStats({ ...DEFAULT_LOADOUT }).speedK, 1 - (10 - COMFORT_KG) * 0.035);
  const light = loadoutStats({ primary: 'rifle', secondary: 'none', gadget: 'none', armor: { head: [], torso: [], arms: [], legs: [] }, cunning: [] });
  assert.equal(light.speedK, 1);
  const heavy = loadoutStats({
    primary: 'shotgun', secondary: 'crossbow', gadget: 'hack',
    armor: { head: ['helmet', 'visor'], torso: ['vest', 'plates'], arms: ['armguards', 'gloves'], legs: ['kneepads', 'legarmor'] },
    cunning: ['harp', 'ear', 'thumper'],
  });
  assert.equal(heavy.speedK, 0.55);
});

test('stacked armor combines protection 1-(1-a)(1-b) and adds durability, per body part', () => {
  const s = loadoutStats({ armor: { head: ['helmet', 'visor'], torso: [], arms: ['armguards'], legs: [] } });
  close(s.parts.head.protect, 1 - 0.7 * 0.8);
  assert.equal(s.parts.head.dur, 90);
  assert.equal(s.parts.head.max, 90);
  assert.equal(s.parts.torso.protect, 0);
  close(s.parts.armL.protect, 0.25);
  close(s.parts.armR.protect, 0.25);
  assert.deepEqual(Object.keys(s.parts).sort(), ['armL', 'armR', 'head', 'legL', 'legR', 'torso']);
});

test('grafts add rust, which lowers healing (to a 40% floor), and bone-lattice adds torso lattice', () => {
  const s = loadoutStats({ cyber: { head: ['lantern-eye'], torso: ['heart-gov', 'bone-lattice'], arms: [], legs: [] } });
  assert.equal(s.rust, 4);
  close(s.healK, 1 - 4 * RUST_HEAL);
  assert.equal(s.parts.torso.lattice, 0.25);
  assert.ok(s.cyber.has('heart-gov'));
  assert.deepEqual(s.cyberNames.sort(), ['Bone-lattice', 'Heart-governor', 'Lantern-eye']);
  const all = Object.fromEntries(Object.entries(CYBER).map(([k, v]) => [k, v.map((c) => c.id)]));
  assert.ok(loadoutStats({ cyber: all }).healK >= 0.4);
});

test('cunning tools only travel with the hack deck', () => {
  const withDeck = loadoutStats({ gadget: 'hack', cunning: ['ear', 'dazzler'] });
  assert.deepEqual([...withDeck.cunning].sort(), ['dazzler', 'ear']);
  assert.equal(withDeck.watts, SLATE_W + 5 + 15);
  assert.equal(withDeck.scent, 1);
  const noDeck = loadoutStats({ gadget: 'none', cunning: ['ear', 'dazzler'] });
  assert.equal(noDeck.cunning.size, 0);
  assert.equal(noDeck.watts, 0);
  assert.ok(noDeck.kg < withDeck.kg - 1.2, 'deck and its tools are not weighed when left home');
});

test('deck power over budget slows recharge, never below 35%', () => {
  assert.equal(loadoutStats({ gadget: 'hack', cunning: ['key'] }).regenK, 1);
  localStorage.setItem('skydrone.eyrie', '50');
  const hungry = loadoutStats({ gadget: 'hack', cunning: ['harp', 'honey', 'thumper', 'horn'] });
  assert.ok(hungry.watts > POWER_OK);
  assert.equal(hungry.regenK, 0.35);
});

test('one crossbow: secondary and gadget cannot both hold it', () => {
  const s = loadoutStats({ primary: 'rifle', secondary: 'crossbow', gadget: 'crossbow' });
  assert.deepEqual(s.weapons, ['rifle', 'crossbow'], 'listed once');
  const once = loadoutStats({ primary: 'rifle', secondary: 'crossbow', gadget: 'none' });
  assert.equal(s.kg, once.kg, 'weighed once');
  assert.equal(normalize({ secondary: 'crossbow', gadget: 'crossbow' }).gadget, 'none');
  assert.equal(normalize({ secondary: 'none', gadget: 'crossbow' }).gadget, 'crossbow', 'the gadget slot alone still takes it');
  assert.equal(normalize({ secondary: 'none', gadget: 'none' }).gadget, 'none');
});
