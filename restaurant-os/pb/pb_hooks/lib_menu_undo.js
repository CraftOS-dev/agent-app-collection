/// <reference path="../pb_data/types.d.ts" />
/**
 * Putting a menu change back: the `undo` of every menu op your AI agent may
 * run directly (Activity, audit.revert) or propose (Inbox, proposals.undo).
 * Each write answers `undo` with what it replaced:
 *
 *   { collection, id, created: true }                 a record it made (removed again)
 *   { collection, id, before: { field: value } }      fields it changed (set back)
 *   { collection, items: [{ id, before }] }           several records (status, order)
 *   outlet_prices: { outlet: prices | null }          per-outlet prices it replaced
 *   options: [...]                                    a modifier group's options before
 *   six / back                                        an 86 or a return (lib_menu_86.undo)
 *
 * A record someone changed since is still set back to the recorded values;
 * a made record that has since been on sale (or is no longer empty) stays,
 * with the reason.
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
  if (collection === 'menu_items' && r.getString('published_at') !== '') throw util.fail(409, r.getString('name') + ' has been on sale since: archive it instead.', 'was_live');
  if (collection === 'menu_categories' && util.count(app, 'SELECT COUNT(*) AS n FROM menu_items WHERE category = {:c}', { c: id }) > 0) throw util.fail(409, 'The category ' + r.getString('name') + ' has items now: move them first.', 'not_empty');
  if (collection === 'modifier_groups') {
    for (const it of util.findMany(app, 'menu_items', 'modifier_groups ~ {:g}', '', 0, { g: id })) {
      const ids = L('lib_menu').parse(it.getString('modifier_groups'), []) || [];
      if (ids.indexOf(id) < 0) continue;
      it.set('modifier_groups', ids.filter((x) => x !== id));
      app.save(it);
    }
  }
  if (collection === 'courses') {
    const code = r.getString('code');
    if (util.count(app, 'SELECT COUNT(*) AS n FROM menu_categories WHERE course = {:c}', { c: code }) + util.count(app, 'SELECT COUNT(*) AS n FROM menu_items WHERE course = {:c}', { c: code }) > 0) throw util.fail(409, 'The course ' + r.getString('name') + ' is in use now.', 'in_use');
  }
  if (collection === 'stations') {
    r.set('active', false);
    app.save(r);
    return;
  }
  app.delete(r);
}

function setBack(app, collection, id, before) {
  const r = u().byId(app, collection, id);
  if (r === null) return;
  for (const k of Object.keys(before || {})) r.set(k, before[k]);
  app.save(r);
}

/** The undo of every menu op (catalog field `undo: 'lib_menu_undo.restore'`). */
function restore(ctx, args) {
  const util = u();
  const r = args && args.result && args.result.undo ? args.result.undo : null;
  if (r === null) throw util.fail(409, 'Nothing was recorded to put back.', 'conflict');
  if (r.collection === 'eighty_six') return L('lib_menu_86').undo(ctx, args);
  ctx.app.runInTransaction((tx) => {
    if (r.created) removeMade(tx, r.collection, r.id);
    else if (r.before && r.id) setBack(tx, r.collection, r.id, r.before);
    for (const it of r.items || []) setBack(tx, r.collection, it.id, it.before);
    if (r.outlet_prices) L('lib_menu_items').writeOutletPrices(tx, r.id, r.outlet_prices);
    if (r.options && r.collection === 'modifier_groups') L('lib_menu_setup').writeOptions(tx, r.id, r.options);
  });
  return { undone: true };
}

module.exports = { restore: restore };
