/// <reference path="../pb_data/types.d.ts" />
/** SCRATCH ONLY (channels builder tests). Never shipped. */
function u() {
  return require(`${__hooks}/lib_util.js`);
}
function rec(app, col, fields) {
  const r = u().newRecord(app, col);
  for (const k of Object.keys(fields)) r.set(k, fields[k]);
  app.save(r);
  return r;
}
function tables(ctx, p) {
  const app = ctx.app;
  const outlet = require(`${__hooks}/lib_outlets.js`).ref(app, p.outlet);
  let area = u().findOne(app, 'areas', 'outlet = {:o}', { o: outlet.id });
  if (area === null) area = rec(app, 'areas', { outlet: outlet.id, name: 'Main', sort: 1, width: 1000, height: 600, active: true });
  const out = {};
  for (let i = 1; i <= 8; i++) {
    const have = u().findOne(app, 'floor_items', 'outlet = {:o} && label = {:l}', { o: outlet.id, l: 'T' + i });
    out['T' + i] = have !== null ? have.id : rec(app, 'floor_items', { area: area.id, outlet: outlet.id, kind: 'table', label: 'T' + i, shape: 'square', seats: 4, seats_min: 1, x: i * 100, y: 100, w: 80, h: 80, rotation: 0, z: i, locked: false, hidden: false, combinable: true, availability: 'in_house', status: 'free' }).id;
  }
  ctx.audited = true;
  return { tables: out, area: area.id };
}
function minute(ctx) {
  ctx.audited = true;
  return { sent: require(`${__hooks}/lib_channels_sync.js`).minute($app) };
}
function ageAsk(ctx, p) {
  const t = require(`${__hooks}/lib_agent.js`).def(p.job);
  const r = ctx.app.findRecordById(t.collection, p.record);
  const all = JSON.parse(r.getString('agent_asks') || '{}');
  const at = new Date(Date.now() - Number(p.hours) * 3600000).toISOString();
  all[p.job].asked_at = at;
  r.set('agent_asks', all);
  ctx.app.save(r);
  u().exec(ctx.app, 'UPDATE asks SET asked_at = {:t} WHERE job = {:j} AND record = {:r}', { t: at, j: p.job, r: p.record });
  ctx.audited = true;
  return { asked_at: at };
}
function pushes(ctx, p) {
  return u()
    .findMany(ctx.app, 'channel_pushes', 'channel = {:c}', 'created', 0, { c: p.channel })
    .map((r) => ({ id: r.id, kind: r.getString('kind'), state: r.getString('state'), label: r.getString('label'), attempts: r.getInt('attempts'), next_at: r.getString('next_at'), error: r.getString('last_error'), payload: JSON.parse(r.getString('payload') || '{}'), order: r.getString('order') }));
}
function raw(ctx, p) {
  return JSON.parse(JSON.stringify(ctx.app.findRecordById(p.collection, p.id)));
}
function unpauseNow(ctx, p) {
  const r = ctx.app.findRecordById('channels', p.channel);
  r.set('paused_until', new Date(Date.now() - 1000).toISOString());
  ctx.app.save(r);
  ctx.audited = true;
  return { ok: true };
}
/** Does any audit row, notification, push or message hold the text? */
function auditScan(ctx, p) {
  const util = u();
  const like = util.like(p.text);
  const out = {};
  for (const [c, cols] of [['audit', ['summary', 'before', 'after', 'data']], ['notifications', ['title', 'body']], ['channel_pushes', ['payload', 'last_error', 'label']], ['channel_orders', ['raw', 'events', 'errors']], ['asks', ['note', 'result']]]) {
    const where = cols.map((x) => 'CAST([[' + x + ']] AS TEXT) LIKE {:q} ESCAPE \'\\\'').join(' OR ');
    out[c] = util.count(ctx.app, 'SELECT COUNT(*) AS n FROM ' + c + ' WHERE ' + where, { q: like });
  }
  return out;
}
module.exports = { tables, minute, ageAsk, pushes, raw, unpauseNow, auditScan };
