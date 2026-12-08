/// <reference path="../pb_data/types.d.ts" />
/**
 * The fiscal operations (cat_fiscal_core.js): an outlet's fiscal state, the
 * provider's connection (credentials sealed, never answered), the record
 * that a certified till is used alongside, a sandbox test, retries, the
 * signing journal, and the month close (fiscal_periods, the
 * month_close_review job).
 */

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}
function F() {
  return L('lib_fiscal');
}

const PROVIDER_NAMES = { fiskaly: 'fiskaly SIGN DE (cloud TSE)', myinvois: 'MyInvois (LHDN)' };
const AREAS = ['consolidation', 'einvoices', 'fiscal', 'tips', 'payroll', 'counts', 'variance', 'cash', 'days', 'other'];

/* -------------------------------------------------------------- state */

function choicesOf(app, outlet, req) {
  const list = F().providersFor(req.kind);
  const country = outlet.getString('country');
  for (const k of Object.keys(F().PROVIDERS)) {
    const pr = F().PROVIDERS[k];
    if (k !== 'none' && list.indexOf(k) < 0 && Array.isArray(pr.countries) && pr.countries.indexOf(country) >= 0) list.push(k);
  }
  return list.map((k) => ({ code: k, name: PROVIDER_NAMES[k] || k, kind: F().PROVIDERS[k].kind }));
}

function publicConfig(provider, cfg) {
  if (provider === 'fiskaly') return { tss_id: cfg.tss_id || '', client_id: cfg.client_id || '', tss_serial: cfg.tss_serial || '', client_serial: cfg.client_serial || '', tss_state: cfg.tss_state || '', bsi_certification_id: cfg.bsi_certification_id || '', env: cfg.env || '' };
  if (provider === 'myinvois') {
    const out = {};
    for (const k of ['tin', 'brn', 'sst', 'ttx', 'msic', 'activity', 'name', 'phone', 'email', 'address1', 'address2', 'city', 'postcode', 'state', 'cutoff_day', 'delivery', 'tax_type', 'intermediary']) out[k] = cfg[k] === undefined ? '' : cfg[k];
    return out;
  }
  return {};
}

/** An outlet's fiscal state for screens (no credential ever). */
function stateOf(app, outlet) {
  const util = u();
  const d = F().decide(app, outlet.id);
  const rec = d.rec;
  const provider = rec !== null ? rec.getString('provider') : 'none';
  const cfg = rec !== null ? util.jsonOf(rec, 'config', {}) || {} : {};
  const counts = rec !== null ? util.rows(app, "SELECT state, COUNT(*) AS n FROM fiscal_tx WHERE outlet = {:o} AND state IN ('failed', 'start_due', 'order_due', 'finish_due', 'cancel_due') GROUP BY state", { state: '', n: 0 }, { o: outlet.id }) : [];
  const failed = counts.filter((x) => x.state === 'failed').reduce((a, x) => a + x.n, 0);
  const pending = counts.filter((x) => x.state !== 'failed').reduce((a, x) => a + x.n, 0);
  const secrets = rec !== null ? F().secretsOf(rec) : {};
  return {
    outlet: { id: outlet.id, name: outlet.getString('name'), country: outlet.getString('country'), code: outlet.getString('code'), currency: outlet.getString('currency') },
    required: d.req.required,
    kind: d.req.kind,
    pack: d.req.pack,
    reason: d.req.reason,
    sources: d.req.sources,
    country_hint: !d.req.required && d.req.pack === '' ? countryHint(outlet) : null,
    choices: choicesOf(app, outlet, d.req),
    blocked: d.blocked,
    provider: provider,
    status: rec !== null ? rec.getString('status') : 'off',
    env: rec !== null ? rec.getString('env') : '',
    config: publicConfig(provider, cfg),
    has_credentials: Object.keys(secrets).length > 0,
    connected_at: rec !== null ? rec.getString('connected_at') : '',
    connected_by: rec !== null ? rec.getString('connected_by') : '',
    external: d.external,
    external_note: rec !== null ? rec.getString('external_note') : '',
    external_by: rec !== null ? rec.getString('external_by') : '',
    external_at: rec !== null ? rec.getString('external_at') : '',
    last_ok_at: rec !== null ? rec.getString('last_ok_at') : '',
    last_error: rec !== null ? rec.getString('last_error') : '',
    last_error_at: rec !== null ? rec.getString('last_error_at') : '',
    last_step: rec !== null ? rec.getString('last_step') : '',
    last_signature: rec !== null ? util.jsonOf(rec, 'last_signature', {}) || {} : {},
    outage_since: rec !== null ? rec.getString('outage_since') : '',
    outages: rec !== null ? (util.jsonOf(rec, 'outages', []) || []).slice(0, 20) : [],
    failed: failed,
    pending: pending,
  };
}

