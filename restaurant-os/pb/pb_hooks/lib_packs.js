/// <reference path="../pb_data/types.d.ts" />
/**
 * Rule packs in the app (phase6-contract.md section 1). The pure rules live
 * in lib_packs_core.js (Node loads it too); this file reads and writes the
 * database.
 *
 * Built-in packs are plain data in pb_hooks/packs/<code>.js. Each version is
 * checked once per server (validate, vectors through the real engines) and
 * seeded into rule_packs by version the first time a packs operation runs:
 * active when its file says active and it is ready, otherwise a draft. Until
 * then the built-in files stand in for their rows, so a ban is in force from
 * the first sale.
 *
 * Contracts:
 *   stack(app, outletId, day)               [packs in order country, state, city]: the active
 *                                           version in force of the outlet country's pack, its
 *                                           region's pack (exact code) and the city pack its
 *                                           owner chose (never matched from free text)
 *   resolve(app, outletId, domain, day)     merged values with the pack each came from
 *   forbidden(app, outletId, option, day, scope)
 *                                           { forbidden, reason, source, code, ... } from the
 *                                           stack, whether or not the packs were applied
 *   serviceBlock(app, outletId, day)        the register: null, or why an automatic service
 *                                           charge may not be charged (auto_tip, undisclosed_fee)
 *   apply(ctx, outletId, packId, from)      { apply, changes }: dated tax rows through lib_tax
 *                                           (source = pack code), tax mode, the service charge's
 *                                           taxability, rounding, tenders, receipt legends and
 *                                           the labour settings; people only with the PIN
 *   undo(ctx, applyId)                      takes back exactly what that apply wrote
 */

const KEY_FILES = 'ro_packs_files_v1';
const KEY_SEEDED = 'ro_packs_seeded_v1';

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}
function C() {
  return L('lib_packs_core');
}

let _deps = null;
/** The engines the vectors run through. */
function deps() {
  if (_deps === null) {
    const labour = require(`${__hooks}/data/labour_rules.js`);
    _deps = {
      calc: L('lib_calc'),
      rules: L('lib_team_rules'),
      labour: labour,
      data: { messaging: require(`${__hooks}/data/messaging_rules.js`), allergens: require(`${__hooks}/data/allergens.js`), labour: labour },
    };
  }
  return _deps;
}

