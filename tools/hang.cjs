// Usage: serve a build on :4173 (npm run build && npx vite preview --port 4173), then  [LOOPS=60] [EVERY=3] node tools/hang.cjs
// Hang hunter: play like the soak, cross wards often; if the page stops answering, pause it in the
// debugger and print the JS stack. Exits 4 if the physics world faults (prints the first stack), 5 if a ward crossing never finishes.
const { chromium } = require('playwright');
const URL = process.env.URL || 'http://localhost:4173/', LOOPS = +(process.env.LOOPS || 60), EVERY = +(process.env.EVERY || 3);
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: 960, height: 540 } }); const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 1500)); if (m.type() === 'error' && m.text().includes('[physics] world poisoned')) { console.log('FAULT', m.text().slice(0, 2000)); process.exit(4); } if (m.type() === 'warning' && /physics|rapier|Rapier/.test(m.text())) console.log('WARN', m.text().slice(0, 300)); });
  const cdp = await ctx.newCDPSession(p); await cdp.send('Debugger.enable');
  let paused = null; cdp.on('Debugger.paused', (e) => { paused = e.callFrames.slice(0, 14).map((f) => `${f.functionName || '(anon)'} @${f.url.split('/').pop()}:${f.location.lineNumber + 1}`); });
  const guard = async (label, fn, ms = 120000) => {
    let timer; const r = await Promise.race([fn().then(() => 'ok', (e) => 'err:' + e.message.split('\n')[0]), new Promise((res) => { timer = setTimeout(() => res('HANG'), ms); })]); clearTimeout(timer);
    if (r === 'HANG') { console.log(`HANG at ${label}`); await cdp.send('Debugger.pause'); await new Promise((res) => setTimeout(res, 5000)); console.log('STACK', JSON.stringify(paused, null, 1)); console.log('errs', JSON.stringify(errs.slice(-8))); process.exit(3); }
    if (r !== 'ok') console.log(label, r);
  };
  await p.addInitScript(() => {
    const keep = (r) => { const inst = r.instance || r; for (const v of Object.values(inst.exports || {})) if (v instanceof WebAssembly.Memory) (window.__wasmMems ||= []).push(v); return r; };
    const oi = WebAssembly.instantiate, os = WebAssembly.instantiateStreaming;
    WebAssembly.instantiate = function (...a) { return oi.apply(this, a).then(keep); };
    if (os) WebAssembly.instantiateStreaming = function (...a) { return os.apply(this, a).then(keep); };
  });
  await p.addInitScript(() => { localStorage.setItem('skydrone.prologue', '1'); localStorage.setItem('skydrone.coldopen', '1'); localStorage.setItem('skydrone.hints', JSON.stringify(['start','drone','signal','seen','slate','trace','junction','loom','loot','hurt','water','forge','vehicle','dronelost','intrusion','counterhex'])); });
  await p.goto(URL);
  await guard('load', () => p.waitForFunction(() => window.__game && document.querySelector('#loading').hidden, null, { timeout: 180000 }), 200000);
  await p.evaluate(() => document.querySelector('#btn-play').click());
  await guard('start', () => p.waitForFunction(() => window.__game?.running, null, { timeout: 180000 }), 200000);
  for (let k = 0; k < 6; k++) { if (await p.evaluate(() => !window.__game.intro)) break; await p.keyboard.press('Space'); await p.waitForTimeout(400); }
  await p.addStyleTag({ content: '#briefing{display:none !important} #poster{display:none !important}' });
  const t0 = Date.now(); let travels = 0;
  for (let i = 0; i < LOOPS; i++) {
    await guard(`play ${i}`, () => p.evaluate((i) => { const g = window.__game, h = g.human; if (!h) return; if (h.alive) h.hp = Math.max(h.hp, 80);
      if (g.world.randomGroundPoint) { const q = g.world.randomGroundPoint(); if (q && h.alive) h.body.setTranslation({ x: q.x, y: q.y + 2, z: q.z }, true); }
      if (i % 2 === 0) window.__launch?.(); }, i));
    await guard(`fire ${i}`, async () => { await p.mouse.down(); await p.waitForTimeout(1500); await p.mouse.up(); });
    if (i % 2 === 1) await guard(`T ${i}`, () => p.keyboard.press('KeyT'));
    await p.waitForTimeout(6000);
    if (i % EVERY === EVERY - 1) {
      const mode = await p.evaluate(() => window.__game.controlMode);
      console.log(`travel ${travels + 1} (loop ${i}, mode ${mode}, ${Math.round((Date.now() - t0) / 1000)}s)`);
      await guard(`roadTravel ${i}`, () => p.evaluate(() => { window.__game.roadTravel?.('north'); }));
      await p.waitForTimeout(1500);
      await guard(`pick ${i}`, () => p.keyboard.press('Digit1'));
      // Between wards the stash screen opens after the road pick: keep the pack as it is and go through.
      await p.waitForSelector('.st-done', { timeout: 30000 }).then((el) => el.click()).catch(() => {});
      await guard(`travel-wait ${i}`, () => p.waitForFunction(() => !window.__game.traveling && !window.__game.roadOpen, null, { timeout: 400000, polling: 1000 }), 420000);
      const st = await p.evaluate(() => ({ ward: window.__game.mapIndex, geo: window.__renderer.info.memory.geometries, tex: window.__renderer.info.memory.textures, wasm: (window.__wasmMems || []).map((m) => Math.round(m.buffer.byteLength / 1048576)), bodies: window.__phys.world.bodies.len(), colliders: window.__phys.world.colliders.len() }));
      travels++; console.log(' ->', JSON.stringify(st), 'errs', errs.length);
      if (st.ward !== travels) { console.log(`STUCK: expected ward ${travels} after ${travels} crossings, still on ${st.ward}`); process.exit(5); }
    }
  }
  console.log('DONE travels', travels); for (const e of errs.slice(0, 3)) console.log('ERR', e);
  await b.close();
})().catch((e) => { console.log('FATAL', e.message); process.exit(1); });
