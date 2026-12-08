/// <reference path="../pb_data/types.d.ts" />
/**
 * An outreach's brief (OUTREACH_PAGE Brief tab): what your AI agent works
 * from when it researches and writes. The goal and the website stay on the
 * outreach; the rest lives in outreaches.brief:
 *
 *   offer, proof_points [..], call_to_action, tone (warm | direct | formal |
 *   casual), language ('auto' or a language), length (short | medium),
 *   must_mention [..], never_say [..], sample_subject and sample_email
 *   (the email every first email follows, with placeholders like
 *   {first_name} {company} {hook}; sample_by agent | you, sample_at),
 *   sender_name and signature (this outreach's own; empty = the global
 *   ones), updated_at.
 *
 * Your AI agent writes the brief with the plan (plan_outreach: the sample
 * email first); every field it changes is a row of the change log.
 *
 * Changes apply to drafts written after the change. The sender reads the
 * sender name and signature (senderOf); people.get hands the brief to your
 * AI agent (forAgent).
 */

const TONES = ['warm', 'direct', 'formal', 'casual'];
const LENGTHS = ['short', 'medium'];
const TEXTS = { offer: 1000, call_to_action: 300, sample_subject: 200, sample_email: 3000, sender_name: 120, signature: 2000, language: 40 };
const FIELDS = ['offer', 'proof_points', 'call_to_action', 'tone', 'language', 'length', 'must_mention', 'never_say', 'sample_subject', 'sample_email', 'sender_name', 'signature'];
const LISTS = { proof_points: [10, 300], must_mention: [10, 200], never_say: [20, 200] };
/** Word limits your AI agent writes to, by length: the first email and each follow-up. */
const WORDS = { short: { first: 120, followup: 60 }, medium: { first: 180, followup: 90 } };

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}

function strList(v) {
  return Array.isArray(v) ? v.map((x) => String(x === null || x === undefined ? '' : x)).filter((x) => x.trim() !== '') : [];
}

/** The stored brief, every field present. */
function of(o) {
  const raw = (o ? L('lib_util').jsonOf(o, 'brief', {}) : {}) || {};
  const b = typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  return {
    offer: String(b.offer || ''),
    proof_points: strList(b.proof_points),
    call_to_action: String(b.call_to_action || ''),
    tone: TONES.indexOf(b.tone) >= 0 ? b.tone : '',
    language: String(b.language || '') || 'auto',
    length: LENGTHS.indexOf(b.length) >= 0 ? b.length : 'short',
    must_mention: strList(b.must_mention),
    never_say: strList(b.never_say),
    sample_subject: String(b.sample_subject || ''),
    sample_email: String(b.sample_email || ''),
    sample_by: b.sample_by === 'agent' || b.sample_by === 'you' ? b.sample_by : '',
    sample_at: String(b.sample_at || ''),
    sender_name: String(b.sender_name || ''),
    signature: String(b.signature || ''),
    updated_at: String(b.updated_at || ''),
  };
}

/** The brief as screens read it: the goal and website, the fields, the global sender, how many fields are filled. */
function view(app, o) {
  const set = L('lib_settings').current(app);
  const b = of(o);
  const filled = ['offer', 'call_to_action', 'tone', 'sample_email'].filter((k) => b[k] !== '').length + ['proof_points', 'must_mention', 'never_say'].filter((k) => b[k].length > 0).length + (b.language !== 'auto' ? 1 : 0);
  return Object.assign({ outreach: o.id, goal: o.getString('goal'), website: o.getString('website') }, b, {
    words: WORDS[b.length],
    global: { sender_name: set.sender_name, signature: set.signature },
    filled: filled,
  });
}

/** brief.get: the outreach's brief. */
function get(ctx, p) {
  const u = L('lib_util');
  const o = L('lib_outreach').ref(ctx.app, u.req(p, 'outreach'));
  return { brief: view(ctx.app, o) };
}

