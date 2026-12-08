/// <reference path="../pb_data/types.d.ts" />
/**
 * The stock ledger: every change of stock is a move (append only). Levels
 * per item and outlet are kept from the moves in the same write, never
 * edited by hand. A move is never deleted: it is reversed by a new move
 * (reverses / reversed_by).
 *
 *   post(app, moves, o)   write moves; skips a move whose key exists (so a
 *                         repeated sale close or count post never doubles);
 *                         answers { moves, skipped, crossed, zeroed }
 *   reverse(app, recs, o) reverse moves (each once)
 *
 * Cost: the item's cost per count unit is a moving average over every
 * outlet's stock. A receive (or a prep batch made) with a unit cost moves the
 * average: (on hand x cost + qty x unit cost) / (on hand + qty); an unknown
 * cost (0) is replaced. Every other move is valued at the current cost. A
 * revaluation is a move of qty 0 with a value (invoice price corrections).
 *
 * crossed: items that just went at or under their reorder point at an
 * outlet (stock_levels.below turned true); zeroed: items that just ran out.
 */

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}

const COST_KINDS = ['receive', 'prep_make'];

function parOf(itemRec, outletId) {
  const par = u().jsonOf(itemRec, 'par', {}) || {};
  const p = par[outletId];
  if (!p || typeof p !== 'object') return null;
  const at = typeof p.reorder_at === 'number' ? p.reorder_at : null;
  const lvl = typeof p.par === 'number' ? p.par : null;
  if (at === null && lvl === null) return null;
  return { par: lvl, reorder_at: at };
}

/** The columns of a move as insertRecords writes them. */
const MOVE_FIELDS = [
  ['item', 'text'],
  ['outlet', 'text'],
  ['kind', 'text'],
  ['qty', 'num'],
  ['cost_minor', 'num'],
  ['unit_cost_e4', 'num'],
  ['ref_collection', 'text'],
  ['ref_id', 'text'],
  ['ref_line', 'text'],
  ['key', 'text'],
  ['staff', 'text'],
  ['reason', 'text'],
  ['at', 'date'],
  ['day', 'text'],
  ['reverses', 'text'],
  ['reversed_by', 'text'],
];

/** Moves already written under these keys: { key: id } (`key != ''` lets SQLite use the partial unique index). */
function existingKeys(app, keys) {
  const util = u();
  const out = {};
  const list = keys.filter((k) => typeof k === 'string' && k !== '');
  for (let i = 0; i < list.length; i += 50) {
    const part = list.slice(i, i + 50);
    const bind = {};
    const marks = part.map((k, j) => {
      bind['k' + j] = k;
      return '{:k' + j + '}';
    });
    for (const r of util.rows(app, "SELECT id, key FROM stock_moves WHERE key IN (" + marks.join(',') + ") AND key != ''", { id: '', key: '' }, bind)) out[r.key] = r.id;
  }
  return out;
}

function levelRec(app, cache, itemId, outletId) {
  const k = itemId + ':' + outletId;
  if (cache[k] !== undefined) return cache[k];
  let r = u().findOne(app, 'stock_levels', 'item = {:i} && outlet = {:o}', { i: itemId, o: outletId });
  if (r === null) {
    r = u().newRecord(app, 'stock_levels');
    r.set('item', itemId);
    r.set('outlet', outletId);
    r.set('qty', 0);
    r.set('value_minor', 0);
    r.set('below', false);
  }
  cache[k] = r;
  return r;
}

function totalOf(app, itemId) {
  const r = u().one(app, 'SELECT COALESCE(SUM(qty), 0) AS n FROM stock_levels WHERE item = {:i}', { n: -0 }, { i: itemId });
  return r === null ? 0 : r.n;
}

/**
 * Write moves. Each move: { item, outlet, kind, qty (signed, count units),
 * unit_cost_e4? (receive, prep_make, reversals, transfers), value_minor?
 * (a revaluation of qty 0), ref_collection, ref_id, ref_line, key, reason,
 * staff?, at?, day?, reverses? }. o: { staff, at, day } defaults.
 */
