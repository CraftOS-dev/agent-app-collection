// Integration 3 through the operations, on a fresh database (with hooks/ copied into pb_hooks):
// the kitchen's ready events reaching a channel (no record hook), channels' public facts and the
// packs' bans, the delivery fee off the kitchen's all-day count, the menu's margin guard from the
// plate cost, modifier options that deplete stock, a refund's Back to stock per line, labour in the
// day summary and Home, guest money words, clearing a temperature limit, the refusal wording,
// local time in previews, a booking's allergies kept on the guest, yesterday after an early close.
//   node backend.mjs <app dir> <port>
import crypto from 'node:crypto';
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [appDir, portArg] = process.argv.slice(2);
const port = Number(portArg || 3255);
const { client } = await import(pathToFileURL(join(appDir, 'tools', 'dev', 'api.mjs')).href);
const api = client({ port, app: appDir });
const results = [];
const t = (name, ok, detail) => {
  results.push({ name, ok: !!ok });
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (!ok && detail !== undefined ? '  ' + JSON.stringify(detail).slice(0, 900) : ''));
};
const O = { as: 'owner' };
const A = { as: 'agent' };
const ANON = { as: 'anon' };
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

// A platform's callback address: records what Restaurant OS tells it.
const calls = [];
const mock = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    let json = null;
    try {
      json = JSON.parse(body);
    } catch {
      json = body;
    }
    calls.push({ path: req.url, sig: String(req.headers['x-ro-signature'] || ''), body: json, raw: body });
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end('{"ok":true}');
  });
});
await new Promise((r) => mock.listen(0, '127.0.0.1', r));
const MOCK = 'http://127.0.0.1:' + mock.address().port;

/* ---------------------------------------------------------------- world */
const s = await api.setup();
const outlet = s.outlet.id;
await api.op('outlets.update', { outlet, address: '12 Jalan Telawi', public_slug: 'telawi' }, O);
const roles = await api.op('roles.list', {}, O);
const role = (code) => roles.find((r) => r.code === code).id;
const ben = await api.op('staff.add', { name: 'Ben Tan', display_name: 'Ben', role: role('server'), pin: '4321', colour: 3 }, O);
const st = await api.op('stations.list', { outlet }, O);
const stations = st.stations ?? st;
const kitchen = stations.find((x) => x.kind === 'prep');
const bar = stations.find((x) => x.kind === 'bar');
const mains = (await api.op('categories.add', { name: 'Mains', station: kitchen.id, course: 'mains' }, O)).id;
const drinks = (await api.op('categories.add', { name: 'Drinks', station: bar.id, course: 'drinks' }, O)).id;
const extras = await api.op('modifiers.add-group', { name: 'Extras', min: 0, max: 3, options: [{ name: 'Extra shot', price: '2.00' }, { name: 'Extra patty', price: '6.00' }] }, O);
const opt = {};
for (const x of extras.group.options) opt[x.name] = x.id;
const item = async (name, category, price, extra = {}) => (await api.op('items.add', { name, category, price, tax_class: category === drinks ? 'drink' : 'food', status: 'live', ...extra }, O)).id;
const BURGER = await item('Burger', mains, '30.00', { modifier_groups: [extras.group.id], plu: 'P201' });
const LATTE = await item('Latte', drinks, '12.00', { modifier_groups: [extras.group.id] });
const COLA = await item('Cola can', drinks, '6.00');
const tb = await api.op('zzi3.tables', { outlet }, O);
await api.device('register');
await api.unlock('register', ben.id, '4321');
const card = 'card';

