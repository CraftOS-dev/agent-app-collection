/// <reference path="../pb_data/types.d.ts" />
/**
 * The certificate register: food handler training, typhoid vaccination,
 * halal, the premises licence, fire safety and the country's own kinds
 * (data/safety_rules.js), for a staff member or the premises.
 *
 * Each has an expiry day; a renewal is a change of the same certificate
 * (the reminders start again). Plain code (lib_safety_cron) tells the
 * administrators once when a certificate comes within the reminder days
 * (30 by default) and once when it expires; nothing asks your AI agent.
 * Where the rules give a renewal period (typhoid every 36 months in
 * Malaysia) the expiry is worked out from the issue day when none is given.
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

const SHAPE = { id: '', outlet: '', staff: '', kind: '', name: '', number: '', issuer: '', issued: '', expires: '', file: '', note: '', active: false, agent_made: false, by_name: '', staff_name: '', updated: '' };

function stateOf(expires, today, remind) {
  if (expires === '') return { state: 'none', days_left: null };
  const d = u().daysBetween(today, expires);
  return { state: d < 0 ? 'expired' : d <= remind ? 'soon' : 'valid', days_left: d };
}

function view(r, today, remind) {
  return Object.assign({ id: r.id, outlet: r.outlet, staff: r.staff, staff_name: r.staff_name, kind: r.kind, name: r.name, number: r.number, issuer: r.issuer, issued: r.issued, expires: r.expires, has_file: r.file !== '', note: r.note, active: r.active, agent_made: r.agent_made, by_name: r.by_name, updated: r.updated }, stateOf(r.expires, today, remind));
}

function certRef(ctx, id) {
  const util = u();
  const rec = util.byId(ctx.app, 'certificates', String(id || ''));
  if (rec === null) throw util.fail(404, 'No such certificate. See certificates.list.', 'not_found', { param: 'certificate' });
  if (rec.getString('outlet') !== '') S().seeOutlet(ctx, rec.getString('outlet'));
  return rec;
}

function rowsOf(app, where, bind) {
  return u().rows(
    app,
    "SELECT c.id AS id, c.outlet AS outlet, c.staff AS staff, c.kind AS kind, c.name AS name, c.number AS number, c.issuer AS issuer, c.issued AS issued, c.expires AS expires, c.file AS file, c.note AS note, c.active AS active, c.agent_made AS agent_made, c.by_name AS by_name, COALESCE(s.display_name, s.name, '') AS staff_name, c.updated AS updated FROM certificates c LEFT JOIN staff s ON s.id = c.staff WHERE " + where + ' ORDER BY CASE WHEN c.expires = \'\' THEN 1 ELSE 0 END, c.expires, c.kind',
    SHAPE,
    bind,
  );
}

/** certificates.list: the register of an outlet (and the business-wide ones), the kinds, and who lacks a required one. */
function listOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const o = S().outletOf(ctx, p);
  const settings = S().settingsOf(app, o.id);
  const today = S().clock(app, o.id).local.day;
  const rl = S().rules(app, o.id);
  const archived = util.bool(p, 'archived', false);
  const staff = util.str(p, 'staff', '');
  let where = "(c.outlet = {:o} OR c.outlet = '') AND c.active = " + (archived ? 'FALSE' : 'TRUE');
  if (staff !== '') where += ' AND c.staff = {:s}';
  const list = rowsOf(app, where, { o: o.id, s: staff }).map((r) => view(r, today, settings.remind_days));
  const want = util.oneOf(p, 'state', ['valid', 'soon', 'expired', 'none'], '');
  const shown = want !== '' ? list.filter((c) => c.state === want) : list;
  // Required staff kinds without a certificate that is in date.
  const required = rl.certificates.filter((k) => k.per === 'staff' && k.required === true);
  const missing = [];
  if (required.length > 0 && !archived) {
    const people = util.rows(app, "SELECT id, COALESCE(NULLIF(display_name, ''), name) AS name, outlets FROM staff WHERE active = TRUE ORDER BY name", { id: '', name: '', outlets: '' }).filter((s) => {
      let outs = [];
      try {
        outs = s.outlets ? JSON.parse(s.outlets) || [] : [];
      } catch {
        outs = [];
      }
      return !Array.isArray(outs) || outs.length === 0 || outs.indexOf(o.id) >= 0;
    });
    for (const s of people) {
      for (const k of required) {
        const has = list.some((c) => c.staff === s.id && c.kind === k.kind && c.state !== 'expired');
        if (!has) missing.push({ staff: s.id, staff_name: s.name, kind: k.kind, name: k.name });
      }
    }
  }
  return {
    outlet: o.id,
    today: today,
    remind_days: settings.remind_days,
    kinds: rl.certificates,
    sources: rl.sources,
    certificates: shown,
    missing: missing.slice(0, 200),
    counts: { total: list.length, valid: list.filter((c) => c.state === 'valid').length, soon: list.filter((c) => c.state === 'soon').length, expired: list.filter((c) => c.state === 'expired').length, missing: missing.length },
  };
}

