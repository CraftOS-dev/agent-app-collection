/// <reference path="../pb_data/types.d.ts" />
/**
 * Your AI agent's proposals (Store OS model, BUILD_SPEC 8).
 *
 * When your AI agent calls an operation marked agent 'propose' and the
 * owner keeps that kind on 'propose' (the default), or set it to 'auto' but
 * the change is outside the guards (the op's `guard` function says so), the
 * call is stored here instead of run, with a before and after preview. A
 * person accepts it (each change runs as that person, with their rights
 * checked again) or dismisses it with a note. Each change is checked again
 * at accept: if what it changes moved since it was proposed it is skipped as
 * stale. The same change proposed twice adds nothing; a different value for
 * the same thing replaces the older one. Pending proposals expire after 14
 * days. An accepted change can be undone for UNDO_DAYS when its op says how
 * (`undo: 'lib_x.fn'`, or a `diff` the kernel runs back with the old values,
 * only while nobody changed the value since).
 *
 * Op fields the kernel reads (cat_*.js):
 *   kind     menu | stock | purchasing | team | guests | reach | channels | bookings | packs
 *   diff     { collection, id: '<param>', fields: { <param>: '<field>' } }  before/after from the record
 *   preview  'lib_x.fn' (ctx, params) -> { label, target, fields: [{ name, before, after }], notes, risk }
 *   guard    'lib_x.fn' (ctx, params, guards) -> { ok, reasons: [] }  (automatic only within it)
 *   undo     'lib_x.fn' (ctx, { op, params, result, fields }) -> puts it back
 */

const EXPIRE_DAYS = 14;
const UNDO_DAYS = 7;
const KINDS = ['menu', 'stock', 'purchasing', 'team', 'guests', 'reach', 'channels', 'bookings', 'packs'];
const KIND_MODULE = { menu: 'menu', stock: 'stock', purchasing: 'stock', team: 'team', guests: 'guests', reach: 'reach', channels: 'channels', bookings: 'bookings', packs: 'admin' };
const RISK = { low: 0, medium: 1, high: 2 };

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}
function call(ref, a, b, c) {
  const i = ref.lastIndexOf('.');
  return L(ref.slice(0, i))[ref.slice(i + 1)](a, b, c);
}

function firstSentence(s) {
  const t = String(s || '');
  const i = t.indexOf('. ');
  return (i > 0 ? t.slice(0, i) : t).replace(/\.$/, '');
}

function shown(v) {
  if (v === undefined || v === null) return '';
  if (typeof v === 'object') return JSON.stringify(v);
  return v;
}

/** JSON with object keys sorted (stored JSON comes back with sorted keys). */
function canon(v) {
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  if (v !== null && typeof v === 'object') return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
  return JSON.stringify(v === undefined ? null : v);
}

function diffRecord(app, collection, ref) {
  if (ref === undefined || ref === null || ref === '') return null;
  return u().byId(app, collection, String(ref));
}

function preview(ctx, spec, params) {
  const app = ctx.app;
  if (spec.preview) {
    const out = call(spec.preview, ctx, params) || {};
    return { label: out.label || firstSentence(spec.desc), target: out.target || '', fields: out.fields || [], notes: out.notes || [], risk: out.risk || 'medium' };
  }
  if (spec.diff) {
    const rec = diffRecord(app, spec.diff.collection, params[spec.diff.id]);
    const fields = [];
    for (const k of Object.keys(spec.diff.fields)) {
      if (params[k] === undefined) continue;
      const f = spec.diff.fields[k];
      let before = '';
      if (rec !== null) {
        const raw = rec.get(f);
        before = raw === undefined || raw === null ? '' : typeof raw === 'object' ? u().jsonOf(rec, f, '') : raw;
      }
      if (canon(shown(before)) === canon(shown(params[k]))) continue;
      fields.push({ name: k, before: shown(before), after: shown(params[k]) });
    }
    return { label: firstSentence(spec.desc), target: rec !== null ? spec.diff.collection + ':' + rec.id : '', fields: fields, notes: [], risk: 'medium' };
  }
  const fields = Object.keys(params)
    .filter((k) => params[k] !== '' && params[k] !== undefined)
    .map((k) => ({ name: k, before: '', after: shown(params[k]) }));
  return { label: firstSentence(spec.desc), target: '', fields: fields, notes: [], risk: 'medium' };
}

function keyOf(spec, params) {
  if (spec.diff && params[spec.diff.id] !== undefined) return spec.name + ':' + params[spec.diff.id];
  const ks = Object.keys(params).sort();
  return spec.name + ':' + canon(ks.map((k) => [k, params[k]]));
}

