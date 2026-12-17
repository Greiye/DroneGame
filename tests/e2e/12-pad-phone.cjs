// Phone with a gamepad: the touch sticks and buttons get out of the way while the pad drives, come back on a
// touch, and the Settings options (hide mode, full layout, menu buttons, HUD size) do what they say.
// The gamepad is a stub: navigator.getGamepads returns window.__pad.
const fakePad = () => {
  const btn = () => ({ pressed: false, touched: false, value: 0 });
  window.__pad = { id: 'stub pad', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, btn), timestamp: 0 };
  window.__padOn = false;
  Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [window.__padOn ? window.__pad : null] });
};

module.exports = async (t) => {
  const { page, errors } = await t.open({ mobile: true, init: fakePad });
  await t.startGame(page);
  const state = () => page.evaluate(() => {
    const b = document.body, vis = (q) => { const el = document.querySelector(q); return !!el && getComputedStyle(el).display !== 'none'; };
    return { touch: b.classList.contains('touch'), phone: b.classList.contains('phone'), notouch: b.classList.contains('pad-notouch'), device: window.__input?.device ?? b.dataset.device, stick: vis('#stick-l'), menu: vis('#btn-menu'), zoom: getComputedStyle(document.querySelector('#hud')).zoom };
  });
  // Nudge a stick for a few frames: that is "using the pad".
  const usePad = async () => { await page.evaluate(() => { window.__padOn = true; window.__pad.axes[0] = 0.7; }); await page.waitForTimeout(400); await page.evaluate(() => { window.__pad.axes[0] = 0; }); await page.waitForTimeout(300); };
  const touchScreen = async () => { await page.evaluate(() => window.dispatchEvent(new Event('touchstart'))); await page.waitForTimeout(200); };
  const set = (id, v) => page.evaluate(([id, v]) => { const el = document.getElementById(id); if (el.type === 'checkbox') el.checked = v; else el.value = v; el.dispatchEvent(new Event('change')); }, [id, v]);

  const s0 = await state();
  t.check(s0.phone && s0.touch && s0.stick, 'a phone starts with the touch controls', s0);

  await usePad();
  const s1 = await state();
  t.log('pad in use', s1);
  t.check(s1.notouch && !s1.stick, 'using the gamepad hides the touch sticks and buttons', s1);
  t.check(s1.menu && s1.touch, 'by default Menu stays, and the compact phone layout is kept', s1);

  await touchScreen();
  const s2 = await state();
  t.check(!s2.notouch && s2.stick, 'touching the screen brings the touch controls back', s2);

  await set('opt-padlayout', 'full'); await set('opt-padnav', false); await set('opt-padscale', '120');
  await usePad();
  const s3 = await state();
  t.log('full layout', s3);
  t.check(!s3.touch && s3.phone && !s3.stick, 'full layout drops the phone HUD layout while the pad drives', s3);
  t.check(!s3.menu, 'Menu and Full-screen can be hidden', s3);
  t.check(Math.abs(parseFloat(s3.zoom) - 1.2) < 0.01, 'the HUD takes the chosen size', s3.zoom);

  await set('opt-padtouch', 'connected');
  await touchScreen();
  const s4 = await state();
  t.check(s4.notouch && !s4.stick, "'whenever connected' keeps them hidden after a touch", s4);

  await set('opt-padtouch', 'show');
  await usePad();
  const s5 = await state();
  t.check(!s5.notouch && s5.stick && s5.touch && s5.menu && Math.abs(parseFloat(s5.zoom) - 1) < 0.01, "'always show' keeps the touch controls and layout", s5);

  await set('opt-padtouch', 'connected');
  await page.evaluate(() => { window.__padOn = false; window.dispatchEvent(new Event('gamepaddisconnected')); });
  await page.waitForTimeout(300);
  const s6 = await state();
  t.check(!s6.notouch && s6.stick, 'unplugging the pad brings the touch controls back', s6);
  if (process.env.SHOT) { await usePad(); await page.evaluate(() => { window.__padOn = true; }); await set('opt-padtouch', 'auto'); await usePad(); await page.screenshot({ path: process.env.SHOT }); }
  t.noErrors(errors);
};
module.exports.timeout = 300;
