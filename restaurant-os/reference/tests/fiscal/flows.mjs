// Fiscal layer end to end on a fresh database with the mock providers (mock.mjs, prep.mjs):
// sweeps (anonymous, agent, owner) with no 5xx; a German outlet blocked without a provider (the
// register's notice and refusals), "a certified till alongside" unblocking with non-fiscal sales;
// the mock fiskaly TSE set up (TSS, admin PIN, client), every sale signed in order with the receipt
// fields, table orders as order transactions with the first order on the receipt, the TSE outage
// recorded honestly and signed late, refunds as negative receipts, a voided check cancelled; a
// Malaysian outlet on the mock MyInvois: a buyer's request from the receipt QR checked, submitted
// and valid with its link, a single sale above RM10,000 out of the consolidation, the monthly draft
// totals matching the sales minus those with their own e-invoice, submitted by a person, a refund
// after 72 hours making a refund note, a full refund within 72 hours offering cancellation, the
// cut-off; month_close_review fired once per period and delivered; the agent unable to connect,
// submit, cancel or read credentials; credentials sealed in every answer.
//   node flows.mjs <app dir> <port> <mock port>
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [appDir, portArg, mockArg] = process.argv.slice(2);
const port = Number(portArg || 3253);
const mock = 'http://127.0.0.1:' + Number(mockArg);
const { client } = await import(pathToFileURL(join(appDir, 'tools', 'dev', 'api.mjs')).href);
const api = client({ port, app: appDir });
const base = 'http://127.0.0.1:' + port;
const agentToken = readFileSync(join(appDir, '.agent-token'), 'utf8').trim();

