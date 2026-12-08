/// <reference path="../pb_data/types.d.ts" />
/**
 * Adapter: GrabFood (the GrabFood partner API, access by Grab's approval).
 * From Grab's published SDK (github.com/grab/grabfood-api-sdk-go):
 *
 *   To Grab: OAuth2 POST https://api.grab.com/grabid/v1/oauth2/token
 *   { client_id, client_secret, grant_type: client_credentials, scope:
 *   food.partner_api }; partner endpoints under
 *   https://partner-api.grab.com/grabfood:
 *     POST /partner/v1/order/prepare   { orderID, toState }        accept or reject
 *     POST /partner/v1/orders/mark     { orderID, markStatus: 1 }  ready (2 completes a dine-in order)
 *     PUT  /partner/v1/merchant/pause  { merchantID, isPause, duration }
 *     PUT  /partner/v1/batch/menu      { merchantID, field, menuEntities }   availability of items or modifiers
 *     POST /partner/v1/merchant/menu/notification { merchantID }  Grab then reads the menu from the partner
 *   From Grab (webhooks to the partner): Submit order (SubmitOrderRequest:
 *   orderID, shortOrderNumber, merchantID, partnerMerchantID, items with
 *   id, quantity, price in minor units tax included, modifiers, price,
 *   currency { code, exponent }, featureFlags { orderType, orderAcceptedType },
 *   receiver, scheduledTime), push order state, and the menu read. Grab
 *   gets a token from the partner first: this channel answers it at
 *   /api/channels/hook/<channel>/oauth with the channel id as client id and
 *   the secret this app made as client secret, and takes Bearer tokens on
 *   the other calls.
 *
 * Not verified (see reference/notes/channels.md): the exact toState words
 * (Accepted, Rejected), the pause durations (30m, 1h, 24h), the state names
 * of the order state push, the menu read format beyond its main fields, and
 * the answer Grab expects from the partner's endpoints (200 here).
 */
const H = () => require(`${__hooks}/lib_channels_adapters.js`);

const AUTH = 'https://api.grab.com/grabid/v1/oauth2/token';
const API = 'https://partner-api.grab.com/grabfood';
const MODES = { DeliveredByGrab: 'delivery', DeliveredByRestaurant: 'delivery', TakeAway: 'pickup', DineIn: 'dine_in' };
const STATES = { COLLECTED: 'picked_up', DELIVERED: 'delivered', CANCELLED: 'cancel', FAILED: 'cancel' };
const TOKEN_DAYS = 7;

function parseOrder(o) {
  const x = o || {};
  const cur = x.currency || {};
  const code = String(cur.code || '').toUpperCase();
  const flags = x.featureFlags || {};
  const r = x.receiver || {};
  const addr = r.address || {};
  const price = x.price || {};
  const due = x.scheduledTime ? H().when(x.scheduledTime) : '';
  return {
    external_id: String(x.orderID || ''),
    display_id: String(x.shortOrderNumber || x.orderID || ''),
    mode: MODES[flags.orderType] || 'delivery',
    placed_at: H().when(x.orderTime),
    due_at: due,
    asap: due === '',
    customer: { name: String(r.name || ''), phone: String(r.phones || r.phone || ''), email: '', address: [addr.unitNumber, addr.address, addr.postcode].filter((v) => v).join(', '), note: String(addr.deliveryInstruction || '') },
    items: (Array.isArray(x.items) ? x.items : []).map((it) => ({ ref: String(it.id || ''), name: String(it.name || ''), qty: Number(it.quantity) > 0 ? Number(it.quantity) : 1, unit_minor: Number.isFinite(Number(it.price)) ? Math.round(Number(it.price)) : null, note: String(it.specifications || ''), mods: (Array.isArray(it.modifiers) ? it.modifiers : []).map((m) => ({ ref: String(m.id || ''), name: String(m.name || ''), qty: Number(m.quantity) > 0 ? Number(m.quantity) : 1, unit_minor: Number.isFinite(Number(m.price)) ? Math.round(Number(m.price)) : null })) })),
    totals: { currency: code, subtotal_minor: num(price.subtotal), tax_minor: num(price.tax), delivery_minor: num(price.deliveryFee), fees_minor: num(price.merchantChargeFee), tip_minor: null, discount_minor: num(price.merchantFundPromo), total_minor: num(price.eaterPayment !== undefined ? price.eaterPayment : price.total) },
    paid: !(String(x.paymentType || flags.paymentType || '') === 'CASH' && flags.orderType === 'DeliveredByRestaurant'),
    accepted: String(flags.orderAcceptedType || '') === 'AUTO',
    table: x.dineIn && x.dineIn.tableID ? String(x.dineIn.tableID) : '',
    note: '',
  };
}

