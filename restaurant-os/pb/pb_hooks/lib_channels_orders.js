/// <reference path="../pb_data/types.d.ts" />
/**
 * Channel orders: every order a channel sends lands here and becomes one
 * check (lib_checks.create, source channel, online or qr), whatever the
 * channel. Plain code, never your AI agent.
 *
 * Intake (contract): intake(app, channelId, normalizedOrder) -> { order, check }.
 * One order per external id per channel: a platform that sends the same
 * order again gets the same order back. Each line is priced at the
 * channel's price level through the menu; a line the menu cannot sell
 * (unknown, 86, a required choice missing) is kept on the order as a
 * problem and the order waits for a person even when the channel accepts by
 * itself. Accepted orders go to the kitchen at once when the channel fires
 * by itself (scheduled orders at their time, by the minute job).
 *
 * Status: new -> accepted -> preparing -> ready -> picked_up -> delivered,
 * or rejected / cancelled. A status a platform sends late (lower than where
 * the order is already) is kept in the history and changes nothing. What we
 * do (accept, reject, ready, handed over) is told to the platform through
 * its adapter (lib_channels_sync, retried with backoff). The kitchen's
 * fire makes an order preparing (check.fired), its whole order ready makes
 * it ready (order.ready, from the last station's bump or the expo), payment at the
 * register makes it picked up or delivered (check.closed), a whole void
 * cancels it (check.voided).
 *
 * Guests of the own online channel get transactional texts (accepted with
 * the time, ready) when messaging is set up and the channel says so.
 */

const STATUSES = ['new', 'accepted', 'rejected', 'preparing', 'ready', 'picked_up', 'delivered', 'cancelled'];
const RANK = { new: 10, accepted: 20, preparing: 30, ready: 40, picked_up: 50, delivered: 60, rejected: 90, cancelled: 95 };
const FINAL = ['rejected', 'cancelled', 'delivered'];
const LIVE = ['new', 'accepted', 'preparing', 'ready'];
const REASONS = ['busy', 'closed', 'item_unavailable', 'too_far', 'other'];
const ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}
function CH() {
  return L('lib_channels');
}

/* -------------------------------------------------------------- records */

function ref(app, id) {
  const util = u();
  const r = String(id || '').trim();
  if (r === '') throw util.fail(400, 'Give the order id (channel-orders.list).', 'missing_param', { param: 'order' });
  const rec = util.byId(app, 'channel_orders', r);
  if (rec === null) throw util.fail(404, 'No channel order ' + r + '. Run channel-orders.list to see them.', 'not_found', { param: 'order' });
  return rec;
}

function seen(ctx, id) {
  const rec = ref(ctx.app, id);
  L('lib_outlets').mustSee(ctx, rec.getString('outlet'));
  return rec;
}

function tx(ctx, fn) {
  let out;
  ctx.app.runInTransaction((t) => {
    out = fn(L('lib_auth').withApp(ctx, t));
  });
  return out;
}

/* ---------------------------------------------------------------- views */

function eventsOf(rec) {
  const e = u().jsonOf(rec, 'events', []);
  return Array.isArray(e) ? e : [];
}

function pushEvent(rec, ev) {
  const all = eventsOf(rec);
  all.push(Object.assign({ at: u().nowIso() }, ev));
  rec.set('events', all.slice(-60));
}

function checkInfo(app, checkId) {
  if (!checkId) return null;
  const c = u().byId(app, 'checks', checkId);
  if (c === null) return null;
  const s = L('lib_checks').summary(c);
  return { id: s.id, number: s.number, status: s.status, total_minor: s.total_minor, balance_minor: s.balance_minor, paid_minor: s.paid_minor, counts: s.counts, table_label: s.table_label, mode: s.mode, version: s.version, sale: s.sale };
}

/** An order as screens and your AI agent read it. */
function view(app, rec, chCache) {
  const util = u();
  const cache = chCache || {};
  let ch = cache[rec.getString('channel')];
  if (ch === undefined) {
    const c = util.byId(app, 'channels', rec.getString('channel'));
    ch = c === null ? null : { id: c.id, name: c.getString('name'), provider: c.getString('provider'), kind: c.getString('kind'), auto_fire: c.getBool('auto_fire'), tender: c.getString('tender') };
    cache[rec.getString('channel')] = ch;
  }
  const check = checkInfo(app, rec.getString('check'));
  const placed = CH().msOf(rec.getString('placed_at'));
  return {
    id: rec.id,
    channel: rec.getString('channel'),
    channel_name: ch ? ch.name : '',
    provider: ch ? ch.provider : '',
    kind: ch ? ch.kind : '',
    outlet: rec.getString('outlet'),
    external_id: rec.getString('external_id'),
    display_id: rec.getString('display_id'),
    number: check ? check.number : 0,
    check: check,
    status: rec.getString('status'),
    mode: rec.getString('mode'),
    customer: util.jsonOf(rec, 'customer', {}) || {},
    items: util.jsonOf(rec, 'items', []) || [],
    totals: util.jsonOf(rec, 'totals', {}) || {},
    total_minor: rec.getInt('minor_total'),
    currency: rec.getString('currency'),
    placed_at: CH().iso(rec.getString('placed_at')),
    due_at: CH().iso(rec.getString('due_at')),
    asap: rec.getBool('asap'),
    prep_min: rec.getInt('prep_min'),
    ready_at: CH().iso(rec.getString('ready_at')),
    age_sec: placed > 0 ? Math.max(0, Math.round((Date.now() - placed) / 1000)) : 0,
    events: eventsOf(rec),
    errors: util.jsonOf(rec, 'errors', []) || [],
    note: rec.getString('note'),
    payment: rec.getString('payment'),
    delivery: util.jsonOf(rec, 'delivery', {}) || {},
    reject_reason: rec.getString('reject_reason'),
    printed_at: CH().iso(rec.getString('printed_at')),
    done_at: CH().iso(rec.getString('done_at')),
    day: rec.getString('day'),
    auto_fire: ch ? ch.auto_fire : false,
    tender: ch ? ch.tender : '',
  };
}