function itemOf(ctx, spec, params, extraNotes) {
  const pv = preview(ctx, spec, params);
  const notes = (pv.notes || []).concat(extraNotes || []);
  return { op: spec.name, params: params, key: keyOf(spec, params), label: pv.label, target: pv.target, fields: pv.fields, notes: notes, risk: extraNotes && extraNotes.length > 0 ? 'high' : pv.risk, state: 'pending' };
}

function afterOf(it) {
  return canon((it.fields || []).map((f) => [f.name, f.after]).concat([['params', it.params]]));
}

function settleRepeats(app, items) {
  const util = u();
  const keep = [];
  const dupOf = [];
  for (const it of items) {
    let dup = '';
    for (const r of util.findMany(app, 'proposals', "status = 'pending'", 'created')) {
      const old = util.jsonOf(r, 'items', []) || [];
      let changed = false;
      for (const o of old) {
        if (o.state !== 'pending' || o.key !== it.key) continue;
        if (afterOf(o) === afterOf(it)) dup = r.id;
        else if (it.key.indexOf('[') < 0) {
          o.state = 'superseded';
          o.error = 'Replaced by a newer proposal.';
          changed = true;
        }
      }
      if (changed) {
        r.set('items', old);
        if (!old.some((o) => o.state === 'pending')) {
          r.set('status', 'withdrawn');
          r.set('decided_at', util.nowIso());
        }
        app.save(r);
      }
    }
    if (dup !== '') dupOf.push(dup);
    else keep.push(it);
  }
  return { keep: keep, duplicate_of: dupOf };
}

function make(ctx, kind, title, why, items, outlet) {
  const util = u();
  const r = util.newRecord(ctx.app, 'proposals');
  let risk = 'low';
  for (const it of items) if (RISK[it.risk] > RISK[risk]) risk = it.risk;
  r.set('kind', kind);
  r.set('title', util.clip(title, 300));
  r.set('why', util.clip(why || '', 4000));
  r.set('origin', ctx.isAgent ? 'agent' : 'rule');
  r.set('status', 'pending');
  r.set('risk', risk);
  r.set('items', items);
  r.set('target', items.length > 0 ? util.clip(items[0].target || '', 80) : '');
  r.set('outlet', outlet || '');
  ctx.app.save(r);
  return r;
}

function undoable(it) {
  if (it.state !== 'applied') return false;
  let spec;
  try {
    spec = L('lib_catalog').get(it.op);
  } catch {
    return false;
  }
  return typeof spec.undo === 'string' || (spec.diff !== undefined && (it.fields || []).length > 0);
}

/** Is a pending change stale now (what it changes moved since it was proposed)? */
function staleNow(ctx, it) {
  if (it.state !== 'pending') return false;
  try {
    const now = preview(ctx, L('lib_catalog').get(it.op), Object.assign({}, it.params));
    return (it.fields || []).some((f) => {
      const cur = (now.fields || []).filter((x) => x.name === f.name)[0];
      return cur !== undefined && f.before !== '' && canon(cur.before) !== canon(f.before);
    });
  } catch {
    return true;
  }
}

function view(app, r, ctx) {
  const util = u();
  const items = util.jsonOf(r, 'items', []) || [];
  const dm = r.getString('decided_by') !== '' ? util.byId(app, 'members', r.getString('decided_by')) : null;
  const pending = r.getString('status') === 'pending';
  const undoUntil = r.getString('undo_until');
  const canUndo = undoUntil !== '' && Date.parse(undoUntil) > Date.now();
  const changes = items.map((it, i) => {
    const before = {};
    const after = {};
    for (const f of it.fields || []) {
      before[f.name] = f.before;
      after[f.name] = f.after;
    }
    return {
      index: i,
      op: it.op,
      params: it.params,
      label: it.label,
      before: before,
      after: after,
      fields: it.fields || [],
      notes: it.notes || [],
      risk: it.risk,
      state: it.state || 'pending',
      error: it.error || '',
      stale: pending && ctx ? staleNow(ctx, it) : it.state === 'stale',
      undoable: canUndo && undoable(it),
    };
  });
  return {
    id: r.id,
    kind: r.getString('kind'),
    title: r.getString('title'),
    why: r.getString('why'),
    origin: r.getString('origin'),
    status: r.getString('status'),
    risk: r.getString('risk'),
    target: r.getString('target'),
    outlet: r.getString('outlet'),
    note: r.getString('note'),
    changes: changes,
    stale: changes.some((c) => c.stale),
    undo_until: canUndo && changes.some((c) => c.undoable) ? undoUntil : '',
    decided_by: r.getString('decided_by'),
    decided_by_name: dm ? dm.getString('name') : '',
    decided_at: r.getString('decided_at'),
    undone_at: r.getString('undone_at'),
    created: r.getString('created'),
  };
}

