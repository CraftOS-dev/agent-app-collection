/// <reference path="../pb_data/types.d.ts" />
/**
 * Tip pools and tip runs. A pool belongs to an outlet: its method (hours
 * worked, points by role times hours, or a percent per role), its roles and
 * its sources (card tips and cash tips taken at the register, cash tips
 * declared at clock-out, a share of the service charge). A run shares what
 * the sources took over a period (plus any amount a person adds, such as
 * the tip jar) among the people of those roles who worked, with the
 * arithmetic kept on every share. A role nobody worked in drops out and the
 * percents of the roles left are shared in proportion (80/15/5 with the
 * barback away pays 80/85 and 5/85). Amounts split exactly (largest
 * remainder). Runs are calculated and exported, never paid out from here.
 * Your AI agent may calculate a draft run and propose pool changes; it never
 * approves or exports.
 */

const METHODS = ['hours', 'points', 'percent'];
const REOPEN = "s.id NOT IN (SELECT sale FROM refunds WHERE kind = 'reopen')";

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}
function M() {
  return L('lib_money');
}

function poolView(app, r) {
  const util = u();
  const roles = L('lib_team').rolesById(app);
  return {
    id: r.id,
    outlet: r.getString('outlet'),
    name: r.getString('name'),
    method: r.getString('method'),
    roles: (util.jsonOf(r, 'roles', []) || []).map((x) => Object.assign({}, x, { name: roles[x.role] ? roles[x.role].getString('name') : '' })),
    sources: util.jsonOf(r, 'sources', {}) || {},
    active: r.getBool('active'),
  };
}

function poolRef(ctx, id) {
  const util = u();
  const r = util.byId(ctx.app, 'tip_pools', String(id || '')) || util.findOne(ctx.app, 'tip_pools', 'name = {:n}', { n: String(id || '') });
  if (r === null) throw util.fail(404, 'No tip pool ' + id + '. Run tips.pools to see them.', 'not_found');
  L('lib_outlets').mustSee(ctx, r.getString('outlet'));
  return r;
}

/** tips.pools: the outlet's pools. */
function poolsOp(ctx, p) {
  const util = u();
  const outlet = L('lib_outlets').outletOf(ctx, p);
  return util.findMany(ctx.app, 'tip_pools', 'outlet = {:o}', '-active,name', 0, { o: outlet.id }).map((r) => poolView(ctx.app, r));
}

function readRoles(ctx, p, method) {
  const util = u();
  const raw = util.list(p, 'roles');
  if (raw === undefined) return undefined;
  if (raw.length === 0) throw util.fail(400, 'roles needs at least one role.', 'invalid_param', { param: 'roles' });
  const seen = {};
  return raw.map((x, i) => {
    const ref = String((x && x.role) || '');
    const role = util.byId(ctx.app, 'roles', ref) || util.findOne(ctx.app, 'roles', 'code = {:c} || name = {:c}', { c: ref });
    if (role === null) throw util.fail(404, 'roles[' + i + ']: no role ' + ref + '. Run roles.list.', 'not_found', { param: 'roles' });
    if (seen[role.id]) throw util.fail(400, 'roles: ' + role.getString('name') + ' twice.', 'invalid_param', { param: 'roles' });
    seen[role.id] = true;
    const out = { role: role.id };
    if (method === 'percent') {
      const v = Number(x.pct);
      if (!Number.isFinite(v) || v <= 0 || v > 100) throw util.fail(400, 'roles[' + i + '].pct is a percent above 0 (e.g. 80).', 'invalid_param', { param: 'roles' });
      out.pct = Math.round(v * 100) / 100;
    } else if (method === 'points') {
      const v = Number(x.points);
      if (!Number.isFinite(v) || v <= 0 || v > 100) throw util.fail(400, 'roles[' + i + '].points is a number above 0 (e.g. 10).', 'invalid_param', { param: 'roles' });
      out.points = Math.round(v * 100) / 100;
    }
    return out;
  });
}

