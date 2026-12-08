/// <reference path="../pb_data/types.d.ts" />
/**
 * The inspector's view: everything food safety recorded at an outlet over a
 * period, in one read. Checklist runs with every answer, who signed and
 * when, late and missed ones with their annotations; temperature logs with
 * corrective actions and annotations; labels printed; the certificate
 * register; the HACCP plan versions with who activated them; and the
 * activity trail (who did what) of the safety records.
 *
 * Exports (CSV) are people only, as every data export.
 */

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}
function S() {
  return L('lib_safety');
}

const COLLECTIONS = ['checklists', 'checklist_runs', 'temp_points', 'temp_logs', 'labels', 'shelf_lives', 'haccp_plans', 'certificates', 'allergen_checks', 'safety_outlets'];

/** Stream one stored file of a record (people), or its path (your AI agent). */
function streamFile(ctx, rec, stored) {
  const lf = L('lib_files');
  const p = $filepath.join(ctx.app.dataDir(), 'storage', rec.baseFilesPath(), stored);
  if (ctx.isAgent || !ctx.e) {
    let size = 0;
    try {
      size = $os.stat(p).size();
    } catch {
      size = 0;
    }
    return { path: $filepath.isAbs(p) ? p : $filepath.join($os.getwd(), p), name: stored, mime: lf.mimeOf(stored), size: size };
  }
  const fsys = ctx.app.newFilesystem();
  try {
    const reader = fsys.getReader(rec.baseFilesPath() + '/' + stored);
    try {
      ctx.e.response.header().set('Content-Disposition', 'inline; filename="' + stored.replace(/["\\\r\n/]/g, '_') + '"');
      ctx.e.response.header().set('Cache-Control', 'private, max-age=300');
      ctx.e.response.header().set('X-Content-Type-Options', 'nosniff');
      ctx.e.stream(200, lf.mimeOf(stored), reader);
    } finally {
      reader.close();
    }
  } finally {
    fsys.close();
  }
  return { __streamed: true };
}

function period(ctx, p, o) {
  const util = u();
  const clk = S().clock(ctx.app, o.id);
  const to = util.day(p, 'to', clk.day);
  const from = util.day(p, 'from', util.dayAdd(to, -6));
  if (from > to) throw util.fail(400, 'from is after to.', 'invalid_param', { param: 'from' });
  if (util.daysBetween(from, to) > 400) throw util.fail(400, 'At most 400 days at a time.', 'invalid_param', { param: 'from' });
  const b1 = S().dayBounds(clk, from);
  const b2 = S().dayBounds(clk, to);
  return { from: from, to: to, start: S().iso(b1.start), end: S().iso(b2.end), clk: clk };
}

/** safety.records: the period's records for an inspector. */
function recordsOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const o = S().outletOf(ctx, p);
  const per = period(ctx, p, o);
  const runs = util.findMany(app, 'checklist_runs', 'outlet = {:o} && day >= {:f} && day <= {:t}', '-day,due', 3000, { o: o.id, f: per.from, t: per.to }).map((r) => L('lib_safety_checklists').runView(app, r));
  const logs = util.rows(app, 'SELECT ' + Object.keys(S().LOG_SHAPE).join(', ') + ' FROM temp_logs WHERE outlet = {:o} AND day >= {:f} AND day <= {:t} ORDER BY at DESC LIMIT 5000', S().LOG_SHAPE, { o: o.id, f: per.from, t: per.to }).map(S().logView);
  const points = {};
  for (const pt of util.rows(app, 'SELECT ' + Object.keys(S().POINT_SHAPE).join(', ') + ' FROM temp_points WHERE outlet = {:o}', S().POINT_SHAPE, { o: o.id })) points[pt.id] = S().pointView(pt);
  const labels = util.rows(app, 'SELECT id, name, made_at, use_by, staff, copies, storage FROM labels WHERE outlet = {:o} AND made_at >= {:s} AND made_at < {:e} ORDER BY made_at DESC LIMIT 2000', { id: '', name: '', made_at: '', use_by: '', staff: '', copies: 0, storage: '' }, { o: o.id, s: per.start, e: per.end });
  const plans = util.rows(app, 'SELECT id, status, version, made_by, made_kind, activated_by, activated_at, retired_at, created FROM haccp_plans WHERE outlet = {:o} ORDER BY version DESC LIMIT 50', { id: '', status: '', version: 0, made_by: '', made_kind: '', activated_by: '', activated_at: '', retired_at: '', created: '' }, { o: o.id });
  const settings = S().settingsOf(app, o.id);
  const certs = L('lib_safety_certs');
  const today = per.clk.local.day;
  const certificates = util
    .rows(app, "SELECT c.id AS id, c.outlet AS outlet, c.staff AS staff, c.kind AS kind, c.name AS name, c.number AS number, c.issuer AS issuer, c.issued AS issued, c.expires AS expires, c.file AS file, c.note AS note, c.active AS active, c.agent_made AS agent_made, c.by_name AS by_name, COALESCE(s.display_name, s.name, '') AS staff_name, c.updated AS updated FROM certificates c LEFT JOIN staff s ON s.id = c.staff WHERE (c.outlet = {:o} OR c.outlet = '') AND c.active = TRUE ORDER BY c.expires", certs.SHAPE, { o: o.id })
    .map((c) => Object.assign({ id: c.id, kind: c.kind, name: c.name, number: c.number, staff_name: c.staff_name, issued: c.issued, expires: c.expires }, certs.stateOf(c.expires, today, settings.remind_days)));
  const bind = { o: o.id, s: per.start, e: per.end };
  const cols = COLLECTIONS.map((c, i) => ((bind['c' + i] = c), '{:c' + i + '}')).join(', ');
  const activity = util.rows(app, 'SELECT id, created, actor_kind, who, op, collection, record, summary FROM audit WHERE outlet = {:o} AND collection IN (' + cols + ') AND created >= {:s} AND created < {:e} ORDER BY created DESC LIMIT 1000', { id: '', created: '', actor_kind: '', who: '', op: '', collection: '', record: '', summary: '' }, bind);
  return {
    outlet: o.id,
    outlet_name: o.getString('name'),
    from: per.from,
    to: per.to,
    unit: settings.unit,
    summary: {
      runs: runs.length,
      done: runs.filter((r) => r.status === 'done').length,
      late: runs.filter((r) => r.status === 'done' && r.late).length,
      missed: runs.filter((r) => r.status === 'missed').length,
      open: runs.filter((r) => r.status === 'open').length,
      problems: runs.reduce((a, r) => a + r.problems, 0),
      logs: logs.length,
      out: logs.filter((l) => !l.ok).length,
      labels: labels.reduce((a, l) => a + l.copies, 0),
      certs_expired: certificates.filter((c) => c.state === 'expired').length,
      certs_soon: certificates.filter((c) => c.state === 'soon').length,
    },
    runs: runs,
    logs: logs.map((l) => Object.assign(l, { point_name: points[l.point] ? points[l.point].name : '', point_kind: points[l.point] ? points[l.point].kind : '', min: points[l.point] ? points[l.point].min : null, max: points[l.point] ? points[l.point].max : null })),
    labels: labels,
    certificates: certificates,
    plans: plans,
    activity: activity,
  };
}

/** safety.export: one part of the records as CSV (runs, temps, labels or activity). */
function exportOp(ctx, p) {
  const util = u();
  const o = S().outletOf(ctx, p);
  const what = util.oneOf(p, 'what', ['runs', 'temps', 'labels', 'activity'], '');
  if (what === '') throw util.fail(400, 'what is one of runs, temps, labels, activity', 'missing_param', { param: 'what' });
  const rec = recordsOp(ctx, p);
  let out = [];
  if (what === 'runs') {
    out.push(['Day', 'Checklist', 'Due', 'Status', 'Late', 'Signed by', 'Signed at', 'Item', 'Answer', 'OK', 'Corrective action', 'By', 'At', 'Annotations']);
    for (const r of rec.runs) {
      const notes = r.annotations.map((a) => a.text + ' (' + a.by + ')').join(' | ');
      if (r.items.length === 0) out.push([r.day, r.name, r.due, r.status, r.late ? 'yes' : '', r.staff, r.done_at, '', '', '', '', '', '', notes]);
      for (const it of r.items) {
        const a = r.answers[it.id] || null;
        out.push([r.day, r.name, r.due, r.status, r.late ? 'yes' : '', r.staff, r.done_at, it.text, a ? String(a.value === null ? '' : a.value) + (a.unit ? ' ' + a.unit : '') : '', a ? (a.ok ? 'yes' : 'no') : '', a ? a.action : '', a ? a.by : '', a ? a.at : '', notes]);
      }
    }
  } else if (what === 'temps') {
    out.push(['Day', 'At', 'Point', 'Reading', 'Unit', 'Min', 'Max', 'OK', 'Corrective action', 'By', 'Annotations']);
    for (const l of rec.logs) out.push([l.day, l.at, l.point_name, l.value, l.unit, l.min === null ? '' : l.min, l.max === null ? '' : l.max, l.ok ? 'yes' : 'no', l.action, l.staff, l.annotations.map((a) => a.text + ' (' + a.by + ')').join(' | ')]);
  } else if (what === 'labels') {
    out.push(['Made at', 'Use by', 'Item', 'Storage', 'Copies', 'By']);
    for (const l of rec.labels) out.push([l.made_at, l.use_by, l.name, l.storage, l.copies, l.staff]);
  } else {
    out.push(['At', 'Who', 'Kind', 'What', 'Operation']);
    for (const a of rec.activity) out.push([a.created, a.who, a.actor_kind, a.summary, a.op]);
  }
  const csv = util.csvText(out);
  const file = 'food-safety-' + what + '-' + util.slug(o.getString('name')) + '-' + rec.from + '-' + rec.to + '.csv';
  L('lib_audit').write(ctx, { op: 'safety.export', collection: 'checklist_runs', summary: 'Exported the food safety ' + what + ' of ' + o.getString('name') + ' (' + rec.from + ' to ' + rec.to + ')', outlet: o.id });
  if (ctx.e === null || ctx.e === undefined) return { file: file, csv: csv };
  ctx.e.response.header().set('Content-Disposition', 'attachment; filename="' + file + '"');
  ctx.e.response.header().set('Content-Type', 'text/csv; charset=utf-8');
  ctx.e.response.header().set('Cache-Control', 'no-store');
  ctx.e.string(200, csv);
  return { __streamed: true };
}

module.exports = { COLLECTIONS: COLLECTIONS, streamFile: streamFile, recordsOp: recordsOp, exportOp: exportOp };
