// SCRATCH ONLY: a mock of the fiskaly SIGN DE V2 and LHDN MyInvois sandbox APIs, with the request
// and answer shapes lib_fiscal_fiskaly.js and lib_fiscal_myinvois.js use (from fiskaly's OpenAPI
// document and LHDN's SDK pages, read 2026-11-19). It checks what it is sent (fiskaly: states,
// revisions, vat_rate names, amount patterns; MyInvois: base64 decodes to the document, the hash
// matches, the code number is the document ID, the buyer and supplier parties are complete) and
// answers like the real services. Never real credentials.
//   node mock.mjs [portfile]
//   prefixes: /fiskaly/api/v2/...   /myinvois/connect/token, /myinvois/api/v1.0/...
//   control:  GET /_calls, POST /_reset, POST /_fail {"prefix":"/fiskaly/api/v2/tss","status":503,"times":2},
//             POST /_down {"prefix":"/fiskaly","on":true}, GET /_docs, POST /_invalid {"code":"..."}
import http from 'node:http';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';

let calls = [];
let fails = [];
let down = {};
let invalidCodes = {};
const tss = new Map();
const clients = new Map();
const txs = new Map();
const docs = new Map();
const subs = new Map();
const AMOUNT = /^-?\d+(\.\d{2,5})$/;
const VAT = ['NORMAL', 'REDUCED_1', 'SPECIAL_RATE_1', 'SPECIAL_RATE_2', 'NULL'];
const KEYS = { 'test-key': 'test-secret', 'live-key': 'live-secret' };
const MY = { 'my-client': 'my-secret' };
const TINS = { C1234567890: 'BRN:201901234567', IG12345678901: 'NRIC:880101015555', C9876543210: 'BRN:202001000001' };

function send(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(obj));
}
const now = () => Math.floor(Date.now() / 1000);
const err = (res, status, code, message) => send(res, status, { code, message, status_code: status, error: code });

