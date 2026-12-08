/// <reference path="../pb_data/types.d.ts" />
/**
 * Adapter: Otter (its Public API, the POS-side "manager" endpoints). From
 * Otter's public API reference:
 *
 *   Orders in: webhook events { eventId, eventTime, eventType, metadata:
 *   { storeId, applicationId, resourceId, payload } }, signed with
 *   HMAC-SHA256 in the header X-HMAC-SHA256. eventType orders.new_order
 *   carries the order (externalIdentifiers { id, friendlyId, source }, items
 *   with modifiers, customer, deliveryInfo, orderTotal, currencyCode,
 *   fulfillmentInfo { fulfillmentMode, pickupTime, deliveryTime, schedulingType }).
 *   The API host is provisioned per partner (api_base); requests carry a
 *   Bearer token and the X-Store-Id header.
 *   Status: POST /manager/order/v1/sources/{source}/orders/{orderId}/confirm
 *   { estimatedPrepTimeMinutes }, .../cancel { cancellationReason },
 *   .../ready-to-pickup, .../fulfill.
 *   86: POST /manager/menu/v1/menus/entities/availability/suspend and /unsuspend.
 *
 * Not verified (see reference/notes/channels.md): whether X-HMAC-SHA256 is
 * hex or base64 (both are accepted here), the token request (POST
 * /v1/auth/token, form client credentials), the cancel event names, and the
 * suspend body ({ entities: [{ id, type }] }). Menu publishing has no
 * public body to follow, so Otter menus are published by your AI agent or by
 * hand (channel_publish); pausing is done in Otter.
 */
const H = () => require(`${__hooks}/lib_channels_adapters.js`);

const MODES = { DELIVERY: 'delivery', PICKUP: 'pickup', DINE_IN: 'dine_in' };
const CANCEL_EVENTS = ['orders.cancel_order', 'orders.order_cancelled', 'orders.order_canceled', 'orders.canceled_order'];
const REASONS = { busy: 'RESTAURANT_TOO_BUSY', closed: 'KITCHEN_CLOSED', item_unavailable: 'UNAVAILABLE_ITEM', too_far: 'UNABLE_TO_DELIVER', other: 'REASON_OTHER' };

function baseOf(actx) {
  return String(actx.channel.external.api_base || '').replace(/\/+$/, '');
}

function parseOrder(o) {
  const x = o || {};
  const ids = x.externalIdentifiers || {};
  const cur = String(x.currencyCode || (x.orderTotal || {}).currencyCode || '').toUpperCase();
  const c = x.customer || {};
  const d = (x.deliveryInfo || {}).destination || {};
  const f = x.fulfillmentInfo || {};
  const t = x.orderTotal || {};
  const scheduled = f.schedulingType === 'FIXED_TIME';
  return {
    external_id: String(ids.id || x.id || ''),
    display_id: String(ids.friendlyId || ids.id || ''),
    mode: MODES[f.fulfillmentMode] || 'delivery',
    placed_at: H().when(x.orderedAt || x.createdAt),
    due_at: scheduled ? H().when(f.deliveryTime || f.pickupTime) : '',
    asap: !scheduled,
    customer: { name: String(c.name || ''), phone: String(c.phone || ''), email: String(c.email || ''), address: String(d.fullAddress || [d.addressLines, d.postalCode, d.city].filter((v) => v).join(', ')), note: String(x.customerNote || '') },
    items: (Array.isArray(x.items) ? x.items : []).map((it) => ({
      ref: String(it.id || it.skuId || ''),
      name: String(it.name || ''),
      qty: Number(it.quantity) > 0 ? Number(it.quantity) : 1,
      unit_minor: H().minorOf(it.price !== undefined ? it.price : it.skuPrice, cur),
      note: String(it.note || ''),
      mods: (Array.isArray(it.modifiers) ? it.modifiers : []).map((m) => ({ ref: String(m.id || ''), name: String(m.name || ''), qty: Number(m.quantity) > 0 ? Number(m.quantity) : 1, unit_minor: H().minorOf(m.price, cur) })),
    })),
    totals: { currency: cur, subtotal_minor: H().minorOf(t.subtotal, cur), tax_minor: H().minorOf(t.tax, cur), delivery_minor: H().minorOf(t.deliveryFee, cur), fees_minor: H().minorOf(t.otherFees, cur), tip_minor: H().minorOf(t.tip, cur), discount_minor: H().minorOf(t.discount, cur), total_minor: H().minorOf(t.total, cur) },
    paid: true,
    source: String(ids.source || ''),
    note: String(x.customerNote || ''),
  };
}

