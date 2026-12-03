/// <reference path="../pb_data/types.d.ts" />
/** SCRATCH ONLY (safety builder tests). Never shipped. */
function cron(ctx, p) {
  ctx.audited = true;
  const at = Date.parse(String(p.at || '').replace(' ', 'T'));
  const ms = Number.isNaN(at) ? Date.now() : at;
  const c = require(`${__hooks}/lib_safety_cron.js`);
  return { n: p.what === 'certs' ? c.certNotices(ctx.app, ms) : c.markMissed(ctx.app, ms) };
}
function set(ctx, p) {
  ctx.audited = true;
  const r = ctx.app.findRecordById(p.collection, p.id);
  const f = JSON.parse(p.fields || '{}');
  for (const k of Object.keys(f)) r.set(k, f[k]);
  ctx.app.save(r);
  return { ok: true };
}
function sendDeferred(ctx) {
  ctx.audited = true;
  return { sent: require(`${__hooks}/lib_agent.js`).sendDeferred(ctx.app) };
}
function useBy(ctx, p) {
  const L = require(`${__hooks}/lib_safety_labels.js`);
  const u = require(`${__hooks}/lib_util.js`);
  const made = Date.parse(String(p.made).replace(' ', 'T'));
  const ms = L.useBy(p.zone, made, Number(p.hours), p.basis || 'hours');
  return { use_by: new Date(ms).toISOString(), local: u.localAt(p.zone, ms), made_local: u.localAt(p.zone, made) };
}
function todayAt(ctx, p) {
  const S = require(`${__hooks}/lib_safety.js`);
  const o = S.outletOf(ctx, p);
  const at = Date.parse(String(p.at || '').replace(' ', 'T'));
  const clk = S.clock(ctx.app, o.id, at);
  return { day: clk.day, checklists: require(`${__hooks}/lib_safety_checklists.js`).dueToday(ctx.app, o, clk), points: S.pointsState(ctx.app, o, clk, S.settingsOf(ctx.app, o.id)) };
}
function matrix(ctx, p) {
  const m = require(`${__hooks}/lib_safety.js`).allergenMatrix(ctx.app, p.outlet);
  const stock = require(`${__hooks}/lib_stock.js`);
  const diff = [];
  for (const r of m.rows) {
    const mine = Object.keys(r.codes).filter((c) => r.codes[c] !== 'manual').sort();
    const theirs = (stock.allergensOf(ctx.app, r.item) || []).slice().sort();
    if (JSON.stringify(mine) !== JSON.stringify(theirs)) diff.push({ item: r.name, mine: mine, theirs: theirs });
  }
  return { list: m.list, rows: m.rows.length, diff: diff };
}
module.exports = { cron, set, sendDeferred, useBy, todayAt, matrix };
