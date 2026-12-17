/* Back to Artheria link (src/ui/hubReturn.js): only shown for from=artheria with a greiye.github.io https return. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hubReturn } from '../../src/ui/hubReturn.js';

const back = 'https://greiye.github.io/Artheria.ES.3D.Lore.Game/?arrive=iron-sparrow';
const q = (from, ret) => '?' + new URLSearchParams({ ...(from ? { from } : {}), ...(ret ? { return: ret } : {}) });

test('a portal arrival from Artheria gets the link back, query kept', () => {
  assert.deepEqual(hubReturn(q('artheria', back)), { href: back, label: 'Back to Artheria', sub: 'Through the ring, back to the hub' });
});

test('no link without both from=artheria and a return address', () => {
  assert.equal(hubReturn(''), null);
  assert.equal(hubReturn(q('artheria')), null);
  assert.equal(hubReturn(q(null, back)), null);
  assert.equal(hubReturn(q('elsewhere', back)), null);
});

test('return addresses off greiye.github.io or not https are refused', () => {
  for (const bad of [
    'https://evil.example/', 'https://greiye.github.io.evil.example/', 'https://evil.greiye.github.io/',
    'http://greiye.github.io/', 'javascript:alert(1)', 'https://user@greiye.github.io/', 'https://greiye.github.io:8443/', 'not a url',
  ]) assert.equal(hubReturn(q('artheria', bad)), null, bad);
});

test('a world-map portal (via=map) gets "Back to the map"', () => {
  const map = 'https://greiye.github.io/ArtheriaCompendium/world/';
  assert.deepEqual(hubReturn('?' + new URLSearchParams({ from: 'artheria', return: map, via: 'map' })), { href: map, label: 'Back to the map', via: 'map', sub: 'Return to the Artheria world map' });
  assert.equal(hubReturn('?' + new URLSearchParams({ from: 'artheria', return: map, via: 'nope' })).label, 'Back to Artheria');
});
