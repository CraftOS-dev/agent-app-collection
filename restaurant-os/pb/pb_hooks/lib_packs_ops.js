/// <reference path="../pb_data/types.d.ts" />
/**
 * The packs operations (cat_packs_core.js, cat_packs_outlets.js).
 *
 * packs.*         the rule packs: list, one pack with its vectors run now,
 *                 test, a new draft version (people and your AI agent),
 *                 completing a draft's unknowns (people), activate and
 *                 retire (people, PIN), discard a draft, asking your AI agent
 *                 to check a pack's sources (pack_update_check) and its
 *                 "nothing changed" answer.
 * outlet-packs.*  one outlet's rules: the stack with what is in force, what
 *                 is coming and what Apply would change; apply and undo
 *                 (people, PIN); the city pack and the confirmations a pack
 *                 asks for (people, PIN); resolve a domain; check an option.
 */

const JOB = 'pack_update_check';

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}
function P() {
  return L('lib_packs');
}
function C() {
  return L('lib_packs_core');
}

const LEVEL_ORDER = { country: 0, state: 1, city: 2 };

function countryName(code) {
  try {
    return L('lib_countries').get(code).name;
  } catch {
    return code;
  }
}

function countryCurrency(code) {
  try {
    return L('lib_countries').get(code).currency || '';
  } catch {
    return '';
  }
}

/** The compact row of a pack version. */
function row(r) {
  const util = u();
  const vr = util.jsonOf(r, 'vector_results', null);
  const unknowns = util.jsonOf(r, 'unknowns', []) || [];
  return {
    id: r.id,
    code: r.getString('code'),
    name: r.getString('name'),
    country: r.getString('country'),
    region: r.getString('region'),
    level: r.getString('level'),
    parent: r.getString('parent'),
    version: r.getString('version'),
    status: r.getString('status'),
    effective_from: r.getString('effective_from'),
    effective_to: r.getString('effective_to'),
    domains: util.jsonOf(r, 'domains', []) || [],
    vectors: vr ? { passed: vr.passed, failed: vr.failed, waiting: vr.waiting, total: vr.total } : { passed: 0, failed: 0, waiting: 0, total: (util.jsonOf(r, 'vectors', []) || []).length },
    unknowns: unknowns.length,
    sources: (util.jsonOf(r, 'sources', []) || []).length,
    built_in: r.getBool('built_in'),
    made_by: r.getString('made_by'),
    made_by_name: r.getString('made_by_name'),
    activated_by: r.getString('activated_by'),
    activated_at: r.getString('activated_at'),
    ask: L('lib_agent').openView(r, [JOB]),
  };
}

/** A pack version by record id, or by code (its active version in force today, else the latest). */
function packRec(app, ref) {
  const util = u();
  const r = String(ref || '').trim();
  if (r === '') throw util.fail(400, 'Give the pack: a record id, or a code such as my or us-ny-nyc.', 'missing_param', { param: 'pack' });
  const byId = util.byId(app, 'rule_packs', r);
  if (byId !== null) return byId;
  const rows = util.findMany(app, 'rule_packs', 'code = {:c}', '-effective_from,-created', 50, { c: r.toLowerCase() });
  if (rows.length === 0) throw util.fail(404, 'No rule pack "' + r + '". Run packs.list.', 'not_found');
  const today = util.today(app);
  const act = rows.filter((x) => x.getString('status') === 'active');
  return act.filter((x) => C().inForce({ effective_from: x.getString('effective_from'), effective_to: x.getString('effective_to') }, today))[0] || act[0] || rows[0];
}

/** The version an ask about a code lives on: the active version in force, else the latest. */
function anchorOf(app, code) {
  return packRec(app, code);
}

function store(app, rec, res) {
  rec.set('vector_results', res.vec);
  rec.set('vectors_passed', res.vec.ok === true);
  app.save(rec);
}

function canFull(ctx) {
  return !ctx.isAgent && L('lib_auth').can(ctx, 'admin', 'full');
}

/* ------------------------------------------------------------- packs.* */

