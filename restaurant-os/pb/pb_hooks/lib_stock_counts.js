/// <reference path="../pb_data/types.d.ts" />
/**
 * The physical side of stock: counts, waste, transfers between outlets and
 * prep lists.
 *
 * Counts: a count sheet lists the items in shelf order (storage area, then
 * shelf); each line takes several units (2 cases and 3 each, half a
 * bottle), saved as it is typed. A blind count hides what the books expect
 * from the counters. Posting writes one count move per counted item (the
 * difference to the books at that moment, key count:<count>:<item>); items
 * left blank are not touched (a partial count). Your AI agent may start a
 * count, never enter or post one.
 *
 * Waste: a stock item or a dish (its recipe) with a reason, one move per
 * item (key waste:<entry>:<item>); removing an entry reverses its moves.
 *
 * Transfers: the sending outlet writes transfer_out moves; the receiving
 * outlet confirms (transfer_in at the same unit cost); cancelling before
 * that puts the stock back.
 *
 * Prep lists: prep items made in house with a par at the outlet; make = par
 * less on hand. Marking a batch done writes prep_make for the prep item (at
 * its recipe's cost) and prep_use for its ingredients.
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

const WASTE_REASONS = ['spoiled', 'dropped', 'overcooked', 'returned', 'expired', 'other'];

/** Physical work on a device needs a person switched in (attribution matters for waste and counts). */
function needPerson(ctx) {
  if (ctx.device !== null && ctx.device !== undefined && !ctx.staffId) throw u().fail(401, 'Switch in with your PIN first.', 'device_locked');
}

function probe(rec) {
  return { count_unit: rec.getString('count_unit'), units: u().jsonOf(rec, 'units', []) || [], density_g_per_ml: rec.getFloat('density_g_per_ml') };
}

/* ---------------------------------------------------------------- counts */

function countRef(ctx, ref) {
  const util = u();
  const r = util.byId(ctx.app, 'counts', String(ref || '').trim());
  if (r === null) throw util.fail(404, 'No count ' + ref + '. Run counts.list.', 'not_found', { param: 'count' });
  L('lib_outlets').mustSee(ctx, r.getString('outlet'));
  return r;
}

function countSummary(r) {
  const lines = u().jsonOf(r, 'lines', []) || [];
  return { id: r.id, outlet: r.getString('outlet'), name: r.getString('name'), status: r.getString('status'), blind: r.getBool('blind'), areas: u().jsonOf(r, 'areas', []) || [], items: lines.length, counted: lines.filter((l) => l.counted !== null && l.counted !== undefined).length, started_by: r.getString('started_by'), created: r.getString('created'), done_at: r.getString('done_at'), posted_by: r.getString('posted_by'), day: r.getString('day') };
}

function countView(ctx, r) {
  const util = u();
  const out = countSummary(r);
  const hide = r.getBool('blind') && r.getString('status') === 'open' && !ctx.isAgent && !L('lib_auth').can(ctx, 'stock', 'full');
  const on = r.getString('status') === 'open' ? L('lib_stock_ledger').levelsAt(ctx.app, r.getString('outlet')) : {};
  out.lines = (util.jsonOf(r, 'lines', []) || []).map((l) => {
    const x = Object.assign({}, l);
    if (r.getString('status') === 'open') x.book = U().q(on[l.stock_item] || 0);
    if (hide) {
      delete x.expected;
      delete x.book;
    }
    return x;
  });
  out.hidden = hide;
  out.currency = I().cur(ctx.app);
  return out;
}

function countsListOp(ctx, p) {
  const util = u();
  const outlet = L('lib_outlets').pick(ctx, util.str(p, 'outlet', ''));
  if (outlet === null) return { counts: [] };
  const st = util.str(p, 'status', '');
  return { counts: util.findMany(ctx.app, 'counts', 'outlet = {:o}' + (st !== '' ? ' && status = {:s}' : ''), '-created', util.int(p, 'limit', 50, 1, 500), { o: outlet.id, s: st }).map(countSummary) };
}

function countGetOp(ctx, p) {
  return countView(ctx, countRef(ctx, u().req(p, 'count')));
}

