/// <reference path="../pb_data/types.d.ts" />
/**
 * The audit trail: who did what to which record, with before and after.
 *
 * actor_kind: member (back office), staff (a person switched in on a
 * device), device (a device nobody switched in on, such as a kitchen
 * screen), agent (your AI agent) or system (the app's own jobs). Rows also
 * keep the outlet, and for a manager approval the approver and the reason.
 *
 * write() is called with the handle that makes the change (the transaction
 * handle inside a transaction, via lib_auth.withApp), so a change and its
 * audit row commit together. The dispatcher writes one row for every write
 * op unless the handler wrote its own (ctx.audited) or left details in
 * ctx.auditInfo ({ collection, record, summary, before, after }).
 *
 * Your AI agent's direct writes to an op that declares `undo` are marked
 * revertible: a person puts one back from Activity (audit.revert), which
 * runs the op's undo function as that person.
 *
 * Secrets never reach the trail: password, PIN and code fields are dropped
 * from before, after and the params.
 */

// Libraries looked up once per runtime (require() costs about 1.6 ms a call).
let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}

const DROP = ['password', 'passwordConfirm', 'tokenKey', 'invite_hash', 'recovery_hash', 'pin', 'new_pin', 'current_pin', 'recovery_code', 'pin_hash', 'token_hash', 'code_hash', 'approver_pin', 'device_token', 'session_token', 'pin_once'];

function clean(v) {
  if (v === undefined || v === null) return null;
  if (Array.isArray(v)) return v.map(clean);
  if (typeof v !== 'object') return v;
  const out = {};
  for (const k of Object.keys(v)) {
    if (DROP.indexOf(k) >= 0 || /_sealed$/.test(k)) continue;
    out[k] = clean(v[k]);
  }
  return out;
}

function cap(v, max) {
  if (v === null || v === undefined) return null;
  const s = JSON.stringify(v);
  return s.length > max ? { truncated: true, size: s.length } : v;
}

function kindOf(ctx) {
  if (ctx.isAgent) return 'agent';
  if (ctx.actor === 'staff') return 'staff';
  if (ctx.actor === 'device') return 'device';
  if (ctx.actor === 'member') return 'member';
  return 'system';
}

/** Write one audit row. entry: { op, collection, record, summary, before, after, data, revertible }. */
function write(ctx, entry) {
  const u = L('lib_util');
  const app = ctx.app;
  const rec = u.newRecord(app, 'audit');
  const kind = kindOf(ctx);
  const ap = ctx.ap && ctx.ap.approval ? ctx.ap.approval : null;
  rec.set('actor_kind', kind);
  rec.set('member', kind === 'member' ? ctx.memberId || '' : '');
  rec.set('staff', ctx.staffId || '');
  rec.set('device', ctx.deviceId || '');
  rec.set('outlet', u.clip(entry.outlet || ctx.outlet || (ap ? ap.outlet : '') || '', 30));
  rec.set('who', u.clip(kind === 'agent' ? 'Your AI agent' : ctx.name || (kind === 'system' ? 'Restaurant OS' : ''), 160));
  rec.set('approver', ap ? ap.approver.id : '');
  rec.set('approver_name', ap ? u.clip(ap.approver.name, 120) : '');
  rec.set('reason', ap ? u.clip(ap.reason.label, 120) : '');
  rec.set('op', u.clip(entry.op || ctx.op || '', 80));
  rec.set('collection', u.clip(entry.collection || '', 60));
  rec.set('record', u.clip(entry.record || '', 30));
  rec.set('summary', u.clip(entry.summary || '', 600));
  if (entry.before !== undefined) rec.set('before', cap(clean(entry.before), 49000));
  if (entry.after !== undefined) rec.set('after', cap(clean(entry.after), 49000));
  if (entry.data !== undefined) rec.set('data', cap(clean(entry.data), 19000));
  rec.set('revertible', entry.revertible === true);
  app.save(rec);
  ctx.audited = true;
  return rec;
}

/** Leave details for the dispatcher's row (no row written yet). */
function note(ctx, info) {
  ctx.auditInfo = Object.assign({}, ctx.auditInfo || {}, info);
}

