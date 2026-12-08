/// <reference path="../pb_data/types.d.ts" />
/**
 * Plan and analysis (OUTREACH_PAGE Plan tab): your AI agent's written plan
 * of an outreach (kind plan: goal, audience, method, messaging, risks,
 * success) and its analysis of the results (kind results: what works, what
 * does not, by group, by step), in versions; and its suggestions, each a
 * typed action a person applies or dismisses:
 *
 *   { type: 'setting', key, value }       an outreach setting (outreach.settings-update)
 *   { type: 'brief', field, value }       a brief field (brief.update)
 *   { type: 'add_group', group: {...} }   a new group with criteria (groups.create)
 *   { type: 'pause_group', group }        pause a group (groups.pause)
 *   { type: 'redraft_group', group, instruction }  rewrite the drafts in Review of a group's people (redraft_email)
 *   { type: 'add_competitor', value }     a company, product or domain to rule out (targeting)
 *   { type: 'exclusion', key, value }     an exclusion toggle on or off (targeting)
 *   { type: 'threshold', value }          the screen's threshold, 40 to 90 (targeting)
 *
 * Your AI agent writes through plans.save: the plan's brief (the sample
 * email first), proposed groups and suggestions. On a running outreach
 * (autopilot, AUTOPILOT.md) they are APPLIED at once, each change a row of
 * the change log with Undo, except changes to the review setting, the
 * daily share and the send window or days: those wait for the owner. On a
 * draft they wait as suggestions (groups suggested). Applying runs the
 * action through the same code as the ops, audited.
 */

const KINDS = ['plan', 'results'];
const REQUIRED = { plan: ['goal', 'audience', 'method', 'messaging', 'risks', 'success'], results: ['works', 'not_working', 'by_group', 'by_step'] };
const TITLES = { goal: 'Goal', audience: 'Audience', method: 'Method', messaging: 'Messaging', risks: 'Risks', success: 'Success measures', works: 'What works', not_working: 'What does not', by_group: 'By group', by_step: 'By step' };
const TRIGGER = { plan: 'plan_outreach', results: 'review_results' };
const ACTIONS = ['setting', 'brief', 'add_group', 'pause_group', 'redraft_group', 'add_competitor', 'exclusion', 'threshold'];
const SUGGESTION_STATUSES = ['open', 'applied', 'dismissed'];
/** Emails an outreach must have sent before its results are analysed. */
const RESULTS_MIN_SENT = 10;
/** Suggestions the autopilot never applies: they change the review setting, the daily limit or the send window. */
const OWNER_ONLY = ['review_before_send', 'daily_share', 'send_window', 'send_days'];
/** People whose drafts one redraft_group suggestion rewrites at most. */
const REDRAFT_MAX = 25;

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}

/* ------------------------------------------------------------ checking */

function sectionsOf(u, raw, kind) {
  if (!Array.isArray(raw) || raw.length === 0) throw u.fail(400, 'sections is a JSON list: [{"key":"goal","title":"Goal","body":"...","items":["..."]}].', 'missing_param', { param: 'sections' });
  if (raw.length > 12) throw u.fail(400, 'sections takes at most 12 sections.', 'invalid_param', { param: 'sections' });
  const seen = {};
  const out = raw.map((x, i) => {
    const where = 'sections[' + i + ']';
    if (x === null || typeof x !== 'object' || Array.isArray(x)) throw u.fail(400, where + ' is an object {key, title, body, items}.', 'invalid_param', { param: 'sections' });
    u.keysOnly(x, ['key', 'title', 'body', 'items'], where);
    const key = String(x.key || '').trim();
    if (!/^[a-z][a-z0-9_]{0,39}$/.test(key)) throw u.fail(400, where + '.key is a short lowercase key, e.g. goal.', 'invalid_param', { param: 'sections' });
    if (seen[key]) throw u.fail(400, 'Section ' + key + ' is given twice.', 'invalid_param', { param: 'sections' });
    seen[key] = true;
    const title = u.squash(String(x.title || '')) || TITLES[key] || key;
    if (title.length > 120) throw u.fail(400, where + '.title is at most 120 characters.', 'invalid_param', { param: 'sections' });
    const body = String(x.body === undefined || x.body === null ? '' : x.body).trim();
    if (body.length > 4000) throw u.fail(400, where + '.body is at most 4,000 characters.', 'invalid_param', { param: 'sections' });
    const items = x.items === undefined || x.items === null ? [] : x.items;
    if (!Array.isArray(items) || items.length > 20) throw u.fail(400, where + '.items is a list of at most 20 short lines.', 'invalid_param', { param: 'sections' });
    const lines = items.map((t) => u.squash(String(t === null || t === undefined ? '' : t))).filter((t) => t !== '');
    for (const t of lines) if (t.length > 400) throw u.fail(400, where + '.items: each line is at most 400 characters.', 'invalid_param', { param: 'sections' });
    if (body === '' && lines.length === 0) throw u.fail(400, where + ' needs a body or items.', 'invalid_param', { param: 'sections' });
    const s = { key: key, title: title, body: body };
    if (lines.length > 0) s.items = lines;
    return s;
  });
  const missing = REQUIRED[kind].filter((k) => !seen[k]);
  if (missing.length > 0) throw u.fail(400, 'A ' + (kind === 'plan' ? 'plan' : 'results analysis') + ' has the sections ' + REQUIRED[kind].join(', ') + ' (missing ' + missing.join(', ') + ').', 'missing_sections', { param: 'sections', missing: missing });
  return out;
}

