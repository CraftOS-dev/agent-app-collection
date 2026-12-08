/// <reference path="../pb_data/types.d.ts" />
/**
 * Buying: suppliers and their items (the order guide), reorder suggestions
 * with a plain-words reason, purchase orders (draft, approved, sent,
 * partial, received, closed, cancelled) and receiving against an order on a
 * checklist (short, damaged, substituted and price lines become a credit
 * request).
 *
 * Reorder (MarketMan par and order guides, plain arithmetic): an item needs
 * ordering at an outlet when on hand plus on order is at or under its
 * reorder point; the suggestion fills it back to par (twice the reorder
 * point when no par is set), rounded up to the supplier's pack.
 *
 * Receiving puts packs x pack size x the item's yield into stock at the pack
 * price (Craftable's item yield: 100 lb at 90% adds 90 lb at 1.11 a lb).
 */

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}
function U() {
  return L('lib_stock_units');
}
function I() {
  return L('lib_stock_items');
}

const CHANNELS = ['email', 'whatsapp', 'portal', 'phone'];
const OPEN_PO = ['approved', 'sent', 'partial'];

function supplierRef(ctx, ref, param) {
  const util = u();
  const r = String(ref || '').trim();
  if (r === '') throw util.fail(400, 'Give the supplier id or name.', 'missing_param', { param: param || 'supplier' });
  return util.byIdOrName(ctx.app, 'suppliers', r, 'name', 'suppliers.list');
}

function supplierRow(rec) {
  const util = u();
  return {
    id: rec.id,
    name: rec.getString('name'),
    contact: rec.getString('contact'),
    phone: rec.getString('phone'),
    email: rec.getString('email'),
    whatsapp: rec.getString('whatsapp'),
    order_channel: rec.getString('order_channel') || 'email',
    lead_days: rec.getInt('lead_days'),
    order_days: util.jsonOf(rec, 'order_days', []) || [],
    min_order_minor: rec.getInt('min_order_minor'),
    terms: rec.getString('terms'),
    outlets: util.jsonOf(rec, 'outlets', []) || [],
    active: rec.getBool('active'),
    agent_made: rec.getBool('agent_made'),
    notes: rec.getString('notes'),
  };
}

/* ------------------------------------------------------------- reorder */

/** What is on order (approved, sent, partial; not yet received) per item at an outlet, in count units. */
function onOrderAt(app, outletId) {
  const util = u();
  const out = {};
  for (const po of util.findMany(app, 'purchase_orders', "outlet = {:o} && (status = 'approved' || status = 'sent' || status = 'partial')", '', 0, { o: outletId })) {
    for (const l of util.jsonOf(po, 'lines', []) || []) {
      const left = Math.max(0, (Number(l.qty_packs) || 0) - (Number(l.received_packs) || 0));
      if (left > 0 && l.stock_item) out[l.stock_item] = (out[l.stock_item] || 0) + left * (Number(l.pack_to_count) || 1);
    }
  }
  return out;
}

/** Draft order lines per item at an outlet: { item: [{ po, number }] }. */
function inDraftsAt(app, outletId) {
  const util = u();
  const out = {};
  for (const po of util.findMany(app, 'purchase_orders', "outlet = {:o} && status = 'draft'", '', 0, { o: outletId })) {
    for (const l of util.jsonOf(po, 'lines', []) || []) {
      if (!l.stock_item) continue;
      if (out[l.stock_item] === undefined) out[l.stock_item] = [];
      out[l.stock_item].push({ po: po.id, number: po.getInt('number') });
    }
  }
  return out;
}

/** Usage per day over the last 14 days (sales, waste, prep use) per item at an outlet. */
function usageAt(app, outletId) {
  const util = u();
  const from = util.dayAdd(L('lib_outlets').today(app, outletId), -14);
  const out = {};
  for (const r of util.rows(app, "SELECT item, COALESCE(SUM(qty), 0) AS q FROM stock_moves WHERE outlet = {:o} AND day > {:f} AND kind IN ('sale', 'waste', 'prep_use') GROUP BY item", { item: '', q: -0 }, { o: outletId, f: from })) out[r.item] = Math.max(0, -r.q) / 14;
  return out;
}

/** The preferred supplier link of each item: { item: link }. */
function preferredLinks(app) {
  const util = u();
  const out = {};
  for (const r of util.rows(app, 'SELECT si.id AS id, si.stock_item AS item, si.supplier AS supplier, s.name AS supplier_name, s.lead_days AS lead_days, s.order_channel AS channel, si.pack AS pack, si.pack_to_count AS pack_to_count, si.price_minor AS price_minor, si.preferred AS preferred FROM supplier_items si JOIN suppliers s ON s.id = si.supplier WHERE si.active = TRUE AND s.active = TRUE ORDER BY si.preferred DESC, si.created', { id: '', item: '', supplier: '', supplier_name: '', lead_days: 0, channel: '', pack: '', pack_to_count: -0, price_minor: 0, preferred: false })) {
    if (out[r.item] === undefined) out[r.item] = r;
  }
  return out;
}

function why(x) {
  const t = U().qtyText;
  const parts = [];
  // Every figure carries its unit; "par" is said as the fill-up level.
  const days = (n) => n + (n === 1 ? ' day' : ' days');
  parts.push(t(x.on_hand) + ' ' + x.unit + ' on hand' + (x.on_order > 0 ? ' and ' + t(x.on_order) + ' ' + x.unit + ' on order' : '') + ' is at or under the reorder point of ' + t(x.reorder_at) + ' ' + x.unit + '.');
  parts.push((x.packs > 0 && x.pack ? x.packs + ' × ' + x.pack + ' (' + t(x.suggest) + ' ' + x.unit + ')' : t(x.suggest) + ' ' + x.unit) + ' brings it back up to ' + (x.par_set ? 'its fill-up level of ' + t(x.target) + ' ' + x.unit : t(x.target) + ' ' + x.unit + ', twice the reorder point (no fill-up level set)') + '.');
  if (x.usage > 0) parts.push('About ' + t(x.usage) + ' ' + x.unit + ' a day went out over 14 days, so it lasts about ' + days(Math.max(0, Math.floor(x.on_hand / x.usage))) + ' more' + (x.lead_days > 0 ? '; ' + x.supplier_name + ' delivers in ' + days(x.lead_days) + '.' : '.'));
  return parts.join(' ');
}

