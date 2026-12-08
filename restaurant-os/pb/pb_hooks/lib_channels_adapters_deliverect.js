/// <reference path="../pb_data/types.d.ts" />
/**
 * Adapter: Deliverect, as a POS integration (Deliverect brings the orders of
 * the platforms it connects and takes the POS's statuses, products and
 * snoozes). From Deliverect's public POS API documentation:
 *
 *   Orders in: Deliverect posts each order to the POS order webhook (here
 *   the hook route), signed in the header x-server-authorization-hmac-sha256
 *   (hex HMAC-SHA256 of the raw body with the HMAC secret Deliverect gives
 *   the integration). orderType 1 pickup, 2 delivery, 3 eat in; amounts are
 *   integers with decimalDigits decimals; a later call with status 100
 *   (Cancel) voids the order.
 *   Token: POST /oauth/token { client_id, client_secret, audience, grant_type: "token" }.
 *   Status: POST /orderStatus/{orderId} { orderId, status, reason, timeStamp, receiptId }
 *   with 20 Accepted, 50 Preparing, 70 Pickup ready, 90 Finalized, 110 Canceled.
 *   86: POST /products/snoozeByPlus { account, location, plus, snoozeEnd }.
 *   Products: POST /productAndCategories (products by PLU and categories).
 *
 * Not verified against a live Deliverect account (see reference/notes/channels.md):
 * the unsnooze path (/products/unsnoozeByPlus), the productAndCategories body
 * beyond plu, name, price, productType and subProducts, and what the order
 * webhook expects in its answer (any 2xx is taken here).
 */
const H = () => require(`${__hooks}/lib_channels_adapters.js`);

const PROD = 'https://api.deliverect.com';
const STAGING = 'https://api.staging.deliverect.com';
const CODES = { accepted: 20, preparing: 50, ready: 70, picked_up: 90, delivered: 90, rejected: 110, cancelled: 110 };
const MODES = { 1: 'pickup', 2: 'delivery', 3: 'dine_in' };

function baseOf(actx) {
  return actx.channel.external.environment === 'staging' ? STAGING : PROD;
}

function flat(subs, dd, exp, out) {
  for (const s of Array.isArray(subs) ? subs : []) {
    if (!s) continue;
    if (s.plu !== undefined || s.name !== undefined) out.push({ ref: String(s.plu || ''), name: String(s.name || ''), qty: Number(s.quantity) > 0 ? Number(s.quantity) : 1, unit_minor: H().rescale(s.price, dd, exp) });
    if (Array.isArray(s.subItems) && s.subItems.length > 0) flat(s.subItems, dd, exp, out);
  }
  return out;
}

function parseOrder(o) {
  const x = o || {};
  const dd = Number.isInteger(x.decimalDigits) ? x.decimalDigits : 2;
  const exp = 2;
  const c = x.customer || {};
  const a = x.deliveryAddress || {};
  const address = [a.street, a.streetNumber, a.postalCode, a.city, a.extraAddressInfo].filter((v) => v).join(', ');
  const pay = x.payment || {};
  const due = x.deliveryIsAsap === true ? '' : H().when(x.deliveryTime || x.pickupTime);
  return {
    external_id: String(x._id || x.channelOrderId || ''),
    display_id: String(x.channelOrderDisplayId || x.channelOrderId || x._id || ''),
    mode: MODES[x.orderType] || 'delivery',
    placed_at: H().when(x.created || x.createdAt || x.date),
    due_at: due,
    asap: x.deliveryIsAsap !== false || due === '',
    customer: { name: String(c.name || ''), phone: String(c.phoneNumber || c.phone || ''), email: String(c.email || ''), address: address, note: String(c.note || '') },
    items: (Array.isArray(x.items) ? x.items : []).map((it) => ({ ref: String(it.plu || ''), plu: String(it.plu || ''), name: String(it.name || ''), qty: Number(it.quantity) > 0 ? Number(it.quantity) : 1, unit_minor: H().rescale(it.price, dd, exp), note: String(it.remark || it.comment || ''), mods: flat(it.subItems, dd, exp, []) })),
    totals: { currency: '', subtotal_minor: null, tax_minor: H().rescale(x.taxTotal, dd, exp), delivery_minor: H().rescale(x.deliveryCost, dd, exp), fees_minor: H().rescale(x.serviceCharge, dd, exp), tip_minor: H().rescale(x.tip, dd, exp), discount_minor: H().rescale(x.discountTotal, dd, exp), total_minor: H().rescale(pay.amount, dd, exp) },
    paid: x.orderIsAlreadyPaid !== false,
    note: String(x.note || ''),
  };
}

