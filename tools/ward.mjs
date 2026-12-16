/* Grid ward snapshots.
   npm run ward               compare with the stored snapshots (exit 1 on change)
   npm run ward:update        rewrite them after an intended generator change
   node tools/ward.mjs --print 1337 medium   print one summary
   node tools/ward.mjs --map 1337 small      draw the tile map in the terminal */
import { CASES, nameOf, summarise, readSnapshot, writeSnapshot, diff, format } from '../tests/wards/harness.mjs';
import { wardFor } from '../src/world/grid/ward.js';

const args = process.argv.slice(2);
if (args[0] === '--map' || args[0] === '--print') {
  const seed = Number(args[1] ?? 1337), size = args[2] ?? 'medium';
  if (args[0] === '--print') { process.stdout.write(format(summarise({ seed, size }))); process.exit(0); }
  const w = wardFor(seed, size), t = w.tiles;
  for (let j = 0; j < w.nz; j++) {
    let row = '';
    for (let i = 0; i < w.nx; i++) {
      const k = w.id(i, j);
      row += t.bld[k] >= 0 ? 'B' : t.ramp[k] ? ' ><v^'[t.ramp[k]] : ' .#=:o~'[t.kind[k]];
    }
    console.log(row);
  }
  console.log('\nB building  # street  = main road  : alley  . walkway  o plaza  ~ verge  ><v^ ramp (uphill)');
  process.exit(0);
}
const update = args.includes('--update');
let changed = 0;
for (const c of CASES) {
  const got = summarise(c), want = readSnapshot(nameOf(c));
  const changes = want ? diff(want, got) : ['(no snapshot yet)'];
  console.log(`${changes.length ? (update ? 'UPDATED' : 'CHANGED') : 'same   '}  ${nameOf(c).padEnd(22)} ${got.buildings.count} buildings, ${Object.values(got.props).reduce((a, b) => a + b, 0)} props`);
  for (const x of changes.slice(0, update ? 15 : 40)) console.log(`           ${x}`);
  if (changes.length) { changed++; if (update) writeSnapshot(got); }
}
if (update) console.log(changed ? `\n${changed} snapshot(s) rewritten: review and commit them.` : '\nAll snapshots already match.');
else if (changed) { console.log(`\n${changed} ward(s) changed. If intended: npm run ward:update`); process.exit(1); }