/** Reorder suggestions at an outlet: [{ item, name, unit, on_hand, on_order, par, reorder_at, suggest, packs, link, why }]. */
function suggestions(app, outletId, onlyItem) {
  const util = u();
  const C = L('lib_stock_cost');
  const levels = L('lib_stock_ledger').levelsAt(app, outletId);
  const onOrder = onOrderAt(app, outletId);
  const usage = usageAt(app, outletId);
  const links = preferredLinks(app);
  const drafts = inDraftsAt(app, outletId);
  const rows = util.rows(app, 'SELECT id, name, count_unit, par, cost_e4, category FROM stock_items WHERE active = TRUE' + (onlyItem ? ' AND id = {:i}' : '') + ' ORDER BY name', { id: '', name: '', count_unit: '', par: '', cost_e4: 0, category: '' }, { i: onlyItem || '' });
  const out = [];
  for (const r of rows) {
    const par = (C.parse(r.par, {}) || {})[outletId];
    if (!par || typeof par.reorder_at !== 'number') continue;
    const on = U().q(levels[r.id] || 0);
    const oo = U().q(onOrder[r.id] || 0);
    if (on + oo > par.reorder_at) continue;
    const parSet = typeof par.par === 'number' && par.par > par.reorder_at;
    const target = parSet ? par.par : Math.max(par.reorder_at * 2, 1);
    let need = target - on - oo;
    if (!(need > 0)) continue;
    const link = links[r.id] || null;
    let packs = 0;
    if (link !== null && link.pack_to_count > 0) {
      packs = Math.ceil(need / link.pack_to_count - 1e-9);
      need = packs * link.pack_to_count;
    }
    const x = {
      item: r.id,
      name: r.name,
      unit: r.count_unit,
      category: r.category,
      on_hand: on,
      on_order: oo,
      par: parSet ? par.par : null,
      reorder_at: par.reorder_at,
      target: target,
      par_set: parSet,
      suggest: U().q(need),
      packs: packs,
      pack: link !== null ? link.pack || U().qtyText(link.pack_to_count) + ' ' + r.count_unit : '',
      pack_to_count: link !== null ? link.pack_to_count : 1,
      price_minor: link !== null ? link.price_minor : 0,
      value_minor: link !== null && packs > 0 ? packs * link.price_minor : Math.round((need * r.cost_e4) / 10000),
      supplier: link !== null ? link.supplier : '',
      supplier_name: link !== null ? link.supplier_name : '',
      supplier_item: link !== null ? link.id : '',
      lead_days: link !== null ? link.lead_days : 0,
      usage: U().q(usage[r.id] || 0),
      in_drafts: drafts[r.id] || [],
    };
    x.why = why(x);
    out.push(x);
  }
  return out;
}

function suggestionFor(app, outletId, itemId) {
  const s = suggestions(app, outletId, itemId);
  return s.length > 0 ? s[0] : null;
}

/** The reorder list grouped by supplier (items without a supplier last). */
function reorder(app, outletId) {
  const groups = {};
  const order = [];
  for (const x of suggestions(app, outletId)) {
    const k = x.supplier;
    if (groups[k] === undefined) {
      groups[k] = { supplier: k, supplier_name: x.supplier_name, lead_days: x.lead_days, lines: [], total_minor: 0 };
      order.push(k);
    }
    groups[k].lines.push(x);
    groups[k].total_minor += x.value_minor;
  }
  order.sort((a, b) => (a === '' ? 1 : b === '' ? -1 : groups[a].supplier_name.toLowerCase() < groups[b].supplier_name.toLowerCase() ? -1 : 1));
  return order.map((k) => groups[k]);
}

/** stock.reorder: what to order at an outlet, by supplier, each line with its reason. */
function reorderOp(ctx, p) {
  const o = L('lib_outlets').pick(ctx, u().str(p, 'outlet', ''));
  if (o === null) return { outlet: '', groups: [], currency: I().cur(ctx.app) };
  return { outlet: o.id, groups: reorder(ctx.app, o.id), currency: I().cur(ctx.app) };
}

/* ----------------------------------------------------------- suppliers */

function supplierFields(p, rec) {
  const util = u();
  const f = {};
  const name = util.str(p, 'name', undefined);
  if (name !== undefined) {
    const n = util.squash(name);
    if (n === '' || n.length > 120) throw util.fail(400, 'name is 1 to 120 characters.', 'invalid_param', { param: 'name' });
    f.name = n;
  }
  for (const k of [['contact', 120], ['phone', 40], ['whatsapp', 40], ['terms', 200], ['notes', 1000]]) {
    const v = util.text(p, k[0], k[1], undefined);
    if (v !== undefined) f[k[0]] = util.squash(v);
  }
  const email = util.str(p, 'email', undefined);
  if (email !== undefined) {
    const e = email.toLowerCase();
    if (e !== '' && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) || e.length > 160)) throw util.fail(400, 'email is not an email address.', 'invalid_param', { param: 'email' });
    f.email = e;
  }
  const ch = util.oneOf(p, 'order_channel', CHANNELS, undefined);
  if (ch !== undefined) f.order_channel = ch;
  const lead = util.int(p, 'lead_days', undefined, 0, 60);
  if (lead !== undefined) f.lead_days = lead;
  const days = util.list(p, 'order_days');
  if (days !== undefined) {
    const d = days.map(Number).filter((x) => Number.isInteger(x) && x >= 1 && x <= 7);
    f.order_days = d;
  }
  const mo = util.money(p, 'min_order', L('lib_menu').currency(rec === null ? $app : rec ? $app : $app));
  if (mo !== null) f.min_order_minor = mo;
  return f;
}

function suppliersListOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const archived = util.bool(p, 'archived', false);
  const out = util.findMany(app, 'suppliers', archived ? 'active = false' : 'active = true', 'name', 0).map(supplierRow);
  const counts = {};
  for (const r of util.rows(app, 'SELECT supplier, COUNT(*) AS n FROM supplier_items WHERE active = TRUE GROUP BY supplier', { supplier: '', n: 0 })) counts[r.supplier] = r.n;
  const open = {};
  for (const r of util.rows(app, "SELECT supplier, COUNT(*) AS n FROM purchase_orders WHERE status IN ('draft', 'approved', 'sent', 'partial') GROUP BY supplier", { supplier: '', n: 0 })) open[r.supplier] = r.n;
  const outlet = L('lib_outlets').pick(ctx, util.str(p, 'outlet', ''));
  const sugg = {};
  if (outlet !== null) for (const g of reorder(app, outlet.id)) sugg[g.supplier] = g.lines.length;
  return { currency: I().cur(app), suppliers: out.map((s) => Object.assign(s, { items: counts[s.id] || 0, open_orders: open[s.id] || 0, to_order: sugg[s.id] || 0 })) };
}