const results = [];
function t(name, ok, detail) {
  results.push({ name, ok: !!ok });
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (!ok && detail !== undefined ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 900) : ''));
  return !!ok;
}
const O = { as: 'owner' };
const P = { as: 'owner', pin: true };
const A = { as: 'agent' };
const mockPost = async (path, body) => (await fetch(mock + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}) })).json();
const mockGet = async (path) => (await fetch(mock + path)).json();
const tasks = async () => {
  const r = await fetch(base + '/api/_a2app/tasks', { headers: { 'X-A2App-Token': agentToken } });
  const j = await r.json();
  return j.tasks || (j.result && j.result.tasks) || j.items || [];
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ------------------------------------------------------------- sweeps */

const READS = (outlet) => [
  ['fiscal.status', outlet ? { outlet } : {}],
  ['fiscal.journal', outlet ? { outlet } : {}],
  ['fiscal.journal', { state: 'bad' }],
  ['fiscal.periods', {}],
  ['fiscal.period', {}],
  ['fiscal.period', { month: 'nope' }],
  ['fiscal.period', { period: 'nope' }],
  ['einvoices.list', outlet ? { outlet } : {}],
  ['einvoices.list', { month: '2026-13' }],
  ['einvoices.get', { einvoice: 'nope' }],
  ['einvoices.get', {}],
  ['einvoices.request-get', { token: 'nope' }],
  ['einvoices.request-get', {}],
];
async function sweep(label, as, outlet) {
  const bad = [];
  for (const [name, params] of READS(outlet)) {
    const r = await api.call(name, params, { as });
    if (r.status >= 500) bad.push(name + ' ' + JSON.stringify(params) + ' -> ' + r.status + ' ' + JSON.stringify(r.body).slice(0, 200));
  }
  t('sweep ' + label + ': no 5xx on ' + READS(outlet).length + ' reads', bad.length === 0, bad);
}
await sweep('before setup, anonymous', 'anon');
await sweep('before setup, agent', 'agent');

const s = await api.setup();
const my = s.outlet.id;
await sweep('empty outlet, owner', 'owner', my);
await sweep('empty outlet, agent', 'agent', my);

/* ---------------------------------------------------------------- menu */

const cat = await api.op('categories.add', { name: 'Mains' }, O);
const cat2 = await api.op('categories.add', { name: 'Drinks' }, O);
const de = (await api.op('outlets.add', { name: 'Berlin Mitte', country: 'DE', city: 'Berlin', code: 'BER' }, O)).id;
const item = async (name, category, prices, tax) => (await api.op('items.add', { name, category, price: Object.values(prices)[0], outlet_prices: JSON.stringify(Object.fromEntries(Object.entries(prices).map(([k, v]) => [k, { default: v }]))), tax_class: tax }, O)).id;
const schnitzel = await item('Schnitzel', cat.id, { [de]: '14.90', [my]: '24.90' }, 'food');
const cola = await item('Cola', cat2.id, { [de]: '4.50', [my]: '6.50' }, 'drink');
const banquet = await item('Banquet for 40', cat.id, { [my]: '10500.00' }, 'food');
await api.op('menus.add', { outlet: de, name: 'Ganztags' }, O);
await api.op('menus.add', { outlet: my, name: 'All day' }, O);

/* ---------------------------------------------- Germany without a TSE */

let st = await api.op('register.state', { outlet: de }, O);
t('Germany: the register is blocked with the pack\'s reason and its sources', st.fiscal && st.fiscal.blocked === true && st.fiscal.required === true && st.fiscal.kind === 'tse' && st.fiscal.pack === 'de' && /technical security device/.test(st.fiscal.reason) && st.fiscal.sources.length > 0 && st.fiscal.providers.includes('fiskaly'), st.fiscal);
let r = await api.call('checks.open', { outlet: de, mode: 'counter', lines: [{ item: schnitzel, qty: 1 }] }, O);
t('Germany: no check opens while blocked (409 fiscal_blocked)', r.status === 409 && r.body.code === 'fiscal_blocked' && /Settings, Outlets, Fiscal/.test(r.body.message), r.body);
r = await api.call('checks.open', { outlet: my, mode: 'counter', lines: [{ item: schnitzel, qty: 1 }] }, O);
t('Malaysia (fiscal not required): a check opens', r.status === 200, r.body);
await api.op('checks.void', { check: r.body.id, expected_version: r.body.version }, O);
let fs = await api.op('fiscal.status', { outlet: de }, O);
t('fiscal.status: Germany required, fiskaly offered, blocked', fs.required === true && fs.blocked === true && fs.choices.length === 1 && fs.choices[0].code === 'fiskaly', fs);
r = await api.call('fiscal.external', { outlet: de, on: true }, A);
t('the agent cannot record a till alongside', r.status >= 400 && r.status < 500, r);

/* ------------------------------------------------ a certified till alongside */

fs = await api.op('fiscal.external', { outlet: de, on: true, note: 'Vectron POS at the bar' }, P);
t('a till alongside (PIN) unblocks the outlet', fs.external === true && fs.blocked === false, fs);
st = await api.op('register.state', { outlet: de }, O);
t('the register is open again', st.fiscal.blocked === false && st.fiscal.external === true, st.fiscal);
let chk = await api.op('checks.open', { outlet: de, mode: 'counter', lines: [{ item: schnitzel, qty: 1 }, { item: cola, qty: 1 }] }, O);
let paid = await api.op('checks.pay', { check: chk.id, payments: [{ tender: 'card', amount_minor: chk.totals.total_minor, ref: 'ec 1' }], expected_version: chk.version }, O);
let rc = await api.op('sales.receipt', { sale: paid.sale.id }, O);
t('the sale is a non-fiscal record ("Not a fiscal receipt")', rc.fiscal && rc.fiscal.mode === 'external' && rc.fiscal.nonfiscal === true, rc.fiscal);
fs = await api.op('fiscal.external', { outlet: de, on: false }, P);
t('taking the till back blocks the outlet again', fs.external === false && fs.blocked === true, fs);

/* ------------------------------------------------------- fiskaly TSE */

r = await api.call('fiscal.connect', { outlet: de, provider: 'fiskaly', api_key: 'test-key', api_secret: 'nope' }, P);
t('wrong fiskaly credentials: not connected, the step and the reason', r.status === 200 && r.body.connected === false && r.body.status === 'failed' && r.body.error.step === 'sign_in' && /refused/.test(r.body.error.message), r.body);
r = await api.call('fiscal.connect', { outlet: de, provider: 'fiskaly', api_key: 'test-key', api_secret: 'test-secret' }, A);
t('the agent cannot connect a provider', r.status >= 400 && r.status < 500, r);
r = await api.call('fiscal.connect', { outlet: my, provider: 'fiskaly', api_key: 'test-key', api_secret: 'test-secret' }, P);
t('fiskaly is not offered to a Malaysian outlet', r.status === 409 && r.body.code === 'provider_not_here', r.body);
fs = await api.op('fiscal.connect', { outlet: de, provider: 'fiskaly', api_key: 'test-key', api_secret: 'test-secret' }, P);
t('fiskaly connected: a TSS initialised with this outlet\'s client, TEST environment', fs.connected === true && fs.status === 'connected' && fs.env === 'test' && fs.config.tss_serial.length === 64 && fs.config.client_serial === 'RestaurantOS-BER' && fs.config.tss_state === 'INITIALIZED' && fs.blocked === false, fs);
const calls0 = await mockGet('/_calls');
const setupPaths = calls0.filter((c) => c.path.startsWith('/fiskaly')).map((c) => c.method + ' ' + c.path.replace(/[0-9a-f-]{36}/g, ':id'));
t('the TSE set-up follows SIGN DE: create, personalise, admin PIN, admin sign in, initialise, client, sign out', ['PUT /fiskaly/api/v2/tss/:id', 'PATCH /fiskaly/api/v2/tss/:id', 'PATCH /fiskaly/api/v2/tss/:id/admin', 'POST /fiskaly/api/v2/tss/:id/admin/auth', 'PUT /fiskaly/api/v2/tss/:id/client/:id', 'POST /fiskaly/api/v2/tss/:id/admin/logout'].every((x) => setupPaths.includes(x)), setupPaths);
const allText = JSON.stringify(fs) + JSON.stringify(await api.op('fiscal.status', { outlet: de }, A));
t('no answer carries a credential (key, secret, PUK, admin PIN)', !/test-secret|test-key|PUK[0-9a-f]/.test(allText) && fs.has_credentials === true, allText.slice(0, 300));
const raw = await api.op('test.fiscal-raw', { outlet: de }, O);
t('the credentials are stored sealed', raw.has_secrets_text === true && raw.sealed_prefix === 'v1:', raw);
const su = JSON.parse(readFileSync(join(appDir, '.superuser'), 'utf8'));
const suTok = (await (await fetch(base + '/api/collections/_superusers/auth-with-password', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identity: su.email, password: su.password }) })).json()).token;
const rawRes = await fetch(base + '/api/collections/fiscal_outlets/records', { headers: { Authorization: suTok } });
const rawRead = await rawRes.json();
t('a raw records read (as the superuser the agent can be) is refused or carries no sealed text', (rawRes.status === 404 && rawRead.code === 'unknown_entity') || (Array.isArray(rawRead.items) && rawRead.items.length > 0 && rawRead.items.every((x) => !x.secrets)), rawRead);