function figuresOf(u, raw, where) {
  if (raw === undefined || raw === null) return {};
  if (typeof raw !== 'object' || Array.isArray(raw)) throw u.fail(400, where + '.figures is an object of the numbers it rests on, e.g. {"reply_rate":2.1,"sent":40}.', 'invalid_param', { param: 'suggestions' });
  const keys = Object.keys(raw);
  if (keys.length > 10) throw u.fail(400, where + '.figures takes at most 10 numbers.', 'invalid_param', { param: 'suggestions' });
  const out = {};
  for (const k of keys) {
    const v = raw[k];
    if (!/^[a-z][a-z0-9_]{0,39}$/.test(k)) throw u.fail(400, where + '.figures keys are short lowercase names, e.g. reply_rate.', 'invalid_param', { param: 'suggestions' });
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
    else if (typeof v === 'string' && v.length <= 60) out[k] = v;
    else throw u.fail(400, where + '.figures.' + k + ' is a number (or a short text).', 'invalid_param', { param: 'suggestions' });
  }
  return out;
}

/** A group of the outreach by id or exact name (actions name groups either way). */
function groupIn(app, o, value, where) {
  const u = L('lib_util');
  const v = String(value || '').trim();
  if (v === '') throw u.fail(400, where + '.group is the group id or its exact name.', 'invalid_param', { param: 'suggestions' });
  const byId = u.byId(app, 'groups', v);
  if (byId !== null && byId.getString('outreach') === o.id) return byId;
  const hit = u.one(app, 'SELECT id FROM groups WHERE outreach = {:o} AND LOWER(name) = LOWER({:n}) LIMIT 1', { id: '' }, { o: o.id, n: v });
  if (hit === null) throw u.fail(400, where + '.group: this outreach has no group "' + v + '".', 'invalid_param', { param: 'suggestions' });
  return app.findRecordById('groups', hit.id);
}

