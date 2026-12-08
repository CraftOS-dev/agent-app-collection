/// <reference path="../pb_data/types.d.ts" />
/**
 * Provider: fiskaly SIGN DE, a BSI certified cloud TSE (Germany,
 * KassenSichV). From fiskaly's published OpenAPI document of the SIGN DE V2
 * API (workspace.fiskaly.com/specs/sign-de-v2.json, read 2026-11-19), base
 * https://kassensichv-middleware.fiskaly.com:
 *
 *   POST  /api/v2/auth { api_key, api_secret } -> { access_token, access_token_expires_in, access_token_claims.env }
 *   PUT   /api/v2/tss/{tss_id} {} -> { state: CREATED, admin_puk, serial_number, public_key, ... }
 *   PATCH /api/v2/tss/{tss_id} { state: UNINITIALIZED | INITIALIZED }
 *   PATCH /api/v2/tss/{tss_id}/admin { admin_puk, new_admin_pin }
 *   POST  /api/v2/tss/{tss_id}/admin/auth { admin_pin }   POST .../admin/logout
 *   PUT   /api/v2/tss/{tss_id}/client/{client_id} { serial_number }
 *   GET   /api/v2/tss/{tss_id}, GET .../client/{client_id}
 *   PUT   /api/v2/tss/{tss_id}/tx/{tx_id}?tx_revision=N { state: ACTIVE | FINISHED | CANCELLED, client_id,
 *         schema: { standard_v1: { receipt: { receipt_type, amounts_per_vat_rate: [{ vat_rate, amount }],
 *         amounts_per_payment_type: [{ payment_type: CASH | NON_CASH, amount, currency_code }] } } }
 *         or { standard_v1: { order: { line_items: [{ quantity, text, price_per_unit }] } } } }
 *         -> { number, time_start, time_end, tss_serial_number, client_serial_number, qr_code_data,
 *              signature: { value, algorithm, counter, public_key }, log: { timestamp_format } }
 *
 * vat_rate names: NORMAL 19, REDUCED_1 7, SPECIAL_RATE_1 10.7, SPECIAL_RATE_2
 * 5.5, NULL 0 (DSFinV-K UST_SATZ). Amounts are decimal text with 2 to 5
 * decimals ("12.30", "-4.50"). The test and live environments share the
 * address: the API key decides (access_token_claims.env TEST or LIVE).
 *
 * Not verified against a live fiskaly account here: the request and answer
 * shapes above come from the OpenAPI document and were exercised against a
 * mock of them (reference/tests/fiscal/mock.mjs).
 */

const BASE = 'https://kassensichv-middleware.fiskaly.com';

const VAT = { 1900: 'NORMAL', 700: 'REDUCED_1', 1070: 'SPECIAL_RATE_1', 550: 'SPECIAL_RATE_2', 0: 'NULL' };

function clip(s, n) {
  const t = String(s === undefined || s === null ? '' : s);
  return t.length > n ? t.slice(0, n) : t;
}

function bodyJson(res) {
  try {
    if (res.json !== undefined && res.json !== null) return res.json;
  } catch {
    /* the text below */
  }
  try {
    return JSON.parse(toString(res.body));
  } catch {
    return null;
  }
}

/** A random UUID (version 4), as fiskaly wants for TSS, client and transaction ids. */
function uuid() {
  const h = $security.randomStringWithAlphabet(32, '0123456789abcdef');
  const v = '89ab'.charAt(Math.floor(Math.random() * 4));
  return h.slice(0, 8) + '-' + h.slice(8, 12) + '-4' + h.slice(13, 16) + '-' + v + h.slice(17, 20) + '-' + h.slice(20, 32);
}

/** Euro cents as fiskaly's decimal text ("12.30", "-4.50"); SIGN DE is for euro outlets. */
function amount(minor) {
  const neg = minor < 0;
  let s = String(Math.abs(Math.round(minor)));
  while (s.length < 3) s = '0' + s;
  return (neg ? '-' : '') + s.slice(0, s.length - 2) + '.' + s.slice(s.length - 2);
}

/** fiskaly's vat_rate name for a rate in basis points, or '' when SIGN DE has none for it. */
function vatName(rateBp) {
  const n = Math.round(Number(rateBp || 0));
  return VAT[n] !== undefined ? VAT[n] : '';
}