/** The country data's fiscal note when no pack covers the outlet (not verified: shown, never enforced). */
function countryHint(outlet) {
  const f = u().jsonOf(outlet, 'fiscal', {}) || {};
  return f.required === true ? { kind: String(f.kind || ''), note_code: String(f.note_code || '') } : null;
}

/** fiscal.status: the outlet's fiscal duty and provider. */
function statusOp(ctx, p) {
  const outlet = L('lib_outlets').outletOf(ctx, p);
  return stateOf(ctx.app, outlet);
}

/* ------------------------------------------------------------ connect */

function myinvoisConfig(p, prev) {
  const util = u();
  const cfg = Object.assign({}, prev || {});
  const take = (name, max, re, required) => {
    if (!util.has(p, name)) {
      if (required && (cfg[name] === undefined || cfg[name] === '')) throw util.fail(400, name + ' is required.', 'missing_param', { param: name });
      return;
    }
    const v = util.squash(util.str(p, name, ''));
    if (v.length > max) throw util.fail(400, name + ' is too long.', 'invalid_param', { param: name });
    if (v !== '' && re && !re.test(v)) throw util.fail(400, name + ' is not valid.', 'invalid_param', { param: name });
    if (v === '' && required) throw util.fail(400, name + ' is required.', 'missing_param', { param: name });
    cfg[name] = v;
  };
  take('tin', 20, /^[A-Z]{1,2}[0-9]{6,14}$/, true);
  take('brn', 30, /^[A-Za-z0-9-]{3,30}$/, true);
  take('sst', 35, null, false);
  take('ttx', 35, null, false);
  take('msic', 5, /^[0-9]{5}$/, true);
  take('activity', 300, null, true);
  take('name', 300, null, true);
  take('phone', 20, /^\+?[0-9 ]{7,20}$/, true);
  take('email', 320, /^[^\s@]+@[^\s@]+\.[^\s@]+$/, false);
  take('address1', 150, null, true);
  take('address2', 150, null, false);
  take('city', 50, null, true);
  take('postcode', 10, /^[0-9]{5}$/, true);
  if (util.has(p, 'state')) cfg.state = util.oneOf(p, 'state', L('lib_fiscal_myinvois').RULES.states.map((x) => x.code), '');
  if (!cfg.state) throw util.fail(400, 'state is required.', 'missing_param', { param: 'state' });
  if (util.has(p, 'cutoff_day')) cfg.cutoff_day = util.int(p, 'cutoff_day', 3, 1, 6);
  if (!cfg.cutoff_day) cfg.cutoff_day = 3;
  if (util.has(p, 'delivery')) cfg.delivery = util.oneOf(p, 'delivery', ['include', 'exclude'], 'include');
  if (!cfg.delivery) cfg.delivery = 'include';
  if (util.has(p, 'tax_type')) cfg.tax_type = util.oneOf(p, 'tax_type', ['02', '01', '06', 'E'], '02');
  if (!cfg.tax_type) cfg.tax_type = '02';
  if (util.has(p, 'intermediary')) cfg.intermediary = util.bool(p, 'intermediary', false);
  if (cfg.tin) cfg.tin = String(cfg.tin).toUpperCase();
  return cfg;
}