/** Check a typed action against the outreach; answers it as stored (groups by id). */
function actionOf(app, o, raw, where) {
  const u = L('lib_util');
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) throw u.fail(400, where + '.action is {"type":"setting|brief|add_group|pause_group|redraft_group", ...}.', 'invalid_param', { param: 'suggestions' });
  const type = String(raw.type || '');
  if (ACTIONS.indexOf(type) < 0) throw u.fail(400, where + '.action.type is one of: ' + ACTIONS.join(', ') + '.', 'invalid_param', { param: 'suggestions' });
  if (type === 'setting') {
    u.keysOnly(raw, ['type', 'key', 'value'], where + '.action');
    const S = L('lib_settings');
    if (S.RESET_KEYS.indexOf(raw.key) < 0) throw u.fail(400, where + '.action.key is one of: ' + S.RESET_KEYS.join(', ') + '.', 'invalid_param', { param: 'suggestions' });
    const p = {};
    if (raw.key === 'send_window') {
      const v = raw.value && typeof raw.value === 'object' ? raw.value : {};
      p.send_start = v.start;
      p.send_end = v.end;
    } else p[raw.key] = raw.value;
    S.checkOverrides(u, p, {});
    return { type: type, key: raw.key, value: raw.value };
  }
  if (type === 'brief') {
    u.keysOnly(raw, ['type', 'field', 'value'], where + '.action');
    const field = String(raw.field || '');
    const B = L('lib_brief');
    const allowed = ['offer', 'proof_points', 'call_to_action', 'tone', 'language', 'length', 'must_mention', 'never_say', 'sample_email'];
    if (allowed.indexOf(field) < 0) throw u.fail(400, where + '.action.field is one of: ' + allowed.join(', ') + '.', 'invalid_param', { param: 'suggestions' });
    const p = {};
    p[field] = Array.isArray(raw.value) ? JSON.stringify(raw.value) : raw.value;
    B.check(u, p, B.of(o));
    return { type: type, field: field, value: raw.value };
  }
  if (type === 'add_group') {
    u.keysOnly(raw, ['type', 'group'], where + '.action');
    const g = raw.group && typeof raw.group === 'object' ? raw.group : null;
    if (g === null) throw u.fail(400, where + '.action.group is {"name","criteria","angle","target"}.', 'invalid_param', { param: 'suggestions' });
    u.keysOnly(g, ['name', 'criteria', 'angle', 'target'], where + '.action.group');
    const name = u.squash(String(g.name || ''));
    if (name === '' || name.length > 120) throw u.fail(400, where + '.action.group.name is required (120 characters at most).', 'invalid_param', { param: 'suggestions' });
    return { type: type, group: { name: name, criteria: L('lib_groups').criteriaOf(u, g.criteria, where + '.action.group'), angle: u.clip(String(g.angle || '').trim(), 2000), target: Number.isInteger(g.target) && g.target >= 0 ? g.target : 0 } };
  }
  if (type === 'pause_group') {
    u.keysOnly(raw, ['type', 'group'], where + '.action');
    return { type: type, group: groupIn(app, o, raw.group, where + '.action').id };
  }
  if (type === 'add_competitor') {
    u.keysOnly(raw, ['type', 'value'], where + '.action');
    const v = u.squash(String(raw.value || ''));
    if (v === '' || v.length > 200) throw u.fail(400, where + '.action.value is a competitor: a company, a product or a domain.', 'invalid_param', { param: 'suggestions' });
    return { type: type, value: v };
  }
  if (type === 'exclusion') {
    u.keysOnly(raw, ['type', 'key', 'value'], where + '.action');
    const Q = L('lib_qualify');
    if (Q.EXCLUDES.indexOf(raw.key) < 0) throw u.fail(400, where + '.action.key is one of: ' + Q.EXCLUDES.join(', ') + '.', 'invalid_param', { param: 'suggestions' });
    if (typeof raw.value !== 'boolean') throw u.fail(400, where + '.action.value is true or false.', 'invalid_param', { param: 'suggestions' });
    return { type: type, key: raw.key, value: raw.value };
  }
  if (type === 'threshold') {
    u.keysOnly(raw, ['type', 'value'], where + '.action');
    if (!Number.isInteger(raw.value) || raw.value < 40 || raw.value > 90) throw u.fail(400, where + '.action.value is the threshold, a whole number from 40 to 90.', 'invalid_param', { param: 'suggestions' });
    return { type: type, value: raw.value };
  }
  u.keysOnly(raw, ['type', 'group', 'instruction'], where + '.action');
  const instruction = u.squash(String(raw.instruction || ''));
  if (instruction === '' || instruction.length > 500) throw u.fail(400, where + '.action.instruction is what to change in the drafts (500 characters at most).', 'invalid_param', { param: 'suggestions' });
  return { type: type, group: groupIn(app, o, raw.group, where + '.action').id, instruction: instruction };
}

const SETTING_WORDS = { review_before_send: 'Review before sending', followups: 'Follow-ups', wait_days: 'Days between emails', daily_share: 'Daily share', send_window: 'Send hours', send_days: 'Send days', stop_company_on_reply: 'Stop the company on a reply', prepare_auto: 'Prepare automatically' };

function valueText(v) {
  if (typeof v === 'boolean') return v ? 'on' : 'off';
  if (Array.isArray(v)) return v.join(', ');
  if (v && typeof v === 'object') return v.start && v.end ? v.start + ' to ' + v.end : JSON.stringify(v);
  return String(v);
}

/** The action in plain words ("Set Follow-ups to 2", "Pause the group Agencies"). */
function actionText(app, a) {
  if (!a || typeof a !== 'object') return '';
  const groupName = (id) => {
    const g = L('lib_util').byId(app, 'groups', id);
    return g === null ? 'a deleted group' : g.getString('name');
  };
  switch (a.type) {
    case 'setting':
      return 'Set ' + (SETTING_WORDS[a.key] || a.key) + ' to ' + valueText(a.value);
    case 'brief':
      return 'Change the brief: ' + a.field.replace(/_/g, ' ') + ' to ' + L('lib_util').clip(valueText(a.value), 120);
    case 'add_group':
      return 'Add the group ' + a.group.name;
    case 'pause_group':
      return 'Pause the group ' + groupName(a.group);
    case 'redraft_group':
      return 'Rewrite the drafts in Review of ' + groupName(a.group) + ': ' + L('lib_util').clip(a.instruction, 120);
    case 'add_competitor':
      return 'Rule out the competitor ' + a.value;
    case 'exclusion':
      return (a.value ? 'Exclude ' : 'Stop excluding ') + String(L('lib_qualify').targetingView(app, null).exclude_labels[a.key] || a.key).toLowerCase();
    case 'threshold':
      return 'Keep people scoring ' + a.value + '+';
    default:
      return a.type;
  }
}

