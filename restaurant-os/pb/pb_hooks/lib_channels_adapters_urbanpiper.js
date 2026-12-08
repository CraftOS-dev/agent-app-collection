/// <reference path="../pb_data/types.d.ts" />
/**
 * Adapter: UrbanPiper (its POS integration). From UrbanPiper's public API
 * documentation:
 *
 *   Orders in: the order relay webhook posts { customer, order: { details,
 *   items, payment, store } } (amounts are decimals in the currency's base
 *   unit; details.id is UrbanPiper's order id, ext_platforms the platform's).
 *   UrbanPiper documents no signature for its webhooks, so this channel's
 *   webhook is configured with a header X-RO-Secret carrying the secret this
 *   app made (UrbanPiper's webhook settings take custom headers).
 *   Status: PUT /external/api/v1/orders/{id}/status/ { new_status, message,
 *   reason_code, extra: { prep_time_mins } } with Authorization: apikey
 *   <username>:<key> and X-UPR-Biz-Id; new_status Acknowledged, Food Ready,
 *   Dispatched, Completed, Cancelled (forward only).
 *
 * Not verified (see reference/notes/channels.md): the custom header option of
 * the webhook settings, the status-change webhook body (order_id, new_state),
 * and the item and store toggles (POST /hub/api/v1/items/ and
 * /hub/api/v1/location/ with location_ref_id and action enable or disable).
 * Menus are published in UrbanPiper or by your AI agent (channel_publish).
 */
const H = () => require(`${__hooks}/lib_channels_adapters.js`);

const API = 'https://api.urbanpiper.com';
const OUT = { accepted: 'Acknowledged', ready: 'Food Ready', picked_up: 'Dispatched', delivered: 'Completed', rejected: 'Cancelled', cancelled: 'Cancelled' };
const IN = { 'Food Ready': 'ready', Dispatched: 'picked_up', Completed: 'delivered', Acknowledged: 'accepted' };
const CODES = { busy: 'store_busy', closed: 'store_closed', item_unavailable: 'item_out_of_stock', too_far: 'out_of_delivery_radius', other: 'unspecified' };

function baseOf(actx) {
  return String(actx.channel.external.api_base || API).replace(/\/+$/, '');
}

function parseOrder(body, currency) {
  const b = body || {};
  const o = b.order || {};
  const d = o.details || {};
  const c = b.customer || {};
  const a = c.address || {};
  const plat = Array.isArray(d.ext_platforms) && d.ext_platforms.length > 0 ? d.ext_platforms[0] : {};
  const cur = String(currency || d.currency || '').toUpperCase();
  const due = d.delivery_datetime ? H().when(d.delivery_datetime) : '';
  return {
    external_id: String(d.id || ''),
    display_id: String(plat.id || d.id || ''),
    mode: String(d.order_type || '') === 'pickup' ? 'pickup' : 'delivery',
    placed_at: H().when(d.created),
    due_at: due,
    asap: due === '' || Date.parse(due) - Date.now() < 20 * 60000,
    customer: { name: String(c.name || ''), phone: String(c.phone || ''), email: String(c.email || ''), address: [a.line_1, a.line_2, a.sub_locality, a.city, a.pin].filter((v) => v).join(', '), note: String(d.instructions || '') },
    items: (Array.isArray(o.items) ? o.items : []).map((it) => ({
      ref: String(it.merchant_id || ''),
      plu: String(it.merchant_id || ''),
      name: String(it.title || ''),
      qty: Number(it.quantity) > 0 ? Number(it.quantity) : 1,
      unit_minor: H().minorOf(it.price, cur),
      note: String(it.instructions || ''),
      mods: (Array.isArray(it.options_to_add) ? it.options_to_add : []).map((m) => ({ ref: String(m.merchant_id || ''), name: String(m.title || ''), qty: Number(m.quantity) > 0 ? Number(m.quantity) : 1, unit_minor: H().minorOf(m.price, cur) })),
    })),
    totals: { currency: cur, subtotal_minor: H().minorOf(d.order_subtotal, cur), tax_minor: H().minorOf(d.total_taxes, cur), delivery_minor: null, fees_minor: H().minorOf(d.total_charges, cur), tip_minor: null, discount_minor: H().minorOf(d.discount, cur), total_minor: H().minorOf(d.order_total, cur) },
    paid: !(Array.isArray(o.payment) && o.payment.some((p) => String(p.option || '') === 'cash')),
    note: String(d.instructions || ''),
  };
}

