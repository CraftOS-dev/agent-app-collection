// READ ONLY: the describe sizes of an app copy, measured by the migrate tool
// with --dry-run on a shadow in a temp folder (as tools/framework.mjs builds
// it), so nothing in the app or the marketplace is written.
//   node describe_dry.mjs <app dir>
import { cpSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const app = process.argv[2];
const marketplace = 'C:/Users/zfoong/Desktop/agent/code/git/living-ui-marketplace';
const temp = mkdtempSync(join(tmpdir(), 'gr-dry-'));
const shadow = join(temp, 'restaurant-os');
mkdirSync(join(shadow, 'reference'), { recursive: true });
try {
  cpSync(join(app, 'pb', 'pb_hooks'), join(shadow, 'pb', 'pb_hooks'), { recursive: true, filter: (s) => !/[\\/]a2app_(routes\.pb|answer)\.js$/.test(s) });
  cpSync(join(app, 'pb', 'pb_migrations'), join(shadow, 'pb', 'pb_migrations'), { recursive: true });
  copyFileSync(join(app, '.gitignore'), join(shadow, '.gitignore'));
  const v2 = JSON.parse(readFileSync(join(app, 'tools', 'manifest.v2.json'), 'utf8'));
  const triggers = JSON.parse(readFileSync(join(app, 'tools', 'triggers.catalog.json'), 'utf8'));
  v2.capabilities = Object.assign({}, v2.capabilities || {}, { triggers: Object.keys(triggers.triggers || {}) });
  writeFileSync(join(shadow, 'manifest.json'), JSON.stringify(v2, null, 2) + '\n');
  copyFileSync(join(app, 'tools', 'operations.catalog.json'), join(shadow, 'operations.json'));
  copyFileSync(join(app, 'tools', 'triggers.catalog.json'), join(shadow, 'triggers.json'));
  copyFileSync(join(app, 'AGENT_APP.md'), join(shadow, 'AGENT_APP.md'));
  copyFileSync(join(app, 'reference', 'requirements.md'), join(shadow, 'reference', 'requirements.md'));
  copyFileSync(join(app, 'reference', 'tasks.md'), join(shadow, 'reference', 'tasks.md'));
  const out = execFileSync(process.execPath, [join(marketplace, 'tools', 'agent-app-migrate', 'migrate.mjs'), shadow, '--dry-run', '--keep-docs'], { cwd: marketplace, encoding: 'utf8' });
  console.log(out);
} catch (err) {
  console.log(String(err.stdout || ''), String(err.stderr || err.message));
  process.exitCode = 1;
} finally {
  rmSync(temp, { recursive: true, force: true });
}
