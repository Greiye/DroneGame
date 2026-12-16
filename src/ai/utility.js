/* Utility scoring for the machine AI, layered over the behaviour trees.

   Each think step a machine rates six options 0..1 from what it knows: retreat, cover, flank, suppress,
   push and call for help. The tree still decides how each option is carried out; the scores decide
   which branch a machine prefers when several could run (wounded machines retreat sooner, a pinned
   target draws a flanker, a lost target draws suppressing fire, a lone machine radios for help).

   The ratings are fuzzy-logic rules (Buckland's "desirability" method, as in Programming Game AI by
   Example), run by Yuka's FuzzyModule (MIT, github.com/Mugen87/yuka). Each machine kind and squad role
   then applies a character bias (heavies like to suppress, flankers to flank, Reavers to push).

   Inputs, all 0..1:
     health    hp / maxHp
     ammo      rounds left in its guns / a full load (1 for melee-only machines)
     range     distance to the threat / twice the far edge of its keep range (0.5 = at the edge)
     exposure  how open it stands: 1 in the open and seen, 0 settled in cover
     support   squadmates in the fight (0 = alone, 1 = three or more)
     lost      how long since it saw the target / its memory (0 = in sight now)
     pressure  incoming fire: suppressed, just hit */
import { FuzzyModule, FuzzyVariable, LeftShoulderFuzzySet, RightShoulderFuzzySet, TriangularFuzzySet, FuzzyRule, FuzzyAND, FuzzyOR } from 'yuka';

export const OPTIONS = ['retreat', 'cover', 'flank', 'suppress', 'push', 'callHelp'];

// Low / Mid / High sets on a 0..1 input.
function lmh(m, name) {
  const v = new FuzzyVariable();
  const low = new LeftShoulderFuzzySet(0, 0.25, 0.5), mid = new TriangularFuzzySet(0.25, 0.5, 0.75), high = new RightShoulderFuzzySet(0.5, 0.75, 1);
  v.add(low); v.add(mid); v.add(high);
  m.addFLV(name, v);
  return { low, mid, high };
}

// One module per option: the inputs it reads, and an output "desirability" with three sets.
function option(inputs, rules) {
  const m = new FuzzyModule();
  const I = Object.fromEntries(inputs.map((n) => [n, lmh(m, n)]));
  const out = lmh(m, 'desire');
  const D = { undesirable: out.low, desirable: out.mid, very: out.high };
  for (const [ante, cons] of rules(I, D)) m.addRule(new FuzzyRule(ante, cons));
  return { m, inputs };
}
const and = (...t) => new FuzzyAND(...t), or = (...t) => new FuzzyOR(...t);

const MODULES = {
  retreat: option(['health', 'pressure'], (I, D) => [
    [I.health.low, D.very],
    [and(I.health.mid, I.pressure.high), D.desirable],
    [and(I.health.mid, or(I.pressure.low, I.pressure.mid)), D.undesirable],
    [I.health.high, D.undesirable],
  ]),
  cover: option(['exposure', 'pressure', 'range'], (I, D) => [
    [and(I.exposure.high, I.pressure.high), D.very],
    [and(I.exposure.high, or(I.pressure.low, I.pressure.mid)), D.desirable],
    [and(I.exposure.mid, I.range.high), D.very],
    [and(I.exposure.mid, or(I.range.low, I.range.mid)), D.desirable],
    [I.exposure.low, D.undesirable],
  ]),
  flank: option(['support', 'health', 'lost', 'pressure'], (I, D) => [
    [and(I.support.high, I.health.high, I.lost.low, I.pressure.low), D.very],
    [and(I.support.mid, I.health.high, I.lost.low, I.pressure.low), D.desirable],
    [and(or(I.support.mid, I.support.high), I.lost.mid), D.desirable],
    [or(I.support.low, I.health.low, I.lost.high, I.pressure.high), D.undesirable],
  ]),
  suppress: option(['ammo', 'lost', 'support'], (I, D) => [
    [and(I.ammo.high, I.lost.low, or(I.support.mid, I.support.high)), D.very],
    [and(or(I.ammo.mid, I.ammo.high), I.lost.low), D.desirable],
    [or(I.ammo.low, I.lost.mid, I.lost.high), D.undesirable],
  ]),
  push: option(['health', 'lost', 'range'], (I, D) => [
    [and(I.health.high, I.range.high), D.very],
    [and(I.health.high, I.lost.mid), D.desirable],
    [and(or(I.health.mid, I.health.high), I.lost.high), D.desirable],
    [or(I.health.low, I.range.low), D.undesirable],
  ]),
  callHelp: option(['support', 'health', 'exposure'], (I, D) => [
    [and(I.support.low, or(I.health.low, I.health.mid)), D.very],
    [and(I.support.low, or(I.exposure.mid, I.exposure.high)), D.desirable],
    [and(I.support.low, I.health.high, I.exposure.low), D.undesirable],
    [or(I.support.mid, I.support.high), D.undesirable],
  ]),
};

