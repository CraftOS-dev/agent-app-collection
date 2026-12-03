/// <reference path="../pb_data/types.d.ts" />
/**
 * QR at the table (the hybrid model): each table has an unguessable token
 * (table_qr) printed as a QR code linking to #/p/t/<token>. Guests add items
 * to the table's open check, call the server or ask for the bill
 * (qr_calls); the server owns the check. A rotated token stops the old
 * code at once.
 */

const TOKEN_ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789';

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}

function newToken() {
  return $security.randomStringWithAlphabet(16, TOKEN_ALPHABET);
}

function link(app, token) {
  const b = L('lib_channels').base(app);
  return b === '' ? '' : b + '/#/p/t/' + token;
}

/** The QR channel of an outlet (or null). */
function channelOf(app, outletId) {
  return u().findOne(app, 'channels', "outlet = {:o} && provider = 'own' && kind = 'qr' && archived = false", { o: outletId });
}

function tableRows(app, outletId) {
  return u().rows(
    app,
    "SELECT f.id AS id, f.label AS label, f.kind AS kind, f.seats AS seats, a.name AS area, a.sort AS area_sort, COALESCE(q.token, '') AS token, COALESCE(q.active, FALSE) AS active, COALESCE(q.id, '') AS qr FROM floor_items f JOIN areas a ON a.id = f.area LEFT JOIN table_qr q ON q.[[table]] = f.id WHERE f.outlet = {:o} AND f.kind IN ('table', 'bar_seat') AND f.hidden = FALSE ORDER BY a.sort, a.name, f.label",
    { id: '', label: '', kind: '', seats: 0, area: '', area_sort: 0, token: '', active: false, qr: '' },
    { o: outletId },
  );
}

/** Natural order of labels (T2 before T10). */
function natural(a, b) {
  const ra = /^(\D*)(\d+)(.*)$/.exec(a);
  const rb = /^(\D*)(\d+)(.*)$/.exec(b);
  if (ra && rb && ra[1] === rb[1] && Number(ra[2]) !== Number(rb[2])) return Number(ra[2]) - Number(rb[2]);
  return a < b ? -1 : a > b ? 1 : 0;
}

/** qr.list: every table and bar seat of the outlet with its QR link. */
function listOp(ctx, p) {
  const o = L('lib_outlets').outletOf(ctx, p);
  const app = ctx.app;
  const rows = tableRows(app, o.id);
  rows.sort((a, b) => a.area_sort - b.area_sort || (a.area < b.area ? -1 : a.area > b.area ? 1 : natural(a.label, b.label)));
  const ch = channelOf(app, o.id);
  return {
    outlet: { id: o.id, name: o.getString('name') },
    base: L('lib_channels').base(app),
    channel: ch !== null ? L('lib_channels').view(app, ch, {}) : null,
    tables: rows.map((r) => ({ table: r.id, label: r.label, kind: r.kind, seats: r.seats, area: r.area, token: r.token, active: r.active, path: r.token !== '' ? '#/p/t/' + r.token : '', link: r.token !== '' ? link(app, r.token) : '' })),
  };
}

/** qr.get: the QR link of one table (the floor's table sheet prints it); qr_on: the outlet takes orders by QR at the table. */
function getOp(ctx, p) {
  const util = u();
  const t = tableRef(ctx, util.req(p, 'table'));
  const q = util.findOne(ctx.app, 'table_qr', 'table = {:t}', { t: t.id });
  const ch = channelOf(ctx.app, t.getString('outlet'));
  return { table: t.id, label: t.getString('label'), outlet: t.getString('outlet'), qr_on: ch !== null && ch.getBool('active'), token: q !== null ? q.getString('token') : '', active: q !== null && q.getBool('active'), path: q !== null ? '#/p/t/' + q.getString('token') : '', link: q !== null ? link(ctx.app, q.getString('token')) : '' };
}

function tableRef(ctx, id) {
  const util = u();
  const t = util.byId(ctx.app, 'floor_items', String(id || ''));
  if (t === null || (t.getString('kind') !== 'table' && t.getString('kind') !== 'bar_seat')) throw util.fail(404, 'No table ' + id + ' (qr.list).', 'not_found', { param: 'table' });
  L('lib_outlets').mustSee(ctx, t.getString('outlet'));
  return t;
}

function make(app, t) {
  const r = u().newRecord(app, 'table_qr');
  r.set('outlet', t.getString('outlet'));
  r.set('table', t.id);
  r.set('token', newToken());
  r.set('active', true);
  r.set('rotated_at', u().nowIso());
  app.save(r);
  return r;
}

/** qr.make: QR codes for every table that has none (or one table). */
function makeOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const o = L('lib_outlets').outletOf(ctx, p);
  let made = 0;
  const one = util.str(p, 'table', '');
  if (one !== '') {
    const t = tableRef(ctx, one);
    if (util.findOne(app, 'table_qr', 'table = {:t}', { t: t.id }) === null) {
      make(app, t);
      made++;
    }
  } else {
    for (const r of tableRows(app, o.id)) {
      if (r.qr !== '') continue;
      make(app, app.findRecordById('floor_items', r.id));
      made++;
    }
  }
  ctx.auditInfo = { collection: 'table_qr', record: '', outlet: o.id, summary: 'Made ' + made + ' table QR code' + (made === 1 ? '' : 's') };
  const out = listOp(ctx, { outlet: o.id });
  out.made = made;
  return out;
}

