/// <reference path="../pb_data/types.d.ts" />
/**
 * The guests' pages, without a sign-in (cat_channels_public.js):
 *
 *   order.*  the own online ordering page of an outlet (#/p/order/<slug>):
 *            the menu at the channel's price level with allergens and what
 *            is 86, a priced cart (every fee and the tax shown before the
 *            order is placed), pickup or delivery in a slot, contact details,
 *            marketing ticks left unticked, then the live status page
 *            (#/p/order/status/<token>).
 *   table.*  QR at the table (#/p/t/<token>): the table's menu, what is on
 *            the table's check so far, items added to the check (marked as
 *            from a guest; sent by the channel's auto fire or when the server
 *            confirms), call the server, ask for the bill.
 *
 * Each answer carries only what the page shows: public facts of the outlet,
 * the menu, and the guest's own order or table. Rate limits per address come
 * from the channels migration.
 */

const NOT_FOUND = 'There is no ordering page at this address.';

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

/* ---------------------------------------------------------------- shared */

function outletBySlug(app, slug) {
  const util = u();
  const s = util.slug(String(slug || ''));
  const o = s === '' ? null : util.findOne(app, 'outlets', 'public_slug = {:s} && active = true', { s: s });
  if (o === null) throw util.fail(404, NOT_FOUND, 'not_found');
  return o;
}

function outletFacts(app, o) {
  const util = u();
  const packs = L('lib_packs');
  // What the guest is told is what the bill will carry: a service charge the outlet's rules refuse
  // (an automatic tip, an undisclosed fee, a service charge the law bars) is never shown.
  const sc = packs.serviceView(app, o.id, '', util.jsonOf(o, 'service_charge', {}) || {}) || {};
  const barred = packs.forbidden(app, o.id, 'service_charge', '').forbidden;
  return {
    name: o.getString('name'),
    address: o.getString('address'),
    city: o.getString('city'),
    phone: o.getString('phone'),
    currency: o.getString('currency'),
    locale: o.getString('locale'),
    timezone: o.getString('timezone'),
    language: L('lib_i18n').outletLanguage(o),
    slug: o.getString('public_slug'),
    tax_mode: o.getString('tax_mode'),
    service_charge: !barred && Number(sc.rate_bp) > 0 && sc.applies !== 'never' ? { rate_bp: Number(sc.rate_bp), label: sc.label || '', applies: sc.applies, party_min: Number(sc.party_min) || 0 } : null,
    hours: util.jsonOf(o, 'hours', []) || [],
  };
}

/** Money as the outlet's guests read it ("RM 14.90", "1.490,50 €"): its currency in its locale. */
function guestMoney(app, o, minor) {
  const m = L('lib_messaging');
  return m.moneyWords(minor, o.getString('currency'), m.localeOf(app, o));
}

/** A public ctx for plain code acting for a guest (lines on the check say "Guest"). */
function guestCtx(app, name) {
  const c = CH().sysCtx(app, name || 'Guest');
  c.actor = 'guest';
  return c;
}

function ipOf(ctx) {
  try {
    return ctx.e ? String(ctx.e.realIP() || '') : '';
  } catch {
    return '';
  }
}

/** The menu a guest page shows (a lighter copy of lib_channels_sync.menuOf). */
function menuFor(app, chRec) {
  const m = L('lib_channels_sync').menuOf(app, chRec);
  return { currency: m.currency, price_level: m.price_level, categories: m.categories, items: m.items.map((it) => ({ id: it.id, category: it.category, name: it.name, description: it.description, price_minor: it.price_minor, allergens: it.allergens, diets: it.diets, groups: it.groups, required: it.required, photo: it.photo, eighty_six: it.eighty_six })), groups: m.groups };
}