/* --------------------------------------------------------------- status */

/**
 * Apply a status to an order record (not saved). Answers { changed, why }:
 * why = duplicate, after_final or out_of_order when nothing changed. A
 * status lower than the current one is a late message: kept in the history only.
 */
function applyStatus(rec, next, o) {
  const opts = o || {};
  const cur = rec.getString('status');
  if (STATUSES.indexOf(next) < 0) return { changed: false, why: 'unknown' };
  let why = '';
  if (cur === next) why = 'duplicate';
  else if (FINAL.indexOf(cur) >= 0) why = 'after_final';
  else if (next !== 'rejected' && next !== 'cancelled' && RANK[next] <= RANK[cur]) why = 'out_of_order';
  else if (next === 'rejected' && cur !== 'new') why = 'out_of_order';
  if (why !== '') {
    if (opts.source === 'platform' && why !== 'duplicate') pushEvent(rec, { status: next, by: opts.by || '', source: opts.source, ignored: why });
    return { changed: false, why: why };
  }
  rec.set('status', next);
  if (FINAL.indexOf(next) >= 0 || next === 'picked_up') rec.set('done_at', u().nowIso());
  pushEvent(rec, { status: next, by: opts.by || '', source: opts.source || 'us', note: opts.note || '' });
  return { changed: true, why: '' };
}

/** Tell the platform (queued; the adapter decides what its API takes). */
function tell(app, rec, statusName, extra) {
  if (rec.getString('channel') === '') return;
  L('lib_channels_sync').queueStatus(app, rec, statusName, extra || {});
}

/* ---------------------------------------------------------------- texts */

function outletName(app, outletId) {
  const r = u().one(app, 'SELECT name FROM outlets WHERE id = {:o}', { name: '' }, { o: outletId });
  return r !== null ? r.name : '';
}

/**
 * A transactional text to the guest of an own online order (accepted with
 * the time, or ready). queue: the message waits for the minute job (from
 * inside another module's transaction, never a provider call there).
 */
function textGuest(app, rec, what, queue) {
  try {
    const ch = u().byId(app, 'channels', rec.getString('channel'));
    if (ch === null || ch.getString('provider') !== 'own' || ch.getString('kind') !== 'online') return;
    if ((u().jsonOf(ch, 'options', {}) || {}).text_guest !== true) return;
    const cust = u().jsonOf(rec, 'customer', {}) || {};
    const m = L('lib_messaging');
    const channel = cust.phone && m.ready(app, 'sms') ? 'sms' : cust.email && m.ready(app, 'email') ? 'email' : '';
    if (channel === '') return;
    const check = checkInfo(app, rec.getString('check'));
    const n = check ? '#' + check.number : rec.getString('display_id');
    const place = outletName(app, rec.getString('outlet'));
    let text = '';
    if (what === 'accepted') {
      const lt = L('lib_outlets').localTime(app, rec.getString('outlet'), CH().iso(rec.getString('ready_at')) || u().nowIso());
      text = 'Order ' + n + ' at ' + place + ' is confirmed. Ready at about {time}.';
      m.send(app, { outlet: rec.getString('outlet'), channel: channel, to: channel === 'sms' ? cust.phone : cust.email, text: text, subject: 'Order ' + n, vars: { time: lt.time }, guest: cust.guest || '', purpose: 'transactional', ref_collection: 'channel_orders', ref_id: rec.id }, { queue: queue === true });
    } else if (what === 'ready') {
      text = rec.getString('mode') === 'delivery' ? 'Order ' + n + ' from ' + place + ' is on its way.' : 'Order ' + n + ' is ready to collect at ' + place + '.';
      m.send(app, { outlet: rec.getString('outlet'), channel: channel, to: channel === 'sms' ? cust.phone : cust.email, text: text, subject: 'Order ' + n, guest: cust.guest || '', purpose: 'transactional', ref_collection: 'channel_orders', ref_id: rec.id }, { queue: queue === true });
    }
  } catch (err) {
    console.error('[ro] channels: guest text failed:', err);
  }
}

/* ---------------------------------------------------------------- intake */

/** The check mode of an order: by the channel kind and what the order is. */
function checkMode(chRec, mode) {
  if (chRec.getString('kind') === 'qr') return 'qr';
  if (mode === 'delivery') return 'delivery';
  if (mode === 'dine_in') return 'dine_in';
  return chRec.getString('kind') === 'online' ? 'online' : 'takeaway';
}

/** Find our menu item for a platform line: by our item id, else by PLU. */
function itemFor(app, ref, plu) {
  const util = u();
  const r = String(ref || '').trim();
  if (/^[a-z0-9]{15}$/.test(r)) {
    const it = util.one(app, 'SELECT id, name, modifier_groups FROM menu_items WHERE id = {:id}', { id: '', name: '', modifier_groups: '' }, { id: r });
    if (it !== null) return it;
  }
  for (const code of [r, String(plu || '').trim()]) {
    if (code === '') continue;
    const it = util.one(app, "SELECT id, name, modifier_groups FROM menu_items WHERE plu = {:p} AND status != 'archived' ORDER BY status = 'live' DESC LIMIT 1", { id: '', name: '', modifier_groups: '' }, { p: code });
    if (it !== null) return it;
  }
  return null;
}

