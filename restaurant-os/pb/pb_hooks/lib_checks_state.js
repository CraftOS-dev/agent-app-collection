/// <reference path="../pb_data/types.d.ts" />
/**
 * The register screen's one read (register.state), the customer display
 * (a display device follows a register device; the register tells what it
 * shows with register.focus, the display reads register.display and
 * refreshes on the realtime topic), and the discount presets.
 */

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}

function presetView(r) {
  return { id: r.id, name: r.getString('name'), kind: r.getString('kind'), value: r.getFloat('value'), scope: r.getString('scope'), outlets: u().jsonOf(r, 'outlets', []) || [], sort: r.getInt('sort'), active: r.getBool('active') };
}

function presetsFor(app, outletId) {
  return u()
    .findMany(app, 'discount_presets', 'active = true', 'sort,name', 0)
    .map(presetView)
    .filter((x) => x.outlets.length === 0 || x.outlets.indexOf(outletId) >= 0);
}

/** The tables of an outlet for the table picker: [{ id, label, area, area_name, seats, kind, check }]. */
function tables(app, outletId) {
  const util = u();
  const areas = util.findMany(app, 'areas', 'outlet = {:o} && active = true', 'sort,name', 0, { o: outletId });
  if (areas.length === 0) return [];
  const names = {};
  const order = {};
  areas.forEach((a, i) => {
    names[a.id] = a.getString('name');
    order[a.id] = i;
  });
  const bind = {};
  const ids = areas.map((a, i) => ((bind['a' + i] = a.id), 'area = {:a' + i + '}'));
  const busy = {};
  for (const c of util.findMany(app, 'checks', "outlet = {:o} && status = 'open' && table != ''", 'opened_at', 0, { o: outletId })) if (busy[c.getString('table')] === undefined) busy[c.getString('table')] = c.id;
  return util
    .findMany(app, 'floor_items', "(kind = 'table' || kind = 'bar_seat') && hidden != true && (" + ids.join(' || ') + ')', 'label', 0, bind)
    .map((t) => ({ id: t.id, label: t.getString('label'), area: t.getString('area'), area_name: names[t.getString('area')] || '', seats: t.getInt('seats'), kind: t.getString('kind'), status: t.getString('status'), check: busy[t.id] || '' }))
    .sort((a, b) => order[a.area] - order[b.area] || a.label.localeCompare(b.label, undefined, { numeric: true }));
}

/** Staff of an outlet who may own a check (their role sells or serves): for transfer. */
function sellers(app, outletId) {
  const util = u();
  const auth = L('lib_auth');
  const roles = {};
  for (const r of util.findMany(app, 'roles', '1=1', 'sort')) roles[r.id] = r;
  return util
    .findMany(app, 'staff', 'active = true', 'name', 0)
    .filter((s) => {
      const outs = L('lib_staff').outletsOf(s);
      if (outs.length > 0 && outs.indexOf(outletId) < 0) return false;
      const lv = auth.levelsOfRole(roles[s.getString('role')] || null);
      return ['edit', 'full'].indexOf(lv.register) >= 0 || ['edit', 'full'].indexOf(lv.service) >= 0;
    })
    .map((s) => ({ id: s.id, name: s.getString('display_name') || s.getString('name'), colour: s.getInt('colour'), role: roles[s.getString('role')] ? roles[s.getString('role')].getString('code') : '' }));
}

/**
 * register.state: everything the register screen needs in one read: the
 * outlet (currency, tenders, tips, service charge, rounding, tax mode), the
 * rates for each consumption mode (the screen prices with the same engine),
 * the menu grid, courses, open checks, tables, discount presets, this
 * drawer's shift, the trading day, the register settings and who is using
 * it (limits, training). With check, that check too.
 */
function stateOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const day = L('lib_days').peek(app, outlet.id);
  const tax = L('lib_tax');
  const svc = util.findOne(app, 'tax_classes', "code = 'service'");
  const shift = L('lib_cash').shiftFor(ctx, outlet.id);
  const j = (f, d) => util.jsonOf(outlet, f, d);
  const out = {
    outlet: {
      id: outlet.id,
      name: outlet.getString('name'),
      code: outlet.getString('code'),
      currency: outlet.getString('currency'),
      locale: outlet.getString('locale'),
      timezone: outlet.getString('timezone'),
      tax_mode: outlet.getString('tax_mode'),
      tenders: (j('tenders', []) || []).filter((t) => t && t.active !== false),
      tips: j('tips', {}) || {},
      service_charge: L('lib_packs').serviceView(app, outlet.id, day.day, j('service_charge', {}) || {}),
      rounding: j('rounding', {}) || {},
      receipt: j('receipt', {}) || {},
      tax_id_label: outlet.getString('tax_id_label'),
      tax_id: outlet.getString('tax_id'),
    },
    // Blocked while the outlet's law asks for a fiscal device and none is connected (lib_fiscal).
    fiscal: L('lib_fiscal').registerView(app, outlet.id),
    rates: {
      dine_in: tax.ratesFor(app, outlet.id, day.day, 'dine_in'),
      takeaway: tax.ratesFor(app, outlet.id, day.day, 'takeaway'),
      delivery: tax.ratesFor(app, outlet.id, day.day, 'delivery'),
    },
    service_class: svc ? svc.id : '',
    menu: L('lib_menu').grid(app, outlet.id, { channel: 'dine_in', mode: 'dine_in', at: util.nowIso() }),
    allergens: L('lib_countries').allergens(outlet.getString('allergen_list') || 'eu14'),
    courses: util.findMany(app, 'courses', '1=1', 'sort,name', 0).map((c) => ({ code: c.getString('code'), name: c.getString('name'), sort: c.getInt('sort') })),
    checks: L('lib_checks').open(app, outlet.id),
    tables: tables(app, outlet.id),
    presets: presetsFor(app, outlet.id),
    staff: sellers(app, outlet.id),
    shift: shift ? L('lib_cash').view(app, shift, false) : null,
    day: day,
    settings: L('lib_days').settingsOf(app, outlet.id),
    me: {
      kind: ctx.isAgent ? 'agent' : ctx.actor || '',
      staff: ctx.staffId || '',
      name: ctx.isAgent ? 'Your AI agent' : ctx.name || '',
      limits: ctx.limits,
      training: L('lib_checks').training(ctx),
      device: ctx.deviceId || '',
      device_kind: ctx.deviceKind || '',
      sees_cash: ctx.isAgent || L('lib_auth').can(ctx, 'money', 'view') || L('lib_auth').can(ctx, 'register', 'full'),
    },
    reasons: {
      void_fired: L('lib_approve').reasonsOf(app, 'void_fired'),
      comp_over: L('lib_approve').reasonsOf(app, 'comp_over'),
      refund: L('lib_approve').reasonsOf(app, 'refund'),
    },
    can_email: L('lib_sales').canEmail(app),
    public_base_url: L('lib_settings').row(app).getString('public_base_url'),
    business_name: L('lib_settings').row(app).getString('business_name'),
    now: util.nowIso(),
  };
  const id = util.str(p, 'check', '');
  if (id !== '') out.check = L('lib_checks').view(app, L('lib_checks').seen(ctx, id));
  return out;
}

/* ------------------------------------------------------------- display */

function screenOf(app, deviceId, make) {
  const util = u();
  let r = util.findOne(app, 'register_screens', 'device = {:d}', { d: deviceId });
  if (r === null && make) {
    r = util.newRecord(app, 'register_screens');
    r.set('device', deviceId);
    r.set('phase', 'idle');
    r.set('data', {});
  }
  return r;
}

/** register.focus: what this register shows now, for the customer display that follows it (idle, order, pay, done). */
function focusOp(ctx, p) {
  const util = u();
  if (!ctx.deviceId) throw util.fail(403, 'register.focus runs on a paired register.', 'device_only');
  const phase = util.oneOf(p, 'phase', ['idle', 'order', 'pay', 'done'], 'order');
  const check = util.str(p, 'check', '');
  if (check !== '') L('lib_checks').seen(ctx, check);
  const data = util.obj(p, 'data') || {};
  const clean = {};
  for (const k of ['change_minor', 'paid_minor', 'tip_minor', 'due_minor']) if (Number.isInteger(data[k])) clean[k] = data[k];
  const r = screenOf(ctx.app, ctx.deviceId, true);
  const same = r.id !== '' && r.getString('check') === check && r.getString('phase') === phase && JSON.stringify(util.jsonOf(r, 'data', {}) || {}) === JSON.stringify(clean);
  if (!same) {
    r.set('check', check);
    r.set('phase', phase);
    r.set('data', clean);
    ctx.app.save(r);
  }
  ctx.audited = true;
  return { phase: phase, check: check };
}