function readSources(p) {
  const util = u();
  const raw = util.obj(p, 'sources');
  if (raw === undefined) return undefined;
  const bp = raw.service_bp === undefined || raw.service_bp === null ? 0 : Number(raw.service_bp);
  if (!Number.isInteger(bp) || bp < 0 || bp > 10000) throw util.fail(400, 'sources.service_bp is basis points of the service charge, 0 to 10000.', 'invalid_param', { param: 'sources' });
  return { card_tips: raw.card_tips === true, cash_tips: raw.cash_tips === true, declared_cash: raw.declared_cash === true, service_bp: bp };
}

/** tips.pool-save: add or change a pool (from your AI agent, a proposal). */
function poolSaveOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const id = util.str(p, 'pool', '');
  let r;
  if (id !== '') r = poolRef(ctx, id);
  else {
    const outlet = L('lib_outlets').outletOf(ctx, p);
    r = util.newRecord(app, 'tip_pools');
    r.set('outlet', outlet.id);
    r.set('active', true);
    r.set('sources', { card_tips: true, cash_tips: true, declared_cash: true, service_bp: 0 });
  }
  const before = r.isNew() ? null : poolView(app, r);
  if (util.has(p, 'name')) r.set('name', util.clip(util.squash(util.text(p, 'name', 80, '')), 80));
  if (r.getString('name') === '') throw util.fail(400, 'name is required.', 'missing_param', { param: 'name' });
  const method = util.oneOf(p, 'method', METHODS, r.getString('method') || '');
  if (method === '') throw util.fail(400, 'method is hours, points or percent.', 'missing_param', { param: 'method' });
  r.set('method', method);
  const roles = readRoles(ctx, p, method);
  if (roles !== undefined) r.set('roles', roles);
  else if (r.isNew()) throw util.fail(400, 'roles is required, e.g. [{"role":"bartender","pct":80}]', 'missing_param', { param: 'roles' });
  else if (util.has(p, 'method')) r.set('roles', readRoles(ctx, { roles: (util.jsonOf(r, 'roles', []) || []).map((x) => Object.assign({ pct: 100, points: 1 }, x)) }, method));
  const sources = readSources(p);
  if (sources !== undefined) r.set('sources', sources);
  if (util.has(p, 'active')) r.set('active', util.bool(p, 'active', true));
  app.save(r);
  const after = poolView(app, r);
  ctx.auditInfo = { collection: 'tip_pools', record: r.id, outlet: r.getString('outlet'), summary: (before === null ? 'Tip pool added: ' : 'Tip pool changed: ') + after.name, before: before, after: after };
  return after;
}

/* ------------------------------------------------------------ the arithmetic */

/**
 * What the sources took over a period at an outlet: { card, cash, declared, service }.
 * One pass over the period's sales (by day) and their payments (by sale), card and cash together.
 */
function sourceTotals(app, outletId, from, to) {
  const util = u();
  const tips = util.one(
    app,
    "SELECT CAST(COALESCE(SUM(CASE WHEN p.kind != 'cash' THEN p.tip_minor ELSE 0 END), 0) AS INTEGER) AS card, CAST(COALESCE(SUM(CASE WHEN p.kind = 'cash' THEN p.tip_minor ELSE 0 END), 0) AS INTEGER) AS cash FROM sales s JOIN payments p ON p.sale = s.id WHERE s.outlet = {:o} AND s.day >= {:a} AND s.day <= {:b} AND +s.training = 0 AND p.status = 'ok' AND " + REOPEN,
    { card: 0, cash: 0 },
    { o: outletId, a: from, b: to },
  ) || { card: 0, cash: 0 };
  const declared = util.one(app, 'SELECT COALESCE(SUM(CAST(tips_declared_minor AS INTEGER)), 0) AS n FROM punches WHERE outlet = {:o} AND day >= {:a} AND day <= {:b} AND deleted = FALSE', { n: 0 }, { o: outletId, a: from, b: to }).n;
  const service = util.one(app, 'SELECT COALESCE(SUM(CAST(s.service_minor AS INTEGER)), 0) AS n FROM sales s WHERE s.outlet = {:o} AND s.day >= {:a} AND s.day <= {:b} AND +s.training = 0 AND ' + REOPEN, { n: 0 }, { o: outletId, a: from, b: to }).n;
  return { card: tips.card, cash: tips.cash, declared: declared, service: service };
}

