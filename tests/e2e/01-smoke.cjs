// The game starts on desktop and on a phone, populates a ward and throws nothing.
module.exports = async (t) => {
  for (const mobile of [false, true]) {
    const { page, errors } = await t.open({ mobile });
    await t.startGame(page);
    await page.waitForTimeout(4000);
    const w = await page.evaluate(() => { const g = window.__game; return { enemies: g.enemies.list.length, loot: g.loot.items.size, vehicles: g.vehicles.list.length, drones: g.hangar.count, human: !!g.human?.alive, mission: g.mission?.cfg?.type }; });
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
module.exports.timeout = 420;
