/// <reference path="../pb_data/types.d.ts" />
/**
 * Qualification (QUALIFY.md): every person passes a cheap screen before any
 * research, writing or sending is spent on them. Fewer good people beats
 * more weak ones; the same topic is never a reason to contact someone.
 *
 * The screen (people.qualify, your AI agent): four checks, each pass or
 * fail with a one-line reason and its page:
 *   uses_it      public evidence they would use or buy what the goal offers
 *   reachable    a realistic chance they read and answer a cold email
 *   no_conflict  not a competitor, a large AI lab or big tech, an investor,
 *                press or an analyst, nor contacted in another outreach
 *   email_ok     an address they published themselves
 * plus a score 0 to 100 (how likely they reply AND the reply moves the
 * goal; band high 75+, medium 60 to 74, low under 60). Enforced here: a
 * keep needs all four checks passed and the outreach's threshold; a failed
 * no_conflict is always a drop; a person with a record can only be dropped
 * again (research never rates anyone up).
 *
 * Code drops before any agent run (codeReason): email or website domains
 * and exact company names on the outreach's competitor list or its
 * large-company list. People kept by you are never dropped by code.
 *
 * outreaches.targeting: { threshold 40..90, competitors [{value, kind
 * domain|name, by you|agent, at}], exclude {competitors, big_tech,
 * public_figures, investors, press}, large_companies [domains or names] }.
 */

const CHECKS = ['uses_it', 'reachable', 'no_conflict', 'email_ok'];
const CHECK_LABELS = { uses_it: 'Uses it', reachable: 'Reachable', no_conflict: 'No conflict', email_ok: 'Published email' };
const EXCLUDES = ['competitors', 'big_tech', 'public_figures', 'investors', 'press'];
const EXCLUDE_LABELS = { competitors: 'Competitors', big_tech: 'Large AI labs and big tech staff', public_figures: 'Public figures', investors: 'Investors', press: 'Press and analysts' };
const DEFAULT_THRESHOLD = 60;
/** The large AI labs and big tech domains every new outreach starts with (editable per outreach). */
const LARGE = ['openai.com', 'anthropic.com', 'google.com', 'deepmind.com', 'deepmind.google', 'microsoft.com', 'github.com', 'meta.com', 'fb.com', 'apple.com', 'amazon.com', 'nvidia.com', 'x.ai', 'mistral.ai', 'cohere.com', 'ibm.com', 'oracle.com', 'salesforce.com', 'bytedance.com', 'tiktok.com', 'baidu.com', 'alibaba-inc.com', 'tencent.com', 'perplexity.ai', 'stability.ai', 'inflection.ai', 'character.ai'];
/** Where people stand who skipped the screen (before it existed): Not checked when they have no record. */
const PAST_SCREEN = ['qualified', 'researching', 'drafting', 'review', 'scheduled'];
/** Batch size of the screen (qualify_people). */
const BATCH = 10;

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}

function band(score) {
  return score >= 75 ? 'high' : score >= 60 ? 'medium' : 'low';
}

/* ------------------------------------------------------------ targeting */

/** A list entry as stored: a domain (lowercase, no scheme or path) or a name. */
function entryOf(raw) {
  const v = String(raw === null || raw === undefined ? '' : raw).trim();
  const host = v.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0];
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) && v.indexOf(' ') < 0) return { value: host, kind: 'domain' };
  return { value: L('lib_util').squash(v), kind: 'name' };
}

function defaults() {
  return { threshold: DEFAULT_THRESHOLD, competitors: [], exclude: { competitors: true, big_tech: true, public_figures: true, investors: true, press: true }, large_companies: LARGE.slice() };
}