function parse(body, req) {
  const b = body || {};
  if (b.order && b.order.details) return { kind: 'order', order: parseOrder(b, (req && req.currency) || '') };
  const st = String(b.new_state || b.new_status || '');
  const id = String(b.order_id || '');
  if (id !== '' && st === 'Cancelled') return { kind: 'cancel', external_id: id, reason: String(b.message || '') };
  if (id !== '' && IN[st]) return { kind: 'status', external_id: id, status: IN[st] };
  return { kind: 'ignore' };
}

function verify(req, secret) {
  return H().same(H().header(req, 'x-ro-secret'), secret);
}

function headers(actx) {
  return { 'Content-Type': 'application/json', Authorization: 'apikey ' + String(actx.creds.api_username || '') + ':' + String(actx.creds.api_key || ''), 'X-UPR-Biz-Id': String(actx.channel.external.biz_id || '') };
}

function pushStatus(actx, order, status) {
  const ns = OUT[status];
  if (ns === undefined) return { ok: false, skip: true, error: 'UrbanPiper takes no ' + status + ' status' };
  const body = { new_status: ns, message: status === 'rejected' ? 'Rejected by the restaurant' : ns };
  if (ns === 'Cancelled') body.reason_code = CODES[order.reason] || 'unspecified';
  if (status === 'accepted' && order.prep_min > 0) body.extra = { prep_time_mins: order.prep_min };
  const r = actx.http({ method: 'PUT', url: baseOf(actx) + '/external/api/v1/orders/' + encodeURIComponent(order.external_id) + '/status/', headers: headers(actx), body: body });
  return H().outcome(actx, r);
}

function push86(actx, refs, available) {
  const items = refs.filter((r) => r.kind !== 'option').map((r) => r.ref);
  const options = refs.filter((r) => r.kind === 'option').map((r) => r.ref);
  const body = { location_ref_id: String(actx.channel.external.location_ref || ''), action: available ? 'enable' : 'disable' };
  if (items.length > 0) body.item_ref_ids = items;
  if (options.length > 0) body.option_ref_ids = options;
  const r = actx.http({ method: 'POST', url: baseOf(actx) + '/hub/api/v1/items/', headers: headers(actx), body: body });
  return H().outcome(actx, r);
}

function pushPause(actx, paused) {
  const r = actx.http({ method: 'POST', url: baseOf(actx) + '/hub/api/v1/location/', headers: headers(actx), body: { location_ref_id: String(actx.channel.external.location_ref || ''), platforms: [], action: paused ? 'disable' : 'enable' } });
  return H().outcome(actx, r);
}

module.exports = {
  label: 'UrbanPiper',
  kinds: ['delivery'],
  hook: true,
  api: true,
  secret: 'ours',
  fields: [
    { key: 'biz_id', label: 'Business id', where: 'external', required: true },
    { key: 'location_ref', label: 'Store reference', where: 'external', required: true },
    { key: 'api_base', label: 'API address', where: 'external', url: true, dflt: API },
    { key: 'api_username', label: 'API username', where: 'credentials', required: true },
    { key: 'api_key', label: 'API key', where: 'credentials', required: true, secret: true },
  ],
  verify: verify,
  parse: parse,
  parseOrder: parseOrder,
  pushStatus: pushStatus,
  push86: push86,
  pushPause: pushPause,
};
