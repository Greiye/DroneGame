/* Damage-driven behaviour: what a machine does differently once parts of it are broken.
   enemies.js already applies the stat effects of a broken part (a sheared sense-table cuts sight to
   a third and triples spread; shot-out knees stop it running). This layer changes its choices:
   - head (sense-table) gone: blind. It leans on its ears, stays close to its squad, and rakes the
     last place it heard or saw something instead of advancing on it.
   - legs gone: slow and desperate. It can't flank or run away, so it stops trying, digs in and
     shoots more, and pushes when it's hurt.
   - gun arm gone and only claws left: it closes in to tear.
   - an armour plate knocked off (weak points, if present: e.plates.off): it gets careful and
     favours cover and falling back.
   Pure: injuries(e) reads a machine; bias(scores, inj) returns adjusted utility scores. */
import { PART_BIT } from '../enemies/parts-bits.js';

export function injuries(e) {
  const b = e.broken || 0;
  const meleeOnly = (e.weapons || []).length > 0 && e.weapons.every((w) => w.W?.proj === 'melee' || w.ammo <= 0);
  return {
    blind: !!(b & PART_BIT.head),
    lame: !!(b & PART_BIT.legs),
    clawsOnly: !!(b & PART_BIT.armR) && meleeOnly,
    bare: (e.plates?.off || 0) > 0,
    desperate: !!(b & PART_BIT.legs) && e.hp < e.maxHp * 0.5,
  };
}

const MULT = {
  blind: { suppress: 1.5, push: 0.4, flank: 0.3, callHelp: 1.4 },
  lame: { flank: 0.15, retreat: 0.25, cover: 0.8, suppress: 1.3 },
  desperate: { push: 1.5, suppress: 1.3, cover: 0.6 },
  clawsOnly: { push: 1.8, cover: 0.3, suppress: 0, flank: 0.6 },
  bare: { cover: 1.3, retreat: 1.25, push: 0.7 },
};

export function bias(scores, inj) {
  if (!scores) return scores;
  const out = { ...scores };
  for (const k of Object.keys(MULT)) {
    if (!inj[k]) continue;
    for (const [o, m] of Object.entries(MULT[k])) if (out[o] !== undefined) out[o] = Math.min(1, out[o] * m);
  }
  return out;
}

// Hearing multiplier: a blinded machine listens harder.
export const hearK = (inj) => (inj.blind ? 1.6 : 1);
