/// <reference path="../pb_data/types.d.ts" />
/** SCRATCH ONLY (kitchen builder tests). Never shipped. */
function u() { return require(`${__hooks}/lib_util.js`); }
function rec(app, col, fields) { const r = u().newRecord(app, col); for (const k of Object.keys(fields)) r.set(k, fields[k]); app.save(r); return r; }
function tables(ctx, p) {
  const app = ctx.app;
  const outlet = require(`${__hooks}/lib_outlets.js`).ref(app, p.outlet);
  const area = rec(app, 'areas', { outlet: outlet.id, name: 'Main room ' + Date.now(), sort: 1, width: 1000, height: 600, active: true });
  const out = {};
  for (let i = 1; i <= 20; i++) out['T' + i] = rec(app, 'floor_items', { area: area.id, outlet: outlet.id, kind: 'table', label: 'T' + i, shape: 'square', seats: 4, seats_min: 1, x: i * 100, y: 100, w: 80, h: 80, rotation: 0, z: i, locked: false, hidden: false, combinable: true, availability: 'in_house', status: 'free' }).id;
  ctx.audited = true;
  return { tables: out, area: area.id };
}
function shift(v, ms) { if (!v) return v; const n = Date.parse(String(v).replace(' ', 'T')); return new Date(n - ms).toISOString(); }
function age(ctx, p) {
  const app = ctx.app;
  const ms = Number(p.minutes) * 60000;
  for (const t of app.findRecordsByFilter('kitchen_tickets', 'check = {:c}', '', 0, 0, { c: p.check })) {
    t.set('fired_at', shift(t.getString('fired_at'), ms));
    app.save(t);
    for (const it of app.findRecordsByFilter('kitchen_items', 'ticket = {:t}', '', 0, 0, { t: t.id })) { if (it.getString('paced_until') !== '') { it.set('paced_until', shift(it.getString('paced_until'), ms)); app.save(it); } }
  }
  for (const o of app.findRecordsByFilter('kitchen_orders', 'check = {:c}', '', 0, 0, { c: p.check })) { o.set('fired_at', shift(o.getString('fired_at'), ms)); o.set('first_fired_at', shift(o.getString('first_fired_at'), ms)); app.save(o); }
  ctx.audited = true;
  return { ok: true };
}
function ageReady(ctx, p) {
  const app = ctx.app;
  const ms = Number(p.minutes) * 60000;
  for (const o of app.findRecordsByFilter('kitchen_orders', 'check = {:c}', '', 0, 0, { c: p.check })) { o.set('ready_at', shift(o.getString('ready_at'), ms)); app.save(o); }
  ctx.audited = true;
  return { ok: true };
}
module.exports = { tables, age, ageReady };
