/// <reference path="../pb_data/types.d.ts" />
/**
 * The change log (AUTOPILOT.md A3): every change to an outreach's
 * strategy that your AI agent makes (or a suggestion applied) is a row:
 * area groups | exclusions | brief | settings, a summary built by code,
 * what it was before and after, and Undo (people).
 *
 * kinds: group_create, group_update, group_pause, brief, settings,
 * targeting. `before` holds what undo restores.
 */

const AREAS = ['groups', 'exclusions', 'brief', 'settings'];

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}

/** Write one change row (and its feed line). Answers the row. */
function log(ctx, o, area, kind, summary, before, after, ref, source) {
  const u = L('lib_util');
  const app = ctx.app;
  const oid = typeof o === 'string' ? o : o.id;
  const r = u.newRecord(app, 'changes');
  r.set('outreach', oid);
  r.set('at', u.nowIso());
  r.set('by', ctx.isAgent || ctx.actor === 'app' ? 'agent' : 'you');
  r.set('area', area);
  r.set('kind', kind);
  r.set('ref', ref || '');
  r.set('summary', u.clip(u.squash(summary), 500));
  r.set('before', before === undefined ? null : before);
  r.set('after', after === undefined ? null : after);
  r.set('source', source || '');
  // The suggestion it applied (undo puts that suggestion back to open).
  r.set('suggestion', ctx.suggestion || '');
  app.save(r);
  // A suggestion you applied has its own feed line (suggestion_applied).
  if (!(source === 'suggestion' && r.getString('by') === 'you')) L('lib_activity').write(ctx, { verb: 'changed', outreach: oid, value: summary, label: r.getString('by') });
  L('lib_bus').touch('changes');
  return r;
}

function out(r) {
  const u = L('lib_util');
  return {
    id: r.id,
    outreach: r.getString('outreach'),
    at: u.iso(r.getString('at')),
    by: r.getString('by'),
    area: r.getString('area'),
    kind: r.getString('kind'),
    ref: r.getString('ref'),
    summary: r.getString('summary'),
    before: u.jsonOf(r, 'before', null),
    after: u.jsonOf(r, 'after', null),
    source: r.getString('source'),
    suggestion: r.getString('suggestion'),
    undone_at: u.iso(r.getString('undone_at')),
    can_undo: r.getString('undone_at') === '',
  };
}

/** changes.list: an outreach's change log, newest first. */
function list(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const o = L('lib_outreach').ref(app, u.req(p, 'outreach'));
  const limit = u.int(p, 'limit', 50, 1, 200);
  const offset = u.cursor(p);
  const area = u.oneOf(p, 'area', AREAS, '');
  const where = area !== '' ? 'outreach = {:o} AND area = {:a}' : 'outreach = {:o}';
  const total = u.count(app, 'SELECT COUNT(*) AS n FROM changes WHERE ' + where, { o: o.id, a: area });
  const ids = u.rows(app, 'SELECT id FROM changes WHERE ' + where + ' ORDER BY at DESC, id DESC LIMIT ' + limit + ' OFFSET ' + offset, { id: '' }, { o: o.id, a: area });
  const rows = ids.map((r) => out(app.findRecordById('changes', r.id)));
  return { outreach: o.id, changes: rows, total: total, next_cursor: offset + rows.length < total ? String(offset + rows.length) : '' };
}

/** The latest n changes of an outreach (its page). */
function latest(app, oid, n) {
  const u = L('lib_util');
  return u.rows(app, 'SELECT id FROM changes WHERE outreach = {:o} ORDER BY at DESC, id DESC LIMIT ' + n, { id: '' }, { o: oid }).map((r) => out(app.findRecordById('changes', r.id)));
}

/**
 * changes.undo (people): put back what the change replaced. A created
 * group goes (refused while people are in it: pause it instead); a changed
 * group, the brief fields, the outreach's settings and its targeting get
 * their earlier values back.
 */
function undo(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const r = u.byId(app, 'changes', u.req(p, 'change'));
  if (r === null) throw u.fail(404, 'That change is no longer in the log.', 'not_found', { param: 'change' });
  // Your AI agent undoes its own changes (the user asked in chat); a change the user made is theirs.
  if (ctx.isAgent && r.getString('by') !== 'agent') throw u.fail(403, 'The user made this change: they undo it in the outreach page, Changes.', 'agent_not_permitted');
  if (r.getString('undone_at') !== '') throw u.fail(409, 'This change was undone already.', 'undone');
  const o = app.findRecordById('outreaches', r.getString('outreach'));
  const kind = r.getString('kind');
  const before = u.jsonOf(r, 'before', null);
  const ref = r.getString('ref');
  const quiet = Object.assign({}, ctx, { audited: true });
  if (kind === 'group_create') {
    const g = u.byId(app, 'groups', ref);
    if (g !== null) {
      const n = u.count(app, 'SELECT COUNT(*) AS n FROM people WHERE "group" = {:g}', { g: g.id });
      if (n > 0) throw u.fail(409, g.getString('name') + ' has ' + n + (n === 1 ? ' person' : ' people') + ' now: pause the group instead.', 'not_empty');
      app.delete(app.findRecordById('groups', g.id));
    }
  } else if (kind === 'group_update' || kind === 'group_pause') {
    const g = u.byId(app, 'groups', ref);
    if (g === null) throw u.fail(409, 'That group was deleted.', 'gone');
    for (const k of Object.keys(before || {})) g.set(k, before[k]);
    app.save(g);
    app.store().set('oo_dv', String(Date.now()) + '.groups');
  } else if (kind === 'brief') {
    const b = L('lib_brief').of(app.findRecordById('outreaches', o.id));
    const fresh = app.findRecordById('outreaches', o.id);
    const next = Object.assign({}, b, before || {});
    next.updated_at = u.nowIso();
    fresh.set('brief', next);
    app.save(fresh);
  } else if (kind === 'settings') {
    const fresh = app.findRecordById('outreaches', o.id);
    const ov = L('lib_settings').overridesOf(fresh);
    for (const k of Object.keys(before || {})) {
      if (before[k] === null) delete ov[k];
      else ov[k] = before[k];
    }
    fresh.set('settings', ov);
    app.save(fresh);
    app.store().set('oo_dv', String(Date.now()) + '.settings');
  } else if (kind === 'targeting') {
    const fresh = app.findRecordById('outreaches', o.id);
    const t = L('lib_qualify').targetingOf(fresh);
    fresh.set('targeting', Object.assign({}, t, before || {}));
    app.save(fresh);
  } else throw u.fail(409, 'This change cannot be undone.', 'cannot_undo');
  r.set('undone_at', u.nowIso());
  app.save(r);
  // The suggestion this change applied is open again (the user decides anew).
  const sid = r.getString('suggestion');
  const sug = sid !== '' ? u.byId(app, 'suggestions', sid) : null;
  if (sug !== null && sug.getString('status') === 'applied') {
    sug.set('status', 'open');
    sug.set('decided_by', '');
    sug.set('decided_at', '');
    sug.set('result', '');
    app.save(sug);
    L('lib_bus').touch('suggestions');
  }
  L('lib_bus').touch('outreaches');
  L('lib_bus').touch('changes');
  L('lib_activity').write(quiet, { verb: 'change_undone', outreach: o, value: r.getString('summary') });
  L('lib_audit').note(ctx, { collection: 'changes', record: r.id, summary: 'Undid: ' + r.getString('summary') });
  return { change: out(app.findRecordById('changes', r.id)) };
}

module.exports = { AREAS: AREAS, log: log, out: out, list: list, latest: latest, undo: undo };