function parse(body) {
  const b = body || {};
  if (Number(b.status) === 100) return { kind: 'cancel', external_id: String(b._id || ''), reason: String(b.cancellationReason || '') };
  if (b._id && Array.isArray(b.items)) return { kind: 'order', order: parseOrder(b) };
  return { kind: 'ignore' };
}

function verify(req, secret) {
  const sig = H().header(req, 'x-server-authorization-hmac-sha256');
  return /^[0-9a-fA-F]{64}$/.test(sig) && H().same(sig.toLowerCase(), H().hmacHex(secret, req.body));
}

function token(actx) {
  const have = actx.token.get();
  if (have) return { token: have };
  const r = actx.http({ method: 'POST', url: baseOf(actx) + '/oauth/token', headers: { 'Content-Type': 'application/json' }, body: { client_id: actx.creds.client_id || '', client_secret: actx.creds.client_secret || '', audience: baseOf(actx), grant_type: 'token' } });
  const t = r.json && r.json.access_token ? String(r.json.access_token) : '';
  if (r.status < 200 || r.status >= 300 || t === '') return { error: 'Deliverect sign-in failed: ' + actx.failWords(r), retry: r.status === 0 || r.status >= 500 };
  const exp = r.json.expires_at ? Number(r.json.expires_at) - Date.now() / 1000 : Number(r.json.expires_in) || 3600;
  actx.token.keep(t, exp);
  return { token: t };
}

function call(actx, path, body) {
  const t = token(actx);
  if (!t.token) return { ok: false, error: t.error, retry: t.retry };
  const r = actx.http({ method: 'POST', url: baseOf(actx) + path, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t.token }, body: body });
  if (r.status === 401) actx.token.forget();
  return H().outcome(actx, r);
}

function pushStatus(actx, order, status) {
  const code = CODES[status];
  if (code === undefined) return { ok: false, skip: true, error: 'Deliverect takes no ' + status + ' status' };
  return call(actx, '/orderStatus/' + encodeURIComponent(order.external_id), { orderId: order.external_id, status: code, reason: order.reason || order.note || status, timeStamp: new Date().toISOString(), receiptId: order.display_id });
}

function push86(actx, refs, available, info) {
  const plus = refs.map((r) => r.ref).filter((x) => x);
  const ext = actx.channel.external;
  if (available) return call(actx, '/products/unsnoozeByPlus', { account: ext.account_id, location: ext.location_id, plus: plus });
  const end = info && info.until ? new Date(Date.parse(info.until)).toISOString() : new Date(Date.now() + 86400000).toISOString();
  return call(actx, '/products/snoozeByPlus', { account: ext.account_id, location: ext.location_id, plus: plus, snoozeEnd: end });
}

function pushMenu(actx, menu) {
  const ext = actx.channel.external;
  const products = [];
  for (const it of menu.items) {
    products.push({ productType: 1, plu: it.ref, name: it.name, description: it.description, price: it.price_minor, posCategoryIds: [it.category], subProducts: it.groups.map((g) => 'G-' + g), snoozed: it.eighty_six });
  }
  for (const g of menu.groups) {
    products.push({ productType: 3, plu: 'G-' + g.id, name: g.name, min: g.min, max: g.max, subProducts: g.options.map((o) => o.ref) });
    for (const o of g.options) products.push({ productType: 2, plu: o.ref, name: o.name, price: o.delta_minor, snoozed: o.eighty_six });
  }
  return call(actx, '/productAndCategories', { accountId: ext.account_id, locationId: ext.location_id, products: products, categories: menu.categories.map((c) => ({ posCategoryId: c.id, name: c.name })) });
}

module.exports = {
  label: 'Deliverect',
  kinds: ['delivery'],
  hook: true,
  api: true,
  secret: 'theirs',
  secret_label: 'HMAC secret',
  fields: [
    { key: 'account_id', label: 'Account id', where: 'external', required: true },
    { key: 'location_id', label: 'Location id', where: 'external', required: true },
    { key: 'environment', label: 'Environment', where: 'external', options: ['production', 'staging'], dflt: 'production' },
    { key: 'client_id', label: 'Client id', where: 'credentials', required: true },
    { key: 'client_secret', label: 'Client secret', where: 'credentials', required: true, secret: true },
  ],
  verify: verify,
  parse: parse,
  parseOrder: parseOrder,
  pushStatus: pushStatus,
  pushMenu: pushMenu,
  push86: push86,
};