/** The units offered on a count sheet: the count unit, its smaller sibling, and the item's own named units (four at most). */
function countUnits(it) {
  const SIB = { kg: 'g', l: 'ml', lb: 'oz' };
  const cu = U().norm(it.count_unit);
  const out = [cu];
  for (const x of U().unitsOf(it)) if (out.indexOf(x.name) < 0 && !U().isStd(x.name)) out.push(x.name);
  if (SIB[cu] !== undefined && out.indexOf(SIB[cu]) < 0) out.push(SIB[cu]);
  return out.slice(0, 4);
}

/** counts.start: a count sheet of the outlet's items in shelf order (areas: storage names; empty = everything). */
function countStartOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const o = L('lib_outlets').outletOf(ctx, p);
  const areas = (util.list(p, 'areas') || []).map((x) => String(x || '').trim()).filter((x) => x !== '');
  const on = L('lib_stock_ledger').levelsAt(app, o.id);
  const rows = util.rows(app, 'SELECT id, name, storage, shelf, count_unit, units, density_g_per_ml, cost_e4 FROM stock_items WHERE active = TRUE ORDER BY storage, shelf, name', { id: '', name: '', storage: '', shelf: 0, count_unit: '', units: '', density_g_per_ml: -0, cost_e4: 0 });
  const lines = rows
    .filter((r) => areas.length === 0 || areas.indexOf(r.storage) >= 0)
    .map((r) => {
      const it = { count_unit: r.count_unit, units: L('lib_stock_cost').parse(r.units, []), density_g_per_ml: r.density_g_per_ml };
      return { stock_item: r.id, name: r.name, storage: r.storage, shelf: r.shelf, count_unit: r.count_unit, units: countUnits(it), parts: [], counted: null, expected: U().q(on[r.id] || 0), cost_e4: r.cost_e4, by: '', at: '' };
    });
  if (lines.length === 0) throw util.fail(409, 'No stock items to count' + (areas.length > 0 ? ' in ' + areas.join(', ') : '') + '.', 'nothing_to_count');
  const r = util.newRecord(app, 'counts');
  r.set('outlet', o.id);
  r.set('name', util.clip(util.squash(util.str(p, 'name', '')) || (areas.length > 0 ? areas.join(', ') : 'Full count'), 120));
  r.set('status', 'open');
  r.set('blind', util.bool(p, 'blind', false));
  r.set('areas', areas);
  r.set('lines', lines);
  r.set('started_by', I().who(ctx));
  r.set('day', L('lib_outlets').today(app, o.id));
  r.set('agent_made', ctx.isAgent === true);
  app.save(r);
  L('lib_audit').note(ctx, { collection: 'counts', record: r.id, outlet: o.id, summary: 'Started count ' + r.getString('name') });
  return Object.assign(countSummary(r), { undo: { collection: 'counts', id: r.id, cancel: true } });
}

/**
 * counts.enter: counted quantities, saved as they are typed. lines: [{
 * stock_item, parts: [{ unit, qty }] }] (several units add up; an empty
 * parts list clears the line).
 */
function countEnterOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  needPerson(ctx);
  const r = countRef(ctx, util.req(p, 'count'));
  if (r.getString('status') !== 'open') throw util.fail(409, 'This count is ' + r.getString('status') + '.', 'count_closed');
  const raw = util.list(p, 'lines') || [];
  if (raw.length === 0) throw util.fail(400, 'lines: [{ "stock_item": "<id>", "parts": [{ "unit": "case", "qty": 2 }] }].', 'missing_param', { param: 'lines' });
  const lines = util.jsonOf(r, 'lines', []) || [];
  const idx = {};
  lines.forEach((l, i) => (idx[l.stock_item] = i));
  const now = util.nowIso();
  const by = I().who(ctx);
  raw.forEach((x, i) => {
    const at = 'lines[' + i + ']';
    const k = idx[String((x && x.stock_item) || '')];
    if (k === undefined) throw util.fail(400, at + '.stock_item is not on this count sheet.', 'invalid_param', { param: 'lines' });
    const l = lines[k];
    const parts = Array.isArray(x.parts) ? x.parts : x.qty !== undefined ? [{ unit: x.unit || l.count_unit, qty: x.qty }] : [];
    if (parts.length === 0) {
      l.parts = [];
      l.counted = null;
      l.by = by;
      l.at = now;
      return;
    }
    const it = probe(app.findRecordById('stock_items', l.stock_item));
    let total = 0;
    const clean = parts.map((pt, j) => {
      const q = Number(pt && pt.qty);
      if (!(q >= 0) || !Number.isFinite(q)) throw util.fail(400, at + '.parts[' + j + '].qty is 0 or more.', 'invalid_param', { param: 'lines' });
      const unit = U().norm((pt && pt.unit) || l.count_unit);
      const c = U().toCount(it, q, unit);
      if (c === null) throw util.fail(400, at + ': ' + unit + ' does not convert to ' + l.count_unit + '.', 'no_conversion', { param: 'lines' });
      total += c;
      return { unit: unit, qty: U().q(q) };
    });
    l.parts = clean;
    l.counted = U().q(total);
    l.by = by;
    l.at = now;
  });
  r.set('lines', lines);
  app.save(r);
  ctx.audited = true;
  return countView(ctx, r);
}