/** Modifier options of an item's groups: by id and by exact name (case folded). */
function optionsOf(app, item) {
  let groups = [];
  try {
    groups = JSON.parse(item.modifier_groups || '[]') || [];
  } catch {
    groups = [];
  }
  const ids = groups.filter((g) => typeof g === 'string' && /^[a-z0-9]{15}$/.test(g));
  const byId = {};
  const byName = {};
  if (ids.length === 0) return { byId: byId, byName: byName };
  const list = ids.map((x) => "'" + x + "'").join(',');
  for (const r of u().rows(app, 'SELECT id, [[group]] AS grp, name FROM modifier_options WHERE [[group]] IN (' + list + ')', { id: '', grp: '', name: '' })) {
    byId[r.id] = r;
    const k = String(r.name).trim().toLowerCase();
    if (byName[k] === undefined) byName[k] = r;
  }
  return { byId: byId, byName: byName };
}

/** A platform line as a check line and what could not be matched. */
function lineOf(app, it) {
  const item = itemFor(app, it.ref, it.plu);
  if (item === null) return { line: null, problem: { code: 'unknown_item', message: (it.name || it.ref || 'An item') + ' is not on your menu (no item with that id or PLU).' } };
  const opts = optionsOf(app, item);
  const mods = [];
  const extra = [];
  const named = [];
  for (const m of it.mods || []) {
    const r = String(m.ref || '').trim();
    const hit = opts.byId[r] || opts.byName[String(m.name || '').trim().toLowerCase()] || null;
    const q = Number(m.qty) > 0 ? Math.round(Number(m.qty)) : 1;
    if (hit === null) extra.push((q > 1 ? q + ' x ' : '') + String(m.name || m.ref || ''));
    else mods.push({ group: hit.grp, option: hit.id, qty: q });
    named.push({ name: hit !== null ? hit.name : String(m.name || m.ref || ''), qty: q });
  }
  const note = [String(it.note || '').trim()].concat(extra.map((x) => '+ ' + x)).filter((x) => x !== '').join('; ');
  const qty = Math.max(1, Math.min(999, Math.round(Number(it.qty) || 1)));
  return { line: { item: item.id, qty: qty, mods: mods, note: u().clip(note, 300) }, item: item, unmatched: extra, named: named };
}

function newToken() {
  return $security.randomStringWithAlphabet(32, ID_ALPHABET);
}

/**
 * Contract: one normalized order into one check. Idempotent by external id.
 * opts.guest (an own online order's guest record id), opts.token, opts.delivery,
 * opts.payment, opts.manual (keyed in by a person: their ctx), opts.ctx.
 * Answers { order, check, created }.
 */
function intake(app, channelId, n, o) {
  const opts = o || {};
  let out = null;
  app.runInTransaction((t) => {
    out = intakeIn(t, channelId, n, opts);
  });
  return out;
}