/* ------------------------------------------------------------- reading */

function planOut(app, r) {
  const u = L('lib_util');
  return { id: r.id, outreach: r.getString('outreach'), version: r.getInt('version'), kind: r.getString('kind'), sections: u.jsonOf(r, 'sections', []) || [], request: r.getString('request'), created: u.iso(r.getString('created')) };
}

function suggestionOut(app, r, plans) {
  const u = L('lib_util');
  const pid = r.getString('plan');
  let plan = null;
  if (pid !== '') {
    if (plans[pid] === undefined) {
      const x = u.byId(app, 'plans', pid);
      plans[pid] = x === null ? null : { version: x.getInt('version'), kind: x.getString('kind') };
    }
    plan = plans[pid];
  }
  const action = u.jsonOf(r, 'action', {}) || {};
  return {
    id: r.id,
    outreach: r.getString('outreach'),
    plan: pid,
    plan_version: plan ? plan.version : 0,
    plan_kind: plan ? plan.kind : '',
    reason: r.getString('reason'),
    figures: u.jsonOf(r, 'figures', {}) || {},
    action: action,
    action_text: actionText(app, action),
    status: r.getString('status'),
    decided_by: r.getString('decided_by'),
    decided_at: u.iso(r.getString('decided_at')),
    result: r.getString('result'),
    created: u.iso(r.getString('created')),
  };
}

/** Emails of an outreach sent so far. */
function sentCount(app, outreachId) {
  return L('lib_util').count(app, "SELECT COUNT(*) AS n FROM emails WHERE outreach = {:o} AND status = 'sent'", { o: outreachId });
}

/** results_ready: { sent, needed, ready }. */
function readiness(app, o) {
  const sent = sentCount(app, o.id);
  return { sent: sent, needed: RESULTS_MIN_SENT, ready: sent >= RESULTS_MIN_SENT };
}

/** Refuse a results analysis in plain words before 10 emails were sent. */
function checkResultsReady(app, o) {
  const u = L('lib_util');
  const r = readiness(app, o);
  if (!r.ready) throw u.fail(409, 'Your AI agent can analyse the results once ' + RESULTS_MIN_SENT + ' emails have gone out (' + r.sent + ' so far).', 'too_early', { sent: r.sent, needed: RESULTS_MIN_SENT });
}

/** plans.list: an outreach's plans and analyses, newest first, with both asks and whether the results can be analysed. */
function list(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const o = L('lib_outreach').ref(app, u.req(p, 'outreach'));
  const kind = u.oneOf(p, 'kind', KINDS, '');
  const rows = u.findMany(app, 'plans', kind !== '' ? 'outreach = {:o} && kind = {:k}' : 'outreach = {:o}', '-version', 0, { o: o.id, k: kind });
  const agent = L('lib_agent').view(o);
  return {
    outreach: o.id,
    plans: rows.map((r) => ({ id: r.id, version: r.getInt('version'), kind: r.getString('kind'), sections: (u.jsonOf(r, 'sections', []) || []).length, request: r.getString('request'), created: u.iso(r.getString('created')) })),
    agent: { plan_outreach: agent.plan_outreach || null, review_results: agent.review_results || null },
    results_ready: readiness(app, o),
    open_suggestions: u.count(app, "SELECT COUNT(*) AS n FROM suggestions WHERE outreach = {:o} AND status = 'open'", { o: o.id }),
  };
}

/** plans.get: an outreach's latest plan of a kind (--kind plan by default), or one version (--plan), with its suggestions and suggested groups. */
function get(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  let r = null;
  const o = L('lib_outreach').ref(app, u.req(p, 'outreach'));
  const pid = u.str(p, 'plan', '');
  if (pid !== '') {
    r = u.byId(app, 'plans', pid);
    if (r === null || r.getString('outreach') !== o.id) throw u.fail(404, 'That plan no longer exists.', 'not_found', { param: 'plan' });
  } else {
    const kind = u.oneOf(p, 'kind', KINDS, 'plan');
    r = u.findMany(app, 'plans', 'outreach = {:o} && kind = {:k}', '-version', 1, { o: o.id, k: kind })[0] || null;
    if (r === null) return { plan: null, suggestions: [], groups: [], latest: true };
  }
  const plans = {};
  const sugg = u.findMany(app, 'suggestions', 'plan = {:p}', 'created', 0, { p: r.id }).map((s) => suggestionOut(app, s, plans));
  const figs = L('lib_groups').figures(app, r.getString('outreach'));
  const groups = u.findMany(app, 'groups', 'plan = {:p}', 'created', 0, { p: r.id }).map((g) => L('lib_groups').out(app, g, figs));
  const newest = u.one(app, 'SELECT COALESCE(MAX(version), 0) AS v FROM plans WHERE outreach = {:o} AND kind = {:k}', { v: 0 }, { o: r.getString('outreach'), k: r.getString('kind') });
  return { plan: planOut(app, r), suggestions: sugg, groups: groups, latest: newest === null || newest.v === r.getInt('version') };
}