/** counts.post: the counted lines become count moves (difference to the books now); the count is done. */
function countPostOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const r = countRef(ctx, util.req(p, 'count'));
  if (r.getString('status') !== 'open') throw util.fail(409, 'This count is ' + r.getString('status') + '.', 'count_closed');
  const lines = util.jsonOf(r, 'lines', []) || [];
  const counted = lines.filter((l) => l.counted !== null && l.counted !== undefined);
  if (counted.length === 0) throw util.fail(409, 'Nothing is counted yet.', 'nothing_counted');
  const outlet = r.getString('outlet');
  let n = 0;
  let value = 0;
  app.runInTransaction((tx) => {
    const on = L('lib_stock_ledger').levelsAt(tx, outlet);
    const moves = [];
    for (const l of counted) {
      const book = on[l.stock_item] || 0;
      const diff = U().q(l.counted - book);
      l.book_at_post = U().q(book);
      l.diff = diff;
      if (diff === 0) continue;
      moves.push({ item: l.stock_item, outlet: outlet, kind: 'count', qty: diff, ref_collection: 'counts', ref_id: r.id, ref_line: l.stock_item, key: 'count:' + r.id + ':' + l.stock_item, reason: r.getString('name') });
    }
    const res = L('lib_stock_ledger').post(tx, moves, { staff: I().who(ctx) });
    n = res.moves.length;
    for (const m of res.moves) value += m.getInt('cost_minor');
    L('lib_stock').after(tx, ctx, res);
    const fresh = tx.findRecordById('counts', r.id);
    fresh.set('lines', lines);
    fresh.set('status', 'done');
    fresh.set('done_at', util.nowIso());
    fresh.set('posted_by', I().who(ctx));
    tx.save(fresh);
  });
  L('lib_audit').note(ctx, { collection: 'counts', record: r.id, outlet: outlet, summary: 'Posted count ' + r.getString('name') + ': ' + n + ' adjustments, ' + L('lib_money').format(value, I().cur(app)) });
  const out = countView(ctx, app.findRecordById('counts', r.id));
  out.adjustments = n;
  out.value_minor = value;
  return out;
}

function countCancelOp(ctx, p) {
  const util = u();
  const r = countRef(ctx, util.req(p, 'count'));
  if (r.getString('status') !== 'open') throw util.fail(409, 'This count is ' + r.getString('status') + '.', 'count_closed');
  r.set('status', 'cancelled');
  ctx.app.save(r);
  L('lib_audit').note(ctx, { collection: 'counts', record: r.id, outlet: r.getString('outlet'), summary: 'Cancelled count ' + r.getString('name') });
  return countSummary(r);
}

/* ----------------------------------------------------------------- waste */

function wasteView(app, r) {
  const util = u();
  let name = '';
  let unit = r.getString('unit');
  if (r.getString('stock_item') !== '') {
    const it = util.byId(app, 'stock_items', r.getString('stock_item'));
    name = it !== null ? it.getString('name') : '';
  } else if (r.getString('menu_item') !== '') {
    const mi = util.byId(app, 'menu_items', r.getString('menu_item'));
    name = mi !== null ? mi.getString('name') : '';
  }
  return { id: r.id, outlet: r.getString('outlet'), stock_item: r.getString('stock_item'), menu_item: r.getString('menu_item'), name: name, qty: r.getFloat('qty'), unit: unit, reason: r.getString('reason'), cost_minor: r.getInt('cost_minor'), staff: r.getString('staff'), at: r.getString('at'), day: r.getString('day'), note: r.getString('note'), reversed: r.getBool('reversed') };
}