/**
 * fiscal.connect (people, PIN): connect the outlet's provider with its
 * credentials. fiskaly: a new TSS with this outlet's client (or an existing
 * TSS and client by id); MyInvois: the taxpayer's details and API client,
 * checked by signing in and confirming the taxpayer's own TIN.
 */
function connectOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const req = F().requirement(app, outlet.id);
  const provider = util.oneOf(p, 'provider', ['fiskaly', 'myinvois'], '');
  if (provider === '') throw util.fail(400, 'provider is required (fiskaly or myinvois).', 'missing_param', { param: 'provider' });
  if (choicesOf(app, outlet, req).filter((x) => x.code === provider).length === 0) throw util.fail(409, PROVIDER_NAMES[provider] + ' does not serve an outlet in ' + outlet.getString('country') + '.', 'provider_not_here', { param: 'provider' });
  const rec = F().ensureRow(app, outlet.id);
  const prev = rec.getString('provider') === provider ? F().secretsOf(rec) : {};
  const prevCfg = rec.getString('provider') === provider ? util.jsonOf(rec, 'config', {}) || {} : {};
  let result;
  let secrets;
  let cfg;
  let env;
  if (provider === 'fiskaly') {
    secrets = { api_key: util.str(p, 'api_key', '') || prev.api_key || '', api_secret: util.str(p, 'api_secret', '') || prev.api_secret || '' };
    if (secrets.api_key === '') throw util.fail(400, 'api_key is required.', 'missing_param', { param: 'api_key' });
    if (secrets.api_secret === '') throw util.fail(400, 'api_secret is required.', 'missing_param', { param: 'api_secret' });
    const tss = util.str(p, 'tss_id', '');
    const client = util.str(p, 'tse_client_id', '');
    if ((tss === '') !== (client === '')) throw util.fail(400, 'Give both tss_id and tse_client_id to use a TSS set up in fiskaly, or neither for a new one.', 'invalid_param', { param: tss === '' ? 'tss_id' : 'tse_client_id' });
    result = tss !== '' ? L('lib_fiscal_fiskaly').useExisting(app, secrets, tss, client) : L('lib_fiscal_fiskaly').setup(app, secrets, 'RestaurantOS-' + (outlet.getString('code') || outlet.id).replace(/[^A-Za-z0-9]/g, ''));
    if (result.ok) {
      secrets = Object.assign({}, secrets, result.secrets);
      cfg = result.config;
      env = cfg.env === 'LIVE' ? 'live' : 'test';
    } else if (result.partial) {
      secrets = Object.assign({}, secrets, { admin_puk: result.partial.admin_puk || '', admin_pin: result.partial.admin_pin || '' });
      cfg = Object.assign({}, prevCfg, { tss_id: result.partial.tss_id || '' });
    }
  } else {
    secrets = { client_id: util.str(p, 'client_id', '') || prev.client_id || '', client_secret: util.str(p, 'client_secret', '') || prev.client_secret || '' };
    if (secrets.client_id === '') throw util.fail(400, 'client_id is required.', 'missing_param', { param: 'client_id' });
    if (secrets.client_secret === '') throw util.fail(400, 'client_secret is required.', 'missing_param', { param: 'client_secret' });
    cfg = myinvoisConfig(p, prevCfg);
    env = util.oneOf(p, 'env', ['sandbox', 'production'], rec.getString('env') === 'production' ? 'production' : 'sandbox');
    const M = L('lib_fiscal_myinvois');
    const t = M.token(app, env, secrets, cfg, true);
    if (t.error) result = { ok: false, step: 'sign_in', error: t.error };
    else {
      const v = M.validateTin(app, env, secrets, cfg, cfg.tin, 'BRN', cfg.brn);
      result = !v.ok ? { ok: false, step: 'check_tin', error: v.error } : !v.valid ? { ok: false, step: 'check_tin', error: 'The tax office does not know TIN ' + cfg.tin + ' with registration ' + cfg.brn + '.' } : { ok: true };
    }
  }
  F().setSecrets(rec, secrets);
  rec.set('provider', provider);
  if (cfg) rec.set('config', cfg);
  if (env) rec.set('env', env);
  rec.set('last_step', result.ok ? '' : util.clip(result.step || '', 60));
  if (result.ok) {
    rec.set('status', 'connected');
    rec.set('connected_by', util.clip(ctx.name || '', 120));
    rec.set('connected_at', util.nowIso());
    rec.set('last_ok_at', util.nowIso());
    rec.set('last_error', '');
    // A real provider replaces the record of a till alongside.
    rec.set('external', false);
  } else {
    rec.set('status', 'failed');
    rec.set('last_error', util.clip(result.error || 'The provider refused.', 600));
    rec.set('last_error_at', util.nowIso());
  }
  app.save(rec);
  L('lib_audit').note(ctx, { collection: 'fiscal_outlets', record: rec.id, outlet: outlet.id, summary: (result.ok ? 'Connected ' : 'Could not connect ') + PROVIDER_NAMES[provider] + ' for ' + outlet.getString('name') + (result.ok ? '' : ' (' + (result.step || '') + ')') });
  const out = stateOf(app, outlet);
  out.connected = result.ok === true;
  if (!result.ok) out.error = { step: result.step || '', message: result.error || '' };
  return out;
}