/* --------------------------------------------------------------- asking */

/** plans.request (people): ask your AI agent for a plan of the outreach, or to update it (plan_outreach). */
function request(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const o = L('lib_outreach').ref(app, u.req(p, 'outreach'));
  if (o.getString('status') === 'archived') throw u.fail(409, o.getString('name') + ' is archived.', 'archived');
  // scope sample_email: Rewrite on the Brief's sample email (your AI agent rewrites only the sample).
  const scope = u.oneOf(p, 'scope', ['all', 'sample_email'], 'all');
  const agent = L('lib_agent').want(ctx, 'plan_outreach', o, { scope: scope }, 'you');
  const has = u.count(app, "SELECT COUNT(*) AS n FROM plans WHERE outreach = {:o} AND kind = 'plan'", { o: o.id }) > 0;
  L('lib_audit').note(ctx, { collection: 'outreaches', record: o.id, summary: 'Asked your AI agent to ' + (scope === 'sample_email' ? 'rewrite the sample email of ' : has ? 'update the plan of ' : 'plan ') + o.getString('name') });
  return { outreach: o.id, scope: scope, agent: agent };
}

/** results.request (people): ask your AI agent to analyse the results (review_results); refused before 10 emails were sent. */
function resultsRequest(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const o = L('lib_outreach').ref(app, u.req(p, 'outreach'));
  if (o.getString('status') === 'archived') throw u.fail(409, o.getString('name') + ' is archived.', 'archived');
  checkResultsReady(app, o);
  const agent = L('lib_agent').want(ctx, 'review_results', o, {}, 'you');
  L('lib_audit').note(ctx, { collection: 'outreaches', record: o.id, summary: 'Asked your AI agent to analyse the results of ' + o.getString('name') });
  return { outreach: o.id, agent: agent };
}

/* --------------------------------------------------------------- saving */

/**
 * plans.save (your AI agent): a plan or a results analysis in sections,
 * with suggested groups (kind plan) and suggestions. A new version; the
 * outreach's ask of that kind is answered.
 */