/** waste.log: a stock item or a dish thrown away, with a reason. */
function wasteLogOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  needPerson(ctx);
  const o = L('lib_outlets').outletOf(ctx, p);
  const reason = util.oneOf(p, 'reason', WASTE_REASONS, '');
  if (reason === '') throw util.fail(400, 'reason is one of ' + WASTE_REASONS.join(', ') + '.', 'missing_param', { param: 'reason' });
  const qty = util.num(p, 'qty', { min: 0 });
  if (qty === null || qty <= 0) throw util.fail(400, 'qty is how much was thrown away (more than 0).', 'missing_param', { param: 'qty' });
  const itemRef = util.str(p, 'item', '');
  const dishRef = util.str(p, 'dish', '');
  if ((itemRef === '') === (dishRef === '')) throw util.fail(400, 'Give --item (a stock item) or --dish (a menu item), one of them.', 'missing_param', { param: 'item' });
  const acc = {};
  let unit = '';
  let stockId = '';
  let dishId = '';
  if (itemRef !== '') {
    const rec = I().itemRef(ctx, itemRef);
    unit = U().norm(util.str(p, 'unit', '') || rec.getString('count_unit'));
    const c = U().toCount(probe(rec), qty, unit);
    if (c === null) throw util.fail(400, unit + ' does not convert to ' + rec.getString('count_unit') + '.', 'no_conversion', { param: 'unit' });
    acc[rec.id] = c;
    stockId = rec.id;
  } else {
    const mi = L('lib_menu_items').itemRef(ctx, dishRef);
    const C = L('lib_stock_cost');
    const cx = C.context(app, false);
    const r = cx.forItem(mi.id);
    if (r === null) throw util.fail(409, mi.name + ' has no recipe yet: log its ingredients, or cost the dish first.', 'no_recipe', { param: 'dish' });
    C.explode(cx, r, qty / (r.yield_qty > 0 ? r.yield_qty : 1), acc);
    unit = 'portion';
    dishId = mi.id;
  }
  let rec = null;
  let value = 0;
  app.runInTransaction((tx) => {
    rec = util.newRecord(tx, 'waste');
    rec.set('outlet', o.id);
    rec.set('stock_item', stockId);
    rec.set('menu_item', dishId);
    rec.set('qty', U().q(qty));
    rec.set('unit', unit);
    rec.set('reason', reason);
    rec.set('staff', I().who(ctx));
    rec.set('at', util.nowIso());
    rec.set('day', L('lib_outlets').today(tx, o.id));
    rec.set('note', util.clip(util.squash(util.str(p, 'note', '')), 300));
    rec.set('reversed', false);
    tx.save(rec);
    const moves = Object.keys(acc)
      .filter((k) => acc[k] > 0)
      .map((k) => ({ item: k, outlet: o.id, kind: 'waste', qty: -acc[k], ref_collection: 'waste', ref_id: rec.id, ref_line: k, key: 'waste:' + rec.id + ':' + k, reason: reason }));
    const res = L('lib_stock_ledger').post(tx, moves, { staff: I().who(ctx) });
    for (const m of res.moves) value -= m.getInt('cost_minor');
    rec.set('cost_minor', value);
    tx.save(rec);
    L('lib_stock').after(tx, ctx, res);
  });
  L('lib_audit').note(ctx, { collection: 'waste', record: rec.id, outlet: o.id, summary: 'Waste: ' + U().qtyText(qty) + ' ' + unit + ' (' + reason + ')' });
  return wasteView(app, app.findRecordById('waste', rec.id));
}

function wasteRemoveOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const r = util.byId(app, 'waste', util.req(p, 'entry'));
  if (r === null) throw util.fail(404, 'No such waste entry.', 'not_found', { param: 'entry' });
  L('lib_outlets').mustSee(ctx, r.getString('outlet'));
  if (r.getBool('reversed')) throw util.fail(409, 'This entry was removed already.', 'removed');
  app.runInTransaction((tx) => {
    L('lib_stock_ledger').reverse(tx, L('lib_stock_ledger').movesOf(tx, 'waste', r.id, 'waste'), { reason: 'Waste entry removed', staff: I().who(ctx) });
    const fresh = tx.findRecordById('waste', r.id);
    fresh.set('reversed', true);
    tx.save(fresh);
  });
  L('lib_audit').note(ctx, { collection: 'waste', record: r.id, outlet: r.getString('outlet'), summary: 'Removed a waste entry' });
  return wasteView(app, app.findRecordById('waste', r.id));
}

