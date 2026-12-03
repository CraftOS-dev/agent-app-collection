/// <reference path="../pb_data/types.d.ts" />
/**
 * Adapter: a generic JSON webhook, for a website, an ordering app or an
 * aggregator this app has no adapter for. Documented here and in app.guide.
 *
 * Orders in: POST <public address>/api/channels/hook/<channel id>, header
 *   X-RO-Signature: sha256=<hex HMAC-SHA256 of the raw body with the channel's secret>
 *   { "event": "order.created", "order": {
 *       "id": "A-1001", "number": "1001", "type": "delivery" | "pickup" | "dine_in",
 *       "placed_at": "2026-11-19T11:02:00Z", "due_at": "" (empty = as soon as possible),
 *       "customer": { "name": "", "phone": "", "email": "", "address": "", "note": "" },
 *       "items": [{ "ref": "<menu item id or PLU>", "name": "", "qty": 1, "unit_minor": 1250, "note": "",
 *                   "mods": [{ "ref": "<modifier option id>", "name": "", "qty": 1, "unit_minor": 200 }] }],
 *       "totals": { "currency": "MYR", "subtotal_minor": 0, "tax_minor": 0, "delivery_minor": 0, "fees_minor": 0,
 *                   "tip_minor": 0, "discount_minor": 0, "total_minor": 0 },
 *       "paid": true, "note": "" } }
 *   { "event": "order.status", "order_id": "A-1001", "status": "picked_up" | "delivered" | "cancelled", "reason": "" }
 * Answers 200 { ok, order, number, status } (the same order again for a
 * repeated id), 401 for a bad signature, 409 { code: closed | busy, until }
 * when the channel is paused, closed or at its order limit.
 *
 * Out (when a callback address is set): POST <callback> with the same
 * signature header and { "event": "order.status", "order_id", "status",
 * "prep_min", "reason", "at" }, { "event": "menu", "menu": {...} },
 * { "event": "items.availability", "items": [{ "ref", "kind", "available" }] },
 * { "event": "store.status", "paused", "minutes" }. Any 2xx counts as received.
 */
const H = () => require(`${__hooks}/lib_channels_adapters.js`);

const TYPES = { delivery: 'delivery', pickup: 'pickup', dine_in: 'dine_in' };
const PLATFORM_STATUS = { accepted: 'accepted', preparing: 'preparing', ready: 'ready', picked_up: 'picked_up', delivered: 'delivered' };

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n) : null;
}

function parseOrder(o) {
  const x = o || {};
  const c = x.customer || {};
  const t = x.totals || {};
  return {
    external_id: String(x.id || ''),
    display_id: String(x.number || x.id || ''),
    mode: TYPES[x.type] || 'pickup',
    placed_at: H().when(x.placed_at),
    due_at: H().when(x.due_at),
    asap: !x.due_at,
    customer: { name: String(c.name || ''), phone: String(c.phone || ''), email: String(c.email || ''), address: String(c.address || ''), note: String(c.note || '') },
    items: (Array.isArray(x.items) ? x.items : []).map((it) => ({
      ref: String(it.ref || ''),
      name: String(it.name || ''),
      qty: num(it.qty) || 1,
      unit_minor: num(it.unit_minor),
      note: String(it.note || ''),
      mods: (Array.isArray(it.mods) ? it.mods : []).map((m) => ({ ref: String(m.ref || ''), name: String(m.name || ''), qty: num(m.qty) || 1, unit_minor: num(m.unit_minor) })),
    })),
    totals: { currency: String(t.currency || '').toUpperCase(), subtotal_minor: num(t.subtotal_minor), tax_minor: num(t.tax_minor), delivery_minor: num(t.delivery_minor), fees_minor: num(t.fees_minor), tip_minor: num(t.tip_minor), discount_minor: num(t.discount_minor), total_minor: num(t.total_minor) },
    paid: x.paid !== false,
    note: String(x.note || ''),
  };
}

function parse(body) {
  const b = body || {};
  if (b.event === 'order.created' && b.order) return { kind: 'order', order: parseOrder(b.order) };
  if (b.event === 'order.status') {
    const st = String(b.status || '');
    if (st === 'cancelled') return { kind: 'cancel', external_id: String(b.order_id || ''), reason: String(b.reason || '') };
    if (PLATFORM_STATUS[st]) return { kind: 'status', external_id: String(b.order_id || ''), status: PLATFORM_STATUS[st] };
  }
  return { kind: 'ignore' };
}

function verify(req, secret) {
  return H().signed(H().header(req, 'x-ro-signature'), secret, req.body);
}

function post(actx, payload) {
  const url = String(actx.channel.external.callback_url || '');
  if (url === '') return { ok: false, skip: true, error: 'No callback address' };
  const body = JSON.stringify(payload);
  const r = actx.http({ method: 'POST', url: url, body: body, headers: { 'Content-Type': 'application/json', 'X-RO-Signature': 'sha256=' + H().hmacHex(actx.secret, body) } });
  return H().outcome(actx, r);
}

module.exports = {
  label: 'Webhook',
  kinds: ['delivery', 'online'],
  hook: true,
  api: false,
  secret: 'ours',
  strict: true,
  fields: [{ key: 'callback_url', label: 'Callback address', where: 'external', url: true, required: false }],
  verify: verify,
  parse: parse,
  parseOrder: parseOrder,
  pushStatus: (actx, order, status) => post(actx, { event: 'order.status', order_id: order.external_id, status: status, prep_min: order.prep_min || 0, reason: order.reason || '', at: new Date().toISOString() }),
  pushMenu: (actx, menu) => post(actx, { event: 'menu', menu: menu }),
  push86: (actx, refs, available) => post(actx, { event: 'items.availability', items: refs.map((r) => ({ ref: r.ref, kind: r.kind, available: available })) }),
  pushPause: (actx, paused, minutes) => post(actx, { event: 'store.status', paused: paused, minutes: minutes }),
};
