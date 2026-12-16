/* A small key-value cache for baked wards: IndexedDB when the browser has it (also inside a
   worker), a Map otherwise (node tests, private windows that refuse storage). Keeps the newest
   KEEP entries. Every call resolves; a cache that fails just misses. */
const DB = 'iron-sparrow-bake', STORE = 'wards';
export const KEEP = 4;

export function memoryCache(keep = KEEP) {
  const m = new Map();
  return {
    kind: 'memory',
    async get(key) { const v = m.get(key); if (v) { m.delete(key); m.set(key, v); } return v ?? null; },
    async put(key, value) { m.delete(key); m.set(key, value); while (m.size > keep) m.delete(m.keys().next().value); return true; },
    async clear() { m.clear(); },
  };
}

function req(r) { return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }

export function idbCache(idb = globalThis.indexedDB, keep = KEEP) {
  if (!idb) return memoryCache(keep);
  let dbp = null;
  const open = () => (dbp ||= new Promise((res, rej) => {
    const r = idb.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
    r.onblocked = () => rej(new Error('bake cache blocked'));
  }));
  const tx = async (mode) => (await open()).transaction(STORE, mode).objectStore(STORE);
  return {
    kind: 'indexeddb',
    async get(key) {
      try {
        const rec = await req((await tx('readonly')).get(key));
        if (!rec) return null;
        (await tx('readwrite')).put({ ...rec, used: Date.now() }, key);
        return rec.value;
      } catch { return null; }
    },
    async put(key, value) {
      try {
        const st = await tx('readwrite');
        await req(st.put({ value, used: Date.now() }, key));
        // Drop the least recently used beyond `keep`.
        const st2 = await tx('readwrite'), keys = await req(st2.getAllKeys()), recs = await req(st2.getAll());
        if (keys.length > keep) {
          const order = keys.map((k, i) => [k, recs[i].used]).sort((a, b) => a[1] - b[1]);
          for (const [k] of order.slice(0, keys.length - keep)) st2.delete(k);
        }
        return true;
      } catch { return false; }
    },
    async clear() { try { await req((await tx('readwrite')).clear()); } catch { /* nothing to clear */ } },
  };
}
