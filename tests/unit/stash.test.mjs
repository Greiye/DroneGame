import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { ISSUE, ITEMS, ITEM_IDS, GRENADE_MAX, STASH_KEY, issue, surplus, apply, fit, room, move, clean, add, total, boltsHeld, issuedBolts, boltCap, loadStash, saveStash, deposit, takeOutbound, describe, asMagazines } from '../../src/game/stash.js';
import { HUMAN_WEAPONS } from '../../src/game/weapons.js';
import { MEDS, MEDKIT_MAX } from '../../src/game/wounds.js';
import { KIT, KIT_MAX } from '../../src/game/kit.js';
import { seeded } from '../../src/sim/rng.js';
import { runSortie } from '../../src/sim/sortie.js';

beforeEach(() => localStorage.clear());

test('a fresh issue carries no pack', () => {
  assert.deepEqual(surplus(issue()), {});
  // The Sapper's satchel and an extended magazine are part of the issue, not loot.
  const ctx = { magOf: (k) => (k === 'rifle' ? 40 : HUMAN_WEAPONS[k].mag), maxGrenades: ISSUE.grenades + 2 };
  assert.deepEqual(surplus(issue(ctx), ctx), {});
});

test('the pack is everything carried above the issue, item by item', () => {
  const op = issue();
  op.ammo.rifle.reserve += 75; op.ammo.crossbow.reserve += 3;
  op.meds.bandage = MEDS.bandage.max; op.medkits = 3; op.grenades = 6; op.spareParts = 10; op.kit.pavise = 3;
  assert.deepEqual(surplus(op), { 'bolts:rifle': 75, 'bolts:crossbow': 3, 'med:bandage': MEDS.bandage.max - MEDS.bandage.start, 'med:physick': 2, grenade: 2, scrap: 6, 'kit:pavise': 2 });
});

test('bolts count wherever they are: in the crossbow, the spare magazines and the bag', () => {
  const op = issue();
  const a = op.ammo.rifle;
  assert.equal(boltsHeld(a), issuedBolts('rifle'));
  a.mag = 0; a.mags[0] = 0; a.reserve += 60; // fired 60, then picked 60 up
  assert.equal(surplus(op)['bolts:rifle'], undefined);
  a.reserve += 15;
  assert.equal(surplus(op)['bolts:rifle'], 15);
});

test('using up the issue never makes a negative pack', () => {
  const op = issue();
  op.ammo.rifle = { mag: 0, reserve: 0, mags: [0, 0, 0, 0] }; op.meds = { tourniquet: 0, bandage: 0, splint: 0 };
  op.medkits = 0; op.grenades = 0; op.spareParts = 0; op.kit = {};
  assert.deepEqual(surplus(op), {});
});

test('a pack goes onto a fresh operator up to its carry limits; the rest comes back', () => {
  const op = issue();
  const left = apply(op, { 'bolts:rifle': 1000, 'med:bandage': 9, 'med:physick': 9, grenade: 9, 'kit:smoke': 9, scrap: 50 });
  assert.equal(op.ammo.rifle.reserve, boltCap('rifle'));
  assert.equal(op.meds.bandage, MEDS.bandage.max);
  assert.equal(op.medkits, MEDKIT_MAX);
  assert.equal(op.grenades, GRENADE_MAX);
  assert.equal(op.kit.smoke, KIT_MAX);
  assert.equal(op.spareParts, ISSUE.scrap + 50);
  assert.deepEqual(left, {
    'bolts:rifle': 1000 - (boltCap('rifle') - issue().ammo.rifle.reserve),
    'med:bandage': 9 - room('med:bandage'), 'med:physick': 9 - room('med:physick'), grenade: 9 - room('grenade'), 'kit:smoke': 9 - room('kit:smoke'),
  });
});

test('a pack taken off an operator and put on a fresh one comes back whole', () => {
  const r = seeded(7);
  for (let i = 0; i < 200; i++) {
    const op = issue();
    for (const k of ['rifle', 'pistol', 'shotgun', 'crossbow']) op.ammo[k].reserve = Math.floor(r() * (boltCap(k) + 1));
    for (const k of ['tourniquet', 'bandage', 'splint']) op.meds[k] = Math.floor(r() * (MEDS[k].max + 1));
    op.medkits = Math.floor(r() * (MEDKIT_MAX + 1)); op.grenades = Math.floor(r() * (GRENADE_MAX + 1)); op.spareParts = Math.floor(r() * 20);
    for (const k of Object.keys(KIT)) op.kit[k] = Math.floor(r() * (KIT_MAX + 1));
    const pack = surplus(op), next = issue();
    assert.deepEqual(apply(next, pack), {}, 'anything carried fits on the next operator');
    assert.deepEqual(surplus(next), pack);
  }
});