/** The outreach's targeting, every key present. */
function targetingOf(o) {
  const u = L('lib_util');
  const raw = (o ? u.jsonOf(o, 'targeting', {}) : {}) || {};
  const d = defaults();
  const t = typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const exclude = {};
  for (const k of EXCLUDES) exclude[k] = t.exclude && typeof t.exclude[k] === 'boolean' ? t.exclude[k] : true;
  return {
    threshold: Number.isInteger(t.threshold) && t.threshold >= 40 && t.threshold <= 90 ? t.threshold : d.threshold,
    competitors: (Array.isArray(t.competitors) ? t.competitors : []).filter((c) => c && typeof c.value === 'string' && c.value !== '').map((c) => ({ value: c.value, kind: c.kind === 'domain' ? 'domain' : 'name', by: c.by === 'agent' ? 'agent' : 'you', at: String(c.at || '') })),
    exclude: exclude,
    large_companies: Array.isArray(t.large_companies) ? t.large_companies.filter((x) => typeof x === 'string' && x !== '') : d.large_companies,
  };
}

function targetingView(app, o) {
  const t = targetingOf(o);
  return Object.assign({ outreach: o ? o.id : '' }, t, { exclude_labels: EXCLUDE_LABELS, large_default: LARGE, checks: CHECK_LABELS });
}

/** targeting.get: the outreach's threshold, competitors, exclusions and large companies. */
function get(ctx, p) {
  const u = L('lib_util');
  return { targeting: targetingView(ctx.app, L('lib_outreach').ref(ctx.app, u.req(p, 'outreach'))) };
}

function saveTargeting(ctx, o, t, summary) {
  const app = ctx.app;
  o.set('targeting', t);
  app.save(o);
  L('lib_bus').touch('outreaches');
  L('lib_activity').write(ctx, { verb: 'targeting_changed', outreach: o, value: summary });
  const dropped = sweep(ctx, app.findRecordById('outreaches', o.id), null);
  L('lib_audit').note(ctx, { collection: 'outreaches', record: o.id, summary: 'Targeting of ' + o.getString('name') + ': ' + summary + (dropped > 0 ? ' (' + dropped + ' not a fit by code)' : '') });
  return dropped;
}

function listParam(u, p, name, max) {
  const raw = u.list(p, name);
  const out = [];
  for (const x of raw) {
    const v = x && typeof x === 'object' ? x.value : x;
    const e = entryOf(v);
    if (e.value === '') continue;
    if (e.value.length > 200) throw u.fail(400, name + ': each entry is at most 200 characters.', 'invalid_param', { param: name });
    if (!out.some((y) => y.value.toLowerCase() === e.value.toLowerCase())) out.push(e);
  }
  if (out.length > max) throw u.fail(400, name + ' takes at most ' + max + ' entries.', 'invalid_param', { param: name });
  return out;
}

/** targeting.update (people): threshold, competitors (the whole list), exclude toggles, large companies; people not yet contacted who now match are dropped by code. */
function update(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const o = L('lib_outreach').ref(app, u.req(p, 'outreach'));
  const t = targetingOf(o);
  const changed = [];
  if (u.has(p, 'threshold')) {
    const n = u.num(p, 'threshold', { whole: true, min: 40, max: 90 });
    if (n === null) throw u.fail(400, 'threshold is a whole number from 40 to 90.', 'invalid_param', { param: 'threshold' });
    t.threshold = n;
    changed.push('threshold ' + n);
  }
  if (u.has(p, 'competitors')) {
    const next = listParam(u, p, 'competitors', 200);
    t.competitors = next.map((e) => {
      const was = t.competitors.find((c) => c.value.toLowerCase() === e.value.toLowerCase());
      return was || { value: e.value, kind: e.kind, by: ctx.isAgent ? 'agent' : 'you', at: u.nowIso() };
    });
    changed.push('competitors');
  }
  if (u.has(p, 'exclude')) {
    const raw = u.obj(p, 'exclude');
    for (const k of Object.keys(raw)) {
      if (EXCLUDES.indexOf(k) < 0) throw u.fail(400, 'exclude takes: ' + EXCLUDES.join(', ') + ' (true or false).', 'invalid_param', { param: 'exclude' });
      if (typeof raw[k] !== 'boolean') throw u.fail(400, 'exclude.' + k + ' is true or false.', 'invalid_param', { param: 'exclude' });
      t.exclude[k] = raw[k];
    }
    changed.push('exclusions');
  }
  if (u.has(p, 'large_companies')) {
    t.large_companies = listParam(u, p, 'large_companies', 500).map((e) => e.value);
    changed.push('large companies');
  }
  if (changed.length === 0) throw u.fail(400, 'Nothing to change: give threshold, competitors, exclude or large_companies.', 'missing_param');
  const dropped = saveTargeting(ctx, o, t, changed.join(', '));
  return { targeting: targetingView(app, app.findRecordById('outreaches', o.id)), dropped: dropped };
}

