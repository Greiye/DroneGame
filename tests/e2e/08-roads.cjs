// Campaign roads: the route map offers the roads joined to where the party stands; the pick sets the next
// ward's trials, bounty, standing and ward mode, and the route (with the path taken) is saved with the run.
module.exports = async (t) => {
  const { page, errors } = await t.open();
  await t.startGame(page);
  await page.evaluate(() => { const g = window.__game; g.exitOpen = true; g.roadTravel('east'); });
  await page.waitForSelector('#roads .road', { timeout: 30000 });
  const opts = await page.evaluate(() => [...document.querySelectorAll('#roads .road b')].map((b) => b.textContent));
  t.check(opts.length === 3 && opts.some((o) => /Eyrie/.test(o)), 'three roads, Eyrie among them', opts);
  const map = await page.evaluate(() => ({ nodes: document.querySelectorAll('#roads .route-map .rn').length, open: document.querySelectorAll('#roads .rn.open').length, boss: document.querySelectorAll('#roads .rn.boss').length }));
  t.check(map.nodes === 12 && map.open === 3 && map.boss === 2, 'the whole route is drawn: 1+3+3+3+2 nodes, three open, two to the Margrave', map);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await page.keyboard.press('2');
  await page.click('#stash .st-done', { timeout: 60000 }); // the stash between wards: carry on through the postern
  await page.waitForFunction(() => window.__game.road && !window.__game.traveling && window.__game.mapIndex === 1, null, { timeout: 240000 });
  const r = await page.evaluate(() => { const g = window.__game; const save = JSON.parse(localStorage.getItem('skydrone.run') || 'null'); const node = g.route?.cols[1][g.route.path[1]]; return { node, size: g.wardMode?.key, savedPath: save?.route?.path, savedSize: save?.size, road: g.road.id, roadMods: g.road.mods, mods: g.mission?.cfg?.mods, reward: g.missionReward(), k: g.road.k, saved: JSON.parse(localStorage.getItem('skydrone.run') || 'null')?.ward }; });
  t.log(JSON.stringify({ opts, ...r }));
  t.check(JSON.stringify(r.mods || []) === JSON.stringify(r.roadMods || []), 'the road sets the ward trials', r);
  t.check(r.reward === Math.round(300 * r.k), 'bounty scaled by the road', r);
  t.check(r.saved === 1, 'entering a ward saves the run', r.saved);
  t.check(r.node && r.node.road === r.road, 'the road taken is the chosen node\'s', r);
  t.check(r.size === r.node.size && r.savedSize === r.size, 'the ward takes the node\'s mode, and the save remembers it', r);
  t.check(Array.isArray(r.savedPath) && r.savedPath.length === 2, 'the saved route records the way taken', r.savedPath);
  t.noErrors(errors);
};
module.exports.timeout = 420;
