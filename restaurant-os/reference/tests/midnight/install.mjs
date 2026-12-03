// SCRATCH ONLY: put the simulated clock (testhooks/) in a scratch copy of the app, never in APP.
// Copies testhooks/*.js into <app>/pb/pb_hooks and requires zzclock.js at the top of that copy's
// lib_util.js and lib_ops.js (every operation, job and cron loads one of them first); --undo takes
// it out again. Then run node tools/gen.mjs in the copy and serve it.
//   node install.mjs <scratch app> [--undo]
import { copyFileSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = resolve(process.argv[2] || '.');
if (/living-ui-marketplace[\\/]restaurant-os[\\/]?$/.test(app)) {
  console.error('refusing the delivered app folder; use a scratch copy');
  process.exit(2);
}
const undo = process.argv.includes('--undo');
const here = dirname(fileURLToPath(import.meta.url));
const hooks = join(app, 'pb', 'pb_hooks');
const LINE = 'require(`${__hooks}/zzclock.js`); // SCRATCH ONLY: the midnight tests\' clock';
for (const f of readdirSync(join(here, 'testhooks'))) {
  if (undo) rmSync(join(hooks, f), { force: true });
  else copyFileSync(join(here, 'testhooks', f), join(hooks, f));
}
for (const lib of ['lib_util.js', 'lib_ops.js']) {
  const p = join(hooks, lib);
  const lines = readFileSync(p, 'utf8').split('\n').filter((l) => l.indexOf('zzclock.js') < 0);
  if (!undo) lines.splice(1, 0, LINE);
  writeFileSync(p, lines.join('\n'));
}
console.log((undo ? 'removed the simulated clock from ' : 'simulated clock installed in ') + app);
