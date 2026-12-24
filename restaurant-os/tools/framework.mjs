/**
 * Convert Restaurant OS to its Agent App Framework files (BUILD_SPEC 14.2).
 *
 * The app is developed in catalog form (pb/pb_hooks/cat_*.js and jobs_*.js).
 * This script:
 *   1. regenerates the catalog outputs (tools/gen.mjs, tools/gen_triggers.mjs),
 *   2. builds a format-2 shadow of the app in a temp folder named restaurant-os:
 *      manifest.json from tools/manifest.v2.json, operations.json from
 *      tools/operations.catalog.json, triggers.json from tools/triggers.catalog.json,
 *      the hooks, reference/areas.json (the CLI modules and the operation groups
 *      in each) and the authored reference/requirements.md and tasks.md. It holds
 *      no migrations: migrate.mjs offers agents every collection it finds, and
 *      this app offers none (requirements N-7),
 *   3. runs the marketplace's old converter, migrate.mjs <shadow>, as it was at
 *      CONVERTER_COMMIT (with --keep-docs once requirements.md is authored),
 *      which prints the describe size of every level (each must stay at or
 *      under 5,000 characters; it fails otherwise),
 *   4. writes AGENT_APP.md from tools/AGENT_APP.src.md (tools/manual.mjs) in
 *      place of the migrate tool's own, which has another layout,
 *   5. copies back only the generated framework files: manifest.json,
 *      operations.json, events.json, pb/pb_hooks/operations.js,
 *      AGENT_APP.md, reference/requirements.md (its generated sections
 *      refreshed) and reference/tasks.md (first run), .gitignore, the kit's
 *      system files and .a2app/. The generated documents get their en and em
 *      dashes replaced (the app's documents have none).
 *
 * The migrate tool also marks the app's catalogue.json entry as an Agent App
 * (agentAppVersion 0.1.0, the toolkit); its line endings are put back as they were.
 *
 *   node tools/framework.mjs
 *
 * The migrate tool needs a built Agent-App checkout: beside the marketplace's, or
 * where AGENT_APP_DIR says.
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildManual } from './manual.mjs';

const app = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// The marketplace checkout: the folder this app is in, unless RO_MARKETPLACE names another.
const marketplace = resolve(process.env.RO_MARKETPLACE || join(app, '..'));
// Every other app is converted, so the converter is no longer kept in the
// marketplace: this commit is the last one that has it.
const CONVERTER_COMMIT = '3efce1cd';
const CONVERTER = 'tools/agent-app-migrate';
const require = createRequire(import.meta.url);
const EN = String.fromCharCode(0x2013);
const EM = String.fromCharCode(0x2014);
const DASH = new RegExp('[' + EN + EM + ']');

/** The converter writes en and em dashes into the documents it generates; the app's documents have none. */
function undash(text) {
  return text
    .split('| ' + EM + ' |').join('| none |')
    .split('| ' + EM + ' |').join('| none |')
    .split(' ' + EM + ' ').join(': ')
    .split(EM).join(', ')
    .split(EN).join(' to ');
}

/** The converter in a copy of the marketplace that shares its history and holds no other file. */
function converterIn(folder) {
  const git = (...args) => execFileSync('git', args, { stdio: ['ignore', 'ignore', 'pipe'] });
  git('clone', '--shared', '--no-checkout', '--quiet', marketplace, folder);
  try {
    git('-C', folder, 'checkout', CONVERTER_COMMIT, '--', CONVERTER);
  } catch {
    throw new Error(marketplace + ' does not have commit ' + CONVERTER_COMMIT + ': run git fetch --unshallow there (or set RO_MARKETPLACE to a full checkout).');
  }
  return join(folder, CONVERTER);
}
// The converter looks for Agent-App beside its own marketplace, which is now the copy.
process.env.AGENT_APP_DIR = resolve(process.env.AGENT_APP_DIR || join(marketplace, '..', 'Agent-App'));

const node = (script, args, cwd) => execFileSync(process.execPath, [script, ...(args || [])], { cwd: cwd || app, stdio: 'inherit' });

// 1. The catalog outputs.
node(join(app, 'tools', 'gen.mjs'));
node(join(app, 'tools', 'gen_triggers.mjs'));