/** qr.rotate: a new code for a table; the printed one stops working at once. */
function rotateOp(ctx, p) {
  const util = u();
  const t = tableRef(ctx, util.req(p, 'table'));
  let q = util.findOne(ctx.app, 'table_qr', 'table = {:t}', { t: t.id });
  if (q === null) q = make(ctx.app, t);
  else {
    q.set('token', newToken());
    q.set('rotated_at', util.nowIso());
    ctx.app.save(q);
  }
  ctx.auditInfo = { collection: 'table_qr', record: q.id, outlet: t.getString('outlet'), summary: 'New QR code for ' + t.getString('label') };
  return getOp(ctx, { table: t.id });
}

/** qr.set: a table's QR code on or off. */
function setOp(ctx, p) {
  const util = u();
  const t = tableRef(ctx, util.req(p, 'table'));
  let q = util.findOne(ctx.app, 'table_qr', 'table = {:t}', { t: t.id });
  if (q === null) q = make(ctx.app, t);
  q.set('active', util.bool(p, 'active', true));
  ctx.app.save(q);
  ctx.auditInfo = { collection: 'table_qr', record: q.id, outlet: t.getString('outlet'), summary: 'QR code of ' + t.getString('label') + (q.getBool('active') ? ' on' : ' off') };
  return getOp(ctx, { table: t.id });
}

/* ---------------------------------------------------------------- calls */

function callView(r) {
  return { id: r.id, table: r.getString('table'), table_label: r.getString('table_label'), check: r.getString('check'), kind: r.getString('kind'), status: r.getString('status'), at: L('lib_channels').iso(r.getString('at')), done_at: L('lib_channels').iso(r.getString('done_at')), done_by: r.getString('done_by') };
}

function openCalls(app, outletId) {
  return u()
    .findMany(app, 'qr_calls', "outlet = {:o} && status = 'open'", 'at', 50, { o: outletId })
    .map(callView);
}

/** qr.calls: guests waiting for their server or their bill. */
function callsOp(ctx, p) {
  const o = L('lib_outlets').outletOf(ctx, p);
  return { outlet: o.id, calls: openCalls(ctx.app, o.id) };
}

/** qr.call-done: someone went to the table. */
function callDoneOp(ctx, p) {
  const util = u();
  const r = util.byId(ctx.app, 'qr_calls', util.req(p, 'call'));
  if (r === null) throw util.fail(404, 'No such call.', 'not_found', { param: 'call' });
  L('lib_outlets').mustSee(ctx, r.getString('outlet'));
  if (r.getString('status') === 'open') {
    r.set('status', 'done');
    r.set('done_at', util.nowIso());
    r.set('done_by', util.clip(ctx.name || '', 120));
    ctx.app.save(r);
  }
  ctx.auditInfo = { collection: 'qr_calls', record: r.id, outlet: r.getString('outlet'), summary: (r.getString('kind') === 'bill' ? 'Took the bill to ' : 'Went to ') + r.getString('table_label') };
  return callView(r);
}

/** A guest at a table calls: one open call per table and kind; the check's server hears it when they are a member. */
function call(app, outletId, table, checkId, kind) {
  const util = u();
  const open = util.findOne(app, 'qr_calls', "table = {:t} && kind = {:k} && status = 'open'", { t: table.id, k: kind });
  if (open !== null) return { call: callView(open), repeated: true };
  const r = util.newRecord(app, 'qr_calls');
  r.set('outlet', outletId);
  r.set('table', table.id);
  r.set('check', checkId || '');
  r.set('table_label', util.clip(table.getString('label'), 40));
  r.set('kind', kind);
  r.set('status', 'open');
  r.set('at', util.nowIso());
  app.save(r);
  if (checkId) {
    const c = util.byId(app, 'checks', checkId);
    const staff = c !== null ? c.getString('staff') : '';
    if (staff !== '') {
      const members = util.rows(app, "SELECT id FROM members WHERE staff = {:s} AND status = 'active'", { id: '' }, { s: staff }).map((x) => x.id);
      L('lib_notify').notify(app, members, { kind: 'table_call', title: (kind === 'bill' ? 'Bill for ' : 'Service at ') + table.getString('label'), link: '#/register?check=' + checkId, ref: 'qr_call:' + r.id });
    }
  }
  return { call: callView(r), repeated: false };
}

module.exports = { newToken: newToken, link: link, channelOf: channelOf, listOp: listOp, getOp: getOp, makeOp: makeOp, rotateOp: rotateOp, setOp: setOp, callsOp: callsOp, callDoneOp: callDoneOp, openCalls: openCalls, call: call, callView: callView };
