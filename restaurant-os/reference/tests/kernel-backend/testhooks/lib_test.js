/// <reference path="../pb_data/types.d.ts" />
/** SCRATCH ONLY (kernel-backend tests). Never shipped. */
function voidLine(ctx) {
  ctx.auditInfo = { collection: 'outlets', record: '', summary: 'Test void' };
  return { voided: true, approval: ctx.ap.approval };
}
function discount(ctx, p) {
  const a = require(`${__hooks}/lib_approve.js`).need(ctx, { pct: Number(p.pct) });
  ctx.auditInfo = { collection: 'outlets', record: '', summary: 'Test discount ' + p.pct + '%' };
  return { discounted: Number(p.pct), approval: a };
}
function setPhone(ctx, p) {
  const o = require(`${__hooks}/lib_outlets.js`).ref(ctx.app, p.outlet);
  o.set('phone', String(p.phone));
  ctx.app.save(o);
  ctx.auditInfo = { collection: 'outlets', record: o.id, summary: 'Test phone ' + p.phone };
  return { outlet: o.id, phone: o.getString('phone') };
}
function ageAsk(ctx, p) {
  const ag = require(`${__hooks}/lib_agent.js`);
  const t = ag.def(p.job);
  const rec = ctx.app.findRecordById(t.collection, p.record);
  const all = JSON.parse(rec.getString('agent_asks') || '{}');
  const a = all[p.job];
  const at = new Date(Date.now() - Number(p.hours) * 3600000).toISOString();
  a.asked_at = at;
  rec.set('agent_asks', all);
  ctx.app.save(rec);
  require(`${__hooks}/lib_util.js`).exec(ctx.app, 'UPDATE asks SET asked_at = {:t} WHERE job = {:j} AND record = {:r}', { t: at, j: p.job, r: p.record });
  ctx.audited = true;
  return { asked_at: at };
}
function idle(ctx, p) {
  const u = require(`${__hooks}/lib_util.js`);
  const t = new Date(Date.now() - Number(p.minutes) * 60000).toISOString();
  u.exec(ctx.app, "UPDATE staff_sessions SET last_active = {:t} WHERE device = {:d} AND ended = ''", { t: t, d: p.device });
  const n = require(`${__hooks}/lib_devices.js`).expireSessions(ctx.app);
  ctx.audited = true;
  return { ended: n };
}
function note(ctx, p) {
  const o = require(`${__hooks}/lib_outlets.js`).ref(ctx.app, p.outlet);
  const r = JSON.parse(o.getString('receipt') || '{}');
  const before = (r.footer || []).slice();
  r.footer = (r.footer || []).concat([String(p.text)]);
  o.set('receipt', r);
  ctx.app.save(o);
  ctx.auditInfo = { collection: 'outlets', record: o.id, summary: 'Test note', before: { footer: before }, after: { footer: r.footer } };
  return { outlet: o.id, footer: r.footer };
}
function unnote(ctx, x) {
  const o = require(`${__hooks}/lib_outlets.js`).ref(ctx.app, x.params.outlet);
  const r = JSON.parse(o.getString('receipt') || '{}');
  r.footer = (r.footer || []).filter((l) => l !== x.params.text);
  o.set('receipt', r);
  ctx.app.save(o);
  return { ok: true };
}
module.exports = { voidLine: voidLine, discount: discount, setPhone: setPhone, ageAsk: ageAsk, idle: idle, note: note, unnote: unnote };