/** waste.list: entries of a period with totals by reason and by day. */
function wasteListOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const outlet = L('lib_outlets').pick(ctx, util.str(p, 'outlet', ''));
  const cur = I().cur(app);
  if (outlet === null) return { entries: [], by_reason: [], by_day: [], total_minor: 0, currency: cur };
  const today = L('lib_outlets').today(app, outlet.id);
  const to = util.day(p, 'to', '') || today;
  const from = util.day(p, 'from', '') || util.dayAdd(to, -13);
  const recs = util.findMany(app, 'waste', 'outlet = {:o} && day >= {:f} && day <= {:t} && reversed = false', '-at', 500, { o: outlet.id, f: from, t: to });
  const byReason = {};
  const byDay = {};
  let total = 0;
  for (const r of recs) {
    const c = r.getInt('cost_minor');
    total += c;
    byReason[r.getString('reason')] = (byReason[r.getString('reason')] || 0) + c;
    byDay[r.getString('day')] = (byDay[r.getString('day')] || 0) + c;
  }
  const days = [];
  for (let d = from; d <= to; d = util.dayAdd(d, 1)) days.push({ day: d, cost_minor: byDay[d] || 0 });
  return { from: from, to: to, currency: cur, total_minor: total, entries: recs.map((r) => wasteView(app, r)), by_reason: WASTE_REASONS.map((k) => ({ reason: k, cost_minor: byReason[k] || 0 })), by_day: days };
}

/* ------------------------------------------------------------- transfers */

function xferView(app, r) {
  const util = u();
  const from = util.byId(app, 'outlets', r.getString('from_outlet'));
  const to = util.byId(app, 'outlets', r.getString('to_outlet'));
  return { id: r.id, number: r.getInt('number'), from_outlet: r.getString('from_outlet'), from_name: from !== null ? from.getString('name') : '', to_outlet: r.getString('to_outlet'), to_name: to !== null ? to.getString('name') : '', status: r.getString('status'), lines: util.jsonOf(r, 'lines', []) || [], value_minor: r.getInt('value_minor'), sent_by: r.getString('sent_by'), sent_at: r.getString('sent_at'), received_by: r.getString('received_by'), received_at: r.getString('received_at'), note: r.getString('note') };
}

function xferRef(ctx, ref) {
  const util = u();
  const r = util.byId(ctx.app, 'transfers', String(ref || '').trim());
  if (r === null) throw util.fail(404, 'No transfer ' + ref + '. Run transfers.list.', 'not_found', { param: 'transfer' });
  return r;
}

function xferListOp(ctx, p) {
  const util = u();
  const outlet = L('lib_outlets').pick(ctx, util.str(p, 'outlet', ''));
  if (outlet === null) return { transfers: [] };
  return { transfers: util.findMany(ctx.app, 'transfers', 'from_outlet = {:o} || to_outlet = {:o}', '-created', util.int(p, 'limit', 50, 1, 500), { o: outlet.id }).map((r) => xferView(ctx.app, r)) };
}

/** transfers.send: stock leaves this outlet for another (the other outlet confirms with transfers.receive). */
function xferSendOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const from = L('lib_outlets').outletOf(ctx, p);
  const to = L('lib_outlets').pick(ctx, util.req(p, 'to'));
  if (to === null || to.id === from.id) throw util.fail(400, 'to is another outlet.', 'invalid_param', { param: 'to' });
  const raw = util.list(p, 'lines') || [];
  if (raw.length === 0) throw util.fail(400, 'lines: [{ "item": "<id>", "qty": 2, "unit": "kg" }].', 'missing_param', { param: 'lines' });
  const lines = raw.map((x, i) => {
    const rec = I().itemRef(ctx, String((x && x.item) || ''), 'lines');
    const unit = U().norm((x && x.unit) || rec.getString('count_unit'));
    const q = Number(x && x.qty);
    if (!(q > 0)) throw util.fail(400, 'lines[' + i + '].qty is more than 0.', 'invalid_param', { param: 'lines' });
    const c = U().toCount(probe(rec), q, unit);
    if (c === null) throw util.fail(400, 'lines[' + i + ']: ' + unit + ' does not convert to ' + rec.getString('count_unit') + '.', 'no_conversion', { param: 'lines' });
    return { stock_item: rec.id, name: rec.getString('name'), qty: U().q(c), unit: rec.getString('count_unit'), unit_cost_e4: rec.getInt('cost_e4') };
  });
  let r = null;
  app.runInTransaction((tx) => {
    r = util.newRecord(tx, 'transfers');
    r.set('from_outlet', from.id);
    r.set('to_outlet', to.id);
    r.set('number', util.nextNumber(tx, 'transfer'));
    r.set('status', 'sent');
    r.set('lines', lines);
    r.set('sent_by', I().who(ctx));
    r.set('sent_at', util.nowIso());
    r.set('note', util.clip(util.squash(util.str(p, 'note', '')), 500));
    tx.save(r);
    const res = L('lib_stock_ledger').post(
      tx,
      lines.map((l) => ({ item: l.stock_item, outlet: from.id, kind: 'transfer_out', qty: -l.qty, ref_collection: 'transfers', ref_id: r.id, ref_line: l.stock_item, key: 'xfer:' + r.id + ':' + l.stock_item + ':out', reason: 'To ' + to.getString('name') })),
      { staff: I().who(ctx) },
    );
    r.set('value_minor', -res.moves.reduce((a, m) => a + m.getInt('cost_minor'), 0));
    tx.save(r);
    L('lib_stock').after(tx, ctx, res);
  });
  L('lib_audit').note(ctx, { collection: 'transfers', record: r.id, outlet: from.id, summary: 'Sent transfer ' + r.getInt('number') + ' to ' + to.getString('name') });
  return xferView(app, app.findRecordById('transfers', r.id));
}