/** packs.list */
function listOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  P().ensure(app);
  const where = [];
  const bind = {};
  const country = util.str(p, 'country', '').trim().toUpperCase();
  if (country !== '') {
    if (!/^[A-Z]{2}$/.test(country)) throw util.fail(400, 'country is a two-letter code, like MY or US.', 'invalid_param', { param: 'country' });
    where.push('country = {:c}');
    bind.c = country;
  }
  const status = util.oneOf(p, 'status', ['active', 'draft', 'retired'], '');
  if (status !== '') {
    where.push('status = {:s}');
    bind.s = status;
  }
  const level = util.oneOf(p, 'level', ['country', 'state', 'city'], '');
  if (level !== '') {
    where.push('level = {:l}');
    bind.l = level;
  }
  const rows = util.findMany(app, 'rule_packs', where.length > 0 ? where.join(' && ') : '1=1', 'country,code,-effective_from,-created', 2000, bind).map(row);
  rows.sort((a, b) => (a.country !== b.country ? (a.country < b.country ? -1 : 1) : LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level] || (a.code < b.code ? -1 : a.code > b.code ? 1 : 0)));
  const counts = { active: 0, draft: 0, retired: 0 };
  const countries = {};
  for (const r of util.findMany(app, 'rule_packs', '1=1', '', 0)) {
    counts[r.getString('status')] = (counts[r.getString('status')] || 0) + 1;
    const c = r.getString('country');
    countries[c] = countries[c] || { code: c, name: countryName(c), packs: 0 };
    countries[c].packs += 1;
  }
  return { packs: rows, counts: counts, countries: Object.keys(countries).sort().map((k) => countries[k]) };
}

/** packs.get: one version, its vectors run now, its versions and (a draft) the diff against the active one. */
function getOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  P().ensure(app);
  const rec = packRec(app, util.str(p, 'pack', ''));
  const body = P().bodyOf(rec);
  const today = util.today(app);
  const res = P().run(app, body, today);
  const byName = {};
  for (const r of res.vec.results) byName[r.name] = r;
  const versions = util.findMany(app, 'rule_packs', 'code = {:c}', '-effective_from,-created', 50, { c: body.code }).map(row);
  let against = null;
  let diff = [];
  if (rec.getString('status') !== 'active') {
    const act = util.findMany(app, 'rule_packs', "code = {:c} && status = 'active'", '-effective_from', 1, { c: body.code })[0];
    if (act !== undefined) {
      against = row(act);
      diff = C().diff(P().bodyOf(act), body, 80);
    }
  }
  const inUse = [];
  for (const a of util.findMany(app, 'outlet_packs', "code = {:c} && status = 'applied'", '-applied_at', 50, { c: body.code })) {
    const o = util.byId(app, 'outlets', a.getString('outlet'));
    if (o !== null && inUse.every((x) => x.outlet !== o.id)) inUse.push({ outlet: o.id, name: o.getString('name'), version: a.getString('applied_version'), applied_at: a.getString('applied_at') });
  }
  const anchor = anchorOf(app, body.code);
  const errors = res.problems.filter((x) => x.level === 'error');
  return {
    pack: Object.assign(row(rec), {
      data: body.data,
      sources: body.sources,
      unknowns: body.unknowns,
      gaps: body.gaps,
      notes: body.notes,
      vectors: body.vectors.map((v) => ({ name: v.name, kind: v.kind, day: v.day || '', reference: v.reference || '', source: v.source || '', input: v.input, expect: v.expect, result: byName[v.name] || null })),
    }),
    country_name: countryName(body.country),
    currency: countryCurrency(body.country),
    readiness: res.ready,
    problems: errors.slice(0, 30),
    vectors: { passed: res.vec.passed, failed: res.vec.failed, waiting: res.vec.waiting, total: res.vec.total },
    versions: versions,
    against: against,
    diff: diff,
    in_use: inUse,
    ask: L('lib_agent').view(anchor, JOB),
    ask_on: anchor.id,
    can: {
      activate: canFull(ctx) && rec.getString('status') !== 'active' && res.ready.ok,
      retire: canFull(ctx) && rec.getString('status') === 'active',
      complete: canFull(ctx) && rec.getString('status') === 'draft' && body.unknowns.length > 0,
      discard: canFull(ctx) && rec.getString('status') === 'draft' && !rec.getBool('built_in'),
      ask: !ctx.isAgent && L('lib_auth').can(ctx, 'admin', 'edit'),
    },
  };
}

/** packs.test: validate and run the vectors now, and keep the result. */
function testOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  P().ensure(app);
  const rec = packRec(app, util.str(p, 'pack', ''));
  const res = P().run(app, P().bodyOf(rec), util.today(app));
  store(app, rec, res);
  L('lib_audit').note(ctx, { collection: 'rule_packs', record: rec.id, summary: 'Tested rule pack ' + rec.getString('code') + ' ' + rec.getString('version') + ': ' + res.vec.passed + ' of ' + res.vec.total + ' vectors pass' });
  return { pack: row(app.findRecordById('rule_packs', rec.id)), readiness: res.ready, vectors: res.vec, problems: res.problems.filter((x) => x.level === 'error').slice(0, 30) };
}