function intakeIn(app, channelId, n, opts) {
  const util = u();
  const chRec = CH().ref(app, channelId);
  const ext = util.clip(String(n.external_id || '').trim(), 120);
  if (ext === '') throw util.fail(400, 'The order has no id.', 'missing_param', { param: 'external_id' });
  const known = util.findOne(app, 'channel_orders', 'channel = {:c} && external_id = {:e}', { c: chRec.id, e: ext });
  if (known !== null) return { order: known, check: known.getString('check'), created: false };
  if (chRec.getBool('archived') || !chRec.getBool('active')) throw util.fail(409, chRec.getString('name') + ' is switched off.', 'channel_off');
  const outletId = chRec.getString('outlet');
  const outlet = app.findRecordById('outlets', outletId);
  const state = CH().isOpenRec(app, chRec);
  const strict = opts.strict === true;
  if (strict && !state.open) throw util.fail(409, state.reason === 'busy' ? 'Too many orders right now.' : 'Not taking orders now.', state.reason === 'busy' ? 'busy' : 'closed', { reason: state.reason, until: state.until });

  const ctx = opts.ctx ? L('lib_auth').withApp(opts.ctx, app) : CH().sysCtx(app, chRec.getString('name'));
  const mode = checkMode(chRec, n.mode);
  const cust = n.customer || {};
  const rec = util.newRecord(app, 'channel_orders');
  rec.set('channel', chRec.id);
  rec.set('outlet', outletId);
  rec.set('external_id', ext);
  rec.set('display_id', util.clip(String(n.display_id || ext).trim(), 40));
  rec.set('status', 'new');
  rec.set('mode', util.clip(n.mode || 'pickup', 20));
  rec.set('customer', { name: util.clip(cust.name || '', 120), phone: util.clip(cust.phone || '', 40), email: util.clip(cust.email || '', 160), address: util.clip(cust.address || '', 400), note: util.clip(cust.note || '', 400), guest: opts.guest || '' });
  rec.set('totals', n.totals || {});
  rec.set('placed_at', n.placed_at && CH().msOf(n.placed_at) > 0 ? CH().iso(n.placed_at) : util.nowIso());
  rec.set('due_at', n.due_at && CH().msOf(n.due_at) > 0 ? CH().iso(n.due_at) : '');
  rec.set('asap', n.asap !== false && !(n.due_at && CH().msOf(n.due_at) > Date.now() + 5 * 60000));
  const rawText = opts.raw === undefined || opts.raw === null ? '' : JSON.stringify(opts.raw);
  rec.set('raw', rawText === '' ? null : rawText.length > 190000 ? { truncated: true, size: rawText.length } : opts.raw);
  rec.set('note', util.clip(util.squash(n.note || cust.note || ''), 600));
  rec.set('payment', util.clip(n.payment || (n.paid === true ? 'platform' : ''), 30));
  rec.set('delivery', opts.delivery || null);
  rec.set('token', opts.token || '');
  rec.set('currency', outlet.getString('currency'));
  rec.set('day', L('lib_outlets').today(app, outletId));
  rec.set('events', [{ at: util.nowIso(), status: 'new', by: chRec.getString('name'), source: opts.manual ? 'person' : 'platform' }]);
  const errors = [];
  if (!state.open) errors.push({ code: 'arrived_' + state.reason, message: 'Arrived while ' + (state.reason === 'busy' ? 'over the order limit' : state.reason === 'hours' ? 'outside opening hours' : state.reason === 'paused' ? 'paused' : 'closed') + '.' });
  if (n.totals && n.totals.currency && String(n.totals.currency).toUpperCase() !== outlet.getString('currency')) errors.push({ code: 'currency', message: 'The order is in ' + n.totals.currency + '; this outlet sells in ' + outlet.getString('currency') + '.' });
  app.save(rec);

  const name = chRec.getString('provider') === 'own' ? util.clip(cust.name || '', 60) : chRec.getString('name') + ' ' + rec.getString('display_id');
  const check = L('lib_checks').create(ctx, {
    outlet: outletId,
    mode: mode,
    channel: CH().menuChannel(chRec),
    source: chRec.getString('kind') === 'online' && chRec.getString('provider') === 'own' ? 'online' : 'channel',
    external_ref: rec.getString('display_id'),
    name: name,
    note: rec.getString('note'),
    guest: opts.guest || '',
  });
  const items = [];
  for (const it of n.items || []) {
    const m = lineOf(app, it);
    const entry = { ref: String(it.ref || ''), plu: String(it.plu || ''), name: String(it.name || (m.item ? m.item.name : '')), qty: Math.max(1, Math.round(Number(it.qty) || 1)), unit_minor: Number.isFinite(Number(it.unit_minor)) ? Math.round(Number(it.unit_minor)) : null, mods: m.named ? m.named : (it.mods || []).map((x) => ({ name: String(x.name || x.ref || ''), qty: Number(x.qty) > 0 ? Number(x.qty) : 1 })), note: String(it.note || ''), item: m.item ? m.item.id : '', line: '', problem: '' };
    if (m.line === null) {
      entry.problem = m.problem.message;
      errors.push({ code: m.problem.code, message: m.problem.message, item: entry.name });
    } else {
      try {
        const r = L('lib_checks').addLines(ctx, check.id, [m.line], null);
        entry.line = r.added[0] || '';
        if (m.unmatched.length > 0) errors.push({ code: 'unknown_option', message: entry.name + ': ' + m.unmatched.join(', ') + ' added as a note (not on your menu).', item: entry.name });
      } catch (err) {
        entry.problem = String((err && err.message) || err);
        errors.push({ code: (err && err.code) || 'line_problem', message: entry.name + ': ' + entry.problem, item: entry.name });
      }
    }
    items.push(entry);
  }
  if (items.length === 0) errors.push({ code: 'no_items', message: 'The order has no items.' });
  if (opts.feeLine) addFee(ctx, check.id, opts.feeLine);
  const fresh = app.findRecordById('checks', check.id);
  const sum = L('lib_checks').summary(fresh);
  rec.set('check', check.id);
  rec.set('items', items);
  rec.set('minor_total', sum.total_minor);
  rec.set('errors', errors);
  if (n.totals && Number.isFinite(Number(n.totals.subtotal_minor)) && Number(n.totals.subtotal_minor) > 0) {
    const theirs = Math.round(Number(n.totals.subtotal_minor));
    const ours = (fresh && (util.jsonOf(fresh, 'totals', {}) || {}).items_minor) || 0;
    if (ours > 0 && Math.abs(theirs - ours) > 0) rec.set('totals', Object.assign({}, n.totals, { ours_items_minor: ours }));
  }
  app.save(rec);

  const blocking = errors.filter((e) => e.code !== 'unknown_option');
  if (ctx.isAgent) {
    // Your AI agent's order is a draft for a person: never accepted or sent to the kitchen by itself.
  } else if (n.accepted === true) {
    // The platform accepted it already (its own auto accept): the kitchen starts, nothing to tell back.
    acceptIn(ctx, app, rec, chRec, 0, { silent: true, by: chRec.getString('name') });
  } else if (opts.manual && blocking.length === 0) {
    acceptIn(ctx, app, rec, chRec, 0, { by: ctx.name || '' });
  } else if (chRec.getBool('auto_accept') && blocking.length === 0 && state.open) {
    acceptIn(ctx, app, rec, chRec, 0, { by: chRec.getString('name') });
  }
  const done = app.findRecordById('channel_orders', rec.id);
  L('lib_audit').write(CH().sysCtx(app, opts.manual ? ctx.name : chRec.getString('name')), { op: 'channels.intake', collection: 'channel_orders', record: rec.id, outlet: outletId, summary: 'Order ' + rec.getString('display_id') + ' from ' + chRec.getString('name') + ' (check ' + fresh.getInt('number') + ', ' + items.length + ' item' + (items.length === 1 ? '' : 's') + (errors.length > 0 ? ', ' + errors.length + ' to check' : '') + ')' });
  return { order: done, check: check.id, created: true };
}

/** A fee on the check (own delivery): a line held back from the kitchen, priced as given. */
function addFee(ctx, checkId, fee) {
  const app = ctx.app;
  const C = L('lib_checks');
  const rec = C.ref(app, checkId);
  const snap = { item: '', name: fee.name, kitchen_name: fee.name, unit_minor: fee.minor, base_minor: fee.minor, mods: [], parts: [], tax_class: fee.tax_class || '', station: '', prep_min: 0, allergens: [], price_level: '' };
  C.newLine(app, rec, { qty: 1, seat: 0, course: '', note: '', hold: true }, snap, C.actor(ctx), C.nextSort(app, rec.id));
  C.commit(app, rec);
}

/* ---------------------------------------------------------- the actions */

