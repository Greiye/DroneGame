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
    t.noErrors(errors, mobile ? 'mobile' : 'desktop');
  }
};
module.exports.timeout = 420;
