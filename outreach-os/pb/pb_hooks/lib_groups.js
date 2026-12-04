/// <reference path="../pb_data/types.d.ts" />
/**
 * Target groups (OUTREACH_PAGE Target groups tab): an outreach's audience
 * as several groups, each with its own criteria, message angle, target
 * count and figures. Status active | paused (its queued people wait, its
 * step emails hold) | suggested (proposed by your AI agent's plan: Accept
 * or Dismiss). People without a group are "Ungrouped".
 *
 * Criteria (all optional): roles, seniority, departments, industries,
 * company_size { min, max }, locations, languages, include_keywords,
 * exclude_keywords, exclude_companies, signals, lawful_basis
 * [{ market, note }].
 */

const SENIORITY = ['owner', 'c_level', 'vp', 'director', 'manager', 'staff'];
const SIGNALS = ['hiring', 'funding', 'new_office', 'product_launch', 'leadership_change', 'tech_change', 'none'];
const STATUSES = ['active', 'paused', 'suggested'];
const COLORS = ['blue', 'green', 'amber', 'violet', 'rose', 'teal', 'orange', 'slate'];
const LIST_KEYS = ['roles', 'departments', 'industries', 'locations', 'languages', 'include_keywords', 'exclude_keywords', 'exclude_companies'];
const CRITERIA_KEYS = LIST_KEYS.concat(['seniority', 'signals', 'company_size', 'lawful_basis']);

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}

/* ------------------------------------------------------------ criteria */

function strings(u, raw, key, max, len) {
  if (!Array.isArray(raw)) throw u.fail(400, 'criteria.' + key + ' is a list of words, e.g. ["CTO","Head of Engineering"].', 'invalid_param', { param: 'criteria' });
  const out = [];
  for (const x of raw) {
    const v = u.squash(String(x === null || x === undefined ? '' : x));
    if (v === '') continue;
    if (v.length > len) throw u.fail(400, 'criteria.' + key + ': each item is at most ' + len + ' characters.', 'invalid_param', { param: 'criteria' });
    if (out.indexOf(v) < 0) out.push(v);
  }
  if (out.length > max) throw u.fail(400, 'criteria.' + key + ' takes at most ' + max + ' items.', 'invalid_param', { param: 'criteria' });
  return out;
}

function enums(u, raw, key, allowed) {
  if (!Array.isArray(raw)) throw u.fail(400, 'criteria.' + key + ' is a list from: ' + allowed.join(', ') + '.', 'invalid_param', { param: 'criteria' });
  const out = [];
  const bad = [];
  for (const x of raw) {
    const v = String(x || '').trim().toLowerCase();
    if (allowed.indexOf(v) < 0) bad.push('"' + x + '"');
    else if (out.indexOf(v) < 0) out.push(v);
  }
  if (bad.length > 0) throw u.fail(400, 'criteria.' + key + ' takes: ' + allowed.join(', ') + ' (got ' + bad.join(', ') + ').', 'invalid_param', { param: 'criteria' });
  return allowed.filter((a) => out.indexOf(a) >= 0);
}

/** Check criteria (a JSON object); answers them with only the keys that hold something. */
/**
 * Check criteria; every field in error is named in ONE 400 (data.errors),
 * so a caller fixes them all at once. where: a prefix for the messages
 * (e.g. groups[0]).
 */
function criteriaOf(u, raw, where) {
  if (raw === null || raw === undefined) return {};
  const w = where ? where + '.' : '';
  if (typeof raw !== 'object' || Array.isArray(raw)) throw u.fail(400, w + 'criteria is a JSON object, e.g. {"roles":["CTO"],"locations":["Germany"]}.', 'invalid_param', { param: 'criteria' });
  const errors = [];
  const tryOne = (fn) => {
    try {
      fn();
    } catch (err) {
      if (u.statusOf(err) >= 500) throw err;
      errors.push(w + String((err && err.message) || err));
    }
  };
  const unknown = Object.keys(raw).filter((k) => CRITERIA_KEYS.indexOf(k) < 0);
  if (unknown.length > 0) errors.push(w + 'criteria: unknown ' + (unknown.length === 1 ? 'key ' : 'keys ') + unknown.map((k) => '"' + k + '"').join(', ') + ' (it takes: ' + CRITERIA_KEYS.join(', ') + ').');
  const out = {};
  for (const k of LIST_KEYS) if (raw[k] !== undefined) tryOne(() => (out[k] = strings(u, raw[k], k, k === 'exclude_companies' ? 200 : 30, 120)));
  if (raw.seniority !== undefined) tryOne(() => (out.seniority = enums(u, raw.seniority, 'seniority', SENIORITY)));
  if (raw.signals !== undefined) tryOne(() => (out.signals = enums(u, raw.signals, 'signals', SIGNALS)));
  tryOne(() => sizeAndBasis(u, raw, out));
  if (errors.length > 0) throw u.fail(400, errors.join(' '), 'invalid_param', { param: 'criteria', errors: errors });
  for (const k of Object.keys(out)) if (Array.isArray(out[k]) && out[k].length === 0) delete out[k];
  return out;
}

