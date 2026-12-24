/// <reference path="../pb_data/types.d.ts" />
/**
 * The dispatcher every operation route goes through (routes.pb.js):
 *
 *   1. look the operation up in the catalog,
 *   2. work out who is calling (a member by token, a paired device and the
 *      person switched in on it, your AI agent by its credential, or nobody)
 *      and check the declared permission (lib_auth.context),
 *   3. read the parameters against the declaration (an empty value drops a
 *      param, except a `nullable: true` one: there it arrives as null, which
 *      the handler reads as "clear this value"),
 *   4. for `effect: 'confirm'`, check the member's approval PIN,
 *   5. for `approve: '<rule>'`, check the approving manager's PIN now
 *      (outside any transaction, so wrong tries count) and, for a flag rule,
 *      whether the action needs them (409 needs_approval) before anything runs,
 *   6. for your AI agent on a `propose` op, store a proposal unless the owner
 *      set that kind to automatic and the change is within the op's guard,
 *   7. run the handler,
 *   8. keep the one-time approval and write an audit row for every write
 *      (unless the handler wrote its own), naming the approver and reason,
 *   9. for your AI agent: close the asks its write delivered (with the
 *      `result` it gave, or a summary the job composes), add the `notes`
 *      handlers left (what the server changed, ignored or filled in) and
 *      shorten a long write answer to its id, summary and key fields unless
 *      it asked for `full`,
 *  10. answer JSON ({status, message, code, data} on errors), tell open
 *      screens which collections changed (lib_bus) and set Server-Timing.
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

/** The params of an op in one line for an error: "--a (required), --b". */
function usage(spec) {
  const decl = spec.params || {};
  const names = Object.keys(decl).filter((k) => !decl[k].secret && ['full', 'result', 'confirm'].indexOf(k) < 0);
  if (names.length === 0) return spec.name + ' takes no parameters.';
  return spec.name + ' takes ' + names.map((k) => '--' + k + (decl[k].required ? ' (required)' : '')).join(', ') + '. app.guide --topic ' + spec.name + ' explains each.';
}

