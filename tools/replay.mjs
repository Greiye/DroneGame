/* Run the deterministic replays and show what changed against the stored snapshots.
   npm run replay              compare and print a short report (exit 1 on change)
   npm run replay:update       rewrite the snapshots after an intended balance change
   node tools/replay.mjs --only falconer-skirmish [--update] [--print] */
import { loadScripts, runReplay, readSnapshot, writeSnapshot, diff, format } from '../tests/replays/harness.mjs';

const args = process.argv.slice(2);
const update = args.includes('--update'), print = args.includes('--print');
const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : null;
const scripts = loadScripts(only);
if (!scripts.length) { console.error(only ? `no replay named ${only}` : 'no replay scripts'); process.exit(1); }

let changed = 0;
for (const s of scripts) {
  const got = runReplay(s), want = readSnapshot(s.name);
  const changes = want ? diff(want, got) : ['(no snapshot yet)'];
  const head = got.outcome ? `${got.outcome} in ${got.seconds}s` : got.wards ? `${got.wards.length} wards, ${got.falls} falls, ${got.kept} items kept, ${Object.keys(got.balance).length ? 'LEDGER OFF' : 'ledger balanced'}` : `deepest ${got.deepest} m, battery ${got.batteryUsedPct}%`;
  console.log(`${changes.length ? (update ? 'UPDATED' : 'CHANGED') : 'same   '}  ${s.name.padEnd(22)} ${head}`);
  for (const c of changes.slice(0, update ? 15 : 40)) console.log(`           ${c}`);
  if (print) process.stdout.write(format(got));
  if (changes.length) { changed++; if (update) writeSnapshot(got); }
}
if (update) console.log(changed ? `\n${changed} snapshot(s) rewritten: review the diff and commit them with the balance change.` : '\nAll snapshots already match.');
else if (changed) { console.log(`\n${changed} replay(s) changed. If intended: npm run replay:update`); process.exit(1); }