/** The dispatcher: your AI agent called a 'propose' op (notes: why it was not automatic). */
function fromCall(ctx, spec, params, notes) {
  const why = String(params.why || '');
  const clean = Object.assign({}, params);
  delete clean.why;
  const item = itemOf(ctx, spec, clean, notes);
  const s = settleRepeats(ctx.app, [item]);
  if (s.keep.length === 0) return { proposed: true, proposal: s.duplicate_of[0], duplicate_of: s.duplicate_of[0], label: item.label, message: 'The same change is already waiting in proposal ' + s.duplicate_of[0] + '. Nothing new was added.' };
  const outlet = typeof clean.outlet === 'string' ? clean.outlet : ctx.outlet || '';
  const r = make(ctx, spec.kind, item.label, why, [item], outlet);
  return { proposed: true, proposal: r.id, label: item.label, message: 'Waiting for a person to accept it in the Inbox. Nothing changed yet.', preview: { label: item.label, fields: item.fields, notes: item.notes, risk: item.risk } };
}

/* ------------------------------------------------------------------- ops */

function canSeeKind(ctx, kind) {
  const auth = L('lib_auth');
  if (ctx.isAgent) return true;
  if (auth.can(ctx, 'admin', 'edit')) return true;
  if (kind === 'mixed') return false;
  return auth.can(ctx, KIND_MODULE[kind] || 'admin', 'edit');
}

function create(ctx, p) {
  const util = u();
  const raw = util.list(p, 'items');
  if (raw === undefined || raw.length === 0) throw util.fail(400, 'Give --items \'[{"op":"items.update","params":{...}}]\'.', 'missing_param', { param: 'items' });
  if (raw.length > 100) throw util.fail(400, 'At most 100 changes in one proposal.', 'too_many');
  const cat = L('lib_catalog');
  const items = [];
  const kinds = {};
  raw.forEach((it, i) => {
    let spec;
    try {
      spec = cat.get(String((it && it.op) || ''));
    } catch {
      if (!it || typeof it !== 'object' || !it.op) throw util.fail(400, 'Item ' + (i + 1) + ' needs op and params: {"op":"items.change","params":{"item":"<id>","price":"39.90"}}.', 'invalid_param', { param: 'items' });
      throw util.fail(400, 'Item ' + (i + 1) + ': unknown operation ' + it.op + ' (app.guide --topic map lists them).', 'invalid_param', { param: 'items' });
    }
    if (spec.agent !== 'propose') throw util.fail(400, 'Item ' + (i + 1) + ': ' + spec.name + ' does not need a proposal; run it directly (or a person runs it when it is people only).', 'invalid_param');
    const params = L('lib_ops').check(it.params && typeof it.params === 'object' ? it.params : {}, spec, false);
    delete params.why;
    L('lib_ops').dryRun(ctx, spec, params);
    items.push(itemOf(ctx, spec, params));
    kinds[spec.kind] = true;
  });
  const ks = Object.keys(kinds);
  const s = settleRepeats(ctx.app, items);
  // Your AI agent gets the same short shape every time (--full true for the whole proposal).
  const shown = (r) => (ctx.isAgent && ctx.full !== true ? shortView(view(ctx.app, r, ctx)) : view(ctx.app, r, ctx));
  if (ctx.isAgent && ctx.full !== true) ctx.agentShaped = true;
  if (s.keep.length === 0) return { proposal: shown(ctx.app.findRecordById('proposals', s.duplicate_of[0])), duplicate_of: s.duplicate_of, message: 'Every change here is already waiting. Nothing new was added.' };
  const title = util.text(p, 'title', 300, '') || (s.keep.length === 1 ? s.keep[0].label : s.keep.length + ' changes');
  const r = make(ctx, ks.length === 1 ? ks[0] : 'mixed', title, util.text(p, 'why', 4000, ''), s.keep, util.str(p, 'outlet', ''));
  L('lib_audit').note(ctx, { collection: 'proposals', record: r.id, summary: 'Your AI agent proposed: ' + title });
  const out = { proposal: shown(r) };
  if (s.duplicate_of.length > 0) out.duplicate_of = s.duplicate_of;
  if (ctx.isAgent) out.message = 'Waiting for a person to accept it in the Inbox. Nothing changed yet.';
  return out;
}