/** Accept (inside a transaction): the quote, then the kitchen when the channel fires by itself. */
function acceptIn(ctx, app, rec, chRec, prepMin, o) {
  const opts = o || {};
  const r = applyStatus(rec, 'accepted', { by: opts.by || ctx.name || '', source: opts.silent ? 'platform' : 'us' });
  if (!r.changed) return false;
  const prep = prepMin > 0 ? prepMin : CH().quoteMin(chRec);
  rec.set('prep_min', prep);
  const due = CH().msOf(rec.getString('due_at'));
  const readyMs = due > Date.now() + prep * 60000 ? due : Date.now() + prep * 60000;
  rec.set('ready_at', new Date(readyMs).toISOString());
  app.save(rec);
  if (!opts.silent) tell(app, rec, 'accepted', { prep_min: Math.max(1, Math.round((readyMs - Date.now()) / 60000)) });
  if (chRec.getBool('auto_fire') && readyMs - prep * 60000 <= Date.now() + 60000) fireCheck(ctx, app, rec);
  textGuest(app, app.findRecordById('channel_orders', rec.id), 'accepted');
  return true;
}

/** Send the order's waiting lines to the kitchen (people's and plain code's path; never your AI agent). */
function fireCheck(ctx, app, rec) {
  const checkId = rec.getString('check');
  if (checkId === '') return [];
  const c = u().byId(app, 'checks', checkId);
  if (c === null || c.getString('status') !== 'open') return [];
  const lines = (u().jsonOf(rec, 'items', []) || []).map((x) => x.line).filter((x) => x);
  const held = L('lib_checks')
    .lineRecs(app, checkId)
    .filter((l) => l.getString('state') === 'held' && !l.getBool('hold') && lines.indexOf(l.id) >= 0)
    .map((l) => l.id);
  if (held.length === 0) return [];
  const sys = ctx.isAgent ? CH().sysCtx(app, '') : L('lib_auth').withApp(ctx, app);
  return L('lib_checks').fire(sys, checkId, { lines: held }).fired;
}

function accept(ctx, p) {
  const util = u();
  const id = util.req(p, 'order');
  const prep = util.int(p, 'prep_min', 0, 1, 1440);
  tx(ctx, (c) => {
    const rec = seen(c, id);
    if (rec.getString('status') !== 'new') throw util.fail(409, 'This order is ' + rec.getString('status').replace('_', ' ') + ' already.', 'not_new', { status: rec.getString('status') });
    const chRec = CH().ref(c.app, rec.getString('channel'));
    if (chRec.getString('kind') === 'qr') {
      // Guest lines at a table: the server confirms by sending them to the kitchen.
      if (fireCheck(c, c.app, rec).length === 0) throw util.fail(409, 'These lines are no longer waiting on the check.', 'nothing_to_send');
      return;
    }
    acceptIn(c, c.app, rec, chRec, prep, { by: c.name || '' });
  });
  const rec = ref(ctx.app, id);
  ctx.auditInfo = { collection: 'channel_orders', record: rec.id, outlet: rec.getString('outlet'), summary: 'Accepted order ' + rec.getString('display_id') };
  L('lib_channels_sync').runChannel(ctx.app, rec.getString('channel'), 'status');
  return view(ctx.app, ref(ctx.app, id));
}

/** Void the check of an order that will not be made (no payments on it). */
function voidCheck(ctx, app, rec, why) {
  const checkId = rec.getString('check');
  if (checkId === '') return false;
  const c = u().byId(app, 'checks', checkId);
  if (c === null || c.getString('status') !== 'open') return false;
  if (L('lib_checks').paymentRecs(app, checkId, false).length > 0) return false;
  const sys = CH().sysCtx(app, why);
  sys.exceptions = [];
  L('lib_checks_money').voidOp(sys, { check: checkId });
  return true;
}

function reject(ctx, p) {
  const util = u();
  const id = util.req(p, 'order');
  const reason = util.oneOf(p, 'reason', REASONS, 'other');
  const note = util.squash(util.text(p, 'note', 200, ''));
  tx(ctx, (c) => {
    const rec = seen(c, id);
    const r = applyStatus(rec, 'rejected', { by: c.name || '', note: reason });
    if (!r.changed) throw util.fail(409, 'Only a new order can be rejected (this one is ' + rec.getString('status').replace('_', ' ') + ').', 'not_new', { status: rec.getString('status') });
    rec.set('reject_reason', util.clip(reason + (note !== '' ? ': ' + note : ''), 200));
    c.app.save(rec);
    const chRec = CH().ref(c.app, rec.getString('channel'));
    if (chRec.getString('kind') === 'qr') {
      // Guest lines on a table check: only those lines come off; the table keeps its check.
      const lines = (util.jsonOf(rec, 'items', []) || []).map((x) => x.line).filter((x) => x);
      const held = L('lib_checks').lineRecs(c.app, rec.getString('check')).filter((l) => lines.indexOf(l.id) >= 0 && l.getString('state') === 'held');
      for (const l of held) L('lib_ops').runAs(c, 'checks.remove-line', { check: rec.getString('check'), line: l.id });
      return;
    }
    tell(c.app, rec, 'rejected', { reason: reason, note: note });
    voidCheck(c, c.app, rec, 'Rejected: ' + rec.getString('display_id'));
  });
  const rec = ref(ctx.app, id);
  ctx.auditInfo = { collection: 'channel_orders', record: rec.id, outlet: rec.getString('outlet'), summary: 'Rejected order ' + rec.getString('display_id') + ' (' + reason + ')' };
  L('lib_channels_sync').runChannel(ctx.app, rec.getString('channel'), 'status');
  return view(ctx.app, rec);
}

