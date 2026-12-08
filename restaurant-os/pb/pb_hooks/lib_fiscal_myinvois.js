/// <reference path="../pb_data/types.d.ts" />
/**
 * Provider: MyInvois, the e-invoice system of Malaysia's tax office (LHDN).
 * From LHDN's SDK (sdk.myinvois.hasil.gov.my, read 2026-11-19):
 *
 *   POST {api}/connect/token  form client_id, client_secret, grant_type=client_credentials,
 *        scope=InvoicingAPI (an intermediary adds the header onbehalfof: <taxpayer TIN>)
 *        -> { access_token, expires_in }                     (12 a minute per client id)
 *   GET  /api/v1.0/taxpayer/validate/{tin}?idType=NRIC|PASSPORT|BRN|ARMY&idValue=...  200 valid, 404 not
 *   POST /api/v1.0/documentsubmissions/ { documents: [{ format: 'JSON', document: <base64>,
 *        documentHash: <sha256 hex>, codeNumber }] } -> 202 { submissionUid, acceptedDocuments:
 *        [{ uuid, invoiceCodeNumber }], rejectedDocuments: [{ invoiceCodeNumber, error }] }
 *   GET  /api/v1.0/documentsubmissions/{uid} -> { overallStatus, documentSummary: [{ uuid,
 *        internalId, status: Submitted|Valid|Invalid|Cancelled, longId, dateTimeValidated }] }
 *   GET  /api/v1.0/documents/{uuid}/details -> { status, longId, validationResults }
 *   PUT  /api/v1.0/documents/state/{uuid}/state { status: 'cancelled', reason } (within 72 hours
 *        of validation; after that a credit, debit or refund note)
 *   Validation link: {portal}/{uuid}/share/{longId}
 *   Sandbox: preprod-api.myinvois.hasil.gov.my (portal preprod.myinvois.hasil.gov.my);
 *   production: api.myinvois.hasil.gov.my (portal myinvois.hasil.gov.my).
 *
 * Documents are UBL 2.1 JSON, version 1.0 (no digital signature; LHDN keeps
 * 1.0 open "until such time as LHDNM issues an official notice concerning
 * the retirement of version 1.0", SDK FAQ). Codes from the SDK code lists:
 * types 01 invoice, 04 refund note (money back to the buyer; a credit note,
 * 02, is a reduction without money back); tax types 02 service tax, 06 not
 * applicable; classification 004 consolidated e-invoice, 022 others; the
 * consolidated buyer is TIN EI00000000010 ("General Public").
 *
 * The rules of this provider (LHDN's e-Invoice Specific Guideline, per the
 * research notes): a single sale above RM10,000 gets its own e-invoice
 * (from 1 January 2026); the consolidated e-invoice of a month is due within
 * 7 days of month end; cancellation within 72 hours of validation.
 *
 * Not verified against a live MyInvois account here: the shapes above are
 * the SDK's, exercised against a mock (reference/tests/fiscal/mock.mjs).
 */

const API = { sandbox: 'https://preprod-api.myinvois.hasil.gov.my', production: 'https://api.myinvois.hasil.gov.my' };
const PORTAL = { sandbox: 'https://preprod.myinvois.hasil.gov.my', production: 'https://myinvois.hasil.gov.my' };

/** The provider's rules (LHDN). */
const RULES = {
  currency: 'MYR',
  single_limit_minor: 1000000,
  cancel_hours: 72,
  due_day: 7,
  general_public_tin: 'EI00000000010',
  id_types: ['NRIC', 'PASSPORT', 'BRN', 'ARMY'],
  states: [
    { code: '01', name: 'Johor' },
    { code: '02', name: 'Kedah' },
    { code: '03', name: 'Kelantan' },
    { code: '04', name: 'Melaka' },
    { code: '05', name: 'Negeri Sembilan' },
    { code: '06', name: 'Pahang' },
    { code: '07', name: 'Pulau Pinang' },
    { code: '08', name: 'Perak' },
    { code: '09', name: 'Perlis' },
    { code: '10', name: 'Selangor' },
    { code: '11', name: 'Terengganu' },
    { code: '12', name: 'Sabah' },
    { code: '13', name: 'Sarawak' },
    { code: '14', name: 'Wilayah Persekutuan Kuala Lumpur' },
    { code: '15', name: 'Wilayah Persekutuan Labuan' },
    { code: '16', name: 'Wilayah Persekutuan Putrajaya' },
    { code: '17', name: 'Not Applicable' },
  ],
};

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function clip(s, n) {
  const t = String(s === undefined || s === null ? '' : s);
  return t.length > n ? t.slice(0, n) : t;
}

