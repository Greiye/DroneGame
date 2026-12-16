// A Rapier panic poisons the physics world. The game saves the run, reloads and continues it.
module.exports = async (t) => {
  const { page, errors } = await t.open();
  await t.startGame(page);
  const before = await page.evaluate(() => { const g = window.__game; g.money = 321; return { ward: g.mapIndex }; });
  // Simulate the poisoned world: the next physics step throws what Rapier throws after a panic.
  await page.evaluate(() => { window.__phys.world.step = () => { throw new Error('recursive use of an object detected which would lead to unsafe aliasing in rust'); }; });
  await page.waitForFunction(() => !window.__game || !window.__game.running || window.__game.money !== 321, null, { timeout: 30000 }).catch(() => {});
  await page.waitForLoadState('load');
  await page.waitForFunction(() => window.__game?.running, null, { timeout: 240000 });
  for (let i = 0; i < 10 && await page.evaluate(() => window.__game.intro); i++) { await page.keyboard.press('Space'); await page.waitForTimeout(500); }
  const after = await page.evaluate(() => ({ ward: window.__game.mapIndex, money: window.__game.money }));
  t.log(JSON.stringify({ before, after }));
  t.check(after.ward === before.ward && after.money === 321, 'the run continues after the fault reload', { before, after });
  const real = errors.filter((e) => !/unsafe aliasing|world poisoned/.test(e));
  t.noErrors(real);
};
module.exports.timeout = 400;
