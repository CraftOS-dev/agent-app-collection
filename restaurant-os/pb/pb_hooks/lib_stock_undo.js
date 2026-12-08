/// <reference path="../pb_data/types.d.ts" />
/**
 * Putting a stock change back: the `undo` of the stock ops your AI agent
 * may run directly (Activity, audit.revert) or propose (Inbox,
 * proposals.undo). Each write answers `undo` with what it replaced:
 *
 *   { collection, id, created: true }             a record it made (removed again, or
 *                                                 cancelled when stock moved since)
 *   { collection, id, before: { field: value } }  fields it changed (set back)
 *   { collection, id, cancel: true }              a count it started (cancelled)
 *   { collection, items: [{ id, before }] }       several records (shelf order)
 *
 * Stock moves are never undone here: an adjustment, waste or receipt is
 * reversed by its own reversing move.
 */

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}

function removeMade(app, collection, id) {
  const util = u();
  const r = util.byId(app, collection, id);
  if (r === null) return;
  if (collection === 'stock_items') {
    if (util.count(app, 'SELECT COUNT(*) AS n FROM stock_moves WHERE item = {:i}', { i: id }) > 0) throw util.fail(409, r.getString('name') + ' has stock moves since: archive it instead.', 'in_use');
    if (util.count(app, "SELECT COUNT(*) AS n FROM recipes WHERE lines LIKE {:q} ESCAPE '\\'", { q: util.like('"' + id + '"') }) > 0) throw util.fail(409, r.getString('name') + ' is used in a recipe now.', 'in_use');
  }
  if (collection === 'purchase_orders' && r.getString('status') !== 'draft') {
    if (r.getString('status') === 'approved') {
      r.set('status', 'cancelled');
      app.save(r);
      return;
    }
    throw util.fail(409, 'The order is ' + r.getString('status') + ' now.', 'not_draft');
  }
  if (collection === 'suppliers' && util.count(app, 'SELECT COUNT(*) AS n FROM purchase_orders WHERE supplier = {:s}', { s: id }) > 0) {
    r.set('active', false);
    app.save(r);
    return;
  }
  if (collection === 'counts') {
    if (r.getString('status') === 'open') {
      r.set('status', 'cancelled');
      app.save(r);
    }
    return;
  }
  app.delete(r);
}

function setBack(app, collection, id, before) {
  const r = u().byId(app, collection, id);
  if (r === null) return;
  for (const k of Object.keys(before || {})) r.set(k, before[k]);
  app.save(r);
  if (collection === 'recipes') {
    try {
      const cx = L('lib_stock_cost').context(app, false);
      const x = cx.recipe(id);
      const rc = L('lib_stock_cost').recipeCost(cx, x);
      r.set('cost_e4', Math.round(rc.total_e4));
      r.set('cost_minor', Math.round(rc.total_e4 / 10000));
      r.set('allergens', rc.allergens);
      r.set('missing', rc.missing);
      app.save(r);
    } catch (err) {
      console.error('[ro] recipe cost after undo:', err);
    }
  }
}

/** The undo of a stock op (Activity and accepted proposals). */
function restore(ctx, info) {
  const util = u();
  const res = (info && info.result) || {};
  const un = res.undo;
  if (!un || typeof un !== 'object') throw util.fail(409, 'This change cannot be put back.', 'conflict');
  const app = ctx.app;
  app.runInTransaction((tx) => {
    if (un.created === true) removeMade(tx, un.collection, un.id);
    else if (un.cancel === true) removeMade(tx, un.collection, un.id);
    else if (Array.isArray(un.items)) for (const x of un.items) setBack(tx, un.collection, x.id, x.before);
    else if (un.before) setBack(tx, un.collection, un.id, un.before);
  });
  L('lib_audit').note(ctx, { collection: un.collection, record: un.id || '', summary: 'Put back a stock change' });
  return { undone: true };
}

module.exports = { restore: restore };