/** register.follow: this customer display follows a register device of its outlet. */
function followOp(ctx, p) {
  const util = u();
  if (!ctx.deviceId) throw util.fail(403, 'register.follow runs on a paired customer display.', 'device_only');
  const reg = util.byId(ctx.app, 'devices', util.req(p, 'register'));
  if (reg === null || reg.getString('status') !== 'paired' || reg.getString('outlet') !== ctx.outlet || ['register', 'handheld'].indexOf(reg.getString('kind')) < 0) throw util.fail(404, 'No register of this outlet with that id.', 'not_found', { param: 'register' });
  const r = screenOf(ctx.app, ctx.deviceId, true);
  r.set('follows', reg.id);
  ctx.app.save(r);
  L('lib_audit').note(ctx, { collection: 'register_screens', record: r.id, outlet: ctx.outlet, summary: 'Customer display follows ' + reg.getString('name') });
  return displayOp(ctx, {});
}

/** register.display: what a customer display shows: the check open on the register it follows (lines, totals, what is due, change). */
function displayOp(ctx, p) {
  const util = u();
  if (!ctx.deviceId) throw util.fail(403, 'register.display runs on a paired customer display.', 'device_only');
  const app = ctx.app;
  const outlet = app.findRecordById('outlets', ctx.outlet);
  const settings = L('lib_settings').row(app);
  const base = { business: settings.getString('business_name'), outlet: { id: outlet.id, name: outlet.getString('name'), currency: outlet.getString('currency'), locale: outlet.getString('locale') } };
  const mine = screenOf(app, ctx.deviceId, false);
  const follows = mine ? mine.getString('follows') : '';
  const reg = follows !== '' ? util.byId(app, 'devices', follows) : null;
  if (reg === null || reg.getString('status') !== 'paired') {
    const regs = util.findMany(app, 'devices', "outlet = {:o} && status = 'paired' && (kind = 'register' || kind = 'handheld')", 'name', 0, { o: ctx.outlet }).map((d) => ({ id: d.id, name: d.getString('name'), kind: d.getString('kind') }));
    return Object.assign(base, { linked: false, registers: regs, phase: 'idle', check: null });
  }
  const scr = screenOf(app, reg.id, false);
  const phase = scr ? scr.getString('phase') || 'idle' : 'idle';
  let check = null;
  const cid = scr ? scr.getString('check') : '';
  if (cid !== '' && phase !== 'idle') {
    const rec = util.byId(app, 'checks', cid);
    if (rec !== null) {
      const v = L('lib_checks').view(app, rec);
      check = {
        id: v.id,
        number: v.number,
        label: v.label,
        status: v.status,
        lines: v.lines.filter((l) => l.state !== 'void').map((l) => ({ id: l.id, name: l.name, qty: l.qty, mods: (l.mods || []).map((m) => m.name), comp: l.comp, net: l.totals ? l.totals.net : l.unit_minor * l.qty })),
        totals: { subtotal_minor: v.totals.subtotal_minor, discounts_minor: v.totals.discounts_minor + v.totals.comps_minor, service_minor: v.totals.service_minor, service_label: v.totals.service_label, tax_added_minor: v.totals.tax_added_minor, tax_minor: v.totals.tax_minor, total_minor: v.totals.total_minor },
        money: v.money,
      };
    }
  }
  return Object.assign(base, { linked: true, register: { id: reg.id, name: reg.getString('name') }, phase: phase, check: check, data: scr ? util.jsonOf(scr, 'data', {}) || {} : {}, tax_mode: outlet.getString('tax_mode') });
}

/* ------------------------------------------------------------- presets */

/** discounts.list: the discount presets (active ones of the outlet, or all with all true). */
function discountsList(ctx, p) {
  const util = u();
  if (util.bool(p, 'all', false)) return util.findMany(ctx.app, 'discount_presets', '1=1', 'sort,name', 0).map(presetView);
  const outlet = L('lib_outlets').pick(ctx, util.str(p, 'outlet', ''));
  return outlet === null ? [] : presetsFor(ctx.app, outlet.id);
}