/** fiscal.settings (people, PIN): an e-invoice outlet's taxpayer details and rules (cut-off day, delivery orders, tax type). */
function settingsOp(ctx, p) {
  const util = u();
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const rec = F().rowOf(ctx.app, outlet.id);
  if (rec === null || rec.getString('provider') !== 'myinvois') throw util.fail(409, 'Connect MyInvois first.', 'not_connected');
  const cfg = myinvoisConfig(p, util.jsonOf(rec, 'config', {}) || {});
  rec.set('config', cfg);
  ctx.app.save(rec);
  L('lib_audit').note(ctx, { collection: 'fiscal_outlets', record: rec.id, outlet: outlet.id, summary: 'Changed the e-invoice settings of ' + outlet.getString('name') });
  return stateOf(ctx.app, outlet);
}

/** fiscal.disconnect (people, PIN): forget the provider and its credentials. A required outlet is blocked again. */
function disconnectOp(ctx, p) {
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const rec = F().rowOf(ctx.app, outlet.id);
  if (rec === null || rec.getString('provider') === 'none') return stateOf(ctx.app, outlet);
  const was = rec.getString('provider');
  rec.set('provider', 'none');
  rec.set('status', 'off');
  F().setSecrets(rec, {});
  ctx.app.save(rec);
  L('lib_audit').note(ctx, { collection: 'fiscal_outlets', record: rec.id, outlet: outlet.id, summary: 'Disconnected ' + (PROVIDER_NAMES[was] || was) + ' from ' + outlet.getString('name') });
  return stateOf(ctx.app, outlet);
}

/**
 * fiscal.external (people, PIN): record that a certified till is used
 * alongside (on), or take that back (off). With it this app keeps
 * non-fiscal records and its receipts say "Not a fiscal receipt".
 */
function externalOp(ctx, p) {
  const util = u();
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const on = util.bool(p, 'on', true);
  const rec = F().ensureRow(ctx.app, outlet.id);
  rec.set('external', on);
  rec.set('external_note', on ? util.text(p, 'note', 300, '') : '');
  rec.set('external_by', on ? util.clip(ctx.name || '', 120) : '');
  rec.set('external_at', on ? util.nowIso() : '');
  ctx.app.save(rec);
  L('lib_audit').note(ctx, { collection: 'fiscal_outlets', record: rec.id, outlet: outlet.id, summary: on ? 'Recorded that a certified till is used alongside at ' + outlet.getString('name') + ': this app keeps non-fiscal records' : 'Took back the certified till alongside at ' + outlet.getString('name') });
  return stateOf(ctx.app, outlet);
}

