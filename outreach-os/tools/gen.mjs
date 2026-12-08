/**
 * Generate the operation surface from the catalog (pb/pb_hooks/cat_*.js,
 * auto-discovered: every cat_*.js file is a plain list of operations;
 * Venture OS tools/gen.mjs, trimmed: one user, no PINs, no proposals):
 *
 *   pb/pb_hooks/routes.pb.js         one routerAdd per operation
 *   tools/operations.catalog.json    the catalog's own operation listing (operations.json is generated from it by tools/agent-app-migrate)
 *   frontend/src/app/lib/ops.gen.ts  op names, methods and rules for the screens
 *
 * It checks the catalog on the way (SPEC 7.1): names, methods, effects,
 * agent rules, parameter types, desc length (400), no en or em dashes, that
 * every handler module loads in Node and exports its function, and that the
 * triggers (triggers_outreach.js), their recipes (guide_outreach.js) and the
 * cron jobs (cron_*.js) are well formed.
 *
 *   node tools/gen.mjs
 */
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const hooks = join(root, 'pb', 'pb_hooks');
const require = createRequire(import.meta.url);

const EFFECTS = ['read', 'write'];
const AGENT = [undefined, 'allow', 'deny'];
const OP_KEYS = ['name', 'method', 'fn', 'agent', 'where', 'effect', 'destructive', 'track', 'desc', 'params', 'files', 'bodyLimit'];
const CONFIRM_PARAM = { type: 'boolean', desc: 'true once the person asked for this deletion (without it nothing is deleted).' };
const FULL_PARAM = { type: 'boolean', desc: 'Your AI agent: true answers everything as stored (the default answer is compact: what jobs use, long text clipped).' };
const TRIGGER_KEYS = ['record', 'param', 'params', 'switch', 'label', 'task', 'cannot', 'description', 'fires', 'instruction'];
const DASH = /[\u2013\u2014]/;

const listFiles = (prefix) =>
  readdirSync(hooks)
    .filter((n) => new RegExp('^' + prefix + '_[a-z0-9_]+\\.js$').test(n))
    .sort();
const files = listFiles('cat');
const problems = [];
const ops = [];
const seen = new Map();
const modCache = new Map();

/** Load a module in Node (helpers are required inside function bodies, so loading is safe). */
function moduleExports(mod) {
  if (modCache.has(mod)) return modCache.get(mod);
  const p = join(hooks, `${mod}.js`);
  let out = null;
  if (existsSync(p)) {
    try {
      out = require(p);
    } catch (err) {
      problems.push(`${mod}.js does not load in Node (top-level PocketBase globals?): ${err.message}`);
      out = {};
    }
  }
  modCache.set(mod, out);
  return out;
}

function checkFn(where, field, ref) {
  if (!/^lib_[a-z0-9_]+\.[A-Za-z0-9_]+$/.test(ref ?? '')) {
    problems.push(`${where}: ${field} must be lib_x.fn`);
    return;
  }
  const [mod, name] = ref.split('.');
  const ex = moduleExports(mod);
  if (ex === null) problems.push(`${where}: module ${mod}.js missing`);
  else if (typeof ex[name] !== 'function') problems.push(`${where}: ${ref} is not an exported function`);
}