/** Read a cart: [{ item, qty, mods: [{ group, option, qty }], note }]. */
function readCart(p, name) {
  const util = u();
  const raw = util.list(p, name) || [];
  if (raw.length === 0) throw util.fail(400, 'The cart is empty.', 'empty_cart', { param: name });
  if (raw.length > 60) throw util.fail(400, 'At most 60 lines in one order.', 'invalid_param', { param: name });
  return raw.map((l, i) => {
    if (!l || typeof l !== 'object') throw util.fail(400, name + '[' + i + '] must be an object.', 'invalid_param', { param: name });
    util.keysOnly(l, ['item', 'qty', 'mods', 'note'], name + '[' + i + ']');
    const qty = Number(l.qty || 1);
    if (!Number.isInteger(qty) || qty < 1 || qty > 50) throw util.fail(400, 'A quantity is 1 to 50.', 'invalid_param', { param: name });
    return { item: String(l.item || ''), qty: qty, mods: (Array.isArray(l.mods) ? l.mods : []).slice(0, 40).map((m) => ({ group: String((m && m.group) || ''), option: String((m && m.option) || ''), qty: m && m.qty ? Math.max(1, Math.min(20, Math.round(Number(m.qty) || 1))) : 1 })), note: util.clip(util.squash(String(l.note || '')), 200) };
  });
}

/**
 * Price a cart the way the check will be priced: each line through the
 * menu at the channel's level, then the outlet's tax and service rules
 * (lib_calc), plus a fee line. Answers { lines, problems, totals }.
 */
function priceCart(app, outletId, chRec, mode, cart, fee) {
  const lines = [];
  const problems = [];
  const calc = [];
  cart.forEach((l, i) => {
    let snap = null;
    try {
      snap = L('lib_menu').lineSnapshot(app, outletId, l.item, l.mods, { channel: CH().menuChannel(chRec), mode: mode });
    } catch (err) {
      problems.push({ line: i, code: (err && err.code) || 'invalid', message: String((err && err.message) || err) });
      lines.push({ line: i, item: l.item, name: '', qty: l.qty, unit_minor: 0, mods: [], problems: [{ code: 'unknown', message: String((err && err.message) || err) }] });
      return;
    }
    for (const pr of snap.problems || []) problems.push({ line: i, code: pr.code, message: pr.message, group: pr.group || '' });
    lines.push({ line: i, item: snap.item, name: snap.name, qty: l.qty, unit_minor: snap.unit_minor, mods: (snap.mods || []).map((m) => ({ name: m.name, qty: m.qty || 1, delta_minor: m.delta_minor })), allergens: snap.allergens, problems: snap.problems || [] });
    calc.push({ key: 'l' + i, qty: l.qty, unit_minor: snap.unit_minor, tax_class: snap.tax_class, discount: null, comp: false });
  });
  if (fee && fee.minor > 0) calc.push({ key: 'fee', qty: 1, unit_minor: fee.minor, tax_class: fee.tax_class || '', discount: null, comp: false });
  const totals = L('lib_calc').price(app, outletId, { mode: mode, covers: 0, lines: calc, discounts: [] });
  return { lines: lines, problems: problems, totals: { items_minor: totals.items_minor - (fee && fee.minor > 0 ? fee.minor : 0), fee_minor: fee && fee.minor > 0 ? fee.minor : 0, service_minor: totals.service_minor, service_label: totals.service_label, tax_minor: totals.tax_minor, tax_added_minor: totals.tax_added_minor, tax_included_minor: totals.tax_included_minor, taxes: (totals.taxes || []).map((t) => ({ label: t.label || t.name || '', rate_bp: t.rate_bp, inclusive: t.inclusive === true, amount_minor: t.tax_minor })), total_minor: totals.total_minor } };
}

/* ------------------------------------------------------- online ordering */

function ownChannel(app, o) {
  return L('lib_channels_online').own(app, o.id);
}

/** order.page: everything the online ordering page needs to open. */
function pageOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const o = outletBySlug(app, util.req(p, 'slug'));
  const ch = ownChannel(app, o);
  const facts = outletFacts(app, o);
  if (ch === null || !ch.getBool('active')) return { outlet: facts, on: false };
  const s = L('lib_channels_online').settingsOf(app, o.id);
  const state = CH().isOpenRec(app, ch);
  const quote = CH().quoteMin(ch);
  const pub = s.public;
  return {
    outlet: facts,
    on: true,
    open: state.open,
    reason: state.reason === 'busy' || state.reason === 'paused' ? 'busy' : state.reason,
    until: state.until,
    quote_min: quote,
    pickup: pub.pickup === true,
    delivery: pub.delivery === true,
    zones: (pub.zones || []).map((z) => ({ id: z.id, name: z.name, kind: z.kind, fee_minor: z.fee_minor, min_minor: z.min_minor })),
    needs_location: (pub.zones || []).some((z) => z.kind === 'radius'),
    note: pub.note,
    days: L('lib_channels_online').daysOf(app, ch, pub, quote),
    payment: s.payment,
    allergen_list: L('lib_countries').allergens(o.getString('allergen_list'), L('lib_i18n').outletLanguage(o)),
    menu: menuFor(app, ch),
    now: util.nowIso(),
  };
}