/** certificates.save: add a certificate, or change one (a renewal resets its reminders). */
function saveOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const id = util.str(p, 'certificate', '');
  const rec = id !== '' ? certRef(ctx, id) : null;
  const o = rec !== null && rec.getString('outlet') !== '' ? util.byId(app, 'outlets', rec.getString('outlet')) : S().outletOf(ctx, p);
  const rl = S().rules(app, o.id);
  const before = rec !== null ? { kind: rec.getString('kind'), name: rec.getString('name'), staff: rec.getString('staff'), number: rec.getString('number'), issuer: rec.getString('issuer'), issued: rec.getString('issued'), expires: rec.getString('expires'), note: rec.getString('note'), notice_30: rec.getString('notice_30'), notice_expired: rec.getString('notice_expired') } : null;
  const r = rec !== null ? rec : util.newRecord(app, 'certificates');
  if (rec === null) {
    r.set('outlet', o.id);
    r.set('active', true);
    r.set('agent_made', ctx.isAgent);
    r.set('by_name', S().who(ctx).name);
  }
  const kindCode = util.str(p, 'kind', rec !== null ? rec.getString('kind') : '');
  const kind = rl.certificates.find((k) => k.kind === kindCode);
  if (kind === undefined) throw util.fail(400, 'kind is one of ' + rl.certificates.map((k) => k.kind).join(', ') + ' (certificates.list shows them).', kindCode === '' ? 'missing_param' : 'invalid_param', { param: 'kind' });
  r.set('kind', kind.kind);
  const name = util.text(p, 'name', 120, undefined);
  if (name !== undefined && name !== '') r.set('name', util.squash(name));
  else if (kind.kind !== 'other' && (rec === null || kindCode !== before.kind)) r.set('name', kind.name);
  if (kind.kind === 'other' && r.getString('name') === '') throw util.fail(400, 'Name the certificate (name).', 'missing_param', { param: 'name' });
  const staff = util.str(p, 'staff', undefined);
  if (staff !== undefined) {
    if (staff !== '') {
      const s = util.byId(app, 'staff', staff);
      if (s === null) throw util.fail(404, 'No such staff member (staff.list).', 'not_found', { param: 'staff' });
    }
    r.set('staff', staff);
  }
  if (kind.per === 'staff' && r.getString('staff') === '') throw util.fail(400, kind.name + ' belongs to a staff member: give staff.', 'missing_param', { param: 'staff' });
  for (const f of [['number', 80], ['issuer', 120], ['note', 500]]) {
    const v = util.text(p, f[0], f[1], undefined);
    if (v !== undefined) r.set(f[0], util.squash(v));
  }
  const issued = util.day(p, 'issued', undefined);
  if (issued !== undefined) r.set('issued', issued);
  let expires = util.day(p, 'expires', undefined);
  if (util.has(p, 'expires') && util.scalar(p.expires) === '') expires = '';
  if (expires === undefined && r.getString('expires') === '' && r.getString('issued') !== '' && kind.renew_months) expires = util.addMonths(r.getString('issued'), kind.renew_months);
  if (expires !== undefined) r.set('expires', expires);
  if (r.getString('issued') !== '' && r.getString('expires') !== '' && r.getString('expires') < r.getString('issued')) throw util.fail(400, 'expires is before issued.', 'invalid_param', { param: 'expires' });
  if (before !== null && before.expires !== r.getString('expires')) {
    r.set('notice_30', '');
    r.set('notice_expired', '');
  }
  const f = L('lib_files').fileParam(ctx, p, 'file', 'path');
  if (f !== null) {
    const mime = L('lib_files').mimeOf(String(f.originalName || f.name || ''));
    if (['application/pdf', 'image/jpeg', 'image/png', 'image/webp'].indexOf(mime) < 0) throw util.fail(400, 'The file is a PDF or a photo (JPEG, PNG, WebP).', 'invalid_param', { param: 'file' });
    if (f.size > 10485760) throw util.fail(400, 'The file is too large (10 MB at most).', 'invalid_param', { param: 'file' });
    r.set('file', f);
  }
  app.save(r);
  const settings = S().settingsOf(app, o.id);
  const today = S().clock(app, o.id).local.day;
  const out = rowsOf(app, 'c.id = {:id}', { id: r.id }).map((x) => view(x, today, settings.remind_days))[0];
  ctx.auditInfo = { collection: 'certificates', record: r.id, summary: (rec === null ? 'Added the certificate ' : 'Changed the certificate ') + out.name + (out.staff_name !== '' ? ' of ' + out.staff_name : '') + (out.expires !== '' ? ', expires ' + out.expires : ''), before: before, after: { kind: out.kind, staff: out.staff, number: out.number, issued: out.issued, expires: out.expires }, outlet: o.id };
  return Object.assign(out, { undo: rec === null ? { collection: 'certificates', id: r.id, created: true } : { collection: 'certificates', id: r.id, before: before } });
}

function fileOp(ctx, p) {
  const util = u();
  const rec = certRef(ctx, util.req(p, 'certificate'));
  if (rec.getString('file') === '') throw util.fail(404, 'This certificate has no file.', 'not_found');
  return L('lib_files').serve(ctx, rec, 'file', rec.getString('name') + (rec.getString('number') !== '' ? ' ' + rec.getString('number') : ''), util.bool(p, 'download', false));
}

function archiveOp(ctx, p) {
  const util = u();
  const rec = certRef(ctx, util.req(p, 'certificate'));
  const back = util.bool(p, 'restore', false);
  rec.set('active', back);
  ctx.app.save(rec);
  ctx.auditInfo = { collection: 'certificates', record: rec.id, summary: (back ? 'Brought back the certificate ' : 'Archived the certificate ') + rec.getString('name'), before: { active: !back }, after: { active: back }, outlet: rec.getString('outlet') };
  return { id: rec.id, active: back };
}

module.exports = { SHAPE: SHAPE, stateOf: stateOf, listOp: listOp, saveOp: saveOp, fileOp: fileOp, archiveOp: archiveOp };