function view(app, r) {
  const u = L('lib_util');
  return {
    id: r.id,
    at: r.getString('created'),
    actor_kind: r.getString('actor_kind'),
    who: r.getString('who'),
    member: r.getString('member'),
    staff: r.getString('staff'),
    device: r.getString('device'),
    outlet: r.getString('outlet'),
    approver: r.getString('approver'),
    approver_name: r.getString('approver_name'),
    reason: r.getString('reason'),
    op: r.getString('op'),
    collection: r.getString('collection'),
    record: r.getString('record'),
    summary: r.getString('summary'),
    before: u.jsonOf(r, 'before'),
    after: u.jsonOf(r, 'after'),
    data: u.jsonOf(r, 'data'),
    revertible: r.getBool('revertible') && r.getString('reverted_at') === '',
    reverted_at: r.getString('reverted_at'),
  };
}

/** audit.list: the trail, newest first, filtered. */
function list(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const pg = u.page(p, 50, 500);
  const where = ['1 = 1'];
  const bind = {};
  const add = (sql, k, v) => {
    where.push(sql);
    bind[k] = v;
  };
  const outlet = u.str(p, 'outlet', '');
  if (outlet !== '') add('outlet = {:ou}', 'ou', L('lib_outlets').ref(app, outlet).id);
  const collection = u.str(p, 'collection', '');
  if (collection !== '') add('collection = {:c}', 'c', collection);
  const record = u.str(p, 'record', '');
  if (record !== '') add('record = {:r}', 'r', record);
  const actor = u.str(p, 'actor', '');
  if (actor !== '') add('actor_kind = {:a}', 'a', actor);
  const who = u.str(p, 'who', '');
  if (who !== '') add('(member = {:w} OR staff = {:w} OR device = {:w})', 'w', who);
  const op = u.str(p, 'op', '');
  if (op !== '') add('op = {:o}', 'o', op);
  const q = u.str(p, 'q', '');
  if (q !== '') add("summary LIKE {:q} ESCAPE '\\'", 'q', u.like(q));
  const from = u.day(p, 'from', '');
  if (from !== '') add('created >= {:f}', 'f', from + ' 00:00:00.000Z');
  const to = u.day(p, 'to', '');
  if (to !== '') add('created <= {:t}', 't', to + ' 23:59:59.999Z');
  const w = where.join(' AND ');
  const total = u.count(app, 'SELECT COUNT(*) AS n FROM audit WHERE ' + w, bind);
  const ids = u.rows(app, 'SELECT id FROM audit WHERE ' + w + ' ORDER BY created DESC, id DESC LIMIT ' + pg.limit + ' OFFSET ' + pg.offset, { id: '' }, bind);
  return { entries: ids.map((r) => view(app, app.findRecordById('audit', r.id))), total: total, limit: pg.limit, offset: pg.offset };
}

/** The trail of one record, newest first. */
function forRecord(app, collection, id, limit) {
  const u = L('lib_util');
  return u.findMany(app, 'audit', 'collection = {:c} && record = {:r}', '-created', limit || 50, { c: collection, r: id }).map((r) => view(app, r));
}

/** audit.revert: a person puts back one of your AI agent's direct changes (the op's undo, run as them). */
function revert(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const r = u.byId(app, 'audit', u.req(p, 'entry'));
  if (r === null) throw u.fail(404, 'No such activity entry.', 'not_found');
  if (!r.getBool('revertible') || r.getString('reverted_at') !== '') throw u.fail(409, r.getString('reverted_at') !== '' ? 'This change was already put back.' : 'This change cannot be put back from Activity.', 'conflict');
  const spec = L('lib_catalog').get(r.getString('op'));
  if (typeof spec.undo !== 'string') throw u.fail(409, 'This change cannot be put back from Activity.', 'conflict');
  L('lib_auth').checkPerm(Object.assign({}, ctx, { spec: spec }), spec);
  const data = u.jsonOf(r, 'data', {}) || {};
  const i = spec.undo.lastIndexOf('.');
  require(`${__hooks}/${spec.undo.slice(0, i)}.js`)[spec.undo.slice(i + 1)](ctx, { op: spec.name, params: data.params || {}, result: data.result || null, before: u.jsonOf(r, 'before'), after: u.jsonOf(r, 'after'), record: r.getString('record') });
  r.set('reverted_at', u.nowIso());
  app.save(r);
  note(ctx, { collection: r.getString('collection'), record: r.getString('record'), summary: 'Put back: ' + r.getString('summary') });
  return view(app, r);
}

module.exports = { write: write, note: note, list: list, forRecord: forRecord, view: view, clean: clean, revert: revert };