function readMode(p) {
  return u().oneOf(p, 'mode', ['pickup', 'delivery'], 'pickup');
}

function feeFor(app, o, pub, mode, p) {
  const util = u();
  if (mode !== 'delivery') return { fee: null, zone: null };
  if (!pub.delivery) throw util.fail(409, 'This restaurant does not deliver online.', 'no_delivery');
  const lat = util.num(p, 'lat', {});
  const lng = util.num(p, 'lng', {});
  const z = L('lib_channels_online').zoneFor(pub, util.str(p, 'postcode', ''), lat !== null && lng !== null ? { lat: lat, lng: lng } : null);
  if (!z.zone) throw util.fail(409, z.reason === 'location' ? 'Share your location or give your postcode to check delivery.' : 'This address is outside the delivery area.', 'outside_zone', { reason: z.reason });
  return { fee: { name: 'Delivery', minor: z.zone.fee_minor, tax_class: pub.fee_tax_class || '' }, zone: z.zone };
}

/** order.quote: the cart priced as the check will be, with every fee and the tax. */
function quoteOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const o = outletBySlug(app, util.req(p, 'slug'));
  const ch = ownChannel(app, o);
  if (ch === null || !ch.getBool('active')) throw util.fail(404, NOT_FOUND, 'not_found');
  const pub = L('lib_channels_online').settingsOf(app, o.id).public;
  const mode = readMode(p);
  const cart = readCart(p, 'cart');
  ctx.audited = true;
  let f = { fee: null, zone: null };
  let zoneProblem = null;
  try {
    f = feeFor(app, o, pub, mode, p);
  } catch (err) {
    zoneProblem = { code: (err && err.code) || 'outside_zone', message: String((err && err.message) || err), reason: err && err.extra && err.extra.reason ? err.extra.reason : '' };
  }
  const r = priceCart(app, o.id, ch, mode === 'delivery' ? 'delivery' : 'online', cart, f.fee);
  if (zoneProblem !== null) r.problems.push(zoneProblem);
  if (f.zone && f.zone.min_minor > 0 && r.totals.items_minor < f.zone.min_minor) r.problems.push({ code: 'below_minimum', message: 'Delivery here starts at ' + guestMoney(app, o, f.zone.min_minor) + '.', min_minor: f.zone.min_minor });
  r.zone = f.zone ? { id: f.zone.id, name: f.zone.name, fee_minor: f.zone.fee_minor, min_minor: f.zone.min_minor } : null;
  r.currency = o.getString('currency');
  r.tax_mode = o.getString('tax_mode');
  return r;
}