/* ------------------------------------- 1. the kitchen's ready events */
const wh = await api.op('channels.connect', { outlet, provider: 'webhook', kind: 'delivery', name: 'Delivery hub', settings: { callback_url: MOCK + '/webhook' }, tender: card, auto_fire: true }, O);
const secret = wh.secret_once;
t('a webhook channel connected (secret once)', typeof secret === 'string' && secret.length > 10, wh);
const order1 = { event: 'order.created', order: { id: 'HUB-1', number: '1001', type: 'delivery', placed_at: new Date().toISOString(), customer: { name: 'Tan', phone: '+60123000111' }, items: [{ ref: BURGER, name: 'Burger', qty: 1, unit_minor: 3000, mods: [] }, { ref: LATTE, name: 'Latte', qty: 1, unit_minor: 1200, mods: [] }], totals: { currency: 'MYR', total_minor: 4452 }, paid: true } };
const raw1 = JSON.stringify(order1);
const hook = await fetch(api.base + '/api/channels/hook/' + wh.id, { method: 'POST', headers: { 'content-type': 'application/json', 'X-RO-Signature': 'sha256=' + crypto.createHmac('sha256', secret).update(raw1).digest('hex') }, body: raw1 });
const hookBody = await hook.json();
t('a signed delivery order arrives and becomes a check', hook.status === 200 && hookBody.ok === true, hookBody);
let inc = await api.op('channel-orders.incoming', { outlet }, { as: 'device:register' });
const o1 = inc.orders.find((x) => x.external_id === 'HUB-1');
t('it rings on the register (incoming, new)', o1 !== undefined && o1.status === 'new', inc);
await api.op('zzi3.reset', {}, O);
await api.op('channel-orders.accept', { order: o1.id, prep_min: 15 }, { as: 'device:register' });
let o1v = await api.op('channel-orders.get', { order: o1.id }, O);
t('accepted by the server on the register: the channel fires it, preparing', o1v.status === 'preparing', o1v.status);
const board = await api.op('kitchen.board', { outlet, station: '' }, O);
const tickets = board.tickets.filter((x) => x.check === o1v.check.id);
t('two tickets (kitchen and bar)', tickets.length === 2, board.tickets.map((x) => x.check));
const kt = tickets.find((x) => x.station === kitchen.id);
const bt = tickets.find((x) => x.station === bar.id);
await api.op('kitchen.done-item', { item: kt.items[0].id, done: true }, O);
let ev = (await api.op('zzi3.events', {}, O)).events;
t('an item done everywhere emits kitchen.ready { check, station, lines } for its line', ev.length === 1 && ev[0].name === 'kitchen.ready' && ev[0].payload.check === o1v.check.id && ev[0].payload.station === kitchen.id && ev[0].payload.lines.length === 1, ev);
await api.op('kitchen.done-item', { item: kt.items[0].id, done: true }, O);
ev = (await api.op('zzi3.events', {}, O)).events;
t('a repeated tap tells nobody twice', ev.length === 1, ev);
await api.op('kitchen.bump', { ticket: kt.id }, O);
ev = (await api.op('zzi3.events', {}, O)).events;
t('the kitchen ticket bumped: no order.ready while the bar cooks', !ev.some((e) => e.name === 'order.ready'), ev);
o1v = await api.op('channel-orders.get', { order: o1.id }, O);
t('the channel order is still preparing', o1v.status === 'preparing', o1v.status);
await api.op('kitchen.bump', { ticket: bt.id }, O);
ev = (await api.op('zzi3.events', {}, O)).events;
const ready = ev.filter((e) => e.name === 'order.ready');
t('the last station bumped: kitchen.ready for the bar line and order.ready { check } once', ready.length === 1 && ready[0].payload.check === o1v.check.id && ev.some((e) => e.name === 'kitchen.ready' && e.payload.station === bar.id), ev);
o1v = await api.op('channel-orders.get', { order: o1.id }, O);
t('order.ready reaches the channel: the order is ready (kitchen in its history)', o1v.status === 'ready' && JSON.stringify(o1v.events).includes('kitchen'), o1v);
const pushes = await api.op('zzi3.pushes', { channel: wh.id }, O);
t('the platform is told through the outbox (status ready queued)', pushes.some((x) => x.kind === 'status' && x.payload.status === 'ready'), pushes);
await api.op('zzi3.minute', {}, O);
await new Promise((r) => setTimeout(r, 300));
const readyCall = calls.find((c) => c.body && c.body.event === 'order.status' && JSON.stringify(c.body).includes('ready'));
t('the minute job sends it: the platform records the ready status, signed', readyCall !== undefined && readyCall.sig === 'sha256=' + crypto.createHmac('sha256', secret).update(readyCall.raw).digest('hex'), calls.map((c) => c.body));
const routes = readFileSync(join(appDir, 'pb', 'pb_hooks', 'lib_channels_routes.pb.js'), 'utf8');
t('the record hook on kitchen_orders is gone', !routes.includes('kitchen_orders') && !routes.includes('onRecordAfterUpdateSuccess'));
// The expo's Ready (outlet setting: ready by expo) emits order.ready once.
await api.op('kitchen.settings-save', { outlet, ready_by: 'expo' }, O);
let c2 = await api.op('checks.open', { mode: 'takeaway', lines: [{ item: BURGER, qty: 1 }] }, O);
c2 = (await api.op('checks.fire', { check: c2.id }, O)).check ?? c2;
await api.op('zzi3.reset', {}, O);
const t2 = (await api.op('kitchen.board', { outlet, station: kitchen.id }, O)).tickets.find((x) => x.check === c2.id);
await api.op('kitchen.bump', { ticket: t2.id }, O);
ev = (await api.op('zzi3.events', {}, O)).events;
t('ready by expo: a bump alone is not the whole order', !ev.some((e) => e.name === 'order.ready'), ev);
await api.op('kitchen.ready', { check: c2.id }, O);
await api.op('kitchen.ready', { check: c2.id }, O);
ev = (await api.op('zzi3.events', {}, O)).events;
t("the expo's Ready emits order.ready once (a second Ready repeats nothing)", ev.filter((e) => e.name === 'order.ready').length === 1, ev);
await api.op('kitchen.settings-save', { outlet, ready_by: 'stations' }, O);