/** Add one competitor (targeting.add-competitor; people.qualify --competitor; a suggestion). Answers whether it was new. */
function addCompetitorTo(ctx, o, value) {
  const u = L('lib_util');
  const e = entryOf(value);
  if (e.value === '' || e.value.length > 200) throw u.fail(400, 'competitor is a company, a product or a domain (200 characters at most).', 'invalid_param', { param: 'value' });
  const t = targetingOf(o);
  if (t.competitors.some((c) => c.value.toLowerCase() === e.value.toLowerCase())) return { added: false, dropped: 0 };
  const before = { competitors: t.competitors.slice() };
  t.competitors.push({ value: e.value, kind: e.kind, by: ctx.isAgent ? 'agent' : 'you', at: u.nowIso() });
  const dropped = saveTargeting(ctx, o, t, (ctx.isAgent ? 'your AI agent added the competitor ' : 'added the competitor ') + e.value);
  // Exclusions your AI agent adds (or a suggestion applied) are in the change log, with Undo.
  if (ctx.isAgent || ctx.actor === 'app' || ctx.logChange === true) L('lib_changes').log(ctx, o, 'exclusions', 'targeting', 'Ruled out the competitor ' + e.value + (dropped > 0 ? ' (' + dropped + (dropped === 1 ? ' person' : ' people') + ' not a fit)' : ''), before, { competitors: t.competitors }, '', ctx.logChange === true ? 'suggestion' : 'agent');
  return { added: true, dropped: dropped };
}

/** targeting.add-competitor: one competitor (your AI agent marks the ones it identifies). */
function addCompetitor(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const o = L('lib_outreach').ref(app, u.req(p, 'outreach'));
  const r = addCompetitorTo(ctx, o, u.req(p, 'value', 'openclaw.ai'));
  return Object.assign({ targeting: targetingView(app, app.findRecordById('outreaches', o.id)) }, r);
}

/* ------------------------------------------------------------ code check */

function domainsOf(person) {
  return domainsOfFields(person.getString('email_norm'), person.getString('website'));
}

function domainsOfFields(email, website) {
  const N = L('lib_norm');
  const out = [];
  const e = String(email || '').toLowerCase();
  if (e.indexOf('@') > 0) out.push(e.split('@')[1]);
  const w = String(website || '');
  if (w !== '') {
    const d = String(N.domain(w) || '').toLowerCase().replace(/^www\./, '');
    if (d !== '' && out.indexOf(d) < 0) out.push(d);
  }
  return out;
}

function onList(list, domains, company) {
  const c = L('lib_util').squash(company || '').toLowerCase();
  for (const raw of list) {
    const e = typeof raw === 'string' ? entryOf(raw) : raw;
    if (e.kind === 'domain') {
      for (const d of domains) if (d === e.value || d.endsWith('.' + e.value)) return e.value;
    } else if (c !== '' && c === e.value.toLowerCase()) return e.value;
  }
  return '';
}

/** Why code rules this person out ('' = it does not): a competitor or a large company, by domain or exact company name. */
function codeReason(t, person) {
  const q = recordOf(person);
  if (q !== null && q.kept_by === 'you') return '';
  return codeReasonOf(t, domainsOf(person), person.getString('company'));
}

/** codeReason for a row not saved yet: { email, website, company }. */
function codeReasonRow(t, row) {
  return codeReasonOf(t, domainsOfFields(row.email, row.website), row.company);
}

function codeReasonOf(t, domains, company) {
  if (t.exclude.competitors) {
    const hit = onList(t.competitors, domains, company);
    if (hit !== '') return 'Competitor on your list (' + hit + ')';
  }
  if (t.exclude.big_tech) {
    const hit = onList(t.large_companies, domains, company);
    if (hit !== '') return 'Large AI lab or big tech company (' + hit + ')';
  }
  return '';
}