/** One HTTP call: { status, json, error } (status 0 when the service could not be reached). */
function send(method, path, body, headers, timeout) {
  let res;
  try {
    res = $http.send({ url: BASE + path, method: method, body: body === undefined ? '' : JSON.stringify(body), headers: Object.assign({ 'Content-Type': 'application/json', Accept: 'application/json' }, headers || {}), timeout: timeout || 10 });
  } catch (err) {
    return { status: 0, json: null, error: 'fiskaly could not be reached: ' + clip((err && err.message) || err, 200) };
  }
  const j = bodyJson(res);
  const ok = res.statusCode >= 200 && res.statusCode < 300;
  return { status: res.statusCode, json: j, error: ok ? '' : 'fiskaly answered ' + res.statusCode + (j && (j.code || j.message) ? ': ' + clip([j.code, j.message].filter((x) => x).join(' '), 300) : ''), code: j && j.code ? String(j.code) : '' };
}

const TOKENS = 'ro_fiskaly_tok:';

/** An access token for these API credentials (kept in memory until shortly before it ends). */
function token(app, secrets, fresh) {
  const key = TOKENS + $security.sha256(String(secrets.api_key || '') + ':' + String(secrets.api_secret || '')).slice(0, 24);
  if (!fresh) {
    try {
      const have = app.store().get(key);
      if (have && have.until > Date.now()) return { token: have.token, env: have.env };
    } catch {
      /* ask again */
    }
  }
  const r = send('POST', '/api/v2/auth', { api_key: String(secrets.api_key || ''), api_secret: String(secrets.api_secret || '') }, {}, 10);
  if (r.status < 200 || r.status >= 300 || !r.json || !r.json.access_token) return { error: r.status === 401 ? 'fiskaly refused the API key and secret.' : r.error || 'fiskaly gave no token.', status: r.status };
  const env = r.json.access_token_claims && r.json.access_token_claims.env ? String(r.json.access_token_claims.env).toUpperCase() : '';
  const life = Number(r.json.access_token_expires_in) > 0 ? Number(r.json.access_token_expires_in) : 300;
  app.store().set(key, { token: String(r.json.access_token), env: env, until: Date.now() + Math.max(30, life - 60) * 1000 });
  return { token: String(r.json.access_token), env: env };
}

/** A call with the token; a 401 signs in once more. */
function call(app, secrets, method, path, body, timeout) {
  let t = token(app, secrets, false);
  if (t.error) return { status: t.status || 0, json: null, error: t.error };
  let r = send(method, path, body, { Authorization: 'Bearer ' + t.token }, timeout);
  if (r.status === 401) {
    t = token(app, secrets, true);
    if (t.error) return { status: t.status || 0, json: null, error: t.error };
    r = send(method, path, body, { Authorization: 'Bearer ' + t.token }, timeout);
  }
  return r;
}

/**
 * Set up a new TSS with one client for an outlet: create, personalise
 * (UNINITIALIZED), set an admin PIN from the PUK, sign in as admin,
 * initialise, register the client (the outlet's cash system serial), sign
 * out. Answers { ok, config, secrets } or { ok: false, step, error }.
 */
function setup(app, secrets, clientSerial) {
  const t = token(app, secrets, true);
  if (t.error) return { ok: false, step: 'sign_in', error: t.error };
  const tssId = uuid();
  const clientId = uuid();
  const steps = [];
  let r = call(app, secrets, 'PUT', '/api/v2/tss/' + tssId, {}, 30);
  if (r.status !== 200 || !r.json || !r.json.admin_puk) return { ok: false, step: 'create_tss', error: r.error || 'No admin PUK in the answer.' };
  const puk = String(r.json.admin_puk);
  const pin = $security.randomStringWithAlphabet(10, '0123456789');
  steps.push('create_tss');
  r = call(app, secrets, 'PATCH', '/api/v2/tss/' + tssId, { state: 'UNINITIALIZED' }, 30);
  if (r.status !== 200) return { ok: false, step: 'personalise', error: r.error, partial: { tss_id: tssId, admin_puk: puk } };
  r = call(app, secrets, 'PATCH', '/api/v2/tss/' + tssId + '/admin', { admin_puk: puk, new_admin_pin: pin }, 20);
  if (r.status !== 200) return { ok: false, step: 'admin_pin', error: r.error, partial: { tss_id: tssId, admin_puk: puk } };
  r = call(app, secrets, 'POST', '/api/v2/tss/' + tssId + '/admin/auth', { admin_pin: pin }, 20);
  if (r.status !== 200) return { ok: false, step: 'admin_sign_in', error: r.error, partial: { tss_id: tssId, admin_puk: puk, admin_pin: pin } };
  r = call(app, secrets, 'PATCH', '/api/v2/tss/' + tssId, { state: 'INITIALIZED' }, 30);
  if (r.status !== 200) return { ok: false, step: 'initialise', error: r.error, partial: { tss_id: tssId, admin_puk: puk, admin_pin: pin } };
  const tss = r.json || {};
  r = call(app, secrets, 'PUT', '/api/v2/tss/' + tssId + '/client/' + clientId, { serial_number: clientSerial }, 20);
  if (r.status !== 200) return { ok: false, step: 'register_client', error: r.error, partial: { tss_id: tssId, admin_puk: puk, admin_pin: pin } };
  const client = r.json || {};
  call(app, secrets, 'POST', '/api/v2/tss/' + tssId + '/admin/logout', {}, 10);
  return {
    ok: true,
    config: configOf(tss, client, tssId, clientId, t.env),
    secrets: { admin_puk: puk, admin_pin: pin },
  };
}