/* ------------------------- 7. the delivery fee is not a kitchen dish */
const own = await api.op('channels.connect', { outlet, provider: 'own', kind: 'online', name: 'Website' }, O);
await api.op('online.save', { outlet, public: { pickup: true, delivery: true, zones: [{ name: 'Bangsar', kind: 'postcodes', postcodes: ['591'], fee_minor: 500, min_minor: 4000 }], slot_min: 15, days_ahead: 2 }, payment: { at_pickup: true, cash_on_delivery: true } }, O);
const cart = [{ item: BURGER, qty: 1 }];
const qLow = await api.op('order.quote', { slug: 'telawi', cart, mode: 'delivery', postcode: '59100' }, ANON);
const low = qLow.problems.find((x) => x.code === 'below_minimum');
t('guest money words: "Delivery here starts at RM 40.00." (outlet locale and currency, not "MYR 40.00")', low !== undefined && low.message === 'Delivery here starts at RM 40.00.', qLow.problems);
const cart2 = [{ item: BURGER, qty: 2 }];
const qd = await api.op('order.quote', { slug: 'telawi', cart: cart2, mode: 'delivery', postcode: '59100' }, ANON);
const placed = await api.op('order.place', { slug: 'telawi', cart: cart2, mode: 'delivery', postcode: '59100', address: '1 Jalan Maarof', name: 'Lee', phone: '+60123456700', expected_total: qd.totals.total_minor }, ANON);
t('a delivery order placed online with its fee', typeof placed.token === 'string', placed);
const ownOrders = await api.op('channel-orders.list', { outlet, channel: own.id }, O);
const ownOrder = (ownOrders.orders ?? ownOrders).find((x) => x.channel === own.id) ?? (ownOrders.orders ?? ownOrders)[0];
const ownCheck = await api.op('checks.get', { check: ownOrder.check.id }, O);
const feeLine = ownCheck.lines.find((l) => l.item === '');
t('the check carries the delivery fee as a line without a menu item', feeLine !== undefined, ownCheck.lines);
const allDay = await api.op('kitchen.all-day', { outlet }, O);
t("the kitchen's all-day held count has no delivery fee (only kitchen-routed dishes)", !JSON.stringify(allDay).includes(feeLine?.name ?? 'Delivery') && JSON.stringify(allDay).includes('Burger'), allDay);
const badTotal = await api.call('order.place', { slug: 'telawi', cart: cart2, mode: 'delivery', postcode: '59100', address: '1 Jalan Maarof', name: 'Lee', phone: '+60123456700', expected_total: qd.totals.total_minor + 1 }, ANON);
t('guest money words in a refusal: "The total changed to RM ..." with total_minor for the page', badTotal.status === 409 && badTotal.body.code === 'total_changed' && /^The total changed to RM \d/.test(badTotal.body.message) && badTotal.body.data.total_minor === qd.totals.total_minor, badTotal.body);

