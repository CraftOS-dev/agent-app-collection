/// <reference path="../pb_data/types.d.ts" />
/**
 * Saved segments: a named set of rules over subscribers, kept live (a
 * segment is evaluated each time it is used, so new people who fit join it).
 *
 * A rule is { field, op, value }:
 *   tag        has | has_not                     value: tag name
 *   status     is | is_not                       value: pending|subscribed|unsubscribed|bounced|complained
 *   joined     within_days | before | after      value: days (number) or a date (2026-12-01)
 *   source     is | is_not                       value: manual|import|form|agent|...
 *   opened     within_days | not_within_days | never   value: days
 *   clicked    within_days | not_within_days | never   value: days
 *   email      contains | ends_with              value: text (e.g. "@acme.com")
 *   name       contains | empty | not_empty      value: text
 *   field      is | contains | empty | not_empty value: text; `key` names the custom field
 * match: 'all' (every rule) or 'any' (at least one).
 */

const FIELDS = {
  tag: ['has', 'has_not'],
  status: ['is', 'is_not'],
  joined: ['within_days', 'before', 'after'],
  source: ['is', 'is_not'],
  opened: ['within_days', 'not_within_days', 'never'],
  clicked: ['within_days', 'not_within_days', 'never'],
  email: ['contains', 'ends_with'],
  name: ['contains', 'empty', 'not_empty'],
  field: ['is', 'contains', 'empty', 'not_empty'],
};

function U() {
  return require(`${__hooks}/lib_util.js`);
}

/** Rules made valid; throws one error naming every bad rule. */
function cleanRules(raw) {
  const u = U();
  if (!Array.isArray(raw)) throw u.fail(400, 'rules must be a JSON list, e.g. [{"field":"tag","op":"has","value":"vip"}]');
  const problems = [];
  const out = [];
  raw.forEach((r, i) => {
    const field = String((r && r.field) || '');
    const op = String((r && r.op) || '');
    if (!FIELDS[field]) return problems.push('rule ' + (i + 1) + ': field must be one of ' + Object.keys(FIELDS).join(', '));
    if (FIELDS[field].indexOf(op) < 0) return problems.push('rule ' + (i + 1) + ': op for ' + field + ' must be one of ' + FIELDS[field].join(', '));
    const value = r.value === undefined || r.value === null ? '' : String(r.value).slice(0, 200);
    const needsValue = ['empty', 'not_empty', 'never'].indexOf(op) < 0;
    if (needsValue && value.trim() === '') return problems.push('rule ' + (i + 1) + ': value is required');
    if ((op === 'within_days' || op === 'not_within_days') && !(Number(value) > 0)) return problems.push('rule ' + (i + 1) + ': value must be a number of days');
    if ((op === 'before' || op === 'after') && !isFinite(Date.parse(value))) return problems.push('rule ' + (i + 1) + ': value must be a date like 2026-12-01');
    const rule = { field: field, op: op, value: value.trim() };
    if (field === 'field') {
      const key = String(r.key || '').trim();
      if (key === '') return problems.push('rule ' + (i + 1) + ': key (the custom field name) is required');
      rule.key = key.slice(0, 60);
    }
    out.push(rule);
  });
  if (out.length === 0 && problems.length === 0) problems.push('add at least one rule');
  if (problems.length) throw u.fail(400, problems.join('; '));
  return out;
}