/** criteria.company_size and criteria.lawful_basis, checked into out. */
function sizeAndBasis(u, raw, out) {
  if (raw.company_size !== undefined && raw.company_size !== null) {
    const cs = raw.company_size;
    if (typeof cs !== 'object' || Array.isArray(cs)) throw u.fail(400, 'criteria.company_size is {"min":10,"max":200} (employees; either may be left out).', 'invalid_param', { param: 'criteria' });
    u.keysOnly(cs, ['min', 'max'], 'criteria.company_size');
    const size = {};
    for (const k of ['min', 'max']) {
      if (cs[k] === undefined || cs[k] === null || cs[k] === '') continue;
      const n = Number(cs[k]);
      if (!Number.isInteger(n) || n < 1 || n > 10000000) throw u.fail(400, 'criteria.company_size.' + k + ' is a whole number of employees.', 'invalid_param', { param: 'criteria' });
      size[k] = n;
    }
    if (size.min !== undefined && size.max !== undefined && size.min > size.max) throw u.fail(400, 'criteria.company_size.min must not be above max.', 'invalid_param', { param: 'criteria' });
    if (Object.keys(size).length > 0) out.company_size = size;
  }
  if (raw.lawful_basis !== undefined) {
    if (!Array.isArray(raw.lawful_basis)) throw u.fail(400, 'criteria.lawful_basis is a list of {"market":"UK","note":"..."}.', 'invalid_param', { param: 'criteria' });
    out.lawful_basis = raw.lawful_basis.slice(0, 20).map((x, i) => {
      u.keysOnly(x, ['market', 'note'], 'criteria.lawful_basis[' + i + ']');
      const market = u.squash(String(x.market || ''));
      const note = u.squash(String(x.note || ''));
      if (market === '' || market.length > 60) throw u.fail(400, 'criteria.lawful_basis[' + i + '].market is the market it covers, e.g. UK.', 'invalid_param', { param: 'criteria' });
      if (note.length > 500) throw u.fail(400, 'criteria.lawful_basis[' + i + '].note is at most 500 characters.', 'invalid_param', { param: 'criteria' });
      return { market: market, note: note };
    });
  }
}

/** The criteria in plain words, one line each (for your AI agent's search and the find ask). */
function criteriaText(c) {
  const lines = [];
  const say = (label, v) => {
    if (Array.isArray(v) && v.length > 0) lines.push(label + ': ' + v.join(', '));
  };
  say('Roles or titles', c.roles);
  say('Seniority', (c.seniority || []).map((x) => x.replace('_', ' ')));
  say('Departments', c.departments);
  say('Industries', c.industries);
  if (c.company_size) lines.push('Company size: ' + (c.company_size.min || 1) + ' to ' + (c.company_size.max ? c.company_size.max : 'any number of') + ' employees');
  say('Locations', c.locations);
  say('Languages', c.languages);
  say('Keywords to include', c.include_keywords);
  say('Keywords to exclude', c.exclude_keywords);
  say('Companies or domains to exclude', c.exclude_companies);
  say('Signals wanted', (c.signals || []).map((x) => x.replace('_', ' ')));
  for (const b of c.lawful_basis || []) lines.push('Lawful basis in ' + b.market + ': ' + b.note);
  return lines;
}

/* -------------------------------------------------------------- reading */

/** A group by id; 404 in plain words. */
/**
 * A group by id or exact name (case-insensitive; within an outreach when
 * given). Several with that name: 409 with the candidates; none: 404 with
 * close matches.
 */