/** fiscal.test: try the connection now. A TSE signs a training transaction of zero; MyInvois signs in and checks the taxpayer's TIN. */
function testOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const rec = F().rowOf(app, outlet.id);
  if (rec === null || rec.getString('status') !== 'connected') throw util.fail(409, 'Connect a provider first.', 'not_connected');
  const provider = rec.getString('provider');
  let out;
  if (provider === 'fiskaly') {
    const t = F().newTx(app, outlet.id, 'test', { state: 'finish_due', training: true, receipt_type: 'TRAINING', schema: { standard_v1: { receipt: { receipt_type: 'TRAINING', amounts_per_vat_rate: [{ vat_rate: 'NULL', amount: '0.00' }], amounts_per_payment_type: [{ payment_type: 'CASH', amount: '0.00', currency_code: outlet.getString('currency') || 'EUR' }] } } } });
    const after = app.findRecordById('fiscal_tx', t.id);
    const ok = after.getString('state') === 'finished';
    out = { ok: ok, provider: provider, signature: ok ? L('lib_fiscal_fiskaly').printable(util.jsonOf(after, 'result', {})) : null, error: ok ? '' : after.getString('error') };
  } else {
    const c = F().connection(rec);
    const M = L('lib_fiscal_myinvois');
    const tk = M.token(app, c.env, c.secrets, c.config, true);
    const v = tk.error ? { ok: false, error: tk.error } : M.validateTin(app, c.env, c.secrets, c.config, c.config.tin, 'BRN', c.config.brn);
    out = { ok: v.ok === true && v.valid !== false, provider: provider, env: c.env, error: v.ok && v.valid === false ? 'The tax office does not know the taxpayer TIN with this registration.' : v.error || '' };
    rec.set(out.ok ? 'last_ok_at' : 'last_error_at', util.nowIso());
    if (!out.ok) rec.set('last_error', util.clip(out.error, 600));
    app.save(rec);
  }
  L('lib_audit').note(ctx, { collection: 'fiscal_outlets', record: rec.id, outlet: outlet.id, summary: 'Tested ' + (PROVIDER_NAMES[provider] || provider) + ': ' + (out.ok ? 'working' : out.error) });
  out.state = stateOf(app, outlet);
  return out;
}

/** fiscal.retry: sign now what failed (a TSE that answers again signs late, with its own times). */
function retryOp(ctx, p) {
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const r = F().retryOutlet(ctx.app, outlet.id);
  L('lib_audit').note(ctx, { collection: 'fiscal_tx', record: '', outlet: outlet.id, summary: 'Retried ' + r.tried + ' fiscal transactions (' + r.done + ' done)' });
  return Object.assign(r, { state: stateOf(ctx.app, outlet) });
}