function configOf(tss, client, tssId, clientId, env) {
  return {
    tss_id: tssId,
    client_id: clientId,
    tss_serial: String(tss.serial_number || ''),
    client_serial: String(client.serial_number || ''),
    tss_state: String(tss.state || ''),
    bsi_certification_id: String(tss.bsi_certification_id || ''),
    public_key: String(tss.public_key || ''),
    algorithm: String(tss.signature_algorithm || ''),
    time_format: String(tss.signature_timestamp_format || ''),
    env: String(tss._env || env || '').toUpperCase(),
  };
}

/** Use a TSS and client already set up in fiskaly's dashboard: read both. */
function useExisting(app, secrets, tssId, clientId) {
  const t = token(app, secrets, true);
  if (t.error) return { ok: false, step: 'sign_in', error: t.error };
  const a = call(app, secrets, 'GET', '/api/v2/tss/' + encodeURIComponent(tssId), undefined, 15);
  if (a.status !== 200 || !a.json) return { ok: false, step: 'read_tss', error: a.error || 'No such TSS.' };
  if (String(a.json.state || '') !== 'INITIALIZED') return { ok: false, step: 'read_tss', error: 'The TSS is ' + String(a.json.state || 'not ready') + ', not INITIALIZED.' };
  const b = call(app, secrets, 'GET', '/api/v2/tss/' + encodeURIComponent(tssId) + '/client/' + encodeURIComponent(clientId), undefined, 15);
  if (b.status !== 200 || !b.json) return { ok: false, step: 'read_client', error: b.error || 'No such client on this TSS.' };
  if (String(b.json.state || '') !== 'REGISTERED') return { ok: false, step: 'read_client', error: 'The client is ' + String(b.json.state || 'not registered') + '.' };
  return { ok: true, config: configOf(a.json, b.json, tssId, clientId, t.env), secrets: {} };
}

/** Upsert one transaction revision. Answers { ok, status, result, error, code, offline }. */
function upsert(app, secrets, cfg, txId, revision, body, timeout) {
  const path = '/api/v2/tss/' + encodeURIComponent(cfg.tss_id) + '/tx/' + encodeURIComponent(txId) + '?tx_revision=' + revision;
  const r = call(app, secrets, 'PUT', path, Object.assign({ client_id: cfg.client_id }, body), timeout);
  if (r.status === 200 && r.json) return { ok: true, status: 200, result: r.json, error: '' };
  return { ok: false, status: r.status, result: null, error: r.error || 'No answer.', code: r.code || '', offline: r.status === 0 || r.status >= 500 };
}

/** The TSS as fiskaly reports it now (state, counters). */
function tssStatus(app, secrets, cfg) {
  const r = call(app, secrets, 'GET', '/api/v2/tss/' + encodeURIComponent(cfg.tss_id), undefined, 10);
  if (r.status !== 200 || !r.json) return { ok: false, error: r.error, offline: r.status === 0 || r.status >= 500 };
  const j = r.json;
  return {
    ok: true,
    state: String(j.state || ''),
    signature_counter: String(j.signature_counter || ''),
    transaction_counter: String(j.transaction_counter || ''),
    active_transactions: Number(j.number_active_transactions || 0),
    max_active_transactions: Number(j.max_number_active_transactions || 0),
    bsi_certification_id: String(j.bsi_certification_id || ''),
  };
}

/** What a receipt prints from a finished transaction (the values exactly as the TSE gave them). */
function printable(res) {
  const r = res || {};
  const sig = r.signature || {};
  const log = r.log || {};
  return {
    tx_number: r.number === undefined || r.number === null ? '' : String(r.number),
    time_start: r.time_start === undefined ? '' : String(r.time_start),
    time_end: r.time_end === undefined ? '' : String(r.time_end),
    tss_serial: String(r.tss_serial_number || ''),
    client_serial: String(r.client_serial_number || ''),
    signature_counter: String(sig.counter || ''),
    signature: String(sig.value || ''),
    algorithm: String(sig.algorithm || ''),
    public_key: String(sig.public_key || ''),
    time_format: String(log.timestamp_format || ''),
    qr: String(r.qr_code_data || ''),
  };
}

module.exports = { BASE: BASE, uuid: uuid, amount: amount, vatName: vatName, token: token, setup: setup, useExisting: useExisting, upsert: upsert, tssStatus: tssStatus, printable: printable };