/**
 * packs.draft: a new draft version from the whole pack object (people and
 * your AI agent). It never becomes active here: a person activates it with
 * their PIN once nothing is unknown and every vector passes.
 */
function draftOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  P().ensure(app);
  const body = util.obj(p, 'body');
  if (body === undefined) throw util.fail(400, 'body is the whole pack object as JSON (code, version, level, country, domains, data, sources, unknowns, vectors). Start from packs.get.', 'missing_param', { param: 'body' });
  for (const k of ['code', 'version', 'level', 'country', 'name']) if (typeof body[k] !== 'string' || body[k].trim() === '') throw util.fail(400, 'body.' + k + ' is required.', 'invalid_param', { param: 'body' });
  if (!/^[a-z]{2}(-[a-z0-9]{2,8}){0,2}$/.test(body.code)) throw util.fail(400, 'body.code is the country code, then the state and city parts (us-ny-nyc).', 'invalid_param', { param: 'body' });
  if (body.version.length > 40) throw util.fail(400, 'body.version is at most 40 characters.', 'invalid_param', { param: 'body' });
  if (util.findOne(app, 'rule_packs', 'code = {:c} && version = {:v}', { c: body.code, v: body.version }) !== null) throw util.fail(409, body.code + ' ' + body.version + ' already exists: give the draft a new version.', 'version_exists');
  const existing = util.findOne(app, 'rule_packs', 'code = {:c}', { c: body.code });
  if (existing !== null && (existing.getString('country') !== String(body.country).toUpperCase() || existing.getString('level') !== body.level)) throw util.fail(400, body.code + ' is a ' + existing.getString('level') + ' pack of ' + existing.getString('country') + '.', 'invalid_param', { param: 'body' });
  const from = util.str(p, 'pack', '');
  if (from !== '') {
    const base = packRec(app, from);
    if (base.getString('code') !== body.code) throw util.fail(400, 'pack names ' + base.getString('code') + ' but the body is ' + body.code + '.', 'invalid_param', { param: 'pack' });
  }
  body.status = 'draft';
  const note = util.text(p, 'note', 2000, '');
  const rec = util.newRecord(app, 'rule_packs');
  P().setBody(rec, body);
  if (note !== '') rec.set('notes', util.clip((body.notes ? body.notes + ' ' : '') + note, 4000));
  rec.set('status', 'draft');
  rec.set('built_in', false);
  rec.set('made_by', ctx.isAgent ? 'agent' : 'person');
  rec.set('made_by_name', ctx.isAgent ? 'Your AI agent' : util.clip(ctx.name || '', 120));
  app.save(rec);
  const res = P().run(app, P().bodyOf(rec), util.today(app));
  store(app, rec, res);
  // The work an ask was waiting for has arrived: close the asks on every version of the code.
  if (ctx.isAgent) {
    const by = [];
    for (const r of util.findMany(app, 'rule_packs', 'code = {:c}', '', 50, { c: body.code })) {
      const a = L('lib_agent').stateOf(r, JOB);
      if (L('lib_agent').end(app, r, JOB, 'drafted', 'Drafted ' + body.code + ' ' + body.version) && a !== null && a.by) by.push(a.by);
    }
    const n = { kind: 'agent', title: 'Your AI agent drafted ' + body.name + ' ' + body.version, body: res.ready.ok ? 'Every vector passes: review it and activate it with your PIN.' : 'Not ready yet: ' + res.ready.reasons.join('; ') + '.', link: '#/packs/' + rec.id, ref: 'rule_packs:' + rec.id };
    if (by.length > 0) L('lib_notify').notify(app, by, n);
    else L('lib_notify').toAdmins(app, n);
  }
  L('lib_audit').note(ctx, { collection: 'rule_packs', record: rec.id, summary: 'Drafted rule pack ' + body.code + ' ' + body.version + ' (' + res.vec.passed + ' of ' + res.vec.total + ' vectors pass)' });
  return { pack: row(app.findRecordById('rule_packs', rec.id)), readiness: res.ready, problems: res.problems.filter((x) => x.level === 'error').slice(0, 30) };
}

/**
 * packs.complete (people): fill a draft's unknowns from one source. A
 * built-in draft stays as shipped: the filled pack is a new version of it.
 */
function completeOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  P().ensure(app);
  const rec = packRec(app, util.str(p, 'pack', ''));
  if (rec.getString('status') !== 'draft') throw util.fail(409, 'Only a draft is completed.', 'not_draft');
  const values = util.obj(p, 'values');
  if (values === undefined || Object.keys(values).length === 0) throw util.fail(400, 'values is a JSON object of the unknowns you fill, by key (packs.get lists them).', 'missing_param', { param: 'values' });
  const title = util.squash(util.text(p, 'source_title', 300, ''));
  if (title === '') throw util.fail(400, 'source_title names where the values come from (a law, a tax office page, your accountant\'s letter).', 'missing_param', { param: 'source_title' });
  const url = util.str(p, 'source_url', '').trim();
  if (url !== '' && !/^https:\/\/\S+$/.test(url)) throw util.fail(400, 'source_url starts with https://', 'invalid_param', { param: 'source_url' });
  const body = P().bodyOf(rec);
  let filled;
  try {
    filled = C().fill(body, values, { title: title, url: url, retrieved: util.today(app), note: 'Given by ' + (ctx.name || 'a person') });
  } catch (err) {
    throw util.fail(400, String((err && err.message) || err), 'invalid_param', { param: 'values' });
  }
  let target = rec;
  if (rec.getBool('built_in')) {
    let n = 1;
    while (util.findOne(app, 'rule_packs', 'code = {:c} && version = {:v}', { c: body.code, v: body.version + '.p' + n }) !== null) n++;
    target = util.newRecord(app, 'rule_packs');
    filled.pack.version = body.version + '.p' + n;
    target.set('built_in', false);
    target.set('made_by', 'person');
    target.set('made_by_name', util.clip(ctx.name || '', 120));
    target.set('status', 'draft');
  }
  P().setBody(target, filled.pack);
  app.save(target);
  const res = P().run(app, P().bodyOf(target), util.today(app));
  store(app, target, res);
  L('lib_audit').note(ctx, { collection: 'rule_packs', record: target.id, summary: 'Filled ' + filled.filled.length + ' unknown' + (filled.filled.length === 1 ? '' : 's') + ' of ' + body.code + ' ' + filled.pack.version + ' from ' + util.clip(title, 120) });
  return { pack: row(app.findRecordById('rule_packs', target.id)), filled: filled.filled, left: filled.left, readiness: res.ready, vectors: { passed: res.vec.passed, failed: res.vec.failed, waiting: res.vec.waiting, total: res.vec.total } };
}

/** packs.activate (people, PIN): only when nothing is unknown, every value is sourced and every vector passes. */
function activateOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  P().ensure(app);
  const rec = packRec(app, util.str(p, 'pack', ''));
  if (rec.getString('status') === 'active') throw util.fail(409, 'This version is already active.', 'active');
  const res = P().run(app, P().bodyOf(rec), util.today(app));
  if (!res.ready.ok) throw util.fail(409, 'Not activated: ' + res.ready.reasons.join('; ') + '.', 'not_ready', { reasons: res.ready.reasons, vectors: { passed: res.vec.passed, failed: res.vec.failed, waiting: res.vec.waiting, total: res.vec.total } });
  let retired = [];
  app.runInTransaction((tx) => {
    retired = P().retireOverlapping(tx, rec.getString('code'), rec.getString('effective_from'), rec.getString('effective_to'), rec.id);
    const me = tx.findRecordById('rule_packs', rec.id);
    me.set('status', 'active');
    me.set('activated_by', util.clip(ctx.name || '', 120));
    me.set('activated_at', util.nowIso());
    me.set('vector_results', res.vec);
    me.set('vectors_passed', true);
    tx.save(me);
  });
  L('lib_audit').note(ctx, { collection: 'rule_packs', record: rec.id, summary: 'Activated rule pack ' + rec.getString('code') + ' ' + rec.getString('version') + ' (' + res.vec.passed + ' of ' + res.vec.total + ' vectors pass)' + (retired.length > 0 ? '; retired ' + retired.join(', ') : '') });
  try {
    L('lib_events').emit(ctx, 'pack.activated', { pack: rec.id, code: rec.getString('code'), version: rec.getString('version'), retired: retired });
  } catch (err) {
    console.error('[ro] pack.activated subscribers failed:', err);
  }
  return { pack: row(app.findRecordById('rule_packs', rec.id)), retired: retired };
}

/** packs.retire (people, PIN). */
function retireOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  P().ensure(app);
  const rec = packRec(app, util.str(p, 'pack', ''));
  if (rec.getString('status') !== 'active') throw util.fail(409, 'Only an active version is retired.', 'not_active');
  rec.set('status', 'retired');
  app.save(rec);
  L('lib_audit').note(ctx, { collection: 'rule_packs', record: rec.id, summary: 'Retired rule pack ' + rec.getString('code') + ' ' + rec.getString('version') });
  return { pack: row(rec) };
}

