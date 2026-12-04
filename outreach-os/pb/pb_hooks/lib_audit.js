/// <reference path="../pb_data/types.d.ts" />
/**
 * The audit trail (Venture OS lib_audit, trimmed): who (you, your AI agent
 * or the app) did what to which record.
 *
 * write() is called with the handle that makes the change (the transaction
 * handle inside a transaction), so a change and its audit row commit
 * together. The dispatcher writes one row for every write op unless the
 * handler wrote its own (ctx.audited) or left details in ctx.auditInfo
 * ({ collection, record, summary }) via note().
 */

function cap(v, max) {
  if (v === null || v === undefined) return null;
  const s = JSON.stringify(v);
  return s.length > max ? { truncated: true, size: s.length } : v;
}

/** The actor of a context: 'you', 'agent' or 'app'. */
function actorOf(ctx) {
  if (ctx && ctx.isAgent) return 'agent';
  if (ctx && ctx.actor === 'app') return 'app';
  return 'you';
}

/** Write one audit row. entry: { op, collection, record, summary, data }. */
function write(ctx, entry) {
  const u = require(`${__hooks}/lib_util.js`);
  const app = ctx.app;
  const rec = u.newRecord(app, 'audit');
  rec.set('actor', actorOf(ctx));
  rec.set('op', u.clip(entry.op || ctx.op || '', 80));
  rec.set('collection', u.clip(entry.collection || '', 60));
  rec.set('record', u.clip(entry.record || '', 30));
  rec.set('summary', u.clip(entry.summary || '', 600));
  if (entry.data !== undefined) rec.set('data', cap(entry.data, 19000));
  app.save(rec);
  ctx.audited = true;
  return rec;
}

/** Leave details for the dispatcher's row (no row written yet). */
function note(ctx, info) {
  ctx.auditInfo = Object.assign({}, ctx.auditInfo || {}, info);
}

module.exports = { write: write, note: note, actorOf: actorOf };
