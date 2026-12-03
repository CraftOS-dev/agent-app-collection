/// <reference path="../pb_data/types.d.ts" />
/**
 * Helpers the channel adapters share (lib_channels_adapters_<provider>.js):
 * signatures, money in minor units, answers. No outbound address is written
 * here: each adapter names its own provider's addresses.
 *
 * An adapter exports:
 *   label, kinds, hook (takes orders through the hook route), api (has a
 *   status API), secret ('ours' made here and shown once, 'theirs' pasted
 *   from the provider, 'none'), fields ([{ key, label, where: external |
 *   credentials, required, url, options, dflt }]),
 *   verify(req, secret, channelId) -> bool
 *   parse(body, req) -> { kind: order | status | cancel | ignore, order?, external_id?, status?, reason? }
 *   parseOrder(raw) -> the normalized order (lib_channels_orders.intake)
 *   pushStatus(actx, order, status), pushMenu(actx, menu), push86(actx, refs, available, info),
 *   pushPause(actx, paused, minutes): each answers { ok, error, retry, skip } and never throws.
 * req: { headers (lower-case names), body (the raw text), query, action, method }.
 */

const HEX = '0123456789abcdef';
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function header(req, name) {
  const h = (req && req.headers) || {};
  const v = h[String(name).toLowerCase()];
  return v === undefined || v === null ? '' : String(v).trim();
}

/** HMAC-SHA256 of text with a secret, as lower-case hex. */
function hmacHex(secret, text) {
  return $security.hs256(String(text === undefined || text === null ? '' : text), String(secret || ''));
}

/** Hex to base64 (Goja has no btoa). */
function hexToB64(hex) {
  const bytes = [];
  for (let i = 0; i + 1 < hex.length; i += 2) bytes.push(HEX.indexOf(hex.charAt(i).toLowerCase()) * 16 + HEX.indexOf(hex.charAt(i + 1).toLowerCase()));
  let out = '';
  let i = 0;
  while (i < bytes.length) {
    const a = bytes[i++];
    const b = i < bytes.length ? bytes[i++] : -1;
    const c = i < bytes.length ? bytes[i++] : -1;
    out += B64.charAt(a >> 2);
    out += B64.charAt(((a & 3) << 4) | (b < 0 ? 0 : b >> 4));
    out += b < 0 ? '=' : B64.charAt(((b & 15) << 2) | (c < 0 ? 0 : c >> 6));
    out += c < 0 ? '=' : B64.charAt(c & 63);
  }
  return out;
}

/** Base64 of an ASCII string. */
function b64(s) {
  let hex = '';
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i) & 255;
    hex += HEX.charAt(c >> 4) + HEX.charAt(c & 15);
  }
  return hexToB64(hex);
}

/** Constant-time equality of two texts. */
function same(a, b) {
  const x = String(a || '');
  const y = String(b || '');
  if (x === '' || y === '') return false;
  return $security.equal(x, y);
}

/** Does `given` carry the HMAC-SHA256 of the body (hex, or base64, with or without a sha256= prefix)? */
function signed(given, secret, body) {
  if (!secret) return false;
  const g = String(given || '').replace(/^sha256=/i, '').trim();
  if (g === '') return false;
  const hex = hmacHex(secret, body);
  return same(g.toLowerCase(), hex) || same(g, hexToB64(hex));
}

/** A decimal amount in major units ("12.50", 12.5) as minor units for a currency. */
function minorOf(v, currency) {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  const exp = require(`${__hooks}/lib_money.js`).exponent(String(currency || '').toUpperCase() || 'USD');
  return Math.round(n * Math.pow(10, exp));
}

/** An integer amount given with its own number of decimals, as minor units at `exp` decimals. */
function rescale(v, from, to) {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  const f = Number.isInteger(from) ? from : to;
  return Math.round(n * Math.pow(10, to - f));
}

/** An instant from a timestamp text or epoch (seconds or milliseconds); '' when none. */
function when(v) {
  if (v === undefined || v === null || v === '') return '';
  if (typeof v === 'number' || /^\d+$/.test(String(v))) {
    const n = Number(v);
    const ms = n < 1e12 ? n * 1000 : n;
    return new Date(ms).toISOString();
  }
  const ms = Date.parse(String(v));
  return Number.isNaN(ms) ? '' : new Date(ms).toISOString();
}

/** The answer of an HTTP call as an adapter outcome. */
function outcome(actx, r) {
  if (r.status >= 200 && r.status < 300) return { ok: true, error: '' };
  const retry = r.status === 0 || r.status === 408 || r.status === 429 || r.status >= 500;
  return { ok: false, error: actx.failWords(r), retry: retry };
}

function uuid() {
  const h = $security.randomStringWithAlphabet(32, HEX);
  return h.slice(0, 8) + '-' + h.slice(8, 12) + '-4' + h.slice(13, 16) + '-a' + h.slice(17, 20) + '-' + h.slice(20, 32);
}

module.exports = { header: header, hmacHex: hmacHex, hexToB64: hexToB64, b64: b64, same: same, signed: signed, minorOf: minorOf, rescale: rescale, when: when, outcome: outcome, uuid: uuid };