function post(app, list, o) {
  const util = u();
  const U = L('lib_stock_units');
  const opts = o || {};
  const out = { moves: [], skipped: 0, crossed: [], zeroed: [] };
  if (!list || list.length === 0) return out;
  const have = existingKeys(
    app,
    list.map((m) => m.key || ''),
  );
  const items = {};
  const levels = {};
  const totals = {};
  const days = {};
  // Items whose moving-average cost changed: only those are saved (a sale never changes a cost).
  const costed = {};
  const now = opts.at || util.nowIso();
  for (const m of list) {
    if (m.key && have[m.key] !== undefined) {
      out.skipped++;
      continue;
    }
    if (items[m.item] === undefined) items[m.item] = app.findRecordById('stock_items', m.item);
    const it = items[m.item];
    if (totals[m.item] === undefined) totals[m.item] = totalOf(app, m.item);
    const lv = levelRec(app, levels, m.item, m.outlet);
    const qty = U.q(m.qty);
    const cost0 = it.getInt('cost_e4');
    let unit = cost0;
    if (COST_KINDS.indexOf(m.kind) >= 0 && typeof m.unit_cost_e4 === 'number' && m.unit_cost_e4 > 0 && qty > 0) {
      const base = Math.max(0, totals[m.item]);
      const next = cost0 <= 0 || base <= 0 ? m.unit_cost_e4 : Math.round((base * cost0 + qty * m.unit_cost_e4) / (base + qty));
      if (next !== cost0) {
        it.set('cost_e4', next);
        it.set('cost_minor', Math.round(next / 10000));
        costed[m.item] = true;
      }
      unit = m.unit_cost_e4;
    } else if (typeof m.unit_cost_e4 === 'number' && m.unit_cost_e4 > 0) unit = m.unit_cost_e4;
    const value = typeof m.value_minor === 'number' ? Math.round(m.value_minor) : Math.round((qty * unit) / 10000);
    const prev = lv.getFloat('qty');
    const after = U.q(prev + qty);
    totals[m.item] = totals[m.item] + qty;
    lv.set('qty', after);
    lv.set('value_minor', Math.round((after * it.getInt('cost_e4')) / 10000));
    const par = parOf(it, m.outlet);
    const below = par !== null && par.reorder_at !== null && after <= par.reorder_at;
    if (below && !lv.getBool('below')) out.crossed.push({ item: m.item, outlet: m.outlet, qty: after, reorder_at: par.reorder_at });
    lv.set('below', below);
    if (prev > 0 && after <= 0) out.zeroed.push({ item: m.item, outlet: m.outlet });
    if (days[m.outlet] === undefined) days[m.outlet] = opts.day || L('lib_outlets').today(app, m.outlet);
    const r = util.newRecord(app, 'stock_moves');
    r.set('item', m.item);
    r.set('outlet', m.outlet);
    r.set('kind', m.kind);
    r.set('qty', qty);
    r.set('cost_minor', value);
    r.set('unit_cost_e4', unit);
    r.set('ref_collection', util.clip(m.ref_collection || '', 40));
    r.set('ref_id', util.clip(m.ref_id || '', 30));
    r.set('ref_line', util.clip(m.ref_line || '', 40));
    r.set('key', util.clip(m.key || '', 160));
    r.set('staff', util.clip(m.staff || opts.staff || '', 160));
    r.set('reason', util.clip(m.reason || '', 200));
    r.set('at', m.at || now);
    r.set('day', m.day || days[m.outlet]);
    r.set('reverses', m.reverses || '');
    r.set('id', util.newId());
    if (m.key) have[m.key] = r.id;
    out.moves.push(r);
  }
  // The moves in one statement (append-only rows; a sale writes several), the levels as they changed.
  util.insertRecords(app, 'stock_moves', out.moves, MOVE_FIELDS);
  for (const k of Object.keys(costed)) app.save(items[k]);
  let touched = false;
  for (const k of Object.keys(levels)) {
    const lv = levels[k];
    if (lv.isNew()) {
      app.save(lv);
      continue;
    }
    util.exec(app, 'UPDATE stock_levels SET qty = {:q}, value_minor = {:v}, below = {:b}, updated = {:u} WHERE id = {:id}', { q: lv.getFloat('qty'), v: lv.getInt('value_minor'), b: lv.getBool('below'), u: new DateTime().string(), id: lv.id });
    touched = true;
  }
  const bus = L('lib_bus');
  if (out.moves.length > 0) bus.touch('stock_moves');
  if (touched) bus.touch('stock_levels');
  return out;
}

/** Reverse moves (each once): the same quantity back at the move's own unit cost. */
function reverse(app, recs, o) {
  const opts = o || {};
  const list = [];
  for (const r of recs) {
    if (r.getString('reversed_by') !== '' || r.getString('reverses') !== '') continue;
    list.push({
      item: r.getString('item'),
      outlet: r.getString('outlet'),
      kind: r.getString('kind'),
      qty: -r.getFloat('qty'),
      unit_cost_e4: r.getInt('unit_cost_e4'),
      value_minor: -r.getInt('cost_minor'),
      ref_collection: r.getString('ref_collection'),
      ref_id: r.getString('ref_id'),
      ref_line: r.getString('ref_line'),
      key: 'rev:' + r.id,
      reason: opts.reason || 'Reversed',
      reverses: r.id,
      day: opts.day,
    });
  }
  const res = post(app, list, opts);
  for (const m of res.moves) {
    const orig = app.findRecordById('stock_moves', m.getString('reverses'));
    orig.set('reversed_by', m.id);
    app.save(orig);
  }
  return res;
}

/** The moves of a record (kind optional), not reversed and not reversals. */
function movesOf(app, refCollection, refId, kind) {
  return u().findMany(app, 'stock_moves', "ref_collection = {:c} && ref_id = {:r} && reversed_by = '' && reverses = ''" + (kind ? ' && kind = {:k}' : ''), 'created', 0, { c: refCollection, r: refId, k: kind || '' });
}

/** On hand of an item at an outlet (count units). */
function onHand(app, outletId, itemId) {
  const r = u().one(app, 'SELECT qty FROM stock_levels WHERE item = {:i} AND outlet = {:o}', { qty: -0 }, { i: itemId, o: outletId });
  return r === null ? 0 : L('lib_stock_units').q(r.qty);
}

/** On hand of every item at an outlet: { itemId: qty }. */
function levelsAt(app, outletId) {
  const out = {};
  for (const r of u().rows(app, 'SELECT item, qty FROM stock_levels WHERE outlet = {:o}', { item: '', qty: -0 }, { o: outletId })) out[r.item] = r.qty;
  return out;
}

module.exports = { post: post, reverse: reverse, movesOf: movesOf, onHand: onHand, levelsAt: levelsAt, parOf: parOf };