/** Close a person as not a fit (cancels every unsent email); the record keeps any score and checks it had. */
function close(ctx, person, record, verb, reason) {
  const app = ctx.app;
  L('lib_emails').cancelUnsent(app, person, reason, true);
  person.set('qualify', record);
  app.save(person);
  L('lib_stage').move(ctx, person, 'not_a_fit', { verb: verb, reason: reason });
}

/** Drop by code the people of an outreach (or `ids`) not yet contacted who match its lists. Answers how many. */
function sweep(ctx, o, ids) {
  const u = L('lib_util');
  const S = L('lib_stage');
  const app = ctx.app;
  const t = targetingOf(o);
  const st = u.inList(S.UNSENT, 's');
  let rows = u.rows(app, "SELECT id FROM people WHERE outreach = {:o} AND first_sent_at = '' AND stage IN (" + st.sql + ')', { id: '' }, Object.assign({ o: o.id }, st.bind)).map((r) => r.id);
  if (ids) rows = rows.filter((id) => ids.indexOf(id) >= 0);
  const actx = Object.assign({}, ctx, { actor: 'app', isAgent: false });
  let n = 0;
  for (const id of rows) {
    const person = app.findRecordById('people', id);
    const reason = codeReason(t, person);
    if (reason === '') continue;
    const prev = recordOf(person) || {};
    close(actx, person, Object.assign({}, prev, { verdict: 'drop', by: 'app', code: true, reason: reason, at: u.nowIso() }), 'not_a_fit', reason);
    L('lib_agent').patch(app, person, 'qualify_people', { done_at: u.nowIso() });
    n++;
  }
  return n;
}

/* --------------------------------------------------------------- record */

/** The person's screen record, or null ("Not checked"). */
function recordOf(person) {
  const r = L('lib_util').jsonOf(person, 'qualify', null);
  return r && typeof r === 'object' && !Array.isArray(r) && r.verdict ? r : null;
}

/** Is the person kept (passed the screen, or kept anyway by you)? */
function isKept(person) {
  const r = recordOf(person);
  return r !== null && r.verdict === 'keep';
}

/** Check the four checks and the score; answers { score, band, checks, failed }. */
function checksOf(u, raw, scoreRaw, where) {
  const w = where || '';
  if (raw === null || raw === undefined || typeof raw !== 'object' || Array.isArray(raw)) throw u.fail(400, w + 'checks is {"uses_it":{"pass":true,"reason":"...","url":"..."},"reachable":{...},"no_conflict":{...},"email_ok":{...}}.', 'invalid_param', { param: 'checks' });
  u.keysOnly(raw, CHECKS, w + 'checks');
  const checks = {};
  for (const k of CHECKS) {
    const c = raw[k];
    if (c === undefined || c === null || typeof c !== 'object' || Array.isArray(c)) throw u.fail(400, w + 'checks.' + k + ' is missing: every person gets all four checks (' + CHECKS.join(', ') + ').', 'invalid_param', { param: 'checks' });
    u.keysOnly(c, ['pass', 'reason', 'url'], w + 'checks.' + k);
    if (typeof c.pass !== 'boolean') throw u.fail(400, w + 'checks.' + k + '.pass is true or false.', 'invalid_param', { param: 'checks' });
    const reason = u.squash(String(c.reason || ''));
    if (reason === '' || reason.length > 300) throw u.fail(400, w + 'checks.' + k + '.reason is one line (300 characters at most).', 'invalid_param', { param: 'checks' });
    const url = String(c.url || '').trim();
    if (url !== '' && (!/^https?:\/\/\S+$/i.test(url) || url.length > 500)) throw u.fail(400, w + 'checks.' + k + '.url is the page it rests on (http or https).', 'invalid_param', { param: 'checks' });
    checks[k] = url !== '' ? { pass: c.pass, reason: reason, url: url } : { pass: c.pass, reason: reason };
  }
  const score = typeof scoreRaw === 'number' ? scoreRaw : Number(String(scoreRaw === undefined || scoreRaw === null ? '' : scoreRaw).trim());
  if (!Number.isInteger(score) || score < 0 || score > 100) throw u.fail(400, w + 'score is a whole number from 0 to 100: how likely they reply AND the reply moves the goal.', 'invalid_param', { param: 'score' });
  return { score: score, band: band(score), checks: checks, failed: CHECKS.filter((k) => !checks[k].pass) };
}

