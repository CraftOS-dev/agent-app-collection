/**
 * Generate the operation surface from the catalog (pb/pb_hooks/cat_*.js,
 * auto-discovered: every cat_*.js file is a plain list of operations):
 *
 *   pb/pb_hooks/routes.pb.js         one routerAdd per operation
 *   tools/operations.catalog.json    the format-2 declarations tools/framework.mjs
 *                                    hands to tools/agent-app-migrate (operations.json
 *                                    of the framework app is generated from it)
 *   frontend/src/app/lib/ops.gen.ts  op names, methods and flags for the screens
 *
 * It checks the catalog on the way (BUILD_SPEC 3.1): names, methods, effects,
 * permissions (modules, levels, 'device'), the device flag, approval rules,
 * agent rules, proposal kinds, parameter types, descriptions without dashes,
 * and that every handler (and preview, guard, undo) loads and exports its
 * function.
 *
 * For your AI agent (operations.catalog.json):
 *   - a money param (`money: true`, major units such as "17.90") is declared
 *     as a number, so both 17.9 and "17.90" pass the framework's argument
 *     guard (the CLI sends numerals as numbers); the handler reads either;
 *   - every write it may call takes `full` (its answers are short otherwise)
 *     and every op that delivers a job (jobs_*.js `deliver`) takes `result`
 *     (lib_catalog.js adds the same at run time);
 *   - no collection is offered to the raw data plane
 *     (x-agent-hidden-collections lists every collection the migrations make):
 *     the framework's raw delete does not pass the app's write guards, so your
 *     AI agent reaches records through the operations only.
 *
 *   node tools/gen.mjs
 */
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const hooks = join(root, 'pb', 'pb_hooks');
const require = createRequire(import.meta.url);

const MODULES = ['service', 'register', 'kitchen', 'menu', 'bookings', 'guests', 'reach', 'channels', 'stock', 'safety', 'team', 'money', 'reports', 'admin'];
const LEVELS = ['view', 'edit', 'full'];
const EFFECTS = ['read', 'write', 'confirm'];
const AGENT = [undefined, 'allow', 'deny', 'propose'];
const KINDS = ['menu', 'stock', 'purchasing', 'team', 'guests', 'reach', 'channels', 'bookings', 'packs'];
const RULES = ['void_fired', 'discount_over', 'comp_over', 'refund', 'cash_move', 'reopen_check', 'no_sale', 'price_override', 'deposit_waive'];
const VALUE_RULES = ['discount_over', 'comp_over'];
const KNOWN = ['name', 'method', 'fn', 'perm', 'device', 'approve', 'approve_in', 'agent', 'kind', 'effect', 'destructive', 'desc', 'params', 'files', 'diff', 'preview', 'guard', 'undo', 'bodyLimit', 'what'];
/**
 * Every collection the migration chain makes: each migration's up function
 * runs against a stand-in app that records every new Collection({ name }).
 */