test('fit splits a pack into what can be carried and what goes to the stash', () => {
  const { pack, over } = fit({ grenade: 5, scrap: 40, 'med:splint': 1 });
  assert.deepEqual(pack, { grenade: room('grenade'), scrap: 40, 'med:splint': 1 });
  assert.deepEqual(over, { grenade: 5 - room('grenade') });
  assert.equal(room('scrap'), Infinity);
  for (const id of ITEM_IDS) assert.ok(room(id) >= 0, id);
});

test('move moves what there is, as far as the room allows', () => {
  const a = { scrap: 3, grenade: 1 }, b = { grenade: 1 };
  assert.equal(move(a, b, 'scrap', 2), 2);
  assert.equal(move(a, b, 'scrap'), 1);
  assert.equal(move(a, b, 'scrap'), 0);
  assert.equal(move(a, b, 'grenade', 5, 2), 1); // room for 2, one already there
  assert.deepEqual(a, {});
  assert.deepEqual(b, { scrap: 3, grenade: 2 });
});

test('counts read back from storage are cleaned: unknown ids, junk and negatives go', () => {
  assert.deepEqual(clean({ scrap: '4', grenade: -2, 'bolts:plasma': 50, 'bolts:rifle': 12.9, 'med:bandage': NaN, kit: 3, __proto__: { scrap: 9 } }), { scrap: 4, 'bolts:rifle': 12 });
  assert.deepEqual(clean(null), {});
  assert.deepEqual(add({ scrap: 1 }, { scrap: 2, grenade: 1 }), { scrap: 3, grenade: 1 });
  assert.equal(total({ scrap: 3, grenade: 1 }), 4);
});

test('the stash saves to the browser and survives a bad save', () => {
  assert.deepEqual(loadStash(), { v: 1, items: {}, pack: {} });
  deposit({ scrap: 2, 'bolts:rifle': 30 });
  deposit({ scrap: 1 });
  assert.deepEqual(loadStash().items, { scrap: 3, 'bolts:rifle': 30 });
  assert.ok(JSON.parse(localStorage.getItem(STASH_KEY)).v === 1);
  localStorage.setItem(STASH_KEY, '{not json');
  assert.deepEqual(loadStash(), { v: 1, items: {}, pack: {} });
  localStorage.setItem(STASH_KEY, JSON.stringify({ v: 2, items: { scrap: 5 } }));
  assert.deepEqual(loadStash().items, {}, 'an unknown save version is not trusted');
});

test('a pack laid out in the menu is taken once, at the start of a run', () => {
  saveStash({ items: { scrap: 1 }, pack: { 'med:splint': 1 } });
  assert.deepEqual(takeOutbound(), { 'med:splint': 1 });
  assert.deepEqual(takeOutbound(), {});
  assert.deepEqual(loadStash(), { v: 1, items: { scrap: 1 }, pack: {} });
});

test('no storage (private mode) is not an error', () => {
  const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  assert.deepEqual(loadStash(broken), { v: 1, items: {}, pack: {} });
  assert.equal(saveStash({ items: { scrap: 1 } }, broken), false);
});

test('every item has a name; magazine crossbows show bolts as magazines', () => {
  for (const id of ITEM_IDS) assert.ok(ITEMS[id].name, id);
  assert.equal(asMagazines('bolts:rifle', 95), '3 magazines + 5');
  assert.equal(asMagazines('bolts:pistol', 12), '1 magazine');
  assert.equal(asMagazines('bolts:crossbow', 9), '');
  assert.equal(asMagazines('scrap', 9), '');
  assert.equal(describe({ scrap: 2, 'bolts:rifle': 30 }), '30 Rattler bolts, 2 Scrap');
});

test('a whole run never makes or loses an item (sortie ledger)', () => {
  const r = seeded(11);
  for (let seed = 1; seed <= 25; seed++) {
    const wards = Array.from({ length: 5 }, () => ({
      events: [{ loot: Math.floor(r() * 5) }, { shoot: { weapon: ['rifle', 'pistol', 'shotgun', 'crossbow'][Math.floor(r() * 4)], n: Math.floor(r() * 300) } },
        ...(r() < 0.4 ? [{ fall: true }] : []), { dress: { item: ['bandage', 'tourniquet', 'splint', 'physick'][Math.floor(r() * 4)], n: 2 } }, { scrap: Math.floor(r() * 6) }],
      postern: r() < 0.3 ? { stash: 'all' } : r() < 0.5 ? { take: { scrap: 3, grenade: 2, 'bolts:rifle': 90 } } : {},
    }));
    const out = runSortie({ name: 'prop', seed, stash: { scrap: 5, grenade: 3 }, outbound: { 'bolts:pistol': 500 }, wards });
    assert.deepEqual(out.balance, {}, `seed ${seed}`);
    for (const w of out.wards) for (const c of [w.pack, w.stash]) for (const n of Object.values(c)) assert.ok(n > 0 && Number.isInteger(n));
  }
});