/** Share a period's tips by a pool: { total_minor, sources, shares, math, unassigned_minor }. */
function compute(app, pool, from, to, extraMinor) {
  const util = u();
  const outletId = pool.getString('outlet');
  const o = util.byId(app, 'outlets', outletId);
  const cur = o ? o.getString('currency') : '';
  const src = util.jsonOf(pool, 'sources', {}) || {};
  const tot = sourceTotals(app, outletId, from, to);
  const sources = [];
  if (src.card_tips) sources.push({ key: 'card_tips', minor: tot.card });
  if (src.cash_tips) sources.push({ key: 'cash_tips', minor: tot.cash });
  if (src.declared_cash) sources.push({ key: 'declared_cash', minor: tot.declared });
  if (src.service_bp > 0) sources.push({ key: 'service_share', minor: Math.round((tot.service * src.service_bp) / 10000), service_minor: tot.service, bp: src.service_bp });
  if (extraMinor > 0) sources.push({ key: 'added', minor: extraMinor });
  const total = sources.reduce((a, s) => a + s.minor, 0);
  const method = pool.getString('method');
  const poolRoles = util.jsonOf(pool, 'roles', []) || [];
  const roleRecs = L('lib_team').rolesById(app);
  const worked = L('lib_team_clock').worked(app, outletId, from, to);
  const people = {};
  for (const r of poolRoles) people[r.role] = [];
  for (const sid of Object.keys(worked)) {
    const st = util.byId(app, 'staff', sid);
    if (st === null) continue;
    const role = st.getString('role');
    if (people[role] === undefined) continue;
    const minutes = Object.keys(worked[sid].days).reduce((a, d) => a + worked[sid].days[d].paid_min, 0);
    if (minutes <= 0) continue;
    people[role].push({ staff: sid, name: st.getString('display_name') || st.getString('name'), minutes: minutes });
  }
  const fmt = (m) => M().fromMinor(m, cur);
  const h = (m) => (Math.round((m / 60) * 10) / 10).toFixed(1);
  const roleRows = poolRoles.map((r) => ({ role: r.role, name: roleRecs[r.role] ? roleRecs[r.role].getString('name') : '', pct: r.pct, points: r.points, present: people[r.role].length > 0, workers: people[r.role].length, minutes: people[r.role].reduce((a, x) => a + x.minutes, 0) }));
  const shares = [];
  const present = roleRows.filter((r) => r.present);
  if (method === 'percent') {
    const pctTotal = present.reduce((a, r) => a + r.pct, 0);
    const roleAmounts = M().allocate(
      total,
      present.map((r) => r.pct * 100),
    );
    present.forEach((r, i) => {
      const list = people[r.role];
      const each = M().allocate(
        roleAmounts[i],
        list.map((x) => x.minutes),
      );
      list.forEach((x, j) => {
        const one = list.length === 1;
        shares.push({
          staff: x.staff,
          name: x.name,
          role: r.role,
          role_name: r.name,
          minutes: x.minutes,
          hours: Number(h(x.minutes)),
          pct: r.pct,
          share_minor: each[j],
          calc: { pct: r.pct, pct_total: pctTotal, total_minor: total, role_minor: roleAmounts[i], minutes: x.minutes, role_minutes: r.minutes },
          math: r.pct + '/' + pctTotal + ' x ' + fmt(total) + ' = ' + fmt(roleAmounts[i]) + (one ? '' : '; x ' + h(x.minutes) + ' h / ' + h(r.minutes) + ' h = ' + fmt(each[j])),
        });
      });
    });
  } else {
    const flat = [];
    for (const r of present) for (const x of people[r.role]) flat.push({ x: x, r: r, weight: method === 'points' ? r.points * x.minutes : x.minutes });
    const wTotal = flat.reduce((a, f) => a + f.weight, 0);
    const each = M().allocate(
      total,
      flat.map((f) => f.weight),
    );
    flat.forEach((f, j) => {
      shares.push({
        staff: f.x.staff,
        name: f.x.name,
        role: f.r.role,
        role_name: f.r.name,
        minutes: f.x.minutes,
        hours: Number(h(f.x.minutes)),
        points: method === 'points' ? f.r.points : undefined,
        share_minor: each[j],
        calc: { weight: f.weight, weight_total: wTotal, total_minor: total, minutes: f.x.minutes, points: method === 'points' ? f.r.points : null },
        math: method === 'points' ? f.r.points + ' pts x ' + h(f.x.minutes) + ' h / ' + Math.round((wTotal / 60) * 10) / 10 + ' pt h x ' + fmt(total) + ' = ' + fmt(each[j]) : h(f.x.minutes) + ' h / ' + h(wTotal) + ' h x ' + fmt(total) + ' = ' + fmt(each[j]),
      });
    });
  }
  const assigned = shares.reduce((a, s) => a + s.share_minor, 0);
  return {
    currency: cur,
    total_minor: total,
    sources: sources,
    shares: shares,
    unassigned_minor: total - assigned,
    math: { method: method, roles: roleRows, absent: roleRows.filter((r) => !r.present).map((r) => r.name), pct_total: method === 'percent' ? present.reduce((a, r) => a + r.pct, 0) : null },
  };
}