/** A proposal in short for your AI agent: what it changes, before and after, without params or the undo state. */
function shortView(v) {
  const out = { id: v.id, title: v.title, kind: v.kind, status: v.status, risk: v.risk };
  if (v.outlet) out.outlet = v.outlet;
  out.changes = (v.changes || []).map((c) => {
    const row = { index: c.index, op: c.op, label: c.label, fields: c.fields || [] };
    if ((c.notes || []).length > 0) row.notes = c.notes;
    if (c.state && c.state !== 'pending') row.state = c.state;
    return row;
  });
  return out;
}

function list(ctx, p) {
  const util = u();
  const status = util.oneOf(p, 'status', ['pending', 'decided', 'all'], 'pending');
  const filter = status === 'pending' ? "status = 'pending'" : status === 'decided' ? "status != 'pending'" : '1=1';
  const kind = util.str(p, 'kind', '');
  const pg = util.page(p, 50, 300);
  const rows = util
    .findMany(ctx.app, 'proposals', filter + (kind !== '' ? ' && kind = {:k}' : ''), status === 'pending' ? 'created' : '-created', 1000, { k: kind })
    .filter((r) => canSeeKind(ctx, r.getString('kind')));
  return { proposals: rows.slice(pg.offset, pg.offset + pg.limit).map((r) => view(ctx.app, r, ctx)), total: rows.length, pending: status === 'pending' ? rows.length : util.count(ctx.app, "SELECT COUNT(*) AS n FROM proposals WHERE status = 'pending'") };
}

/** Pending proposals the caller may act on (the shell counts them). */
function pendingCount(ctx) {
  const util = u();
  const rows = util.rows(ctx.app, "SELECT kind, COUNT(*) AS n FROM proposals WHERE status = 'pending' GROUP BY kind", { kind: '', n: 0 });
  let n = 0;
  for (const r of rows) if (canSeeKind(ctx, r.kind)) n += r.n;
  return n;
}

function ref(ctx, id) {
  const r = u().byId(ctx.app, 'proposals', String(id || ''));
  if (r === null) throw u().fail(404, 'No proposal ' + id + '. Run proposals.list.', 'not_found');
  if (!canSeeKind(ctx, r.getString('kind'))) throw u().fail(403, 'You cannot see this proposal.', 'not_permitted');
  return r;
}

function get(ctx, p) {
  return { proposal: view(ctx.app, ref(ctx, u().req(p, 'proposal')), ctx) };
}

/** Accept (all items, or the chosen ones; the rest are dismissed). Each runs as the person accepting. */
function accept(ctx, p) {
  const util = u();
  const app = ctx.app;
  const r = ref(ctx, util.req(p, 'proposal'));
  if (r.getString('status') !== 'pending') throw util.fail(409, 'This proposal is already ' + r.getString('status') + '.', 'conflict');
  const items = util.jsonOf(r, 'items', []) || [];
  const chosen = (util.list(p, 'items') || []).map(Number);
  const pick = (i) => chosen.length === 0 || chosen.indexOf(i) >= 0;
  let applied = 0;
  let failed = 0;
  items.forEach((it, i) => {
    if (it.state !== 'pending') return;
    if (!pick(i)) {
      it.state = 'dismissed';
      return;
    }
    if (staleNow(ctx, it)) {
      it.state = 'stale';
      it.error = 'Changed since it was proposed; not applied.';
      failed++;
      return;
    }
    try {
      const out = L('lib_ops').runAs(ctx, it.op, Object.assign({}, it.params));
      it.state = 'applied';
      const text = out && typeof out === 'object' ? JSON.stringify(out) : '';
      it.result = text !== '' && text.length <= 4000 ? JSON.parse(text) : { ok: true };
      applied++;
    } catch (err) {
      it.state = 'failed';
      it.error = String((err && err.message) || err);
      failed++;
    }
  });
  r.set('items', items);
  r.set('status', applied === 0 ? 'failed' : failed > 0 || items.some((x) => x.state === 'dismissed') ? 'partial' : 'accepted');
  r.set('decided_by', ctx.memberId);
  r.set('decided_at', util.nowIso());
  if (items.some((it) => undoable(it))) r.set('undo_until', new Date(Date.now() + UNDO_DAYS * 86400000).toISOString());
  app.save(r);
  L('lib_audit').note(ctx, { collection: 'proposals', record: r.id, summary: 'Accepted: ' + r.getString('title') + ' (' + applied + ' applied' + (failed > 0 ? ', ' + failed + ' not' : '') + ')' });
  return { proposal: view(app, r, ctx), applied: applied, failed: failed };
}