/** packs.discard (people): delete a draft a person or your AI agent made. */
function discardOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const rec = packRec(app, util.str(p, 'pack', ''));
  if (rec.getString('status') !== 'draft' || rec.getBool('built_in')) throw util.fail(409, 'Only a draft made by a person or your AI agent is discarded.', 'not_draft');
  app.delete(rec);
  L('lib_audit').note(ctx, { collection: 'rule_packs', record: rec.id, summary: 'Discarded draft ' + rec.getString('code') + ' ' + rec.getString('version') });
  return { ok: true };
}

/** packs.ask-check (people): ask your AI agent to check a pack against its sources (pack_update_check), once while an ask is open. */
function askCheckOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  P().ensure(app);
  const rec = packRec(app, util.str(p, 'pack', ''));
  const anchor = anchorOf(app, rec.getString('code'));
  const note = util.text(p, 'note', 2000, '');
  const x = L('lib_agent').ask(ctx, anchor, JOB, { note: note, defer: true });
  L('lib_audit').note(ctx, { collection: 'rule_packs', record: anchor.id, summary: (x.asked || x.waiting ? 'Asked your AI agent to check ' : 'Your AI agent is already checking ') + anchor.getString('code') + ' ' + anchor.getString('version'), after: { job: JOB, request: x.request || '' } });
  return { asked: x.asked === true, waiting: x.waiting === true, open: x.open === true, ask: L('lib_agent').view(app.findRecordById('rule_packs', anchor.id), JOB) };
}

/** packs.checked (your AI agent): the sources were read and nothing is drafted. Closes the ask; the person who asked is told. */
function checkedOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  if (!ctx.isAgent) throw util.fail(403, 'packs.checked is your AI agent\'s answer to a check.', 'not_permitted');
  const rec = packRec(app, util.str(p, 'pack', ''));
  const changed = util.oneOf(p, 'changed', ['no', 'unverified'], 'no');
  const note = util.text(p, 'note', 2000, '');
  if (util.squash(note) === '') throw util.fail(400, 'note: the sources you read (urls) and what you found or could not verify.', 'missing_param', { param: 'note' });
  const outcome = changed === 'unverified' ? 'unverified' : 'unchanged';
  const by = [];
  for (const r of util.findMany(app, 'rule_packs', 'code = {:c}', '', 50, { c: rec.getString('code') })) {
    const a = L('lib_agent').stateOf(r, JOB);
    if (L('lib_agent').end(app, r, JOB, outcome, note) && a !== null && a.by) by.push(a.by);
  }
  const title = outcome === 'unverified' ? 'Your AI agent could not verify every source of ' + rec.getString('name') : 'Your AI agent checked ' + rec.getString('name') + ': no change';
  if (by.length > 0) L('lib_notify').notify(app, by, { kind: 'agent', title: title, body: util.clip(note, 600), link: '#/packs/' + rec.id, ref: 'rule_packs:' + rec.id });
  L('lib_audit').note(ctx, { collection: 'rule_packs', record: rec.id, summary: title });
  return { pack: rec.id, outcome: outcome, ask: L('lib_agent').view(app.findRecordById('rule_packs', rec.id), JOB) };
}

/* ------------------------------------------------------- outlet-packs.* */

function levelView(app, code, level, day, applied) {
  if (code === '') return { level: level, code: '', name: '', status: 'none', id: '', version: '', effective_from: '', vectors: null, sources: 0, applied: null };
  const util = u();
  const act = P().active(app, code, day);
  const versions = P().versionsOf(app, code);
  const shown = act || versions[0] || null;
  if (shown === null) return { level: level, code: code, name: code, status: 'none', id: '', version: '', effective_from: '', vectors: null, sources: 0, applied: null };
  const rec = shown.id ? util.byId(app, 'rule_packs', shown.id) : null;
  const vr = rec !== null ? util.jsonOf(rec, 'vector_results', null) : null;
  return {
    level: level,
    code: code,
    name: shown.name,
    status: act !== null ? 'active' : shown.status,
    id: shown.id || '',
    version: shown.version,
    effective_from: shown.effective_from || '',
    vectors: vr ? { passed: vr.passed, failed: vr.failed, waiting: vr.waiting, total: vr.total } : null,
    sources: (shown.sources || []).length,
    unknowns: (shown.unknowns || []).length,
    applied: applied[code] || null,
  };
}

/** City packs an outlet may choose (under its state pack, else its country pack). */
function cityChoices(app, outlet) {
  const util = u();
  const cc = outlet.getString('country');
  const st = P().stateCode(app, cc, outlet.getString('region'));
  const parent = st !== '' ? st : cc.toLowerCase();
  const out = {};
  for (const r of util.findMany(app, 'rule_packs', "level = 'city' && country = {:c} && parent = {:p}", 'code,-effective_from', 200, { c: cc, p: parent })) {
    const c = r.getString('code');
    if (out[c] === undefined || r.getString('status') === 'active') out[c] = { code: c, name: r.getString('name'), status: r.getString('status') };
  }
  for (const b of P().builtins()) if (b.pack.level === 'city' && b.pack.country === cc && b.pack.parent === parent && out[b.pack.code] === undefined) out[b.pack.code] = { code: b.pack.code, name: b.pack.name, status: b.ship };
  return Object.keys(out)
    .sort()
    .map((k) => out[k]);
}