/** suppliers.get: a supplier with its order guide at an outlet (items, packs, prices, on hand, par, suggestion). */
function supplierGetOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const rec = supplierRef(ctx, util.req(p, 'supplier'));
  const outlet = L('lib_outlets').pick(ctx, util.str(p, 'outlet', ''));
  const oid = outlet !== null ? outlet.id : '';
  const out = supplierRow(rec);
  out.currency = I().cur(app);
  const levels = oid !== '' ? L('lib_stock_ledger').levelsAt(app, oid) : {};
  const sugg = {};
  if (oid !== '') for (const x of suggestions(app, oid)) if (x.supplier === rec.id) sugg[x.item] = x;
  out.guide = util
    .rows(app, 'SELECT si.id AS id, si.stock_item AS item, i.name AS item_name, i.count_unit AS unit, i.par AS par, i.category AS category, si.sku AS sku, si.name AS name, si.pack AS pack, si.pack_to_count AS pack_to_count, si.price_minor AS price_minor, si.last_price_minor AS last_price_minor, si.price_changed_at AS price_changed_at, si.preferred AS preferred FROM supplier_items si JOIN stock_items i ON i.id = si.stock_item WHERE si.supplier = {:s} AND si.active = TRUE AND i.active = TRUE ORDER BY i.category, i.name', { id: '', item: '', item_name: '', unit: '', par: '', category: '', sku: '', name: '', pack: '', pack_to_count: -0, price_minor: 0, last_price_minor: 0, price_changed_at: '', preferred: false }, { s: rec.id })
    .map((r) => {
      const par = (L('lib_stock_cost').parse(r.par, {}) || {})[oid] || {};
      const s = sugg[r.item];
      return { id: r.id, item: r.item, item_name: r.item_name, unit: r.unit, category: r.category, sku: r.sku, name: r.name, pack: r.pack, pack_to_count: r.pack_to_count, price_minor: r.price_minor, last_price_minor: r.last_price_minor, price_changed_at: r.price_changed_at, preferred: r.preferred, on_hand: U().q(levels[r.item] || 0), par: typeof par.par === 'number' ? par.par : null, reorder_at: typeof par.reorder_at === 'number' ? par.reorder_at : null, suggest_packs: s ? s.packs : 0, why: s ? s.why : '' };
    });
  out.orders = util.findMany(app, 'purchase_orders', 'supplier = {:s}', '-created', 10, { s: rec.id }).map((po) => poSummary(app, po));
  out.ask = L('lib_agent').view(rec, 'order_draft');
  return out;
}

function supplierAddOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const f = supplierFields(p, null);
  if (f.name === undefined) throw util.fail(400, 'name is required.', 'missing_param', { param: 'name' });
  const dup = util.one(app, 'SELECT id FROM suppliers WHERE LOWER(name) = LOWER({:n}) AND active = TRUE LIMIT 1', { id: '' }, { n: f.name });
  if (dup !== null) throw util.fail(409, 'There is already a supplier called ' + f.name + '.', 'duplicate', { supplier: dup.id });
  const rec = util.newRecord(app, 'suppliers');
  rec.set('order_channel', 'email');
  rec.set('active', true);
  rec.set('order_days', []);
  rec.set('outlets', []);
  for (const k of Object.keys(f)) rec.set(k, f[k]);
  rec.set('agent_made', ctx.isAgent === true);
  app.save(rec);
  L('lib_audit').note(ctx, { collection: 'suppliers', record: rec.id, summary: 'Added supplier ' + f.name });
  return Object.assign(supplierRow(rec), { undo: { collection: 'suppliers', id: rec.id, created: true } });
}

function supplierUpdateOp(ctx, p) {
  const util = u();
  const rec = supplierRef(ctx, util.req(p, 'supplier'));
  const f = supplierFields(p, rec);
  if (Object.keys(f).length === 0) throw util.fail(400, 'Nothing to change.', 'empty_change');
  const before = {};
  for (const k of Object.keys(f)) before[k] = rec.get(k);
  for (const k of Object.keys(f)) rec.set(k, f[k]);
  ctx.app.save(rec);
  L('lib_audit').note(ctx, { collection: 'suppliers', record: rec.id, summary: 'Changed supplier ' + rec.getString('name'), before: before, after: f });
  return Object.assign(supplierRow(rec), { undo: { collection: 'suppliers', id: rec.id, before: JSON.parse(JSON.stringify(before)) } });
}

function supplierArchiveOp(ctx, p) {
  const util = u();
  const rec = supplierRef(ctx, util.req(p, 'supplier'));
  const on = util.bool(p, 'restore', false);
  rec.set('active', on);
  ctx.app.save(rec);
  L('lib_audit').note(ctx, { collection: 'suppliers', record: rec.id, summary: (on ? 'Restored supplier ' : 'Archived supplier ') + rec.getString('name') });
  return supplierRow(rec);
}

/** Link (or update the link of) a stock item to a supplier: sku, pack and price per pack. */
function linkSupplier(ctx, item, supRef, p, currency) {
  const util = u();
  const app = ctx.app;
  const sup = supplierRef(ctx, supRef, 'supplier');
  const probe = { count_unit: item.getString('count_unit'), units: util.jsonOf(item, 'units', []), density_g_per_ml: item.getFloat('density_g_per_ml') };
  let link = util.findOne(app, 'supplier_items', 'supplier = {:s} && stock_item = {:i} && active = true', { s: sup.id, i: item.id });
  const fresh = link === null;
  const before = fresh ? null : { sku: link.getString('sku'), name: link.getString('name'), pack: link.getString('pack'), pack_to_count: link.getFloat('pack_to_count'), price_minor: link.getInt('price_minor'), last_price_minor: link.getInt('last_price_minor'), price_changed_at: link.getString('price_changed_at'), preferred: link.getBool('preferred') };
  if (fresh) {
    link = util.newRecord(app, 'supplier_items');
    link.set('supplier', sup.id);
    link.set('stock_item', item.id);
    link.set('pack_to_count', 1);
    link.set('active', true);
    link.set('currency', currency);
    const others = util.count(app, 'SELECT COUNT(*) AS n FROM supplier_items WHERE stock_item = {:i} AND active = TRUE', { i: item.id });
    link.set('preferred', others === 0);
  }
  const sku = util.text(p, 'sku', 60, undefined);
  if (sku !== undefined) link.set('sku', sku);
  const nm = util.text(p, 'supplier_name', 160, undefined);
  if (nm !== undefined) link.set('name', util.squash(nm));
  const pack = util.text(p, 'pack', 60, undefined);
  if (pack !== undefined) link.set('pack', util.squash(pack));
  const pq = util.num(p, 'pack_qty', { min: 0 });
  if (pq !== null) {
    const unit = util.str(p, 'pack_unit', '') || probe.count_unit;
    const n = U().toCount(probe, pq, unit);
    if (n === null || !(n > 0)) throw util.fail(400, 'pack_unit ' + unit + ' does not convert to ' + probe.count_unit + '.', 'no_conversion', { param: 'pack_unit' });
    link.set('pack_to_count', U().q(n));
  }
  const pref = util.bool(p, 'preferred', undefined);
  if (pref === true) {
    for (const o of util.findMany(app, 'supplier_items', 'stock_item = {:i} && id != {:id}', '', 0, { i: item.id, id: link.id || '' })) {
      o.set('preferred', false);
      app.save(o);
    }
    link.set('preferred', true);
  } else if (pref === false) link.set('preferred', false);
  const price = util.money(p, util.has(p, 'supplier_price') ? 'supplier_price' : 'price', currency);
  const prev = link.getInt('price_minor');
  app.save(link);
  if (price !== null && price !== prev) setPrice(app, link, price, 'manual', '');
  return { link: link, created: fresh, before: before };
}

