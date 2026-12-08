/// <reference path="../pb_data/types.d.ts" />
/**
 * The dispatcher every operation route goes through (routes.pb.js), as
 * Venture OS lib_ops, for one user with no sign-in:
 *
 *   1. look the operation up in the catalog,
 *   2. work out who is calling: your AI agent (X-A2App-Token against
 *      APP/.agent-token) or you (the app's own screens; the platform's
 *      caller check admits only the page's session or the token); an op
 *      marked agent: 'deny' called by your AI agent is refused with
 *      agent_not_permitted before any param check,
 *   3. read the parameters against the declaration (a wrong enum value is
 *      refused naming the allowed values),
 *   4. run the handler; a write runs inside ONE transaction (unless the op
 *      says `track: false`), so the op is atomic,
 *   5. write an audit row for every write (unless the handler wrote its own),
 *   6. answer JSON ({status, message, code, data} on errors), tell open
 *      screens what changed (lib_bus) and set Server-Timing.
 */

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}

/** The request's parameters (query and body). */
function rawParams(e) {
  const info = e.requestInfo();
  const raw = {};
  const query = info.query || {};
  for (const k of Object.keys(query)) raw[k] = query[k];
  const body = info.body || {};
  for (const k of Object.keys(body)) raw[k] = body[k];
  let multipart = false;
  try {
    multipart = String(e.request.header.get('Content-Type') || '').indexOf('multipart/form-data') >= 0;
  } catch {
    multipart = false;
  }
  return { raw: raw, multipart: multipart };
}

/** Validate a params object against the declaration. */
function check(raw, spec, multipart) {
  const u = L('lib_util');
  const decl = spec.params || {};
  const files = spec.files || [];
  const out = {};
  for (const k of Object.keys(raw)) {
    if (files.indexOf(k) >= 0) continue;
    if (decl[k] === undefined) {
      const names = Object.keys(decl);
      const near = u.nearest(k, names);
      throw u.fail(400, 'Unknown parameter "' + k + '" for ' + spec.name + (near !== '' ? ' (did you mean ' + near + '?)' : '') + '. It takes: ' + (names.length > 0 ? names.join(', ') : 'no parameters') + '.', 'unknown_param', { param: k });
    }
  }
  for (const k of Object.keys(decl)) {
    const d = decl[k];
    let v = raw[k];
    if (multipart && Array.isArray(v) && v.length === 1) v = v[0];
    if (v === undefined || v === null || v === '') {
      if (d.required) throw u.fail(400, k + ' is required' + (d.example ? ', e.g. --' + k + ' ' + d.example : '') + '.', 'missing_param', { param: k });
      if (v === '' && d.type === 'string') out[k] = '';
      continue;
    }
    if (d.type === 'boolean') {
      const s = typeof v === 'string' ? v.trim().toLowerCase() : v;
      if (s === true || s === 'true' || s === '1' || s === 'yes') v = true;
      else if (s === false || s === 'false' || s === '0' || s === 'no') v = false;
      else throw u.fail(400, k + ' must be true or false.', 'invalid_param', { param: k });
    } else if (d.type === 'number') {
      const n = typeof v === 'number' ? v : Number(String(v).trim());
      if (!Number.isFinite(n)) throw u.fail(400, k + ' must be a number.', 'invalid_param', { param: k });
      v = n;
    } else if (typeof v !== 'string' && typeof v !== 'number' && typeof v !== 'boolean') {
      // Lists and objects arrive from the screens as real JSON; handlers read them with u.list / u.obj.
      out[k] = v;
      continue;
    } else {
      v = String(v);
    }
    if (d.enum && d.enum.indexOf(String(v)) < 0) throw u.fail(400, k + ' must be one of: ' + d.enum.join(', ') + '.', 'invalid_param', { param: k });
    out[k] = v;
  }
  return out;
}

/* ------------------------------------------------ answers for your AI agent */

const CLIP = 600;
/** Reads whose long text your AI agent asked for in full: never clipped. */
const WHOLE_VERBS = ['get', 'guide', 'status', 'home'];

/** The get op that reads one row of a list op in full, with its id param: { op, param } or null. */
function getOpFor(name) {
  const group = name.split('.')[0];
  const cat = L('lib_catalog');
  if (!cat.has(group + '.get')) return null;
  const g = cat.get(group + '.get');
  const req = Object.keys(g.params || {}).filter((k) => g.params[k].required);
  return req.length === 1 ? { op: g.name, param: req[0] } : null;
}