/** order.place: the guest places the order; it becomes a check like any other channel's. */
function placeOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const o = outletBySlug(app, util.req(p, 'slug'));
  const ch = ownChannel(app, o);
  if (ch === null || !ch.getBool('active')) throw util.fail(404, NOT_FOUND, 'not_found');
  const s = L('lib_channels_online').settingsOf(app, o.id);
  const pub = s.public;
  const mode = readMode(p);
  if (mode === 'pickup' && !pub.pickup) throw util.fail(409, 'This restaurant does not take pickup orders online.', 'no_pickup');
  const cart = readCart(p, 'cart');
  const name = util.squash(util.text(p, 'name', 120, ''));
  if (name === '') throw util.fail(400, 'Your name, please.', 'missing_param', { param: 'name' });
  const phone = util.text(p, 'phone', 40, '');
  const email = util.text(p, 'email', 160, '');
  if (phone === '' && email === '') throw util.fail(400, 'A phone number or an email, so the restaurant can reach you.', 'missing_param', { param: 'phone' });
  const payment = util.oneOf(p, 'payment', ['at_pickup', 'cash_on_delivery'], mode === 'delivery' ? 'cash_on_delivery' : 'at_pickup');
  if (!s.payment[payment]) throw util.fail(409, 'That way to pay is not offered.', 'invalid_param', { param: 'payment' });
  const f = feeFor(app, o, pub, mode, p);
  const address = util.squash(util.text(p, 'address', 300, ''));
  if (mode === 'delivery' && address === '') throw util.fail(400, 'Your delivery address, please.', 'missing_param', { param: 'address' });
  const quote = CH().quoteMin(ch);
  let due = '';
  const slot = util.str(p, 'slot', '');
  if (slot !== '' && slot !== 'asap') {
    const ms = CH().msOf(slot);
    if (ms === 0) throw util.fail(400, 'slot is a time from the page.', 'invalid_param', { param: 'slot' });
    const day = L('lib_outlets').localTime(app, o.id, new Date(ms).toISOString()).day;
    const ok = L('lib_channels_online')
      .slotsOf(app, ch, pub, day, quote)
      .filter((x) => Date.parse(x.at) === ms && !x.full);
    if (ok.length === 0) throw util.fail(409, 'That time is not available any more. Pick another.', 'slot_taken');
    due = new Date(ms).toISOString();
  }
  const priced = priceCart(app, o.id, ch, mode === 'delivery' ? 'delivery' : 'online', cart, f.fee);
  if (priced.problems.length > 0) throw util.fail(409, priced.problems[0].message, priced.problems[0].code || 'line_problem', { problems: priced.problems });
  if (f.zone && f.zone.min_minor > 0 && priced.totals.items_minor < f.zone.min_minor) throw util.fail(409, 'Delivery here starts at ' + guestMoney(app, o, f.zone.min_minor) + '.', 'below_minimum', { min_minor: f.zone.min_minor });
  const expect = util.num(p, 'expected_total', { whole: true });
  if (expect !== null && expect !== priced.totals.total_minor) throw util.fail(409, 'The total changed to ' + guestMoney(app, o, priced.totals.total_minor) + '. Check your order and place it again.', 'total_changed', { total_minor: priced.totals.total_minor });

  const marketing = { sms: util.bool(p, 'marketing_sms', false), email: util.bool(p, 'marketing_email', false) };
  const token = L('lib_channels_orders').newToken();
  const ext = 'W' + Date.now().toString(36).toUpperCase() + $security.randomStringWithAlphabet(3, 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789');
  const n = {
    external_id: ext,
    display_id: ext.slice(-6),
    mode: mode,
    placed_at: util.nowIso(),
    due_at: due,
    asap: due === '',
    customer: { name: name, phone: phone, email: email, address: mode === 'delivery' ? address : '', note: '' },
    items: cart.map((l) => ({ ref: l.item, name: '', qty: l.qty, note: l.note, mods: l.mods.map((m) => ({ ref: m.option, name: '', qty: m.qty })) })),
    totals: { currency: o.getString('currency'), subtotal_minor: priced.totals.items_minor, tax_minor: priced.totals.tax_minor, delivery_minor: priced.totals.fee_minor, fees_minor: 0, tip_minor: 0, discount_minor: 0, total_minor: priced.totals.total_minor },
    paid: false,
    payment: payment,
    note: util.squash(util.text(p, 'note', 400, '')),
  };
  let out = null;
  app.runInTransaction((t) => {
    let guest = '';
    const gctx = guestCtx(t, name);
    const g = L('lib_guests').upsertRec(gctx, { name: name, phone: phone, email: email, outlet: o.id, source: 'online order' });
    guest = g.rec.id;
    const proof = ipOf(ctx);
    const wording = 'Send me offers and news from ' + o.getString('name');
    if (marketing.sms && phone !== '') L('lib_guests_consent').setConsent(t, g.rec, { channel: 'sms', purpose: 'marketing', status: 'granted', source: 'Online order page', proof: proof, wording: wording, outlet: o.id });
    if (marketing.email && email !== '') L('lib_guests_consent').setConsent(t, g.rec, { channel: 'email', purpose: 'marketing', status: 'granted', source: 'Online order page', proof: proof, wording: wording, outlet: o.id });
    out = L('lib_channels_orders').intakeIn(t, ch.id, n, { strict: true, guest: guest, token: token, payment: payment, delivery: f.zone ? { zone: f.zone.id, zone_name: f.zone.name, fee_minor: f.zone.fee_minor, address: address, postcode: util.str(p, 'postcode', '') } : null, feeLine: f.fee && f.fee.minor > 0 ? f.fee : null, ctx: guestCtx(t, name) });
  });
  L('lib_channels_sync').runChannel(app, ch.id, 'status');
  return { token: token, path: '#/p/order/status/' + token, status: out.order.getString('status') };
}