const sales = [];
for (let i = 0; i < 3; i++) {
  chk = await api.op('checks.open', { outlet: de, mode: 'counter', lines: [{ item: schnitzel, qty: 1 + i }, { item: cola, qty: 1 }] }, O);
  paid = await api.op('checks.pay', { check: chk.id, payments: [{ tender: i === 1 ? 'card' : 'girocard', amount_minor: chk.totals.total_minor, ref: 'ec ' + i }], expected_version: chk.version }, O);
  sales.push(await api.op('sales.receipt', { sale: paid.sale.id }, O));
}
const f0 = sales.map((x) => x.fiscal || {});
t('every sale is signed by the TSE', f0.every((f) => f.mode === 'tse' && f.status === 'signed' && f.signature.length > 40 && f.qr.startsWith('V0;RestaurantOS-BER;Kassenbeleg-V1')), f0);
t('the receipt has the fields: TSE serial, transaction number, start, end, counter, signature, QR, client', f0.every((f) => f.tss_serial === fs.config.tss_serial && f.client_serial === 'RestaurantOS-BER' && /^\d+$/.test(f.tx_number) && /^\d+$/.test(f.time_start) && /^\d+$/.test(f.time_end) && /^\d+$/.test(f.signature_counter) && f.time_format === 'unixTime' && f.algorithm === 'ecdsa-plain-SHA256'), f0[0]);
t('transaction numbers and signature counters rise in order', Number(f0[0].tx_number) < Number(f0[1].tx_number) && Number(f0[1].tx_number) < Number(f0[2].tx_number) && Number(f0[0].signature_counter) < Number(f0[1].signature_counter) && Number(f0[1].signature_counter) < Number(f0[2].signature_counter), f0.map((f) => [f.tx_number, f.signature_counter]));
const txs = await mockGet('/_txs');
const last = txs.filter((x) => x.schema && x.schema.standard_v1 && x.schema.standard_v1.receipt && x.schema.standard_v1.receipt.receipt_type === 'RECEIPT').pop();
const amt = last && last.schema.standard_v1.receipt;
// 3 x Schnitzel 14.90 at 7% and a cola 4.50 at 19%, paid by girocard.
t('the TSE got the gross amount per VAT rate and per payment type', amt && JSON.stringify(amt.amounts_per_vat_rate.map((x) => [x.vat_rate, x.amount]).sort()) === JSON.stringify([['NORMAL', '4.50'], ['REDUCED_1', '44.70']]) && amt.amounts_per_payment_type[0].payment_type === 'NON_CASH' && amt.amounts_per_payment_type[0].amount === '49.20', amt);
t('the receipt transaction started when the check opened (start before end)', f0.every((f) => Number(f.time_start) <= Number(f.time_end)), f0.map((f) => [f.time_start, f.time_end]));
const pub = await api.op('sales.public', { token: sales[0].token }, { as: 'anon' });
t('the e-receipt carries the same TSE fields', pub.fiscal && pub.fiscal.signature === f0[0].signature && pub.fiscal.qr === f0[0].qr, pub.fiscal);