/** transfers.receive: the receiving outlet confirms what arrived. */
function xferReceiveOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const r = xferRef(ctx, util.req(p, 'transfer'));
  L('lib_outlets').mustSee(ctx, r.getString('to_outlet'));
  if (r.getString('status') !== 'sent') throw util.fail(409, 'Transfer ' + r.getInt('number') + ' is ' + r.getString('status') + '.', 'not_sent');
  const lines = util.jsonOf(r, 'lines', []) || [];
  app.runInTransaction((tx) => {
    L('lib_stock_ledger').post(
      tx,
      lines.map((l) => ({ item: l.stock_item, outlet: r.getString('to_outlet'), kind: 'transfer_in', qty: l.qty, unit_cost_e4: l.unit_cost_e4 || undefined, ref_collection: 'transfers', ref_id: r.id, ref_line: l.stock_item, key: 'xfer:' + r.id + ':' + l.stock_item + ':in', reason: 'From transfer ' + r.getInt('number') })),
      { staff: I().who(ctx) },
    );
    const fresh = tx.findRecordById('transfers', r.id);
    fresh.set('status', 'received');
    fresh.set('received_by', I().who(ctx));
    fresh.set('received_at', util.nowIso());
    tx.save(fresh);
  });
  L('lib_audit').note(ctx, { collection: 'transfers', record: r.id, outlet: r.getString('to_outlet'), summary: 'Received transfer ' + r.getInt('number') });
  return xferView(app, app.findRecordById('transfers', r.id));
}

function xferCancelOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const r = xferRef(ctx, util.req(p, 'transfer'));
  L('lib_outlets').mustSee(ctx, r.getString('from_outlet'));
  if (r.getString('status') !== 'sent') throw util.fail(409, 'Transfer ' + r.getInt('number') + ' is ' + r.getString('status') + '.', 'not_sent');
  app.runInTransaction((tx) => {
    L('lib_stock_ledger').reverse(tx, L('lib_stock_ledger').movesOf(tx, 'transfers', r.id, 'transfer_out'), { reason: 'Transfer cancelled', staff: I().who(ctx) });
    const fresh = tx.findRecordById('transfers', r.id);
    fresh.set('status', 'cancelled');
    tx.save(fresh);
  });
  L('lib_audit').note(ctx, { collection: 'transfers', record: r.id, outlet: r.getString('from_outlet'), summary: 'Cancelled transfer ' + r.getInt('number') });
  return xferView(app, app.findRecordById('transfers', r.id));
}

/* ------------------------------------------------------------------ prep */

/** The prep lines from par: prep items with a par at the outlet (make = par less on hand). */
function prepFromPar(app, outletId) {
  const C = L('lib_stock_cost');
  const on = L('lib_stock_ledger').levelsAt(app, outletId);
  const out = [];
  for (const r of u().rows(app, "SELECT id, name, count_unit, par, storage FROM stock_items WHERE active = TRUE AND kind = 'prep' ORDER BY storage, shelf, name", { id: '', name: '', count_unit: '', par: '', storage: '' })) {
    const par = (C.parse(r.par, {}) || {})[outletId];
    if (!par || typeof par.par !== 'number') continue;
    const have = U().q(on[r.id] || 0);
    const make = U().q(Math.max(0, par.par - have));
    out.push({ stock_item: r.id, name: r.name, unit: r.count_unit, storage: r.storage, par: par.par, on_hand: have, make: make, done: 0, done_at: '', by: '' });
  }
  return out;
}