/** fiscal.journal: the outlet's recent transactions on its signing device. */
function journalOp(ctx, p) {
  const util = u();
  const outlet = L('lib_outlets').pick(ctx, util.str(p, 'outlet', ''));
  if (outlet === null) return { transactions: [] };
  const where = ['outlet = {:o}'];
  const bind = { o: outlet.id };
  const state = util.oneOf(p, 'state', ['failed', 'finished', 'active', 'cancelled'], '');
  if (state !== '') {
    where.push('state = {:s}');
    bind.s = state;
  }
  const pg = util.page(p, 40, 200);
  const list = util.findMany(ctx.app, 'fiscal_tx', where.join(' && '), '-created', pg.limit + pg.offset, bind).slice(pg.offset);
  const nos = {};
  return {
    transactions: list.map((t) => {
      const r = util.jsonOf(t, 'result', {}) || {};
      const sid = t.getString('sale');
      if (sid !== '' && nos[sid] === undefined) {
        const s = util.byId(ctx.app, 'sales', sid);
        nos[sid] = s !== null ? s.getString('receipt_no') : '';
      }
      return {
        id: t.id,
        kind: t.getString('kind'),
        state: t.getString('state'),
        receipt_type: t.getString('receipt_type'),
        check: t.getString('check'),
        sale: sid,
        receipt_no: sid !== '' ? nos[sid] : '',
        refund: t.getString('refund'),
        number: r.number === undefined ? '' : String(r.number),
        counter: r.signature && r.signature.counter ? String(r.signature.counter) : '',
        time_start: r.time_start === undefined ? '' : String(r.time_start),
        time_end: r.time_end === undefined ? '' : String(r.time_end),
        training: t.getBool('training'),
        late: t.getBool('late'),
        error: t.getString('error'),
        tries: t.getInt('tries'),
        created: t.getString('created'),
      };
    }),
  };
}

/* -------------------------------------------------------- month close */

function monthRange(month) {
  return { from: month + '-01', to: u().monthEnd(month + '-01') };
}

/** What the app can tell about a month without your AI agent (plain code). */
function periodFacts(app, outletId, month) {
  const util = u();
  const r = monthRange(month);
  const b = { o: outletId, a: r.from, z: r.to };
  const sales = util.one(app, 'SELECT COUNT(*) AS n, CAST(COALESCE(SUM(total_minor + rounding_minor), 0) AS INTEGER) AS total, CAST(COALESCE(SUM(refunded_minor), 0) AS INTEGER) AS refunded, CAST(COALESCE(SUM(tips_minor), 0) AS INTEGER) AS tips FROM sales WHERE outlet = {:o} AND training = 0 AND day >= {:a} AND day <= {:z}', { n: 0, total: 0, refunded: 0, tips: 0 }, b) || { n: 0, total: 0, refunded: 0, tips: 0 };
  const days = util.rows(app, 'SELECT day, status FROM days WHERE outlet = {:o} AND day >= {:a} AND day <= {:z} ORDER BY day', { day: '', status: '' }, b);
  const ex = util.rows(app, 'SELECT kind, COUNT(*) AS n, CAST(COALESCE(SUM(amount_minor), 0) AS INTEGER) AS amount FROM exceptions WHERE outlet = {:o} AND day >= {:a} AND day <= {:z} GROUP BY kind', { kind: '', n: 0, amount: 0 }, b);
  const fiscalRow = F().rowOf(app, outletId);
  const provider = fiscalRow !== null && fiscalRow.getString('status') === 'connected' ? fiscalRow.getString('provider') : 'none';
  const out = {
    month: month,
    from: r.from,
    to: r.to,
    sales: { count: sales.n, total_minor: sales.total, refunded_minor: sales.refunded, tips_minor: sales.tips },
    days: { traded: days.length, open: days.filter((d) => d.status !== 'closed').map((d) => d.day) },
    exceptions: ex.map((x) => ({ kind: x.kind, count: x.n, amount_minor: x.amount })),
    provider: provider,
    external: fiscalRow !== null && fiscalRow.getBool('external'),
  };
  if (provider === 'fiskaly') {
    const st = util.rows(app, "SELECT t.state AS state, COUNT(*) AS n FROM fiscal_tx t JOIN sales s ON s.id = t.sale WHERE t.outlet = {:o} AND s.day >= {:a} AND s.day <= {:z} GROUP BY t.state", { state: '', n: 0 }, b);
    const outages = (util.jsonOf(fiscalRow, 'outages', []) || []).filter((o) => String(o.from || '').slice(0, 7) <= month && (o.to === '' || String(o.to).slice(0, 7) >= month));
    out.tse = { signed: st.filter((x) => x.state === 'finished').reduce((a, x) => a + x.n, 0), unsigned: st.filter((x) => x.state !== 'finished' && x.state !== 'cancelled').reduce((a, x) => a + x.n, 0), outages: outages.length };
  }
  if (provider === 'myinvois') out.einvoices = L('lib_einvoices').monthFacts(app, outletId, month);
  return out;
}