function save(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const o = L('lib_outreach').ref(app, u.req(p, 'outreach'));
  const kind = u.oneOf(p, 'kind', KINDS, 'plan');
  L('lib_agent').checkRequest(ctx, p, o, [TRIGGER[kind]]);
  // Check everything before writing anything, and name every field in error in ONE answer (data.errors).
  const errors = [];
  let only = null;
  const tryOne = (fn) => {
    try {
      return fn();
    } catch (err) {
      if (u.statusOf(err) >= 500) throw err;
      const list = err && err.extra && Array.isArray(err.extra.errors) ? err.extra.errors : [String((err && err.message) || err)];
      if (errors.length === 0) only = err;
      for (const m of list) errors.push(m);
      return null;
    }
  };
  const sections = tryOne(() => sectionsOf(u, u.list(p, 'sections'), kind));
  const rawGroups = tryOne(() => u.list(p, 'groups')) || [];
  if (rawGroups.length > 6) errors.push('groups takes at most 6 groups.');
  const rawSugg = tryOne(() => u.list(p, 'suggestions')) || [];
  if (rawSugg.length > 8) errors.push('suggestions takes at most 8 suggestions.');
  const rawBrief = u.has(p, 'brief') ? tryOne(() => u.obj(p, 'brief')) : null;
  if (rawBrief !== null) tryOne(() => L('lib_brief').checkPlan(o, rawBrief));
  const groups = rawGroups.slice(0, 6).map((g, i) =>
    tryOne(() => {
      const where = 'groups[' + i + ']';
      if (g === null || typeof g !== 'object' || Array.isArray(g)) throw u.fail(400, where + ' is {"name","criteria","angle","target"}.', 'invalid_param', { param: 'groups' });
      u.keysOnly(g, ['name', 'criteria', 'angle', 'target'], where);
      const name = u.squash(String(g.name || ''));
      if (name === '' || name.length > 120) throw u.fail(400, where + '.name is required (120 characters at most).', 'invalid_param', { param: 'groups' });
      return { name: name, criteria: L('lib_groups').criteriaOf(u, g.criteria, where), angle: String(g.angle || ''), target: Number.isInteger(g.target) && g.target >= 0 ? g.target : 0 };
    }),
  );
  const suggestions = rawSugg.slice(0, 8).map((s, i) =>
    tryOne(() => {
      const where = 'suggestions[' + i + ']';
      if (s === null || typeof s !== 'object' || Array.isArray(s)) throw u.fail(400, where + ' is {"reason","figures","action"}.', 'invalid_param', { param: 'suggestions' });
      u.keysOnly(s, ['reason', 'figures', 'action'], where);
      const reason = u.squash(String(s.reason || ''));
      if (reason === '' || reason.length > 300) throw u.fail(400, where + '.reason is one line from the analysis (300 characters at most).', 'invalid_param', { param: 'suggestions' });
      return { reason: reason, figures: figuresOf(u, s.figures, where), action: actionOf(app, o, s.action, where) };
    }),
  );
  // One error: as it was raised (its own code); several: one answer naming them all.
  if (errors.length === 1 && only !== null) throw only;
  if (errors.length > 0) throw u.fail(400, errors.length + ' fields to fix: ' + errors.join(' | '), 'invalid_param', { errors: errors });
  const top = u.one(app, 'SELECT COALESCE(MAX(version), 0) AS v FROM plans WHERE outreach = {:o}', { v: 0 }, { o: o.id });
  const trigger = TRIGGER[kind];
  const ask = L('lib_agent').entry(o, trigger) || {};
  const plan = u.newRecord(app, 'plans');
  plan.set('outreach', o.id);
  plan.set('version', (top === null ? 0 : top.v) + 1);
  plan.set('kind', kind);
  plan.set('sections', sections);
  plan.set('request', String(ask.request || ''));
  app.save(plan);
  // Autopilot: a running outreach takes the plan's changes at once (each logged, with Undo).
  const auto = o.getString('status') === 'running';
  // The demo never asks your AI agent: a suggestion that would ask it (rewriting drafts) waits.
  const demo = L('lib_settings').current(app).demo === true;
  const briefChanged = rawBrief !== null ? L('lib_brief').writeFromPlan(ctx, app.findRecordById('outreaches', o.id), rawBrief) : [];
  const skipped = [];
  const added = [];
  for (const g of groups) {
    if (u.count(app, 'SELECT COUNT(*) AS n FROM groups WHERE outreach = {:o} AND LOWER(name) = LOWER({:n})', { o: o.id, n: g.name }) > 0) {
      skipped.push({ name: g.name, reason: 'This outreach already has a group with this name.' });
      continue;
    }
    const made = L('lib_groups').insert(ctx, o, Object.assign({}, g, { status: auto ? 'active' : 'suggested', plan: plan.id }));
    if (auto) L('lib_changes').log(ctx, o, 'groups', 'group_create', 'Added the group ' + made.getString('name'), null, L('lib_groups').snapshot(made), made.id, 'plan');
    added.push(made.id);
  }
  const sids = [];
  const applied = [];
  for (const s of suggestions) {
    const r = u.newRecord(app, 'suggestions');
    r.set('outreach', o.id);
    r.set('plan', plan.id);
    r.set('reason', s.reason);
    r.set('figures', s.figures);
    r.set('action', s.action);
    r.set('status', 'open');
    app.save(r);
    sids.push(r.id);
    if (auto && !ownerOnly(s.action) && !(demo && s.action.type === 'redraft_group')) {
      try {
        ctx.suggestion = r.id;
        let done = null;
        try {
          done = applyAction(ctx, app.findRecordById('outreaches', o.id), s.action);
        } finally {
          delete ctx.suggestion;
        }
        decide(ctx, r, 'applied', done.result);
        applied.push(r.id);
      } catch (err) {
        // A change that no longer fits (a group gone, a name taken) waits for the owner.
        if (u.statusOf(err) >= 500) throw err;
        r.set('result', u.clip('Not applied: ' + String((err && err.message) || err), 500));
        app.save(r);
      }
    }
  }
  L('lib_agent').landed(app, trigger, o);
  // A review of the results (asked by the autopilot or a person) starts the count to the next one.
  if (kind === 'results') L('lib_autopilot').patch(app, app.findRecordById('outreaches', o.id), { last_review_at: u.nowIso(), last_review_sends: L('lib_autopilot').counts(app, o.id).sent });
  L('lib_activity').write(ctx, { verb: kind === 'plan' ? 'planned' : 'analysed', outreach: o, count: plan.getInt('version') });
  L('lib_agent').tick(ctx);
  L('lib_audit').note(ctx, { collection: 'plans', record: plan.id, summary: (kind === 'plan' ? 'Plan' : 'Results analysis') + ' version ' + plan.getInt('version') + ' of ' + o.getString('name') + ': ' + sections.length + ' sections, ' + added.length + ' groups, ' + sids.length + ' suggestions (' + applied.length + ' applied)' });
  return { plan: plan.id, version: plan.getInt('version'), kind: kind, sections: sections.length, brief: briefChanged, groups: added, groups_skipped: skipped, suggestions: sids, applied: applied, message: auto ? 'Saved and applied (each change in the change log); changes to sending wait for the owner.' : 'Saved: the person sees it in Plan and analysis and decides on each suggestion.' };
}