function ref(app, value, outreachId) {
  const u = L('lib_util');
  const v = String(value || '').trim();
  if (v === '') throw u.fail(400, 'Choose a group.', 'missing_param', { param: 'group' });
  const g = u.byId(app, 'groups', v);
  if (g !== null) return g;
  const scope = outreachId ? ' AND outreach = {:o}' : '';
  const hits = u.rows(app, 'SELECT id, outreach FROM groups WHERE LOWER(name) = LOWER({:n})' + scope + ' ORDER BY created LIMIT 5', { id: '', outreach: '' }, { n: v, o: outreachId || '' });
  if (hits.length === 1) return app.findRecordById('groups', hits[0].id);
  if (hits.length > 1) throw u.fail(409, 'Several groups are named "' + v + '": give the outreach (--outreach) or the group id.', 'ambiguous', { param: 'group', candidates: hits.map((h) => ({ id: h.id, outreach: h.outreach })) });
  const close = u.rows(app, "SELECT id, name FROM groups WHERE name LIKE {:q} ESCAPE '\\'" + scope + ' ORDER BY created LIMIT 5', { id: '', name: '' }, { q: u.like(v), o: outreachId || '' });
  throw u.fail(404, 'No group named "' + v + '".', 'not_found', { param: 'group', matches: close.map((r) => ({ id: r.id, name: r.name })) });
}

/** Figures per group of an outreach (key '' = Ungrouped): { people, contacted, replied, interested, meetings, reply_rate }. */
function figures(app, outreachId) {
  const u = L('lib_util');
  const out = {};
  const rows = u.rows(
    app,
    'SELECT COALESCE(p."group", \'\') AS g, COUNT(*) AS people,' +
      " COALESCE(SUM(CASE WHEN p.first_sent_at != '' THEN 1 ELSE 0 END), 0) AS contacted," +
      " COALESCE(SUM(CASE WHEN p.first_sent_at != '' AND p.replied_at != '' THEN 1 ELSE 0 END), 0) AS replied," +
      " COALESCE(SUM(CASE WHEN p.won_at != '' THEN 1 ELSE 0 END), 0) AS interested," +
      " COALESCE(SUM(CASE WHEN p.stage = 'meeting' THEN 1 ELSE 0 END), 0) AS meetings" +
      ' FROM people p WHERE p.outreach = {:o} GROUP BY COALESCE(p."group", \'\')',
    { g: '', people: 0, contacted: 0, replied: 0, interested: 0, meetings: 0 },
    { o: outreachId },
  );
  for (const r of rows) out[r.g] = { people: r.people, contacted: r.contacted, replied: r.replied, interested: r.interested, meetings: r.meetings, reply_rate: r.contacted > 0 ? Math.round((r.replied * 1000) / r.contacted) / 10 : 0 };
  return out;
}

const EMPTY = { people: 0, contacted: 0, replied: 0, interested: 0, meetings: 0, reply_rate: 0 };

/** A group as screens and your AI agent read it. */
function out(app, g, figs) {
  const u = L('lib_util');
  const f = (figs || figures(app, g.getString('outreach')))[g.id] || EMPTY;
  return {
    id: g.id,
    outreach: g.getString('outreach'),
    name: g.getString('name'),
    criteria: u.jsonOf(g, 'criteria', {}) || {},
    angle: g.getString('angle'),
    target: g.getInt('target'),
    status: g.getString('status'),
    color: g.getString('color'),
    order: g.getInt('order'),
    created_by: g.getString('created_by'),
    plan: g.getString('plan'),
    figures: Object.assign({}, f),
    agent: L('lib_agent').view(g),
    created: u.iso(g.getString('created')),
    updated: u.iso(g.getString('updated')),
  };
}

function ordered(app, outreachId, status) {
  const u = L('lib_util');
  const where = status ? "outreach = {:o} && status = {:s}" : 'outreach = {:o}';
  const list = u.findMany(app, 'groups', where, 'order,created', 0, { o: outreachId, s: status || '' });
  // Suggested ones last.
  return list.filter((g) => g.getString('status') !== 'suggested').concat(list.filter((g) => g.getString('status') === 'suggested'));
}

/** groups.list: an outreach's groups (suggested last) with their figures, and Ungrouped. */
function list(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const o = L('lib_outreach').ref(app, u.req(p, 'outreach'));
  const status = u.oneOf(p, 'status', STATUSES, '');
  const figs = figures(app, o.id);
  const groups = ordered(app, o.id, status).map((g) => out(app, g, figs));
  return { outreach: o.id, groups: groups, ungrouped: Object.assign({}, figs[''] || EMPTY), total: groups.length };
}

