/// <reference path="../pb_data/types.d.ts" />
/**
 * The operation catalog: every operation the screens, the devices and your
 * AI agent call.
 *
 * It is auto-discovered: every pb_hooks/cat_*.js file is plain data (a list
 * of operations, no PocketBase globals at top level), read here with
 * $os.readDir and by tools/gen.mjs with fs.readdirSync, which writes
 * routes.pb.js, tools/operations.catalog.json and the frontend's op map
 * from the same source. Fields (BUILD_SPEC 3.1):
 *
 *   name        'group.verb' (route METHOD /api/ops/group/verb)
 *   method      'GET' for reads, 'POST' for writes
 *   fn          'lib_x.fn', called as fn(ctx, params)
 *   perm        'public' | 'signed' | 'device' (a paired device only) | '<module>:<level>' | 'admin'
 *               (alternatives with '|'); modules: service, register, kitchen, menu, bookings,
 *               guests, reach, channels, stock, safety, team, money, reports, admin
 *   device      true: a paired device may call it too (the person switched in, or the device)
 *   approve     a manager approval rule (lib_approve.RULES); approve_in: 'handler' when the
 *               handler decides (value rules, or a rule that applies only sometimes)
 *   agent       'allow' (default) | 'propose' | 'deny'
 *   kind        for 'propose': menu | stock | purchasing | team | guests | reach | channels | bookings | packs
 *   effect      'read' | 'write' | 'confirm' (needs the member's approval PIN)
 *   destructive true for deletes
 *   desc        what it does, for your AI agent
 *   params      { name: { type, required, enum, desc, example, secret, nullable } }
 *               nullable: an empty value (or JSON null) reaches the handler as
 *               null, "clear it", instead of being dropped as not given
 *   files       multipart file fields
 *   diff, preview, guard, undo   for proposals and Activity (lib_proposals.js)
 *
 * Added here (tools/gen.mjs adds the same): `pin` on confirm ops, `confirm`
 * on deletions your AI agent may run, `why` on proposal ops,
 * `approver`, `approver_pin`, `reason` on approval ops, `full` on the
 * writes your AI agent may call (its answers are short unless it asks for
 * the whole record) and `result` on the ops that deliver a job's work
 * (jobs_*.js `deliver`): what the person who asked reads when the ask closes.
 */

const PIN_PARAM = { type: 'string', required: true, secret: true, desc: 'Your six-digit approval PIN (people only; your AI agent never has one).' };
const CONFIRM_PARAM = { type: 'boolean', desc: 'true once the person asked for this deletion (without it nothing is deleted).' };
const WHY_PARAM = { type: 'string', desc: 'Why, in a line or two, for the person who decides.' };
const FULL_PARAM = { type: 'boolean', desc: 'true answers the whole record. Without it your AI agent gets a short answer: the id, a summary, the key fields and notes.' };
const RESULT_PARAM = { type: 'string', desc: 'What the person who asked reads when this closes their ask (default: a summary the app writes from the record, e.g. cost and margin, totals, what is missing).' };
const APPROVER_PARAMS = {
  approver: { type: 'string', desc: 'The staff id of the manager who approves (after a needs_approval answer).' },
  approver_pin: { type: 'string', secret: true, desc: "The approving manager's PIN." },
  reason: { type: 'string', desc: 'The reason code the manager picked (approve.reasons).' },
};

/** The catalog files: cat_*.js in pb_hooks, sorted by name. */
function files() {
  const out = [];
  for (const f of $os.readDir(__hooks)) {
    const n = f.name();
    if (/^cat_[a-z0-9_]+\.js$/.test(n)) out.push(n.slice(0, -3));
  }
  out.sort();
  return out;
}

/** The ops that deliver a job's work (jobs_*.js `deliver`), from the job files (plain data). */
function deliverOps() {
  const out = [];
  for (const f of $os.readDir(__hooks)) {
    const n = f.name();
    if (!/^jobs_[a-z0-9_]+\.js$/.test(n)) continue;
    for (const j of require(`${__hooks}/${n}`)) for (const d of (j && j.deliver) || []) if (d && typeof d.op === 'string' && out.indexOf(d.op) < 0) out.push(d.op);
  }
  return out;
}

