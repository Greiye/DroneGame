// Acro (rate) mode on a stubbed Mode 2 gamepad: right stick rolls the quad at the stick rate, centred sticks
// hold the attitude (no self-level), the FPV camera sits at the uptilt, and nothing throws.
// The gamepad is a stub: navigator.getGamepads returns window.__pad.
const fakePad = () => {
  const btn = () => ({ pressed: false, touched: false, value: 0 });
  window.__pad = { id: 'stub pad', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, btn), timestamp: 0 };
  Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [window.__pad] });
};

module.exports = async (t) => {
  const { page, errors } = await t.open({ init: fakePad, storage: { 'skydrone.settings': { flightMode: 'acro' } } });
  await t.startGame(page);
  await page.evaluate(() => { const h = window.__game.human; if (h) { h.hp = 1e6; h.maxHp = 1e6; } window.__launch?.(); });
  await page.waitForFunction(() => window.__game.bot && window.__game.controlMode === 'drone', null, { timeout: 30000 });
  const gimbal = await page.evaluate(() => Math.round(window.__game.gimbal * 180 / Math.PI));
  t.check(gimbal === 25, 'acro camera uptilt is 25°', gimbal);

  const axes = (a) => page.evaluate((a) => { window.__pad.axes = a; }, a);
  const sample = () => page.evaluate(() => {
    const b = window.__game.bot, w = b.body.angvel(), q = b.body.rotation();
    return { w: [w.x, w.y, w.z], q: [q.x, q.y, q.z, q.w], y: b.body.translation().y, mode: window.__game.flightMode };
  });
  // Climb on full throttle (axes[1] up = -1), then hold some throttle and roll right at full stick.
  await axes([0, -1, 0, 0]); await page.waitForTimeout(700);
  await axes([0, -0.4, 1, 0]); await page.waitForTimeout(250);
  const rolling = await sample();
  t.log('rolling', rolling);
  const rate = Math.hypot(...rolling.w) * 180 / Math.PI;
  t.check(rolling.mode === 'acro' && rate > 300, 'full right stick spins the quad fast (Actual Rates, max 670°/s)', rate);
  // Release the right stick: the rate loop stops the rotation and the quad keeps its tilt.
  await axes([0, -0.4, 0, 0]); await page.waitForTimeout(500);
  const held = await sample();
  const rate2 = Math.hypot(...held.w) * 180 / Math.PI;
  t.log('released', held, rate2);
  t.check(rate2 < 40, 'centred sticks: rotation stops (acro holds attitude)', rate2);
  t.noErrors(errors, 'acro flight');
};
module.exports.timeout = 300;