function same(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Vector results as rows keep them (failures cut short). */
function compactVec(v) {
  return {
    passed: v.passed,
    failed: v.failed,
    waiting: v.waiting,
    total: v.total,
    ok: v.ok,
    results: v.results.map((r) => ({ name: r.name, kind: r.kind, day: r.day, reference: r.reference, status: r.status, problems: (r.problems || []).slice(0, 6), got: r.status === 'fail' ? r.got || null : null })),
  };
}

/** The version of a code a child stacks on, from a plain list: the active one that starts last, else the last one. */
function pickFrom(list, code) {
  const mine = list.filter((p) => p.code === code);
  const act = mine.filter((p) => p.status === 'active').sort((a, b) => ((a.effective_from || '') < (b.effective_from || '') ? 1 : -1));
  return act[0] || mine[mine.length - 1] || null;
}

/* ------------------------------------------------------------- built-ins */

function loadFiles() {
  const out = [];
  const names = [];
  try {
    for (const f of $os.readDir(__hooks + '/packs')) names.push(f.name());
  } catch {
    return out;
  }
  names.sort();
  for (const n of names) {
    if (!/^[a-z][a-z0-9-]*\.js$/.test(n)) continue;
    try {
      out.push({ file: n, pack: JSON.parse(JSON.stringify(require(`${__hooks}/packs/${n}`))) });
    } catch (err) {
      console.error('[ro] rule pack file ' + n + ' did not load:', err);
    }
  }
  const all = out.map((x) => x.pack);
  for (const x of out) {
    const problems = C().validate(x.pack);
    const vec = C().runVectors(x.pack, (code) => pickFrom(all, code), deps());
    const ready = C().readiness(x.pack, problems, vec);
    x.ship = x.pack.status === 'active' && ready.ok ? 'active' : 'draft';
    x.vec = compactVec(vec);
    x.reasons = ready.reasons;
    if (x.pack.status === 'active' && !ready.ok) console.error('[ro] rule pack ' + x.pack.code + ' ' + x.pack.version + ' is held as a draft: ' + ready.reasons.join('; '));
  }
  return out;
}

/** Every built-in pack file, checked: [{ file, pack, ship, vec, reasons }]. */
function builtins() {
  return u().shared(KEY_FILES, loadFiles);
}

/* ---------------------------------------------------------------- rows */

function setBody(rec, p) {
  const util = u();
  rec.set('code', p.code);
  rec.set('name', util.clip(String(p.name || p.code), 120));
  rec.set('country', String(p.country || '').toUpperCase());
  rec.set('region', util.clip(String(p.region || ''), 20));
  rec.set('level', p.level);
  rec.set('parent', String(p.parent || ''));
  rec.set('version', String(p.version));
  rec.set('effective_from', p.effective_from || '');
  rec.set('effective_to', p.effective_to || '');
  rec.set('domains', p.domains || []);
  rec.set('data', p.data || {});
  rec.set('sources', p.sources || []);
  rec.set('vectors', p.vectors || []);
  rec.set('unknowns', p.unknowns || []);
  rec.set('gaps', p.gaps || []);
  rec.set('notes', util.clip(String(p.notes || ''), 4000));
}

/** A rule_packs row as a pack object (the shape lib_packs_core reads). */
function bodyOf(rec) {
  const util = u();
  return {
    id: rec.id,
    code: rec.getString('code'),
    name: rec.getString('name'),
    country: rec.getString('country'),
    region: rec.getString('region'),
    level: rec.getString('level'),
    parent: rec.getString('parent'),
    version: rec.getString('version'),
    status: rec.getString('status'),
    effective_from: rec.getString('effective_from'),
    effective_to: rec.getString('effective_to'),
    domains: util.jsonOf(rec, 'domains', []) || [],
    data: util.jsonOf(rec, 'data', {}) || {},
    sources: util.jsonOf(rec, 'sources', []) || [],
    vectors: util.jsonOf(rec, 'vectors', []) || [],
    unknowns: util.jsonOf(rec, 'unknowns', []) || [],
    gaps: util.jsonOf(rec, 'gaps', []) || [],
    notes: rec.getString('notes'),
    built_in: rec.getBool('built_in'),
  };
}

/** Seed the built-in versions missing from rule_packs (once per server; packs operations call it). */
function ensure(app) {
  let done = false;
  try {
    done = app.store().get(KEY_SEEDED) === true;
  } catch {
    done = false;
  }
  if (done) return 0;
  const n = seed(app);
  app.store().set(KEY_SEEDED, true);
  return n;
}

function seed(app) {
  const util = u();
  let n = 0;
  for (const b of builtins()) {
    const p = b.pack;
    if (util.findOne(app, 'rule_packs', 'code = {:c} && version = {:v}', { c: p.code, v: p.version }) !== null) continue;
    let status = b.ship;
    // A version a person activated is never pushed aside by an update: the new built-in waits as a draft.
    if (status === 'active' && util.findOne(app, 'rule_packs', "code = {:c} && status = 'active' && built_in = false", { c: p.code }) !== null) status = 'draft';
    try {
      app.runInTransaction((tx) => {
        if (status === 'active') retireOverlapping(tx, p.code, p.effective_from || '', p.effective_to || '', '');
        const rec = util.newRecord(tx, 'rule_packs');
        setBody(rec, p);
        rec.set('status', status);
        rec.set('built_in', true);
        rec.set('made_by', 'builtin');
        rec.set('made_by_name', 'Restaurant OS');
        rec.set('vector_results', b.vec);
        rec.set('vectors_passed', b.vec.ok === true);
        if (status === 'active') {
          rec.set('activated_by', 'Restaurant OS');
          rec.set('activated_at', util.nowIso());
        }
        tx.save(rec);
      });
      n++;
    } catch (err) {
      // Another runtime seeded the same version a moment ago (unique code and version).
      if (String(err).indexOf('UNIQUE') < 0) console.error('[ro] seeding rule pack ' + p.code + ' ' + p.version + ' failed:', err);
    }
  }
  return n;
}

/** Retire active versions of a code whose dates overlap [from, to] (except one id). Answers their versions. */
function retireOverlapping(app, code, from, to, exceptId) {
  const out = [];
  const f = from || '0000-00-00';
  const t = to || '9999-12-31';
  for (const x of app.findRecordsByFilter('rule_packs', "code = {:c} && status = 'active' && id != {:x}", '', 0, 0, { c: code, x: exceptId || '' })) {
    const xf = x.getString('effective_from') || '0000-00-00';
    const xt = x.getString('effective_to') || '9999-12-31';
    if (xf <= t && f <= xt) {
      x.set('status', 'retired');
      app.save(x);
      out.push(x.getString('version'));
    }
  }
  return out;
}

/** The active version of a code in force on a day (else its latest active), as a pack object; built-in files stand in until seeded. */
function active(app, code, day) {
  const util = u();
  const rows = util.findMany(app, 'rule_packs', 'code = {:c}', '-effective_from,-created', 50, { c: code });
  if (rows.length === 0) {
    const b = builtins().filter((x) => x.pack.code === code && x.ship === 'active');
    if (b.length === 0) return null;
    const list = b.map((x) => Object.assign({}, x.pack, { id: '', status: 'active', built_in: true }));
    return list.filter((p) => C().inForce(p, day))[0] || list[0];
  }
  const act = rows.filter((r) => r.getString('status') === 'active');
  if (act.length === 0) return null;
  const inForce = act.filter((r) => C().inForce({ effective_from: r.getString('effective_from'), effective_to: r.getString('effective_to') }, day));
  return bodyOf(inForce[0] || act[0]);
}

/** Every version of a code there is: rows, or the built-in files until they are seeded. */
function versionsOf(app, code) {
  const rows = u().findMany(app, 'rule_packs', 'code = {:c}', '-effective_from,-created', 50, { c: code });
  if (rows.length > 0) return rows.map(bodyOf);
  return builtins()
    .filter((x) => x.pack.code === code)
    .map((x) => Object.assign({}, x.pack, { id: '', status: x.ship, built_in: true }));
}

/** The state pack code of a country and region (exact codes), or ''. */
function stateCode(app, country, region) {
  if (!country || !region) return '';
  const r = u().findOne(app, 'rule_packs', "level = 'state' && country = {:c} && region = {:r}", { c: country, r: region });
  if (r !== null) return r.getString('code');
  const b = builtins().filter((x) => x.pack.level === 'state' && x.pack.country === country && x.pack.region === region)[0];
  return b ? b.pack.code : '';
}

/** The outlet's own rule choices: { id, city, confirmations }. */
function outletRules(app, outletId) {
  const util = u();
  const r = util.findOne(app, 'outlet_rules', 'outlet = {:o}', { o: outletId || '' });
  if (r === null) return { id: '', city: '', confirmations: {} };
  return { id: r.id, city: r.getString('city'), confirmations: util.jsonOf(r, 'confirmations', {}) || {} };
}

/** The codes of an outlet's stack: { country, state, city } ('' where none). */
function codesOf(app, outlet) {
  const cc = outlet.getString('country');
  const country = cc.toLowerCase();
  const hasCountry = versionsOf(app, country).length > 0;
  const state = stateCode(app, cc, outlet.getString('region'));
  const rules = outletRules(app, outlet.id);
  return { country: hasCountry ? country : '', state: state, city: rules.city, rules: rules };
}

/** The outlet's packs in force on a day, in order country, state, city (active versions only). */
function stack(app, outletId, day) {
  const util = u();
  const o = util.byId(app, 'outlets', outletId);
  if (o === null) return [];
  const d = day || L('lib_outlets').today(app, outletId);
  const codes = codesOf(app, o);
  const out = [];
  for (const c of [codes.country, codes.state, codes.city]) {
    if (c === '') continue;
    const p = active(app, c, d);
    if (p !== null) out.push(p);
  }
  return out;
}

/** One domain merged over the outlet's stack on a day (lib_packs_core.resolve). */
function resolve(app, outletId, domain, day) {
  const d = day || L('lib_outlets').today(app, outletId);
  const r = C().resolve(stack(app, outletId, d), domain, d, outletRules(app, outletId).confirmations);
  return r;
}

/** Is an option forbidden at the outlet on a day? { forbidden, reason, source, code, level, from, to, scope, partial, allowed_by, pending }. */
function forbidden(app, outletId, option, day, scope) {
  const d = day || L('lib_outlets').today(app, outletId);
  const r = C().forbiddenIn(stack(app, outletId, d), option, d, { scope: scope || '', confirmations: outletRules(app, outletId).confirmations });
  return { forbidden: r.forbidden, option: option, reason: r.reason, source: r.src, code: r.code, level: r.level, from: r.from, to: r.to, scope: r.scope, partial: r.partial, allowed_by: r.allowed_by, pending: r.pending };
}

/**
 * The register: why an outlet's automatic service charge may not be charged
 * on a day (an automatic tip where tips must be voluntary, or a fee the menu
 * does not show where the law wants it shown), else null.
 */
function serviceBlock(app, outletId, day) {
  const d = day || L('lib_outlets').today(app, outletId);
  const s = stack(app, outletId, d);
  if (s.length === 0) return null;
  const conf = outletRules(app, outletId).confirmations;
  for (const opt of ['auto_tip', 'undisclosed_fee']) {
    const r = C().forbiddenIn(s, opt, d, { confirmations: conf });
    if (r.forbidden) return { option: opt, reason: r.reason, source: r.src, code: r.code };
  }
  return null;
}

/**
 * The service charge as the register prices it (register.state): an
 * automatic charge the outlet's rules forbid on that day turns to applies
 * 'never' with `blocked` saying why, so the screen and the server agree.
 */
function serviceView(app, outletId, day, sc) {
  const auto = sc && (sc.applies === 'always' || sc.applies === 'party') && Number(sc.rate_bp || 0) > 0;
  if (!auto) return sc;
  const block = serviceBlock(app, outletId, day);
  if (block === null) return sc;
  return Object.assign({}, sc, { applies: 'never', blocked: { option: block.option, reason: block.reason, code: block.code } });
}

/* ------------------------------------------------------------- planning */

function unique(list) {
  return list.filter((x, i) => list.indexOf(x) === i);
}

function rateView(app, r, classes) {
  const c = classes[r.getString('class')];
  return {
    id: r.id,
    class_code: c ? c.getString('code') : '',
    name: r.getString('name'),
    label: r.getString('label'),
    rate_bp: r.getFloat('rate_bp'),
    mode: r.getString('mode'),
    stack_order: r.getInt('stack_order'),
    compound: r.getBool('compound'),
    inclusive: r.getString('inclusive') || 'default',
    effective_from: r.getString('effective_from'),
    effective_to: r.getString('effective_to'),
    source: r.getString('source'),
  };
}

function classMap(app) {
  const out = {};
  for (const c of u().findMany(app, 'tax_classes', '1=1', '', 0)) out[c.id] = c;
  return out;
}

function signature(x) {
  const inc = x.inclusive === true || x.inclusive === 'inclusive' ? 'inclusive' : x.inclusive === false || x.inclusive === 'exclusive' ? 'exclusive' : 'default';
  return [x.class_code || x.class, x.mode, x.name, x.label, String(x.rate_bp), String(x.stack_order || 0), x.compound ? 'c' : 's', inc, x.effective_to || '', x.source || x.code].join('|');
}

/**
 * What applying a pack (with its ancestors) to an outlet from a day would
 * change: { from, tax: { add, end, remove, same }, fields, tenders, legends,
 * labour, notes, nothing }. Nothing is written.
 */
function plan(app, outlet, chain, from) {
  const util = u();
  const core = C();
  const out = { from: from, tax: { add: [], end: [], remove: [], same: false }, fields: [], tenders: [], legends: [], labour: null, notes: [], nothing: false };
  // Tax rows: the merged rows still in force on or after the day replace the outlet's rows of those classes.
  const rows = core.taxRows(chain).filter((r) => (r.effective_to || '') === '' || r.effective_to >= from);
  for (const r of rows) {
    out.tax.add.push({
      code: r.code,
      key: r.key,
      class: r.class,
      class_name: r.class_name || '',
      name: r.name,
      label: r.label || r.name,
      rate_bp: r.rate_bp,
      mode: r.mode,
      stack_order: r.stack_order,
      compound: r.compound === true,
      inclusive: r.inclusive === true ? true : r.inclusive === false ? false : null,
      effective_from: (r.effective_from || '') > from ? r.effective_from : from,
      effective_to: r.effective_to || '',
    });
  }
  const classes = unique(rows.map((r) => r.class));
  if (classes.length > 0) {
    const cm = classMap(app);
    const existing = util
      .findMany(app, 'tax_rates', "outlet = {:o} && (effective_to = '' || effective_to >= {:d})", 'effective_from,stack_order', 0, { o: outlet.id, d: from })
      .map((r) => rateView(app, r, cm))
      .filter((r) => classes.indexOf(r.class_code) >= 0);
    // Already the pack's rows (applied before): nothing to do for tax.
    const have = existing.map((r) => Object.assign({}, r, { inclusive: r.inclusive }));
    const sigHave = have.map(signature).sort();
    const sigWant = out.tax.add.map((a) => signature(Object.assign({}, a, { source: a.code }))).sort();
    const startsOk = existing.every((r) => {
      const want = out.tax.add.filter((a) => signature(Object.assign({}, a, { source: a.code })) === signature(r))[0];
      return want !== undefined && (r.effective_from || '') <= want.effective_from;
    });
    if (same(sigHave, sigWant) && startsOk) {
      out.tax.add = [];
      out.tax.same = true;
    } else {
      const yesterday = util.dayAdd(from, -1);
      for (const e of existing) {
        if (e.effective_from !== '' && e.effective_from < from) out.tax.end.push(Object.assign({}, e, { new_to: yesterday }));
        else out.tax.remove.push(e);
      }
    }
  }
  // Tax mode and the service charge's taxability.
  const mode = lastOf(chain, (p) => (p.data && p.data.tax && p.data.tax.mode ? p.data.tax.mode.value : undefined));
  if (mode !== null && mode.value !== outlet.getString('tax_mode')) out.fields.push({ field: 'tax_mode', before: outlet.getString('tax_mode'), after: mode.value, code: mode.code });
  const svc = lastOf(chain, (p) => (p.data && p.data.tax && p.data.tax.service_taxable ? p.data.tax.service_taxable.value : undefined));
  const sc = util.jsonOf(outlet, 'service_charge', {}) || {};
  if (svc !== null && (sc.taxable === true) !== svc.value) out.fields.push({ field: 'service_charge.taxable', before: sc.taxable === true, after: svc.value, code: svc.code });
  // Rounding.
  const rd = lastOf(chain, (p) => (p.data && p.data.payments ? p.data.payments.rounding : undefined));
  const cur = util.jsonOf(outlet, 'rounding', {}) || {};
  if (rd !== null) {
    const want = { cash_step_minor: rd.value.cash_step_minor, mode: rd.value.mode || 'nearest' };
    const now = { cash_step_minor: Number(cur.cash_step_minor || 0), mode: cur.mode || 'nearest' };
    if (!same(want, now)) out.fields.push({ field: 'rounding', before: now, after: want, code: rd.code });
  }
  // Tenders and receipt legends the pack names and the outlet lacks.
  const tenders = util.jsonOf(outlet, 'tenders', []) || [];
  const pay = core.resolve(chain, 'payments', from, {}).values;
  for (const t of pay.tenders) if (!tenders.some((x) => x && x.code === t.code)) out.tenders.push({ code: t.code, name: t.name, kind: t.kind, from: t.from });
  const receipt = util.jsonOf(outlet, 'receipt', {}) || {};
  const legends = Array.isArray(receipt.legends) ? receipt.legends : [];
  for (const l of core.resolve(chain, 'documents', from, {}).values.legends) if (legends.indexOf(l) < 0) out.legends.push(l);
  // Labour: the jurisdiction and the pack's values that differ from the team's own rules there.
  const lab = core.labourOf(chain);
  if (lab.jurisdiction_from !== '') {
    const team = deps().labour;
    const country = String(chain[0].country || '').toUpperCase();
    const region = lab.jurisdiction;
    const tp = (team.packs || {})[country];
    if (region !== '' && !(tp && tp.regions && tp.regions[region])) out.notes.push('The labour jurisdiction ' + region + ' is not in the team rules; labour settings left as they are.');
    else {
      const s = L('lib_team').settingsOf(app, outlet.id);
      const base = L('lib_team_rules').resolve(team, country, region, {}, from).rules;
      const next = Object.assign({}, s.overrides || {});
      for (const k of Object.keys(lab.rules)) {
        if (same(base[k], lab.rules[k])) delete next[k];
        else next[k] = lab.rules[k];
      }
      const before = { country: s.country, region: s.region, rules: s.overrides || {}, exists: s.id !== '' };
      const after = { country: country, region: region, rules: next };
      if (!before.exists || before.country !== after.country || before.region !== after.region || !same(before.rules, after.rules)) out.labour = { before: before, after: after, code: lab.jurisdiction_from };
    }
  }
  out.nothing = out.tax.add.length === 0 && out.tax.end.length === 0 && out.tax.remove.length === 0 && out.fields.length === 0 && out.tenders.length === 0 && out.legends.length === 0 && out.labour === null;
  return out;
}

function lastOf(chain, get) {
  let out = null;
  for (const p of chain) {
    const v = get(p);
    if (v !== undefined && v !== null) out = { value: v, code: p.code };
  }
  return out;
}

/** The chain of a pack for an outlet (its ancestors' active versions in force on the day). */
function chainFor(app, body, day) {
  return C().chainOf(body, (code) => active(app, code, day));
}

/** Does a pack fit an outlet (same country; a state pack its region; a city pack under its state or country)? Answers a reason or ''. */
function misfit(app, outlet, body) {
  const cc = outlet.getString('country');
  if (body.country !== cc) return body.name + ' is a ' + body.country + ' pack; ' + outlet.getString('name') + ' is in ' + cc + '.';
  if (body.level === 'state' && body.region !== outlet.getString('region')) return body.name + ' is for the region ' + body.region + '; set the outlet region to ' + body.region + ' first.';
  if (body.level === 'city') {
    const st = stateCode(app, cc, outlet.getString('region'));
    const want = st !== '' ? st : cc.toLowerCase();
    if (body.parent !== want) return body.name + ' belongs under ' + body.parent + '; this outlet is under ' + want + '.';
  }
  return '';
}

/* ----------------------------------------------------------- apply, undo */

function rowSnapshot(rec) {
  return {
    outlet: rec.getString('outlet'),
    class: rec.getString('class'),
    name: rec.getString('name'),
    label: rec.getString('label'),
    rate_bp: rec.getFloat('rate_bp'),
    mode: rec.getString('mode'),
    stack_order: rec.getInt('stack_order'),
    compound: rec.getBool('compound'),
    inclusive: rec.getString('inclusive'),
    effective_from: rec.getString('effective_from'),
    effective_to: rec.getString('effective_to'),
    source: rec.getString('source'),
  };
}

/**
 * Apply a pack version (with its ancestors) to an outlet from a day. Writes
 * in one transaction and keeps what it wrote on an outlet_packs row.
 * Answers { applied, apply, plan } (applied false when nothing changes).
 */
function apply(ctx, outletId, packId, from) {
  const util = u();
  const app = ctx.app;
  const outlet = app.findRecordById('outlets', outletId);
  const rec = util.byId(app, 'rule_packs', packId);
  if (rec === null) throw util.fail(404, 'No such rule pack. Run packs.list.', 'not_found');
  if (rec.getString('status') !== 'active') throw util.fail(409, 'Only an active pack is applied; activate this version first (it needs every value sourced and every vector passing).', 'not_active');
  const body = bodyOf(rec);
  const bad = misfit(app, outlet, body);
  if (bad !== '') throw util.fail(409, bad, 'wrong_outlet');
  const chain = chainFor(app, body, from);
  const p = plan(app, outlet, chain, from);
  if (p.nothing && !(body.level === 'city' && outletRules(app, outletId).city !== body.code)) return { applied: false, plan: p, apply: null };
  let applyId = '';
  app.runInTransaction((tx) => {
    const changes = { stack: chain.map((x) => ({ code: x.code, version: x.version, id: x.id || '' })), tax: { added: [], ended: [], removed: [] }, fields: [], tenders: [], legends: [], labour: null, city: null, notes: p.notes };
    for (const e of p.tax.end) {
      const r = tx.findRecordById('tax_rates', e.id);
      changes.tax.ended.push({ id: r.id, before_to: r.getString('effective_to'), after_to: e.new_to, label: e.label, class_code: e.class_code });
      r.set('effective_to', e.new_to);
      tx.save(r);
    }
    for (const e of p.tax.remove) {
      const r = tx.findRecordById('tax_rates', e.id);
      changes.tax.removed.push(rowSnapshot(r));
      tx.delete(r);
    }
    const tax = L('lib_tax');
    for (const a of p.tax.add) {
      const row = { class: a.class, name: a.name, label: a.label, rate_bp: a.rate_bp, mode: a.mode, stack_order: a.stack_order, compound: a.compound, effective_from: a.effective_from, effective_to: a.effective_to };
      if (a.class_name) row.class_name = a.class_name;
      if (a.inclusive !== null) row.inclusive = a.inclusive;
      tax.seed(tx, outletId, [row], a.code, from);
      const cls = tax.classRef(tx, a.class, a.class_name, false);
      const made = util
        .findMany(tx, 'tax_rates', 'outlet = {:o} && source = {:s} && class = {:c} && mode = {:m} && effective_from = {:f}', '-created', 0, { o: outletId, s: a.code, c: cls.id, m: a.mode, f: a.effective_from })
        .filter((r) => r.getFloat('rate_bp') === a.rate_bp && r.getString('label') === a.label && changes.tax.added.every((x) => x.id !== r.id))[0];
      changes.tax.added.push({ id: made ? made.id : '', code: a.code, class_code: a.class, mode: a.mode, label: a.label, rate_bp: a.rate_bp, effective_from: a.effective_from, effective_to: a.effective_to });
    }
    const o = tx.findRecordById('outlets', outletId);
    for (const f of p.fields) {
      if (f.field === 'tax_mode') o.set('tax_mode', f.after);
      else if (f.field === 'service_charge.taxable') o.set('service_charge', Object.assign({}, util.jsonOf(o, 'service_charge', {}) || {}, { taxable: f.after }));
      else if (f.field === 'rounding') o.set('rounding', f.after);
      changes.fields.push({ field: f.field, before: f.before, after: f.after, code: f.code });
    }
    if (p.tenders.length > 0) {
      const list = (util.jsonOf(o, 'tenders', []) || []).slice();
      for (const t of p.tenders) list.push({ code: t.code, name: t.name, kind: t.kind, active: true });
      o.set('tenders', list);
      changes.tenders = p.tenders.map((t) => t.code);
    }
    if (p.legends.length > 0) {
      const receipt = Object.assign({ header: [], footer: [], legends: [], show_tax_breakdown: true }, util.jsonOf(o, 'receipt', {}) || {});
      receipt.legends = (Array.isArray(receipt.legends) ? receipt.legends : []).concat(p.legends).slice(0, 8);
      o.set('receipt', receipt);
      changes.legends = p.legends.slice();
    }
    if (p.fields.length > 0 || p.tenders.length > 0 || p.legends.length > 0) tx.save(o);
    if (p.labour !== null) {
      let ls = L('lib_team').settingsRec(tx, outletId);
      const created = ls === null;
      if (created) {
        const dflt = L('lib_team').settingsOf(tx, outletId);
        ls = util.newRecord(tx, 'labour_settings');
        ls.set('outlet', outletId);
        ls.set('week_start', dflt.week_start);
        ls.set('targets', dflt.targets);
        ls.set('clock', dflt.clock);
        ls.set('blocking', []);
      }
      ls.set('country', p.labour.after.country);
      ls.set('region', p.labour.after.region);
      ls.set('rules', p.labour.after.rules);
      tx.save(ls);
      changes.labour = { id: ls.id, created: created, before: p.labour.before, after: p.labour.after };
    }
    if (body.level === 'city') {
      const before = outletRules(tx, outletId);
      if (before.city !== body.code) {
        setRules(tx, outletId, { city: body.code }, ctx.name || '');
        changes.city = { before: before.city, after: body.code };
      }
    }
    const row = util.newRecord(tx, 'outlet_packs');
    row.set('outlet', outletId);
    row.set('pack', rec.id);
    row.set('code', body.code);
    row.set('applied_at', util.nowIso());
    row.set('applied_by', util.clip(ctx.name || '', 120));
    row.set('applied_version', body.version);
    row.set('from', from);
    row.set('status', 'applied');
    row.set('changes', changes);
    tx.save(row);
    applyId = row.id;
  });
  const row = app.findRecordById('outlet_packs', applyId);
  try {
    L('lib_events').emit(ctx, 'pack.applied', { outlet: outletId, pack: rec.id, code: body.code, version: body.version, from: from, apply: applyId });
  } catch (err) {
    console.error('[ro] pack.applied subscribers failed:', err);
  }
  return { applied: true, plan: p, apply: applyView(row) };
}

function setRules(app, outletId, patch, byName) {
  const util = u();
  let r = util.findOne(app, 'outlet_rules', 'outlet = {:o}', { o: outletId });
  if (r === null) {
    r = util.newRecord(app, 'outlet_rules');
    r.set('outlet', outletId);
    r.set('city', '');
    r.set('confirmations', {});
  }
  if (patch.city !== undefined) r.set('city', patch.city);
  if (patch.confirmations !== undefined) r.set('confirmations', patch.confirmations);
  r.set('updated_by', util.clip(byName || '', 120));
  app.save(r);
  return r;
}

/** An outlet_packs row for screens. */
function applyView(r) {
  const util = u();
  const ch = util.jsonOf(r, 'changes', {}) || {};
  const t = ch.tax || { added: [], ended: [], removed: [] };
  return {
    id: r.id,
    outlet: r.getString('outlet'),
    pack: r.getString('pack'),
    code: r.getString('code'),
    version: r.getString('applied_version'),
    from: r.getString('from'),
    applied_at: r.getString('applied_at'),
    applied_by: r.getString('applied_by'),
    status: r.getString('status'),
    undone_at: r.getString('undone_at'),
    undone_by: r.getString('undone_by'),
    note: r.getString('note'),
    counts: { tax_added: (t.added || []).length, tax_ended: (t.ended || []).length, tax_removed: (t.removed || []).length, fields: (ch.fields || []).length, tenders: (ch.tenders || []).length, legends: (ch.legends || []).length, labour: ch.labour ? 1 : 0 },
    changes: ch,
  };
}

/**
 * Undo an apply: take back exactly what it wrote (the latest apply of the
 * outlet first). A value a person changed since is left alone and named.
 * Answers { apply, skipped: [text] }.
 */
function undo(ctx, applyId) {
  const util = u();
  const app = ctx.app;
  const row = util.byId(app, 'outlet_packs', applyId);
  if (row === null) throw util.fail(404, 'No such apply. Run outlet-packs.get for the history.', 'not_found');
  L('lib_outlets').mustSee(ctx, row.getString('outlet'));
  if (row.getString('status') !== 'applied') throw util.fail(409, 'This apply was already undone.', 'already_undone');
  const latest = util.findMany(app, 'outlet_packs', "outlet = {:o} && status = 'applied'", '-applied_at,-created', 1, { o: row.getString('outlet') })[0];
  if (latest && latest.id !== row.id) throw util.fail(409, 'Undo the later apply first (' + latest.getString('code') + ' ' + latest.getString('applied_version') + ').', 'undo_order', { apply: latest.id });
  const ch = util.jsonOf(row, 'changes', {}) || {};
  const skipped = [];
  const outletId = row.getString('outlet');
  app.runInTransaction((tx) => {
    const t = ch.tax || { added: [], ended: [], removed: [] };
    for (const a of t.added || []) {
      const r = a.id ? util.byId(tx, 'tax_rates', a.id) : null;
      if (r === null) skipped.push('The rate ' + a.label + ' was already gone.');
      else tx.delete(r);
    }
    for (const e of t.ended || []) {
      const r = util.byId(tx, 'tax_rates', e.id);
      if (r === null) skipped.push('The rate ' + e.label + ' was deleted since.');
      else if (r.getString('effective_to') !== e.after_to) skipped.push('The rate ' + e.label + ' was changed since; its end date stays.');
      else {
        r.set('effective_to', e.before_to);
        tx.save(r);
      }
    }
    for (const s of t.removed || []) {
      const r = util.newRecord(tx, 'tax_rates');
      for (const k of Object.keys(s)) r.set(k, s[k]);
      tx.save(r);
    }
    const o = tx.findRecordById('outlets', outletId);
    let touched = false;
    for (const f of ch.fields || []) {
      if (f.field === 'tax_mode') {
        if (o.getString('tax_mode') === f.after) {
          o.set('tax_mode', f.before);
          touched = true;
        } else skipped.push('The tax mode was changed since.');
      } else if (f.field === 'service_charge.taxable') {
        const sc = util.jsonOf(o, 'service_charge', {}) || {};
        if ((sc.taxable === true) === f.after) {
          o.set('service_charge', Object.assign({}, sc, { taxable: f.before }));
          touched = true;
        } else skipped.push('The service charge was changed since.');
      } else if (f.field === 'rounding') {
        const cur = util.jsonOf(o, 'rounding', {}) || {};
        if (same({ cash_step_minor: Number(cur.cash_step_minor || 0), mode: cur.mode || 'nearest' }, f.after)) {
          o.set('rounding', f.before);
          touched = true;
        } else skipped.push('The cash rounding was changed since.');
      }
    }
    if ((ch.tenders || []).length > 0) {
      const list = util.jsonOf(o, 'tenders', []) || [];
      const keep = list.filter((x) => (ch.tenders || []).indexOf(x && x.code) < 0);
      if (keep.length > 0 && keep.length !== list.length) {
        o.set('tenders', keep);
        touched = true;
      }
    }
    if ((ch.legends || []).length > 0) {
      const receipt = util.jsonOf(o, 'receipt', {}) || {};
      const legends = Array.isArray(receipt.legends) ? receipt.legends : [];
      const keep = legends.filter((l) => (ch.legends || []).indexOf(l) < 0);
      if (keep.length !== legends.length) {
        o.set('receipt', Object.assign({}, receipt, { legends: keep }));
        touched = true;
      }
    }
    if (touched) tx.save(o);
    if (ch.labour) {
      const ls = util.byId(tx, 'labour_settings', ch.labour.id);
      if (ls === null) skipped.push('The labour settings were deleted since.');
      else {
        const now = { country: ls.getString('country'), region: ls.getString('region'), rules: util.jsonOf(ls, 'rules', {}) || {} };
        if (!same(now, ch.labour.after)) skipped.push('The labour settings were changed since; they stay as they are.');
        else if (ch.labour.created) tx.delete(ls);
        else {
          ls.set('country', ch.labour.before.country);
          ls.set('region', ch.labour.before.region);
          ls.set('rules', ch.labour.before.rules || {});
          tx.save(ls);
        }
      }
    }
    if (ch.city) {
      const cur = outletRules(tx, outletId);
      if (cur.city === ch.city.after) setRules(tx, outletId, { city: ch.city.before }, ctx.name || '');
    }
    const r = tx.findRecordById('outlet_packs', row.id);
    r.set('status', 'undone');
    r.set('undone_at', util.nowIso());
    r.set('undone_by', util.clip(ctx.name || '', 120));
    r.set('note', util.clip(skipped.join(' '), 1000));
    tx.save(r);
  });
  try {
    L('lib_events').emit(ctx, 'pack.undone', { outlet: outletId, apply: row.id, code: row.getString('code') });
  } catch (err) {
    console.error('[ro] pack.undone subscribers failed:', err);
  }
  return { apply: applyView(app.findRecordById('outlet_packs', row.id)), skipped: skipped };
}

/* -------------------------------------------------------------- vectors */

/** Run a pack object's vectors now with its ancestors' active versions in force on `day`. */
function run(app, body, day) {
  const core = C();
  const problems = core.validate(body);
  const vec = core.runVectors(body, (code) => active(app, code, day), deps());
  return { problems: problems, vec: compactVec(vec), ready: core.readiness(body, problems, vec) };
}

module.exports = {
  KEY_SEEDED: KEY_SEEDED,
  builtins: builtins,
  ensure: ensure,
  seed: seed,
  bodyOf: bodyOf,
  setBody: setBody,
  active: active,
  versionsOf: versionsOf,
  stateCode: stateCode,
  outletRules: outletRules,
  setRules: setRules,
  codesOf: codesOf,
  stack: stack,
  resolve: resolve,
  forbidden: forbidden,
  serviceBlock: serviceBlock,
  serviceView: serviceView,
  plan: plan,
  chainFor: chainFor,
  misfit: misfit,
  apply: apply,
  undo: undo,
  applyView: applyView,
  retireOverlapping: retireOverlapping,
  run: run,
  compactVec: compactVec,
};
