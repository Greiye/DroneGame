// Shader warm-up covers what play renders: few programs should compile after the loading screen.
// (Each late burst is a visible hitch; before the fix ~70 compiled in the first minute.)
module.exports = async (t) => {
  const { page, errors } = await t.open();
  await t.startGame(page);
  const n0 = await page.evaluate(() => window.__renderer.info.programs.length);
  // Exercise the drone cam / PiP and the puddle reflections.
  await page.evaluate(() => window.__launch());
  await page.waitForTimeout(8000);
  await page.keyboard.press('KeyT');
  await page.waitForTimeout(20000);
  const n1 = await page.evaluate(() => window.__renderer.info.programs.length);
  t.log(`programs at start ${n0}, after play ${n1} (+${n1 - n0})`);
  t.check(n1 - n0 < 30, 'few late shader compiles', n1 - n0);
  t.noErrors(errors);
};
module.exports.timeout = 300;