// A table: order transactions for each send, the first order on the receipt.
const tb = await api.op('test.tables', { outlet: de }, O);
chk = await api.op('checks.open', { outlet: de, table: tb.tables.T1, covers: 2 }, O);
chk = await api.op('checks.add-lines', { check: chk.id, lines: [{ item: schnitzel, qty: 2 }], expected_version: chk.version }, O);
chk = (await api.op('checks.fire', { check: chk.id, expected_version: chk.version }, O)).check || (await api.op('checks.get', { check: chk.id }, O));
chk = await api.op('checks.get', { check: chk.id }, O);
chk = await api.op('checks.add-lines', { check: chk.id, lines: [{ item: cola, qty: 2 }], expected_version: chk.version }, O);
await api.op('checks.fire', { check: chk.id, expected_version: chk.version }, O);
chk = await api.op('checks.get', { check: chk.id }, O);
let rw = await api.op('test.fiscal-raw', { outlet: de }, O);
const orders = rw.tx.filter((x) => x.check === chk.id && x.kind === 'order');
t('each send of a table check is an order transaction (quantity, text, price per unit)', orders.length === 2 && orders.every((o) => o.state === 'finished') && orders[0].schema.standard_v1.order.line_items[0].text === 'Schnitzel' && orders[0].schema.standard_v1.order.line_items[0].quantity === '2' && orders[0].schema.standard_v1.order.line_items[0].price_per_unit === '14.90', orders.map((o) => [o.state, o.schema, o.error]));
paid = await api.op('checks.pay', { check: chk.id, payments: [{ tender: 'card', amount_minor: chk.totals.total_minor, ref: 'ec t1' }], expected_version: chk.version }, O);
rc = await api.op('sales.receipt', { sale: paid.sale.id }, O);
t('a table receipt is signed and prints the start of the first order', rc.fiscal.status === 'signed' && rc.fiscal.first_order === String(orders[0].result.time_start), rc.fiscal);

// A voided check: its receipt transaction is cancelled.
chk = await api.op('checks.open', { outlet: de, mode: 'counter', lines: [{ item: cola, qty: 1 }] }, O);
await api.op('checks.void', { check: chk.id, expected_version: chk.version }, O);
rw = await api.op('test.fiscal-raw', { outlet: de }, O);
const voided = rw.tx.filter((x) => x.check === chk.id && x.kind === 'receipt')[0];
t('a voided check cancels its receipt transaction on the TSE', voided && voided.state === 'cancelled' && voided.revision === 2, voided);

// A refund: a receipt with negative amounts.
const rf = await api.op('sales.refund', { sale: sales[2].id, lines: [{ key: sales[2].lines[1].key, qty: 1 }], tender: 'card' }, O);
rw = await api.op('test.fiscal-raw', { outlet: de }, O);
const rtx = rw.tx.filter((x) => x.kind === 'refund').pop();
t('a refund is signed as a receipt with negative amounts', rtx && rtx.state === 'finished' && rtx.schema.standard_v1.receipt.amounts_per_vat_rate.every((x) => x.amount.startsWith('-')) && rtx.schema.standard_v1.receipt.amounts_per_payment_type[0].amount === '-4.50', rtx);
const rfv = (await api.op('sales.get', { sale: sales[2].id }, O)).refunds.filter((x) => x.kind !== 'reopen').pop();
t('the refund carries its signature', rfv && rfv.fiscal && rfv.fiscal.status === 'signed' && rfv.fiscal.tx_number !== '', rfv && rfv.fiscal);

