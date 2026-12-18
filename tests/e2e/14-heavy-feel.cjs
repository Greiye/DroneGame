// Heavy movement feel: holding forward runs the gait through Start and Move and tips the body
// forward; letting go plants a Stop and rocks it back; the operator carries spring-hung back gear;
// a drop lands with a stumble. All cosmetic layers (bodyFeel.js) on top of the controller.
module.exports = async (t) => {
  const { page, errors } = await t.open();
  await t.startGame(page);
  await page.evaluate(() => {
    const h = window.__game.human, NAMES = ['Idle', 'Start', 'Move', 'Stop', 'Pivot', 'Land_Light', 'Land_Stumble'];
    window.__feelLog = { states: [], maxLean: 0, minLean: 0 };
    const f = () => {
      const L = window.__feelLog, s = NAMES[h.gait.state];
      if (L.states[L.states.length - 1] !== s) L.states.push(s);
      L.maxLean = Math.max(L.maxLean, h.feel.leanP); L.minLean = Math.min(L.minLean, h.feel.leanP);
      requestAnimationFrame(f);
    };
    f();
  });
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(2500);
  await page.keyboard.up('KeyW');
  await page.waitForTimeout(1500);
  const log = await page.evaluate(() => ({ ...window.__feelLog, gear: !!window.__game.human.model.gear }));
  t.log('feel', log);
  t.check(log.states.includes('Start') && log.states.includes('Move'), 'pushing off runs Start then Move', log.states);
  t.check(log.states.includes('Stop') || log.states.includes('Idle'), 'letting go stops', log.states);
  t.check(log.maxLean > 0.01, 'speeding up tips the body forward', log.maxLean);
  t.check(log.gear, 'the operator carries spring-hung back gear');
  // Hitting the ground at 9 m/s (about a 4 m drop) stumbles. Started just above the ground with that
  // speed, since software GL in CI runs a frame or two a second.
  const land = await page.evaluate(async () => {
    const h = window.__game.human;
    h.body.setTranslation({ x: h.pos.x, y: h.pos.y + 0.4 + h.S.center, z: h.pos.z }, true);
    h.pos.y += 0.4; h.grounded = false; h.vy = -9;
    const seen = new Set();
    const t0 = performance.now();
    await new Promise((r) => { const f = () => { seen.add(h.gait.state); if (performance.now() - t0 > 4000) r(); else requestAnimationFrame(f); }; f(); });
    return [...seen];
  });
  t.log('landing states', land);
  t.check(land.includes(6), 'a 9 m/s landing stumbles', land);
  t.noErrors(errors);
};
module.exports.timeout = 240;
