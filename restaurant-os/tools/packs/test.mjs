/**
 * Rule pack vector runner: loads every built-in pack, checks it and runs its
 * vectors through the app's own engines (tax through lib_calc, labour
 * through lib_team_rules, forbidden options through lib_packs_core, data
 * vectors against the modules' data files).
 *
 *   node tools/packs/test.mjs                 every pack of this app
 *   node tools/packs/test.mjs my us-ny-nyc    only these codes ("us-*" matches a prefix)
 *   node tools/packs/test.mjs --hooks <dir>   packs and engines from <dir> (a pb_hooks folder)
 *   --verbose   print warnings, every vector and the figures of failing ones
 *   --json      print the report as JSON
 *
 * A pack file exports one pack (one version; a new version is a new file);
 * files whose names start with "_" are skipped. Vectors run on a JSON copy
 * of each pack, as the app reads it back from rule_packs.
 *
 * Exit code 0 when every pack validates, every active pack is ready (no
 * unknowns, every vector passes) and no draft vector fails; 1 otherwise.
 * Draft packs list what they still need.
 */
import { createRequire } from 'node:module';
import { existsSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..', '..');

const args = process.argv.slice(2);
const opts = { hooks: '', verbose: false, json: false, codes: [] };
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--hooks') opts.hooks = args[++i] || '';
  else if (a === '--verbose' || a === '-v') opts.verbose = true;
  else if (a === '--json') opts.json = true;
  else if (a === '--help' || a === '-h') {
    console.log('node tools/packs/test.mjs [--hooks <pb_hooks dir>] [--verbose] [--json] [packCode ...]');
    process.exit(0);
  } else opts.codes.push(a);
}

const hooks = resolve(opts.hooks || join(root, 'pb', 'pb_hooks'));
const packsDir = join(hooks, 'packs');
for (const f of ['lib_packs_core.js', 'lib_calc.js', 'lib_team_rules.js', 'data/labour_rules.js', 'data/messaging_rules.js', 'data/allergens.js']) {
  if (!existsSync(join(hooks, f))) {
    console.error('missing ' + join(hooks, f) + ' (give --hooks <pb_hooks dir>)');
    process.exit(2);
  }
}
if (!existsSync(packsDir)) {
  console.error('no packs folder at ' + packsDir);
  process.exit(2);
}

const req = createRequire(join(hooks, 'x.js'));
const core = req(join(hooks, 'lib_packs_core.js'));
const deps = {
  calc: req(join(hooks, 'lib_calc.js')),
  rules: req(join(hooks, 'lib_team_rules.js')),
  labour: req(join(hooks, 'data', 'labour_rules.js')),
  data: { messaging: req(join(hooks, 'data', 'messaging_rules.js')), allergens: req(join(hooks, 'data', 'allergens.js')), labour: req(join(hooks, 'data', 'labour_rules.js')) },
};

// ---- load
const loaded = [];
const loadErrors = [];
for (const f of readdirSync(packsDir).sort()) {
  if (!f.endsWith('.js') || f.startsWith('_')) continue;
  try {
    const p = req(join(packsDir, f));
    if (!p || typeof p !== 'object' || typeof p.code !== 'string' || typeof p.version !== 'string') loadErrors.push({ file: f, message: 'does not export one pack with a code and a version' });
    else loaded.push({ file: f, pack: JSON.parse(JSON.stringify(p)) });
  } catch (err) {
    loadErrors.push({ file: f, message: String(err && err.message ? err.message : err).split('\n')[0] });
  }
}
const all = loaded.map((l) => l.pack);

/** The version of a code a child stacks on: the active one that starts last, else the last one. */
function pick(code) {
  const list = all.filter((p) => p.code === code);
  const active = list.filter((p) => p.status === 'active').sort((a, b) => ((a.effective_from || '') < (b.effective_from || '') ? 1 : -1));
  return active[0] || list[list.length - 1] || null;
}

function wanted(code) {
  if (opts.codes.length === 0) return true;
  return opts.codes.some((c) => (c.endsWith('*') ? code.startsWith(c.slice(0, -1)) : code === c));
}