function orderByToken(app, token) {
  const util = u();
  const t = String(token || '').trim();
  const r = /^[a-z0-9]{32}$/.test(t) ? util.findOne(app, 'channel_orders', 'token = {:t}', { t: t }) : null;
  if (r === null) throw util.fail(404, 'There is no order at this address.', 'not_found');
  return r;
}

/** order.status: the guest's own order, live. */
function statusOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const rec = orderByToken(app, util.req(p, 'token'));
  const o = app.findRecordById('outlets', rec.getString('outlet'));
  const v = L('lib_channels_orders').view(app, rec);
  const check = rec.getString('check') !== '' ? util.byId(app, 'checks', rec.getString('check')) : null;
  const totals = check !== null ? util.jsonOf(check, 'totals', {}) || {} : {};
  const lines = check !== null ? L('lib_checks').lineRecs(app, check.id).filter((l) => l.getString('state') !== 'void').map((l) => ({ name: l.getString('name'), qty: l.getInt('qty'), mods: (util.jsonOf(l, 'mods', []) || []).map((m) => m.name), unit_minor: l.getInt('unit_minor'), fee: l.getString('item') === '' })) : [];
  return {
    outlet: outletFacts(app, o),
    number: v.number,
    status: v.status,
    mode: v.mode,
    name: v.customer.name || '',
    placed_at: v.placed_at,
    due_at: v.due_at,
    ready_at: v.ready_at,
    asap: v.asap,
    payment: v.payment,
    delivery: v.delivery && v.delivery.address ? { address: v.delivery.address, zone_name: v.delivery.zone_name || '' } : null,
    lines: lines,
    totals: { items_minor: totals.items_minor || 0, service_minor: totals.service_minor || 0, tax_minor: totals.tax_minor || 0, tax_added_minor: totals.tax_added_minor || 0, total_minor: totals.total_minor || 0 },
    steps: v.events.filter((e) => !e.ignored).map((e) => ({ status: e.status, at: e.at })),
    can_cancel: v.status === 'new',
    reason: v.status === 'rejected' || v.status === 'cancelled' ? String(v.reject_reason || '').split(':')[0] : '',
    now: util.nowIso(),
  };
}

/** order.cancel: the guest cancels while nobody accepted the order yet. */
function cancelOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const rec = orderByToken(app, util.req(p, 'token'));
  app.runInTransaction((t) => {
    const fresh = t.findRecordById('channel_orders', rec.id);
    if (fresh.getString('status') !== 'new') throw util.fail(409, 'The restaurant has your order already: call them to change it.', 'not_new');
    L('lib_channels_orders').applyStatus(fresh, 'cancelled', { by: 'Guest', note: 'cancelled by the guest' });
    fresh.set('reject_reason', 'guest: cancelled by the guest');
    t.save(fresh);
    L('lib_channels_orders').voidCheck(guestCtx(t, 'Guest'), t, fresh, 'Cancelled by the guest');
  });
  return statusOp(ctx, p);
}

/** order.photo: the photo of an item on sale at the outlet (by its page or its table). */
function photoOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  let outletId = '';
  if (util.str(p, 'slug', '') !== '') outletId = outletBySlug(app, util.str(p, 'slug', '')).id;
  else outletId = tableByToken(app, util.req(p, 'table')).qr.getString('outlet');
  const id = util.req(p, 'item');
  const rec = util.byId(app, 'menu_items', id);
  if (rec === null || rec.getString('status') !== 'live' || rec.getString('photo') === '') throw util.fail(404, 'No photo.', 'not_found');
  const av = L('lib_menu').isAvailable(app, outletId, id);
  if (!av.ok && av.reason !== 'eighty_six') throw util.fail(404, 'No photo.', 'not_found');
  return L('lib_files').serve(ctx, rec, 'photo', rec.getString('name'), false);
}

