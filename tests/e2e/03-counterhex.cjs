// Counter-Hexes: slot rules, dagger standing cost, and the link effects on the bird.
module.exports = async (t) => {
  const { page, errors } = await t.open();
  const before = await page.evaluate(() => +(localStorage.getItem('skydrone.eyrie') || 10));
  await t.startGame(page, { before: "window.__game.loadout.upg = ['quiet', 'sealed', 'tracker', 'windcraft']" });
  await page.evaluate(() => window.__launch());
  await page.waitForFunction(() => window.__game.bot?.alive && window.__game.controlMode === 'drone', null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  const r = await page.evaluate(() => {
    const g = window.__game, b = g.bot, e = g.enemies.list.find((x) => x.alive);
    const n0 = g.bb.traced; for (let i = 0; i < 400; i++) g.traceLink(g.selfId, e);
    const tg = g.targets().find((x) => x.kind === 'bot');
    return { upg: [...g.upg].sort(), standing: +localStorage.getItem('skydrone.eyrie'), traced: g.bb.traced - n0, sealed: tg?.sealed, hard: tg?.hard };
  });
  t.log(JSON.stringify({ before, ...r }));
  t.check(r.upg.length === 4 && r.upg.includes('tracker'), 'Counter-Hexes fitted', r.upg);
  t.check(r.standing === before - 5, 'one dagger (Tracker) costs 5 standing on fitting', [before, r.standing]);
  t.check(r.sealed === true, 'Sealed Tether marks the bird sealed for machine hackers', r);
  t.check(r.traced < 300, 'Quiet Tether skips about half of the trace attempts', r.traced);
  t.noErrors(errors);
};
module.exports.timeout = 420;