const LABOUR_KEYS = ['normal_day_min', 'max_day_min', 'max_span_min', 'max_week_min', 'ot', 'holiday', 'min_rest_min', 'breaks', 'notice_days', 'notice_pay', 'minor'];

/** Changes to come: rates starting later (applied or not), bans starting later, labour steps. */
function pendingOf(app, outlet, s, today) {
  const util = u();
  const out = [];
  const classes = {};
  for (const c of util.findMany(app, 'tax_classes', '1=1', '', 0)) classes[c.id] = c.getString('code');
  const mine = util.findMany(app, 'tax_rates', 'outlet = {:o} && effective_from > {:d}', 'effective_from', 200, { o: outlet.id, d: today });
  for (const r of mine) out.push({ day: r.getString('effective_from'), kind: 'tax', label: r.getString('label') || r.getString('name'), class_code: classes[r.getString('class')] || '', rate_bp: r.getFloat('rate_bp'), mode: r.getString('mode'), code: r.getString('source'), applied: true });
  for (const r of C().taxRows(s)) {
    if (!((r.effective_from || '') > today)) continue;
    const done = mine.some((m) => m.getString('effective_from') === r.effective_from && m.getFloat('rate_bp') === r.rate_bp && classes[m.getString('class')] === r.class && m.getString('mode') === r.mode);
    if (!done) out.push({ day: r.effective_from, kind: 'tax', label: r.label || r.name, class_code: r.class, rate_bp: r.rate_bp, mode: r.mode, code: r.code, applied: false });
  }
  for (const opt of C().OPTIONS) for (const x of C().forbiddenIn(s, opt, today, {}).pending) out.push({ day: x.from, kind: 'fee', option: x.option, reason: x.reason, code: x.code, scope: x.scope });
  const lab = C().labourOf(s);
  if (s.length > 0) {
    const team = require(`${__hooks}/data/labour_rules.js`);
    const tp = (team.packs || {})[String(s[0].country || '').toUpperCase()];
    if (tp) {
      const changes = [].concat(tp.rules && tp.rules.changes ? tp.rules.changes : []);
      const reg = lab.jurisdiction && tp.regions ? tp.regions[lab.jurisdiction] : null;
      if (reg && reg.rules && reg.rules.changes) for (const c of reg.rules.changes) changes.push(c);
      for (const c of changes) if (c.from > today) for (const k of Object.keys(c.set || {})) if (LABOUR_KEYS.indexOf(k) >= 0) out.push({ day: c.from, kind: 'labour', key: k, value: c.set[k], code: lab.jurisdiction_from || s[0].code });
    }
  }
  out.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
  return out;
}

/** Plan counts for screens. */
function planView(pl) {
  return {
    from: pl.from,
    nothing: pl.nothing,
    tax: { add: pl.tax.add, end: pl.tax.end.map((e) => ({ id: e.id, label: e.label, class_code: e.class_code, rate_bp: e.rate_bp, mode: e.mode, new_to: e.new_to, source: e.source })), remove: pl.tax.remove.map((e) => ({ id: e.id, label: e.label, class_code: e.class_code, rate_bp: e.rate_bp, mode: e.mode, effective_from: e.effective_from, source: e.source })), same: pl.tax.same },
    fields: pl.fields,
    tenders: pl.tenders,
    legends: pl.legends,
    labour: pl.labour,
    notes: pl.notes,
  };
}