/* ------------------------------------------------------------ QR at the table */

function tableByToken(app, token) {
  const util = u();
  const t = String(token || '').trim();
  const q = /^[a-z0-9]{16}$/.test(t) ? util.findOne(app, 'table_qr', 'token = {:t}', { t: t }) : null;
  if (q === null || !q.getBool('active')) throw util.fail(404, 'This QR code does not work any more. Ask your server.', 'not_found');
  const table = util.byId(app, 'floor_items', q.getString('table'));
  if (table === null) throw util.fail(404, 'This QR code does not work any more. Ask your server.', 'not_found');
  return { qr: q, table: table };
}

function openCheckOf(app, tableId) {
  return u().findOne(app, 'checks', "table = {:t} && status = 'open'", { t: tableId });
}

function tableCheckView(app, check) {
  const util = u();
  if (check === null) return null;
  const totals = util.jsonOf(check, 'totals', {}) || {};
  const money = totals.money || {};
  return {
    number: check.getInt('number'),
    lines: L('lib_checks')
      .lineRecs(app, check.id)
      .filter((l) => l.getString('state') !== 'void')
      .map((l) => ({ name: l.getString('name'), qty: l.getInt('qty'), mods: (util.jsonOf(l, 'mods', []) || []).map((m) => m.name), unit_minor: l.getInt('unit_minor'), state: l.getString('state'), guest: l.getString('added_kind') === 'guest' })),
    totals: { items_minor: totals.items_minor || 0, service_minor: totals.service_minor || 0, service_label: totals.service_label || '', tax_minor: totals.tax_minor || 0, tax_added_minor: totals.tax_added_minor || 0, total_minor: totals.total_minor || 0, paid_minor: money.paid || 0, balance_minor: money.balance !== undefined ? money.balance : totals.total_minor || 0 },
  };
}

/** table.page: the table's menu, its check so far and the open calls. */
function tablePageOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const t = tableByToken(app, util.req(p, 'token'));
  const o = app.findRecordById('outlets', t.qr.getString('outlet'));
  const ch = L('lib_channels_qr').channelOf(app, o.id);
  const facts = outletFacts(app, o);
  const check = openCheckOf(app, t.table.id);
  const calls = util.findMany(app, 'qr_calls', "table = {:t} && status = 'open'", 'at', 5, { t: t.table.id }).map((r) => r.getString('kind'));
  if (ch === null || !ch.getBool('active')) return { outlet: facts, table: t.table.getString('label'), on: false, check: tableCheckView(app, check), calls: calls };
  const state = CH().isOpenRec(app, ch);
  const opts = util.jsonOf(ch, 'options', {}) || {};
  return {
    outlet: facts,
    table: t.table.getString('label'),
    on: true,
    open: state.open,
    reason: state.reason,
    can_start: check !== null || opts.guest_start !== false,
    sends_now: ch.getBool('auto_fire'),
    menu: menuForTable(app, ch, check),
    allergen_list: L('lib_countries').allergens(o.getString('allergen_list'), L('lib_i18n').outletLanguage(o)),
    check: tableCheckView(app, check),
    calls: calls,
    now: util.nowIso(),
  };
}

/** The menu at the table: priced as the table's check is (or as a QR check when none is open). */
function menuForTable(app, ch, check) {
  if (check === null) return menuFor(app, ch);
  const g = L('lib_menu').grid(app, check.getString('outlet'), { channel: check.getString('channel'), mode: check.getString('mode') });
  const m = menuFor(app, ch);
  const price = {};
  for (const it of g.items) price[it.id] = it.price_minor;
  m.items = m.items.filter((it) => price[it.id] !== undefined).map((it) => Object.assign({}, it, { price_minor: price[it.id] }));
  return m;
}