function prepView(app, outletId, day, rec) {
  const util = u();
  const C = L('lib_stock_cost');
  const cx = C.context(app, false);
  const lines = rec !== null ? util.jsonOf(rec, 'lines', []) || [] : prepFromPar(app, outletId);
  const on = L('lib_stock_ledger').levelsAt(app, outletId);
  return {
    id: rec !== null ? rec.id : '',
    outlet: outletId,
    day: day,
    saved: rec !== null,
    made_by: rec !== null ? rec.getString('made_by') : '',
    lines: lines.map((l) => {
      const r = cx.forStock(l.stock_item);
      return Object.assign({}, l, { on_hand_now: U().q(on[l.stock_item] || 0), recipe: r !== null ? r.id : '', ingredients: r !== null ? r.lines.length : 0 });
    }),
  };
}

function prepTodayOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const o = L('lib_outlets').pick(ctx, util.str(p, 'outlet', ''));
  if (o === null) return { id: '', outlet: '', day: '', saved: false, lines: [] };
  const day = util.day(p, 'day', '') || L('lib_outlets').today(app, o.id);
  const rec = util.findOne(app, 'prep_lists', 'outlet = {:o} && day = {:d}', { o: o.id, d: day });
  return prepView(app, o.id, day, rec);
}

/** prep.make: today's prep list from par (an existing list keeps what is done and refreshes the rest). */
function prepMakeOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const o = L('lib_outlets').outletOf(ctx, p);
  const day = util.day(p, 'day', '') || L('lib_outlets').today(app, o.id);
  let rec = util.findOne(app, 'prep_lists', 'outlet = {:o} && day = {:d}', { o: o.id, d: day });
  const created = rec === null;
  const before = created ? null : { lines: util.jsonOf(rec, 'lines', []) };
  const fresh = prepFromPar(app, o.id);
  if (created) {
    rec = util.newRecord(app, 'prep_lists');
    rec.set('outlet', o.id);
    rec.set('day', day);
    rec.set('made_from', 'par');
    rec.set('lines', fresh);
  } else {
    const old = util.jsonOf(rec, 'lines', []) || [];
    const done = {};
    for (const l of old) done[l.stock_item] = l;
    rec.set(
      'lines',
      fresh.map((l) => (done[l.stock_item] && done[l.stock_item].done > 0 ? Object.assign(l, { done: done[l.stock_item].done, done_at: done[l.stock_item].done_at, by: done[l.stock_item].by }) : l)),
    );
  }
  rec.set('made_by', I().who(ctx));
  app.save(rec);
  L('lib_audit').note(ctx, { collection: 'prep_lists', record: rec.id, outlet: o.id, summary: 'Prep list for ' + day });
  return Object.assign({ id: rec.id, outlet: o.id, day: day, lines: (util.jsonOf(rec, 'lines', []) || []).length }, { undo: created ? { collection: 'prep_lists', id: rec.id, created: true } : { collection: 'prep_lists', id: rec.id, before: before } });
}