function dismiss(ctx, p) {
  const util = u();
  const r = ref(ctx, util.req(p, 'proposal'));
  if (r.getString('status') !== 'pending') throw util.fail(409, 'This proposal is already ' + r.getString('status') + '.', 'conflict');
  const items = util.jsonOf(r, 'items', []) || [];
  for (const it of items) if (it.state === 'pending') it.state = 'dismissed';
  r.set('items', items);
  r.set('status', 'dismissed');
  r.set('note', util.text(p, 'note', 2000, ''));
  r.set('decided_by', ctx.memberId);
  r.set('decided_at', util.nowIso());
  ctx.app.save(r);
  L('lib_audit').note(ctx, { collection: 'proposals', record: r.id, summary: 'Dismissed: ' + r.getString('title') + (r.getString('note') !== '' ? ' (' + util.clip(r.getString('note'), 160) + ')' : '') });
  return { proposal: view(ctx.app, r, ctx) };
}

function withdraw(ctx, p) {
  const util = u();
  const r = ref(ctx, util.req(p, 'proposal'));
  if (r.getString('status') !== 'pending') throw util.fail(409, 'This proposal is already ' + r.getString('status') + '.', 'conflict');
  r.set('status', 'withdrawn');
  r.set('decided_at', util.nowIso());
  ctx.app.save(r);
  L('lib_audit').note(ctx, { collection: 'proposals', record: r.id, summary: 'Withdrew: ' + r.getString('title') });
  return { proposal: view(ctx.app, r, ctx) };
}

/** Put back what accepted changes did (within UNDO_DAYS; a value changed since is left alone). */
function undo(ctx, p) {
  const util = u();
  const app = ctx.app;
  const r = ref(ctx, util.req(p, 'proposal'));
  const until = r.getString('undo_until');
  if (until === '' || Date.parse(until) <= Date.now()) throw util.fail(409, 'This proposal can no longer be undone.', 'conflict');
  const items = util.jsonOf(r, 'items', []) || [];
  const cat = L('lib_catalog');
  let undone = 0;
  let skipped = 0;
  for (const it of items) {
    if (!undoable(it)) continue;
    const spec = cat.get(it.op);
    try {
      L('lib_auth').checkPerm(Object.assign({}, ctx, { spec: spec }), spec);
      if (typeof spec.undo === 'string') {
        call(spec.undo, ctx, { op: it.op, params: it.params, result: it.result || null, fields: it.fields || [] });
      } else {
        const now = preview(ctx, spec, Object.assign({}, it.params));
        if ((now.fields || []).some((f) => (it.fields || []).some((x) => x.name === f.name))) {
          it.error = 'Changed since it was applied; left as it is.';
          skipped++;
          continue;
        }
        const back = {};
        back[spec.diff.id] = it.params[spec.diff.id];
        for (const f of it.fields || []) back[f.name] = f.before;
        L('lib_ops').runAs(ctx, it.op, back);
      }
      it.state = 'undone';
      undone++;
    } catch (err) {
      it.error = 'Could not undo: ' + String((err && err.message) || err);
      skipped++;
    }
  }
  if (undone === 0) throw util.fail(409, skipped > 0 ? 'Nothing was undone: the values changed since, or the change cannot go back.' : 'Nothing here can be undone.', 'conflict');
  r.set('items', items);
  if (!items.some((x) => x.state === 'applied')) r.set('status', 'undone');
  r.set('undone_by', ctx.memberId);
  r.set('undone_at', util.nowIso());
  app.save(r);
  L('lib_audit').note(ctx, { collection: 'proposals', record: r.id, summary: 'Undid: ' + r.getString('title') + ' (' + undone + ' put back' + (skipped > 0 ? ', ' + skipped + ' left' : '') + ')' });
  return { proposal: view(app, r, ctx), undone: undone, skipped: skipped };
}

/** Nightly: pending proposals older than two weeks close themselves rather than apply late. */
function expire(app) {
  const util = u();
  const before = new Date(Date.now() - EXPIRE_DAYS * 86400000).toISOString().replace('T', ' ');
  let n = 0;
  for (const r of util.findMany(app, 'proposals', "status = 'pending' && created < {:t}", '', 0, { t: before })) {
    r.set('status', 'expired');
    r.set('decided_at', util.nowIso());
    app.save(r);
    n++;
  }
  return n;
}

module.exports = { KINDS: KINDS, KIND_MODULE: KIND_MODULE, UNDO_DAYS: UNDO_DAYS, preview: preview, fromCall: fromCall, create: create, list: list, pendingCount: pendingCount, get: get, accept: accept, dismiss: dismiss, withdraw: withdraw, undo: undo, expire: expire, view: view, canSeeKind: canSeeKind };
