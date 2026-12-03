/// <reference path="../pb_data/types.d.ts" />
/**
 * inbox.list: what waits for people, in sections (kernel-contract 6).
 *
 *   for_you  sign-ups waiting for an admin, proposals the caller can decide,
 *            your AI agent's work that went unanswered (Retry), hand-overs
 *   agent    your AI agent's work in flight, its pending proposals, recent answers
 *   alerts   unread notifications
 *   done     decided proposals, finished asks, read notifications
 *
 * Every item: { id, kind, title, when, to, actions, data }. kind: signup |
 * proposal | ask | question | notification; actions name the ops a tap runs
 * (approve, delete, accept, dismiss, undo, retry, read).
 */

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}

const VIEWS = ['for_you', 'agent', 'alerts', 'done'];

function signups(ctx) {
  const u = L('lib_util');
  if (ctx.member === null || !L('lib_auth').can(ctx, 'admin', 'edit')) return [];
  return u.findMany(ctx.app, 'members', "status = 'waiting'", 'created', 50).map((m) => ({
    id: m.id,
    kind: 'signup',
    title: m.getString('name') + ' asks to join',
    when: m.getString('created'),
    to: '#/settings/members/' + m.id,
    actions: ['approve', 'delete'],
    data: { email: m.getString('email'), joined_via: m.getString('joined_via') },
  }));
}

function proposalItems(ctx, status, origin, limit) {
  const u = L('lib_util');
  const filter = (status === 'pending' ? "status = 'pending'" : "status != 'pending'") + (origin ? ' && origin = {:o}' : '');
  const rows = u
    .findMany(ctx.app, 'proposals', filter, status === 'pending' ? 'created' : '-decided_at', limit * 2, { o: origin || '' })
    .filter((r) => L('lib_proposals').canSeeKind(ctx, r.getString('kind')))
    .slice(0, limit);
  return rows.map((r) => {
    const v = L('lib_proposals').view(ctx.app, r, status === 'pending' ? ctx : null);
    return {
      id: r.id,
      kind: 'proposal',
      title: v.title,
      when: status === 'pending' ? v.created : v.decided_at || v.created,
      to: '#/inbox/proposals/' + r.id,
      actions: status === 'pending' ? (ctx.isAgent ? [] : ['accept', 'dismiss']) : v.undo_until !== '' && !ctx.isAgent ? ['undo'] : [],
      data: { proposal_kind: v.kind, status: v.status, risk: v.risk, stale: v.stale, changes: v.changes.length, undo_until: v.undo_until, outlet: v.outlet },
    };
  });
}

function askItems(ctx, filter, limit) {
  const admin = ctx.isAgent || L('lib_auth').can(ctx, 'admin', 'edit');
  return L('lib_agent')
    .asksList(ctx.app, filter, limit * 3)
    .filter((a) => admin || a.by === ctx.memberId || a.by === ctx.staffId)
    .slice(0, limit)
    .map((a) => ({
      id: a.id,
      kind: 'ask',
      title: a.label !== '' && a.label !== a.title ? a.title + ': ' + a.label : a.title,
      when: a.ended_at !== '' ? a.ended_at : a.asked_at,
      to: a.collection === 'agent_questions' ? '#/inbox?view=agent' : '',
      actions: !ctx.isAgent && a.can_retry && a.outcome !== 'done' && a.outcome !== 'cancelled' ? ['retry'] : [],
      data: { job: a.job, collection: a.collection, record: a.record, request: a.request, asked_at: a.asked_at, by_name: a.by_name, open: a.open, outcome: a.outcome, result: a.result, outlet: a.outlet },
    }));
}

function notificationItems(ctx, read, kinds, limit) {
  const u = L('lib_util');
  if (ctx.member === null) return [];
  const bind = { m: ctx.memberId };
  let where = 'member = {:m} && read = ' + (read ? 'true' : 'false');
  if (kinds && kinds.length > 0) {
    where += ' && (' + kinds.map((k, i) => ((bind['k' + i] = k), 'kind = {:k' + i + '}')).join(' || ') + ')';
  }
  return u.findMany(ctx.app, 'notifications', where, '-created', limit, bind).map((r) => {
    const v = L('lib_notify').view(r);
    return { id: v.id, kind: 'notification', title: v.title, when: v.created, to: v.link, actions: read ? [] : ['read'], data: { notification_kind: v.kind, body: v.body, facts: v.facts } };
  });
}

function answered(ctx, limit) {
  const u = L('lib_util');
  const where = ctx.isAgent ? "status = 'answered'" : "status = 'answered' && asked_by = {:m}";
  return u.findMany(ctx.app, 'agent_questions', where, '-answered_at', limit, { m: ctx.memberId || '-' }).map((q) => ({
    id: q.id,
    kind: 'question',
    title: u.clip(u.squash(q.getString('question')), 160),
    when: q.getString('answered_at'),
    to: '#/inbox?view=agent',
    actions: [],
    data: { answer: u.clip(q.getString('answer'), 600), asked_by_name: q.getString('asked_by_name') },
  }));
}

function list(ctx, p) {
  const u = L('lib_util');
  const viewName = u.oneOf(p, 'view', VIEWS, 'for_you');
  const sections = [];
  const add = (key, label, items) => sections.push({ key: key, label: label, items: items });
  if (viewName === 'for_you') {
    add('signups', 'Waiting to join', signups(ctx));
    add('proposals', 'To decide', proposalItems(ctx, 'pending', '', 50));
    add('retry', 'Not picked up', askItems(ctx, 'unanswered', 30));
    add('handovers', 'Passed on by your AI agent', notificationItems(ctx, false, ['agent_request'], 30));
  } else if (viewName === 'agent') {
    add('working', 'Working on', askItems(ctx, 'open', 30));
    add('proposals', 'Proposed', proposalItems(ctx, 'pending', 'agent', 50));
    add('retry', 'Not picked up', askItems(ctx, 'unanswered', 30));
    add('answers', 'Answered', answered(ctx, 20));
  } else if (viewName === 'alerts') {
    add('alerts', 'Alerts', notificationItems(ctx, false, null, 50));
  } else {
    add('decided', 'Decided', proposalItems(ctx, 'decided', '', 30));
    add('finished', 'Finished work', askItems(ctx, 'ended', 30));
    add('read', 'Read', notificationItems(ctx, true, null, 30));
  }
  return { view: viewName, sections: sections };
}

module.exports = { VIEWS: VIEWS, list: list };