/** groups.get: one group with its figures, its people by stage and its find ask. */
function get(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const g = ref(app, u.req(p, 'group'));
  const stages = {};
  for (const r of u.rows(app, 'SELECT stage, COUNT(*) AS n FROM people WHERE "group" = {:g} GROUP BY stage', { stage: '', n: 0 }, { g: g.id })) stages[r.stage] = r.n;
  return { group: Object.assign(out(app, g), { stages: stages, criteria_text: criteriaText(u.jsonOf(g, 'criteria', {}) || {}) }) };
}

/** What your AI agent writes for (people.get): the person's group, or null. */
function forAgent(app, groupId) {
  if (!groupId) return null;
  const g = L('lib_util').byId(app, 'groups', groupId);
  if (g === null) return null;
  return { id: g.id, name: g.getString('name'), angle: g.getString('angle'), criteria: criteriaText(L('lib_util').jsonOf(g, 'criteria', {}) || {}) };
}

/* -------------------------------------------------------------- changes */

function nameTaken(app, outreachId, name, exceptId) {
  return L('lib_util').count(app, 'SELECT COUNT(*) AS n FROM groups WHERE outreach = {:o} AND LOWER(name) = LOWER({:n}) AND id != {:x}', { o: outreachId, n: name, x: exceptId || '-' }) > 0;
}

function nextOrder(app, outreachId) {
  const r = L('lib_util').one(app, 'SELECT COALESCE(MAX("order"), 0) AS n FROM groups WHERE outreach = {:o}', { n: 0 }, { o: outreachId });
  return (r === null ? 0 : r.n) + 1;
}

function colorFor(app, outreachId) {
  const n = L('lib_util').count(app, 'SELECT COUNT(*) AS n FROM groups WHERE outreach = {:o}', { o: outreachId });
  return COLORS[n % COLORS.length];
}

function event(ctx, g, change) {
  L('lib_activity').write(ctx, { verb: 'group_changed', outreach: g.getString('outreach'), group: g, label: change, value: g.getString('name') });
}

/**
 * Create a group (groups.create; plans.save for suggested ones; suggestions
 * add_group). v: { name, criteria, angle, target, color, status, plan }.
 */
function insert(ctx, o, v) {
  const u = L('lib_util');
  const app = ctx.app;
  const name = u.squash(String(v.name || ''));
  if (name === '' || name.length > 120) throw u.fail(400, 'name is required: a short name for the group (120 characters at most).', 'missing_param', { param: 'name' });
  if (nameTaken(app, o.id, name, '')) throw u.fail(409, 'This outreach already has a group named ' + name + '.', 'duplicate', { param: 'name' });
  const g = u.newRecord(app, 'groups');
  g.set('outreach', o.id);
  g.set('name', name);
  g.set('criteria', criteriaOf(u, v.criteria));
  g.set('angle', u.clip(String(v.angle || '').trim(), 2000));
  g.set('target', Number.isInteger(v.target) && v.target >= 0 ? v.target : 0);
  g.set('status', v.status || 'active');
  g.set('color', COLORS.indexOf(v.color) >= 0 ? v.color : colorFor(app, o.id));
  g.set('order', nextOrder(app, o.id));
  g.set('created_by', ctx.isAgent ? 'agent' : 'you');
  g.set('plan', v.plan || '');
  g.set('agent', {});
  app.save(g);
  L('lib_activity').write(ctx, { verb: 'group_added', outreach: o, group: g, value: name, label: g.getString('status') });
  return g;
}

function targetOf(u, p) {
  const n = u.num(p, 'target', { whole: true, min: 0, max: 100000 });
  return n === null ? 0 : n;
}

/** groups.create: a new group in an outreach. */
function create(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const o = L('lib_outreach').ref(app, u.req(p, 'outreach'));
  if (o.getString('status') === 'archived') throw u.fail(409, o.getString('name') + ' is archived.', 'archived');
  const color = u.oneOf(p, 'color', COLORS, '');
  const g = insert(ctx, o, { name: u.text(p, 'name', 120, ''), criteria: u.obj(p, 'criteria'), angle: u.text(p, 'angle', 2000, ''), target: targetOf(u, p), color: color });
  if (ctx.isAgent) L('lib_changes').log(ctx, o, 'groups', 'group_create', 'Added the group ' + g.getString('name'), null, snapshot(g), g.id, 'agent');
  L('lib_audit').note(ctx, { collection: 'groups', record: g.id, summary: 'Created the group ' + g.getString('name') + ' in ' + o.getString('name') });
  return { group: out(app, g) };
}

