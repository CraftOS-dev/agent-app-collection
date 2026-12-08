/// <reference path="../pb_data/types.d.ts" />
/** SCRATCH ONLY: see cat_app_teamtest.js. Never shipped. */
function u() {
  return require(`${__hooks}/lib_util.js`);
}
function sales(ctx, p) {
  const util = u();
  const app = ctx.app;
  const rows = util.list(p, 'rows');
  const zone = util.zoneOf(app, p.outlet);
  let n = util.count(app, 'SELECT COUNT(*) AS n FROM sales WHERE outlet = {:o}', { o: p.outlet });
  for (const r of rows) {
    const s = util.newRecord(app, 'sales');
    n++;
    s.set('outlet', p.outlet);
    s.set('number', 500000 + n);
    s.set('receipt_no', 'T-' + n);
    s.set('day', r.day);
    s.set('currency', 'MYR');
    s.set('net_minor', r.net_minor);
    s.set('total_minor', r.net_minor);
    s.set('tips_minor', r.tips_minor || 0);
    s.set('service_minor', r.service_minor || 0);
    s.set('covers', r.covers || 0);
    s.set('training', false);
    const ms = util.utcOf(zone, r.day, (r.hour < 10 ? '0' : '') + r.hour + ':30');
    s.set('closed_at', new Date(ms).toISOString().replace('T', ' '));
    app.save(s);
  }
  return { added: rows.length };
}
function punch(ctx, p) {
  const util = u();
  const r = util.newRecord(ctx.app, 'punches');
  r.set('staff', p.staff);
  r.set('outlet', p.outlet);
  r.set('kind', p.kind);
  r.set('at', String(p.at).replace('T', ' '));
  r.set('day', p.day);
  r.set('shift', p.shift || '');
  r.set('source', 'kiosk');
  r.set('deleted', false);
  r.set('missed', '');
  ctx.app.save(r);
  return { id: r.id };
}
function scan(ctx, p) {
  const c = require(`${__hooks}/lib_team_clock.js`);
  const ms = Date.parse(p.now);
  return { written: p.what === 'risk' ? c.riskScan(ctx.app, ms) : c.missedScan(ctx.app, ms) };
}
function member(ctx, p) {
  const util = u();
  const app = ctx.app;
  const role = util.findOne(app, 'roles', 'code = {:c}', { c: p.role });
  const m = new Record(app.findCollectionByNameOrId('members'));
  m.set('email', p.email);
  m.set('name', p.name);
  m.set('role', role.id);
  m.set('status', 'active');
  m.set('staff', p.staff || '');
  m.set('outlets', []);
  m.set('joined_via', 'invite');
  m.setPassword('demo-pass-1');
  m.set('verified', true);
  app.save(m);
  if (p.staff) {
    const s = app.findRecordById('staff', p.staff);
    s.set('member', m.id);
    app.save(s);
  }
  return { id: m.id };
}
module.exports = { sales: sales, punch: punch, scan: scan, member: member };
