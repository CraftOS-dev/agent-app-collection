/// <reference path="../pb_data/types.d.ts" />
/**
 * The inbound hook route of the channels (registered in
 * lib_channels_routes.pb.js): POST /api/channels/hook/{channel} and, for
 * providers that need them, /api/channels/hook/{channel}/{action}
 * (oauth: a partner token for GrabFood; menu: the menu read; order-state:
 * a status push). Public, verified by the provider's scheme (an HMAC of the
 * raw body, a header secret or a Bearer token this channel issued),
 * idempotent by the order's external id, statuses that arrive late changed
 * nothing (lib_channels_orders). Answers JSON: 200 { ok, order, number,
 * status }, 401 for a bad signature, 404 for an unknown channel, 409 when a
 * strict channel (webhook) is closed or at its order limit.
 *
 * Nothing here logs a body, a header or a secret: errors name the channel
 * and the step only.
 */

const HEADERS = ['x-server-authorization-hmac-sha256', 'x-hmac-sha256', 'x-ro-signature', 'x-ro-secret', 'authorization', 'content-type'];
const MAX_BODY = 4 * 1024 * 1024;

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}

function readBody(e) {
  try {
    return toString(e.request.body, MAX_BODY);
  } catch {
    return '';
  }
}

function headersOf(e) {
  const out = {};
  for (const h of HEADERS) {
    try {
      const v = e.request.header.get(h);
      if (v) out[h] = String(v);
    } catch {
      /* missing */
    }
  }
  return out;
}

function answer(e, status, body) {
  try {
    L('lib_bus').flush(e.app);
  } catch {
    /* screens catch up on their next change */
  }
  return e.json(status, body);
}

function receive(e) {
  const util = u();
  const app = e.app;
  let chId = '';
  let action = '';
  try {
    chId = String(e.request.pathValue('channel') || '');
    action = String(e.request.pathValue('action') || '');
  } catch {
    chId = '';
  }
  try {
    const chRec = /^[a-z0-9]{15}$/.test(chId) ? util.byId(app, 'channels', chId) : null;
    if (chRec === null || chRec.getBool('archived')) throw util.fail(404, 'Unknown channel.', 'unknown_channel');
    const a = L('lib_channels').adapter(chRec.getString('provider'));
    if (a.hook !== true) throw util.fail(404, 'This channel takes no orders here.', 'no_hook');
    if (!chRec.getBool('active')) throw util.fail(409, 'This channel is switched off.', 'channel_off');
    const outlet = app.findRecordById('outlets', chRec.getString('outlet'));
    const raw = readBody(e);
    const req = { headers: headersOf(e), body: raw, action: action, method: String(e.request.method || 'POST'), currency: outlet.getString('currency') };
    const secret = chRec.getString('webhook_secret') !== '' ? L('lib_seal').unseal(app, chRec.getString('webhook_secret')) : '';
    if (secret === '') throw util.fail(409, 'This channel has no secret yet.', 'no_secret');

    if (action === 'oauth') {
      const tok = typeof a.token === 'function' ? a.token(req, secret, chRec.id) : null;
      if (tok === null) throw util.fail(401, 'Wrong client id or secret.', 'bad_credentials');
      return answer(e, 200, tok);
    }
    if (!a.verify(req, secret, chRec.id)) throw util.fail(401, 'The signature does not match.', 'bad_signature');

    if (action === 'menu') {
      const menu = L('lib_channels_sync').menuOf(app, chRec);
      const ctx = { external: util.jsonOf(chRec, 'external', {}) || {}, outlet_code: outlet.getString('code') };
      return answer(e, 200, typeof a.menuFormat === 'function' ? a.menuFormat(menu, ctx) : menu);
    }
    if (action !== '' && action !== 'order' && action !== 'order-state' && action !== 'orders') throw util.fail(404, 'Unknown hook action.', 'unknown_action');

    let body = null;
    try {
      body = JSON.parse(raw);
    } catch {
      throw util.fail(400, 'The body is not JSON.', 'invalid_json');
    }
    const ev = a.parse(body, req) || { kind: 'ignore' };
    const O = L('lib_channels_orders');
    if (ev.kind === 'order') {
      const r = O.intake(app, chRec.id, ev.order, { raw: body, strict: a.strict === true });
      const check = r.check !== '' ? util.byId(app, 'checks', r.check) : null;
      return answer(e, 200, { ok: true, order: r.order.id, number: check !== null ? check.getInt('number') : 0, status: r.order.getString('status'), repeated: r.created !== true });
    }
    if (ev.kind === 'status' || ev.kind === 'cancel') {
      let out = null;
      app.runInTransaction((t) => {
        out = O.fromPlatform(t, chRec, ev.external_id, ev.kind === 'cancel' ? 'cancelled' : ev.status, { reason: ev.reason || '' });
      });
      if (!out.found) throw util.fail(404, 'Unknown order ' + util.clip(String(ev.external_id || ''), 60) + '.', 'unknown_order');
      return answer(e, 200, { ok: true, order: out.order, changed: out.changed, ignored: out.changed ? '' : out.why });
    }
    return answer(e, 200, { ok: true, ignored: 'event' });
  } catch (err) {
    const status = util.statusOf(err);
    if (status >= 500) console.error('[ro] channel hook ' + chId + (action ? '/' + action : '') + ' failed: ' + String((err && err.message) || err).slice(0, 200));
    return answer(e, status, { status: status, message: status >= 500 ? 'Something went wrong; it has been logged.' : String((err && err.message) || err), code: (err && err.code) || 'error', data: status === 409 && err && err.extra ? err.extra : {} });
  }
}

module.exports = { receive: receive };