/** Ready by hand (a counter without kitchen screens). */
function ready(ctx, p) {
  const util = u();
  const id = util.req(p, 'order');
  tx(ctx, (c) => {
    const rec = seen(c, id);
    if (rec.getString('status') === 'new') throw util.fail(409, 'Accept the order first.', 'not_accepted');
    const r = applyStatus(rec, 'ready', { by: c.name || '' });
    if (!r.changed) throw util.fail(409, 'This order is ' + rec.getString('status').replace('_', ' ') + '.', 'conflict');
    c.app.save(rec);
    tell(c.app, rec, 'ready', {});
    textGuest(c.app, rec, 'ready');
  });
  const rec = ref(ctx.app, id);
  ctx.auditInfo = { collection: 'channel_orders', record: rec.id, outlet: rec.getString('outlet'), summary: 'Order ' + rec.getString('display_id') + ' ready' };
  L('lib_channels_sync').runChannel(ctx.app, rec.getString('channel'), 'status');
  return view(ctx.app, rec);
}

/**
 * Close a platform-paid check with the channel's tender (inside a
 * transaction): the tender the channel names, else its own "Paid by
 * <channel>" tender (lib_channels.platformTender), so a platform's orders
 * never hold the day open. An order paid at the door (cash on delivery, the
 * platform says so on the order) stays open for the person who takes the
 * money. Answers true when the check is paid now or was already.
 */
function settle(ctx, app, rec) {
  const checkId = rec.getString('check');
  if (checkId === '') return true;
  const c = u().byId(app, 'checks', checkId);
  if (c === null || c.getString('status') !== 'open') return true;
  const chRec = u().byId(app, 'channels', rec.getString('channel'));
  if (chRec === null || rec.getString('payment') !== 'platform') return false;
  const sum = L('lib_checks').summary(c);
  if (sum.balance_minor <= 0) return true;
  const tender = CH().platformTender(app, chRec);
  const who = ctx.isAgent ? CH().sysCtx(app, chRec.getString('name')) : L('lib_auth').withApp(ctx, app);
  if (!who.ap) who.ap = { candidate: null, approval: null };
  L('lib_checks').closeWithPayments(who, checkId, [{ tender: tender, amount_minor: sum.balance_minor, ref: rec.getString('display_id') }], null);
  return true;
}

/** Handed over: picked up by the guest or the courier, or delivered. A platform-paid check is closed with the channel's tender. */
function done(ctx, p) {
  const util = u();
  const id = util.req(p, 'order');
  const st = util.oneOf(p, 'status', ['picked_up', 'delivered'], 'picked_up');
  let paid = true;
  tx(ctx, (c) => {
    const rec = seen(c, id);
    if (rec.getString('status') === 'new') throw util.fail(409, 'Accept the order first.', 'not_accepted');
    const r = applyStatus(rec, st, { by: c.name || '' });
    if (!r.changed) throw util.fail(409, 'This order is ' + rec.getString('status').replace('_', ' ') + '.', 'conflict');
    c.app.save(rec);
    tell(c.app, rec, st, {});
    paid = settle(c, c.app, rec);
  });
  const rec = ref(ctx.app, id);
  ctx.auditInfo = { collection: 'channel_orders', record: rec.id, outlet: rec.getString('outlet'), summary: 'Order ' + rec.getString('display_id') + (st === 'delivered' ? ' delivered' : ' handed over') };
  L('lib_channels_sync').runChannel(ctx.app, rec.getString('channel'), 'status');
  const v = view(ctx.app, rec);
  v.check_open = !paid;
  return v;
}

/** channel-orders.add: an order keyed in from a platform tablet or the phone (manual channels). */
function add(ctx, p) {
  const util = u();
  const chRec = CH().live(ctx, util.req(p, 'channel'));
  if (chRec.getString('kind') === 'qr') throw util.fail(400, 'Guests order at the table from the QR code; staff add to the table check at the register.', 'invalid_param', { param: 'channel' });
  const raw = util.list(p, 'lines') || [];
  if (raw.length === 0) throw util.fail(400, 'lines is a list like [{"item":"<menu item id>","qty":1,"mods":[{"option":"<id>"}],"note":""}].', 'missing_param', { param: 'lines' });
  if (raw.length > 100) throw util.fail(400, 'At most 100 lines.', 'invalid_param', { param: 'lines' });
  const items = raw.map((l, i) => {
    if (!l || typeof l !== 'object') throw util.fail(400, 'lines[' + i + '] must be an object.', 'invalid_param', { param: 'lines' });
    util.keysOnly(l, ['item', 'qty', 'mods', 'note'], 'lines[' + i + ']');
    return { ref: String(l.item || ''), name: '', qty: l.qty || 1, note: String(l.note || ''), mods: (Array.isArray(l.mods) ? l.mods : []).map((m) => ({ ref: String((m && m.option) || ''), name: '', qty: (m && m.qty) || 1 })) };
  });
  const ext = util.text(p, 'external_id', 120, '') || 'M' + Date.now().toString(36).toUpperCase();
  const due = util.str(p, 'due_at', '');
  const n = {
    external_id: ext,
    display_id: util.text(p, 'display_id', 40, '') || ext,
    mode: util.oneOf(p, 'mode', ['delivery', 'pickup'], 'delivery'),
    customer: { name: util.text(p, 'name', 120, ''), phone: util.text(p, 'phone', 40, ''), note: '' },
    items: items,
    note: util.text(p, 'note', 600, ''),
    paid: util.bool(p, 'paid', true),
    due_at: due,
    asap: due === '',
  };
  if (util.findOne(ctx.app, 'channel_orders', 'channel = {:c} && external_id = {:e}', { c: chRec.id, e: ext }) !== null) throw util.fail(409, 'Order ' + ext + ' of ' + chRec.getString('name') + ' is here already.', 'duplicate');
  const r = intake(ctx.app, chRec.id, n, { manual: !ctx.isAgent, ctx: ctx });
  ctx.audited = true;
  return view(ctx.app, ref(ctx.app, r.order.id));
}