/** Does a suggestion change the review setting, the daily limit or the send window (the owner decides)? */
function ownerOnly(a) {
  return !!a && a.type === 'setting' && OWNER_ONLY.indexOf(a.key) >= 0;
}

/* ---------------------------------------------------------- suggestions */

function suggestionRef(app, id) {
  const u = L('lib_util');
  const r = u.byId(app, 'suggestions', String(id || '').trim());
  if (r === null) throw u.fail(404, 'That suggestion no longer exists.', 'not_found', { param: 'suggestion' });
  return r;
}

/** suggestions.list: an outreach's suggestions, open first then newest; decided ones stay listed with who and when. */
function suggestionsList(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const o = L('lib_outreach').ref(app, u.req(p, 'outreach'));
  const status = u.oneOf(p, 'status', SUGGESTION_STATUSES, '');
  const limit = u.int(p, 'limit', 50, 1, 200);
  const where = status !== '' ? 'outreach = {:o} AND status = {:s}' : 'outreach = {:o}';
  const ids = u.rows(app, 'SELECT id FROM suggestions WHERE ' + where + " ORDER BY CASE status WHEN 'open' THEN 0 ELSE 1 END, created DESC, id LIMIT " + limit, { id: '' }, { o: o.id, s: status });
  const plans = {};
  const counts = { open: 0, applied: 0, dismissed: 0 };
  for (const r of u.rows(app, 'SELECT status, COUNT(*) AS n FROM suggestions WHERE outreach = {:o} GROUP BY status', { status: '', n: 0 }, { o: o.id })) counts[r.status] = r.n;
  return { outreach: o.id, suggestions: ids.map((r) => suggestionOut(app, app.findRecordById('suggestions', r.id), plans)), counts: counts };
}

function decide(ctx, r, status, result) {
  const u = L('lib_util');
  r.set('status', status);
  r.set('decided_by', ctx.isAgent ? 'agent' : 'you');
  r.set('decided_at', u.nowIso());
  r.set('result', u.clip(result || '', 500));
  ctx.app.save(r);
  L('lib_bus').touch('suggestions');
}

/** suggestions.apply (people): run the suggestion's action through the same code as its op; it stays listed as applied. */
function apply(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const r = suggestionRef(app, u.req(p, 'suggestion'));
  if (r.getString('status') !== 'open') throw u.fail(409, 'This suggestion was ' + r.getString('status') + ' already.', 'decided');
  const o = app.findRecordById('outreaches', r.getString('outreach'));
  if (o.getString('status') === 'archived') throw u.fail(409, o.getString('name') + ' is archived.', 'archived');
  const a = u.jsonOf(r, 'action', {}) || {};
  const text = actionText(app, a);
  ctx.suggestion = r.id;
  let done = null;
  try {
    done = applyAction(ctx, o, a);
  } finally {
    delete ctx.suggestion;
  }
  decide(ctx, r, 'applied', done.result);
  L('lib_activity').write(ctx, { verb: 'suggestion_applied', outreach: o, value: text });
  L('lib_audit').note(ctx, { collection: 'suggestions', record: r.id, summary: 'Applied a suggestion in ' + o.getString('name') + ': ' + done.result });
  return { suggestion: suggestionOut(app, app.findRecordById('suggestions', r.id), {}), changed: done.changed };
}

/**
 * Run a typed action through the same code as its op; every change to the
 * strategy is a row of the change log (with Undo). Answers { changed, result }.
 */
