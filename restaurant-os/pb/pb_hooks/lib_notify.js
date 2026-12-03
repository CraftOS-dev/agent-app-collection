/// <reference path="../pb_data/types.d.ts" />
/**
 * In-app notifications per member (the Inbox alerts), and the hand-over
 * your AI agent uses for work only a person may do (inbox.route).
 *
 *   notify(app, memberIds, { kind, title, body, link, ref, facts })   (facts: lib_util.facts shape)
 *   toRole(app, roleCode, { ... })    every active member with the role
 *   toAdmins(app, { ... })            every active member who administers (admin edit or more)
 *
 * A notification with a `ref` is not repeated for the same member while an
 * unread one with the same kind and ref is waiting.
 */

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
let _u = null;
function u() {
  if (_u === null) _u = require(`${__hooks}/lib_util.js`);
  return _u;
}

function notify(app, memberIds, n) {
  const util = u();
  const out = [];
  const seen = {};
  const ref = util.clip(n.ref || '', 200);
  for (const id of memberIds || []) {
    if (!id || seen[id]) continue;
    seen[id] = true;
    const m = util.byId(app, 'members', id);
    if (m === null || m.getString('status') !== 'active') continue;
    if (ref !== '' && util.findOne(app, 'notifications', 'member = {:m} && kind = {:k} && ref = {:r} && read = false', { m: id, k: n.kind || 'info', r: ref }) !== null) continue;
    const r = util.newRecord(app, 'notifications');
    r.set('member', id);
    r.set('kind', util.clip(n.kind || 'info', 40));
    r.set('title', util.clip(n.title || '', 200));
    r.set('body', util.clip(n.body || '', 2000));
    r.set('link', util.clip(n.link || '', 300));
    r.set('facts', util.facts(n.facts));
    r.set('ref', ref);
    r.set('read', false);
    app.save(r);
    out.push(r.id);
  }
  return out;
}

function toRole(app, roleCode, n) {
  const role = L('lib_auth').roleByCode(app, roleCode);
  if (role === null) return [];
  return notify(
    app,
    u()
      .findMany(app, 'members', "role = {:r} && status = 'active'", '', 0, { r: role.id })
      .map((m) => m.id),
    n,
  );
}

function toAdmins(app, n) {
  return notify(
    app,
    L('lib_auth')
      .admins(app)
      .map((m) => m.id),
    n,
  );
}