/** Refuse a keep that the rules do not allow; answers '' when it may stand. */
function keepRefusal(c, threshold) {
  if (c.failed.length > 0) return 'A keep needs all four checks passed; ' + c.failed.join(', ') + ' failed' + (c.failed.indexOf('no_conflict') >= 0 ? ' (a conflict is always a drop)' : '') + '. Use --verdict drop.';
  if (c.score < threshold) return 'A keep needs a score of at least ' + threshold + ' (this one: ' + c.score + '). Use --verdict drop: fewer good people beats more weak ones.';
  return '';
}

function dropReason(record, threshold) {
  if (record.failed && record.failed.length > 0) {
    const first = record.checks[record.failed[0]];
    return 'Failed: ' + record.failed.map((k) => CHECK_LABELS[k]).join(', ') + (first ? ' (' + first.reason + ')' : '');
  }
  if (record.score < threshold) return 'Score ' + record.score + ' under ' + threshold;
  return record.reason || 'Not a fit';
}

/**
 * people.qualify (your AI agent): the screen of one person. keep: all four
 * checks passed and the score reaches the threshold; the person moves to
 * Qualified (people in a later stage stay where they are). drop: the
 * person is not a fit and every unsent email is cancelled. A person who
 * has a record can only be dropped again.
 */