// The TSE cannot be reached: the sale is kept, the failure recorded and shown, never a signature made up.
await mockPost('/_down', { prefix: '/fiskaly', on: true });
chk = await api.op('checks.open', { outlet: de, mode: 'counter', lines: [{ item: schnitzel, qty: 1 }] }, O);
paid = await api.op('checks.pay', { check: chk.id, payments: [{ tender: 'card', amount_minor: chk.totals.total_minor, ref: 'ec down' }], expected_version: chk.version }, O);
rc = await api.op('sales.receipt', { sale: paid.sale.id }, O);
t('TSE down: the sale is written and its receipt says the TSE failed (no signature, no number)', rc.fiscal.status === 'failed' && !rc.fiscal.signature && !rc.fiscal.tx_number && rc.fiscal.reason !== '' && rc.fiscal.failed_at !== '', rc.fiscal);
fs = await api.op('fiscal.status', { outlet: de }, O);
t('the outage is recorded: since when, the reason, how many', fs.outage_since !== '' && fs.outages.length === 1 && fs.outages[0].to === '' && fs.outages[0].count >= 2 && fs.failed >= 1, fs.outages);
let jr = await api.op('fiscal.journal', { outlet: de, state: 'failed' }, O);
t('the journal lists the failed transaction with the reason', jr.transactions.length >= 1 && jr.transactions.every((x) => x.state === 'failed' && x.error !== ''), jr.transactions);
await mockPost('/_down', { prefix: '/fiskaly', on: false });
await api.op('test.fiscal-cron', { which: 'minute_raw' }, O);
rc = await api.op('sales.receipt', { sale: paid.sale.id }, O);
t('the minute job waits for the next try time (it does not hammer a TSE that just failed)', rc.fiscal.status === 'failed', rc.fiscal);
const retried = await api.op('fiscal.retry', { outlet: de }, O);
rc = await api.op('sales.receipt', { sale: paid.sale.id }, O);
t('once the TSE answers, the sale is signed late with the device\'s own times and the failure kept', retried.done >= 1 && rc.fiscal.status === 'signed' && rc.fiscal.late === true && rc.fiscal.failed_at !== '' && rc.fiscal.signature.length > 40, rc.fiscal);
fs = await api.op('fiscal.status', { outlet: de }, O);
t('the outage is closed in the log', fs.outage_since === '' && fs.outages[0].to !== '' && fs.failed === 0, fs.outages);
const test = await api.op('fiscal.test', { outlet: de }, O);
t('the sandbox test signs a zero training transaction', test.ok === true && test.signature && test.signature.signature !== '', test);
r = await api.call('fiscal.test', { outlet: de }, A);
t('the agent cannot run the test', r.status >= 400 && r.status < 500, r.status);

/* ------------------------------------------------------ Malaysia MyInvois */

fs = await api.op('fiscal.status', { outlet: my }, O);
t('Malaysia: not required (under RM3m), MyInvois offered', fs.required === false && fs.kind === 'myinvois' && fs.choices.map((x) => x.code).join() === 'myinvois' && fs.blocked === false, fs);
const myCfg = { outlet: my, provider: 'myinvois', env: 'sandbox', client_id: 'my-client', client_secret: 'my-secret', tin: 'C1234567890', brn: '201901234567', sst: 'W10-1808-32000123', msic: '56101', activity: 'Restaurants', name: 'Demo Kitchen Sdn. Bhd.', phone: '+60312345678', email: 'accounts@demo.test', address1: '12 Jalan Telawi', city: 'Kuala Lumpur', postcode: '59100', state: '14' };
r = await api.call('fiscal.connect', Object.assign({}, myCfg, { brn: '999' }), P);
t('MyInvois: a TIN the tax office does not know with that registration is refused', r.status === 200 && r.body.connected === false && r.body.error.step === 'check_tin', r.body);
fs = await api.op('fiscal.connect', myCfg, P);
t('MyInvois connected (sandbox), the taxpayer checked', fs.connected === true && fs.env === 'sandbox' && fs.config.tin === 'C1234567890' && !JSON.stringify(fs).includes('my-secret'), fs);
const mySales = [];
for (const [qty, tender] of [[1, 'card'], [2, 'duitnow_qr'], [3, 'card'], [1, 'tng']]) {
  chk = await api.op('checks.open', { outlet: my, mode: 'counter', lines: [{ item: schnitzel, qty }, { item: cola, qty: 1 }] }, O);
  paid = await api.op('checks.pay', { check: chk.id, payments: [{ tender, amount_minor: chk.totals.total_minor + 0, ref: 'x' }], expected_version: chk.version }, O);
  mySales.push(await api.op('sales.receipt', { sale: paid.sale.id }, O));
}
t('a Malaysian receipt offers the e-invoice request (its QR path)', mySales[0].fiscal && mySales[0].fiscal.mode === 'einvoice' && mySales[0].fiscal.einvoice.path === '#/p/einvoice/' + mySales[0].token, mySales[0].fiscal);
chk = await api.op('checks.open', { outlet: my, mode: 'counter', lines: [{ item: banquet, qty: 1 }] }, O);
paid = await api.op('checks.pay', { check: chk.id, payments: [{ tender: 'card', amount_minor: chk.totals.total_minor, ref: 'big' }], expected_version: chk.version }, O);
const big = await api.op('sales.receipt', { sale: paid.sale.id }, O);
let el = await api.op('einvoices.list', { outlet: my }, O);
const own = el.documents.filter((d) => d.sale === big.id);
t('a single sale above RM10,000 gets its own e-invoice draft', own.length === 1 && own[0].kind === 'invoice' && own[0].reason === 'over_limit' && own[0].status === 'draft', el.documents);