function periodView(app, rec, facts) {
  const util = u();
  return {
    id: rec !== null ? rec.id : '',
    outlet: facts.outlet,
    month: facts.month,
    status: rec !== null ? rec.getString('status') : 'open',
    facts: facts,
    checklist: rec !== null ? util.jsonOf(rec, 'checklist', []) || [] : [],
    summary: rec !== null ? rec.getString('summary') : '',
    reviewed_at: rec !== null ? rec.getString('reviewed_at') : '',
    reviewed_by: rec !== null ? rec.getString('reviewed_by') : '',
    ask: rec !== null ? L('lib_agent').view(rec, 'month_close_review') : null,
  };
}

function periodRef(ctx, p) {
  const util = u();
  const id = util.str(p, 'period', '');
  if (id !== '') {
    const rec = util.byId(ctx.app, 'fiscal_periods', id);
    if (rec === null) throw util.fail(404, 'No such month close. Run fiscal.periods.', 'not_found', { param: 'period' });
    L('lib_outlets').mustSee(ctx, rec.getString('outlet'));
    return { rec: rec, outlet: ctx.app.findRecordById('outlets', rec.getString('outlet')), month: rec.getString('month') };
  }
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const today = L('lib_outlets').localTime(ctx.app, outlet.id).day;
  const month = util.str(p, 'month', '') || util.addMonths(today.slice(0, 7) + '-01', -1).slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(month)) throw util.fail(400, 'month is YYYY-MM.', 'invalid_param', { param: 'month' });
  return { rec: util.findOne(ctx.app, 'fiscal_periods', 'outlet = {:o} && month = {:m}', { o: outlet.id, m: month }), outlet: outlet, month: month };
}

/** fiscal.period: a month close: the facts the app works out, your AI agent's checklist, the ask. */
function periodOp(ctx, p) {
  const r = periodRef(ctx, p);
  const facts = periodFacts(ctx.app, r.outlet.id, r.month);
  facts.outlet = r.outlet.id;
  facts.currency = r.outlet.getString('currency');
  return periodView(ctx.app, r.rec, facts);
}

/** fiscal.periods: an outlet's month closes, newest first. */
function periodsOp(ctx, p) {
  const util = u();
  const outlet = L('lib_outlets').pick(ctx, util.str(p, 'outlet', ''));
  if (outlet === null) return { periods: [] };
  return {
    periods: util.findMany(ctx.app, 'fiscal_periods', 'outlet = {:o}', '-month', 24, { o: outlet.id }).map((r) => ({ id: r.id, month: r.getString('month'), status: r.getString('status'), items: (util.jsonOf(r, 'checklist', []) || []).length, reviewed_at: r.getString('reviewed_at'), ask: L('lib_agent').view(r, 'month_close_review') })),
  };
}

/** fiscal.period-ask (people): ask your AI agent to review a month close (once per month). */
function periodAskOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const r = periodRef(ctx, p);
  let rec = r.rec;
  if (rec !== null && rec.getString('status') === 'reviewed') throw util.fail(409, 'This month close was reviewed already.', 'already_reviewed', { period: rec.id });
  const facts = periodFacts(app, r.outlet.id, r.month);
  if (rec === null) {
    rec = util.newRecord(app, 'fiscal_periods');
    rec.set('outlet', r.outlet.id);
    rec.set('month', r.month);
    rec.set('status', 'open');
    rec.set('checklist', []);
    rec.set('agent_asks', {});
  }
  rec.set('facts', facts);
  app.save(rec);
  const a = L('lib_agent').ask(ctx, rec, 'month_close_review', { note: util.text(p, 'note', 500, ''), outlet: r.outlet.id, defer: true });
  L('lib_audit').note(ctx, { collection: 'fiscal_periods', record: rec.id, outlet: r.outlet.id, summary: 'Asked your AI agent to review the month close of ' + r.month });
  facts.outlet = r.outlet.id;
  facts.currency = r.outlet.getString('currency');
  const v = periodView(app, app.findRecordById('fiscal_periods', rec.id), facts);
  v.asked = a.asked === true || a.waiting === true;
  v.already = a.open === true;
  return v;
}