function runView(app, r) {
  const util = u();
  const pool = util.byId(app, 'tip_pools', r.getString('pool'));
  return {
    id: r.id,
    pool: r.getString('pool'),
    pool_name: pool ? pool.getString('name') : '',
    method: pool ? pool.getString('method') : '',
    outlet: r.getString('outlet'),
    from: r.getString('from'),
    to: r.getString('to'),
    total_minor: r.getInt('total_minor'),
    currency: r.getString('currency'),
    sources: util.jsonOf(r, 'sources', []) || [],
    shares: util.jsonOf(r, 'shares', []) || [],
    math: util.jsonOf(r, 'math', {}) || {},
    status: r.getString('status'),
    approved_by: r.getString('approved_by'),
    approved_at: r.getString('approved_at'),
    exported_at: r.getString('exported_at'),
    made_by: r.getString('made_by'),
    by_name: r.getString('by_name'),
    created: r.getString('created'),
  };
}

function runRef(ctx, id) {
  const r = u().byId(ctx.app, 'tip_runs', String(id || ''));
  if (r === null) throw u().fail(404, 'No tip run ' + id + '. Run tips.runs to see them.', 'not_found');
  L('lib_outlets').mustSee(ctx, r.getString('outlet'));
  return r;
}

function periodParams(ctx, p, pool) {
  const util = u();
  const today = L('lib_outlets').today(ctx.app, pool.getString('outlet'));
  const from = util.day(p, 'from', util.dayAdd(today, -1));
  const to = util.day(p, 'to', from);
  if (to < from) throw util.fail(400, 'to is on or after from.', 'invalid_param', { param: 'to' });
  if (util.daysBetween(from, to) > 31) throw util.fail(400, 'A tip run covers at most 31 days.', 'invalid_param', { param: 'to' });
  const o = util.byId(ctx.app, 'outlets', pool.getString('outlet'));
  const extra = util.money(p, 'amount', o ? o.getString('currency') : 'USD', {}) || 0;
  if (extra < 0) throw util.fail(400, 'amount is 0 or more.', 'invalid_param', { param: 'amount' });
  return { from: from, to: to, extra: extra };
}

/** tips.preview: the arithmetic of a run without saving it. */
function previewOp(ctx, p) {
  const util = u();
  const pool = poolRef(ctx, util.req(p, 'pool'));
  const per = periodParams(ctx, p, pool);
  return Object.assign({ pool: pool.id, pool_name: pool.getString('name'), method: pool.getString('method'), from: per.from, to: per.to }, compute(ctx.app, pool, per.from, per.to, per.extra));
}

/** tips.run: calculate and keep a draft run. */
function runOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const pool = poolRef(ctx, util.req(p, 'pool'));
  if (!pool.getBool('active')) throw util.fail(409, 'This pool is switched off.', 'pool_inactive');
  const per = periodParams(ctx, p, pool);
  const c = compute(app, pool, per.from, per.to, per.extra);
  const r = util.newRecord(app, 'tip_runs');
  r.set('pool', pool.id);
  r.set('outlet', pool.getString('outlet'));
  r.set('from', per.from);
  r.set('to', per.to);
  r.set('total_minor', c.total_minor);
  r.set('currency', c.currency);
  r.set('sources', c.sources);
  r.set('shares', c.shares);
  r.set('math', Object.assign({}, c.math, { unassigned_minor: c.unassigned_minor, added_minor: per.extra }));
  r.set('status', 'draft');
  r.set('made_by', ctx.isAgent ? 'agent' : 'person');
  r.set('by_name', util.clip(ctx.isAgent ? 'Your AI agent' : ctx.name || '', 120));
  app.save(r);
  ctx.auditInfo = { collection: 'tip_runs', record: r.id, outlet: pool.getString('outlet'), summary: 'Tip run ' + pool.getString('name') + ' ' + per.from + (per.to !== per.from ? ' to ' + per.to : '') + ': ' + M().format(c.total_minor, c.currency) };
  return runView(app, r);
}