function qualify(ctx, p) {
  const u = L('lib_util');
  const S = L('lib_stage');
  const app = ctx.app;
  const person = L('lib_people').ref(app, u.req(p, 'person'));
  L('lib_agent').checkRequest(ctx, p, person, ['qualify_people']);
  const who = L('lib_activity').who(person);
  const st = person.getString('stage');
  if (person.getString('first_sent_at') !== '' || S.UNSENT.indexOf(st) < 0) throw u.fail(409, who + (S.isClosed(st) ? ' is closed already (' + st.replace(/_/g, ' ') + ').' : ' was contacted already; the screen is for people not yet contacted.'), 'wrong_stage', { stage: st });
  const verdict = u.oneOf(p, 'verdict', ['keep', 'drop'], '');
  if (verdict === '') throw u.fail(400, 'verdict is keep or drop.', 'missing_param', { param: 'verdict' });
  const prev = recordOf(person);
  // A drop in short: --failed <check> --reason "..." (the score and the other checks are not needed to rule someone out).
  const failedKey = u.oneOf(p, 'failed', CHECKS, '');
  let c = null;
  if (verdict === 'drop' && failedKey !== '' && !u.has(p, 'checks')) {
    const why = u.squash(u.text(p, 'reason', 300, ''));
    if (why === '') throw u.fail(400, 'reason is required with --failed: one line on what you saw.', 'missing_param', { param: 'reason' });
    const url = u.str(p, 'url', '');
    if (url !== '' && !/^https?:\/\/\S+$/i.test(url)) throw u.fail(400, 'url is the page it rests on (http or https).', 'invalid_param', { param: 'url' });
    const score = u.has(p, 'score') ? u.int(p, 'score', 0, 0, 100) : prev !== null ? prev.score : 0;
    const checks = {};
    checks[failedKey] = url !== '' ? { pass: false, reason: why, url: url } : { pass: false, reason: why };
    c = { score: score, band: band(score), checks: checks, failed: [failedKey] };
  } else {
    if (verdict === 'drop' && !u.has(p, 'checks')) throw u.fail(400, 'A drop needs --failed <' + CHECKS.join('|') + '> --reason "...", or --score and --checks with every check.', 'missing_param', { param: 'failed' });
    c = checksOf(u, u.obj(p, 'checks'), p.score, '');
  }
  // People the user gave (added or imported): the user gave the address, so email_ok passes.
  if (['added', 'imported'].indexOf(person.getString('source')) >= 0 && person.getString('email_norm') !== '' && c.checks.email_ok && c.checks.email_ok.pass === false) {
    c.checks.email_ok = { pass: true, reason: 'The user gave this address' };
    c.failed = c.failed.filter((k) => k !== 'email_ok');
  }
  if (verdict === 'keep' && prev !== null) throw u.fail(409, who + ' was screened already (score ' + prev.score + '); a second check can only drop them (--verdict drop with the failed check).', 'screened_already');
  const o = app.findRecordById('outreaches', person.getString('outreach'));
  const competitor = u.str(p, 'competitor', '');
  if (competitor !== '') addCompetitorTo(ctx, o, competitor);
  const t = targetingOf(app.findRecordById('outreaches', o.id));
  if (verdict === 'keep') {
    const why = keepRefusal(c, t.threshold);
    if (why !== '') throw u.fail(400, why, 'keep_refused', { failed: c.failed, score: c.score, threshold: t.threshold });
  }
  // A published address found during the screen.
  const email = L('lib_norm').email(u.str(p, 'email', ''));
  if (email !== '' && person.getString('email_norm') === '') {
    L('lib_people').checkNewEmail(ctx, person, email);
    person.set('email', email);
    person.set('email_norm', email);
    person.set('domain', L('lib_norm').workDomain(email));
  }
  const fresh = person;
  const record = { verdict: verdict, score: c.score, band: c.band, checks: c.checks, failed: c.failed, threshold: t.threshold, by: ctx.isAgent ? 'agent' : 'you', at: u.nowIso() };
  const code = verdict === 'keep' ? codeReason(t, fresh) : '';
  if (verdict === 'drop' || code !== '') {
    if (code !== '') Object.assign(record, { verdict: 'drop', code: true, reason: code });
    const reason = code !== '' ? code : dropReason(record, t.threshold);
    close(ctx, fresh, record, 'not_a_fit', reason);
  } else {
    fresh.set('qualify', record);
    if (st === 'queued' || st === 'qualifying') {
      app.save(fresh);
      S.move(ctx, fresh, 'qualified', { verb: 'qualified', label: String(c.score) });
    } else {
      // Checked later (Check fit): the person stays where they are, now with a score.
      if (fresh.getString('qualified_at') === '') fresh.set('qualified_at', u.nowIso());
      app.save(fresh);
      L('lib_activity').write(ctx, { verb: 'qualified', person: fresh, label: String(c.score) });
    }
  }
  L('lib_agent').patch(app, fresh, 'qualify_people', { done_at: u.nowIso() });
  L('lib_agent').afterPerson(ctx, fresh);
  L('lib_agent').tick(ctx);
  L('lib_audit').note(ctx, { collection: 'people', record: fresh.id, summary: 'Screened ' + who + ': ' + record.verdict + ', score ' + c.score });
  const now = app.findRecordById('people', fresh.id);
  return { person: fresh.id, name: now.getString('name'), verdict: record.verdict, score: c.score, band: c.band, failed: c.failed, stage: now.getString('stage'), reason: record.verdict === 'drop' ? now.getString('closed_reason') : '' };
}

/** people.keep (people): Keep anyway: a person ruled out goes to Qualified, by you (code never drops them again). */
function keep(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const person = L('lib_people').ref(app, u.req(p, 'person'));
  if (person.getString('stage') !== 'not_a_fit') throw u.fail(409, L('lib_activity').who(person) + ' is not ruled out (' + person.getString('stage').replace(/_/g, ' ') + ').', 'not_dropped');
  if (person.getString('first_sent_at') !== '') throw u.fail(409, L('lib_activity').who(person) + ' was contacted already.', 'sent_already');
  const prev = recordOf(person) || {};
  person.set('qualify', Object.assign({}, prev, { verdict: 'keep', kept_by: 'you', kept_at: u.nowIso() }));
  app.save(person);
  L('lib_stage').move(ctx, person, 'qualified', { verb: 'kept' });
  L('lib_agent').tick(ctx);
  L('lib_audit').note(ctx, { collection: 'people', record: person.id, summary: 'Kept ' + L('lib_activity').who(person) + ' anyway' });
  return { person: L('lib_people').row(app, app.findRecordById('people', person.id), {}) };
}