/** A new price on a supplier link: last price kept, a history row, and the change in basis points. */
function setPrice(app, link, price, source, refId) {
  const util = u();
  const prev = link.getInt('price_minor');
  const bp = prev > 0 ? Math.round(((price - prev) / prev) * 10000) : 0;
  if (prev > 0) link.set('last_price_minor', prev);
  link.set('price_minor', price);
  link.set('price_changed_at', util.nowIso());
  app.save(link);
  const h = util.newRecord(app, 'price_history');
  h.set('supplier_item', link.id);
  h.set('stock_item', link.getString('stock_item'));
  h.set('supplier', link.getString('supplier'));
  h.set('price_minor', price);
  h.set('prev_minor', prev);
  h.set('pack_to_count', link.getFloat('pack_to_count'));
  h.set('change_bp', bp);
  h.set('source', source);
  h.set('ref_id', refId || '');
  h.set('at', util.nowIso());
  app.save(h);
  return bp;
}

/** suppliers.item-save: a stock item on a supplier's list (sku, pack, price per pack, preferred). */
function itemSaveOp(ctx, p) {
  const util = u();
  const item = I().itemRef(ctx, util.req(p, 'item'));
  const res = linkSupplier(ctx, item, util.req(p, 'supplier'), p, I().cur(ctx.app));
  L('lib_audit').note(ctx, { collection: 'supplier_items', record: res.link.id, summary: 'Supplier item ' + item.getString('name') + (res.created ? ' added' : ' changed') });
  return { id: res.link.id, item: item.id, supplier: res.link.getString('supplier'), pack: res.link.getString('pack'), pack_to_count: res.link.getFloat('pack_to_count'), price_minor: res.link.getInt('price_minor'), preferred: res.link.getBool('preferred') };
}

function itemRemoveOp(ctx, p) {
  const util = u();
  const link = util.byId(ctx.app, 'supplier_items', util.req(p, 'link'));
  if (link === null) throw util.fail(404, 'No such supplier item.', 'not_found', { param: 'link' });
  link.set('active', false);
  ctx.app.save(link);
  L('lib_audit').note(ctx, { collection: 'supplier_items', record: link.id, summary: 'Removed an item from a supplier list' });
  return { id: link.id, removed: true };
}

/** suppliers.ask-order: ask your AI agent to draft an order for this supplier (one ask at a time). */
function askOrderOp(ctx, p) {
  const util = u();
  const rec = supplierRef(ctx, util.req(p, 'supplier'));
  const o = L('lib_outlets').outletOf(ctx, p);
  const note = util.squash(util.text(p, 'note', 1000, ''));
  const r = L('lib_agent').ask(ctx, rec, 'order_draft', { note: 'Outlet ' + o.getString('name') + ' (' + o.id + ')' + (note !== '' ? ': ' + note : ''), outlet: o.id, defer: true });
  L('lib_audit').note(ctx, { collection: 'suppliers', record: rec.id, summary: 'Asked your AI agent to draft an order for ' + rec.getString('name') });
  return { ask: L('lib_agent').view(ctx.app.findRecordById('suppliers', rec.id), 'order_draft'), already: r.open === true };
}

/* ---------------------------------------------------------------- orders */

function poRef(ctx, ref) {
  const util = u();
  const r = String(ref || '').trim();
  if (r === '') throw util.fail(400, 'Give the order id.', 'missing_param', { param: 'order' });
  const po = util.byId(ctx.app, 'purchase_orders', r);
  if (po === null) throw util.fail(404, 'No purchase order ' + r + '. Run orders.list.', 'not_found', { param: 'order' });
  L('lib_outlets').mustSee(ctx, po.getString('outlet'));
  return po;
}

function poSummary(app, po) {
  const util = u();
  const sup = util.byId(app, 'suppliers', po.getString('supplier'));
  const lines = util.jsonOf(po, 'lines', []) || [];
  return {
    id: po.id,
    number: po.getInt('number'),
    outlet: po.getString('outlet'),
    supplier: po.getString('supplier'),
    supplier_name: sup !== null ? sup.getString('name') : '',
    status: po.getString('status'),
    total_minor: po.getInt('total_minor'),
    currency: po.getString('currency'),
    lines: lines.length,
    expected: po.getString('expected'),
    sent_at: po.getString('sent_at'),
    sent_via: po.getString('sent_via'),
    sent_by: po.getString('sent_by'),
    made_by: po.getString('made_by'),
    made_kind: po.getString('made_kind'),
    created: po.getString('created'),
  };
}

function poView(app, po) {
  const util = u();
  const out = poSummary(app, po);
  const sup = util.byId(app, 'suppliers', po.getString('supplier'));
  out.supplier_info = sup !== null ? supplierRow(sup) : null;
  out.lines = util.jsonOf(po, 'lines', []) || [];
  out.note = po.getString('note');
  out.approved_by = po.getString('approved_by');
  out.approved_at = po.getString('approved_at');
  out.received_at = po.getString('received_at');
  const o = util.byId(app, 'outlets', po.getString('outlet'));
  out.outlet_name = o !== null ? o.getString('name') : '';
  out.outlet_address = o !== null ? [o.getString('address'), o.getString('city')].filter((x) => x !== '').join(', ') : '';
  out.receipts = util.findMany(app, 'receipts_in', 'po = {:p}', 'created', 0, { p: po.id }).map(receiptView);
  out.ask = L('lib_agent').view(po, 'order_send');
  const g = L('lib_settings').guards(app);
  out.ceiling_minor = typeof g.po_ceiling_minor[po.getString('outlet')] === 'number' ? g.po_ceiling_minor[po.getString('outlet')] : null;
  return out;
}

function ordersListOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const outlet = L('lib_outlets').pick(ctx, util.str(p, 'outlet', ''));
  if (outlet === null) return { orders: [], currency: I().cur(app) };
  const where = ['outlet = {:o}'];
  const bind = { o: outlet.id };
  const st = util.str(p, 'status', '');
  if (st === 'open') where.push("(status = 'draft' || status = 'proposed' || status = 'approved' || status = 'sent' || status = 'partial')");
  else if (st !== '') {
    where.push('status = {:s}');
    bind.s = st;
  }
  const sup = util.str(p, 'supplier', '');
  if (sup !== '') {
    where.push('supplier = {:sp}');
    bind.sp = supplierRef(ctx, sup).id;
  }
  const pg = util.page(p, 100, 500);
  return { orders: util.findMany(app, 'purchase_orders', where.join(' && '), '-created', pg.limit + pg.offset, bind).slice(pg.offset).map((po) => poSummary(app, po)), currency: I().cur(app) };
}

function ordersGetOp(ctx, p) {
  return poView(ctx.app, poRef(ctx, u().req(p, 'order')));
}

function lineKey() {
  return u().token(8).toLowerCase().replace(/[^a-z0-9]/g, 'x');
}

/** Order lines from params: [{ supplier_item | item, qty_packs | qty (count units), reason? }] for a supplier. */
function readLines(ctx, supplierId, raw) {
  const util = u();
  const app = ctx.app;
  return raw.map((x, i) => {
    const at = 'lines[' + i + ']';
    if (!x || typeof x !== 'object') throw util.fail(400, at + ' is an object.', 'invalid_param', { param: 'lines' });
    let link = null;
    let item = null;
    if (x.supplier_item) {
      link = util.byId(app, 'supplier_items', String(x.supplier_item));
      if (link === null || link.getString('supplier') !== supplierId) throw util.fail(400, at + '.supplier_item is not on this supplier list.', 'invalid_param', { param: 'lines' });
      item = app.findRecordById('stock_items', link.getString('stock_item'));
    } else if (x.item) {
      item = I().itemRef(ctx, String(x.item), 'lines');
      link = util.findOne(app, 'supplier_items', 'supplier = {:s} && stock_item = {:i} && active = true', { s: supplierId, i: item.id });
    } else throw util.fail(400, at + ' needs supplier_item or item.', 'invalid_param', { param: 'lines' });
    const ptc = link !== null && link.getFloat('pack_to_count') > 0 ? link.getFloat('pack_to_count') : 1;
    let packs = Number(x.qty_packs);
    if (!(packs >= 0) && x.qty !== undefined) packs = Math.ceil(Number(x.qty) / ptc - 1e-9);
    if (!(packs >= 0) || !Number.isFinite(packs)) throw util.fail(400, at + '.qty_packs is how many packs (or give qty in count units).', 'invalid_param', { param: 'lines' });
    return {
      key: String(x.key || '') || lineKey(),
      supplier_item: link !== null ? link.id : '',
      stock_item: item.id,
      name: item.getString('name'),
      sku: link !== null ? link.getString('sku') : '',
      pack: link !== null && link.getString('pack') !== '' ? link.getString('pack') : U().qtyText(ptc) + ' ' + item.getString('count_unit'),
      pack_to_count: ptc,
      unit: item.getString('count_unit'),
      qty_packs: U().q(packs),
      price_minor: x.price_minor !== undefined && Number.isInteger(Number(x.price_minor)) ? Number(x.price_minor) : link !== null ? link.getInt('price_minor') : 0,
      reason: util.clip(util.squash(String(x.reason || '')), 600),
      received_packs: Number(x.received_packs) || 0,
    };
  });
}

function totalOf(lines) {
  return lines.reduce((a, l) => a + Math.round(l.qty_packs * l.price_minor), 0);
}

/**
 * orders.draft: a draft order for a supplier at an outlet: the lines given,
 * or the reorder suggestions for that supplier (each with its reason). An
 * open draft for the same supplier is updated (a line for the same item is
 * set, never doubled).
 */
function draftOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const o = L('lib_outlets').outletOf(ctx, p);
  const sup = supplierRef(ctx, util.req(p, 'supplier'));
  const raw = util.list(p, 'lines');
  let lines;
  if (raw === undefined || raw.length === 0) {
    lines = readLines(
      ctx,
      sup.id,
      suggestions(app, o.id)
        .filter((x) => x.supplier === sup.id)
        .map((x) => ({ supplier_item: x.supplier_item, qty_packs: x.packs, reason: x.why })),
    );
    if (lines.length === 0) throw util.fail(409, 'Nothing from ' + sup.getString('name') + ' is under its reorder point at ' + o.getString('name') + '. Give lines to order anyway.', 'nothing_to_order');
  } else lines = readLines(ctx, sup.id, raw);
  let po = util.findOne(app, 'purchase_orders', "outlet = {:o} && supplier = {:s} && status = 'draft'", { o: o.id, s: sup.id });
  const created = po === null;
  const before = created ? null : { lines: util.jsonOf(po, 'lines', []), total_minor: po.getInt('total_minor'), note: po.getString('note') };
  app.runInTransaction((tx) => {
    if (created) {
      po = util.newRecord(tx, 'purchase_orders');
      po.set('outlet', o.id);
      po.set('supplier', sup.id);
      po.set('number', util.nextNumber(tx, 'po:' + o.id));
      po.set('status', 'draft');
      po.set('currency', I().cur(tx));
      po.set('made_by', I().who(ctx));
      po.set('made_kind', ctx.isAgent ? 'agent' : 'person');
      po.set('lines', []);
    }
    const cur = util.jsonOf(po, 'lines', []) || [];
    for (const l of lines) {
      const i = cur.findIndex((c) => c.stock_item === l.stock_item && (c.supplier_item || '') === (l.supplier_item || ''));
      if (i >= 0) cur[i] = Object.assign({}, cur[i], { qty_packs: l.qty_packs, price_minor: l.price_minor, reason: l.reason || cur[i].reason });
      else cur.push(l);
    }
    const kept = cur.filter((l) => l.qty_packs > 0);
    po.set('lines', kept);
    po.set('total_minor', totalOf(kept));
    const note = util.text(p, 'note', 1000, undefined);
    if (note !== undefined) po.set('note', note);
    const exp = util.day(p, 'expected', '');
    if (exp !== '') po.set('expected', exp);
    else if (created && sup.getInt('lead_days') > 0) po.set('expected', util.dayAdd(L('lib_outlets').today(tx, o.id), sup.getInt('lead_days')));
    tx.save(po);
  });
  L('lib_audit').note(ctx, { collection: 'purchase_orders', record: po.id, outlet: o.id, summary: (created ? 'Drafted order ' : 'Updated draft order ') + po.getInt('number') + ' for ' + sup.getString('name') });
  const saved = app.findRecordById('purchase_orders', po.id);
  const out = Object.assign(poSummary(app, saved), { lines_list: lineRows(ctx, saved) });
  out.undo = created ? { collection: 'purchase_orders', id: po.id, created: true } : { collection: 'purchase_orders', id: po.id, before: before };
  return out;
}