/** tips.runs: the outlet's runs, newest first. */
function runsOp(ctx, p) {
  const util = u();
  const outlet = L('lib_outlets').outletOf(ctx, p);
  return util.findMany(ctx.app, 'tip_runs', 'outlet = {:o}', '-to,-created', util.int(p, 'limit', 40, 1, 200), { o: outlet.id }).map((r) => runView(ctx.app, r));
}

function getOp(ctx, p) {
  return runView(ctx.app, runRef(ctx, u().req(p, 'run')));
}

/** tips.approve: a manager approves a run (its shares go to timesheets and the payroll export). */
function approveOp(ctx, p) {
  const util = u();
  const r = runRef(ctx, util.req(p, 'run'));
  if (r.getString('status') !== 'draft') throw util.fail(409, 'This run is ' + r.getString('status') + '.', 'conflict');
  r.set('status', 'approved');
  r.set('approved_by', util.clip(ctx.name || '', 120));
  r.set('approved_at', util.nowIso());
  ctx.app.save(r);
  ctx.auditInfo = { collection: 'tip_runs', record: r.id, outlet: r.getString('outlet'), summary: 'Approved tip run ' + r.getString('from') + ' to ' + r.getString('to') };
  return runView(ctx.app, r);
}

/** tips.discard: delete a draft run. */
function discardOp(ctx, p) {
  const util = u();
  const r = runRef(ctx, util.req(p, 'run'));
  if (r.getString('status') !== 'draft') throw util.fail(409, 'Only a draft run can be discarded.', 'conflict');
  if (ctx.isAgent && r.getString('made_by') !== 'agent') throw util.fail(403, 'Your AI agent discards only its own drafts.', 'not_permitted');
  ctx.auditInfo = { collection: 'tip_runs', record: r.id, outlet: r.getString('outlet'), summary: 'Discarded a draft tip run' };
  ctx.app.delete(r);
  return { discarded: r.id };
}

/** tips.export: the CSV of an approved run (it becomes exported). */
function exportOp(ctx, p) {
  const util = u();
  const r = runRef(ctx, util.req(p, 'run'));
  if (r.getString('status') === 'draft') throw util.fail(409, 'Approve the run first.', 'not_approved');
  const v = runView(ctx.app, r);
  const rows = [['staff_id', 'staff_name', 'role', 'pool', 'period_from', 'period_to', 'hours', 'share', 'currency', 'math']];
  for (const s of v.shares) rows.push([s.staff, s.name, s.role_name, v.pool_name, v.from, v.to, (s.hours || 0).toFixed(2), M().fromMinor(s.share_minor, v.currency), v.currency, s.math]);
  if (r.getString('status') === 'approved') {
    r.set('status', 'exported');
    r.set('exported_at', util.nowIso());
    ctx.app.save(r);
  }
  ctx.auditInfo = { collection: 'tip_runs', record: r.id, outlet: r.getString('outlet'), summary: 'Exported tip run ' + v.from + ' to ' + v.to };
  return { file_name: 'tips-' + util.slug(v.pool_name || 'pool') + '-' + v.from + '-to-' + v.to + '.csv', csv: util.csvText(rows), rows: v.shares.length };
}

module.exports = {
  METHODS: METHODS,
  poolView: poolView,
  poolsOp: poolsOp,
  poolSaveOp: poolSaveOp,
  sourceTotals: sourceTotals,
  compute: compute,
  runView: runView,
  previewOp: previewOp,
  runOp: runOp,
  runsOp: runsOp,
  getOp: getOp,
  approveOp: approveOp,
  discardOp: discardOp,
  exportOp: exportOp,
};