/** fiscal.period-save: the month close checklist (your AI agent delivers it; nothing is filed or submitted). */
function periodSaveOp(ctx, p) {
  const util = u();
  const r = periodRef(ctx, p);
  if (r.rec === null) throw util.fail(404, 'No month close for ' + r.month + ' yet: a person asks for the review first.', 'not_found', { param: 'period' });
  const raw = util.list(p, 'items');
  if (raw === undefined || raw.length === 0) throw util.fail(400, 'items is a list like [{"area":"consolidation","state":"todo","text":"Submit the October consolidated e-invoice by 7 Nov"}].', 'missing_param', { param: 'items' });
  if (raw.length > 40) throw util.fail(400, 'At most 40 items.', 'invalid_param', { param: 'items' });
  const items = raw.map((x, i) => {
    const area = String((x && x.area) || '');
    const state = String((x && x.state) || '');
    const text = util.squash(String((x && x.text) || ''));
    if (AREAS.indexOf(area) < 0) throw util.fail(400, 'items[' + i + '].area is one of ' + AREAS.join(', ') + '.', 'invalid_param', { param: 'items' });
    if (['done', 'todo', 'attention'].indexOf(state) < 0) throw util.fail(400, 'items[' + i + '].state is done, todo or attention.', 'invalid_param', { param: 'items' });
    if (text === '' || text.length > 400) throw util.fail(400, 'items[' + i + '].text is one line (at most 400 characters).', 'invalid_param', { param: 'items' });
    return { area: area, state: state, text: text };
  });
  const rec = r.rec;
  rec.set('checklist', items);
  rec.set('summary', util.text(p, 'summary', 2000, ''));
  rec.set('status', 'reviewed');
  rec.set('reviewed_at', util.nowIso());
  rec.set('reviewed_by', ctx.isAgent ? 'Your AI agent' : util.clip(ctx.name || '', 120));
  ctx.app.save(rec);
  L('lib_audit').note(ctx, { collection: 'fiscal_periods', record: rec.id, outlet: rec.getString('outlet'), summary: 'Month close of ' + r.month + ': ' + items.length + ' checks (' + items.filter((x) => x.state !== 'done').length + ' open)' });
  const facts = Object.assign({}, util.jsonOf(rec, 'facts', {}) || {}, { outlet: rec.getString('outlet'), currency: r.outlet.getString('currency') });
  return periodView(ctx.app, rec, facts);
}

/** The line the person reads when the review closes the ask (jobs_fiscal.js summary). */
function periodResult(ctx, rec) {
  const items = u().jsonOf(rec, 'checklist', []) || [];
  const open = items.filter((x) => x.state !== 'done');
  return 'Month close ' + rec.getString('month') + ': ' + items.length + ' checks, ' + open.length + ' open' + (open.length > 0 ? ' (' + open.slice(0, 3).map((x) => x.text).join('; ') + (open.length > 3 ? '; ...' : '') + ')' : '') + '. Nothing was filed.';
}

module.exports = {
  stateOf: stateOf,
  statusOp: statusOp,
  connectOp: connectOp,
  settingsOp: settingsOp,
  disconnectOp: disconnectOp,
  externalOp: externalOp,
  testOp: testOp,
  retryOp: retryOp,
  journalOp: journalOp,
  periodOp: periodOp,
  periodsOp: periodsOp,
  periodAskOp: periodAskOp,
  periodSaveOp: periodSaveOp,
  periodResult: periodResult,
  periodFacts: periodFacts,
};