function readPreset(ctx, p, rec) {
  const util = u();
  const name = util.text(p, 'name', 80, rec ? null : '');
  if (name !== null) {
    if (util.squash(name) === '') throw util.fail(400, 'name is required, e.g. Regular 10%.', 'missing_param', { param: 'name' });
    rec.set('name', util.squash(name));
  }
  const kind = util.oneOf(p, 'kind', ['pct', 'amount', 'comp'], '');
  if (kind !== '') rec.set('kind', kind);
  const scope = util.oneOf(p, 'scope', ['line', 'check'], '');
  if (scope !== '') rec.set('scope', scope);
  const k = rec.getString('kind');
  const v = util.num(p, 'value', { min: 0 });
  if (v !== null) {
    if (k === 'pct' && (v <= 0 || v > 100 || Math.round(v * 100) !== v * 100)) throw util.fail(400, 'value is the percentage off (more than 0, at most 100, two decimals).', 'invalid_param', { param: 'value' });
    if (k === 'amount' && (!Number.isInteger(v) || v <= 0)) throw util.fail(400, 'value is the amount off in minor units (cents).', 'invalid_param', { param: 'value' });
    rec.set('value', v);
  }
  if (k === 'comp') rec.set('value', 100);
  if ((k === 'pct' || k === 'amount') && !(rec.getFloat('value') > 0)) throw util.fail(400, 'value is required for a percentage or an amount.', 'missing_param', { param: 'value' });
  const outs = util.list(p, 'outlets');
  if (outs !== undefined) rec.set('outlets', outs.map(String));
  if (rec.getString('scope') === '') rec.set('scope', 'check');
}

/** discounts.add: a discount preset (name, kind pct|amount|comp, value, scope line|check, outlets). */
function discountsAdd(ctx, p) {
  const util = u();
  const rec = util.newRecord(ctx.app, 'discount_presets');
  rec.set('kind', 'pct');
  rec.set('outlets', []);
  rec.set('active', true);
  rec.set('sort', 10 + util.count(ctx.app, 'SELECT COUNT(*) AS n FROM discount_presets') * 10);
  readPreset(ctx, p, rec);
  ctx.app.save(rec);
  L('lib_audit').note(ctx, { collection: 'discount_presets', record: rec.id, summary: 'Added the discount ' + rec.getString('name'), after: presetView(rec) });
  return presetView(rec);
}

/** discounts.update: change a discount preset. */
function discountsUpdate(ctx, p) {
  const util = u();
  const rec = util.byId(ctx.app, 'discount_presets', util.req(p, 'preset'));
  if (rec === null) throw util.fail(404, 'No such discount.', 'not_found', { param: 'preset' });
  const before = presetView(rec);
  readPreset(ctx, p, rec);
  const sort = util.int(p, 'sort', null, 0, 100000);
  if (sort !== null) rec.set('sort', sort);
  ctx.app.save(rec);
  L('lib_audit').note(ctx, { collection: 'discount_presets', record: rec.id, summary: 'Changed the discount ' + rec.getString('name'), before: before, after: presetView(rec) });
  return presetView(rec);
}

/** discounts.archive: stop offering a discount preset (or offer it again with active true). */
function discountsArchive(ctx, p) {
  const util = u();
  const rec = util.byId(ctx.app, 'discount_presets', util.req(p, 'preset'));
  if (rec === null) throw util.fail(404, 'No such discount.', 'not_found', { param: 'preset' });
  const active = util.bool(p, 'active', false);
  rec.set('active', active);
  ctx.app.save(rec);
  L('lib_audit').note(ctx, { collection: 'discount_presets', record: rec.id, summary: (active ? 'Offered again: ' : 'Archived the discount ') + rec.getString('name') });
  return presetView(rec);
}

module.exports = {
  tables: tables,
  presetsFor: presetsFor,
  stateOp: stateOp,
  focusOp: focusOp,
  followOp: followOp,
  displayOp: displayOp,
  discountsList: discountsList,
  discountsAdd: discountsAdd,
  discountsUpdate: discountsUpdate,
  discountsArchive: discountsArchive,
};