function num(v) {
  const n = Number(v);
  return v === undefined || v === null || !Number.isFinite(n) ? null : Math.round(n);
}

function parse(body) {
  const b = body || {};
  if (b.orderID && Array.isArray(b.items)) return { kind: 'order', order: parseOrder(b) };
  if (b.orderID && b.state) {
    const st = STATES[String(b.state)];
    if (st === 'cancel') return { kind: 'cancel', external_id: String(b.orderID), reason: String(b.message || b.code || '') };
    if (st) return { kind: 'status', external_id: String(b.orderID), status: st };
  }
  return { kind: 'ignore' };
}

/** The token this channel gives Grab: v1.<expiry seconds>.<hex HMAC of channel and expiry>. */
function issue(secret, channelId) {
  const exp = Math.floor(Date.now() / 1000) + TOKEN_DAYS * 86400;
  return { access_token: 'v1.' + exp + '.' + H().hmacHex(secret, channelId + '.' + exp), token_type: 'Bearer', expires_in: TOKEN_DAYS * 86400 };
}

/** The partner token request (client credentials, JSON or form). Answers the token or null. */
function token(req, secret, channelId) {
  let id = '';
  let sec = '';
  try {
    const j = JSON.parse(req.body || '{}');
    id = String(j.client_id || '');
    sec = String(j.client_secret || '');
  } catch {
    for (const part of String(req.body || '').split('&')) {
      const kv = part.split('=');
      if (kv[0] === 'client_id') id = decodeURIComponent(kv[1] || '');
      if (kv[0] === 'client_secret') sec = decodeURIComponent((kv[1] || '').replace(/\+/g, ' '));
    }
  }
  if (id !== channelId || !H().same(sec, secret)) return null;
  return issue(secret, channelId);
}

function verify(req, secret, channelId) {
  const auth = H().header(req, 'authorization');
  const m = /^Bearer\s+v1\.(\d+)\.([0-9a-f]{64})$/.exec(auth);
  if (m === null) return false;
  if (Number(m[1]) * 1000 < Date.now()) return false;
  return H().same(m[2], H().hmacHex(secret, channelId + '.' + m[1]));
}

function grabToken(actx) {
  const have = actx.token.get();
  if (have) return { token: have };
  const r = actx.http({ method: 'POST', url: AUTH, headers: { 'Content-Type': 'application/json' }, body: { client_id: actx.creds.client_id || '', client_secret: actx.creds.client_secret || '', grant_type: 'client_credentials', scope: 'food.partner_api' } });
  const t = r.json && r.json.access_token ? String(r.json.access_token) : '';
  if (r.status < 200 || r.status >= 300 || t === '') return { error: 'Grab sign-in failed: ' + actx.failWords(r), retry: r.status === 0 || r.status >= 500 };
  actx.token.keep(t, Number(r.json.expires_in) || 3600);
  return { token: t };
}

function call(actx, method, path, body) {
  const t = grabToken(actx);
  if (!t.token) return { ok: false, error: t.error, retry: t.retry };
  const r = actx.http({ method: method, url: API + path, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t.token }, body: body });
  if (r.status === 401) actx.token.forget();
  return H().outcome(actx, r);
}

function pushStatus(actx, order, status) {
  if (status === 'accepted') return call(actx, 'POST', '/partner/v1/order/prepare', { orderID: order.external_id, toState: 'Accepted' });
  if (status === 'rejected') return call(actx, 'POST', '/partner/v1/order/prepare', { orderID: order.external_id, toState: 'Rejected' });
  if (status === 'ready') return call(actx, 'POST', '/partner/v1/orders/mark', { orderID: order.external_id, markStatus: 1 });
  if (status === 'delivered' && order.mode === 'dine_in') return call(actx, 'POST', '/partner/v1/orders/mark', { orderID: order.external_id, markStatus: 2 });
  return { ok: false, skip: true, error: 'GrabFood takes no ' + status + ' status from the restaurant' };
}