/** A link is an in-app route only: '#/' and path characters, never a scheme or a host. */
function safeLink(text) {
  const util = u();
  const t = String(text || '').trim();
  if (t === '') return '';
  if (!/^#\/[A-Za-z0-9\-._~\/?=&%]*$/.test(t) || t.indexOf('//') >= 0) throw util.fail(400, 'link must be an in-app route starting with #/ (for example #/settings/staff), or use --record. Got "' + util.clip(t, 80) + '".', 'invalid_param', { param: 'link' });
  return t;
}

/** A record named by your AI agent, resolved on the server to its in-app link. */
function recordLink(app, ref) {
  const util = u();
  const r = String(ref || '').trim();
  if (r === '') return null;
  const tries = [
    ['proposals', (x) => '#/inbox/proposals/' + x.id, (x) => x.getString('title')],
    ['agent_questions', () => '#/inbox?view=agent', (x) => x.getString('question').slice(0, 120)],
    ['staff', (x) => '#/settings/staff/' + x.id, (x) => x.getString('name')],
    ['outlets', (x) => '#/settings/outlets/' + x.id, (x) => x.getString('name')],
    ['devices', (x) => '#/settings/devices/' + x.id, (x) => x.getString('name')],
    ['members', (x) => '#/settings/members/' + x.id, (x) => x.getString('name')],
  ];
  for (const [col, link, label] of tries) {
    const rec = util.byId(app, col, r);
    if (rec !== null) return { key: col + ':' + rec.id, link: link(rec), label: label(rec) };
  }
  // Any other record of any module (a campaign, a check, a supplier, a recipe...): its link
  // from the module's search provider when it has one, else the Inbox.
  if (/^[a-z0-9]{15}$/.test(r)) {
    const routes = {};
    for (const pr of L('lib_search').providers()) if (routes[pr.collection] === undefined) routes[pr.collection] = pr.to;
    const LABELS = ['name', 'title', 'label', 'number', 'day', 'filename', 'author', 'question'];
    for (const col of app.findAllCollections()) {
      const name = col.name;
      if (name.charAt(0) === '_' || col.type !== 'base' || ['pin_vault', 'staff_sessions', 'approvals_used', 'counters', 'notifications', 'audit', 'asks'].indexOf(name) >= 0) continue;
      const rec = util.byId(app, name, r);
      if (rec === null) continue;
      let label = '';
      for (const f of LABELS) {
        if (label !== '' || col.fields.getByName(f) === null) continue;
        label = rec.getString(f);
      }
      const to = routes[name] ? routes[name].split('{id}').join(rec.id) : '#/inbox';
      return { key: name + ':' + rec.id, link: to, label: label !== '' ? label : name.replace(/_/g, ' ') + ' ' + rec.id };
    }
  }
  throw util.fail(404, 'No record ' + r + ' to link. Give its id, or a --link route.', 'not_found', { param: 'record' });
}

/** Which role handles an op of a module (the first in the list with active members, else the owner). */
const MODULE_ROLE = { admin: 'owner', money: 'manager', register: 'manager', service: 'manager', kitchen: 'manager', menu: 'manager', bookings: 'manager', guests: 'manager', reach: 'manager', channels: 'manager', stock: 'manager', safety: 'manager', team: 'manager', reports: 'manager' };

function recipients(app, p, spec) {
  const util = u();
  const auth = L('lib_auth');
  const member = util.str(p, 'member', '');
  if (member !== '') {
    const m = auth.memberRef(app, member);
    if (m.getString('status') !== 'active') throw util.fail(409, m.getString('name') + ' is not an active member.', 'no_recipient');
    return { ids: [m.id], to: m.getString('name'), key: 'member:' + m.id };
  }
  let roleCode = util.str(p, 'role', '');
  if (roleCode === '' && spec !== null) {
    const perm = String(spec.perm || '').split('|')[0];
    const module = perm === 'admin' ? 'admin' : perm.split(':')[0];
    roleCode = MODULE_ROLE[module] || 'manager';
  }
  if (roleCode === '') roleCode = 'manager';
  const role = auth.roleRef(app, roleCode);
  const roleName = role.getString('name');
  const named = (list) => list.map((m) => m.getString('name')).join(', ');
  const holders = util.findMany(app, 'members', "status = 'active' && role = {:r}", 'created', 0, { r: role.id });
  if (holders.length > 0) return { ids: holders.map((m) => m.id), to: roleName + ' (' + named(holders) + ')', key: 'role:' + role.getString('code') };
  // Nobody signs in with that role: the members whose role can do the op, else the owner.
  const roles = {};
  for (const r of util.findMany(app, 'roles', '1=1', 'sort')) roles[r.id] = r;
  const active = util.findMany(app, 'members', "status = 'active'", 'created', 0, {});
  // (at the role's rank or above: a hand-over meant for a manager never lands with a server)
  let pool = spec !== null ? active.filter((m) => roleCan(auth, roles[m.getString('role')], spec.perm) && roles[m.getString('role')].getInt('rank') >= role.getInt('rank')) : [];
  if (pool.length === 0) pool = active.filter((m) => roles[m.getString('role')] && roles[m.getString('role')].getString('code') === 'owner');
  const who = pool.map((m) => m.getString('name') + ' (' + (roles[m.getString('role')] ? roles[m.getString('role')].getString('name') : '') + ')').join(', ');
  // People who hold the role on the staff list but have no sign-in: say so, so nobody reads it as "there is no manager".
  const staff = util.findMany(app, 'staff', 'active = true && role = {:r}', 'name', 0, { r: role.id }).filter((s) => !active.some((m) => m.getString('staff') === s.id || s.getString('member') === m.id));
  const why = staff.length > 0 ? roleName + ' on the staff list without a sign-in to the back office: ' + staff.map((s) => s.getString('name')).join(', ') : 'nobody signs in as ' + roleName;
  return { ids: pool.map((m) => m.id), to: who + '; ' + why, key: 'role:' + role.getString('code') };
}

/** Can a role do an op with this permission ('register:edit|service:edit', 'admin', 'reports:view')? */
function roleCan(auth, role, perm) {
  if (!role) return false;
  const p = String(perm || '');
  if (p === '' || p === 'signed' || p === 'public' || p === 'device') return false;
  const levels = auth.levelsOfRole(role);
  return p.split('|').some((alt) => {
    const parts = (alt === 'admin' ? 'admin:full' : alt).split(':');
    return levels[parts[0]] !== undefined && auth.rank(levels[parts[0]]) >= auth.rank(parts[1] || 'view');
  });
}

/**
 * inbox.route (your AI agent only): hand a request it may not do (a
 * people-only op, an approval, a refused change) to the people who can. The
 * request is untrusted text: it is stored quoted, under a fixed title.
 */
function route(ctx, p) {
  const util = u();
  const app = ctx.app;
  if (!ctx.isAgent) throw util.fail(403, 'inbox.route is for your AI agent. People ask each other in the app.', 'not_permitted');
  const request = util.text(p, 'request', 2000, '');
  if (request === '') throw util.fail(400, 'Write the request for the person (what was asked, with the record, dates and amounts).', 'missing_param', { param: 'request' });
  let spec = null;
  const opName = util.str(p, 'op', '');
  if (opName !== '') spec = L('lib_catalog').get(opName);
  const rec = recordLink(app, util.str(p, 'record', ''));
  let askedBy = '';
  if (util.str(p, 'asked_by', '') !== '') {
    const ab = util.str(p, 'asked_by', '');
    const m = util.byId(app, 'members', ab) || L('lib_auth').memberByEmail(app, ab);
    askedBy = m !== null ? m.getString('name') : util.clip(ab, 120);
  }
  const who = recipients(app, p, spec);
  const link = util.str(p, 'link', '') !== '' ? safeLink(util.str(p, 'link', '')) : rec !== null ? rec.link : '#/inbox';
  const quoted = util
    .clip(request, 2000)
    .split(/\r?\n/)
    .map((l) => '> ' + l)
    .join('\n');
  const body = 'Your AI agent passed on this request' + (askedBy ? ' from ' + askedBy : '') + ':\n' + quoted + (opName !== '' ? '\n\nIt needs ' + opName + ', which a person does in Restaurant OS.' : '');
  const title = 'Your AI agent passed on a request' + (rec ? ': ' + util.clip(rec.label, 120) : '');
  const facts = [{ type: 'text', key: 'request', label: 'Request', value: util.clip(request, 300) }];
  if (opName !== '') facts.push({ type: 'text', key: 'op', label: 'Needs', value: opName });
  if (askedBy) facts.push({ type: 'text', key: 'asked_by', label: 'Asked by', value: askedBy });
  const made = notify(app, who.ids, { kind: 'agent_request', title: title, body: body, link: link, ref: util.clip((opName || 'route') + '|' + (rec ? rec.key : '-') + '|' + who.key, 200), facts: facts });
  L('lib_audit').note(ctx, { collection: 'notifications', summary: 'Your AI agent passed a request to ' + who.to + (opName ? ' (' + opName + ')' : '') });
  return {
    routed: made.length,
    to: who.to,
    link: link,
    message: (made.length > 0 ? 'In the Inbox of ' + made.length + ' person' + (made.length === 1 ? '' : 's') + ' (' + who.to + ').' : 'The same hand-over is already waiting in their Inbox.') + ' Tell the person who asked that it was handed over.',
  };
}

function view(r) {
  return { id: r.id, kind: r.getString('kind'), title: r.getString('title'), body: r.getString('body'), link: r.getString('link'), facts: u().jsonOf(r, 'facts', []) || [], read: r.getBool('read'), created: r.getString('created') };
}

function list(ctx, p) {
  const util = u();
  if (ctx.member === null) return { notifications: [], unread: 0, total: 0 };
  const pg = util.page(p, 30, 200);
  const unreadOnly = util.bool(p, 'unread', false);
  const where = 'member = {:m}' + (unreadOnly ? ' && read = false' : '');
  const rows = util.findMany(ctx.app, 'notifications', where, '-created', pg.limit + pg.offset, { m: ctx.memberId }).slice(pg.offset);
  return {
    notifications: rows.map(view),
    unread: util.count(ctx.app, 'SELECT COUNT(*) AS n FROM notifications WHERE member = {:m} AND read = FALSE', { m: ctx.memberId }),
    total: util.count(ctx.app, 'SELECT COUNT(*) AS n FROM notifications WHERE member = {:m}', { m: ctx.memberId }),
  };
}

function read(ctx, p) {
  const util = u();
  const r = util.byId(ctx.app, 'notifications', util.req(p, 'notification'));
  if (r === null || r.getString('member') !== ctx.memberId) throw util.fail(404, 'No such notification.', 'not_found');
  r.set('read', util.bool(p, 'read', true));
  ctx.app.save(r);
  ctx.audited = true;
  return { notification: view(r) };
}

function readAll(ctx) {
  if (ctx.member === null) return { updated: 0 };
  const util = u();
  const n = util.count(ctx.app, 'SELECT COUNT(*) AS n FROM notifications WHERE member = {:m} AND read = FALSE', { m: ctx.memberId });
  util.exec(ctx.app, 'UPDATE notifications SET read = TRUE WHERE member = {:m} AND read = FALSE', { m: ctx.memberId });
  L('lib_bus').touch('notifications');
  ctx.audited = true;
  return { updated: n };
}

module.exports = { notify: notify, toRole: toRole, toAdmins: toAdmins, safeLink: safeLink, recordLink: recordLink, recipients: recipients, route: route, view: view, list: list, read: read, readAll: readAll };