function collectionsOf(dir) {
  const names = new Set();
  const deep = () => {
    const fn = function () {
      return p;
    };
    const p = new Proxy(fn, {
      get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k === 'then' ? undefined : k === 'length' ? 0 : p),
      apply: () => p,
      construct: () => p,
    });
    return p;
  };
  class Collection {
    constructor(o) {
      if (o && typeof o.name === 'string') names.add(o.name);
      return deep();
    }
  }
  const stand = deep();
  const globals = { migrate: (up) => up(stand), Collection: Collection };
  const scope = new Proxy({}, { has: () => true, get: (t, k) => (k === Symbol.unscopables ? undefined : k in globals ? globals[k] : k in globalThis ? globalThis[k] : deep()) });
  for (const f of readdirSync(dir).filter((n) => /^\d+_.*\.js$/.test(n)).sort()) {
    new Function('__scope', 'with (__scope) {\n' + readFileSync(join(dir, f), 'utf8') + '\n}')(scope);
  }
  return [...names].sort();
}
// Collections the agent's raw data plane never lists: all of them. The framework's raw
// delete for an agent removes the record without the app's write guards (hooks.pb.js), so
// a listed collection could lose payments, sales, the audit trail or proposals to a raw
// delete. Your AI agent reads and writes through the operations only.
const HIDDEN = collectionsOf(join(root, 'pb', 'pb_migrations'));
if (HIDDEN.length < 10) throw new Error('found only ' + HIDDEN.length + ' collections in pb/pb_migrations');
const PARAM_KEYS = ['type', 'required', 'enum', 'desc', 'example', 'secret', 'money', 'nullable'];
const PIN_PARAM = { type: 'string', required: true, secret: true, desc: 'Your six-digit approval PIN (people only; your AI agent never has one).' };
const CONFIRM_PARAM = { type: 'boolean', desc: 'true once the person asked for this deletion (without it nothing is deleted).' };
const WHY_PARAM = { type: 'string', desc: 'Why, in a line or two, for the person who decides.' };
const APPROVER_PARAMS = {
  approver: { type: 'string', desc: 'The staff id of the manager who approves (after a needs_approval answer).' },
  approver_pin: { type: 'string', secret: true, desc: "The approving manager's PIN." },
  reason: { type: 'string', desc: 'The reason code the manager picked (approve.reasons).' },
};
const DASH = /[\u2013\u2014]/;
const { FULL_PARAM, RESULT_PARAM } = require(join(hooks, 'lib_catalog.js'));
// The ops that deliver a job's work (they take `result`).
const DELIVER = [];
for (const f of readdirSync(hooks).filter((n) => /^jobs_[a-z0-9_]+\.js$/.test(n))) {
  for (const j of require(join(hooks, f))) for (const d of (j && j.deliver) || []) if (d && typeof d.op === 'string' && !DELIVER.includes(d.op)) DELIVER.push(d.op);
}

const files = readdirSync(hooks)
  .filter((n) => /^cat_[a-z0-9_]+\.js$/.test(n))
  .sort();
const problems = [];
const ops = [];
const seen = new Map();
const modCache = new Map();

/** Load a handler module in Node (helpers are required inside function bodies, so loading is safe). */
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

function checkFn(opName, field, ref) {
  if (!/^lib_[a-z0-9_]+\.[A-Za-z0-9_]+$/.test(ref ?? '')) {
    problems.push(`${opName}: ${field} must be lib_x.fn`);
    return;
  }
  const [mod, name] = ref.split('.');
  const ex = moduleExports(mod);
  if (ex === null) problems.push(`${opName}: module ${mod}.js missing`);
  else if (typeof ex[name] !== 'function') problems.push(`${opName}: ${ref} is not an exported function`);
}

