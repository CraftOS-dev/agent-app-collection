/// <reference path="../pb_data/types.d.ts" />
/**
 * The operation catalog: every operation the screens and your AI agent call
 * (Venture OS lib_catalog, trimmed: one user, no PINs, no proposals).
 *
 * It is auto-discovered: every pb_hooks/cat_*.js file is plain data (a list
 * of operations, no PocketBase globals at top level), read here with
 * $os.readDir and by tools/gen.mjs with fs.readdirSync, which writes
 * routes.pb.js, operations.json and the frontend's op map from the same
 * source. Fields (SPEC 7.1):
 *
 *   name        'group.verb' (route METHOD /api/ops/group/verb)
 *   method      'GET' for reads, 'POST' for writes
 *   fn          'lib_x.fn', called as fn(ctx, params)
 *   agent       'allow' (default) | 'deny' (people only: refused for your AI agent)
 *   effect      'read' | 'write'
 *   destructive true for deletes
 *   track       false: the write is not run inside one transaction (ops that
 *               call the bridge, or fire a trigger that must survive a refusal)
 *   desc        what it does, for your AI agent (under 400 characters)
 *   params      { name: { type, required, enum, desc, example } }
 *   files       multipart file fields
 *
 * Added here (tools/gen.mjs adds the same): `confirm` on deletions your AI
 * agent may run, `full` on reads.
 */

const CONFIRM_PARAM = { type: 'boolean', desc: 'true once the person asked for this deletion (without it nothing is deleted).' };
const FULL_PARAM = { type: 'boolean', desc: 'Your AI agent: true answers every field as stored (long text unclipped).' };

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

/** One operation with the kernel's added params. */
function complete(op) {
  const params = Object.assign({}, op.params || {});
  if (op.destructive && op.agent !== 'deny' && params.confirm === undefined) params.confirm = CONFIRM_PARAM;
  if (op.effect === 'read' && op.agent !== 'deny' && params.full === undefined) params.full = FULL_PARAM;
  return Object.assign({}, op, { params: params, agent: op.agent || 'allow' });
}

// Requiring every cat_*.js file costs a cold runtime; PocketBase runs
// requests in a pool of runtimes. Boot (warm) stores the completed catalog in
// the app store, one op per key; get() then parses only the op it needs.
const KEY_OP = 'oo_op:';

let cache = null;
const ops = {};

function load() {
  const out = {};
  for (const f of files()) {
    const list = require(`${__hooks}/${f}.js`);
    for (const op of list) out[op.name] = complete(op);
  }
  return out;
}

/** Boot: each op into the app store by name. */
function warm(app) {
  const out = load();
  const store = app.store();
  for (const name of Object.keys(out)) store.set(KEY_OP + name, JSON.stringify(out[name]));
  store.set('oo_op_names', JSON.stringify(Object.keys(out)));
  cache = out;
  return Object.keys(out).length;
}

function all() {
  if (cache === null) cache = load();
  return cache;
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
  if (op === undefined) {
    const u = require(`${__hooks}/lib_util.js`);
    const near = u.nearest(String(name), Object.keys(all()));
    throw u.fail(404, 'Unknown operation ' + name + (near !== '' ? ' (did you mean ' + near + '?)' : '') + '. Run app.guide to see them.', 'unknown_op');
  }
  return op;
}

function has(name) {
  try {
    get(name);
    return true;
  } catch {
    return false;
  }
}

module.exports = { warm: warm, files: files, complete: complete, all: all, get: get, has: has, CONFIRM_PARAM: CONFIRM_PARAM, FULL_PARAM: FULL_PARAM };