function fiskaly(req, res, path, body, q) {
  if (path === '/api/v2/auth' && req.method === 'POST') {
    if (!body || KEYS[body.api_key] !== body.api_secret) return err(res, 401, 'E_UNAUTHORIZED', 'Invalid credentials');
    return send(res, 200, { access_token: 'fk-' + randomBytes(8).toString('hex'), access_token_expires_in: 300, access_token_claims: { env: body.api_key === 'live-key' ? 'LIVE' : 'TEST', organization_id: 'org' }, refresh_token: 'r', refresh_token_expires_in: 3600 });
  }
  if (!/^Bearer fk-/.test(req.headers['authorization'] || '')) return err(res, 401, 'E_UNAUTHORIZED', 'No token');
  let m = /^\/api\/v2\/tss\/([0-9a-f-]{36})$/.exec(path);
  if (m) {
    const id = m[1];
    if (req.method === 'PUT') {
      if (tss.has(id)) return err(res, 409, 'E_TSS_CONFLICT', 'exists');
      const t = { _id: id, _type: 'TSS', _env: 'TEST', _version: '2.0', state: 'CREATED', serial_number: createHash('sha256').update(id).digest('hex'), public_key: 'BPub' + randomBytes(24).toString('base64'), certificate: 'cert', signature_algorithm: 'ecdsa-plain-SHA256', signature_timestamp_format: 'unixTime', transaction_data_encoding: 'UTF-8', max_number_registered_clients: 199, max_number_active_transactions: 2000, supported_update_variants: 'SIGNED', time_creation: now(), admin_puk: 'PUK' + randomBytes(6).toString('hex'), signature_counter: '0', transaction_counter: '0', bsi_certification_id: 'BSI-K-TR-0490-2021', admin: false, pin: '' };
      tss.set(id, t);
      return send(res, 200, t);
    }
    const t = tss.get(id);
    if (!t) return err(res, 404, 'E_TSS_NOT_FOUND', 'no tss');
    if (req.method === 'GET') return send(res, 200, { ...t, admin_puk: undefined, pin: undefined, number_active_transactions: [...txs.values()].filter((x) => x.tss === id && x.state === 'ACTIVE').length });
    if (req.method === 'PATCH') {
      const want = body && body.state;
      if (want === 'UNINITIALIZED' && t.state === 'CREATED') t.state = 'UNINITIALIZED';
      else if (want === 'INITIALIZED' && t.state === 'UNINITIALIZED') {
        if (!t.admin) return err(res, 401, 'E_UNAUTHORIZED', 'admin not signed in');
        t.state = 'INITIALIZED';
        t.time_init = now();
      } else return err(res, 400, 'E_ILLEGAL_TSS_STATE_CHANGE', t.state + ' to ' + want);
      return send(res, 200, { ...t, admin_puk: undefined, pin: undefined });
    }
  }
  m = /^\/api\/v2\/tss\/([0-9a-f-]{36})\/admin$/.exec(path);
  if (m && req.method === 'PATCH') {
    const t = tss.get(m[1]);
    if (!t || body.admin_puk !== t.admin_puk || String(body.new_admin_pin || '').length < 6) return err(res, 400, 'E_CHANGE_ADMIN_PIN_FAILED', 'bad puk or pin');
    t.pin = body.new_admin_pin;
    return send(res, 200, {});
  }
  m = /^\/api\/v2\/tss\/([0-9a-f-]{36})\/admin\/(auth|logout)$/.exec(path);
  if (m && req.method === 'POST') {
    const t = tss.get(m[1]);
    if (!t) return err(res, 404, 'E_TSS_NOT_FOUND', 'no tss');
    if (m[2] === 'auth') {
      if (body.admin_pin !== t.pin) return err(res, 401, 'E_ADMIN_LOGIN_FAILED', 'bad pin');
      t.admin = true;
    } else t.admin = false;
    return send(res, 200, {});
  }
  m = /^\/api\/v2\/tss\/([0-9a-f-]{36})\/client\/([0-9a-f-]{36})$/.exec(path);
  if (m) {
    const t = tss.get(m[1]);
    if (!t) return err(res, 404, 'E_TSS_NOT_FOUND', 'no tss');
    if (req.method === 'PUT') {
      if (t.state !== 'INITIALIZED') return err(res, 400, 'E_TSS_NOT_INITIALIZED', 'init first');
      if (!t.admin) return err(res, 401, 'E_UNAUTHORIZED', 'admin');
      if (!/^(?!\s)[A-Za-z0-9 '()+,\-./:=?]{1,70}(?<!\s)$/.test(String(body.serial_number || ''))) return err(res, 400, 'E_ILLEGAL_CLIENT_SERIAL', 'serial');
      const c = { _id: m[2], _type: 'CLIENT', _env: 'TEST', _version: '2.0', serial_number: body.serial_number, state: 'REGISTERED', tss_id: m[1], time_creation: now() };
      clients.set(m[2], c);
      return send(res, 200, c);
    }
    const c = clients.get(m[2]);
    if (!c) return err(res, 404, 'E_CLIENT_NOT_FOUND', 'no client');
    return send(res, 200, c);
  }
  m = /^\/api\/v2\/tss\/([0-9a-f-]{36})\/tx\/([0-9a-f-]{36})$/.exec(path);
  if (m && req.method === 'PUT') {
    const t = tss.get(m[1]);
    if (!t || t.state !== 'INITIALIZED') return err(res, 400, 'E_TSS_NOT_INITIALIZED', 'not initialized');
    const c = clients.get(body.client_id);
    if (!c || c.tss_id !== m[1]) return err(res, 400, 'E_CLIENT_NOT_FOUND', 'client');
    const rev = Number(q.get('tx_revision'));
    const have = txs.get(m[2]);
    if (!Number.isInteger(rev) || rev !== (have ? have.revision + 1 : 1)) return err(res, 400, 'E_TX_UPSERT', 'revision ' + rev + ' after ' + (have ? have.revision : 0));
    if (!have && body.state !== 'ACTIVE') return err(res, 400, 'E_TX_UPSERT', 'start with ACTIVE');
    if (have && have.state !== 'ACTIVE') return err(res, 400, 'E_TX_UPSERT', 'already ' + have.state);
    // Check the schema the way the API does.
    const s = body.schema;
    if (s) {
      const r = s.standard_v1 && s.standard_v1.receipt;
      const o = s.standard_v1 && s.standard_v1.order;
      if (r) {
        if (!['RECEIPT', 'TRAINING', 'TRANSFER', 'ORDER', 'CANCELLATION', 'ABORT', 'BENEFIT_IN_KIND', 'INVOICE', 'OTHER', 'ANNULATION'].includes(r.receipt_type)) return err(res, 400, 'E_TX_UPSERT', 'receipt_type');
        if (!Array.isArray(r.amounts_per_vat_rate) || r.amounts_per_vat_rate.some((x) => !VAT.includes(x.vat_rate) || !AMOUNT.test(x.amount))) return err(res, 400, 'E_TX_UPSERT', 'amounts_per_vat_rate');
        if (r.amounts_per_payment_type && r.amounts_per_payment_type.some((x) => !['CASH', 'NON_CASH'].includes(x.payment_type) || !AMOUNT.test(x.amount))) return err(res, 400, 'E_TX_UPSERT', 'amounts_per_payment_type');
      } else if (o) {
        if (!Array.isArray(o.line_items) || o.line_items.some((x) => !/^-?\d+(\.\d{1,5})?$/.test(x.quantity) || !AMOUNT.test(x.price_per_unit) || typeof x.text !== 'string')) return err(res, 400, 'E_TX_UPSERT', 'line_items');
      } else return err(res, 400, 'E_TX_UPSERT', 'schema');
    } else if (body.state === 'FINISHED') return err(res, 409, 'E_TX_NO_TYPE_DEFINED', 'no schema');
    t.signature_counter = String(Number(t.signature_counter) + 1);
    let x = have;
    if (!x) {
      t.transaction_counter = String(Number(t.transaction_counter) + 1);
      x = { tss: m[1], _id: m[2], number: Number(t.transaction_counter), time_start: now(), client_id: body.client_id, revision: 0, state: 'ACTIVE' };
      txs.set(m[2], x);
    }
    x.revision = rev;
    x.state = body.state;
    if (s) x.schema = s;
    const out = { _type: 'TRANSACTION', _id: m[2], _env: 'TEST', _version: '2.0', tss_id: m[1], tss_serial_number: t.serial_number, client_id: c._id, client_serial_number: c.serial_number, state: x.state, revision: rev, latest_revision: rev, number: x.number, time_start: x.time_start, log: { operation: x.state === 'ACTIVE' ? 'Start' : 'Finish', timestamp: now(), timestamp_format: 'unixTime' }, signature: { value: randomBytes(64).toString('base64'), algorithm: 'ecdsa-plain-SHA256', counter: t.signature_counter, public_key: t.public_key } };
    if (x.state !== 'ACTIVE') {
      out.time_end = now();
      out.schema = s;
      const pt = s && s.standard_v1 && s.standard_v1.order ? 'Bestellung-V1' : 'Kassenbeleg-V1';
      out.qr_code_data = ['V0', c.serial_number, pt, Buffer.from(JSON.stringify(s || {})).toString('base64').slice(0, 24), x.number, t.signature_counter, new Date(x.time_start * 1000).toISOString(), new Date(out.time_end * 1000).toISOString(), 'ecdsa-plain-SHA256', 'unixTime', out.signature.value, t.public_key].join(';');
      x.result = out;
    }
    return send(res, 200, out);
  }
  return err(res, 404, 'E_NOT_FOUND', path);
}

function b64(s) {
  return Buffer.from(s, 'base64').toString('utf8');
}

function myinvois(req, res, path, body, raw, q) {
  if (path === '/connect/token' && req.method === 'POST') {
    const f = new URLSearchParams(raw);
    if (f.get('grant_type') !== 'client_credentials' || MY[f.get('client_id')] !== f.get('client_secret')) return send(res, 400, { error: 'invalid_client' });
    return send(res, 200, { access_token: 'my-' + randomBytes(8).toString('hex'), token_type: 'Bearer', expires_in: 3600, scope: 'InvoicingAPI' });
  }
  if (!/^Bearer my-/.test(req.headers['authorization'] || '')) return send(res, 401, { error: { code: 'Unauthorized', message: 'no token' } });
  let m = /^\/api\/v1\.0\/taxpayer\/validate\/([A-Z0-9]+)$/.exec(path);
  if (m && req.method === 'GET') {
    const want = TINS[m[1]];
    return want === q.get('idType') + ':' + q.get('idValue') ? send(res, 200, {}) : send(res, 404, { error: { code: 'NotFound', message: 'not found' } });
  }
  if (path === '/api/v1.0/documentsubmissions/' && req.method === 'POST') {
    if (!body || !Array.isArray(body.documents) || body.documents.length === 0) return send(res, 400, { error: { code: 'BadStructure' } });
    const uid = randomBytes(13).toString('hex').toUpperCase().slice(0, 26);
    const accepted = [];
    const rejected = [];
    for (const d of body.documents) {
      const text = b64(d.document);
      const hash = createHash('sha256').update(text, 'utf8').digest('hex');
      let j = null;
      try {
        j = JSON.parse(text);
      } catch {
        j = null;
      }
      const inv = j && j.Invoice && j.Invoice[0];
      const problems = [];
      if (d.format !== 'JSON') problems.push('format');
      if (hash !== d.documentHash) problems.push('documentHash');
      if (!inv) problems.push('Invoice');
      else {
        if (inv.ID[0]._ !== d.codeNumber) problems.push('codeNumber');
        const sup = inv.AccountingSupplierParty[0].Party[0];
        const buy = inv.AccountingCustomerParty[0].Party[0];
        if (!sup.PartyIdentification.some((x) => x.ID[0].schemeID === 'TIN' && x.ID[0]._)) problems.push('supplier TIN');
        if (!buy.PartyIdentification.some((x) => x.ID[0].schemeID === 'TIN' && x.ID[0]._)) problems.push('buyer TIN');
        const lmt = inv.LegalMonetaryTotal[0];
        const lines = inv.InvoiceLine.reduce((a, l) => a + l.LineExtensionAmount[0]._, 0);
        if (Math.abs(lines - lmt.TaxExclusiveAmount[0]._) > 0.005) problems.push('lines ' + lines + ' != ' + lmt.TaxExclusiveAmount[0]._);
        const tax = inv.TaxTotal[0].TaxAmount[0]._;
        if (Math.abs(lmt.TaxExclusiveAmount[0]._ + tax - lmt.TaxInclusiveAmount[0]._) > 0.005) problems.push('tax total');
        if (!['01', '02', '03', '04'].includes(inv.InvoiceTypeCode[0]._)) problems.push('type');
        if (inv.InvoiceTypeCode[0]._ === '04' && !(inv.BillingReference && inv.BillingReference[0].InvoiceDocumentReference[0].UUID[0]._)) problems.push('BillingReference');
      }
      if (problems.length > 0 && problems.includes('Invoice')) {
        rejected.push({ invoiceCodeNumber: d.codeNumber, error: { code: 'BadArgument', message: problems.join(', ') } });
        continue;
      }
      const uuid = randomBytes(13).toString('hex').toUpperCase().slice(0, 26);
      const invalid = problems.length > 0 || invalidCodes[d.codeNumber];
      docs.set(uuid, { uuid, uid, code: d.codeNumber, json: j, text, status: invalid ? 'Invalid' : 'Valid', longId: invalid ? '' : randomBytes(20).toString('hex').toUpperCase(), validated: new Date().toISOString(), problems: invalid ? problems.concat(invalidCodes[d.codeNumber] ? ['mock invalid'] : []) : [] });
      accepted.push({ uuid, invoiceCodeNumber: d.codeNumber });
    }
    subs.set(uid, accepted.map((a) => a.uuid));
    return send(res, 202, { submissionUid: uid, acceptedDocuments: accepted, rejectedDocuments: rejected });
  }
  m = /^\/api\/v1\.0\/documentsubmissions\/([A-Z0-9]+)$/.exec(path);
  if (m && req.method === 'GET') {
    const list = (subs.get(m[1]) || []).map((u) => docs.get(u));
    return send(res, 200, { submissionUid: m[1], documentCount: list.length, dateTimeReceived: new Date().toISOString(), overallStatus: list.every((d) => d.status === 'Valid') ? 'valid' : 'invalid', documentSummary: list.map((d) => ({ uuid: d.uuid, submissionUid: m[1], longId: d.longId, internalId: d.code, typeName: 'invoice', typeVersionName: '1.0', status: d.status, dateTimeValidated: d.validated })) });
  }
  m = /^\/api\/v1\.0\/documents\/([A-Z0-9]+)\/details$/.exec(path);
  if (m && req.method === 'GET') {
    const d = docs.get(m[1]);
    if (!d) return send(res, 404, { error: { code: 'NotFound' } });
    return send(res, 200, { uuid: d.uuid, longId: d.longId, internalId: d.code, status: d.status, dateTimeValidated: d.validated, validationResults: { status: d.status, validationSteps: d.problems.length > 0 ? [{ status: 'Invalid', name: 'Step03-Document Structure Validator', error: { propertyName: 'Invoice', errorCode: 'CF321', error: 'mock: ' + d.problems.join(', '), innerError: null } }] : [] } });
  }
  m = /^\/api\/v1\.0\/documents\/state\/([A-Z0-9]+)\/state$/.exec(path);
  if (m && req.method === 'PUT') {
    const d = docs.get(m[1]);
    if (!d) return send(res, 404, { error: { code: 'NotFound' } });
    if (body.status !== 'cancelled' || !body.reason) return send(res, 400, { error: { code: 'BadArgument', message: 'status and reason' } });
    if (d.status !== 'Valid') return send(res, 400, { error: { code: 'IncorrectState', message: d.status } });
    d.status = 'Cancelled';
    return send(res, 200, { uuid: d.uuid, status: 'Cancelled' });
  }
  return send(res, 404, { error: { code: 'NotFound', message: path } });
}

const server = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    const url = new URL(req.url || '/', 'http://x');
    const path = url.pathname;
    if (path === '/_calls') return send(res, 200, calls);
    if (path === '/_docs') return send(res, 200, [...docs.values()].map((d) => ({ uuid: d.uuid, code: d.code, status: d.status, json: d.json })));
    if (path === '/_txs') return send(res, 200, [...txs.values()]);
    if (path === '/_reset') {
      calls = [];
      fails = [];
      down = {};
      invalidCodes = {};
      for (const m of [tss, clients, txs, docs, subs]) m.clear();
      return send(res, 200, { ok: true });
    }
    let body = null;
    try {
      body = raw ? JSON.parse(raw) : null;
    } catch {
      body = null;
    }
    if (path === '/_fail') {
      fails.push(body || {});
      return send(res, 200, { ok: true });
    }
    if (path === '/_down') {
      down[body.prefix] = body.on === true;
      return send(res, 200, { ok: true });
    }
    if (path === '/_invalid') {
      invalidCodes[body.code] = true;
      return send(res, 200, { ok: true });
    }
    calls.push({ method: req.method, path: path + url.search, body: body !== null ? body : raw.slice(0, 2000), at: new Date().toISOString() });
    for (const p of Object.keys(down)) if (down[p] && path.startsWith(p)) return send(res, 503, { code: 'E_SERVICE_UNAVAILABLE', message: 'mock down' });
    const f = fails.find((x) => path.startsWith(x.prefix) && x.times > 0);
    if (f) {
      f.times--;
      return send(res, f.status || 503, { code: 'E_MOCK', message: 'mock failure' });
    }
    if (path.startsWith('/fiskaly/')) return fiskaly(req, res, path.slice('/fiskaly'.length), body, url.searchParams);
    if (path.startsWith('/myinvois/')) return myinvois(req, res, path.slice('/myinvois'.length), body, raw, url.searchParams);
    return send(res, 404, { message: 'unknown mock path' });
  });
});
server.listen(0, '127.0.0.1', () => {
  const port = server.address().port;
  if (process.argv[2]) writeFileSync(process.argv[2], String(port));
  console.log('fiscal mock on ' + port + ' pid ' + process.pid);
});