// The buyer asks from the receipt QR.
let rq = await api.op('einvoices.request-get', { token: mySales[1].token }, { as: 'anon' });
t('the request page: open, the receipt and the outlet\'s locale', rq.state === 'open' && rq.receipt_no === mySales[1].receipt_no && rq.currency === 'MYR' && rq.locale !== '' && rq.states.length === 17 && rq.id_types.includes('NRIC'), rq);
const buyer = { token: mySales[1].token, name: 'Tan Wei Ming', tin: 'IG12345678901', id_type: 'NRIC', id_value: '880101-01-5555', phone: '+60123456789', email: 'wm@example.test', address: '8 Jalan Bukit', city: 'Petaling Jaya', postcode: '46000', state: '10' };
r = await api.call('einvoices.request', Object.assign({}, buyer, { tin: 'IG99999999999' }), { as: 'anon' });
t('a TIN the tax office does not know is refused on the page', r.status === 400 && r.body.code === 'tin_invalid' && r.body.data.param === 'tin', r.body);
r = await api.call('einvoices.request', Object.assign({}, buyer, { postcode: '4600' }), { as: 'anon' });
t('fields are checked (postcode)', r.status === 400 && r.body.data.param === 'postcode', r.body);
rq = await api.op('einvoices.request', buyer, { as: 'anon' });
t('the buyer\'s e-invoice is submitted and valid, with the validation link', rq.state === 'done' && rq.request.status === 'valid' && /^http:\/\/127\.0\.0\.1:\d+\/myinvois|preprod\.myinvois\.hasil\.gov\.my\/[A-Z0-9]+\/share\/[A-Z0-9]+$/.test(rq.request.link), rq);
const docs = await mockGet('/_docs');
const bdoc = docs.filter((d) => d.json.Invoice[0].AccountingCustomerParty[0].Party[0].PartyLegalEntity[0].RegistrationName[0]._ === 'Tan Wei Ming')[0];
t('the e-invoice names the buyer (TIN, NRIC) and the seller, with the sale\'s lines', bdoc && bdoc.json.Invoice[0].AccountingCustomerParty[0].Party[0].PartyIdentification.some((x) => x.ID[0]._ === '880101015555' && x.ID[0].schemeID === 'NRIC') && bdoc.json.Invoice[0].InvoiceLine.length === 2 && bdoc.json.Invoice[0].InvoiceTypeCode[0]._ === '01', bdoc && bdoc.json.Invoice[0]);
rq = await api.op('einvoices.request-get', { token: mySales[1].token }, { as: 'anon' });
t('asking again shows the same e-invoice (done)', rq.state === 'done' && rq.request.status === 'valid' && rq.request.link !== '', rq);
const rcpt = await api.op('sales.receipt', { sale: mySales[1].id }, O);
t('the receipt now shows the buyer\'s e-invoice link', rcpt.fiscal.einvoice.status === 'valid' && rcpt.fiscal.einvoice.link !== '', rcpt.fiscal);

// The month's consolidated draft.
const month = mySales[0].day.slice(0, 7);
el = await api.op('einvoices.list', { outlet: my, month }, O);
const m0 = el.months.filter((m) => m.month === month)[0];
const expect = mySales.filter((x, i) => i !== 1).reduce((a, x) => a + x.total_minor + x.rounding_minor, 0);
t('the consolidated draft holds the month\'s sales less the requested one and the one above RM10,000', m0 && m0.plan.receipts === 3 && m0.plan.totals.payable_minor === expect && m0.plan.excluded === 2 && m0.plan.excluded_list.map((x) => x.why).sort().join() === 'over_limit,own', m0 && m0.plan);
const taxExpect = mySales.filter((x, i) => i !== 1).reduce((a, x) => a + x.tax_minor, 0);
t('its tax and excluding-tax totals match the sales', m0.plan.totals.tax_minor === taxExpect && m0.plan.totals.excl_minor + m0.plan.totals.tax_minor === m0.plan.totals.incl_minor, m0.plan.totals);
const prep = await api.op('einvoices.prepare', { outlet: my, month }, A);
t('the agent may build the month\'s draft (nothing submitted)', prep.document && prep.document.status === 'draft' && prep.receipts === 3, prep);
r = await api.call('einvoices.submit', { einvoice: prep.document.id }, A);
t('the agent cannot submit', r.status >= 400 && r.status < 500, r.status);
const subm = await api.op('einvoices.submit', { einvoice: prep.document.id }, P);
t('a person submits the consolidated e-invoice (PIN): valid', subm.status === 'valid' && subm.uuid !== '' && subm.link !== '', subm);
const cdoc = (await mockGet('/_docs')).filter((d) => d.code === subm.code)[0];
t('the consolidated document: General Public, EI00000000010, classification 004, receipt ranges, the month as period', cdoc && cdoc.json.Invoice[0].AccountingCustomerParty[0].Party[0].PartyIdentification[0].ID[0]._ === 'EI00000000010' && cdoc.json.Invoice[0].InvoiceLine.every((l) => l.Item[0].CommodityClassification[0].ItemClassificationCode[0]._ === '004') && /^Receipts? /.test(cdoc.json.Invoice[0].InvoiceLine[0].Item[0].Description[0]._) && cdoc.json.Invoice[0].InvoicePeriod[0].Description[0]._ === 'Monthly' && Math.round(cdoc.json.Invoice[0].LegalMonetaryTotal[0].PayableAmount[0]._ * 100) === expect, cdoc && cdoc.json.Invoice[0].InvoiceLine.map((l) => l.Item[0].Description[0]._));
rq = await api.call('einvoices.request', Object.assign({}, buyer, { token: mySales[0].token }), { as: 'anon' });
t('a sale already in a submitted consolidated e-invoice cannot be asked for', rq.status === 409 && rq.body.code === 'request_consolidated', rq.body);