function parse(body) {
  const b = body || {};
  const meta = b.metadata || {};
  const payload = meta.payload || b.payload || {};
  const type = String(b.eventType || '');
  if (type === 'orders.new_order') return { kind: 'order', order: parseOrder(payload) };
  if (CANCEL_EVENTS.indexOf(type) >= 0) {
    const ids = payload.externalIdentifiers || {};
    return { kind: 'cancel', external_id: String(ids.id || meta.resourceId || ''), reason: String(payload.cancellationReason || '') };
  }
  return { kind: 'ignore' };
}

function verify(req, secret) {
  return H().signed(H().header(req, 'x-hmac-sha256'), secret, req.body);
}

function token(actx) {
  const have = actx.token.get();
  if (have) return { token: have };
  const form = 'grant_type=client_credentials&client_id=' + encodeURIComponent(actx.creds.client_id || '') + '&client_secret=' + encodeURIComponent(actx.creds.client_secret || '') + (actx.creds.scope ? '&scope=' + encodeURIComponent(actx.creds.scope) : '');
  const r = actx.http({ method: 'POST', url: baseOf(actx) + '/v1/auth/token', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form });
  const t = r.json && r.json.access_token ? String(r.json.access_token) : '';
  if (r.status < 200 || r.status >= 300 || t === '') return { error: 'Otter sign-in failed: ' + actx.failWords(r), retry: r.status === 0 || r.status >= 500 };
  actx.token.keep(t, Number(r.json.expires_in) || 3600);
  return { token: t };
}

function call(actx, path, body) {
  if (baseOf(actx) === '') return { ok: false, error: 'Otter API address missing', retry: false };
  const t = token(actx);
  if (!t.token) return { ok: false, error: t.error, retry: t.retry };
  const r = actx.http({ method: 'POST', url: baseOf(actx) + path, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t.token, 'X-Store-Id': String(actx.channel.external.store_id || ''), 'X-Event-Id': H().uuid() }, body: body === undefined ? {} : body });
  if (r.status === 401) actx.token.forget();
  return H().outcome(actx, r);
}

function pushStatus(actx, order, status) {
  const raw = order.raw || {};
  const ids = ((raw.metadata || {}).payload || {}).externalIdentifiers || {};
  const source = String(ids.source || 'otter');
  const p = '/manager/order/v1/sources/' + encodeURIComponent(source) + '/orders/' + encodeURIComponent(order.external_id);
  if (status === 'accepted') return call(actx, p + '/confirm', { estimatedPrepTimeMinutes: order.prep_min > 0 ? order.prep_min : null });
  if (status === 'rejected' || status === 'cancelled') return call(actx, p + '/cancel', { cancellationReason: REASONS[order.reason] || 'REASON_OTHER' });
  if (status === 'ready') return call(actx, p + '/ready-to-pickup');
  if (status === 'picked_up' || status === 'delivered') return call(actx, p + '/fulfill');
  return { ok: false, skip: true, error: 'Otter takes no ' + status + ' status' };
}

function push86(actx, refs, available) {
  return call(actx, '/manager/menu/v1/menus/entities/availability/' + (available ? 'unsuspend' : 'suspend'), { entities: refs.map((r) => ({ id: r.ref, type: r.kind === 'option' ? 'MODIFIER' : 'ITEM' })) });
}

module.exports = {
  label: 'Otter',
  kinds: ['delivery'],
  hook: true,
  api: true,
  secret: 'theirs',
  secret_label: 'Webhook signing secret',
  fields: [
    { key: 'api_base', label: 'API address', where: 'external', required: true, url: true },
    { key: 'store_id', label: 'Store id', where: 'external', required: true },
    { key: 'client_id', label: 'Client id', where: 'credentials', required: true },
    { key: 'client_secret', label: 'Client secret', where: 'credentials', required: true, secret: true },
    { key: 'scope', label: 'Scopes', where: 'credentials', required: false },
  ],
  verify: verify,
  parse: parse,
  parseOrder: parseOrder,
  pushStatus: pushStatus,
  push86: push86,
};