/** What undo restores of a group: its editable fields. */
function snapshot(g) {
  return { name: g.getString('name'), criteria: L('lib_util').jsonOf(g, 'criteria', {}) || {}, angle: g.getString('angle'), target: g.getInt('target'), status: g.getString('status') };
}

/** groups.update: name, criteria (replaced whole), angle, target, color, order. Your AI agent's changes are logged (with Undo). */
function update(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const g = ref(app, u.req(p, 'group'));
  const before = snapshot(g);
  const changed = [];
  if (u.has(p, 'name')) {
    const n = u.squash(u.text(p, 'name', 120, ''));
    if (n === '') throw u.fail(400, 'name cannot be empty.', 'invalid_param', { param: 'name' });
    if (nameTaken(app, g.getString('outreach'), n, g.id)) throw u.fail(409, 'This outreach already has a group named ' + n + '.', 'duplicate', { param: 'name' });
    g.set('name', n);
    changed.push('name');
  }
  if (u.has(p, 'criteria')) {
    g.set('criteria', criteriaOf(u, u.obj(p, 'criteria')));
    changed.push('criteria');
  }
  if (u.has(p, 'angle')) {
    g.set('angle', u.text(p, 'angle', 2000, '').trim());
    changed.push('angle');
  }
  if (u.has(p, 'target')) {
    g.set('target', targetOf(u, p));
    changed.push('target');
  }
  if (u.has(p, 'color')) {
    g.set('color', u.oneOf(p, 'color', COLORS, g.getString('color')));
    changed.push('color');
  }
  if (u.has(p, 'order')) {
    g.set('order', u.int(p, 'order', 0, 0, 10000));
    changed.push('order');
  }
  if (changed.length === 0) throw u.fail(400, 'Nothing to change: give name, criteria, angle, target, color or order.', 'missing_param');
  app.save(g);
  event(ctx, g, 'edited');
  if (ctx.isAgent) {
    const was = {};
    const now = {};
    const after = snapshot(g);
    for (const k of ['name', 'criteria', 'angle', 'target']) {
      if (JSON.stringify(before[k]) === JSON.stringify(after[k])) continue;
      was[k] = before[k];
      now[k] = after[k];
    }
    if (Object.keys(was).length > 0) L('lib_changes').log(ctx, g.getString('outreach'), 'groups', 'group_update', 'Changed ' + Object.keys(was).join(', ') + ' of the group ' + g.getString('name'), was, now, g.id, 'agent');
  }
  L('lib_audit').note(ctx, { collection: 'groups', record: g.id, summary: 'Changed ' + changed.join(', ') + ' of the group ' + g.getString('name') });
  return { group: out(app, g) };
}

function setStatus(ctx, g, to, change) {
  const app = ctx.app;
  g.set('status', to);
  app.save(g);
  app.store().set('oo_dv', String(Date.now()) + '.groups');
  event(ctx, g, change);
  L('lib_audit').note(ctx, { collection: 'groups', record: g.id, summary: change.charAt(0).toUpperCase() + change.slice(1) + ' the group ' + g.getString('name') });
  L('lib_agent').tick(ctx);
  return { group: out(app, g) };
}

/** groups.pause: its queued people wait for research and its step emails hold until it is resumed. Your AI agent's pause is logged (with Undo). */
function pause(ctx, p) {
  const u = L('lib_util');
  const g = ref(ctx.app, u.req(p, 'group'));
  if (g.getString('status') === 'suggested') throw u.fail(409, 'Accept this suggested group first.', 'suggested');
  if (g.getString('status') === 'paused') throw u.fail(409, g.getString('name') + ' is paused already.', 'paused');
  const r = setStatus(ctx, g, 'paused', 'paused');
  // Its find ask (waiting or out) is cancelled: people your AI agent brings for it are refused.
  const A = L('lib_agent');
  const fe = A.entry(g, 'find_people');
  if (fe && (A.isPending(fe) || A.isQueued(fe))) A.patch(ctx.app, ctx.app.findRecordById('groups', g.id), 'find_people', { queued_at: '', done_at: u.nowIso(), cancelled: 'paused' });
  if (ctx.isAgent || ctx.actor === 'app' || p.log === true) L('lib_changes').log(ctx, g.getString('outreach'), 'groups', 'group_pause', 'Paused the group ' + g.getString('name'), { status: 'active' }, { status: 'paused' }, g.id, p.log === true ? 'suggestion' : 'agent');
  return r;
}