for (const f of files) {
  const list = require(join(hooks, f));
  if (!Array.isArray(list)) {
    problems.push(`${f}: must export a list of operations`);
    continue;
  }
  for (const op0 of list) {
    const op = Object.assign({}, op0);
    const name = op.name ?? '';
    for (const k of Object.keys(op)) if (!OP_KEYS.includes(k)) problems.push(`${name}: unknown field "${k}" (fields: ${OP_KEYS.join(', ')})`);
    if (!/^[a-z][a-z0-9-]*\.[a-z][a-z0-9-]*$/.test(name)) problems.push(`${f}: bad name "${name}" (group.verb, exactly one dot, [a-z0-9-])`);
    if (seen.has(name)) problems.push(`${name}: duplicate (in ${seen.get(name)} and ${f})`);
    seen.set(name, f);
    if (op.method !== 'GET' && op.method !== 'POST') problems.push(`${name}: method must be GET or POST`);
    if (!EFFECTS.includes(op.effect)) problems.push(`${name}: effect must be one of ${EFFECTS.join(', ')}`);
    if (op.effect === 'read' && op.method !== 'GET') problems.push(`${name}: read ops are GET`);
    if (op.effect !== 'read' && op.method === 'GET') problems.push(`${name}: writes are POST`);
    if (op.destructive && op.method === 'GET') problems.push(`${name}: destructive ops are POST`);
    if (op.track !== undefined && typeof op.track !== 'boolean') problems.push(`${name}: track is true or false`);
    if (op.track !== undefined && op.effect === 'read') problems.push(`${name}: track is for writes`);
    if (!AGENT.includes(op.agent)) problems.push(`${name}: agent must be allow or deny`);
    if (op.agent === 'deny' && (typeof op.where !== 'string' || op.where === '')) problems.push(`${name}: a people-only op says where a person does it (where)`);
    if (typeof op.desc !== 'string' || op.desc.length === 0) problems.push(`${name}: desc required`);
    else if (op.desc.length > 400) problems.push(`${name}: desc is ${op.desc.length} characters (at most 400)`);
    if (DASH.test(JSON.stringify(op))) problems.push(`${name}: no en or em dashes`);
    checkFn(name, 'fn', op.fn);
    for (const fld of op.files ?? []) if (typeof fld !== 'string') problems.push(`${name}: files are field names`);
    for (const [k, d] of Object.entries(op.params ?? {})) {
      if (!/^[a-z][a-z0-9_]*$/.test(k)) problems.push(`${name}.${k}: param names are lower case with _`);
      if (!['string', 'number', 'boolean'].includes(d.type)) problems.push(`${name}.${k}: type must be string, number or boolean`);
      if (typeof d.desc !== 'string') problems.push(`${name}.${k}: desc`);
      if (d.enum !== undefined && !Array.isArray(d.enum)) problems.push(`${name}.${k}: enum must be a list`);
    }
    const params = Object.assign({}, op.params ?? {});
    if (op.destructive && op.agent !== 'deny') {
      if (params.confirm !== undefined) problems.push(`${name}: "confirm" is reserved`);
      params.confirm = CONFIRM_PARAM;
    }
    if (op.effect === 'read' && op.agent !== 'deny' && params.full === undefined) params.full = FULL_PARAM;
    op.params = params;
    op.file = f;
    ops.push(op);
  }
}

/* ------------------------------------------------- triggers, recipes, cron */

let triggers = {};
try {
  triggers = require(join(hooks, 'triggers_outreach.js'));
} catch (err) {
  problems.push(`triggers_outreach.js does not load in Node: ${err.message}`);
}
for (const [name, t] of Object.entries(triggers)) {
  if (!/^[a-z][a-z0-9_]{2,40}$/.test(name)) problems.push(`triggers_outreach.js: trigger "${name}" must be snake_case`);
  for (const k of Object.keys(t)) if (!TRIGGER_KEYS.includes(k)) problems.push(`triggers_outreach.js: ${name} has an unknown key "${k}"`);
  for (const k of ['record', 'param', 'label', 'task', 'cannot', 'description', 'fires', 'instruction']) if (typeof t[k] !== 'string' || t[k] === '') problems.push(`triggers_outreach.js: ${name}.${k} is required`);
  for (const [k, spec] of Object.entries(t.params ?? {})) if (!['string', 'number', 'boolean'].includes(spec.type)) problems.push(`triggers_outreach.js: ${name}.params.${k} type is string, number or boolean`);
  if (t.switch !== '' && t.switch !== 'prepare_auto' && t.switch !== 'replies_auto') problems.push(`triggers_outreach.js: ${name}.switch is '', prepare_auto or replies_auto`);
}
if (DASH.test(JSON.stringify(triggers))) problems.push('triggers_outreach.js: no en or em dashes');

let guide = {};
try {
  guide = require(join(hooks, 'guide_outreach.js'));
} catch (err) {
  problems.push(`guide_outreach.js does not load in Node: ${err.message}`);
}
for (const [k, v] of Object.entries(guide)) {
  if (['section', 'conventions'].includes(k)) continue;
  if (triggers[k] === undefined) problems.push(`guide_outreach.js: recipe ${k} is no trigger's`);
  if (!Array.isArray(v) || v.length === 0 || v.some((s) => typeof s !== 'string' || s === '')) problems.push(`guide_outreach.js: recipe ${k} must be a non-empty list of strings`);
}
for (const name of Object.keys(triggers)) if (guide[name] === undefined) problems.push(`triggers_outreach.js: trigger ${name} has no recipe in guide_outreach.js`);
if (DASH.test(JSON.stringify(guide))) problems.push('guide_outreach.js: no en or em dashes');