/** Check brief values from params (or a typed action); answers { brief, changed, goal, website }. */
function check(u, p, cur) {
  const b = Object.assign({}, cur);
  const changed = [];
  for (const k of Object.keys(TEXTS)) {
    if (!u.has(p, k)) continue;
    let v = u.text(p, k, TEXTS[k], '');
    v = k === 'sample_email' || k === 'signature' ? v.trim() : u.squash(v);
    if (k === 'language' && v === '') v = 'auto';
    b[k] = v;
    changed.push(k);
  }
  if (u.has(p, 'tone')) {
    const t = u.str(p, 'tone', '');
    if (t !== '' && TONES.indexOf(t) < 0) throw u.fail(400, 'tone is one of: ' + TONES.join(', ') + ' (or empty).', 'invalid_param', { param: 'tone' });
    b.tone = t;
    changed.push('tone');
  }
  if (u.has(p, 'length')) {
    const t = u.str(p, 'length', '');
    if (LENGTHS.indexOf(t) < 0) throw u.fail(400, 'length is one of: ' + LENGTHS.join(', ') + '.', 'invalid_param', { param: 'length' });
    b.length = t;
    changed.push('length');
  }
  for (const k of Object.keys(LISTS)) {
    if (!u.has(p, k)) continue;
    const raw = u.list(p, k);
    const max = LISTS[k][0];
    const len = LISTS[k][1];
    const items = [];
    for (const x of raw) {
      const v = u.squash(String(x === null || x === undefined ? '' : x));
      if (v === '') continue;
      if (v.length > len) throw u.fail(400, k + ': each item is at most ' + len + ' characters.', 'invalid_param', { param: k });
      if (items.indexOf(v) < 0) items.push(v);
    }
    if (items.length > max) throw u.fail(400, k + ' takes at most ' + max + ' items (got ' + items.length + ').', 'invalid_param', { param: k });
    b[k] = items;
    changed.push(k);
  }
  return { brief: b, changed: changed };
}

/** Save a checked brief (and the goal or website) on the outreach; feed and audit. A new sample email records who wrote it. */
function save(ctx, o, b, changed, prev) {
  const app = ctx.app;
  const now = L('lib_util').nowIso();
  b.updated_at = now;
  if (changed.indexOf('sample_email') >= 0 || changed.indexOf('sample_subject') >= 0) {
    b.sample_by = ctx.isAgent || ctx.actor === 'app' ? 'agent' : 'you';
    b.sample_at = now;
  }
  o.set('brief', b);
  app.save(o);
  // Your AI agent's changes to the brief are in the change log (with Undo).
  if (prev && (ctx.isAgent || ctx.actor === 'app')) logChange(ctx, o, prev, b, changed);
  L('lib_bus').touch('outreaches');
  L('lib_activity').write(ctx, { verb: 'brief_changed', outreach: o, value: changed.join(', ') });
  L('lib_audit').note(ctx, { collection: 'outreaches', record: o.id, summary: 'Brief of ' + o.getString('name') + ': ' + changed.join(', ') });
}

/** brief.update: change brief fields (and the goal or website); drafts written after the change follow it. */
function update(ctx, p) {
  const u = L('lib_util');
  const N = L('lib_norm');
  const app = ctx.app;
  const o = L('lib_outreach').ref(app, u.req(p, 'outreach'));
  if (o.getString('status') === 'archived') throw u.fail(409, o.getString('name') + ' is archived.', 'archived');
  L('lib_agent').checkRequest(ctx, p, o, ['plan_outreach']);
  const c = check(u, p, of(o));
  if (u.has(p, 'goal')) {
    const g = u.text(p, 'goal', 5000, '');
    if (u.squash(g) === '') throw u.fail(400, 'goal cannot be empty.', 'invalid_param', { param: 'goal' });
    o.set('goal', g.trim());
    c.changed.unshift('goal');
  }
  if (u.has(p, 'website')) {
    const w = u.text(p, 'website', 500, '');
    o.set('website', w !== '' ? N.url(w) : '');
    c.changed.splice(u.has(p, 'goal') ? 1 : 0, 0, 'website');
  }
  if (c.changed.length === 0) throw u.fail(400, 'Nothing to change: give at least one of goal, website, offer, proof_points, call_to_action, tone, language, length, must_mention, never_say, sample_subject, sample_email, sender_name, signature.', 'missing_param');
  const prev = of(o);
  save(ctx, o, c.brief, c.changed, prev);
  // A rewrite of the sample email asked of your AI agent (Rewrite) lands when it saves one.
  if (ctx.isAgent && (c.changed.indexOf('sample_email') >= 0 || c.changed.indexOf('sample_subject') >= 0)) {
    const ask = L('lib_agent').entry(app.findRecordById('outreaches', o.id), 'plan_outreach');
    if (ask && ask.extra && ask.extra.scope === 'sample_email') L('lib_agent').landed(app, 'plan_outreach', app.findRecordById('outreaches', o.id));
  }
  // A sample email lets the preparer go on (it waits for one).
  if (c.changed.indexOf('sample_email') >= 0) L('lib_agent').tick(ctx);
  return { brief: view(app, app.findRecordById('outreaches', o.id)) };
}

/** One change-log row for brief fields your AI agent changed: before and after of each. */
function logChange(ctx, o, prev, next, changed) {
  const before = {};
  const after = {};
  const keys = changed.filter((k) => FIELDS.indexOf(k) >= 0 && JSON.stringify(prev[k]) !== JSON.stringify(next[k]));
  if (keys.length === 0) return;
  for (const k of keys) {
    before[k] = prev[k];
    after[k] = next[k];
  }
  if (keys.indexOf('sample_email') >= 0 || keys.indexOf('sample_subject') >= 0) {
    before.sample_by = prev.sample_by;
    before.sample_at = prev.sample_at;
  }
  L('lib_changes').log(ctx, o, 'brief', 'brief', 'Rewrote the brief (' + keys.map((k) => k.replace(/_/g, ' ')).join(', ') + ')', before, after, '', 'agent');
}

