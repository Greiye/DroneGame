// The game starts on desktop and on a phone, populates a ward and throws nothing.
module.exports = async (t) => {
  for (const mobile of [false, true]) {
    const { page, errors } = await t.open({ mobile });
    await t.startGame(page);
    await page.waitForTimeout(4000);
    const w = await page.evaluate(() => { const g = window.__game; return { enemies: g.enemies.list.length, loot: g.loot.items.size, vehicles: g.vehicles.list.length, drones: g.hangar.count, human: !!g.human?.alive, mission: g.mission?.cfg?.type, layout: g.world.layout, calls: window.__renderer.info.render.calls, tris: window.__renderer.info.render.triangles, ward: g.world.stats }; });
    t.log(mobile ? 'mobile' : 'desktop', JSON.stringify(w));
    t.check(w.enemies > 10 && w.loot > 10 && w.vehicles > 0 && w.drones > 0 && w.human && w.mission, 'ward populated', w);
    t.noErrors(errors, mobile ? 'mobile' : 'desktop');
  }
};
module.exports.timeout = 420;