// 2. The shadow.
const temp = mkdtempSync(join(tmpdir(), 'ro-fw-'));
const shadow = join(temp, 'restaurant-os');
mkdirSync(shadow, { recursive: true });
try {
  const hooks = join(app, 'pb', 'pb_hooks');
  cpSync(hooks, join(shadow, 'pb', 'pb_hooks'), { recursive: true, filter: (src) => !/[\\/](operations|a2app_answer)\.js$/.test(src) });
  mkdirSync(join(shadow, 'pb', 'pb_migrations'), { recursive: true });
  copyFileSync(join(app, '.gitignore'), join(shadow, '.gitignore'));

  const v2 = JSON.parse(readFileSync(join(app, 'tools', 'manifest.v2.json'), 'utf8'));
  const triggers = JSON.parse(readFileSync(join(app, 'tools', 'triggers.catalog.json'), 'utf8'));
  v2.capabilities = Object.assign({}, v2.capabilities || {}, { triggers: Object.keys(triggers.triggers || {}) });
  writeFileSync(join(shadow, 'manifest.json'), JSON.stringify(v2, null, 2) + '\n');
  const catalog = JSON.parse(readFileSync(join(app, 'tools', 'operations.catalog.json'), 'utf8')).operations;
  copyFileSync(join(app, 'tools', 'operations.catalog.json'), join(shadow, 'operations.json'));
  copyFileSync(join(app, 'tools', 'triggers.catalog.json'), join(shadow, 'triggers.json'));

  writeFileSync(join(shadow, 'AGENT_APP.md'), '# ' + v2.name + '\n');

  const reqPath = join(app, 'reference', 'requirements.md');
  const authored = existsSync(reqPath) && !readFileSync(reqPath, 'utf8').includes('<REPLACE:');
  mkdirSync(join(shadow, 'reference'), { recursive: true });
  // The CLI modules: which operation groups each one holds.
  copyFileSync(join(app, 'reference', 'areas.json'), join(shadow, 'reference', 'areas.json'));
  if (authored) {
    copyFileSync(reqPath, join(shadow, 'reference', 'requirements.md'));
    if (existsSync(join(app, 'reference', 'tasks.md'))) copyFileSync(join(app, 'reference', 'tasks.md'), join(shadow, 'reference', 'tasks.md'));
  }

  // 3. The converter (it edits its marketplace's catalogue.json: bring that back, with our line endings).
  const copy = join(temp, 'marketplace');
  const converter = converterIn(copy);
  const catPath = join(marketplace, 'catalogue.json');
  const catBefore = readFileSync(catPath, 'utf8');
  writeFileSync(join(copy, 'catalogue.json'), catBefore);
  node(join(converter, 'migrate.mjs'), [shadow].concat(authored ? ['--keep-docs'] : []), copy);
  const catAfter = readFileSync(join(copy, 'catalogue.json'), 'utf8');
  if (catAfter !== catBefore) writeFileSync(catPath, catBefore.includes('\r\n') ? catAfter.replace(/\r?\n/g, '\r\n') : catAfter);

  // 4. The manual, from this app's own frame.
  const made = (rel) => JSON.parse(readFileSync(join(shadow, rel), 'utf8'));
  const manifest = made('manifest.json');
  const systemPaths = Object.keys(made('.a2app/system-hashes.json'));
  const operations = made('operations.json').operations;
  const open = manifest.modules.flatMap((m) => m.entities);
  if (open.length > 0) throw new Error('No collection may be offered to agents (requirements N-7), but manifest.json lists: ' + open.join(', '));
  const declared = new Set(operations.map((o) => o.name));
  const guides = readdirSync(hooks)
    .filter((n) => /^guide_[a-z0-9_]+\.js$/.test(n))
    .sort((a, b) => (a === 'guide_kernel.js' ? -1 : b === 'guide_kernel.js' ? 1 : a < b ? -1 : 1))
    .map((n) => Object.assign({ title: n.slice(6, -3) }, require(join(hooks, n))));
  const { md, firstRead } = buildManual({
    frame: readFileSync(join(app, 'tools', 'AGENT_APP.src.md'), 'utf8'),
    manifest: manifest,
    operations: operations,
    descriptions: Object.fromEntries(catalog.map((o) => [o.name, o.description])),
    personOnly: catalog.filter((o) => !o.system && !declared.has(o.name)).map((o) => o.name),
    guides: guides,
    events: made('events.json').events,
    triggers: triggers.triggers || {},
    systemPaths: systemPaths,
  });
  if (DASH.test(md)) throw new Error('AGENT_APP.src.md, a guide_*.js section or an operation has an en or em dash');
  writeFileSync(join(shadow, 'AGENT_APP.md'), md);
  console.log('AGENT_APP.md: written from tools/AGENT_APP.src.md instead; an agent\'s first read ends at character ' + firstRead + ' of 12000');

  // 5. Copy back the generated framework files only.
  const back = ['manifest.json', 'operations.json', 'events.json', 'AGENT_APP.md', '.gitignore', 'pb/pb_hooks/operations.js', 'reference/requirements.md', '.a2app/toolkit.json', '.a2app/system-hashes.json'];
  if (!authored || !existsSync(join(app, 'reference', 'tasks.md'))) back.push('reference/tasks.md');
  for (const rel of systemPaths) if (back.indexOf(rel) < 0) back.push(rel);
  if (existsSync(join(shadow, 'pb', 'pb_hooks', 'a2app_answer.js'))) back.push('pb/pb_hooks/a2app_answer.js');
  else rmSync(join(app, 'pb', 'pb_hooks', 'a2app_answer.js'), { force: true });
  for (const rel of back) {
    const from = join(shadow, rel);
    if (!existsSync(from)) continue;
    mkdirSync(dirname(join(app, rel)), { recursive: true });
    copyFileSync(from, join(app, rel));
  }
  for (const rel of ['reference/requirements.md', 'reference/tasks.md']) {
    const p = join(app, rel);
    if (existsSync(p)) writeFileSync(p, undash(readFileSync(p, 'utf8')));
  }
  console.log('framework files copied back to ' + app + (authored ? ' (authored requirements kept; generated sections refreshed)' : ' (requirements.md and tasks.md are the template: author them, then run again)'));
} finally {
  rmSync(temp, { recursive: true, force: true });
}