/** Drop one person not yet contacted (people.drop, people.bulk drop). */
function dropOne(ctx, person) {
  const u = L('lib_util');
  const S = L('lib_stage');
  const who = L('lib_activity').who(person);
  if (person.getString('first_sent_at') !== '' || S.UNSENT.indexOf(person.getString('stage')) < 0) throw u.fail(409, who + (S.isClosed(person.getString('stage')) ? ' is closed already.' : ' was contacted already: stop them instead.'), 'wrong_stage');
  const prev = recordOf(person) || {};
  close(ctx, person, Object.assign({}, prev, { verdict: 'drop', by: 'you', reason: 'Dropped by you', at: u.nowIso(), kept_by: '' }), 'dropped', 'Dropped by you');
  L('lib_agent').patch(ctx.app, person, 'qualify_people', { done_at: u.nowIso() });
  L('lib_agent').afterPerson(ctx, person);
}

/** people.drop (people): not a fit, by you; every unsent email is cancelled. */
function drop(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const person = L('lib_people').ref(app, u.req(p, 'person'));
  dropOne(ctx, person);
  L('lib_agent').tick(ctx);
  L('lib_audit').note(ctx, { collection: 'people', record: person.id, summary: 'Dropped ' + L('lib_activity').who(person) });
  return { person: L('lib_people').row(app, app.findRecordById('people', person.id), {}) };
}

/** People of an outreach with no screen record, not yet contacted and not closed ("Not checked"). */
function uncheckedIds(app, outreachId) {
  const u = L('lib_util');
  const S = L('lib_stage');
  const st = u.inList(S.UNSENT.filter((s) => s !== 'qualifying'), 's');
  return u
    .rows(app, "SELECT id FROM people WHERE outreach = {:o} AND first_sent_at = '' AND stage IN (" + st.sql + ") AND (qualify = '' OR qualify IS NULL OR NOT json_valid(qualify) OR COALESCE(json_extract(qualify, '$.verdict'), '') = '') ORDER BY created, id", { id: '' }, Object.assign({ o: outreachId }, st.bind))
    .map((r) => r.id);
}

/**
 * people.check-fit (people): ask your AI agent to screen people with no
 * record (--people, or every one of --outreach): batches of 10, the first
 * at once. Whoever fails has their unsent emails cancelled.
 */
function checkFit(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  let ids = u.ids(p, 'people', 500);
  let o = null;
  if (ids !== undefined && ids.length > 0) {
    const first = u.byId(app, 'people', ids[0]);
    if (first === null) throw u.fail(404, 'One of the people no longer exists (' + ids[0] + ').', 'not_found', { param: 'people' });
    o = app.findRecordById('outreaches', first.getString('outreach'));
  } else o = L('lib_outreach').ref(app, u.req(p, 'outreach'));
  const open = uncheckedIds(app, o.id);
  const want = ids !== undefined && ids.length > 0 ? ids.filter((id) => open.indexOf(id) >= 0) : open;
  if (ids !== undefined && ids.some((id) => { const x = u.byId(app, 'people', id); return x !== null && x.getString('outreach') !== o.id; })) throw u.fail(400, 'Choose people of one outreach.', 'invalid_param', { param: 'people' });
  if (want.length === 0) throw u.fail(409, 'Everyone here was checked already (or contacted).', 'nothing_to_do');
  if (['archived', 'done'].indexOf(o.getString('status')) >= 0) throw u.fail(409, o.getString('name') + ' is ' + o.getString('status') + '.', o.getString('status'));
  // Code first: people on the lists never reach your AI agent.
  const dropped = sweep(ctx, o, want);
  const left = uncheckedIds(app, o.id).filter((id) => want.indexOf(id) >= 0);
  let agent = null;
  if (left.length > 0) agent = L('lib_agent').wantQualify(ctx, app.findRecordById('outreaches', o.id), 'ask', left);
  L('lib_audit').note(ctx, { collection: 'outreaches', record: o.id, summary: 'Asked your AI agent to check the fit of ' + left.length + ' people in ' + o.getString('name') + (dropped > 0 ? ' (' + dropped + ' not a fit by code)' : '') });
  return { outreach: o.id, asked: left.length, people: left, dropped: dropped, ruled_out: want.filter((id) => left.indexOf(id) < 0), agent: agent };
}

