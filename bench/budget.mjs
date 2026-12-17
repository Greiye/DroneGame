// Budget comparison for bench/run.mjs, kept separate so it can be unit tested (tests/unit/perfbudget.test.mjs).
//
// Frame time (p50 / p95, ms) WARNS (status 'warn', never fails) when it is over budget * speed * (1 + tolerance)
// AND more than minMs over. `speed` is how much slower this machine is than the one the budget was recorded on (from the
// calibration workload in bench/run.mjs; 1 when unknown), so a slower CI runner does not fail the build.
// Draw calls (median frame and the heaviest frame, which holds the shadow pass) fail when they are over
// budget * (1 + drawCalls) AND more than minCalls over. A big DROP in draw calls also fails: a scene that
// stops rendering (a shader error, an exception in the loop) would otherwise look faster and pass.

// Frame time is software-rendered on shared CI runners and varies 15-50% from run to run even after the
// speed scaling, so it only warns: a blocking frame-time check would fail on slow runners with no real change.
// Draw calls repeat within a few percent, so they are the blocking check.
export const DEFAULT_TOLERANCE = { p50: 0.6, p95: 0.8, minMs: 4, drawCalls: 0.15, minCalls: 15, drawCallsDrop: 0.4 };
const r2 = (x) => Math.round(x * 100) / 100;

// Machine-speed factor: calibration now / calibration when the budget was recorded, clamped so a noisy
// calibration can neither hide a real regression (at most x2.5) nor tighten the budget too far (at least x0.5). GitHub runners measured 80-146 ms; frame time tracks the calibration within about 5%.
export function speedFactor(calNow, calBudget, [lo, hi] = [0.5, 2.5]) {
  if (!(calNow > 0) || !(calBudget > 0)) return 1;
  return Math.min(hi, Math.max(lo, calNow / calBudget));
}

// Returns one row per measured scene: { id, ...measured, budget, status: 'ok' | 'warn' | 'over' | 'new', reasons, warnings }.
// reasons (draw calls) fail the run; warnings (frame time) only annotate it.
export function checkBudget(results, budget, tolerance = {}, speed = 1) {
  const tol = { ...DEFAULT_TOLERANCE, ...tolerance };
  return Object.entries(results).map(([id, m]) => {
    const b = budget?.scenes?.[id];
    if (!b) return { id, ...m, budget: null, status: 'new', reasons: [], warnings: [] };
    const reasons = [], warnings = [];
    for (const k of ['p50', 'p95']) {
      if (typeof b[k] !== 'number' || typeof m[k] !== 'number') continue;
      const base = b[k] * speed, limit = base * (1 + tol[k]);
      if (m[k] > limit && m[k] - base > tol.minMs) warnings.push(`${k} ${m[k]} ms > ${r2(limit)} ms (budget ${b[k]} ms${speed !== 1 ? ` x${r2(speed)} machine speed` : ''} +${Math.round(tol[k] * 100)}%)`);
    }
    for (const k of ['drawCalls', 'drawCallsMax']) {
      if (typeof b[k] !== 'number' || typeof m[k] !== 'number') continue;
      const limit = Math.floor(b[k] * (1 + tol.drawCalls));
      if (m[k] > limit && m[k] - b[k] > tol.minCalls) reasons.push(`${k} ${m[k]} > ${limit} (budget ${b[k]} +${Math.round(tol.drawCalls * 100)}%)`);
      const floor = Math.ceil(b[k] * (1 - tol.drawCallsDrop));
      if (m[k] < floor) reasons.push(`${k} ${m[k]} < ${floor} (budget ${b[k]} -${Math.round(tol.drawCallsDrop * 100)}%): is the scene still rendering?`);
    }
    return { id, ...m, budget: b, status: reasons.length ? 'over' : warnings.length ? 'warn' : 'ok', reasons, warnings };
  });
}