/** In list answers, a text over 600 characters is clipped with a marker naming the op that reads it in full (--full true answers everything). */
function forAgent(spec, body, full) {
  if (full || body === null || typeof body !== 'object') return body;
  const verb = spec.name.split('.')[1] || '';
  const clip = spec.effect === 'read' && WHOLE_VERBS.indexOf(verb) < 0;
  if (!clip) return body;
  const getOp = getOpFor(spec.name);
  let clipped = 0;
  const walk = (v, rowId, depth) => {
    if (depth > 12) return v;
    if (typeof v === 'string') {
      if (v.length <= CLIP) return v;
      clipped++;
      return v.slice(0, CLIP) + ' [clipped ' + (v.length - CLIP) + ' more characters: ' + (getOp && rowId ? getOp.op + ' --' + getOp.param + ' ' + rowId : 'add --full true') + ']';
    }
    if (Array.isArray(v)) return v.map((x) => walk(x, x && typeof x === 'object' && typeof x.id === 'string' && depth <= 2 ? x.id : rowId, depth + 1));
    if (v === null || typeof v !== 'object') return v;
    const o = {};
    for (const k of Object.keys(v)) o[k] = walk(v[k], rowId, depth + 1);
    return o;
  };
  const out = walk(body, '', 0);
  if (clipped > 0 && !Array.isArray(out)) out._clipped = clipped + ' long text' + (clipped === 1 ? ' was' : 's were') + ' clipped at ' + CLIP + ' characters; each marker names the op that reads it in full (or add --full true).';
  return out;
}

function handler(spec) {
  const parts = spec.fn.split('.');
  const fn = L(parts[0])[parts[1]];
  if (typeof fn !== 'function') throw new Error('handler ' + spec.fn + ' is missing');
  return fn;
}

/** The params as the audit trail keeps them: long text clipped. */
function scrub(params) {
  const out = {};
  for (const k of Object.keys(params || {})) {
    let v = params[k];
    if (typeof v === 'string' && v.length > 300) v = v.slice(0, 300) + '...';
    else if (v !== null && typeof v === 'object') {
      const s = JSON.stringify(v);
      v = s.length > 600 ? s.slice(0, 600) + '...' : v;
    }
    out[k] = v;
  }
  return out;
}

/* ------------------------------------------------------------- callers */

function header(e, name) {
  try {
    return String(e.request.header.get(name) || '');
  } catch {
    return '';
  }
}

/** True when the caller presents the app's agent token (constant-time compare). */
function isAgent(e) {
  const presented = header(e, 'X-A2App-Token').trim();
  if (presented === '') return false;
  let tok = '';
  try {
    tok = toString($os.readFile($filepath.join(__hooks, '..', '..', '.agent-token'))).trim();
  } catch {
    return false;
  }
  return tok !== '' && $security.equal(presented, tok);
}

/** A caller context: { e, app, op, spec, actor: 'you'|'agent'|'app', isAgent, audited, auditInfo }. */
function blank(app, e, actor) {
  return { e: e, app: app, op: '', spec: null, actor: actor, isAgent: actor === 'agent', audited: false, auditInfo: null };
}

/** The context of the app itself (cron), and your AI agent outside a request (tests). */
function appCtx(app) {
  return blank(app, null, 'app');
}

function agentDenied(spec) {
  return L('lib_util').fail(403, 'Your AI agent cannot run ' + spec.name + ': a person does this in Outreach OS (' + (spec.where || 'the app') + '). Tell the person what to do there.', 'agent_not_permitted', { op: spec.name, where: spec.where || '' });
}

function auditWrite(ctx, spec, params) {
  if (spec.effect === 'read' || ctx.audited) return;
  const a = ctx.auditInfo || {};
  L('lib_audit').write(ctx, { op: spec.name, collection: a.collection || '', record: a.record || '', summary: a.summary || spec.name, data: { params: scrub(params) } });
}

/** Run the handler: a write (not `track: false`) runs inside one transaction. */
function execute(ctx, spec, params) {
  if (spec.effect === 'read' || spec.track === false) {
    const out = handler(spec)(ctx, params);
    auditWrite(ctx, spec, params);
    return out;
  }
  let out;
  ctx.app.runInTransaction((tx) => {
    const c = Object.assign({}, ctx, { app: tx, audited: false, auditInfo: null });
    out = handler(spec)(c, params);
    auditWrite(c, spec, params);
  });
  return out;
}