/** One operation with the kernel's added params (deliver: the delivering op names). */
function complete(op, deliver) {
  const params = Object.assign({}, op.params || {});
  const agent = op.agent || 'allow';
  const extra = {};
  if (op.effect === 'confirm' && params.pin === undefined) params.pin = PIN_PARAM;
  if (op.destructive && agent !== 'deny' && params.confirm === undefined) params.confirm = CONFIRM_PARAM;
  if (agent === 'propose' && params.why === undefined) params.why = WHY_PARAM;
  if (op.approve) for (const k of Object.keys(APPROVER_PARAMS)) if (params[k] === undefined) params[k] = APPROVER_PARAMS[k];
  if (op.effect === 'write' && agent !== 'deny' && params.full === undefined) {
    params.full = FULL_PARAM;
    extra.adds_full = true;
  }
  if (agent !== 'deny' && Array.isArray(deliver) && deliver.indexOf(op.name) >= 0 && params.result === undefined) {
    params.result = RESULT_PARAM;
    extra.adds_result = true;
  }
  return Object.assign({}, op, extra, { params: params, agent: agent });
}

// Speed: requiring every cat_*.js file costs a cold runtime about 300 ms,
// and PocketBase runs requests in a pool of runtimes. Boot (warm) stores the
// completed catalog in the app store, whole and one op per key; get() then
// parses only the op it needs.
const KEY_ALL = 'ro_catalog_v1';
const KEY_OP = 'ro_op_v1:';
const KEY_MODULES = 'ro_modules_v1';
// Catalog files of the kernel itself (cat_<these>_*.js); every other cat_<module>_*.js is a module.
const KERNEL_FILES = ['app', 'admin', 'inbox', 'outlets', 'staff', 'devices'];

let cache = null;
const ops = {};

function load() {
  const out = {};
  const deliver = deliverOps();
  for (const f of files()) {
    const list = require(`${__hooks}/${f}.js`);
    for (const op of list) out[op.name] = complete(op, deliver);
  }
  return out;
}

/** The shipped modules: a module ships when any cat_<module>_*.js is loaded. */
function loadModules() {
  const out = [];
  for (const f of files()) {
    const m = /^cat_([a-z0-9]+)_/.exec(f + '_');
    if (m && KERNEL_FILES.indexOf(m[1]) < 0 && out.indexOf(m[1]) < 0) out.push(m[1]);
  }
  return out;
}

/** Boot: the catalog into the app store (whole, and each op by name). */
function warm(app) {
  const u = require(`${__hooks}/lib_util.js`);
  u.sharedReset(app, KEY_ALL);
  u.sharedReset(app, KEY_MODULES);
  const out = load();
  const store = app.store();
  store.set(KEY_ALL, JSON.stringify(out));
  for (const name of Object.keys(out)) store.set(KEY_OP + name, JSON.stringify(out[name]));
  cache = out;
  return Object.keys(out).length;
}

function all() {
  if (cache === null) cache = require(`${__hooks}/lib_util.js`).shared(KEY_ALL, load);
  return cache;
}

function modules() {
  return require(`${__hooks}/lib_util.js`).shared(KEY_MODULES, loadModules);
}

function get(name) {
  let op = cache !== null ? cache[name] : ops[name];
  if (op === undefined) {
    let raw = null;
    try {
      raw = $app.store().get(KEY_OP + name);
    } catch {
      raw = null;
    }
    op = typeof raw === 'string' && raw !== '' ? JSON.parse(raw) : all()[name];
    if (op !== undefined) ops[name] = op;
  }
  if (op === undefined) throw require(`${__hooks}/lib_util.js`).fail(404, 'Unknown operation ' + name + '. Run app.guide to see them.', 'unknown_op');
  return op;
}

module.exports = { warm: warm, files: files, complete: complete, deliverOps: deliverOps, all: all, get: get, modules: modules, KERNEL_FILES: KERNEL_FILES, PIN_PARAM: PIN_PARAM, CONFIRM_PARAM: CONFIRM_PARAM, WHY_PARAM: WHY_PARAM, FULL_PARAM: FULL_PARAM, RESULT_PARAM: RESULT_PARAM, APPROVER_PARAMS: APPROVER_PARAMS };
