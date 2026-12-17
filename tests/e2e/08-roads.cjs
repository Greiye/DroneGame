// Campaign roads: the picker offers three roads, the pick sets the next ward's trials, bounty and standing.
module.exports = async (t) => {
  const { page, errors } = await t.open();
  await t.startGame(page);
  await page.evaluate(() => { const g = window.__game; g.exitOpen = true; g.roadTravel('east'); });
  await page.waitForSelector('#roads .road', { timeout: 30000 });
  const opts = await page.evaluate(() => [...document.querySelectorAll('#roads .road b')].map((b) => b.textContent));
  t.check(opts.length === 3 && opts.some((o) => /Eyrie/.test(o)), 'three roads, Eyrie among them', opts);
  await page.keyboard.press('2');
  await page.click('#stash .st-done', { timeout: 60000 }); // the stash between wards: carry on through the postern
  await page.waitForFunction(() => window.__game.road && !window.__game.traveling && window.__game.mapIndex === 1, null, { timeout: 240000 });
  const r = await page.evaluate(() => { const g = window.__game; return { road: g.road.id, roadMods: g.road.mods, mods: g.mission?.cfg?.mods, reward: g.missionReward(), k: g.road.k, saved: JSON.parse(localStorage.getItem('skydrone.run') || 'null')?.ward }; });
  t.log(JSON.stringify({ opts, ...r }));
  t.check(JSON.stringify(r.mods || []) === JSON.stringify(r.roadMods || []), 'the road sets the ward trials', r);
  t.check(r.reward === Math.round(300 * r.k), 'bounty scaled by the road', r);
  t.check(r.saved === 1, 'entering a ward saves the run', r.saved);
  t.noErrors(errors);
};
module.exports.timeout = 420;
