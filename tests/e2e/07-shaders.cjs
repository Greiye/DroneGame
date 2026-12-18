// Shader warm-up covers what play renders: few programs should compile after the loading screen.
// (Each late compile is a visible hitch: ~70 in the first minute before the first fix, 34 before the second.)
// KEYS=1 prints each late program's diff against the warmed set and the scene objects that use it.
// The game records every post-warm-up compile in __game.lateShaders; this test exercises the
// common first-minute events (gunfire, every machine type arriving, drone launch, the PiP) and
// prints what still slipped through.
module.exports = async (t) => {
  const { page, errors } = await t.open({ mobile: !!process.env.MOBILE });
  await t.startGame(page);
  const n0 = await page.evaluate(() => window.__renderer.info.programs.length);
  // Every machine type walks in at once (hunt waves and late spawns bring types the ward didn't start with).
  await page.evaluate(() => {
    const g = window.__game, h = g.human, f = { x: -Math.sin(h.yaw), z: -Math.cos(h.yaw) };
    window.__enemyTypes.forEach((k, i) => {
      const p = h.pos.clone(); p.x += f.x * (18 + i * 2) + (i % 3 - 1) * 4; p.z += f.z * (18 + i * 2);
      p.y = g.world.groundAt(p.x, p.z) + 0.5;
      g.enemies.spawn(k, p);
    });
    g.human.hp = 1e6;
  });
  await page.mouse.move(640, 360);
  await page.mouse.down(); await page.waitForTimeout(2500); await page.mouse.up();
  // The drone cam / PiP and the puddle reflections.
  await page.evaluate(() => window.__launch());
  await page.waitForTimeout(6000);
  await page.mouse.down(); await page.waitForTimeout(2000); await page.mouse.up();
  await page.keyboard.press('KeyT');
  await page.waitForTimeout(12000);
  const r = await page.evaluate(() => ({ n: window.__renderer.info.programs.length, late: window.__game.lateShaders || [] }));
  const names = {};
  for (const l of r.late) names[l.name] = (names[l.name] || 0) + 1;
  if (process.env.KEYS) {
    const d = await page.evaluate(() => {
      const base = window.__game.progBase.map((k) => k.split(','));
      return (window.__game.lateShaders || []).map((l) => {
        const a = l.key.split(',');
        let best = null, bd = 1e9;
        for (const b of base) { if (b[0] !== a[0] || b.length !== a.length) continue; let n = 0; const f = []; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) { n++; f.push(`${i}:${b[i]}->${a[i]}`); } if (n < bd) { bd = n; best = f; } }
        return `${l.t} ${a[0]} len${a.length} ${best ? best.slice(0, 8).join(' ') : 'NO BASE OF THIS KIND'}`;
      });
    });
    for (const x of d) t.log(x);
    const who = await page.evaluate(() => {
      const late = new Set((window.__game.lateShaders || []).map((l) => l.key)), out = {};
      const R = window.__renderer, sc = window.__game.scene;
      sc.traverse((o) => {
        for (const m of [].concat(o.material || [])) {
          const k = R.properties.get(m).currentProgram?.cacheKey;
          if (!k || !late.has(k)) continue;
          const path = []; for (let q = o; q && path.length < 4; q = q.parent) path.push(q.name || q.type + (q.isInstancedMesh ? '(inst)' : ''));
          const id = `${m.type}:${m.name || ''} #${m.color?.getHexString()} map:${!!m.map} vc:${m.vertexColors} ${o.geometry?.type} ic:${!!o.instanceColor} ud:${Object.keys(o.userData).join('/')} <- ${path.join(' < ')}`; out[id] = (out[id] || 0) + 1;
        }
      });
      return out;
    });
    t.log('owners', who);
  }
  t.log(`programs at start ${n0}, after play ${r.n} (+${r.n - n0}); late compiles ${r.late.length}`, names);
  t.check(r.late.length < (process.env.LATE_MAX ? +process.env.LATE_MAX : 5), 'no more than a handful of shaders compile mid-play', r.late.length);
  t.noErrors(errors);
};
module.exports.timeout = 300;