/** prep.done: a batch of a prep item made (default the amount to make): prep_make for it, prep_use for its ingredients. */
function prepDoneOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  needPerson(ctx);
  const rec = util.byId(app, 'prep_lists', util.req(p, 'list'));
  if (rec === null) throw util.fail(404, 'No such prep list.', 'not_found', { param: 'list' });
  L('lib_outlets').mustSee(ctx, rec.getString('outlet'));
  const item = I().itemRef(ctx, util.req(p, 'item'));
  const lines = util.jsonOf(rec, 'lines', []) || [];
  const l = lines.filter((x) => x.stock_item === item.id)[0];
  if (l === undefined) throw util.fail(400, item.getString('name') + ' is not on this prep list.', 'invalid_param', { param: 'item' });
  const qty = util.num(p, 'qty', { min: 0 });
  const made = qty !== null ? qty : Math.max(0, l.make - (l.done || 0));
  if (!(made > 0)) throw util.fail(409, 'Nothing left to make of ' + l.name + '.', 'nothing_to_make');
  const C = L('lib_stock_cost');
  const cx = C.context(app, false);
  const r = cx.forStock(item.id);
  const outlet = rec.getString('outlet');
  const n = util.count(app, "SELECT COUNT(*) AS n FROM stock_moves WHERE ref_collection = 'prep_lists' AND ref_id = {:r} AND item = {:i} AND kind = 'prep_make'", { r: rec.id, i: item.id });
  app.runInTransaction((tx) => {
    const moves = [];
    let unitE4 = 0;
    if (r !== null) {
      const uc = C.unitCost(cx, item.id, {});
      unitE4 = Math.round(uc.e4);
      const y = C.yieldCount(cx, r);
      if (y !== null && y > 0) {
        const use = C.explode(cx, r, made / y, {});
        for (const sid of Object.keys(use)) if (use[sid] > 0) moves.push({ item: sid, outlet: outlet, kind: 'prep_use', qty: -use[sid], ref_collection: 'prep_lists', ref_id: rec.id, ref_line: item.id, key: 'prep:' + rec.id + ':' + item.id + ':' + n + ':' + sid, reason: 'Made ' + l.name });
      }
    }
    moves.unshift({ item: item.id, outlet: outlet, kind: 'prep_make', qty: made, unit_cost_e4: unitE4 > 0 ? unitE4 : undefined, ref_collection: 'prep_lists', ref_id: rec.id, ref_line: item.id, key: 'prep:' + rec.id + ':' + item.id + ':' + n, reason: 'Prep list ' + rec.getString('day') });
    const res = L('lib_stock_ledger').post(tx, moves, { staff: I().who(ctx) });
    L('lib_stock').after(tx, ctx, res);
    const fresh = tx.findRecordById('prep_lists', rec.id);
    const ls = util.jsonOf(fresh, 'lines', []) || [];
    for (const x of ls) {
      if (x.stock_item !== item.id) continue;
      x.done = U().q((x.done || 0) + made);
      x.done_at = util.nowIso();
      x.by = I().who(ctx);
    }
    fresh.set('lines', ls);
    tx.save(fresh);
  });
  L('lib_audit').note(ctx, { collection: 'prep_lists', record: rec.id, outlet: outlet, summary: 'Made ' + U().qtyText(made) + ' ' + l.unit + ' ' + l.name });
  return prepView(app, outlet, rec.getString('day'), app.findRecordById('prep_lists', rec.id));
}

function previewWaste(ctx, p) {
  const it = p.item ? I().nameOfItem(ctx.app, p.item) : null;
  const name = it !== null ? it.getString('name') : String(p.item || p.dish || '');
  const unit = String(p.unit || (it !== null ? it.getString('count_unit') : p.dish ? 'portion' : ''));
  return { label: 'Log waste: ' + String(p.qty) + ' ' + unit + ' ' + name + ' (' + String(p.reason || '') + ')', target: '', fields: [], risk: 'low' };
}

function previewSend(ctx, p) {
  const to = u().byId(ctx.app, 'outlets', String(p.to || ''));
  const lines = u().list(p, 'lines') || [];
  const fields = lines.map((l) => {
    const it = I().nameOfItem(ctx.app, l && l.item);
    return { name: it !== null ? it.getString('name') : String(l && l.item), before: '', after: String(l && l.qty) + ' ' + String((l && l.unit) || (it !== null ? it.getString('count_unit') : '')) };
  });
  return { label: 'Send ' + lines.length + ' items to ' + (to !== null ? to.getString('name') : String(p.to || '')), target: '', fields: fields, risk: 'medium' };
}

module.exports = {
  WASTE_REASONS: WASTE_REASONS,
  previewWaste: previewWaste,
  previewSend: previewSend,
  countsListOp: countsListOp,
  countGetOp: countGetOp,
  countStartOp: countStartOp,
  countEnterOp: countEnterOp,
  countPostOp: countPostOp,
  countCancelOp: countCancelOp,
  wasteLogOp: wasteLogOp,
  wasteRemoveOp: wasteRemoveOp,
  wasteListOp: wasteListOp,
  xferListOp: xferListOp,
  xferSendOp: xferSendOp,
  xferReceiveOp: xferReceiveOp,
  xferCancelOp: xferCancelOp,
  prepTodayOp: prepTodayOp,
  prepMakeOp: prepMakeOp,
  prepDoneOp: prepDoneOp,
};