// The sale above the limit: a person submits its own e-invoice.
const bigDoc = (await api.op('einvoices.list', { outlet: my, month }, O)).documents.filter((d) => d.sale === big.id)[0];
const bigSub = await api.op('einvoices.submit', { einvoice: bigDoc.id }, P);
t('the sale above RM10,000 is submitted on its own (General Public buyer)', bigSub.status === 'valid' && bigSub.buyer === null, bigSub);

// Refunds: after 72 hours a refund note; in full within 72 hours, cancelling is offered.
const reqDoc = (await api.op('einvoices.list', { outlet: my, month }, O)).documents.filter((d) => d.sale === mySales[1].id)[0];
await api.op('test.einvoice-age', { einvoice: reqDoc.id, hours: 80 }, O);
await api.op('sales.refund', { sale: mySales[1].id, lines: [{ key: mySales[1].lines[1].key, qty: 1 }], tender: 'card' }, O);
el = await api.op('einvoices.list', { outlet: my, month }, O);
const note = el.documents.filter((d) => d.kind === 'refund_note' && d.sale === mySales[1].id)[0];
t('a refund 80 hours after validation makes a refund note draft referencing the e-invoice', note && note.status === 'draft' && note.original === reqDoc.id && note.totals.payable_minor === 689 && note.totals.tax_minor === 39 && note.buyer && note.buyer.name === 'Tan Wei Ming', note);
r = await api.call('einvoices.cancel', { einvoice: reqDoc.id, reason: 'Refund' }, P);
t('cancelling after 72 hours is refused (issue a note)', r.status === 409 && r.body.code === 'cancel_window_over', r.body);
const noteSub = await api.op('einvoices.submit', { einvoice: note.id }, P);
const ndoc = (await mockGet('/_docs')).filter((d) => d.code === noteSub.code)[0];
t('the refund note is submitted: type 04, the original\'s UUID, valid', noteSub.status === 'valid' && ndoc && ndoc.json.Invoice[0].InvoiceTypeCode[0]._ === '04' && ndoc.json.Invoice[0].BillingReference[0].InvoiceDocumentReference[0].UUID[0]._ === reqDoc.uuid, ndoc && ndoc.json.Invoice[0].BillingReference);
await api.op('sales.refund', { sale: big.id, full: true, tender: 'card' }, O);
el = await api.op('einvoices.list', { outlet: my, month }, O);
const bigAfter = el.documents.filter((d) => d.id === bigSub.id)[0];
t('a full refund within 72 hours offers to cancel the sale\'s own e-invoice (no note)', bigAfter && bigAfter.cancel_suggested === true && bigAfter.can_cancel === true && el.documents.filter((d) => d.kind === 'refund_note' && d.sale === big.id).length === 0, bigAfter);
r = await api.call('einvoices.cancel', { einvoice: bigSub.id, reason: 'Refunded in full' }, A);
t('the agent cannot cancel', r.status >= 400 && r.status < 500, r.status);
const canc = await api.op('einvoices.cancel', { einvoice: bigSub.id, reason: 'Refunded in full' }, P);
t('a person cancels it within 72 hours (PIN)', canc.status === 'cancelled' && canc.cancel_reason === 'Refunded in full', canc);
const g = await api.op('einvoices.get', { einvoice: reqDoc.id }, A);
t('the agent reads e-invoices with the buyer\'s id masked', g.buyer && g.buyer.id_value !== '880101015555' && g.buyer.id_value.endsWith('5555'), g.buyer);