/** outlet-packs.get: an outlet's rules (Settings, Outlets, Rules). */
function rulesOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  P().ensure(app);
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const today = L('lib_outlets').today(app, outlet.id);
  const codes = P().codesOf(app, outlet);
  const s = P().stack(app, outlet.id, today);
  const history = util.findMany(app, 'outlet_packs', 'outlet = {:o}', '-applied_at,-created', 12, { o: outlet.id }).map(P().applyView);
  const applied = {};
  for (const h of history) if (h.status === 'applied' && applied[h.code] === undefined) applied[h.code] = { id: h.id, version: h.version, applied_at: h.applied_at, applied_by: h.applied_by, from: h.from };
  // The chain's codes are applied when the deepest is (one apply writes the whole chain).
  for (const h of history) if (h.status === 'applied') for (const x of (h.changes && h.changes.stack) || []) if (applied[x.code] === undefined) applied[x.code] = { id: h.id, version: x.version, applied_at: h.applied_at, applied_by: h.applied_by, from: h.from };
  const levels = [levelView(app, codes.country, 'country', today, applied), levelView(app, codes.state, 'state', today, applied), levelView(app, codes.city, 'city', today, applied)];
  const deepest = s.length > 0 ? s[s.length - 1] : null;
  let preview = null;
  if (deepest !== null && deepest.id) preview = planView(P().plan(app, outlet, P().chainFor(app, deepest, today), today));
  const conf = codes.rules.confirmations;
  const forbidden = C().forbiddenList(s, today, conf);
  const sc = util.jsonOf(outlet, 'service_charge', {}) || {};
  const auto = (sc.applies === 'always' || sc.applies === 'party') && Number(sc.rate_bp || 0) > 0;
  const domains = {};
  for (const d of C().DOMAINS) if (s.some((x) => (x.domains || []).indexOf(d) >= 0)) domains[d] = C().resolve(s, d, today, conf).values;
  const sources = [];
  for (const x of s)
    for (const src of x.sources || []) {
      const key = (src.url || '') + '|' + src.title;
      if (sources.every((y) => y.key !== key)) sources.push({ key: key, title: src.title, url: src.url || '', retrieved: src.retrieved, code: x.code });
    }
  return {
    outlet: { id: outlet.id, name: outlet.getString('name'), country: outlet.getString('country'), country_name: countryName(outlet.getString('country')), region: outlet.getString('region'), city: outlet.getString('city'), currency: outlet.getString('currency'), tax_mode: outlet.getString('tax_mode') },
    today: today,
    levels: levels,
    cities: cityChoices(app, outlet),
    stack: s.map((x) => ({ code: x.code, version: x.version, id: x.id || '', level: x.level })),
    domains: domains,
    forbidden: forbidden,
    service: { auto: auto, rate_bp: sc.rate_bp === undefined ? null : sc.rate_bp, applies: sc.applies || 'never', label: sc.label || '', blocked: auto ? P().serviceBlock(app, outlet.id, today) : null },
    confirmations: conf,
    needs: unique(forbidden.filter((f) => f.allow_if).map((f) => f.allow_if)),
    pending: pendingOf(app, outlet, s, today),
    preview: preview,
    up_to_date: preview === null ? true : preview.nothing,
    history: history,
    sources: sources,
    can: { apply: canFull(ctx), settings: canFull(ctx) },
  };
}

function unique(list) {
  return list.filter((x, i) => list.indexOf(x) === i);
}

/** The pack an apply or preview is about: the given one, else the deepest active pack of the outlet's stack. */
function targetOf(ctx, outlet, ref, day) {
  const util = u();
  const app = ctx.app;
  if (ref !== '') return packRec(app, ref);
  const s = P().stack(app, outlet.id, day);
  const deepest = s.length > 0 ? s[s.length - 1] : null;
  if (deepest === null || !deepest.id) throw util.fail(409, 'No active rule pack fits ' + outlet.getString('name') + ' yet.', 'no_pack');
  return app.findRecordById('rule_packs', deepest.id);
}

function fromOf(ctx, outlet, p) {
  const util = u();
  const today = L('lib_outlets').today(ctx.app, outlet.id);
  const from = util.day(p, 'from', today);
  if (from < today) throw util.fail(400, 'from is today (' + today + ') or later: rules never change days already traded.', 'invalid_param', { param: 'from' });
  return from;
}

/** outlet-packs.preview: what applying would change, without writing. */
function previewOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  P().ensure(app);
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const from = fromOf(ctx, outlet, p);
  const rec = targetOf(ctx, outlet, util.str(p, 'pack', ''), from);
  const body = P().bodyOf(rec);
  const bad = P().misfit(app, outlet, body);
  if (bad !== '') throw util.fail(409, bad, 'wrong_outlet');
  return { pack: row(rec), plan: planView(P().plan(app, outlet, P().chainFor(app, body, from), from)) };
}

/** outlet-packs.apply (people, PIN). */
function applyOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  P().ensure(app);
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const from = fromOf(ctx, outlet, p);
  const rec = targetOf(ctx, outlet, util.str(p, 'pack', ''), from);
  const res = P().apply(ctx, outlet.id, rec.id, from);
  if (!res.applied) {
    ctx.audited = true;
    return { applied: false, up_to_date: true, plan: planView(res.plan) };
  }
  const c = res.apply.counts;
  L('lib_audit').note(ctx, { collection: 'outlet_packs', record: res.apply.id, outlet: outlet.id, summary: 'Applied ' + rec.getString('name') + ' ' + rec.getString('version') + ' to ' + outlet.getString('name') + ' from ' + from + ': ' + c.tax_added + ' tax rows added, ' + (c.tax_ended + c.tax_removed) + ' ended, ' + c.fields + ' settings', after: { changes: res.apply.changes } });
  return { applied: true, apply: res.apply, plan: planView(res.plan) };
}

