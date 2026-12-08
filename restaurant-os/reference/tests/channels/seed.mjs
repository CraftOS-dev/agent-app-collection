// A realistic channels state for screenshots and the browser tests: a Malaysian outlet with a menu,
// own online ordering with delivery zones, QR at the table, GrabFood, Deliverect, a webhook site and a
// platform tablet, orders in every state, a table with guest lines and calls, a payout statement.
//   import { seedAll } from './seed.mjs'; const s = await seedAll(make(port));
import { seedMenu } from './common.mjs';
import * as S from './samples.mjs';

export async function seedAll({ api, hook, hmac, mock }, o = {}) {
  const O = { as: 'owner' };
  await api.setup();
  const outlet = (await api.op('outlets.list', {}, O))[0].id;
  const outletRec = await api.op('outlets.get', { outlet }, O);
  await api.op('outlets.update', { outlet, address: '12 Jalan Telawi 3, Bangsar', phone: '+60 3 2201 1234', hours: [0, 1, 2, 3, 4, 5, 6].map((d) => ({ dow: d, open: '00:00', close: '23:59' })) }, O);
  const slug = outletRec.public_slug;
  const m = await seedMenu(api, outlet);
  if (o.empty === true) return { outlet, slug, m };
  const tender = outletRec.tenders.filter((x) => x.kind !== 'cash')[0];
  const own = await api.op('channels.connect', { outlet, provider: 'own', kind: 'online', name: 'Website' }, O);
  await api.op('online.save', { outlet, public: { pickup: true, delivery: true, zones: [{ name: 'Bangsar', kind: 'postcodes', postcodes: ['59100', '59000'], fee_minor: 500, min_minor: 2000 }, { name: 'Mont Kiara', kind: 'postcodes', postcodes: ['50480'], fee_minor: 900, min_minor: 4000 }], slot_min: 15, days_ahead: 2, note: 'Pickup at the side door on Jalan Telawi 3.' }, payment: { at_pickup: true, cash_on_delivery: true } }, O);
  const qr = await api.op('channels.connect', { outlet, provider: 'own', kind: 'qr', name: 'Table QR' }, O);
  const gf = await api.op('channels.connect', { outlet, provider: 'grabfood', settings: { merchant_id: 'MY-GF-88012' }, credentials: { client_id: 'grab-client', client_secret: 'grab-secret' }, tender: tender.code, commission_bp: 2200 }, O);
  const dv = await api.op('channels.connect', { outlet, provider: 'deliverect', name: 'Foodpanda (Deliverect)', settings: { account_id: 'acc-1', location_id: 'loc-1' }, credentials: { client_id: 'dv', client_secret: 'dvs' }, secret: 'dv-hmac', tender: tender.code, commission_bp: 2500, auto_accept: true }, O);
  const wh = await api.op('channels.connect', { outlet, provider: 'webhook', kind: 'online', name: 'Catering site', settings: { callback_url: mock.url + '/webhook' }, tender: tender.code }, O);
  const man = await api.op('channels.connect', { outlet, provider: 'manual', name: 'ShopeeFood tablet', tender: tender.code, commission_bp: 2000 }, O);
  // Orders
  const tok = await hook(gf.id, JSON.stringify({ client_id: gf.id, client_secret: gf.secret_once }), {}, 'oauth');
  const bearer = { Authorization: 'Bearer ' + tok.body.access_token };
  const n = Date.now().toString(36);
  const g1 = await hook(gf.id, S.grab(m, 'gf' + n + 'a').body, bearer);
  const g2 = await hook(gf.id, S.grab(m, 'gf' + n + 'b', { items: [{ id: m.items['Nasi lemak'], grabItemID: 'G2', quantity: 2, price: 2190, tax: 131, specifications: 'Extra sambal', modifiers: [] }, { id: m.items['Iced tea'], grabItemID: 'G3', quantity: 2, price: 650, tax: 39, specifications: '', modifiers: [] }] }).body, bearer);
  const d1 = S.deliverect(m, 'dv' + n + 'a');
  const d1raw = JSON.stringify(d1.body);
  await hook(dv.id, d1raw, { 'x-server-authorization-hmac-sha256': hmac('dv-hmac', d1raw) });
  const wu = S.webhook(m, 'CAT-' + n, { items: [{ ref: 'NOPE', name: 'Party platter', qty: 1 }, { ref: m.items.Satay, name: 'Satay', qty: 4 }] });
  const wur = JSON.stringify(wu.body);
  await hook(wh.id, wur, { 'X-RO-Signature': 'sha256=' + hmac(wh.secret_once, wur) });
  await api.op('channel-orders.accept', { order: g2.body.order, prep_min: 20 }, O);
  await api.op('channel-orders.add', { channel: man.id, external_id: 'SF-' + n, display_id: '#4471', lines: [{ item: m.items.Burger, qty: 1, mods: [{ option: m.options.Medium }] }, { item: m.items.Cheesecake, qty: 1 }], name: 'Wei Jie' }, O);
  // An own online order, ready
  const cart = [{ item: m.items.Burger, qty: 2, mods: [{ group: m.groups.doneness, option: m.options.Medium }, { group: m.groups.extras, option: m.options.Cheese }] }, { item: m.items['Iced tea'], qty: 2 }];
  const q = await api.op('order.quote', { slug, cart, mode: 'pickup' }, { as: 'anon' });
  const placed = await api.op('order.place', { slug, cart, mode: 'pickup', name: 'Lee Wei', phone: '+60123456700', expected_total: q.totals.total_minor }, { as: 'anon' });
  const st = await api.op('order.status', { token: placed.token }, { as: 'anon' });
  const own1 = (await api.op('channel-orders.list', { outlet, channel: own.id }, O)).orders[0];
  await api.op('kitchen.ready', { check: own1.check.id }, O);
  // QR
  const qrs = await api.op('qr.make', { outlet }, O);
  const t5 = qrs.tables.find((x) => x.label === 'T5');
  await api.op('table.add', { token: t5.token, lines: [{ item: m.items.Satay, qty: 2 }, { item: m.items.Beer, qty: 2 }], name: 'Ana' }, { as: 'anon' });
  await api.op('table.call', { token: t5.token, kind: 'bill' }, { as: 'anon' });
  // 86 to show a tablet to-do and a sold out item
  await api.op('eighty-six.set', { item: m.items.Ribeye, back: 'end_of_day', outlet }, O);
  // Payout
  const upOrders = (await api.op('channel-orders.list', { outlet, channel: gf.id, show: 'all' }, O)).orders;
  const lines = ['Order ID,Date,Gross,Commission,Fees,Net'];
  for (const x of upOrders) lines.push(`${x.display_id},${x.day},${(x.total_minor / 100).toFixed(2)},${((x.total_minor * 0.25) / 100).toFixed(2)},0.00,${((x.total_minor * 0.75) / 100).toFixed(2)}`);
  lines.push(`GF-999,${upOrders[0].day},42.00,9.24,0.00,32.76`);
  const pay = await api.op('payouts.import', { channel: gf.id, csv: lines.join('\n'), mapping: { order: 'Order ID', day: 'Date', gross: 'Gross', commission: 'Commission', fees: 'Fees', net: 'Net' }, filename: 'grabfood-weekly.csv' }, O);
  await api.op('test.minute', {}, O);
  return { outlet, slug, m, channels: { own, qr, gf, dv, wh, man }, status_token: placed.token, status: st, table: t5, payout: pay.id, grabOrder: g1.body.order };
}