function push86(actx, refs, available) {
  const merchant = String(actx.channel.external.merchant_id || '');
  const items = refs.filter((r) => r.kind !== 'option');
  const mods = refs.filter((r) => r.kind === 'option');
  let last = { ok: true, error: '' };
  if (items.length > 0) last = call(actx, 'PUT', '/partner/v1/batch/menu', { merchantID: merchant, field: 'ITEM', menuEntities: items.map((r) => ({ id: r.ref, availableStatus: available ? 'AVAILABLE' : 'UNAVAILABLE' })) });
  if (last.ok && mods.length > 0) last = call(actx, 'PUT', '/partner/v1/batch/menu', { merchantID: merchant, field: 'MODIFIER', menuEntities: mods.map((r) => ({ id: r.ref, availableStatus: available ? 'AVAILABLE' : 'UNAVAILABLE' })) });
  return last;
}

function pushMenu(actx) {
  return call(actx, 'POST', '/partner/v1/merchant/menu/notification', { merchantID: String(actx.channel.external.merchant_id || '') });
}

function pushPause(actx, paused, minutes) {
  const body = { merchantID: String(actx.channel.external.merchant_id || ''), isPause: paused };
  if (paused) body.duration = minutes > 0 && minutes <= 30 ? '30m' : minutes > 0 && minutes <= 60 ? '1h' : '24h';
  return call(actx, 'PUT', '/partner/v1/merchant/pause', body);
}

/** The menu as Grab reads it from the partner (GET /api/channels/hook/<channel>/menu). */
function menuFormat(menu, ctx) {
  const exp = require(`${__hooks}/lib_money.js`).exponent(menu.currency);
  const groups = {};
  for (const g of menu.groups) groups[g.id] = g;
  return {
    merchantID: String(ctx.external.merchant_id || ''),
    partnerMerchantID: String(ctx.external.partner_merchant_id || ctx.outlet_code || ''),
    currency: { code: menu.currency, symbol: menu.currency, exponent: exp },
    sellingTimes: [{ id: 'ST-1', name: 'Opening hours', serviceHours: menu.hours }],
    categories: menu.categories.map((c) => ({
      id: c.id,
      name: c.name,
      availableStatus: 'AVAILABLE',
      sellingTimeID: 'ST-1',
      items: menu.items
        .filter((it) => it.category === c.id)
        .map((it) => ({
          id: it.ref,
          name: it.name,
          availableStatus: it.eighty_six ? 'UNAVAILABLE' : 'AVAILABLE',
          price: it.price_minor,
          description: it.description,
          modifierGroups: it.groups
            .map((gid) => groups[gid])
            .filter((g) => g !== undefined)
            .map((g) => ({ id: g.id, name: g.name, availableStatus: 'AVAILABLE', selectionRangeMin: g.min, selectionRangeMax: g.max > 0 ? g.max : g.options.length, modifiers: g.options.map((o) => ({ id: o.ref, name: o.name, availableStatus: o.eighty_six ? 'UNAVAILABLE' : 'AVAILABLE', price: o.delta_minor })) })),
        })),
    })),
  };
}

module.exports = {
  label: 'GrabFood',
  kinds: ['delivery'],
  hook: true,
  api: true,
  secret: 'ours',
  fields: [
    { key: 'merchant_id', label: 'Grab merchant id', where: 'external', required: true },
    { key: 'partner_merchant_id', label: 'Your store id at Grab', where: 'external', required: false },
    { key: 'client_id', label: 'Client id', where: 'credentials', required: true },
    { key: 'client_secret', label: 'Client secret', where: 'credentials', required: true, secret: true },
  ],
  verify: verify,
  token: token,
  parse: parse,
  parseOrder: parseOrder,
  menuFormat: menuFormat,
  pushStatus: pushStatus,
  pushMenu: pushMenu,
  push86: push86,
  pushPause: pushPause,
};