/* ------------------------------------------------------------- figures */

/** The screen's figures of an outreach: screened, kept, dropped, keep rate, dropped by reason, reply rate by band. */
function figures(app, oid) {
  const u = L('lib_util');
  const rows = u.rows(app, "SELECT stage, COALESCE(qualify, '') AS q, first_sent_at AS f, replied_at AS r FROM people WHERE outreach = {:o}", { stage: '', q: '', f: '', r: '' }, { o: oid });
  const out = { screened: 0, kept: 0, dropped: 0, not_checked: 0, keep_rate: 0 };
  const by = {};
  const bands = { high: { contacted: 0, replied: 0 }, medium: { contacted: 0, replied: 0 }, low: { contacted: 0, replied: 0 }, not_checked: { contacted: 0, replied: 0 } };
  for (const r of rows) {
    let q = null;
    try {
      q = r.q ? JSON.parse(r.q) : null;
    } catch (e) {
      q = null;
    }
    if (q && !q.verdict) q = null;
    if (q === null) {
      // Not checked: people Check fit can still screen (not contacted, not closed).
      if (r.f === '' && PAST_SCREEN.indexOf(r.stage) >= 0) out.not_checked++;
    } else {
      out.screened++;
      if (q.verdict === 'keep') out.kept++;
      else {
        out.dropped++;
        const keys = q.code ? ['code'] : q.by === 'you' ? ['you'] : Array.isArray(q.failed) && q.failed.length > 0 ? q.failed : ['score'];
        for (const k of keys) by[k] = (by[k] || 0) + 1;
      }
    }
    if (r.f !== '') {
      const b = q !== null && q.band && bands[q.band] ? q.band : 'not_checked';
      bands[b].contacted++;
      if (r.r !== '') bands[b].replied++;
    }
  }
  out.keep_rate = out.screened > 0 ? Math.round((out.kept * 1000) / out.screened) / 10 : 0;
  const LABEL = Object.assign({}, CHECK_LABELS, { score: 'Score under the threshold', code: 'On your lists', you: 'Dropped by you' });
  out.dropped_by = CHECKS.concat(['score', 'code', 'you'])
    .map((k) => ({ key: k, label: LABEL[k], count: by[k] || 0 }))
    .filter((x) => x.count > 0)
    .sort((a, b) => b.count - a.count);
  out.by_band = ['high', 'medium', 'low', 'not_checked'].map((k) => ({ band: k, contacted: bands[k].contacted, replied: bands[k].replied, rate: bands[k].contacted > 0 ? Math.round((bands[k].replied * 1000) / bands[k].contacted) / 10 : 0 }));
  return out;
}

module.exports = {
  CHECKS: CHECKS,
  CHECK_LABELS: CHECK_LABELS,
  EXCLUDES: EXCLUDES,
  LARGE: LARGE,
  BATCH: BATCH,
  DEFAULT_THRESHOLD: DEFAULT_THRESHOLD,
  band: band,
  defaults: defaults,
  targetingOf: targetingOf,
  targetingView: targetingView,
  get: get,
  update: update,
  addCompetitor: addCompetitor,
  addCompetitorTo: addCompetitorTo,
  codeReason: codeReason,
  codeReasonRow: codeReasonRow,
  sweep: sweep,
  recordOf: recordOf,
  isKept: isKept,
  checksOf: checksOf,
  keepRefusal: keepRefusal,
  dropReason: dropReason,
  qualify: qualify,
  keep: keep,
  drop: drop,
  dropOne: dropOne,
  uncheckedIds: uncheckedIds,
  checkFit: checkFit,
  figures: figures,
};
