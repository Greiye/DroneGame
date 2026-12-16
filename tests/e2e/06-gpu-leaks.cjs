// GPU resources stay bounded: laser sights drawn every frame must not add geometries (they once
// leaked one per laser per frame), and a ward's play settles instead of climbing.
module.exports = async (t) => {
  const { page, errors } = await t.open();
  await t.startGame(page);
  await page.waitForTimeout(3000);
  const r = await page.evaluate(async () => {
    const g = window.__game, R = window.__renderer, V = g.camera.position.constructor;
    const geo0 = R.info.memory.geometries;
    let frames = 0, run = true;
    const tick = () => { if (!run) return; g.enemies.laserReq = [{ a: new V(0, 2, 0), b: new V(10, 2, 10) }, { a: new V(5, 2, 0), b: new V(10, 3, 0) }]; frames++; requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    await new Promise((r) => setTimeout(r, 15000)); run = false;
    return { frames, geo0, geo1: R.info.memory.geometries, lasers: g.enemies.lasers.length };
  });
  t.log(JSON.stringify(r));
  t.check(r.frames > 10, 'frames ran', r.frames);
  t.check(r.geo1 - r.geo0 < 25, 'laser sights reuse their lines (no geometry per frame)', r);
  t.noErrors(errors);
};
module.exports.timeout = 300;