/** table.add: guests add items to the table's check (marked as from a guest). */
function tableAddOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const t = tableByToken(app, util.req(p, 'token'));
  const outletId = t.qr.getString('outlet');
  const ch = L('lib_channels_qr').channelOf(app, outletId);
  if (ch === null || !ch.getBool('active')) throw util.fail(409, 'Ordering from the table is off. Ask your server.', 'off');
  const state = CH().isOpenRec(app, ch);
  if (!state.open) throw util.fail(409, state.reason === 'hours' ? 'The kitchen is closed now.' : 'The kitchen is not taking orders from the table right now. Ask your server.', 'closed', { reason: state.reason, until: state.until });
  const cart = readCart(p, 'lines');
  const label = t.table.getString('label');
  const guestName = util.squash(util.text(p, 'name', 60, ''));
  let made = null;
  app.runInTransaction((tx) => {
    const gctx = guestCtx(tx, guestName !== '' ? guestName : 'Guest at ' + label);
    let check = openCheckOf(tx, t.table.id);
    if (check === null) {
      if ((util.jsonOf(ch, 'options', {}) || {}).guest_start === false) throw util.fail(409, 'Your server opens the table first. Ask them to start your order.', 'no_check');
      check = L('lib_checks').create(gctx, { outlet: outletId, mode: 'qr', table: t.table.id, source: 'qr', channel: 'qr', name: '' });
    }
    const r = L('lib_checks').addLines(gctx, check.id, cart.map((l) => ({ item: l.item, qty: l.qty, mods: l.mods, note: l.note })), null);
    const rec = util.newRecord(tx, 'channel_orders');
    const ext = 'T' + Date.now().toString(36).toUpperCase() + $security.randomStringWithAlphabet(3, 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789');
    const lines = L('lib_checks').lineRecs(tx, check.id).filter((l) => r.added.indexOf(l.id) >= 0);
    rec.set('channel', ch.id);
    rec.set('outlet', outletId);
    rec.set('external_id', ext);
    rec.set('display_id', label);
    rec.set('check', check.id);
    rec.set('status', 'new');
    rec.set('mode', 'dine_in');
    rec.set('customer', { name: guestName, phone: '', email: '', address: '', note: '', table: label });
    rec.set('items', lines.map((l) => ({ ref: l.getString('item'), name: l.getString('name'), qty: l.getInt('qty'), unit_minor: l.getInt('unit_minor'), mods: (util.jsonOf(l, 'mods', []) || []).map((m) => ({ name: m.name, qty: m.qty || 1 })), note: l.getString('note'), item: l.getString('item'), line: l.id, problem: '' })));
    rec.set('totals', {});
    rec.set('minor_total', lines.reduce((s, l) => s + l.getInt('unit_minor') * l.getInt('qty'), 0));
    rec.set('currency', tx.findRecordById('outlets', outletId).getString('currency'));
    rec.set('placed_at', util.nowIso());
    rec.set('asap', true);
    rec.set('payment', 'table');
    rec.set('day', L('lib_outlets').today(tx, outletId));
    rec.set('events', [{ at: util.nowIso(), status: 'new', by: guestName !== '' ? guestName : 'Guest', source: 'guest' }]);
    rec.set('errors', []);
    tx.save(rec);
    if (ch.getBool('auto_fire')) L('lib_checks').fire(CH().sysCtx(tx, 'Table ' + label), check.id, { lines: r.added });
    made = { order: rec.id, check: check.id };
  });
  const v = tablePageOp(ctx, { token: p.token });
  v.added = made.order;
  return v;
}

/** table.call: call the server, or ask for the bill. */
function tableCallOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const t = tableByToken(app, util.req(p, 'token'));
  const kind = util.oneOf(p, 'kind', ['server', 'bill'], 'server');
  const check = openCheckOf(app, t.table.id);
  let r = null;
  app.runInTransaction((tx) => {
    r = L('lib_channels_qr').call(tx, t.qr.getString('outlet'), t.table, check !== null ? check.id : '', kind);
  });
  return { kind: kind, repeated: r.repeated, calls: util.findMany(app, 'qr_calls', "table = {:t} && status = 'open'", 'at', 5, { t: t.table.id }).map((x) => x.getString('kind')) };
}

module.exports = { pageOp: pageOp, quoteOp: quoteOp, placeOp: placeOp, statusOp: statusOp, cancelOp: cancelOp, photoOp: photoOp, tablePageOp: tablePageOp, tableAddOp: tableAddOp, tableCallOp: tableCallOp, priceCart: priceCart, outletFacts: outletFacts };
