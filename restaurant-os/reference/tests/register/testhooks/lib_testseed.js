/// <reference path="../pb_data/types.d.ts" />
/** SCRATCH ONLY (register builder tests). Never shipped. */
function u() { return require(`${__hooks}/lib_util.js`); }
function rec(app, col, fields) { const r = u().newRecord(app, col); for (const k of Object.keys(fields)) r.set(k, fields[k]); app.save(r); return r; }
function tables(ctx, p) {
  const app = ctx.app;
  const outlet = require(`${__hooks}/lib_outlets.js`).ref(app, p.outlet);
  const area = rec(app, 'areas', { outlet: outlet.id, name: 'Main room', sort: 1, width: 1000, height: 600, active: true });
  const out = {};
  for (let i = 1; i <= 8; i++) out['T' + i] = rec(app, 'floor_items', { area: area.id, outlet: outlet.id, kind: 'table', label: 'T' + i, shape: 'square', seats: 4, seats_min: 1, x: i * 100, y: 100, w: 80, h: 80, rotation: 0, z: i, locked: false, hidden: false, combinable: true, availability: 'in_house', status: 'free' }).id;
  ctx.audited = true;
  return { tables: out, area: area.id };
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
module.exports = { tables, ageAsk };