// The cut-off: a sale of August cannot be asked for in November.
await api.op('test.sale-day', { sale: mySales[3].id, day: '2026-08-15' }, O);
rq = await api.op('einvoices.request-get', { token: mySales[3].token }, { as: 'anon' });
t('past the cut-off (3rd of the next month) the request is closed', rq.state === 'cutoff' && rq.cutoff === '2026-09-03', rq);

// The reminder: last month's draft is built after the cut-off and the administrators are told.
await api.op('test.sale-day', { sale: mySales[2].id, day: '2026-10-20' }, O);
await api.op('test.fiscal-cron', { which: 'daily' }, O);
el = await api.op('einvoices.list', { outlet: my, month: '2026-10' }, O);
const oct = el.months.filter((m) => m.month === '2026-10')[0];
const notes = await api.op('notifications.list', {}, O);
const nl = (notes.notifications || notes.items || notes).filter((n) => n.kind === 'einvoice_due');
t('after the cut-off the month\'s draft is built and the administrators are told it is due (plain code)', oct.document && oct.document.status === 'draft' && oct.document.due === '2026-11-07' && nl.length === 1 && /2026-10/.test(nl[0].title), { oct: oct.document, nl });
await api.op('test.fiscal-cron', { which: 'daily' }, O);
const nl2 = ((await api.op('notifications.list', {}, O)).notifications || []).filter((n) => n.kind === 'einvoice_due');
t('no second reminder the same day', nl2.length === 1, nl2.length);

/* ----------------------------------------------------- month close review */

const before = (await tasks()).filter((x) => JSON.stringify(x).indexOf('month_close_review') >= 0).length;
const pa = await api.op('fiscal.period-ask', { outlet: my, month: '2026-10' }, O);
t('Review month close asks your AI agent', pa.asked === true && pa.id !== '' && pa.facts.einvoices && pa.facts.einvoices.due === '2026-11-07', pa);
const pb = await api.op('fiscal.period-ask', { outlet: my, month: '2026-10' }, O);
t('a second click fires nothing (the ask is open)', pb.asked === false && pb.already === true, pb);
await sleep(300);
const mt = (await tasks()).filter((x) => JSON.stringify(x).indexOf('month_close_review') >= 0);
const after = mt.length;
t('month_close_review fired once for the period, its id in the payload', after - before === 1 && mt[0].request.payload.period_id === pa.id && mt[0].request.payload.outlet === my, { before, after });
r = await api.call('fiscal.period-ask', { outlet: my, month: '2026-10' }, A);
t('the agent cannot fire its own review', r.status >= 400 && r.status < 500, r.status);
const pd = await api.op('fiscal.period', { period: pa.id }, A);
t('the agent reads the month close facts', pd.facts.sales.count >= 1 && pd.facts.einvoices.consolidated && pd.facts.einvoices.consolidated.status === 'draft', pd.facts);
const sv = await api.op('fiscal.period-save', { period: pa.id, items: JSON.stringify([{ area: 'consolidation', state: 'todo', text: 'Submit the consolidated e-invoice of 2026-10 by 2026-11-07' }, { area: 'tips', state: 'done', text: 'No tip runs waiting' }]), summary: 'One thing to do.', full: true }, A);
const pv = await api.op('fiscal.period', { period: pa.id }, O);
t('the agent delivers the checklist; the ask closes with its line; nothing is filed', sv.status === 'reviewed' && pv.checklist.length === 2 && pv.ask && pv.ask.outcome === 'done' && /2 checks, 1 open/.test(pv.ask.result) && /Nothing was filed/.test(pv.ask.result), pv.ask);
r = await api.call('fiscal.period-ask', { outlet: my, month: '2026-10' }, O);
t('a reviewed month is not asked again', r.status === 409 && r.body.code === 'already_reviewed', r.body);
const oct2 = (await api.op('einvoices.list', { outlet: my, month: '2026-10' }, O)).months.filter((m) => m.month === '2026-10')[0];
t('the review submitted nothing', oct2.document.status === 'draft', oct2.document.status);

/* ------------------------------------------------------------ disconnect */

fs = await api.op('fiscal.disconnect', { outlet: de }, P);
t('disconnecting the TSE blocks the German outlet again and forgets the credentials', fs.provider === 'none' && fs.blocked === true && fs.has_credentials === false, fs);
r = await api.call('checks.open', { outlet: de, mode: 'counter', lines: [{ item: cola, qty: 1 }] }, O);
t('and no check opens there', r.status === 409 && r.body.code === 'fiscal_blocked', r.body);
await sweep('after the flows, owner', 'owner', my);
await sweep('after the flows, agent', 'agent', de);

const failed = results.filter((x) => !x.ok);
console.log('\n' + (results.length - failed.length) + '/' + results.length + ' passed');
process.exit(failed.length > 0 ? 1 : 0);