for (const f of listFiles('cron')) {
  let list;
  try {
    list = require(join(hooks, f));
  } catch (err) {
    problems.push(`${f} does not load in Node: ${err.message}`);
    continue;
  }
  if (!Array.isArray(list)) {
    problems.push(`${f}: must export a list of { name, schedule, fn }`);
    continue;
  }
  for (const j of list) {
    if (typeof j.name !== 'string' || j.name === '') problems.push(`${f}: a job needs a name`);
    if (typeof j.schedule !== 'string' || j.schedule.trim().split(/\s+/).length !== 5) problems.push(`${f} ${j.name}: schedule has five fields`);
    checkFn(`${f} ${j.name}`, 'fn', j.fn);
  }
}

// No en or em dashes anywhere in the hooks the app owns.
for (const n of readdirSync(hooks)) {
  if (!n.endsWith('.js') || n.startsWith('_') || n === 'routes.pb.js') continue;
  const src = require('node:fs').readFileSync(join(hooks, n), 'utf8');
  if (DASH.test(src)) problems.push(`${n}: no en or em dashes (code, comments or copy)`);
}

if (problems.length > 0) {
  console.error(problems.join('\n'));
  console.error(`\n${problems.length} problem(s); nothing written.`);
  process.exit(1);
}

/* ---------------------------------------------------------------- write */

ops.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
const pathOf = (name) => '/api/ops/' + name.replace('.', '/');

const routeLines = [
  '/// <reference path="../pb_data/types.d.ts" />',
  '/**',
  ' * GENERATED by tools/gen.mjs from the catalog (cat_*.js). Do not edit.',
  ' *',
  ' * One route per operation; each runs through the dispatcher (lib_ops.js),',
  ' * which checks the caller, the agent rule and the parameters, runs the',
  ' * handler and answers JSON.',
  ' */',
  '',
];
for (const op of ops) {
  const limit = op.bodyLimit ? `, $apis.bodyLimit(${op.bodyLimit})` : '';
  routeLines.push(`routerAdd('${op.method}', '${pathOf(op.name)}', (e) => require(\`\${__hooks}/lib_ops.js\`).run(e, '${op.name}'), $apis.gzip()${limit});`);
}
writeFileSync(join(hooks, 'routes.pb.js'), routeLines.join('\n') + '\n');

const manifest = {
  opsVersion: 1,
  operations: [
    { name: 'health', description: 'Liveness check (PocketBase built-in).', system: true, params: {}, executor: { type: 'http', method: 'GET', path: '/api/health' } },
    { name: 'ops.list', description: 'Return this operations manifest.', system: true, params: {}, executor: { type: 'http', method: 'GET', path: '/api/_ops' } },
  ],
};
for (const op of ops) {
  // A people-only op shows no required params to your AI agent's CLI, so the call reaches the server and gets its 403 naming where a person does it.
  const mark = op.agent === 'deny' ? ' [People only.]' : '';
  let description = op.desc + mark;
  if (description.length > 500) description = description.slice(0, 497) + '...';
  const params = {};
  for (const [k, d] of Object.entries(op.params)) {
    const out = { type: d.type, description: d.desc };
    if (d.required && op.agent !== 'deny') out.required = true;
    if (d.enum) out.enum = d.enum;
    params[k] = out;
  }
  const entry = { name: op.name, description, params, executor: { type: 'http', method: op.method, path: pathOf(op.name) } };
  if (op.destructive) entry.destructive = true;
  manifest.operations.push(entry);
}
// operations.json is the Agent App Framework declaration now (module, typed
// params, destructive), produced from this catalog by the marketplace's
// tools/agent-app-migrate. The catalog's own listing goes beside this script.
writeFileSync(join(root, 'tools', 'operations.catalog.json'), JSON.stringify(manifest, null, 2) + '\n');

const tsDir = join(root, 'frontend', 'src', 'app', 'lib');
mkdirSync(tsDir, { recursive: true });
const tsLines = [
  '/* GENERATED by tools/gen.mjs from the catalog. Do not edit. */',
  '',
  'export const OPS = {',
  ...ops.map((op) => `  '${op.name}': { method: '${op.method}', effect: '${op.effect}', agent: '${op.agent ?? 'allow'}'${op.destructive ? ', destructive: true' : ''} },`),
  '} as const;',
  '',
  'export type OpName = keyof typeof OPS;',
  '',
];
writeFileSync(join(tsDir, 'ops.gen.ts'), tsLines.join('\n'));

const by = (eff) => ops.filter((o) => o.effect === eff).length;
console.log(`${ops.length} operations from ${files.length} catalog files (${by('read')} read, ${by('write')} write; ${ops.filter((o) => o.agent === 'deny').length} people only, ${ops.filter((o) => o.destructive).length} destructive); ${Object.keys(triggers).length} triggers`);