/** channel-orders.printed: the order ticket was printed. */
function printed(ctx, p) {
  const rec = seen(ctx, u().req(p, 'order'));
  if (rec.getString('printed_at') === '') {
    rec.set('printed_at', u().nowIso());
    ctx.app.save(rec);
  }
  ctx.audited = true;
  return { order: rec.id, printed_at: CH().iso(rec.getString('printed_at')) };
}

/* ----------------------------------------------------------------- reads */

function listOp(ctx, p) {
  const util = u();
  const o = L('lib_outlets').outletOf(ctx, p);
  const show = util.oneOf(p, 'show', ['live', 'done', 'all'], 'live');
  const day = util.day(p, 'day', L('lib_outlets').today(ctx.app, o.id));
  const chan = util.str(p, 'channel', '');
  const limit = util.int(p, 'limit', 200, 1, 500);
  let filter = 'outlet = {:o}';
  const bind = { o: o.id, d: day, c: chan };
  if (show === 'live') filter += " && (status = 'new' || status = 'accepted' || status = 'preparing' || status = 'ready')";
  else if (show === 'done') filter += " && day = {:d} && (status = 'picked_up' || status = 'delivered' || status = 'rejected' || status = 'cancelled')";
  else filter += ' && day = {:d}';
  if (chan !== '') filter += ' && channel = {:c}';
  const cache = {};
  const rows = util.findMany(ctx.app, 'channel_orders', filter, show === 'live' ? 'placed_at' : '-placed_at', limit, bind).map((r) => view(ctx.app, r, cache));
  const counts = { new: 0, accepted: 0, preparing: 0, ready: 0, done: 0 };
  for (const r of util.rows(ctx.app, 'SELECT status, COUNT(*) AS n FROM channel_orders WHERE outlet = {:o} AND (day = {:d} OR status IN (\'new\', \'accepted\', \'preparing\', \'ready\')) GROUP BY status', { status: '', n: 0 }, { o: o.id, d: day })) {
    if (counts[r.status] !== undefined) counts[r.status] += r.n;
    else counts.done += r.n;
  }
  return { outlet: o.id, day: day, show: show, orders: rows, counts: counts, currency: o.getString('currency') };
}

function getOp(ctx, p) {
  const rec = seen(ctx, u().req(p, 'order'));
  const v = view(ctx.app, rec);
  v.check_view = rec.getString('check') !== '' && u().byId(ctx.app, 'checks', rec.getString('check')) !== null ? L('lib_checks').view(ctx.app, ctx.app.findRecordById('checks', rec.getString('check'))) : null;
  return v;
}

/** channel-orders.incoming: what needs a person now (new orders, guest calls, cancelled orders with an open check). */
function incomingOp(ctx, p) {
  const util = u();
  const o = L('lib_outlets').outletOf(ctx, p);
  const cache = {};
  const fresh = util.findMany(ctx.app, 'channel_orders', "outlet = {:o} && status = 'new'", 'placed_at', 50, { o: o.id }).map((r) => view(ctx.app, r, cache));
  const cancelled = util
    .findMany(ctx.app, 'channel_orders', "outlet = {:o} && status = 'cancelled' && day = {:d}", '-done_at', 20, { o: o.id, d: L('lib_outlets').today(ctx.app, o.id) })
    .map((r) => view(ctx.app, r, cache))
    .filter((v) => v.check !== null && v.check.status === 'open');
  const calls = L('lib_channels_qr').openCalls(ctx.app, o.id);
  return { outlet: o.id, now: util.nowIso(), orders: fresh, calls: calls, cancelled: cancelled, count: fresh.length + calls.length + cancelled.length };
}

/* ------------------------------------------------------------- contract */

/** Contract: set a status from plain code (kitchen ready, register close, platforms). */
function status(app, orderId, st, o) {
  const opts = o || {};
  const rec = ref(app, orderId);
  const r = applyStatus(rec, st, { by: opts.by || '', source: opts.source || 'us', note: opts.note || '' });
  app.save(rec);
  if (r.changed && opts.source !== 'platform') tell(app, rec, st, {});
  if (r.changed && st === 'ready') textGuest(app, rec, 'ready');
  return { changed: r.changed, why: r.why };
}

/** A status (or a cancellation) the platform sent through the hook route. */
function fromPlatform(app, chRec, externalId, st, info) {
  const util = u();
  const rec = util.findOne(app, 'channel_orders', 'channel = {:c} && external_id = {:e}', { c: chRec.id, e: String(externalId || '') });
  if (rec === null) return { found: false };
  const before = rec.getString('status');
  const r = applyStatus(rec, st, { by: chRec.getString('name'), source: 'platform', note: (info && info.reason) || '' });
  if (st === 'cancelled' && r.changed) {
    const errs = util.jsonOf(rec, 'errors', []) || [];
    if (before === 'picked_up') errs.push({ code: 'cancelled_after_pickup', message: 'Cancelled by ' + chRec.getString('name') + ' after it was handed over.' });
    rec.set('errors', errs);
    rec.set('reject_reason', util.clip('Cancelled by ' + chRec.getString('name') + ((info && info.reason) ? ': ' + info.reason : ''), 200));
  }
  app.save(rec);
  if (r.changed && st === 'cancelled') voidCheck(CH().sysCtx(app, chRec.getString('name')), app, rec, 'Cancelled by ' + chRec.getString('name'));
  if (r.changed && (st === 'picked_up' || st === 'delivered')) settle(CH().sysCtx(app, chRec.getString('name')), app, rec);
  return { found: true, order: rec.id, changed: r.changed, why: r.why };
}

/* ------------------------------------------------------------ subscribers */