/** A matcher for plain subscriber objects (as lib_subscribers.row() makes them). */
function matcher(match, rules) {
  const now = Date.now();
  const day = 86400000;
  const test = (s, r) => {
    switch (r.field) {
      case 'tag': {
        const has = s.tags.some((t) => t.toLowerCase() === r.value.toLowerCase());
        return r.op === 'has' ? has : !has;
      }
      case 'status':
        return r.op === 'is' ? s.status === r.value : s.status !== r.value;
      case 'joined': {
        if (r.op === 'within_days') return s.joined_ms >= now - Number(r.value) * day;
        const t = Date.parse(r.value);
        return r.op === 'before' ? s.joined_ms < t : s.joined_ms >= t;
      }
      case 'source':
        return r.op === 'is' ? s.source === r.value : s.source !== r.value;
      case 'opened':
      case 'clicked': {
        const at = r.field === 'opened' ? s.opened_ms : s.clicked_ms;
        if (r.op === 'never') return at === 0;
        const inside = at >= now - Number(r.value) * day;
        return r.op === 'within_days' ? inside : !inside;
      }
      case 'email':
        return r.op === 'contains' ? s.email.indexOf(r.value.toLowerCase()) >= 0 : s.email.slice(-r.value.length) === r.value.toLowerCase();
      case 'name': {
        const n = (s.first_name + ' ' + s.last_name).trim().toLowerCase();
        if (r.op === 'empty') return n === '';
        if (r.op === 'not_empty') return n !== '';
        return n.indexOf(r.value.toLowerCase()) >= 0;
      }
      case 'field': {
        const v = s.fields && s.fields[r.key] !== undefined && s.fields[r.key] !== null ? String(s.fields[r.key]) : '';
        if (r.op === 'empty') return v === '';
        if (r.op === 'not_empty') return v !== '';
        if (r.op === 'is') return v.toLowerCase() === r.value.toLowerCase();
        return v.toLowerCase().indexOf(r.value.toLowerCase()) >= 0;
      }
    }
    return false;
  };
  return (s) => (match === 'any' ? rules.some((r) => test(s, r)) : rules.every((r) => test(s, r)));
}

function shape(app, rec, withCount) {
  const u = U();
  const rules = u.getJson(rec, 'rules') || [];
  const out = { id: rec.id, name: rec.getString('name'), match: rec.getString('match') || 'all', rules: rules, updated: u.iso(rec.getString('updated')) };
  if (withCount) {
    const S = require(`${__hooks}/lib_subscribers.js`);
    const all = S.allRows(app);
    const m = matcher(out.match, rules);
    let n = 0;
    let active = 0;
    for (const s of all) {
      if (m(s)) {
        n += 1;
        if (s.status === 'subscribed') active += 1;
      }
    }
    out.count = n;
    out.subscribed = active;
  }
  return out;
}

function list(app) {
  const rows = app.findRecordsByFilter('segments', "id != ''", 'name', 0, 0);
  return { segments: rows.map((r) => shape(app, r, true)), fields: FIELDS };
}

function save(app, e, p) {
  const u = U();
  const id = u.str(p, 'segment', '');
  const rec = id ? u.must(app, 'segments', id, 'segment') : new Record(app.findCollectionByNameOrId('segments'));
  if (!id || u.has(p, 'name')) rec.set('name', u.req(p, 'name', '"Engaged readers"').slice(0, 120));
  if (!id || u.has(p, 'match')) rec.set('match', u.oneOf(p, 'match', ['all', 'any'], 'all'));
  if (!id || u.has(p, 'rules')) rec.set('rules', cleanRules(u.list(p, 'rules', '[{"field":"tag","op":"has","value":"vip"}]')));
  if (!id) rec.set('by', u.actor(e));
  app.save(rec);
  return { segment: shape(app, rec, true) };
}

function remove(app, e, p) {
  const u = U();
  const rec = u.must(app, 'segments', u.req(p, 'segment', '{id}'), 'segment');
  const used = app.findRecordsByFilter('issues', "status != 'sent' && status != 'stopped' && audience ~ {:id}", '', 0, 0, { id: rec.id });
  for (const i of used) {
    i.set('audience', { mode: 'all' });
    app.save(i);
  }
  app.delete(rec);
  return { ok: true, issues_reset: used.length };
}

/** Count and a sample for rules not yet saved (the segment editor's live count). */
function preview(app, p) {
  const u = U();
  const rules = cleanRules(u.list(p, 'rules', '[{"field":"tag","op":"has","value":"vip"}]'));
  const match = u.oneOf(p, 'match', ['all', 'any'], 'all');
  const S = require(`${__hooks}/lib_subscribers.js`);
  const m = matcher(match, rules);
  const hits = S.allRows(app).filter(m);
  return { count: hits.length, subscribed: hits.filter((s) => s.status === 'subscribed').length, sample: hits.slice(0, 8).map((s) => ({ id: s.id, email: s.email, name: (s.first_name + ' ' + s.last_name).trim(), status: s.status })) };
}

module.exports = { FIELDS: FIELDS, cleanRules: cleanRules, matcher: matcher, list: list, save: save, remove: remove, preview: preview, shape: shape };