function checkPerm(op) {
  const perm = op.perm;
  if (typeof perm !== 'string' || perm === '') return problems.push(`${op.name}: perm is required (public, signed, device, <module>:<level>, admin)`);
  for (const alt of perm.split('|')) {
    if (['public', 'signed', 'device', 'admin'].includes(alt)) {
      if (alt === 'device' && perm !== 'device') problems.push(`${op.name}: 'device' is a perm on its own (use device: true to let devices call a member op)`);
      continue;
    }
    const [m, l] = alt.split(':');
    if (!MODULES.includes(m) || !LEVELS.includes(l)) problems.push(`${op.name}: bad perm "${alt}" (modules ${MODULES.join(', ')}; levels ${LEVELS.join(', ')})`);
  }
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
    if (!/^[a-z][a-z0-9-]*\.[a-z][a-z0-9-]*$/.test(name)) problems.push(`${f}: bad name "${name}" (group.verb, exactly one dot, [a-z0-9-])`);
    if (seen.has(name)) problems.push(`${name}: duplicate (in ${seen.get(name)} and ${f})`);
    seen.set(name, f);
    for (const k of Object.keys(op)) if (!KNOWN.includes(k)) problems.push(`${name}: unknown field "${k}"`);
    if (op.method !== 'GET' && op.method !== 'POST') problems.push(`${name}: method must be GET or POST`);
    if (!EFFECTS.includes(op.effect)) problems.push(`${name}: effect must be one of ${EFFECTS.join(', ')}`);
    if (op.effect === 'read' && op.method !== 'GET') problems.push(`${name}: read ops are GET`);
    if (op.effect !== 'read' && op.method === 'GET') problems.push(`${name}: writes are POST`);
    if (op.destructive && op.method === 'GET') problems.push(`${name}: destructive ops are POST`);
    if (!AGENT.includes(op.agent)) problems.push(`${name}: agent must be allow, deny or propose`);
    if (op.effect === 'confirm' && op.agent !== 'deny') problems.push(`${name}: confirm ops are agent: 'deny'`);
    if (op.perm === 'device' && op.agent !== 'deny') problems.push(`${name}: device-only ops are agent: 'deny'`);
    if (op.device !== undefined && op.device !== true) problems.push(`${name}: device is true or absent`);
    if (op.device === true && op.perm === 'device') problems.push(`${name}: device: true is for member ops a device may call; perm 'device' already means devices only`);
    if (op.device === true && op.effect === 'confirm') problems.push(`${name}: a device has no member approval PIN; confirm ops are not device ops`);
    if (op.approve !== undefined) {
      if (!RULES.includes(op.approve)) problems.push(`${name}: approve must be one of ${RULES.join(', ')}`);
      if (op.agent !== 'deny') problems.push(`${name}: approval ops move money or undo sales: agent: 'deny'`);
      if (op.method !== 'POST') problems.push(`${name}: approval ops are POST`);
      if (VALUE_RULES.includes(op.approve) && op.approve_in !== 'handler') problems.push(`${name}: ${op.approve} depends on an amount: set approve_in: 'handler' and call lib_approve.need(ctx, {...}) in the handler`);
      for (const k of Object.keys(APPROVER_PARAMS)) if ((op.params ?? {})[k] !== undefined) problems.push(`${name}: "${k}" is added for approval ops`);
    }
    if (op.approve_in !== undefined && (op.approve === undefined || op.approve_in !== 'handler')) problems.push(`${name}: approve_in is 'handler', with approve`);
    if (op.agent === 'propose' && !KINDS.includes(op.kind)) problems.push(`${name}: propose ops need kind (${KINDS.join(', ')})`);
    if (op.agent === 'propose' && op.effect !== 'write') problems.push(`${name}: propose ops are writes`);
    if (op.agent === 'propose' && op.destructive) problems.push(`${name}: a deletion is not a proposal; make it agent: 'deny' or 'allow'`);
    if (op.kind !== undefined && op.agent !== 'propose') problems.push(`${name}: kind is only for propose ops`);
    if (typeof op.desc !== 'string' || op.desc.length === 0) problems.push(`${name}: desc required`);
    else if (op.desc.length > 400) problems.push(`${name}: desc is ${op.desc.length} characters (at most 400)`);
    if (DASH.test(JSON.stringify(op))) problems.push(`${name}: no en or em dashes`);
    checkPerm(op);
    checkFn(name, 'fn', op.fn);
    if (op.preview !== undefined) {
      if (op.agent !== 'propose') problems.push(`${name}: preview is only for propose ops`);
      checkFn(name, 'preview', op.preview);
    }
    if (op.guard !== undefined) {
      if (op.agent !== 'propose') problems.push(`${name}: guard is only for propose ops`);
      checkFn(name, 'guard', op.guard);
    }
    if (op.undo !== undefined) {
      if (op.effect === 'read') problems.push(`${name}: undo is for writes`);
      checkFn(name, 'undo', op.undo);
    }
    if (op.diff !== undefined) {
      if (typeof op.diff.collection !== 'string' || typeof op.diff.id !== 'string' || typeof op.diff.fields !== 'object') problems.push(`${name}: diff needs collection, id and fields`);
      else if (!(op.diff.id in (op.params ?? {}))) problems.push(`${name}: diff.id must name a param`);
    }
    for (const fld of op.files ?? []) if (typeof fld !== 'string') problems.push(`${name}: files are field names`);
    for (const [k, d] of Object.entries(op.params ?? {})) {
      if (!/^[a-z][a-z0-9_]*$/.test(k)) problems.push(`${name}.${k}: param names are lower case with _`);
      if (!['string', 'number', 'boolean'].includes(d.type)) problems.push(`${name}.${k}: type must be string, number or boolean`);
      if (typeof d.desc !== 'string') problems.push(`${name}.${k}: desc`);
      if (d.enum !== undefined && !Array.isArray(d.enum)) problems.push(`${name}.${k}: enum must be a list`);
      for (const pk of Object.keys(d)) if (!PARAM_KEYS.includes(pk)) problems.push(`${name}.${k}: unknown param field "${pk}"`);
      if (d.money !== undefined && (d.money !== true || d.type !== 'string')) problems.push(`${name}.${k}: money is true on a string param (major units)`);
      // A JSON param your AI agent may send says its shape and gives an example (it cannot guess them).
      if (op.agent !== 'deny' && d.type === 'string' && typeof d.desc === 'string' && /\bJSON\b/.test(d.desc) && d.example === undefined && !/e\.g\. *[[{'"]/.test(d.desc) && !/[[{]\s*"/.test(d.desc)) problems.push(`${name}.${k}: a JSON param gives its shape and an example ("e.g. [...]" or "e.g. {...}" in desc, or example)`);
    }
    const params = Object.assign({}, op.params ?? {});
    if (op.effect === 'confirm') {
      if (params.pin !== undefined) problems.push(`${name}: "pin" is added for confirm ops`);
      params.pin = PIN_PARAM;
    }
    if (op.destructive && op.agent !== 'deny') {
      if (params.confirm !== undefined) problems.push(`${name}: "confirm" is reserved`);
      params.confirm = CONFIRM_PARAM;
    }
    if (op.agent === 'propose') {
      if (params.why !== undefined) problems.push(`${name}: "why" is reserved`);
      params.why = WHY_PARAM;
    }
    if (op.approve !== undefined) Object.assign(params, APPROVER_PARAMS);
    if (op.effect === 'write' && op.agent !== 'deny' && params.full === undefined) params.full = FULL_PARAM;
    if (op.agent !== 'deny' && DELIVER.includes(name) && params.result === undefined) params.result = RESULT_PARAM;
    op.params = params;
    op.file = f;
    ops.push(op);
  }
}

if (problems.length > 0) {
  console.error(problems.join('\n'));
  console.error(`\n${problems.length} problem(s); nothing written.`);
  process.exit(1);
}

ops.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
const pathOf = (name) => '/api/ops/' + name.replace('.', '/');

const routeLines = [
  '/// <reference path="../pb_data/types.d.ts" />',
  '/**',
  ' * GENERATED by tools/gen.mjs from the catalog (cat_*.js). Do not edit.',
  ' *',
  ' * One route per operation; each runs through the dispatcher (lib_ops.js),',
  ' * which checks the caller (member, device or your AI agent), the permission,',
  ' * the parameters, the PIN and manager approvals, runs the handler (or stores',
  ' * a proposal for your AI agent) and answers JSON.',
  ' */',
  '',
];
for (const op of ops) {
  const limit = op.bodyLimit ? `, $apis.bodyLimit(${op.bodyLimit})` : '';
  // Go middlewares only (a JS one would hold a pooled runtime): answers gzip-compressed.
  routeLines.push(`routerAdd('${op.method}', '${pathOf(op.name)}', (e) => require(\`\${__hooks}/lib_ops.js\`).run(e, '${op.name}'), $apis.gzip()${limit});`);
}
writeFileSync(join(hooks, 'routes.pb.js'), routeLines.join('\n') + '\n');

const manifest = {
  opsVersion: 1,
  'x-agent-hidden-collections': HIDDEN,
  operations: [
    { name: 'health', description: 'Liveness check (PocketBase built-in).', system: true, params: {}, executor: { type: 'http', method: 'GET', path: '/api/health' } },
    { name: 'ops.list', description: 'Return this operations manifest.', system: true, params: {}, executor: { type: 'http', method: 'GET', path: '/api/_ops' } },
  ],
};
for (const op of ops) {
  // A people-only op shows no PIN param and no required params, so a call reaches the server and gets its 403 with the hand-off.
  const mark = op.agent === 'deny' ? ' [People only: hand it over with inbox.route.]' : op.agent === 'propose' ? ' [Proposal (' + op.kind + ').]' : '';
  let description = op.desc + mark;
  if (description.length > 500) description = description.slice(0, 497) + '...';
  const params = {};
  for (const [k, d] of Object.entries(op.params)) {
    if (op.agent === 'deny' && (k === 'pin' || k === 'approver_pin')) continue;
    // Money: a number to the framework's guard (17.9 and "17.90" both pass); the handler reads either.
    const out = { type: d.money ? 'number' : d.type, description: d.desc };
    if (d.required && op.agent !== 'deny') out.required = true;
    if (d.enum) out.enum = d.enum;
    params[k] = out;
  }
  const entry = { name: op.name, description, params, executor: { type: 'http', method: op.method, path: pathOf(op.name) } };
  if (op.destructive) entry.destructive = true;
  manifest.operations.push(entry);
}
const unknownDeliver = DELIVER.filter((n) => !seen.has(n));
if (unknownDeliver.length > 0) {
  console.error('jobs_*.js deliver names ops that do not exist: ' + unknownDeliver.join(', '));
  process.exit(1);
}
writeFileSync(join(root, 'tools', 'operations.catalog.json'), JSON.stringify(manifest, null, 2) + '\n');

const tsDir = join(root, 'frontend', 'src', 'app', 'lib');
mkdirSync(tsDir, { recursive: true });
const flag = (op) => [op.device ? ', device: true' : '', op.approve ? `, approve: '${op.approve}'` : '', op.destructive ? ', destructive: true' : ''].join('');
const tsLines = [
  '/* GENERATED by tools/gen.mjs from the catalog. Do not edit. */',
  '',
  'export const OPS = {',
  ...ops.map((op) => `  '${op.name}': { method: '${op.method}', effect: '${op.effect}', perm: '${op.perm}', agent: '${op.agent ?? 'allow'}'${flag(op)} },`),
  '} as const;',
  '',
  'export type OpName = keyof typeof OPS;',
  '',
  '/** Ops that need the member approval PIN (send it as the `pin` param). */',
  'export const PIN_OPS: ReadonlySet<OpName> = new Set<OpName>([' + ops.filter((o) => o.effect === 'confirm').map((o) => `'${o.name}'`).join(', ') + ']);',
  '',
  '/** Ops a paired device may call (perm device, or device: true). */',
  'export const DEVICE_OPS: ReadonlySet<OpName> = new Set<OpName>([' + ops.filter((o) => o.perm === 'device' || o.device === true).map((o) => `'${o.name}'`).join(', ') + ']);',
  '',
  '/** Ops that may answer 409 needs_approval: repeat them with approver, approver_pin and reason. */',
  'export const APPROVE_OPS: ReadonlySet<OpName> = new Set<OpName>([' + ops.filter((o) => o.approve !== undefined).map((o) => `'${o.name}'`).join(', ') + ']);',
  '',
];
writeFileSync(join(tsDir, 'ops.gen.ts'), tsLines.join('\n'));

const by = (eff) => ops.filter((o) => o.effect === eff).length;
console.log(`${ops.length} operations from ${files.length} catalog files (${by('read')} read, ${by('write')} write, ${by('confirm')} confirm; ${ops.filter((o) => o.agent === 'deny').length} people only, ${ops.filter((o) => o.agent === 'propose').length} proposed, ${ops.filter((o) => o.device || o.perm === 'device').length} on devices, ${ops.filter((o) => o.approve).length} with approvals, ${ops.filter((o) => o.destructive).length} destructive)`);