/* ------------------------------- 2. public facts honour the rule packs */
await api.op('outlets.update', { outlet, service_charge: { rate_bp: 1000, applies: 'always', party_min: 1, taxable: false, label: 'Service charge' } }, O);
let pg = await api.op('order.page', { slug: 'telawi' }, ANON);
t('Malaysia: a 10% service charge is shown to guests (the rules allow it)', pg.outlet.service_charge !== null && pg.outlet.service_charge.rate_bp === 1000, pg.outlet);
const mx = await api.op('outlets.add', { name: 'Polanco', country: 'MX', currency: 'MXN', timezone: 'America/Mexico_City', locale: 'es-MX', tax_mode: 'inclusive', public_slug: 'polanco', taxes: [{ class: 'food', name: 'IVA', label: 'IVA 16%', rate_bp: 1600, mode: 'all', stack_order: 0 }], service_charge: { rate_bp: 1000, applies: 'always', party_min: 1, taxable: false, label: 'Propina' } }, O);
await api.op('channels.connect', { outlet: mx.id, provider: 'own', kind: 'online', name: 'Web' }, O);
pg = await api.op('order.page', { slug: 'polanco' }, ANON);
t("Mexico: the automatic 'tip' the rules refuse is never shown to guests", pg.outlet.service_charge === null, pg.outlet);
const ban = await api.op('outlet-packs.check', { outlet: mx.id, option: 'auto_tip' }, O);
t('the outlet form warns through outlet-packs.check (lib_packs.forbidden): auto_tip refused in Mexico with the reason', ban.forbidden === true && ban.reason !== '', ban);
const ok = await api.op('outlet-packs.check', { outlet, option: 'auto_tip' }, O);
t('Malaysia: no ban, no warning', ok.forbidden === false, ok);
await api.op('outlets.update', { outlet, service_charge: { rate_bp: 1000, applies: 'never', party_min: 1, taxable: false, label: 'Service charge' } }, O);

/* -------------------------------------------- 3a. the margin guard */
const beef = await api.op('stock-edit.add', { outlet, name: 'Beef patty', count_unit: 'each', cost: '9.00', kind: 'ingredient' }, O);
const coffee = await api.op('stock-edit.add', { outlet, name: 'Coffee beans', count_unit: 'kg', cost: '80.00', kind: 'ingredient' }, O);
const cola = await api.op('stock-edit.add', { outlet, name: 'Cola 330 ml can', count_unit: 'each', cost: '1.50', kind: 'drink' }, O);
for (const x of [beef, coffee, cola]) await api.op('stock-edit.adjust', { item: x.id, outlet, qty: 100, reason: 'Opening stock' }, O);
await api.op('recipes.save', { item: BURGER, lines: JSON.stringify([{ stock_item: beef.id, qty: 1, unit: 'each' }]), outlet }, O);
await api.op('recipes.save', { item: LATTE, lines: JSON.stringify([{ stock_item: coffee.id, qty: 18, unit: 'g' }]), outlet }, O);
await api.op('recipes.save', { item: COLA, lines: JSON.stringify([{ stock_item: cola.id, qty: 1, unit: 'each' }]), outlet }, O);
const cost = await api.op('recipes.get', { item: BURGER, outlet }, O);
t('the burger costs 9.00 a plate (recipe known)', JSON.stringify(cost).includes('"known":true'), cost.cost ?? cost);
await api.op('settings.guards', { min_margin_pct: 60, max_price_change_pct: 50 }, O);
await api.op('settings.autonomy', { kind: 'menu', mode: 'auto' }, O);
const lowP = await api.op('items.change', { item: BURGER, price: '20.00', why: 'Lunch promotion' }, A);
t('the agent lowering the price under the minimum margin is a proposal, with the reason from the plate cost', lowP.proposed === true && JSON.stringify(lowP).toLowerCase().includes('margin'), lowP);
const okP = await api.op('items.change', { item: BURGER, price: '32.00', why: 'Beef costs more' }, A);
t('a change that keeps the margin goes through on its own (automatic)', okP.proposed !== true, okP);
await api.op('settings.autonomy', { kind: 'menu', mode: 'propose' }, O);

