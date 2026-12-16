#!/usr/bin/env node
// Screenshots of the main menu at a URL, for before/after comparisons in a PR.
//   node tools/menu-shots.cjs https://greiye.github.io/IronSparrow-DroneGame/ shots/before
// For the new menu's own screens, run the menu test with MENU_SHOTS=dir instead (tests/e2e/10-menu-smoke.cjs).
const fs = require('node:fs');
const path = require('node:path');
const { chromium, GL_ARGS, openPage } = require('../tests/lib.cjs');

(async () => {
  const [url, out = 'shots'] = process.argv.slice(2);
  if (!url) { console.error('usage: node tools/menu-shots.cjs <url> [outdir]'); process.exit(2); }
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ args: GL_ARGS });
  for (const mobile of [false, true]) {
    const { page, ctx } = await openPage(url, { browser, mobile });
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(out, `${mobile ? 'mobile-' : ''}title.png`) });
    await ctx.close();
  }
  await browser.close();
  console.log(`saved to ${out}`);
})().catch((e) => { console.error(e); process.exit(1); });