/** Validate a params object against the declaration (also used for stored proposals). */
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
      throw u.fail(400, 'Unknown parameter "' + k + '" for ' + spec.name + (near !== '' ? ' (did you mean ' + near + '?)' : '') + '. ' + usage(spec), 'unknown_param', { param: k });
    }
  }
  for (const k of Object.keys(decl)) {
    const d = decl[k];
    let v = raw[k];
    if (multipart && Array.isArray(v) && v.length === 1) v = v[0];
    // A nullable param sent empty (or JSON null) clears the value: the handler gets null.
    if (d.nullable === true && Object.prototype.hasOwnProperty.call(raw, k) && (v === null || (typeof v === 'string' && v.trim() === ''))) {
      out[k] = null;
      continue;
    }
    if (v === '' && d.type === 'string') {
      if (d.required) throw u.fail(400, k + ' is required' + (d.example ? ', e.g. --' + k + ' ' + d.example : '') + '. ' + usage(spec), 'missing_param', { param: k });
      out[k] = '';
      continue;
    }
    if (v === undefined || v === null || v === '') {
      if (d.required) throw u.fail(400, k + ' is required' + (d.example ? ', e.g. --' + k + ' ' + d.example : '') + '. ' + usage(spec), 'missing_param', { param: k });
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

function handler(spec) {
  const parts = spec.fn.split('.');
  const fn = L(parts[0])[parts[1]];
  if (typeof fn !== 'function') throw new Error('handler ' + spec.fn + ' is missing');
  return fn;
}

function callRef(ref, a, b, c) {
  const i = ref.lastIndexOf('.');
  return L(ref.slice(0, i))[ref.slice(i + 1)](a, b, c);
}

/** The params as the audit trail keeps them: secret params and files left out, long text clipped. */
function scrub(spec, params) {
  const decl = spec.params || {};
  const out = {};
  for (const k of Object.keys(params || {})) {
    if (decl[k] && decl[k].secret) continue;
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

/** The approval params an `approve` op takes (lib_catalog adds them); taken out before the handler. */
function takeApproval(spec, params) {
  if (!spec.approve) return null;
  const has = ['approver', 'approver_pin', 'reason'].some((k) => params[k] !== undefined && params[k] !== '');
  const input = { approver: String(params.approver || ''), approver_pin: String(params.approver_pin || ''), reason: String(params.reason || '') };
  delete params.approver;
  delete params.approver_pin;
  delete params.reason;
  return has ? input : null;
}

const FLAG_RULES = ['void_fired', 'refund', 'cash_move', 'reopen_check', 'no_sale', 'price_override', 'deposit_waive'];

/**
 * Before your AI agent's call becomes a proposal, run it once inside a
 * transaction that is rolled back: a call that would fail (a missing or
 * impossible value, an unknown record) is refused now with the handler's
 * own message instead of failing when a person accepts it.
 */
function dryRun(ctx, spec, params) {
  const u = L('lib_util');
  const decl = spec.params || {};
  const given = Object.keys(params).filter((k) => k !== 'why' && params[k] !== '' && params[k] !== undefined && (params[k] !== null || (decl[k] && decl[k].nullable === true)));
  if (given.length === 0 && Object.keys(spec.params || {}).filter((k) => k !== 'why').length > 0) {
    throw u.fail(400, 'Nothing to propose: ' + spec.name + ' was called without any of its params (' + Object.keys(spec.params).filter((k) => k !== 'why').join(', ') + ').', 'empty_proposal', { op: spec.name });
  }
  const OK = '__ro_dry_run_ok__';
  const clean = Object.assign({}, params);
  delete clean.why;
  try {
    ctx.app.runInTransaction((tx) => {
      const c = Object.assign({}, ctx, { app: tx, audited: false, auditInfo: null, dryRun: true });
      handler(spec)(c, Object.assign({}, clean));
      throw new Error(OK);
    });
  } catch (err) {
    if (String((err && err.message) || err).indexOf(OK) >= 0) return;
    const status = u.statusOf(err);
    if (status >= 500) {
      console.error('[ro] dry run of ' + spec.name + ' failed:', err);
      throw u.fail(400, 'Not proposed: ' + spec.name + ' could not be checked with these params. Check them with the person.', 'proposal_invalid', { op: spec.name });
    }
    throw u.fail(status, 'Not proposed: ' + String((err && err.message) || err), (err && err.code) || 'proposal_invalid', Object.assign({ op: spec.name }, (err && err.extra) || {}));
  }
}

/** Should your AI agent's call of a propose op become a proposal? Returns null (run it) or the notes why not. */
function proposalNotes(ctx, spec, params) {
  if (!L('lib_settings').autoAllowed(ctx.app, spec.kind)) return [];
  if (!spec.guard) return null;
  const g = callRef(spec.guard, ctx, params, L('lib_settings').guards(ctx.app)) || {};
  if (g.ok === true) return null;
  return (g.reasons || ['Outside the guards for automatic changes.']).map((x) => 'Not automatic: ' + String(x));
}

function writeAudit(ctx, spec, params, out) {
  const a = ctx.auditInfo || {};
  const revertible = ctx.isAgent && typeof spec.undo === 'string';
  const data = { params: scrub(spec, params) };
  if (revertible) {
    const text = out !== undefined && out !== null ? JSON.stringify(out) : '';
    data.result = text !== '' && text.length <= 4000 ? JSON.parse(text) : null;
  }
  const row = L('lib_audit').write(ctx, { op: spec.name, collection: a.collection || '', record: a.record || '', summary: a.summary || spec.name, before: a.before, after: a.after, data: data, revertible: revertible, outlet: a.outlet });
  return row;
}

// A write answer longer than this reaches your AI agent shortened (unless it asked for full).
const COMPACT_OVER = 1500;

function scalarsInto(out, src, skip) {
  for (const k of Object.keys(src)) {
    if (skip.indexOf(k) >= 0 || out[k] !== undefined) continue;
    const v = src[k];
    if (typeof v === 'number' || typeof v === 'boolean') out[k] = v;
    else if (typeof v === 'string') {
      if (v !== '') out[k] = v.length > 240 ? v.slice(0, 237) + '...' : v;
    } else if (Array.isArray(v)) {
      // A short list (ids, labels) stays; a long one is counted.
      if (JSON.stringify(v).length <= 240) out[k] = v;
      else out[k + '_count'] = v.length;
    } else if (v !== null && typeof v === 'object') {
      // Small objects stay, and always the ask (whether this write closed the person's ask).
      const t = JSON.stringify(v);
      if (t.length <= 240 || (k === 'ask' && t.length <= 1200)) out[k] = v;
    }
  }
}

/**
 * A long write answer for your AI agent: the record's id, the audit summary,
 * the scalar fields (long text clipped, lists counted, small objects kept)
 * and the notes. `--full true` answers the whole record.
 */
function compact(ctx, spec, body, notes) {
  const a = ctx.auditInfo || {};
  let main = body;
  let wrap = '';
  if (typeof body.id !== 'string') {
    const keys = Object.keys(body).filter((k) => body[k] !== null && typeof body[k] === 'object' && !Array.isArray(body[k]) && typeof body[k].id === 'string');
    if (keys.length === 1) {
      main = body[keys[0]];
      wrap = keys[0];
    }
  }
  const out = { id: typeof main.id === 'string' ? main.id : String(a.record || '') };
  if (wrap !== '') out.record = wrap;
  out.summary = String(a.summary || spec.name);
  const skip = ['agent_asks', 'undo', 'history', wrap];
  scalarsInto(out, main, skip);
  if (main !== body) scalarsInto(out, body, skip);
  // What the handler says your AI agent needs whole (short rows with their keys), never counted away.
  if (ctx.agentKeep && typeof ctx.agentKeep === 'object') {
    for (const k of Object.keys(ctx.agentKeep)) {
      out[k] = ctx.agentKeep[k];
      delete out[k + '_count'];
    }
  }
  if (notes.length > 0) out.notes = notes;
  out.more = 'A short answer for your AI agent; add --full true for the whole record.';
  return out;
}

/** What your AI agent gets: the answer with the handler's notes, a long write answer shortened. */
function agentAnswer(ctx, spec, body, full) {
  const notes = Array.isArray(ctx.notes) ? ctx.notes : [];
  if (body === null || typeof body !== 'object' || Array.isArray(body)) return notes.length > 0 && Array.isArray(body) ? { items: body, notes: notes } : body;
  // An answer that already has notes of its own keeps them first.
  const own = body.notes === undefined || body.notes === null || body.notes === '' ? [] : Array.isArray(body.notes) ? body.notes : [String(body.notes)];
  const all = own.concat(notes);
  // A handler that already answered your AI agent in its own short shape (ctx.agentShaped) keeps it.
  if (spec.effect === 'read' || full === true || ctx.agentShaped === true || JSON.stringify(body).length <= COMPACT_OVER) return notes.length > 0 ? Object.assign({}, body, { notes: all }) : body;
  return compact(ctx, spec, body, all);
}

/** Run an operation for an HTTP request. */
function run(e, name) {
  const started = Date.now();
  const u = L('lib_util');
  let status = 200;
  let body;
  let ctx = null;
  let spec = null;
  try {
    spec = L('lib_catalog').get(name);
    const read = rawParams(e);
    ctx = L('lib_auth').context(e, spec);
    const params = check(read.raw, spec, read.multipart);
    // `full` and `result` are for the dispatcher (lib_catalog adds them), never the handler.
    const full = spec.adds_full === true && params.full === true;
    if (spec.adds_full === true) delete params.full;
    let resultText = '';
    if (spec.adds_result === true) {
      resultText = typeof params.result === 'string' ? params.result.trim() : '';
      delete params.result;
    }
    ctx.params = params;
    // Handlers that answer your AI agent short themselves read whether it asked for the whole record.
    ctx.full = full;
    if (spec.effect === 'confirm') {
      L('lib_auth').verifyPin(ctx, params.pin);
      delete params.pin;
    }
    const approval = takeApproval(spec, params);
    if (spec.approve) {
      L('lib_approve').prepare(ctx, spec, approval, params);
      if (FLAG_RULES.indexOf(spec.approve) >= 0 && spec.approve_in !== 'handler') L('lib_approve').need(ctx, { rule: spec.approve });
    }
    if (spec.destructive && spec.params.confirm !== undefined) {
      const confirmed = params.confirm === true;
      delete params.confirm;
      if (ctx.isAgent && !confirmed) {
        const what = Object.keys(params)
          .filter((k) => params[k] !== '' && params[k] !== undefined)
          .map((k) => k + ' ' + JSON.stringify(params[k]))
          .join(', ');
        throw u.fail(409, 'Nothing was deleted. ' + spec.name + ' would: ' + String(spec.desc || '').split('. ')[0].replace(/\.$/, '') + (what !== '' ? ' (' + what + ')' : '') + '. If the person asked for this, run it again with --confirm true.', 'confirm_required', { op: spec.name });
      }
    }
    // The first op of a job's recipe on a record whose ask was closed another way: already done.
    const done = ctx.isAgent ? L('lib_agent').alreadyDone(ctx, spec.name, params) : [];
    const notes = ctx.isAgent && spec.agent === 'propose' ? proposalNotes(ctx, spec, params) : null;
    if (done.length > 0 && spec.effect !== 'read') {
      // A write that starts the work (menu-imports.start) changes nothing once the ask is closed.
      body = { already_done: done, message: 'Nothing changed: this work was already done.' };
      L('lib_util').note(ctx, L('lib_agent').alreadyDoneNote(done));
    } else if (notes !== null) {
      dryRun(ctx, spec, params);
      body = L('lib_proposals').fromCall(ctx, spec, params, notes);
      L('lib_audit').write(ctx, { op: spec.name, collection: 'proposals', record: body.proposal || '', summary: 'Your AI agent proposed: ' + (body.label || spec.name), data: { params: scrub(spec, params) } });
    } else {
      if (spec.agent === 'propose') delete params.why;
      body = handler(spec)(ctx, params);
      if (spec.effect !== 'read') {
        const a = ctx.auditInfo || {};
        L('lib_approve').record(ctx, spec, a.record || '');
        if (!ctx.audited) writeAudit(ctx, spec, params, body);
      }
    }
    if (ctx.isAgent && spec.effect !== 'read') {
      try {
        const closed = L('lib_agent').delivered(ctx, spec.name, params, { result: resultText, answer: body, since: new Date(started).toISOString() });
        if (closed > 0) {
          L('lib_util').note(ctx, 'This closed the ask of the person who asked; finish the task with a2app <app> tasks complete <task id> --summary "...".');
          // The answer shows the ask as it is now (closed), not as the handler saw it.
          if (body && typeof body === 'object' && body.__streamed !== true) body = L('lib_agent').refreshAsks(ctx.app, body);
        }
      } catch (err) {
        console.error('[ro] closing the ask of ' + spec.name + ' failed:', err);
      }
    }
    if (body && body.__streamed === true) {
      L('lib_bus').flush(e.app);
      return;
    }
    if (body === undefined || body === null) body = {};
    if (done.length > 0 && spec.effect === 'read') {
      if (typeof body === 'object' && !Array.isArray(body)) body = Object.assign({ already_done: done }, body);
      L('lib_util').note(ctx, L('lib_agent').alreadyDoneNote(done));
    }
    // A person's click that asked your AI agent: what it did, in words (asked, queued, already on it).
    if (!ctx.isAgent && ctx.askAnswer && typeof body === 'object' && !Array.isArray(body) && body.agent_ask === undefined) body = Object.assign({}, body, { agent_ask: ctx.askAnswer });
    if (ctx.isAgent) body = agentAnswer(ctx, spec, body, full);
  } catch (err) {
    status = u.statusOf(err);
    if (status >= 500) console.error('[ro] ' + name + ' failed:', err);
    let message = String((err && err.message) || err);
    if (status >= 500) message = message.indexOf('UNIQUE constraint failed') >= 0 ? 'That would duplicate an existing record.' : 'Something went wrong on the server; it has been logged. Try again, and tell an administrator if it keeps happening.';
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
    /* timing is a courtesy */
  }
  return e.json(status, body);
}

/**
 * Run an operation as `ctx` outside a request (accepting or undoing a
 * proposal): the permission is checked for that person and the params
 * again, then the handler runs and the audit row is written as for a request.
 */
function runAs(ctx, name, params) {
  const spec = L('lib_catalog').get(name);
  const c = Object.assign({}, ctx, { op: spec.name, spec: spec, audited: false, auditInfo: null, ap: { candidate: null, approval: null } });
  L('lib_auth').checkPerm(c, spec);
  const clean = check(params || {}, spec, false);
  delete clean.why;
  delete clean.confirm;
  if (spec.adds_full === true) delete clean.full;
  if (spec.adds_result === true) delete clean.result;
  c.params = clean;
  const out = handler(spec)(c, clean);
  if (spec.effect !== 'read' && !c.audited) writeAudit(c, spec, clean, out);
  return out === undefined || out === null ? {} : out;
}

module.exports = { run: run, runAs: runAs, check: check, handler: handler, scrub: scrub, dryRun: dryRun, FLAG_RULES: FLAG_RULES };
