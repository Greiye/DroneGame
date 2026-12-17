// Usage: serve a build on :4173 (npm run build && npx vite preview --port 4173), then  [MIN=40] [MOBILE=1] [OUT=late.json] node tools/soak.cjs
// Soak + hitch attribution. MIN minutes, MOBILE=1 emulates a phone, URL base, TRAVEL every N loops.
// Exits 4 if the physics world faults (prints the first stack), 3 if the frame loop stalls, 5 if a ward crossing never finishes.
const { chromium, devices } = require('playwright');
const MIN = +(process.env.MIN || 40), MOBILE = !!+process.env.MOBILE, URL = process.env.URL || 'http://localhost:4173/';
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--enable-unsafe-swiftshader', '--enable-precise-memory-info'] });
  const ctx = await b.newContext(MOBILE ? { ...devices['Pixel 7'], deviceScaleFactor: 1 } : { viewport: { width: 960, height: 540 } });
  const p = await ctx.newPage();
  const errs = [], faults = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() !== 'error') return; const t = m.text(); errs.push('console: ' + t.slice(0, 200)); if (t.includes('[physics] world poisoned')) faults.push(t.slice(0, 2000)); });
  const fail = async (code, what, extra) => { console.log(what, extra || ''); if (errs.length) console.log('PAGEERR', JSON.stringify(errs.slice(-8))); await b.close().catch(() => {}); process.exit(code); };
  await p.addInitScript(() => { localStorage.setItem('skydrone.prologue', '1'); localStorage.setItem('skydrone.coldopen', '1'); localStorage.setItem('skydrone.hints', JSON.stringify(['start','drone','signal','seen','slate','trace','junction','loom','loot','hurt','water','forge','vehicle','dronelost','intrusion','counterhex'])); });
  await p.goto(URL);
  await p.waitForFunction(() => window.__game && document.querySelector('#loading').hidden, null, { timeout: 120000 });
  await p.evaluate(() => document.querySelector('#btn-play').click()); await p.waitForFunction(() => window.__game?.running, null, { timeout: 180000 });
  // Skip the walk-in. Input is polled once a frame and a CI runner draws well under 1 fps, so an
  // instant key press can fall between two frames: hold Space until the game has seen it.
  for (let i = 0; i < 20 && await p.evaluate(() => !!window.__game?.intro); i++) { await p.keyboard.down('Space'); await p.waitForTimeout(3000); await p.keyboard.up('Space'); await p.waitForTimeout(500); }
  await p.waitForFunction(() => window.__game && !window.__game.intro, null, { timeout: 120000 });
  await p.addStyleTag({ content: '#briefing{display:none !important} #poster{display:none !important}' });
  // Profiler: wrap every game subsystem's update/post/render, the renderer and the physics step.
  await p.evaluate(() => {
    const P = window.__prof = { acc: {}, worst: [], frames: 0, maxFt: 0, last: performance.now() };
    const wrap = (obj, fn, key) => { const f = obj?.[fn]; if (typeof f !== 'function' || f.__w) return; const w = function (...a) { const t = performance.now(); try { return f.apply(this, a); } finally { P.acc[key] = (P.acc[key] || 0) + performance.now() - t; } }; w.__w = true; obj[fn] = w; };
    P.rewrap = () => { const g = window.__game;
      for (const [k, v] of Object.entries(g)) if (v && typeof v === 'object' && !Array.isArray(v) && k !== 'scene' && k !== 'camera') for (const fn of ['update', 'post', 'render', 'step', 'tick']) wrap(v, fn, `${k}.${fn}`);
      wrap(window.__renderer, 'render', 'renderer.render'); wrap(window.__phys?.world, 'step', 'phys.step'); };
    P.rewrap();
    P.early = (window.__renderer.info.programs || []).map((x) => x.cacheKey); P.seen = new Set((window.__renderer.info.programs || []).map((x) => x.id)); P.late = [];
    P.progCheck = (dur) => { for (const pr of window.__renderer.info.programs || []) if (!P.seen.has(pr.id)) { P.seen.add(pr.id); P.late.push({ t: Math.round(window.__game.elapsed || 0), name: pr.name, key: pr.cacheKey || '', ms: Math.round(dur) }); } };
    { const R = window.__renderer, f = R.render; R.render = function (...a) { const n = (R.info.programs || []).length, t = performance.now(); const r = f.apply(this, a); if ((R.info.programs || []).length !== n) { P.progCheck(performance.now() - t); P.late[P.late.length - 1].stack = (new Error().stack || '').split('\n').slice(2, 6).join(' | ') + ' cam=' + (a[1]?.type) + ' rt=' + !!R.getRenderTarget(); } return r; }; }
    const tick = () => { const n = performance.now(), ft = n - P.last; P.last = n; P.frames++;
      if (ft > P.maxFt) P.maxFt = ft;
      if (ft > 400) { const top = Object.entries(P.acc).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => `${k}=${Math.round(v)}`); const sum = Object.values(P.acc).reduce((a, b) => a + b, 0); P.worst.push({ ft: Math.round(ft), other: Math.round(ft - sum), top }); if (P.worst.length > 40) P.worst.sort((a, b) => b.ft - a.ft).length = 30; }
      P.acc = {}; requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    P.lightLog = []; let prev = '';
    setInterval(() => { const g = window.__game; let pt = 0, sp = 0; const ids = []; g.scene.traverseVisible((o) => { if (o.isPointLight) { pt++; ids.push(o.parent?.type + ':' + (o.parent?.name || '') + ':' + o.color.getHexString()); } if (o.isSpotLight) sp++; });
      const k = pt + '/' + sp; if (k !== prev) { P.lightLog.push({ t: Math.round(g.elapsed || 0), k, alive: g.human?.alive, human: !!g.human, mode: g.controlMode, ids: ids.sort().join(' ') }); prev = k; } }, 100);
  });
  const t0 = Date.now(); let travels = 0, playedBase = 0, lastGt = 0, played = 0; // played: game seconds across wards
  for (let i = 0; Date.now() - t0 < MIN * 60000; i++) {
    await p.evaluate((i) => { const g = window.__game, h = g.human; if (!h) return; if (h.alive) h.hp = Math.max(h.hp, 80);
      if (i % 3 === 0 && g.world.randomGroundPoint) { const q = g.world.randomGroundPoint(); if (q && h.alive) h.body.setTranslation({ x: q.x, y: q.y + 2, z: q.z }, true); }
      if (i % 4 === 1) window.__launch?.(); }, i);
    if (!MOBILE) { await p.mouse.down(); await p.waitForTimeout(1500); await p.mouse.up(); } else await p.waitForTimeout(1500);
    if (i % 4 === 3) await p.keyboard.press('KeyT');
    // Cross a ward every ~40 loops (about 10 min): exercises teardown/build.
    if (i % 40 === 39) { const w0 = await p.evaluate(() => window.__game.mapIndex); await p.evaluate(() => { window.__game.roadTravel?.('north'); }); await p.waitForTimeout(800); await p.keyboard.press('Digit1');
      // Between wards the stash screen opens after the road pick: keep the pack as it is and go through.
      await p.waitForSelector('.st-done', { timeout: 30000 }).then((el) => el.click()).catch(() => {});
      await p.waitForFunction(() => !window.__game.traveling && !window.__game.roadOpen, null, { timeout: 300000 }).catch(() => {});
      if (await p.evaluate((w0) => window.__game.mapIndex === w0, w0)) await fail(5, 'STUCK', `ward crossing from ward ${w0} did not finish`);
      travels++; await p.evaluate(() => window.__prof.rewrap()); }
    await p.waitForTimeout(13000);
    if (faults.length) await fail(4, 'FAULT', faults[0]);
    if (i % 4 === 0) {
      const m = await p.evaluate(() => { const g = window.__game, R = window.__renderer, P = window.__prof; let objs = 0; g.scene.traverse(() => objs++);
        const o = { gt: Math.round(g.elapsed || 0), ward: g.mapIndex, frames: P.frames, maxFt: Math.round(P.maxFt), heap: Math.round(performance.memory.usedJSHeapSize / 1e6), objs, geo: R.info.memory.geometries, tex: R.info.memory.textures, prog: R.info.programs?.length, calls: R.info.render.calls, en: g.enemies?.list.length, bodies: window.__phys?.world?.bodies?.len?.(), err: (window.__errLog || []).map((x) => x.msg + ' x' + x.n).slice(-3), running: g.running };
        P.frames = 0; P.maxFt = 0; return o; });
      m.wall = Math.round((Date.now() - t0) / 1000); m.travels = travels;
      if (m.gt < lastGt) playedBase += lastGt; lastGt = m.gt; m.played = played = playedBase + m.gt;
      console.log(JSON.stringify(m)); if (errs.length) console.log('PAGEERR', JSON.stringify(errs.splice(0)));
      if (i > 0 && m.running && m.frames === 0) await fail(3, 'STALL', `no frames drawn for ~1 min at ${m.gt}s game time`);
      if (m.err.some((x) => /unreachable|unsafe aliasing|while it was borrowed/.test(x))) await fail(4, 'FAULT', JSON.stringify(m.err));
    }
  }
  require('fs').writeFileSync(process.env.OUT || 'late.json', JSON.stringify(await p.evaluate(() => ({ early: window.__prof.early, late: window.__prof.late, lights: window.__prof.lightLog }))));
  const worst = await p.evaluate(() => window.__prof.worst.sort((a, b) => b.ft - a.ft).slice(0, 15));
  console.log('WORST', JSON.stringify(worst));
  if (faults.length) await fail(4, 'FAULT', faults[0]);
  console.log(`PASS ${MIN} min wall, ~${Math.round(played / 60)} min of game time, ${travels} ward crossings, no physics fault`);
  await b.close();
})().catch((e) => { console.log('FATAL', e.message); process.exit(1); });