// Character bias: how much each kind and role leans toward an option.
export const BIAS = {
  type: {
    heavy: { suppress: 1.35, push: 0.8, flank: 0.6 },
    sniper: { cover: 1.25, push: 0.4, flank: 0.7, suppress: 0.6 },
    runner: { push: 1.6, cover: 0.3, retreat: 0.5 },
    crawler: { push: 1.2, flank: 1.1 },
    commander: { callHelp: 1.4, retreat: 0.6 },
    infiltrator: { flank: 1.3, cover: 1.1 },
  },
  role: {
    leader: { callHelp: 1.25 },
    flanker: { flank: 1.35 },
    support: { suppress: 1.3 },
    overwatch: { cover: 1.2, push: 0.6 },
  },
};

const clamp01 = (v) => (v > 1 ? 1 : v < 0 ? 0 : v || 0);

/* Desirability of every option, 0..1, from the inputs above. `who` ({ type, role }) applies the bias. */
export function rate(input, who = {}) {
  const x = Object.fromEntries(Object.entries(input).map(([k, v]) => [k, clamp01(v)]));
  const out = {};
  for (const name of OPTIONS) {
    const { m, inputs } = MODULES[name];
    for (const n of inputs) m.fuzzify(n, x[n] ?? 0);
    const b = (BIAS.type[who.type]?.[name] ?? 1) * (BIAS.role[who.role]?.[name] ?? 1);
    out[name] = Math.round(clamp01(m.defuzzify('desire') * b) * 1000) / 1000;
  }
  return out;
}

// The option with the highest score (ties keep OPTIONS order).
export function best(scores) {
  let top = null;
  for (const k of OPTIONS) if (scores[k] !== undefined && (top === null || scores[k] > scores[top])) top = k;
  return top;
}

/* The inputs for one machine, from its own state. Kept here so the rules and what feeds them sit together. */
export function inputsOf(e) {
  const t = e.target;
  const guns = e.weapons.filter((w) => w.W.proj !== 'melee' && w.W.proj !== 'kamikaze');
  const ammo = guns.length ? guns.reduce((s, w) => s + (Number.isFinite(w.ammo) ? Math.min(1, w.ammo / (w.full || w.ammo || 1)) : 1), 0) / guns.length : 1;
  const d = t ? Math.hypot(t.pos.x - e.position.x, t.pos.z - e.position.z) : 0;
  const mates = e.squad ? e.squad.members.filter((m) => m !== e && m.alive && m.targetKey === e.targetKey).length : 0;
  const inCover = !!e.cover?.reached;
  return {
    health: e.hp / e.maxHp,
    ammo,
    range: Math.min(1, d / Math.max(1, (e.keep || e.T.keep)[1] * 2)),
    exposure: inCover ? (e.phase === 'peek' ? 0.35 : 0) : e.visible ? 1 : 0.6,
    support: mates / 3,
    lost: e.visible ? 0 : Math.min(1, (e.seenT ?? 99) / Math.max(1, Number.isFinite(e.memory) ? e.memory : 30)),
    pressure: Math.max(e.suppressT > 0 ? 0.7 : 0, e.hurtT < 1.5 ? 1 - e.hurtT / 1.5 : 0),
  };
}
