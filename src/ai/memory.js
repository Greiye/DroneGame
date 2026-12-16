/* What a machine remembers about a target, and how sure it still is.

   Each record holds where the target was last sensed, how it was moving, when, and how: seen (sure),
   heard over squad radio (fairly sure) or heard (a rough guess). Confidence falls off with age over the
   machine's memory span; at the bottom it forgets. The guess of where the target is now drifts the way
   it was moving, and the search area around that guess widens the longer the trail is cold, faster for
   a target that was moving fast.

   Pure data: no scene, no physics. The machine feeds it from perception and reads it when it searches. */
import * as THREE from 'three';

// How sure a fresh record is, by how it was sensed.
export const SOURCE_CONF = { seen: 1, radio: 0.75, heard: 0.5 };
export const FORGET_BELOW = 0.08;

/* Confidence after `age` seconds for a record that started at `c0`, over a memory span of `span` s.
   Holds near c0 for the first few seconds, then falls away; a sighting drops below FORGET_BELOW at
   about 95% of the span, a rumour sooner. */
export function confidence(c0, age, span) {
  if (!Number.isFinite(span)) return c0;
  if (age <= 0) return c0;
  return c0 * Math.max(0, 1 - Math.min(1, age / span) ** 1.6);
}

// How far the target has likely moved: its last velocity, for a couple of seconds at most (people stop, turn).
export function predict(pos, vel, age) {
  const p = pos.clone();
  if (vel) p.addScaledVector(new THREE.Vector3(vel.x, 0, vel.z), Math.min(age, 2.5));
  return p;
}

// Search radius around the guess: a few metres to start, widening with age and the target's speed.
export function searchRadius(age, speed = 0, source = 'seen') {
  const base = source === 'heard' ? 8 : source === 'radio' ? 5 : 3;
  return Math.min(35, base + age * (1 + Math.min(6, speed) * 0.25));
}

export class MemoryBook {
  constructor() { this.records = new Map(); }

  /* Record a sensing. A weaker source never overwrites a fresher, surer record. */
  note(key, pos, vel, now, source = 'seen') {
    const old = this.records.get(key);
    const c0 = SOURCE_CONF[source] ?? 0.5;
    if (old && old.source !== source && now - old.t < 1.5 && (SOURCE_CONF[old.source] ?? 0) > c0) return old;
    const r = { key, pos: pos.clone(), vel: vel ? new THREE.Vector3(vel.x, vel.y, vel.z) : new THREE.Vector3(), t: now, source, c0 };
    this.records.set(key, r);
    return r;
  }

  /* What the machine believes now: { pos (last sensed), guess (where it is likely now), conf, age, radius, source }. */
  recall(key, now, span) {
    const r = this.records.get(key);
    if (!r) return null;
    const age = Math.max(0, now - r.t);
    return { pos: r.pos, vel: r.vel, guess: predict(r.pos, r.vel, age), conf: confidence(r.c0, age, span), age, radius: searchRadius(age, Math.hypot(r.vel.x, r.vel.z), r.source), source: r.source };
  }

  forget(key) { this.records.delete(key); }

  // Drop records gone below the forget line.
  sweep(now, span) { for (const [k, r] of this.records) if (confidence(r.c0, now - r.t, span) < FORGET_BELOW) this.records.delete(k); }
}
