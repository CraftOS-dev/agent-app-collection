/// <reference path="../pb_data/types.d.ts" />
/**
 * The do-not-contact list: email addresses and domains (root domains, via
 * lib_norm). Intake skips them, the sender checks them again before every
 * send, bounces and unsubscribes add to them.
 */

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}

/** A value as stored: { value, kind } (email lower-cased, or a root domain); throws on neither. */
function normalize(raw) {
  const N = L('lib_norm');
  const u = L('lib_util');
  const v = String(raw || '').trim();
  if (v.indexOf('@') >= 0) {
    const e = N.email(v);
    if (!N.validEmail(e)) throw u.fail(400, '"' + v + '" is not an email address or a domain.', 'invalid_param', { param: 'value' });
    return { value: e, kind: 'email' };
  }
  const d = N.domain(v);
  if (d === '') throw u.fail(400, '"' + v + '" is not an email address or a domain.', 'invalid_param', { param: 'value' });
  return { value: d, kind: 'domain' };
}

/** The entry that blocks this address (its email, or its domain), or null. */
function blocking(app, email) {
  const u = L('lib_util');
  const N = L('lib_norm');
  const e = N.email(email);
  if (e === '') return null;
  const d = N.domain(e);
  const r = u.one(app, 'SELECT id, value, kind, reason FROM dnc WHERE value = {:e} OR (kind = {:k} AND value = {:d}) LIMIT 1', { id: '', value: '', kind: '', reason: '' }, { e: e, k: 'domain', d: d || '-' });
  return r;
}

/** Add an entry (idempotent): answers the record. */
function add(ctx, value, reason) {
  const u = L('lib_util');
  const app = ctx.app;
  const n = normalize(value);
  const found = u.findOne(app, 'dnc', 'value = {:v}', { v: n.value });
  if (found !== null) return found;
  const rec = u.newRecord(app, 'dnc');
  rec.set('value', n.value);
  rec.set('kind', n.kind);
  rec.set('reason', u.clip(u.squash(reason || ''), 300));
  app.save(rec);
  L('lib_activity').write(ctx, { verb: 'dnc', value: n.value, reason: reason || '' });
  return rec;
}

function out(r) {
  const u = L('lib_util');
  return { id: r.id, value: r.getString('value'), kind: r.getString('kind'), reason: r.getString('reason'), created: u.iso(r.getString('created')) };
}

/** dnc.list: every entry, newest first (q filters by text). */
function list(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const q = u.str(p, 'q', '');
  const recs = q !== '' ? u.findMany(app, 'dnc', 'value ~ {:q}', '-created', 1000, { q: q }) : u.findMany(app, 'dnc', '1=1', '-created', 1000);
  return { entries: recs.map(out), total: recs.length };
}

/** dnc.add: an email or a domain. */
function opAdd(ctx, p) {
  const u = L('lib_util');
  const value = u.req(p, 'value', 'jane@acme.com');
  const rec = add(ctx, value, u.text(p, 'reason', 300, '') || 'Added by you');
  L('lib_audit').note(ctx, { collection: 'dnc', record: rec.id, summary: 'Do not contact: ' + rec.getString('value') });
  return { entry: out(rec) };
}

/** dnc.remove (people): by id or the value. */
function opRemove(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const ref = u.req(p, 'value', 'jane@acme.com');
  let rec = u.byId(app, 'dnc', ref);
  if (rec === null) {
    let n = null;
    try {
      n = normalize(ref);
    } catch {
      n = null;
    }
    if (n !== null) rec = u.findOne(app, 'dnc', 'value = {:v}', { v: n.value });
  }
  if (rec === null) throw u.fail(404, ref + ' is not on the do-not-contact list.', 'not_found', { param: 'value' });
  const v = rec.getString('value');
  app.delete(app.findRecordById('dnc', rec.id));
  L('lib_audit').note(ctx, { collection: 'dnc', record: rec.id, summary: 'Removed from do not contact: ' + v });
  return { removed: v };
}

module.exports = { normalize: normalize, blocking: blocking, add: add, list: list, opAdd: opAdd, opRemove: opRemove, out: out };