/** Run an operation for an HTTP request. */
function run(e, name) {
  const started = Date.now();
  const u = L('lib_util');
  let status = 200;
  let body;
  let ctx = null;
  try {
    const spec = L('lib_catalog').get(name);
    ctx = blank(e.app, e, isAgent(e) ? 'agent' : 'you');
    ctx.op = spec.name;
    ctx.spec = spec;
    if (ctx.isAgent && spec.agent === 'deny') throw agentDenied(spec);
    const read = rawParams(e);
    const params = check(read.raw, spec, read.multipart);
    const full = params.full === true;
    delete params.full;
    ctx.full = full;
    if (spec.destructive && spec.params.confirm !== undefined) {
      const confirmed = params.confirm === true;
      delete params.confirm;
      if (ctx.isAgent && !confirmed) {
        throw u.fail(409, 'Nothing was deleted. ' + spec.name + ' would: ' + String(spec.desc || '').split('. ')[0].replace(/\.$/, '') + '. If the person asked for this, run it again with --confirm true.', 'confirm_required', { op: spec.name });
      }
    }
    body = execute(ctx, spec, params);
    if (body === undefined || body === null) body = { ok: true };
    if (ctx.isAgent) body = forAgent(spec, full ? body : L('lib_compact').shape(spec.name, body), full);
  } catch (err) {
    status = u.statusOf(err);
    if (status >= 500) console.error('[oo] ' + name + ' failed:', err);
    let message = String((err && err.message) || err);
    if (status >= 500) message = message.indexOf('UNIQUE constraint failed') >= 0 ? 'That would duplicate an existing record.' : 'Something went wrong on the server; it has been logged. Try again.';
    body = {
      status: status,
      message: message,
      code: (err && err.code) || (status === 409 ? 'conflict' : status >= 500 ? 'error' : 'invalid'),
      data: (err && err.extra) || {},
    };
  }
  L('lib_bus').flush(e.app);
  try {
    e.response.header().set('Server-Timing', 'op;dur=' + (Date.now() - started));
  } catch {
    /* headers are a courtesy */
  }
  // Your AI agent reads the answer as text: plain JSON, without the HTML escaping of < > & that e.json adds.
  if (ctx !== null && ctx.isAgent) return e.blob(status, 'application/json; charset=utf-8', JSON.stringify(body));
  return e.json(status, body);
}

const BATCH_MAX = 12;

/**
 * app.batch: several reads in ONE request (a page's first load). Each call
 * is checked as on its own (catalog, agent rule, params) and answers
 * { op, status, data } or { op, status, message, code, data }; one failing
 * call does not stop the others. Only reads.
 */
function batch(ctx, p) {
  const u = L('lib_util');
  const calls = u.list(p, 'calls');
  if (calls === undefined || calls.length === 0) throw u.fail(400, 'calls is a JSON list, e.g. [{"op":"app.home","params":{}}]', 'missing_param', { param: 'calls' });
  if (calls.length > BATCH_MAX) throw u.fail(400, 'At most ' + BATCH_MAX + ' calls in one batch.', 'invalid_param', { param: 'calls' });
  const results = calls.map((c) => {
    const opName = c && typeof c.op === 'string' ? c.op : '';
    try {
      const spec = L('lib_catalog').get(opName);
      if (spec.effect !== 'read' || spec.name === 'app.batch') throw u.fail(400, 'Only reads go in a batch (' + spec.name + ' is not one).', 'invalid_param', { op: spec.name });
      if (ctx.isAgent && spec.agent === 'deny') throw agentDenied(spec);
      const sub = Object.assign({}, ctx, { op: spec.name, spec: spec, audited: false, auditInfo: null });
      const params = check(c.params && typeof c.params === 'object' && !Array.isArray(c.params) ? c.params : {}, spec, false);
      const full = params.full === true;
      delete params.full;
      sub.full = full;
      const out = handler(spec)(sub, params);
      const data = out === undefined || out === null ? { ok: true } : out;
      return { op: spec.name, status: 200, data: ctx.isAgent ? forAgent(spec, full ? data : L('lib_compact').shape(spec.name, data), full) : data };
    } catch (err) {
      const status = u.statusOf(err);
      if (status >= 500) console.error('[oo] batch ' + opName + ' failed:', err);
      return { op: opName, status: status, message: status >= 500 ? 'Something went wrong on the server; it has been logged.' : String((err && err.message) || err), code: (err && err.code) || (status >= 500 ? 'error' : 'invalid'), data: (err && err.extra) || {} };
    }
  });
  return { results: results };
}

module.exports = { run: run, batch: batch, execute: execute, check: check, handler: handler, forAgent: forAgent, isAgent: isAgent, blank: blank, appCtx: appCtx, scrub: scrub };