function applyAction(ctx, o, a) {
  const u = L('lib_util');
  const app = ctx.app;
  const text = actionText(app, a);
  let changed = {};
  let result = text;
  const logged = Object.assign({}, ctx, { logChange: true });
  if (a.type === 'setting') changed = { settings: L('lib_settings').applyOverride(ctx, o, a.key, a.value) };
  else if (a.type === 'brief') changed = L('lib_brief').applyField(ctx, o, a.field, a.value);
  else if (a.type === 'add_group') {
    if (u.count(app, 'SELECT COUNT(*) AS n FROM groups WHERE outreach = {:o} AND LOWER(name) = LOWER({:n})', { o: o.id, n: a.group.name }) > 0) throw u.fail(409, 'This outreach already has a group named ' + a.group.name + '.', 'duplicate');
    const g = L('lib_groups').insert(ctx, o, a.group);
    L('lib_changes').log(ctx, o, 'groups', 'group_create', 'Added the group ' + g.getString('name'), null, L('lib_groups').snapshot(g), g.id, 'suggestion');
    changed = { group: L('lib_groups').out(app, g) };
  } else if (a.type === 'pause_group') {
    const g = u.byId(app, 'groups', a.group);
    if (g === null) throw u.fail(409, 'The group this suggestion names was deleted.', 'gone');
    changed = L('lib_groups').pause(ctx, { group: g.id, log: !(ctx.isAgent || ctx.actor === 'app') });
  } else if (a.type === 'redraft_group') {
    const g = u.byId(app, 'groups', a.group);
    if (g === null) throw u.fail(409, 'The group this suggestion names was deleted.', 'gone');
    const people = u.findMany(app, 'people', "group = {:g} && stage = 'review'", 'stage_at', REDRAFT_MAX, { g: g.id });
    if (people.length === 0) throw u.fail(409, 'Nobody in ' + g.getString('name') + ' has drafts waiting in Review.', 'nothing_to_do');
    // The first ask goes at once; the rest follow one at a time as each lands (the automatic economy).
    const asks = people.map((person, i) => L('lib_agent').want(ctx, 'redraft_email', person, { instruction: a.instruction }, i === 0 ? 'you' : 'app'));
    for (const person of people) L('lib_activity').write(ctx, { verb: 'redraft', person: person });
    result = text + ' (' + people.length + (people.length === 1 ? ' person' : ' people') + ')';
    changed = { people: people.map((x) => x.id), agent: asks[0] };
  } else if (a.type === 'add_competitor') {
    const r2 = L('lib_qualify').addCompetitorTo(logged, o, a.value);
    result = text + (r2.dropped > 0 ? ' (' + r2.dropped + (r2.dropped === 1 ? ' person' : ' people') + ' ruled out)' : '');
    changed = { targeting: L('lib_qualify').targetingView(app, app.findRecordById('outreaches', o.id)), dropped: r2.dropped };
  } else if (a.type === 'exclusion' || a.type === 'threshold') {
    const params = { outreach: o.id };
    if (a.type === 'threshold') params.threshold = a.value;
    else {
      const ex = {};
      ex[a.key] = a.value;
      params.exclude = ex;
    }
    const prevT = L('lib_qualify').targetingOf(o);
    const r3 = L('lib_qualify').update(ctx, params);
    changed = r3;
    if (r3.dropped > 0) result = text + ' (' + r3.dropped + (r3.dropped === 1 ? ' person' : ' people') + ' ruled out)';
    const before = a.type === 'threshold' ? { threshold: prevT.threshold } : { exclude: prevT.exclude };
    const after = a.type === 'threshold' ? { threshold: a.value } : { exclude: Object.assign({}, prevT.exclude, params.exclude) };
    const exLabel = a.type === 'exclusion' ? String(L('lib_qualify').targetingView(app, null).exclude_labels[a.key] || a.key).toLowerCase() : '';
    const summary = a.type === 'threshold' ? 'Set the fit bar: keeps people scoring ' + a.value + '+' : (a.value ? 'Excluded ' : 'Stopped excluding ') + exLabel;
    L('lib_changes').log(ctx, o, 'exclusions', 'targeting', summary, before, after, '', ctx.isAgent || ctx.actor === 'app' ? 'agent' : 'suggestion');
  } else throw u.fail(400, 'This suggestion has no action to apply.', 'invalid_action');
  return { changed: changed, result: result };
}

/** suggestions.dismiss (people): set it aside; it stays listed as dismissed. */
function dismiss(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const r = suggestionRef(app, u.req(p, 'suggestion'));
  if (r.getString('status') !== 'open') throw u.fail(409, 'This suggestion was ' + r.getString('status') + ' already.', 'decided');
  const o = app.findRecordById('outreaches', r.getString('outreach'));
  const text = actionText(app, u.jsonOf(r, 'action', {}) || {});
  decide(ctx, r, 'dismissed', '');
  L('lib_activity').write(ctx, { verb: 'suggestion_dismissed', outreach: o, value: text });
  L('lib_audit').note(ctx, { collection: 'suggestions', record: r.id, summary: 'Dismissed a suggestion in ' + o.getString('name') + ': ' + text });
  return { suggestion: suggestionOut(app, app.findRecordById('suggestions', r.id), {}) };
}

module.exports = { OWNER_ONLY: OWNER_ONLY, ownerOnly: ownerOnly, applyAction: applyAction, KINDS: KINDS, REQUIRED: REQUIRED, ACTIONS: ACTIONS, RESULTS_MIN_SENT: RESULTS_MIN_SENT, list: list, get: get, request: request, resultsRequest: resultsRequest, save: save, suggestionsList: suggestionsList, apply: apply, dismiss: dismiss, checkResultsReady: checkResultsReady, readiness: readiness, actionText: actionText };