/* ----------------------------------- 3b. modifier options deplete stock */
const link = await api.op('recipes.option-save', { option: opt['Extra shot'], stock_item: coffee.id, qty: 18, unit: 'g' }, O);
t('an option linked to a stock item (18 g of coffee beans)', link.uses && link.uses.stock_item === coffee.id && near(link.uses.qty, 18) && link.uses.unit === 'g', link);
const prop = await api.op('recipes.option-save', { option: opt['Extra patty'], stock_item: beef.id, qty: 1, unit: 'each', why: 'Extra patty uses one' }, A);
t('from the agent the link is a proposal (kind stock)', prop.proposed === true, prop);
await api.op('recipes.option-save', { option: opt['Extra patty'], stock_item: beef.id, qty: 1, unit: 'each' }, O);
const listed = await api.op('recipes.options', {}, O);
t('recipes.options lists what each option takes', listed.options.find((x) => x.option === opt['Extra shot']).uses.name === 'Coffee beans', listed.options);
const before = (id) => api.op('stock.item', { item: id, outlet }, O).then((x) => x.here);
const c0 = await before(coffee.id);
const b0 = await before(beef.id);
const chk = await api.op('checks.open', { mode: 'takeaway', lines: [{ item: LATTE, qty: 2, mods: [{ group: extras.group.id, option: opt['Extra shot'], qty: 1 }] }, { item: BURGER, qty: 1, mods: [{ group: extras.group.id, option: opt['Extra patty'], qty: 1 }] }] }, O);
const paid = await api.op('checks.pay', { check: chk.id, payments: [{ tender: card, amount_minor: chk.totals.total_minor, ref: 't' }], expected_total: chk.totals.total_minor }, O);
const c1 = await before(coffee.id);
const b1 = await before(beef.id);
t('2 lattes with an extra shot take 2 x (18 + 18) g = 0.072 kg of coffee', near(c0 - c1, 0.072), c0 - c1);
t('a burger with an extra patty takes 2 patties', near(b0 - b1, 2), b0 - b1);
const moves = await api.op('zzi3.moves', { ref: paid.sale.id }, O);
t('one move per line and stock item (options join their line)', moves.length === 2 && moves.every((m) => m.kind === 'sale'), moves);
const unlinked = await api.call('recipes.option-save', { option: opt['Extra shot'], stock_item: coffee.id, qty: 1, unit: 'cup' }, O);
t('a unit that does not convert is refused, not guessed', unlinked.status === 400 && unlinked.body.data.param === 'unit', unlinked.body);