/** outlet-packs.undo (people, PIN). */
function undoOp(ctx, p) {
  const util = u();
  const res = P().undo(ctx, util.req(p, 'apply'));
  L('lib_audit').note(ctx, { collection: 'outlet_packs', record: res.apply.id, outlet: res.apply.outlet, summary: 'Undid ' + res.apply.code + ' ' + res.apply.version + (res.skipped.length > 0 ? ' (' + res.skipped.length + ' left as changed since)' : '') });
  return res;
}

/** outlet-packs.settings (people, PIN): the city pack and the confirmations a pack asks for. */
function settingsOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  P().ensure(app);
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const before = P().outletRules(app, outlet.id);
  const patch = {};
  if (util.has(p, 'city')) {
    const city = util.str(p, 'city', '').trim().toLowerCase();
    if (city !== '' && !cityChoices(app, outlet).some((c) => c.code === city)) throw util.fail(400, 'city is one of ' + (cityChoices(app, outlet).map((c) => c.code).join(', ') || 'no city pack for this outlet') + ', or empty.', 'invalid_param', { param: 'city' });
    patch.city = city;
  }
  if (util.has(p, 'fee_disclosed')) {
    const on = util.bool(p, 'fee_disclosed', false);
    const conf = Object.assign({}, before.confirmations);
    if (on) conf.fee_disclosed = { at: util.nowIso(), by_name: util.clip(ctx.name || '', 120) };
    else delete conf.fee_disclosed;
    patch.confirmations = conf;
  }
  if (Object.keys(patch).length === 0) throw util.fail(400, 'Give city or fee_disclosed.', 'missing_param');
  const rec = P().setRules(app, outlet.id, patch, ctx.name || '');
  const after = P().outletRules(app, outlet.id);
  L('lib_audit').note(ctx, { collection: 'outlet_rules', record: rec.id, outlet: outlet.id, summary: 'Rules of ' + outlet.getString('name') + ': ' + (patch.city !== undefined ? 'city pack ' + (patch.city || 'none') : '') + (patch.confirmations !== undefined ? (patch.city !== undefined ? '; ' : '') + (after.confirmations.fee_disclosed ? 'the menu shows the service charge' : 'the menu no longer shows the service charge') : ''), before: before, after: after });
  return { city: after.city, confirmations: after.confirmations };
}

/** outlet-packs.resolve: one domain merged over the outlet's stack on a day. */
function resolveOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const domain = util.oneOf(p, 'domain', C().DOMAINS, '');
  if (domain === '') throw util.fail(400, 'domain is one of ' + C().DOMAINS.join(', ') + '.', 'missing_param', { param: 'domain' });
  const day = util.day(p, 'day', L('lib_outlets').today(app, outlet.id));
  const s = P().stack(app, outlet.id, day);
  const r = C().resolve(s, domain, day, P().outletRules(app, outlet.id).confirmations);
  return { outlet: outlet.id, domain: domain, day: day, stack: s.map((x) => ({ code: x.code, version: x.version, level: x.level })), values: r.values, from: r.from };
}

/** outlet-packs.check: is an option forbidden at the outlet on a day (and why, with the source)? */
function checkOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const option = util.oneOf(p, 'option', C().OPTIONS, '');
  if (option === '') throw util.fail(400, 'option is one of ' + C().OPTIONS.join(', ') + '.', 'missing_param', { param: 'option' });
  const day = util.day(p, 'day', L('lib_outlets').today(app, outlet.id));
  const scope = util.str(p, 'scope', '').trim().toLowerCase();
  return Object.assign({ outlet: outlet.id, day: day }, P().forbidden(app, outlet.id, option, day, scope));
}

module.exports = {
  JOB: JOB,
  listOp: listOp,
  getOp: getOp,
  testOp: testOp,
  draftOp: draftOp,
  completeOp: completeOp,
  activateOp: activateOp,
  retireOp: retireOp,
  discardOp: discardOp,
  askCheckOp: askCheckOp,
  checkedOp: checkedOp,
  rulesOp: rulesOp,
  previewOp: previewOp,
  applyOp: applyOp,
  undoOp: undoOp,
  settingsOp: settingsOp,
  resolveOp: resolveOp,
  checkOp: checkOp,
};
