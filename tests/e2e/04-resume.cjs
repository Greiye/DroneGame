// Save/resume between wards: the Continue button restores ward, silver, stats and road.
module.exports = async (t) => {
  const save = { v: 1, ward: 2, money: 777, stats: { kills: 9, start: 60000 }, bb: { seen: 3 }, road: 'iron', mode: 'campaign', size: 'small', runId: null };
  const { page, errors } = await t.open({ storage: { 'skydrone.run': save } });
  const btn = await page.evaluate(() => ({ hidden: document.querySelector('#btn-continue').hidden, text: document.querySelector('#btn-continue').textContent }));
  t.check(!btn.hidden && /Ward 3 of 5/.test(btn.text) && /777/.test(btn.text), 'Continue button shows the saved run', btn);
  await t.startGame(page, { button: '#btn-continue' });
  const r = await page.evaluate(() => { const g = window.__game; return { ward: g.mapIndex, money: g.money, kills: g.stats.kills, road: g.road?.id, mode: g.mode, mods: g.mission?.cfg?.mods }; });
  t.log(JSON.stringify(r));
  t.check(r.ward === 2 && r.money === 777 && r.kills === 9 && r.road === 'iron' && r.mode === 'campaign', 'run state restored', r);
  t.noErrors(errors);
};
module.exports.timeout = 300;