/* ------------------------------------- 3c. Back to stock on a refund */
const cola0 = await before(cola.id);
const colaSale = await api.op('checks.open', { mode: 'takeaway', lines: [{ item: COLA, qty: 2 }, { item: BURGER, qty: 1 }] }, O);
const colaPaid = await api.op('checks.pay', { check: colaSale.id, payments: [{ tender: card, amount_minor: colaSale.totals.total_minor, ref: 't' }], expected_total: colaSale.totals.total_minor }, O);
const sale = await api.op('sales.get', { sale: colaPaid.sale.id }, O);
const rl = await api.op('stock.refund-lines', { sale: sale.id }, { as: 'device:register' });
const colaKey = sale.lines.find((l) => l.name === 'Cola can').key;
const burgerKey = sale.lines.find((l) => l.name === 'Burger').key;
t('stock.refund-lines: the cans are unopened goods, the burger is not; unopened go back by default', rl.unopened_back === true && rl.lines.find((x) => x.key === colaKey).unopened === true && rl.lines.find((x) => x.key === burgerKey).unopened === false, rl);
const b2 = await before(beef.id);
await api.op('zzi3.reset', {}, O);
const refund = await api.op('sales.refund', { sale: sale.id, full: true, tender: card, refund_reason: 'wrong_order', back_to_stock: [colaKey] }, O);
const cola2 = await before(cola.id);
const b3 = await before(beef.id);
t('refund with Back to stock on the cans only: 2 cans come back, the burger does not', near(cola2 - (cola0 - 2), 2) && near(b3, b2), { cola0, cola2, b2, b3 });
ev = (await api.op('zzi3.events', {}, O)).events;
t('sale.refunded carries the choice (back_to_stock)', ev.some((e) => e.name === 'sale.refunded' && JSON.stringify(e.payload.back_to_stock) === JSON.stringify([colaKey])), ev);
const s2 = await api.op('checks.open', { mode: 'takeaway', lines: [{ item: COLA, qty: 1 }] }, O);
const p2 = await api.op('checks.pay', { check: s2.id, payments: [{ tender: card, amount_minor: s2.totals.total_minor, ref: 't' }], expected_total: s2.totals.total_minor }, O);
await api.op('stock-edit.settings', { refund_return: JSON.stringify(['wrong_order']) }, O);
const cola3 = await before(cola.id);
await api.op('sales.refund', { sale: p2.sale.id, full: true, tender: card, refund_reason: 'wrong_order', back_to_stock: [] }, O);
t("the person's choice wins over the stock settings' reasons (nothing ticked: nothing back)", near(await before(cola.id), cola3), cola3);
const s3 = await api.op('checks.open', { mode: 'takeaway', lines: [{ item: COLA, qty: 1 }] }, O);
const p3 = await api.op('checks.pay', { check: s3.id, payments: [{ tender: card, amount_minor: s3.totals.total_minor, ref: 't' }], expected_total: s3.totals.total_minor }, O);
const cola4 = await before(cola.id);
await api.op('sales.refund', { sale: p3.sale.id, full: true, tender: card, refund_reason: 'wrong_order' }, O);
t('without a choice (API), the stock settings decide as before (a listed reason puts stock back)', near(await before(cola.id), cola4 + 1), cola4);
const sset = await api.op('stock.settings', {}, O);
t('stock settings carry refund_unopened_back (on by default)', sset.refund_unopened_back === true, sset);
await api.op('stock-edit.settings', { refund_unopened_back: false }, O);
t('and it can be switched off', (await api.op('stock.settings', {}, O)).refund_unopened_back === false);

