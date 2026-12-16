// Budget comparison for bench/run.mjs, kept separate so it can be unit tested (tests/unit/perfbudget.test.mjs).
//
// Frame time (p50 / p95, ms) fails when it is over budget * (1 + tolerance) AND more than minMs over.
// Draw calls (median frame and the heaviest frame, which holds the shadow pass) fail when they are over
// budget * (1 + drawCalls) AND more than minCalls over. A big DROP in draw calls also fails: a scene that
// stops rendering (a shader error, an exception in the loop) would otherwise look faster and pass.

export const DEFAULT_TOLERANCE = { p50: 0.35, p95: 0.5, minMs: 4, drawCalls: 0.1, minCalls: 15, drawCallsDrop: 0.4 };
const r2 = (x) => Math.round(x * 100) / 100;

// Returns one row per measured scene: { id, ...measured, budget, status: 'ok' | 'over' | 'new', reasons }.
export function checkBudget(results, budget, tolerance = {}) {
  const tol = { ...DEFAULT_TOLERANCE, ...tolerance };
  return Object.entries(results).map(([id, m]) => {
    const b = budget?.scenes?.[id];
    if (!b) return { id, ...m, budget: null, status: 'new', reasons: [] };
    const reasons = [];
    for (const k of ['p50', 'p95']) {
      if (typeof b[k] !== 'number' || typeof m[k] !== 'number') continue;
      const limit = b[k] * (1 + tol[k]);
      if (m[k] > limit && m[k] - b[k] > tol.minMs) reasons.push(`${k} ${m[k]} ms > ${r2(limit)} ms (budget ${b[k]} ms +${Math.round(tol[k] * 100)}%)`);
    }
    for (const k of ['drawCalls', 'drawCallsMax']) {
      if (typeof b[k] !== 'number' || typeof m[k] !== 'number') continue;
      const limit = Math.floor(b[k] * (1 + tol.drawCalls));
      if (m[k] > limit && m[k] - b[k] > tol.minCalls) reasons.push(`${k} ${m[k]} > ${limit} (budget ${b[k]} +${Math.round(tol.drawCalls * 100)}%)`);
      const floor = Math.ceil(b[k] * (1 - tol.drawCallsDrop));
      if (m[k] < floor) reasons.push(`${k} ${m[k]} < ${floor} (budget ${b[k]} -${Math.round(tol.drawCallsDrop * 100)}%): is the scene still rendering?`);
    }
    return { id, ...m, budget: b, status: reasons.length ? 'over' : 'ok', reasons };
  });
}