/** check.fired: orders of that check whose lines went to the kitchen are preparing. */
function onFired(ctx, payload) {
  const util = u();
  const app = ctx.app;
  const check = payload && payload.check ? payload.check : null;
  if (check === null) return { orders: 0 };
  const fired = (payload.lines || []).map((l) => l.id);
  let n = 0;
  for (const rec of util.findMany(app, 'channel_orders', "check = {:c} && (status = 'new' || status = 'accepted')", 'placed_at', 0, { c: check.id })) {
    const lines = (util.jsonOf(rec, 'items', []) || []).map((x) => x.line).filter((x) => x);
    if (lines.length > 0 && !lines.some((l) => fired.indexOf(l) >= 0)) continue;
    const by = ctx.name || '';
    if (rec.getString('status') === 'new') {
      applyStatus(rec, 'accepted', { by: by });
      if (rec.getString('ready_at') === '') {
        const chRec = util.byId(app, 'channels', rec.getString('channel'));
        const prep = chRec !== null ? CH().quoteMin(chRec) : 20;
        rec.set('prep_min', prep);
        rec.set('ready_at', new Date(Date.now() + prep * 60000).toISOString());
      }
      tell(app, rec, 'accepted', { prep_min: rec.getInt('prep_min') });
    }
    const r = applyStatus(rec, 'preparing', { by: by });
    app.save(rec);
    if (r.changed) tell(app, rec, 'preparing', {});
    n++;
  }
  return { orders: n };
}

/** check.closed: an own order paid at the register is picked up (or delivered); a QR table is done. */
function onClosed(ctx, payload) {
  const util = u();
  const app = ctx.app;
  const check = payload && payload.check ? payload.check : null;
  if (check === null) return { orders: 0 };
  let n = 0;
  for (const rec of util.findMany(app, 'channel_orders', "check = {:c} && status != 'rejected' && status != 'cancelled' && status != 'delivered' && status != 'picked_up'", 'placed_at', 0, { c: check.id })) {
    if (rec.getString('status') === 'new') applyStatus(rec, 'accepted', { by: ctx.name || '' });
    const st = rec.getString('mode') === 'delivery' || check.mode === 'qr' || check.mode === 'dine_in' ? 'delivered' : 'picked_up';
    const r = applyStatus(rec, st, { by: ctx.name || '' });
    app.save(rec);
    if (r.changed) tell(app, rec, st, {});
    n++;
  }
  return { orders: n };
}

/** check.voided (whole): an order whose check was voided at the register will not be made. */
function onVoided(ctx, payload) {
  const util = u();
  const app = ctx.app;
  if (!payload || payload.whole !== true || !payload.check) return { orders: 0 };
  let n = 0;
  for (const rec of util.findMany(app, 'channel_orders', "check = {:c} && (status = 'new' || status = 'accepted' || status = 'preparing' || status = 'ready')", 'placed_at', 0, { c: payload.check.id })) {
    const st = rec.getString('status') === 'new' ? 'rejected' : 'cancelled';
    applyStatus(rec, st, { by: ctx.name || '', note: 'check voided' });
    if (st === 'rejected') rec.set('reject_reason', 'other: check voided');
    app.save(rec);
    tell(app, rec, st, { reason: 'other' });
    n++;
  }
  return { orders: n };
}

/**
 * order.ready (the kitchen's whole order of a check is ready): its accepted
 * or preparing channel orders are ready, inside the kitchen's transaction.
 * The platform is told through the outbox and the guest's text is queued.
 */
function onOrderReady(ctx, payload) {
  const util = u();
  const app = ctx.app;
  const check = payload && payload.check ? payload.check : null;
  if (check === null || !check.id) return { orders: 0 };
  let n = 0;
  for (const rec of util.findMany(app, 'channel_orders', "check = {:c} && (status = 'accepted' || status = 'preparing')", 'placed_at', 0, { c: check.id })) {
    const r = applyStatus(rec, 'ready', { by: 'Kitchen', source: 'kitchen' });
    app.save(rec);
    if (!r.changed) continue;
    tell(app, rec, 'ready', {});
    textGuest(app, rec, 'ready', true);
    n++;
  }
  return { orders: n };
}

/** The minute job: accepted scheduled orders go to the kitchen when their time comes. */
function fireDue(app) {
  const util = u();
  let n = 0;
  for (const rec of util.findMany(app, 'channel_orders', "status = 'accepted' && asap = false && ready_at != ''", 'ready_at', 100)) {
    const startMs = CH().msOf(rec.getString('ready_at')) - rec.getInt('prep_min') * 60000;
    if (startMs > Date.now() + 30000) continue;
    const chRec = util.byId(app, 'channels', rec.getString('channel'));
    if (chRec === null || !chRec.getBool('auto_fire')) continue;
    try {
      app.runInTransaction((t) => {
        const fresh = t.findRecordById('channel_orders', rec.id);
        if (fresh.getString('status') !== 'accepted') return;
        if (fireCheck(CH().sysCtx(t, chRec.getString('name')), t, fresh).length > 0) n++;
      });
    } catch (err) {
      console.error('[ro] channels: firing scheduled order ' + rec.id + ' failed:', err);
    }
  }
  return n;
}

module.exports = {
  STATUSES: STATUSES,
  RANK: RANK,
  LIVE: LIVE,
  REASONS: REASONS,
  ref: ref,
  view: view,
  applyStatus: applyStatus,
  intake: intake,
  intakeIn: intakeIn,
  newToken: newToken,
  checkMode: checkMode,
  accept: accept,
  reject: reject,
  ready: ready,
  done: done,
  add: add,
  printed: printed,
  listOp: listOp,
  getOp: getOp,
  incomingOp: incomingOp,
  status: status,
  fromPlatform: fromPlatform,
  onFired: onFired,
  onClosed: onClosed,
  onVoided: onVoided,
  onOrderReady: onOrderReady,
  fireDue: fireDue,
  textGuest: textGuest,
  fireCheck: fireCheck,
  voidCheck: voidCheck,
};