/* -------------------------------------------------- 4. labour */
await api.op('staff.update', { staff: ben.id, pay: JSON.stringify({ type: 'hourly', rate_minor: 2000, currency: 'MYR' }) }, O);
let home = await api.op('home.today', { outlet }, O);
t('Home: no labour readout before any punch (no time clock in use)', home.labour === null, home.labour);
const lt = await api.op('outlets.get', { outlet }, O);
const today = lt.today;
const local = await api.op('app.shell', {}, O);
// Two punches through the manager's edit: in 3 hours ago, out an hour ago (local time at the outlet).
const nowLocal = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(Date.now() - 3 * 3600000));
const part = (p, k) => p.find((x) => x.type === k).value;
const inAt = part(nowLocal, 'year') + '-' + part(nowLocal, 'month') + '-' + part(nowLocal, 'day') + ' ' + part(nowLocal, 'hour') + ':' + part(nowLocal, 'minute');
const outLocalP = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(Date.now() - 1 * 3600000));
const outAt = part(outLocalP, 'year') + '-' + part(outLocalP, 'month') + '-' + part(outLocalP, 'day') + ' ' + part(outLocalP, 'hour') + ':' + part(outLocalP, 'minute');
await api.op('clock.edit', { outlet, staff: ben.id, kind: 'in', at: inAt, reason: 'Forgot to clock in' }, O);
await api.op('clock.edit', { outlet, staff: ben.id, kind: 'out', at: outAt, reason: 'Forgot to clock out' }, O);
home = await api.op('home.today', { outlet }, O);
const day = await api.op('reports.day', { outlet, day: home.day }, O);
const lc = await api.op('labour.cost', { outlet, from: home.day, to: home.day }, O);
t('reports.day labour_minor is the worked cost of the day (lib_team.labourCost)', day.labour_minor === lc.actual_minor && day.labour_minor > 0, { day: day.labour_minor, lc });
t('Home: labour shows once there are punches, with its share of net sales', home.labour !== null && home.labour.minor === lc.actual_minor && (home.now.net_minor > 0 ? home.labour.pct_bp === Math.round((lc.actual_minor * 10000) / home.now.net_minor) : home.labour.pct_bp === null), { labour: home.labour, net: home.now.net_minor, today, shell: local.today });

/* --------------------------------- 5. money words in a recovery offer */
const g = (await api.op('guests.upsert', { name: 'Aminah Yusof', phone: '012-345 6789', outlet }, O)).guest;
const fc = await api.op('checks.open', { mode: 'takeaway', lines: [{ item: COLA, qty: 1 }] }, O);
await api.op('guests.attach', { check: fc.id, guest: g.id }, O);
const fcv = await api.op('checks.get', { check: fc.id }, O);
const fpaid = await api.op('checks.pay', { check: fc.id, payments: [{ tender: card, amount_minor: fcv.totals.total_minor, ref: 't' }], expected_total: fcv.totals.total_minor }, O);
const fsale = await api.op('sales.get', { sale: fpaid.sale.id }, O);
const rcpt = await api.op('reach.receipt', { token: fsale.token }, ANON);
await api.op('feedback.answer', { token: rcpt.feedback, score: 1, comment: 'Cold food i3' }, ANON);
const fl = await api.op('feedback.list', { outlet }, O);
const fb = fl.rows.find((r) => r.comment === 'Cold food i3');
const dr = await api.op('feedback.recovery-draft', { feedback: fb.id, message: 'Sorry about the wait.', offer: '10.00' }, O);
const rec = dr.feedback.recovery ?? dr.feedback;
t('a recovery offer is named in the outlet locale and currency: "RM 10.00 off your next visit"', JSON.stringify(rec).includes('RM 10.00 off your next visit') && !JSON.stringify(rec).includes('MYR 10.00'), rec);

/* ------------------------------------ 6. clearing a temperature limit */
const pt = await api.op('temps.point-save', { outlet, name: 'Hot hold', kind: 'hot_hold', min: 60, max: 90, unit: 'c' }, O);
t('a point with both limits', pt.min === 60 && pt.max === 90 && pt.bounds === 'both', pt);
const cleared = await api.op('temps.point-save', { point: pt.id, max: '' }, O);
t('max sent empty clears it (nullable param): min only', cleared.max === null && cleared.min === 60 && cleared.bounds === 'min', cleared);
const cleared2 = await api.call('temps.point-save', { point: pt.id, min: null }, O);
t('clearing the last limit is refused (a point needs one)', cleared2.status === 400 && cleared2.body.code === 'limits_needed', cleared2.body);
const kept = await api.op('temps.point-save', { point: pt.id, name: 'Hot hold 1' }, O);
t('a change without the limits keeps them (absent is not empty)', kept.min === 60 && kept.max === null && kept.name === 'Hot hold 1', kept);

