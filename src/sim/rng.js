/* Seeded random streams for the replays (mulberry32, the same generator world/arena.js builds the city
   with). Every actor draws from its own stream, so a stat change to one machine does not reshuffle
   every other actor's rolls: a snapshot diff then points at the actor whose numbers moved. */
export function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// FNV-1a of a string: turns an actor id into a stable sub-seed.
export function hash(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

export const stream = (seed, id) => seeded((seed ^ hash(id)) >>> 0);
