// The game starts on desktop and on a phone, populates a ward and throws nothing.
module.exports = async (t) => {
  for (const mobile of [false, true]) {
    const { page, errors } = await t.open({ mobile });
    await t.startGame(page);
    await page.waitForTimeout(4000);
    const w = await page.evaluate(() => { const g = window.__game; return { enemies: g.enemies.list.length, loot: g.loot.items.size, vehicles: g.vehicles.list.length, drones: g.hangar.count, human: !!g.human?.alive, mission: g.mission?.cfg?.type, layout: g.world.layout, ward: g.world.stats }; });
    // Draw calls and triangles over one whole frame (shadow, scene and post passes), not just the last pass.
    w.frame = await page.evaluate(() => new Promise((res) => {
      // The game renders in its own animation-frame callback, which runs before ours in each frame:
      // reset after frame K has rendered, read after frame K+1 has.
      const info = window.__renderer.info;
      requestAnimationFrame(() => { info.autoReset = false; info.reset(); requestAnimationFrame(() => { const r = { calls: info.render.calls, tris: info.render.triangles }; info.autoReset = true; res(r); }); });
    }));
    t.log(mobile ? 'mobile' : 'desktop', JSON.stringify(w));
    t.check(w.enemies > 10 && w.loot > 10 && w.vehicles > 0 && w.drones > 0 && w.human && w.mission, 'ward populated', w);
    if (!mobile) {
      // AI debug overlay: F8 shows it, F8 again hides it, and it draws without throwing.
      await page.keyboard.press('F8'); await page.waitForTimeout(600);
      const shown = await page.evaluate(() => [...document.querySelectorAll('canvas')].some((c) => c.style.pointerEvents === 'none' && c.style.display !== 'none' && c.style.position === 'fixed'));
      await page.keyboard.press('F8'); await page.waitForTimeout(200);
      t.check(shown, 'AI debug overlay toggles with F8');
    }
    t.noErrors(errors, mobile ? 'mobile' : 'desktop');
  }
};
// Two full ward loads (desktop, then phone). Locally ~130 s; GitHub runners on software GL take 200-400 s and vary
// run to run with the same code, so 420 s was cut off mid phone run (PRs 41, 47).
module.exports.timeout = 720;