/* ---------------------------------------------- 9. the person surface */
// shifts.list (every drawer's shifts) still needs cash rights. shifts.x is open to register edit since the polish
// pass (a role with drawer_x reads its own drawer), so its params are read before the handler refuses a server.
const ref = await api.call('shifts.list', { outlet }, { as: 'device:register' });
t('the refusal names what is needed in words ("cannot do this (needs view access to Cash and payments or full access to Register)")', ref.status === 403 && ref.body.message === 'Your role cannot do this (needs view access to Cash and payments or full access to Register).', ref.body);
const six = await api.op('eighty-six.set', { item: BURGER, back: 'end_of_day', why: 'Out of patties' }, A);
const after = JSON.stringify(six.preview.fields);
t('the 86 preview says local time and the trading day it ends ("until ... 04:00 local time (the end of trading day ...)")', /until \d{4}-\d{2}-\d{2} 04:00 local time \(the end of trading day \d{4}-\d{2}-\d{2}\)/.test(after), six.preview);
await api.op('booking-shifts.defaults', { outlet }, O);
const tomorrow = new Date(Date.parse(today + 'T12:00:00Z') + 86400000).toISOString().slice(0, 10);
const bk = await api.op('bookings.create', { outlet, day: tomorrow, time: '19:00', party: 2, name: 'Mei Ling', phone: '+60123999888', allergies: JSON.stringify({ codes: ['peanuts'], note: 'severe' }), keep_allergies: true, force: true }, O).catch((e) => e.body);
const gb = bk && bk.guest ? await api.op('guests.get', { guest: bk.guest }, O) : null;
const gbv = gb ? (gb.guest ?? gb) : null;
t("a booking's allergies go onto the guest profile it makes, when the guest agreed (keep_allergies)", gbv !== null && gbv.allergies.codes.includes('peanuts') && gbv.allergies.note === 'severe', { bk, gbv });
const bk2 = await api.op('bookings.create', { outlet, day: tomorrow, time: '19:30', party: 2, name: 'Raj', phone: '+60123999777', allergies: JSON.stringify({ codes: ['milk'], note: '' }), force: true }, O).catch((e) => e.body);
const gb2 = bk2 && bk2.guest ? await api.op('guests.get', { guest: bk2.guest }, O) : null;
const gb2v = gb2 ? (gb2.guest ?? gb2) : null;
t('without the guest saying yes the profile keeps nothing', gb2v !== null && gb2v.allergies.codes.length === 0, gb2v);

// Yesterday after an early close: the trading day before today's, never today's date.
const reg = await api.op('shifts.current', {}, { as: 'device:register' }).catch(() => null);
const openChecks = await api.op('checks.list', { status: 'open' }, O);
for (const c of openChecks.checks) {
  const cv = await api.op('checks.get', { check: c.id }, O);
  await api.op('checks.pay', { check: c.id, payments: [{ tender: card, amount_minor: cv.balance_minor ?? cv.totals.total_minor, ref: 'close' }] }, O);
}
await api.op('days.close', { outlet }, O).catch((e) => e.body);
const cur = await api.op('days.current', { outlet }, O);
const y = await api.op('reports.sales', { outlet, period: 'yesterday' }, O);
const td = await api.op('reports.sales', { outlet, period: 'today' }, O);
const yf = y.period ? y.period.from : y.from;
const tf = td.period ? td.period.from : td.from;
const prevDay = new Date(Date.parse(today + 'T12:00:00Z') - 86400000).toISOString().slice(0, 10);
t('after an early close sales land on the next trading day (days.current says so: after_early_close)', cur.after_early_close === true && cur.day > today && cur.today === today, cur);
t("after an early close 'yesterday' is still the previous trading day, and 'today' the day just closed", yf === prevDay && tf === today, { yf, tf, today, prevDay, reg: reg !== null });

/* ------------------------------------------------------------- done */
mock.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exitCode = failed.length > 0 ? 1 : 0;
