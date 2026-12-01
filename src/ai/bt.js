/* Minimal behavior tree, ported from Cult Quarry's scripts/ai/bt.gd.
   Leaves are functions of the agent. Actions return SUCCESS / FAILURE / RUNNING and write their
   name to `agent.action` so the debug label can show what the agent is doing. */
export const SUCCESS = 0, FAILURE = 1, RUNNING = 2;

// First child result that is not FAILURE.
export const sel = (name, children) => ({
  name,
  tick(ctx) { for (const c of children) { const r = c.tick(ctx); if (r !== FAILURE) return r; } return FAILURE; },
});
// First child result that is not SUCCESS.
export const seq = (name, children) => ({
  name,
  tick(ctx) { for (const c of children) { const r = c.tick(ctx); if (r !== SUCCESS) return r; } return SUCCESS; },
});
export const cond = (f) => ({ tick: (ctx) => (f(ctx) ? SUCCESS : FAILURE) });
export const act = (name, f) => ({ name, tick(ctx) { ctx.action = name; return f(ctx); } });