/** The UTF-8 bytes of a text, as a byte string. */
function utf8(s) {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    let c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
      const d = s.charCodeAt(i + 1);
      if (d >= 0xdc00 && d <= 0xdfff) {
        c = 0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00);
        i++;
      }
    }
    if (c < 0x80) out += String.fromCharCode(c);
    else if (c < 0x800) out += String.fromCharCode(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out += String.fromCharCode(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out += String.fromCharCode(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return out;
}

function base64(text) {
  const s = utf8(text);
  let out = '';
  let i = 0;
  while (i < s.length) {
    const a = s.charCodeAt(i++) & 255;
    const b = i < s.length ? s.charCodeAt(i++) & 255 : -1;
    const c = i < s.length ? s.charCodeAt(i++) & 255 : -1;
    out += B64.charAt(a >> 2);
    out += B64.charAt(((a & 3) << 4) | (b < 0 ? 0 : b >> 4));
    out += b < 0 ? '=' : B64.charAt(((b & 15) << 2) | (c < 0 ? 0 : c >> 6));
    out += c < 0 ? '=' : B64.charAt(c & 63);
  }
  return out;
}

function form(fields) {
  return Object.keys(fields)
    .filter((k) => fields[k] !== undefined && fields[k] !== '')
    .map((k) => encodeURIComponent(k) + '=' + encodeURIComponent(String(fields[k])))
    .join('&');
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

function envOf(env) {
  return env === 'production' ? 'production' : 'sandbox';
}

function errorWords(j) {
  if (!j) return '';
  const e = j.error && typeof j.error === 'object' ? j.error : j;
  const parts = [e.code || e.errorCode || j.error_description || '', e.message || e.error || ''].filter((x) => typeof x === 'string' && x !== '');
  return clip(parts.join(': '), 400);
}

function send(env, method, path, body, headers, timeout) {
  let res;
  try {
    res = $http.send({ url: API[envOf(env)] + path, method: method, body: body === undefined ? '' : body, headers: Object.assign({ Accept: 'application/json' }, headers || {}), timeout: timeout || 20 });
  } catch (err) {
    return { status: 0, json: null, error: 'MyInvois could not be reached: ' + clip((err && err.message) || err, 200) };
  }
  const j = bodyJson(res);
  const ok = res.statusCode >= 200 && res.statusCode < 300;
  return { status: res.statusCode, json: j, error: ok ? '' : 'MyInvois answered ' + res.statusCode + (errorWords(j) !== '' ? ': ' + errorWords(j) : '') };
}

const TOKENS = 'ro_myinvois_tok:';

/** An access token for the taxpayer's (or intermediary's) client id (kept in memory until shortly before it ends). */
function token(app, env, secrets, cfg, fresh) {
  const behalf = cfg && cfg.intermediary === true ? String(cfg.tin || '') : '';
  const key = TOKENS + envOf(env) + ':' + $security.sha256(String(secrets.client_id || '') + ':' + String(secrets.client_secret || '') + ':' + behalf).slice(0, 24);
  if (!fresh) {
    try {
      const have = app.store().get(key);
      if (have && have.until > Date.now()) return { token: have.token };
    } catch {
      /* sign in again */
    }
  }
  const headers = { 'Content-Type': 'application/x-www-form-urlencoded' };
  if (behalf !== '') headers.onbehalfof = behalf;
  const r = send(env, 'POST', '/connect/token', form({ client_id: secrets.client_id || '', client_secret: secrets.client_secret || '', grant_type: 'client_credentials', scope: 'InvoicingAPI' }), headers, 20);
  if (r.status < 200 || r.status >= 300 || !r.json || !r.json.access_token) return { error: r.status === 400 || r.status === 401 ? 'MyInvois refused the client id and secret.' : r.error || 'MyInvois gave no token.', status: r.status };
  const life = Number(r.json.expires_in) > 0 ? Number(r.json.expires_in) : 3600;
  app.store().set(key, { token: String(r.json.access_token), until: Date.now() + Math.max(60, life - 120) * 1000 });
  return { token: String(r.json.access_token) };
}

function call(app, env, secrets, cfg, method, path, body, timeout) {
  let t = token(app, env, secrets, cfg, false);
  if (t.error) return { status: t.status || 0, json: null, error: t.error };
  const h = { Authorization: 'Bearer ' + t.token, 'Content-Type': 'application/json' };
  const text = body === undefined ? undefined : JSON.stringify(body);
  let r = send(env, method, path, text, h, timeout);
  if (r.status === 401) {
    t = token(app, env, secrets, cfg, true);
    if (t.error) return { status: t.status || 0, json: null, error: t.error };
    h.Authorization = 'Bearer ' + t.token;
    r = send(env, method, path, text, h, timeout);
  }
  return r;
}

/** Is this TIN with this id known to LHDN? { ok, valid, error, offline }. */
function validateTin(app, env, secrets, cfg, tin, idType, idValue) {
  const r = call(app, env, secrets, cfg, 'GET', '/api/v1.0/taxpayer/validate/' + encodeURIComponent(tin) + '?idType=' + encodeURIComponent(idType) + '&idValue=' + encodeURIComponent(idValue), undefined, 20);
  if (r.status === 200) return { ok: true, valid: true };
  if (r.status === 404 || r.status === 400) return { ok: true, valid: false, error: r.error };
  return { ok: false, valid: false, error: r.error, offline: r.status === 0 || r.status >= 500 };
}

/** Submit documents ([{ code, text }]). { ok, uid, accepted: [{ uuid, code }], rejected: [{ code, error }], error, retry_after }. */
function submit(app, env, secrets, cfg, docs) {
  const body = { documents: docs.map((d) => ({ format: 'JSON', document: base64(d.text), documentHash: $security.sha256(d.text), codeNumber: d.code })) };
  const r = call(app, env, secrets, cfg, 'POST', '/api/v1.0/documentsubmissions/', body, 60);
  if ((r.status === 202 || r.status === 200) && r.json) {
    const j = r.json;
    return {
      ok: true,
      uid: String(j.submissionUid || j.submissionUID || ''),
      accepted: (Array.isArray(j.acceptedDocuments) ? j.acceptedDocuments : []).map((x) => ({ uuid: String(x.uuid || ''), code: String(x.invoiceCodeNumber || '') })),
      rejected: (Array.isArray(j.rejectedDocuments) ? j.rejectedDocuments : []).map((x) => ({ code: String(x.invoiceCodeNumber || ''), error: x.error || null })),
    };
  }
  return { ok: false, error: r.error || 'No answer.', status: r.status, offline: r.status === 0 || r.status >= 500, duplicate: r.status === 422 };
}

/** A submission's documents now: { ok, overall, docs: [{ uuid, code, status, long_id, validated_at }] }. */
function submission(app, env, secrets, cfg, uid) {
  const r = call(app, env, secrets, cfg, 'GET', '/api/v1.0/documentsubmissions/' + encodeURIComponent(uid) + '?pageNo=1&pageSize=100', undefined, 20);
  if (r.status !== 200 || !r.json) return { ok: false, error: r.error, offline: r.status === 0 || r.status >= 500 };
  const j = r.json;
  return {
    ok: true,
    overall: String(j.overallStatus || ''),
    docs: (Array.isArray(j.documentSummary) ? j.documentSummary : []).map((d) => ({ uuid: String(d.uuid || ''), code: String(d.internalId || ''), status: String(d.status || ''), long_id: String(d.longId || ''), validated_at: String(d.dateTimeValidated || '') })),
  };
}

/** One document's details (its validation results when invalid). */
function details(app, env, secrets, cfg, uuid) {
  const r = call(app, env, secrets, cfg, 'GET', '/api/v1.0/documents/' + encodeURIComponent(uuid) + '/details', undefined, 20);
  if (r.status !== 200 || !r.json) return { ok: false, error: r.error, offline: r.status === 0 || r.status >= 500 };
  const j = r.json;
  const vr = j.validationResults || {};
  const steps = Array.isArray(vr.validationSteps) ? vr.validationSteps : [];
  const errors = [];
  for (const s of steps) {
    if (String(s.status || '').toLowerCase() !== 'invalid') continue;
    const e = s.error || {};
    const inner = Array.isArray(e.innerError) && e.innerError.length > 0 ? e.innerError : [e];
    for (const x of inner) errors.push({ step: clip(s.name || '', 120), code: clip(x.errorCode || x.code || '', 60), message: clip(x.error || x.message || '', 400), field: clip(x.propertyPath || x.target || '', 200) });
  }
  return { ok: true, status: String(j.status || ''), long_id: String(j.longId || ''), validated_at: String(j.dateTimeValidated || ''), errors: errors.slice(0, 30) };
}

/** Cancel a valid document (within 72 hours of validation). { ok, error, code }. */
function cancel(app, env, secrets, cfg, uuid, reason) {
  const r = call(app, env, secrets, cfg, 'PUT', '/api/v1.0/documents/state/' + encodeURIComponent(uuid) + '/state', { status: 'cancelled', reason: clip(reason, 300) }, 20);
  if (r.status === 200) return { ok: true };
  const j = r.json || {};
  const code = j.error && j.error.code ? String(j.error.code) : String(j.code || '');
  return { ok: false, error: r.error, code: code, offline: r.status === 0 || r.status >= 500 };
}

/** The public validation link of a valid document. */
function link(env, uuid, longId) {
  if (!uuid || !longId) return '';
  return PORTAL[envOf(env)] + '/' + encodeURIComponent(uuid) + '/share/' + encodeURIComponent(longId);
}

/* ------------------------------------------------------- UBL 2.1 JSON */

function v(x) {
  return [{ _: x }];
}

function amt(minor) {
  return [{ _: Number((Number(minor || 0) / 100).toFixed(2)), currencyID: RULES.currency }];
}

function scheme() {
  return [{ ID: [{ _: 'OTH', schemeID: 'UN/ECE 5153', schemeAgencyID: '6' }] }];
}

function category(code, exemption) {
  const c = { ID: v(code), TaxScheme: scheme() };
  if (code === 'E') c.TaxExemptionReason = v(clip(exemption || 'Exempt', 300));
  return [c];
}

function party(p, withIndustry) {
  const a = p.address || {};
  const lines = (Array.isArray(a.lines) && a.lines.length > 0 ? a.lines : ['NA']).slice(0, 3).map((l) => ({ Line: v(clip(l, 150)) }));
  const out = {};
  if (withIndustry) out.IndustryClassificationCode = [{ _: String(p.msic || '00000'), name: clip(p.activity || 'NA', 300) }];
  out.PartyIdentification = [
    { ID: [{ _: String(p.tin || ''), schemeID: 'TIN' }] },
    { ID: [{ _: String(p.id_value || 'NA'), schemeID: String(p.id_type || 'BRN') }] },
    { ID: [{ _: String(p.sst || 'NA'), schemeID: 'SST' }] },
    { ID: [{ _: String(p.ttx || 'NA'), schemeID: 'TTX' }] },
  ];
  out.PostalAddress = [
    {
      CityName: v(clip(a.city || '', 50)),
      PostalZone: v(clip(a.postcode || '', 50)),
      CountrySubentityCode: v(String(a.state || '')),
      AddressLine: lines,
      Country: [{ IdentificationCode: [{ _: String(a.country || 'MYS'), listID: 'ISO3166-1', listAgencyID: '6' }] }],
    },
  ];
  out.PartyLegalEntity = [{ RegistrationName: v(clip(p.name || '', 300)) }];
  out.Contact = [{ Telephone: v(clip(p.phone || 'NA', 20)), ElectronicMail: v(clip(p.email || 'NA', 320)) }];
  return [{ Party: [out] }];
}

function taxTotal(taxes) {
  const total = taxes.reduce((s, x) => s + Number(x.tax_minor || 0), 0);
  return [
    {
      TaxAmount: amt(total),
      TaxSubtotal: taxes.map((x) => {
        const sub = { TaxableAmount: amt(x.base_minor), TaxAmount: amt(x.tax_minor) };
        if (x.percent !== false) sub.Percent = v(Number((Number(x.rate_bp || 0) / 100).toFixed(2)));
        sub.TaxCategory = category(x.category, x.exemption);
        return sub;
      }),
    },
  ];
}

/**
 * The UBL 2.1 JSON (version 1.0) of an invoice or refund note.
 * spec: { type: '01'|'04', code, at (ISO, UTC), supplier, buyer, lines: [{ description, qty, unit_minor,
 * subtotal_minor, taxes: [{ category, rate_bp, base_minor, tax_minor }], classification }],
 * taxes, totals: { excl_minor, incl_minor, rounding_minor, payable_minor }, period: { from, to },
 * original: { code, uuid } }
 */
function build(spec) {
  const at = new Date(Date.parse(spec.at));
  const iso = at.toISOString();
  const inv = {
    ID: v(clip(spec.code, 50)),
    IssueDate: v(iso.slice(0, 10)),
    IssueTime: v(iso.slice(11, 19) + 'Z'),
    InvoiceTypeCode: [{ _: spec.type, listVersionID: '1.0' }],
    DocumentCurrencyCode: v(RULES.currency),
    TaxCurrencyCode: v(RULES.currency),
  };
  if (spec.period) inv.InvoicePeriod = [{ StartDate: v(spec.period.from), EndDate: v(spec.period.to), Description: v('Monthly') }];
  if (spec.original) inv.BillingReference = [{ InvoiceDocumentReference: [{ ID: v(clip(spec.original.code, 50)), UUID: v(spec.original.uuid) }] }];
  inv.AccountingSupplierParty = party(spec.supplier, true);
  inv.AccountingCustomerParty = party(spec.buyer, false);
  inv.TaxTotal = taxTotal(spec.taxes.map((x) => Object.assign({}, x, { percent: false })));
  const lmt = {
    LineExtensionAmount: amt(spec.totals.excl_minor),
    TaxExclusiveAmount: amt(spec.totals.excl_minor),
    TaxInclusiveAmount: amt(spec.totals.incl_minor),
  };
  if (Number(spec.totals.rounding_minor || 0) !== 0) lmt.PayableRoundingAmount = amt(spec.totals.rounding_minor);
  lmt.PayableAmount = amt(spec.totals.payable_minor);
  inv.LegalMonetaryTotal = [lmt];
  inv.InvoiceLine = spec.lines.map((l, i) => ({
    ID: v(String(i + 1)),
    InvoicedQuantity: [{ _: Number(l.qty || 1), unitCode: 'C62' }],
    LineExtensionAmount: amt(l.subtotal_minor),
    TaxTotal: taxTotal(l.taxes),
    Item: [{ CommodityClassification: [{ ItemClassificationCode: [{ _: l.classification || '022', listID: 'CLASS' }] }], Description: v(clip(l.description, 300)) }],
    Price: [{ PriceAmount: amt(l.unit_minor) }],
    ItemPriceExtension: [{ Amount: amt(l.subtotal_minor) }],
  }));
  return {
    _D: 'urn:oasis:names:specification:ubl:schema:xsd:Invoice-2',
    _A: 'urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2',
    _B: 'urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2',
    Invoice: [inv],
  };
}

module.exports = { API: API, PORTAL: PORTAL, RULES: RULES, base64: base64, token: token, validateTin: validateTin, submit: submit, submission: submission, details: details, cancel: cancel, link: link, build: build, envOf: envOf };