// ---- check and run
const report = { hooks: hooks, packs: [], loadErrors: loadErrors, set: [], ok: loadErrors.length === 0 };
const seen = {};
for (const it of loaded) {
  const p = it.pack;
  const key = p.code + ' ' + p.version;
  if (seen[key]) report.set.push({ level: 'error', message: 'two files ship ' + key + ' (' + seen[key] + ', ' + it.file + ')' });
  seen[key] = it.file;
  if (p.parent && !all.some((x) => x.code === p.parent)) report.set.push({ level: 'error', message: p.code + ' names the parent ' + p.parent + ', which no file ships' });
  if (it.file !== p.code + '.js' && !it.file.startsWith(p.code + '-')) report.set.push({ level: 'error', message: it.file + ' ships ' + p.code + ': name the file after the code' });
  if (!wanted(p.code)) continue;
  const t0 = process.hrtime.bigint();
  const problems = core.validate(p);
  const errors = problems.filter((x) => x.level === 'error');
  const warnings = problems.filter((x) => x.level === 'warning');
  const vec = core.runVectors(p, pick, deps);
  const ready = core.readiness(p, problems, vec);
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  // Active: ready. Draft: valid and no vector that ran fails.
  const ok = errors.length === 0 && vec.failed === 0 && (p.status !== 'active' || ready.ok);
  if (!ok) report.ok = false;
  report.packs.push({ file: it.file, code: p.code, version: p.version, status: p.status, level: p.level, ok: ok, ready: ready, errors: errors, warnings: warnings, unknowns: p.unknowns || [], vectors: vec, ms: Math.round(ms) });
}
if (report.set.some((x) => x.level === 'error')) report.ok = false;
if (report.packs.length === 0 && loadErrors.length === 0) {
  report.ok = false;
  report.set.push({ level: 'error', message: opts.codes.length ? 'no pack matches ' + opts.codes.join(', ') : 'no packs in ' + packsDir });
}

if (opts.json) {
  console.log(JSON.stringify(report, null, 2));
  process.exit(report.ok ? 0 : 1);
}

// ---- print
const out = [];
out.push('rule packs in ' + packsDir);
for (const e of loadErrors) out.push('LOAD FAIL ' + e.file + ': ' + e.message);
let vPass = 0;
let vTotal = 0;
let vWait = 0;
for (const r of report.packs) {
  vPass += r.vectors.passed;
  vTotal += r.vectors.total;
  vWait += r.vectors.waiting;
  const state = !r.ok ? 'FAIL ' : r.status === 'active' ? 'PASS ' : 'DRAFT';
  out.push(state + ' ' + r.code + ' ' + r.version + ' [' + r.status + ', ' + r.level + ']: vectors ' + r.vectors.passed + '/' + r.vectors.total + (r.vectors.waiting ? ', ' + r.vectors.waiting + ' waiting' : '') + (r.errors.length ? ', ' + r.errors.length + ' error' + (r.errors.length > 1 ? 's' : '') : '') + ' (' + r.ms + ' ms)');
  for (const e of r.errors) out.push('    error   ' + e.path + ': ' + e.message);
  if (opts.verbose) for (const w of r.warnings) out.push('    warning ' + w.path + ': ' + w.message);
  if (r.status === 'active' && !r.ready.ok) out.push('    not ready: ' + r.ready.reasons.join('; '));
  if (r.status === 'draft') {
    out.push('    draft, needs: ' + (r.ready.reasons.join('; ') || 'nothing (it can be activated)'));
    for (const u of r.unknowns) out.push('      unknown ' + u.key + ' (' + u.kind + '): ' + u.label);
  }
  for (const v of r.vectors.results) {
    if (v.status === 'pass' && !opts.verbose) continue;
    out.push('    vector "' + v.name + '" ' + v.status + (v.day ? ' (' + v.day + ')' : ''));
    for (const pr of v.problems || []) out.push('      ' + pr.what + (pr.field ? ' ' + pr.field : '') + (pr.message ? ': ' + pr.message : ': expected ' + pr.expected + ', got ' + pr.actual));
    if (opts.verbose && v.status === 'fail' && v.got) out.push('      got ' + JSON.stringify(v.got));
  }
}
for (const s of report.set) out.push((s.level === 'error' ? 'SET FAIL ' : 'set warning ') + s.message);
const active = report.packs.filter((r) => r.status === 'active');
const drafts = report.packs.filter((r) => r.status === 'draft');
out.push((report.ok ? 'OK' : 'FAILED') + ': ' + active.filter((r) => r.ok).length + '/' + active.length + ' active packs pass, ' + drafts.length + ' drafts, vectors ' + vPass + '/' + vTotal + ' pass' + (vWait ? ', ' + vWait + ' wait for values' : ''));
console.log(out.join('\n'));
process.exit(report.ok ? 0 : 1);