/**
 * The brief your AI agent writes with the plan (plans.save --brief): the
 * fields checked as brief.update checks them, applied, logged with undo.
 * Answers the fields changed.
 */
function writeFromPlan(ctx, o, raw) {
  if (raw === null || raw === undefined) return [];
  const prev = of(o);
  const c = checkPlan(o, raw);
  if (c.changed.length === 0) return [];
  save(ctx, o, c.brief, c.changed, prev);
  return c.changed;
}

/** One brief field from a typed action ({ field, value }); used by suggestions.apply. */
function applyField(ctx, o, field, value) {
  const u = L('lib_util');
  const allowed = Object.keys(TEXTS).concat(Object.keys(LISTS)).concat(['tone', 'length', 'goal', 'website']);
  if (allowed.indexOf(field) < 0) throw u.fail(400, 'The suggestion names an unknown brief field "' + field + '".', 'invalid_param', { param: 'action' });
  const p = {};
  p.outreach = o.id;
  p[field] = Array.isArray(value) ? JSON.stringify(value) : value;
  const prev = of(o);
  const r = update(ctx, p);
  // An applied suggestion is a change of the strategy: in the log, with Undo.
  if (!(ctx.isAgent || ctx.actor === 'app') && FIELDS.indexOf(field) >= 0) {
    const before = {};
    const after = {};
    before[field] = prev[field];
    after[field] = of(ctx.app.findRecordById('outreaches', o.id))[field];
    L('lib_changes').log(ctx, o, 'brief', 'brief', 'Changed the brief (' + field.replace(/_/g, ' ') + ')', before, after, '', 'suggestion');
  }
  return r;
}

/** The sender of an outreach's emails: { sender_name, signature } ('' = the global one). */
function senderOf(app, outreachId) {
  const o = L('lib_util').byId(app, 'outreaches', outreachId);
  const b = of(o);
  return { sender_name: b.sender_name, signature: b.signature };
}

/** What your AI agent writes from (people.get, the plan): the brief fields that are set, with the word limits. */
function forAgent(o) {
  const b = of(o);
  const out = { tone: b.tone, language: b.language, length: b.length, words: WORDS[b.length] };
  for (const k of ['offer', 'call_to_action', 'sample_subject', 'sample_email']) if (b[k] !== '') out[k] = b[k];
  for (const k of ['proof_points', 'must_mention', 'never_say']) if (b[k].length > 0) out[k] = b[k];
  return out;
}

/** Brief fields a plan left empty because the goal and the website hold nothing for them: the owner adds them (never invented). */
const GAP_FIELDS = ['offer', 'proof_points', 'call_to_action'];
const GAP_WORDS = { offer: 'the offer', proof_points: 'proof points', call_to_action: 'the call to action' };

/** The gaps of an outreach's brief once it has a plan: [field], empty before the plan. */
function gaps(app, o) {
  if (L('lib_util').count(app, "SELECT COUNT(*) AS n FROM plans WHERE outreach = {:o} AND kind = 'plan'", { o: o.id }) === 0) return [];
  const b = of(o);
  return GAP_FIELDS.filter((k) => (Array.isArray(b[k]) ? b[k].length === 0 : String(b[k] || '').trim() === ''));
}

/** "proof points and the call to action". */
function gapWords(list) {
  const w = list.map((k) => GAP_WORDS[k]);
  return w.length <= 1 ? w.join('') : w.slice(0, -1).join(', ') + ' and ' + w[w.length - 1];
}

/** Check the brief of a plan (before anything is written): { brief, changed }. */
function checkPlan(o, raw) {
  const u = L('lib_util');
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw u.fail(400, 'brief is a JSON object of brief fields, e.g. {"sample_subject":"...","sample_email":"...","tone":"direct"}.', 'invalid_param', { param: 'brief' });
  u.keysOnly(raw, FIELDS.filter((k) => k !== 'sender_name' && k !== 'signature'), 'brief');
  const p = {};
  for (const k of Object.keys(raw)) p[k] = Array.isArray(raw[k]) ? JSON.stringify(raw[k]) : raw[k];
  return check(u, p, of(o));
}

module.exports = { gaps: gaps, gapWords: gapWords, FIELDS: FIELDS, writeFromPlan: writeFromPlan, checkPlan: checkPlan, TONES: TONES, LENGTHS: LENGTHS, WORDS: WORDS, of: of, view: view, get: get, update: update, check: check, applyField: applyField, senderOf: senderOf, forAgent: forAgent };