/**
 * The lines of an order as your AI agent works with them: the stable line
 * key (receiving and updates name it), the stock item, the supplier's item,
 * the name, packs and pack. Kept whole in its short answer (ctx.agentKeep).
 */
function lineRows(ctx, po) {
  const rows = (u().jsonOf(po, 'lines', []) || []).map((l) => ({ key: l.key, stock_item: l.stock_item || '', supplier_item: l.supplier_item || '', name: l.name, qty_packs: l.qty_packs, pack: l.pack || '' }));
  ctx.agentKeep = { lines_list: rows };
  return rows;
}

/** orders.update: change a draft (lines replace the list; qty_packs 0 drops a line), note or expected day. */
function updateOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const po = poRef(ctx, util.req(p, 'order'));
  if (po.getString('status') !== 'draft') throw util.fail(409, 'Only a draft order changes. This one is ' + po.getString('status') + '.', 'not_draft');
  const before = { lines: util.jsonOf(po, 'lines', []), total_minor: po.getInt('total_minor'), note: po.getString('note'), expected: po.getString('expected') };
  const raw = util.list(p, 'lines');
  if (raw !== undefined) {
    const lines = readLines(ctx, po.getString('supplier'), raw).filter((l) => l.qty_packs > 0);
    po.set('lines', lines);
    po.set('total_minor', totalOf(lines));
  }
  const note = util.text(p, 'note', 1000, undefined);
  if (note !== undefined) po.set('note', note);
  const exp = util.day(p, 'expected', '');
  if (exp !== '') po.set('expected', exp);
  app.save(po);
  L('lib_audit').note(ctx, { collection: 'purchase_orders', record: po.id, outlet: po.getString('outlet'), summary: 'Changed draft order ' + po.getInt('number') });
  return Object.assign(poSummary(app, po), { lines_list: lineRows(ctx, po), undo: { collection: 'purchase_orders', id: po.id, before: before } });
}

/** orders.approve: a draft is approved for sending (from your AI agent: a proposal, automatic only under the outlet's order ceiling). */
function approveOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const po = poRef(ctx, util.req(p, 'order'));
  if (po.getString('status') !== 'draft' && po.getString('status') !== 'proposed') throw util.fail(409, 'Order ' + po.getInt('number') + ' is ' + po.getString('status') + ', not a draft.', 'not_draft');
  if ((util.jsonOf(po, 'lines', []) || []).length === 0) throw util.fail(409, 'The order has no lines.', 'empty_order');
  po.set('status', 'approved');
  po.set('approved_by', I().who(ctx));
  po.set('approved_at', util.nowIso());
  app.save(po);
  L('lib_audit').note(ctx, { collection: 'purchase_orders', record: po.id, outlet: po.getString('outlet'), summary: 'Approved order ' + po.getInt('number') });
  return poView(app, po);
}

function guardApprove(ctx, p, guards) {
  const po = u().byId(ctx.app, 'purchase_orders', String(p.order || ''));
  if (po === null) return { ok: false, reasons: ['No such order.'] };
  const cap = guards.po_ceiling_minor[po.getString('outlet')];
  if (typeof cap !== 'number') return { ok: false, reasons: ['No order ceiling is set for this outlet.'] };
  if (po.getInt('total_minor') > cap) return { ok: false, reasons: ['The order total is over the ceiling of ' + L('lib_money').format(cap, po.getString('currency')) + '.'] };
  return { ok: true, reasons: [] };
}

function previewApprove(ctx, p) {
  const po = u().byId(ctx.app, 'purchase_orders', String(p.order || ''));
  if (po === null) return { label: 'Approve an order' };
  const s = poSummary(ctx.app, po);
  return { label: 'Approve order ' + s.number + ' to ' + s.supplier_name, target: 'purchase_orders:' + po.id, fields: [{ name: 'status', before: s.status, after: 'approved' }, { name: 'total', before: '', after: L('lib_money').format(s.total_minor, s.currency) }], risk: 'medium' };
}

/** orders.send: a person sends an approved order: your AI agent sends it by the supplier's channel and marks it sent (job order_send). */
function sendOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const po = poRef(ctx, util.req(p, 'order'));
  if (po.getString('status') !== 'approved') throw util.fail(409, 'Approve order ' + po.getInt('number') + ' first (it is ' + po.getString('status') + ').', 'not_approved');
  const note = util.squash(util.text(p, 'note', 1000, ''));
  const r = L('lib_agent').ask(ctx, po, 'order_send', { note: note, defer: true });
  L('lib_audit').note(ctx, { collection: 'purchase_orders', record: po.id, outlet: po.getString('outlet'), summary: 'Asked your AI agent to send order ' + po.getInt('number') });
  const out = poView(app, app.findRecordById('purchase_orders', po.id));
  out.already = r.open === true;
  return out;
}

function previewSend(ctx, p) {
  const po = u().byId(ctx.app, 'purchase_orders', String(p.order || ''));
  if (po === null) return { label: 'Send an order' };
  const s = poSummary(ctx.app, po);
  return { label: 'Send order ' + s.number + ' to ' + s.supplier_name, target: 'purchase_orders:' + po.id, fields: [{ name: 'total', before: '', after: L('lib_money').format(s.total_minor, s.currency) }], risk: 'medium' };
}

/** orders.mark-sent: the order went out (by email, WhatsApp, portal or phone): status sent. */
function markSentOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const po = poRef(ctx, util.req(p, 'order'));
  if (po.getString('status') !== 'approved' && po.getString('status') !== 'sent') throw util.fail(409, 'Only an approved order is sent (this one is ' + po.getString('status') + ').', 'not_approved');
  const via = util.oneOf(p, 'via', CHANNELS, 'email');
  po.set('status', 'sent');
  po.set('sent_at', util.nowIso());
  po.set('sent_via', via);
  po.set('sent_by', util.clip(ctx.isAgent ? 'Your AI agent' : I().who(ctx), 160));
  const note = util.text(p, 'note', 1000, undefined);
  if (note !== undefined && note !== '') po.set('note', (po.getString('note') !== '' ? po.getString('note') + '\n' : '') + util.clip(note, 500));
  app.save(po);
  L('lib_agent').end(app, po, 'order_send', 'done', 'Sent by ' + via);
  L('lib_audit').note(ctx, { collection: 'purchase_orders', record: po.id, outlet: po.getString('outlet'), summary: 'Order ' + po.getInt('number') + ' sent by ' + via });
  return poView(app, app.findRecordById('purchase_orders', po.id));
}

function cancelOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const po = poRef(ctx, util.req(p, 'order'));
  const st = po.getString('status');
  if (['draft', 'proposed', 'approved', 'sent'].indexOf(st) < 0) throw util.fail(409, 'Order ' + po.getInt('number') + ' is ' + st + ': it cannot be cancelled.', 'not_cancellable');
  po.set('status', 'cancelled');
  app.save(po);
  L('lib_agent').endAll(app, po, ['order_send'], 'cancelled');
  L('lib_audit').note(ctx, { collection: 'purchase_orders', record: po.id, outlet: po.getString('outlet'), summary: 'Cancelled order ' + po.getInt('number') });
  return poView(app, app.findRecordById('purchase_orders', po.id));
}

/* ------------------------------------------------------------- receiving */

const ISSUES = ['', 'short', 'damaged', 'substituted', 'price'];

function receiptView(r) {
  const util = u();
  return { id: r.id, po: r.getString('po'), outlet: r.getString('outlet'), supplier: r.getString('supplier'), lines: util.jsonOf(r, 'lines', []) || [], credit_request: util.jsonOf(r, 'credit_request', null), credit_status: r.getString('credit_status') || 'none', staff: r.getString('staff'), at: r.getString('at'), note: r.getString('note') };
}

/**
 * receiving.receive: what arrived against an order. lines: [{ key, received
 * (packs), damaged? (packs), price? (per pack, major), substitute? (stock
 * item), note? }]. Short, damaged, substituted and dearer lines become a
 * credit request. close: true closes the order even if short.
 */
function receiveOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const po = poRef(ctx, util.req(p, 'order'));
  if (OPEN_PO.indexOf(po.getString('status')) < 0) throw util.fail(409, 'Order ' + po.getInt('number') + ' is ' + po.getString('status') + ': approve and send it before receiving.', 'not_open');
  const raw = util.list(p, 'lines') || [];
  if (raw.length === 0) throw util.fail(400, 'lines: what arrived, [{ "key": "<line key>", "received": 2 }].', 'missing_param', { param: 'lines' });
  const currency = po.getString('currency') || I().cur(app);
  const lines = util.jsonOf(po, 'lines', []) || [];
  const byKey = {};
  for (const l of lines) byKey[l.key] = l;
  const got = [];
  const credit = [];
  const moves = [];
  raw.forEach((x, i) => {
    const at = 'lines[' + i + ']';
    const l = byKey[String((x && x.key) || '')];
    if (l === undefined) throw util.fail(400, at + '.key is not a line of order ' + po.getInt('number') + '.', 'invalid_param', { param: 'lines' });
    const rec = Number(x.received);
    const dmg = Number(x.damaged) || 0;
    if (!(rec >= 0) || !(dmg >= 0)) throw util.fail(400, at + '.received is the packs that arrived in good order.', 'invalid_param', { param: 'lines' });
    let price = l.price_minor;
    if (x.price !== undefined && x.price !== null && x.price !== '') {
      const v = L('lib_money').toMinor(String(x.price), currency, false);
      if (v === null) throw util.fail(400, at + '.price is the price per pack in ' + currency + '.', 'invalid_amount', { param: 'lines' });
      price = v;
    }
    let target = app.findRecordById('stock_items', l.stock_item);
    let ptc = Number(l.pack_to_count) || 1;
    let issue = '';
    if (x.substitute) {
      const sub = I().itemRef(ctx, String(x.substitute), 'lines');
      if (sub.id !== target.id) {
        issue = 'substituted';
        target = sub;
        const sl = util.findOne(app, 'supplier_items', 'supplier = {:s} && stock_item = {:i} && active = true', { s: po.getString('supplier'), i: sub.id });
        ptc = x.pack_qty !== undefined && Number(x.pack_qty) > 0 ? Number(x.pack_qty) : sl !== null && sl.getFloat('pack_to_count') > 0 ? sl.getFloat('pack_to_count') : 1;
      }
    }
    const left = Math.max(0, (Number(l.qty_packs) || 0) - (Number(l.received_packs) || 0));
    const short = Math.max(0, left - rec - dmg);
    if (issue === '') issue = dmg > 0 ? 'damaged' : short > 0 ? 'short' : price > l.price_minor ? 'price' : '';
    const yieldPct = target.getFloat('yield_pct') > 0 ? target.getFloat('yield_pct') : 100;
    const inStock = rec * ptc * (yieldPct / 100);
    const unitE4 = inStock > 0 ? Math.round((price * 10000) / (ptc * (yieldPct / 100))) : 0;
    got.push({ key: l.key, stock_item: target.id, name: target.getString('name'), ordered: left, received: rec, damaged: dmg, short: short, price_minor: price, po_price_minor: l.price_minor, issue: issue, in_stock: U().q(inStock), unit: target.getString('count_unit'), note: util.clip(util.squash(String(x.note || '')), 300) });
    l.received_packs = U().q((Number(l.received_packs) || 0) + rec + (issue === 'substituted' ? 0 : 0));
    if (short > 0) credit.push({ key: l.key, name: l.name, issue: 'short', qty_packs: short, amount_minor: Math.round(short * l.price_minor) });
    if (dmg > 0) credit.push({ key: l.key, name: l.name, issue: 'damaged', qty_packs: dmg, amount_minor: Math.round(dmg * price) });
    if (issue === 'price' && rec > 0) credit.push({ key: l.key, name: l.name, issue: 'price', qty_packs: rec, amount_minor: Math.round(rec * (price - l.price_minor)) });
    if (issue === 'substituted') credit.push({ key: l.key, name: l.name + ' (substituted by ' + target.getString('name') + ')', issue: 'substituted', qty_packs: rec, amount_minor: 0 });
    if (inStock > 0) moves.push({ item: target.id, outlet: po.getString('outlet'), kind: 'receive', qty: inStock, unit_cost_e4: unitE4, ref_collection: 'receipts_in', ref_line: l.key, reason: 'Order ' + po.getInt('number') });
  });
  const close = util.bool(p, 'close', false);
  let receipt = null;
  app.runInTransaction((tx) => {
    receipt = util.newRecord(tx, 'receipts_in');
    receipt.set('po', po.id);
    receipt.set('outlet', po.getString('outlet'));
    receipt.set('supplier', po.getString('supplier'));
    receipt.set('lines', got);
    const creditTotal = credit.reduce((a, c) => a + c.amount_minor, 0);
    receipt.set('credit_request', credit.length > 0 ? { lines: credit, total_minor: creditTotal, currency: currency } : null);
    receipt.set('credit_status', credit.some((c) => c.amount_minor > 0) ? 'requested' : 'none');
    receipt.set('staff', I().who(ctx));
    receipt.set('at', util.nowIso());
    receipt.set('note', util.clip(util.squash(util.str(p, 'note', '')), 1000));
    tx.save(receipt);
    for (const m of moves) {
      m.ref_id = receipt.id;
      m.key = 'rcv:' + receipt.id + ':' + m.ref_line;
    }
    L('lib_stock_ledger').post(tx, moves, { staff: I().who(ctx) });
    const fresh = tx.findRecordById('purchase_orders', po.id);
    fresh.set('lines', lines);
    const done = lines.every((l) => (Number(l.received_packs) || 0) >= (Number(l.qty_packs) || 0) - 1e-9);
    fresh.set('status', done ? 'received' : close ? 'closed' : 'partial');
    if (done || close) fresh.set('received_at', util.nowIso());
    tx.save(fresh);
    L('lib_events').emit(L('lib_auth').withApp(ctx, tx), 'po.received', { po: po.id, receipt: receipt.id, outlet: po.getString('outlet') });
  });
  L('lib_audit').note(ctx, { collection: 'purchase_orders', record: po.id, outlet: po.getString('outlet'), summary: 'Received against order ' + po.getInt('number') + (credit.length > 0 ? ' with ' + credit.length + ' credit lines' : '') });
  const out = poView(app, app.findRecordById('purchase_orders', po.id));
  out.receipt = receiptView(app.findRecordById('receipts_in', receipt.id));
  return out;
}

function receiptsListOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const outlet = L('lib_outlets').pick(ctx, util.str(p, 'outlet', ''));
  if (outlet === null) return { receipts: [] };
  const where = ['outlet = {:o}'];
  const bind = { o: outlet.id };
  const st = util.str(p, 'credit', '');
  if (st !== '') {
    where.push('credit_status = {:c}');
    bind.c = st;
  }
  return { receipts: util.findMany(app, 'receipts_in', where.join(' && '), '-created', util.int(p, 'limit', 50, 1, 500), bind).map(receiptView) };
}

function receiptGetOp(ctx, p) {
  const util = u();
  const r = util.byId(ctx.app, 'receipts_in', util.req(p, 'receipt'));
  if (r === null) throw util.fail(404, 'No such receipt.', 'not_found', { param: 'receipt' });
  L('lib_outlets').mustSee(ctx, r.getString('outlet'));
  return receiptView(r);
}

/** receiving.credit: the supplier answered a credit request (received or refused). */
function creditOp(ctx, p) {
  const util = u();
  const r = util.byId(ctx.app, 'receipts_in', util.req(p, 'receipt'));
  if (r === null) throw util.fail(404, 'No such receipt.', 'not_found', { param: 'receipt' });
  L('lib_outlets').mustSee(ctx, r.getString('outlet'));
  const st = util.oneOf(p, 'status', ['requested', 'received', 'refused'], '');
  if (st === '') throw util.fail(400, 'status is received or refused.', 'missing_param', { param: 'status' });
  r.set('credit_status', st);
  ctx.app.save(r);
  L('lib_audit').note(ctx, { collection: 'receipts_in', record: r.id, outlet: r.getString('outlet'), summary: 'Credit request ' + st });
  return receiptView(r);
}

function previewItemSave(ctx, p) {
  const util = u();
  const sup = util.byId(ctx.app, 'suppliers', String(p.supplier || '')) || util.findOne(ctx.app, 'suppliers', 'name = {:n}', { n: String(p.supplier || '') });
  const it = I().nameOfItem(ctx.app, p.item);
  const link = sup !== null && it !== null ? util.findOne(ctx.app, 'supplier_items', 'supplier = {:s} && stock_item = {:i} && active = true', { s: sup.id, i: it.id }) : null;
  const cur = I().cur(ctx.app);
  const fields = [];
  if (p.price !== undefined && p.price !== '') fields.push({ name: 'price', before: link !== null ? L('lib_money').format(link.getInt('price_minor'), cur) : '', after: cur + ' ' + String(p.price) });
  for (const k of ['pack', 'pack_qty', 'sku', 'preferred']) if (p[k] !== undefined && p[k] !== '') fields.push({ name: k, before: '', after: String(p[k]) });
  return { label: (it !== null ? it.getString('name') : String(p.item || '')) + ' from ' + (sup !== null ? sup.getString('name') : String(p.supplier || '')), target: link !== null ? 'supplier_items:' + link.id : '', fields: fields, risk: 'medium' };
}

/**
 * order_draft's line for the person who asked (lib_agent summary): the draft
 * order's number, supplier, lines with packs, total and expected day.
 */
function askResult(ctx, supplierRec, opName, params, answer) {
  const a = answer && typeof answer === 'object' ? answer : null;
  if (a === null || !a.id) return '';
  const lines = (a.lines_list || []).map((l) => l.qty_packs + ' x ' + (l.pack || '') + ' ' + l.name).join(', ');
  const total = typeof a.total_minor === 'number' && a.currency ? L('lib_money').format(a.total_minor, a.currency) : '';
  return 'Draft order ' + (a.number ? 'PO ' + a.number + ' ' : '') + 'to ' + (a.supplier_name || supplierRec.getString('name')) + ': ' + (lines !== '' ? lines : (a.lines || 0) + ' lines') + (total !== '' ? ', ' + total : '') + (a.expected ? ', expected ' + a.expected : '') + '. Approve and send it from the order.';
}

module.exports = {
  askResult: askResult,
  CHANNELS: CHANNELS,
  previewItemSave: previewItemSave,
  supplierRef: supplierRef,
  supplierRow: supplierRow,
  suggestions: suggestions,
  suggestionFor: suggestionFor,
  reorder: reorder,
  reorderOp: reorderOp,
  onOrderAt: onOrderAt,
  suppliersListOp: suppliersListOp,
  supplierGetOp: supplierGetOp,
  supplierAddOp: supplierAddOp,
  supplierUpdateOp: supplierUpdateOp,
  supplierArchiveOp: supplierArchiveOp,
  linkSupplier: linkSupplier,
  setPrice: setPrice,
  itemSaveOp: itemSaveOp,
  itemRemoveOp: itemRemoveOp,
  askOrderOp: askOrderOp,
  poRef: poRef,
  poSummary: poSummary,
  poView: poView,
  ordersListOp: ordersListOp,
  ordersGetOp: ordersGetOp,
  draftOp: draftOp,
  updateOp: updateOp,
  approveOp: approveOp,
  guardApprove: guardApprove,
  previewApprove: previewApprove,
  sendOp: sendOp,
  previewSend: previewSend,
  markSentOp: markSentOp,
  cancelOp: cancelOp,
  receiveOp: receiveOp,
  receiptsListOp: receiptsListOp,
  receiptGetOp: receiptGetOp,
  creditOp: creditOp,
  ISSUES: ISSUES,
};
