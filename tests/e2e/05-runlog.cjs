// Run log: a ward attempt is recorded with its numbers and exports as CSV/JSON downloads.
module.exports = async (t) => {
  const { page, errors } = await t.open();
  await t.startGame(page);
  const r = await page.evaluate(() => {
    const g = window.__game; g.stats.kills += 3;
    g.onMissionEnd(true, 'test');
    const L = g.runlog.constructor, runs = L.all(), w = runs.at(-1)?.wards?.[0];
    return { runs: runs.length, w, csvRows: L.csv().split('\n').length, header: L.csv().split('\n')[0].split(',').length };
  });
  t.log(JSON.stringify({ runs: r.runs, w: r.w && { mission: r.w.mission, result: r.w.result, kills: r.w.kills, silverIn: r.w.silverIn } }));
  t.check(r.runs === 1 && r.w?.result === 'win' && r.w.kills === 3 && r.w.silverIn >= 200, 'ward entry recorded', r.w);
  t.check(r.csvRows === 2, 'CSV has a header and one row', r.csvRows);
  for (const kind of ['csv', 'json']) {
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 10000 }), page.evaluate((k) => window.__game.runlog.constructor.download(k), kind)]);
    t.check(dl.suggestedFilename().endsWith(`.${kind}`), `${kind} download`, dl.suggestedFilename());
  }
  t.noErrors(errors);
};
module.exports.timeout = 300;
