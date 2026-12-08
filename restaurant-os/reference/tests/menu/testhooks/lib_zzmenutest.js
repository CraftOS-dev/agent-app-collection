/// <reference path="../pb_data/types.d.ts" />
/** SCRATCH ONLY (menu tests). Never shipped. */
function emit(ctx, p) {
  ctx.audited = true;
  return { results: require(`${__hooks}/lib_events.js`).emit(ctx, String(p.event), JSON.parse(String(p.payload))) };
}
function cron(ctx) {
  ctx.audited = true;
  return { back: require(`${__hooks}/lib_menu_86.js`).returnDue(ctx.app) };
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
function timing(ctx, p) {
  const m = require(`${__hooks}/lib_menu.js`);
  const o = require(`${__hooks}/lib_outlets.js`).outletOf(ctx, {});
  const runs = Number(p.runs || 10);
  const times = [];
  let n = 0;
  for (let i = 0; i < runs; i++) {
    const t0 = Date.now();
    const g = m.grid(ctx.app, o.id, { mode: 'dine_in' });
    times.push(Date.now() - t0);
    n = g.items.length;
  }
  times.sort((a, b) => a - b);
  return { items: n, median: times[Math.floor(times.length / 2)], max: times[times.length - 1], times: times };
}
function prof(ctx) {
  const m = require(`${__hooks}/lib_menu.js`);
  const o = require(`${__hooks}/lib_outlets.js`).outletOf(ctx, {});
  const out = {};
  const T = (k, f) => { const t0 = Date.now(); for (let i = 0; i < 40; i++) f(); out[k] = (Date.now() - t0) / 40; };
  T('items', () => m.itemsWhere(ctx.app, "status = 'live'", {}));
  T('groups', () => m.groupsAll(ctx.app));
  T('cats', () => m.categoriesAll(ctx.app));
  T('stations', () => m.stationsAll(ctx.app));
  T('six', () => m.eightySixOf(ctx.app, o.id));
  T('windows', () => m.windowsOf(ctx.app, o.id, true));
  T('menus', () => m.menusOf(ctx.app, o.id));
  T('local', () => m.localAt(ctx.app, o.id));
  T('grid', () => m.grid(ctx.app, o.id, {}));
  T('json', () => JSON.stringify(m.grid(ctx.app, o.id, {})));
  return out;
}
module.exports = { emit: emit, cron: cron, ageAsk: ageAsk, timing: timing, prof: prof };