/** groups.resume: research and sending for this group go on. */
function resume(ctx, p) {
  const u = L('lib_util');
  const g = ref(ctx.app, u.req(p, 'group'));
  if (g.getString('status') !== 'paused') throw u.fail(409, g.getString('name') + ' is not paused.', 'not_paused');
  return setStatus(ctx, g, 'active', 'resumed');
}

/** groups.accept (people): a group your AI agent suggested becomes active. */
function accept(ctx, p) {
  const u = L('lib_util');
  const g = ref(ctx.app, u.req(p, 'group'));
  if (g.getString('status') !== 'suggested') throw u.fail(409, g.getString('name') + ' is not a suggestion.', 'not_suggested');
  return setStatus(ctx, g, 'active', 'accepted');
}

/** groups.dismiss (people): a group your AI agent suggested goes away. */
function dismiss(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const g = ref(app, u.req(p, 'group'));
  if (g.getString('status') !== 'suggested') throw u.fail(409, g.getString('name') + ' is not a suggestion: delete it instead.', 'not_suggested');
  event(ctx, g, 'dismissed');
  L('lib_audit').note(ctx, { collection: 'groups', record: g.id, summary: 'Dismissed the suggested group ' + g.getString('name') });
  app.delete(app.findRecordById('groups', g.id));
  return { dismissed: g.id };
}

/** groups.duplicate: a copy with the same criteria, angle, target and color, without people. */
function duplicate(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const g = ref(app, u.req(p, 'group'));
  const o = app.findRecordById('outreaches', g.getString('outreach'));
  let name = u.squash(u.text(p, 'name', 120, ''));
  if (name === '') {
    name = g.getString('name') + ' (copy)';
    for (let i = 2; nameTaken(app, o.id, name, '') && i < 100; i++) name = g.getString('name') + ' (copy ' + i + ')';
  }
  const copy = insert(ctx, o, { name: name, criteria: u.jsonOf(g, 'criteria', {}) || {}, angle: g.getString('angle'), target: g.getInt('target'), color: g.getString('color') });
  L('lib_audit').note(ctx, { collection: 'groups', record: copy.id, summary: 'Duplicated the group ' + g.getString('name') + ' as ' + name });
  return { group: out(app, copy) };
}

/** groups.delete (people): only an empty group. */
function remove(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const g = ref(app, u.req(p, 'group'));
  const n = u.count(app, 'SELECT COUNT(*) AS n FROM people WHERE "group" = {:g}', { g: g.id });
  if (n > 0) throw u.fail(409, g.getString('name') + ' has ' + n + (n === 1 ? ' person' : ' people') + ': move them to another group or remove them first.', 'not_empty', { people: n });
  event(ctx, g, 'deleted');
  L('lib_audit').note(ctx, { collection: 'groups', record: g.id, summary: 'Deleted the group ' + g.getString('name') });
  app.delete(app.findRecordById('groups', g.id));
  return { deleted: g.id };
}

/**
 * A group of an outreach for intake and moves (people.add --group,
 * people.set-group): '' = Ungrouped. Refused when it belongs to another
 * outreach or is only a suggestion.
 */
function forPeople(app, outreachId, value, adding) {
  const u = L('lib_util');
  const v = String(value || '').trim();
  if (v === '' || v === 'ungrouped') return null;
  const g = ref(app, v, outreachId);
  if (g.getString('outreach') !== outreachId) throw u.fail(400, 'That group belongs to another outreach.', 'invalid_param', { param: 'group' });
  if (g.getString('status') === 'suggested') throw u.fail(409, 'Accept the suggested group ' + g.getString('name') + ' first.', 'suggested', { param: 'group' });
  // A paused group takes nobody new (its find was cancelled when it was paused).
  if (adding && g.getString('status') === 'paused') throw u.fail(409, g.getString('name') + ' is paused: nobody is added to it until it is resumed.', 'paused', { param: 'group' });
  return g;
}

module.exports = { snapshot: snapshot, SENIORITY: SENIORITY, SIGNALS: SIGNALS, STATUSES: STATUSES, COLORS: COLORS, CRITERIA_KEYS: CRITERIA_KEYS, criteriaOf: criteriaOf, criteriaText: criteriaText, ref: ref, figures: figures, out: out, list: list, get: get, forAgent: forAgent, insert: insert, create: create, update: update, pause: pause, resume: resume, accept: accept, dismiss: dismiss, duplicate: duplicate, remove: remove, forPeople: forPeople };
