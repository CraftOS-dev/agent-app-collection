/// <reference path="../pb_data/types.d.ts" />
/**
 * Service: the floor of an outlet (BUILD_SPEC 2.2, phase1-contract 2).
 *
 * Areas hold layers (floor_items): tables and bar seats people sit at, and
 * walls, labels, zones and doors that only draw the room. A table's live
 * state comes from the open checks on it (the register's checks and
 * check_lines, read here, never written):
 *
 *   seated   an open check with nothing sent yet
 *   ordered  an open check with lines sent to the kitchen
 *   printed  an open check printed for the guest (printed_at set)
 *   dirty    set by a person, or by plain code when a check on it is paid
 *            (the outlet's "mark tables dirty after payment", on by default)
 *   blocked  set by a person
 *   free     none of these
 *   reserved a free table a booking arrives at within 60 minutes, or the
 *            other tables of a seated party that sat at several
 *            (lib_bookings.upcomingByTable); the item carries `booking`
 *
 * Contract other modules call:
 *   tableLabel(app, tableId) -> 'T12'
 *   live(app, outletId, areaId?) -> { areas, items: [{ ...floor_item, state, check? }], ... }
 *
 * Layout edits (floor.save) live in lib_floor_edit.js.
 */

const SEATING = ['table', 'bar_seat'];
const STATUSES = ['free', 'dirty', 'blocked'];
const DEFAULT_W = 1600;
const DEFAULT_H = 1000;

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}

/* ------------------------------------------------------------- reading */

/** Labels in natural order: T2 before T10 (Goja's localeCompare has no numeric option). */
function natural(a, b) {
  const re = /(\d+)|(\D+)/g;
  const x = String(a).toLowerCase().match(re) || [];
  const y = String(b).toLowerCase().match(re) || [];
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    const p = x[i];
    const q = y[i];
    if (p === q) continue;
    const np = /^\d+$/.test(p);
    const nq = /^\d+$/.test(q);
    if (np && nq) return Number(p) - Number(q);
    return p < q ? -1 : 1;
  }
  return x.length - y.length;
}

const ITEM_COLS = 'id, area, outlet, kind, label, shape, seats, seats_min, x, y, w, h, rotation, z, locked, hidden, combinable, availability, status, status_at, status_by, status_note';
const ITEM_SHAPE = { id: '', area: '', outlet: '', kind: '', label: '', shape: '', seats: 0, seats_min: 0, x: 0, y: 0, w: 0, h: 0, rotation: 0, z: 0, locked: false, hidden: false, combinable: false, availability: '', status: '', status_at: '', status_by: '', status_note: '' };

/** One layer as plain JSON. */
function itemOf(r) {
  const out = {
    id: r.id,
    area: r.area,
    kind: r.kind,
    label: r.label,
    shape: r.shape,
    seats: r.seats,
    seats_min: r.seats_min,
    x: r.x,
    y: r.y,
    w: r.w,
    h: r.h,
    rotation: r.rotation,
    z: r.z,
    locked: r.locked === true,
    hidden: r.hidden === true,
    combinable: r.combinable === true,
    availability: r.availability,
  };
  if (SEATING.indexOf(r.kind) >= 0) {
    out.status = r.status === '' ? 'free' : r.status;
    out.status_at = r.status_at;
    out.status_by = r.status_by;
    out.status_note = r.status_note;
  }
  return out;
}

/** The layers of one area (or an outlet), stacked bottom to top. */
function itemRows(app, where, bind) {
  return u().rows(app, 'SELECT ' + ITEM_COLS + ' FROM floor_items WHERE ' + where + ' ORDER BY z, created', ITEM_SHAPE, bind);
}

function itemsOf(app, areaId, withHidden) {
  return itemRows(app, 'area = {:a}' + (withHidden ? '' : ' AND hidden = FALSE'), { a: areaId }).map(itemOf);
}

/** The areas of an outlet in order: [{ id, name, sort, width, height, active, version, tables, seats }]. */
function areasOf(app, outletId, all) {
  const util = u();
  const counts = {};
  for (const r of util.rows(app, "SELECT area, COUNT(*) AS n, CAST(COALESCE(SUM(seats), 0) AS INTEGER) AS s FROM floor_items WHERE outlet = {:o} AND kind IN ('table', 'bar_seat') AND hidden = FALSE GROUP BY area", { area: '', n: 0, s: 0 }, { o: outletId })) counts[r.area] = { n: r.n, s: r.s };
  return util
    .rows(app, 'SELECT id, name, sort, width, height, active, version FROM areas WHERE outlet = {:o}' + (all ? '' : ' AND active = TRUE') + ' ORDER BY sort, created', { id: '', name: '', sort: 0, width: 0, height: 0, active: false, version: 0 }, { o: outletId })
    .map((a) => ({
      id: a.id,
      name: a.name,
      sort: a.sort,
      width: a.width > 0 ? a.width : DEFAULT_W,
      height: a.height > 0 ? a.height : DEFAULT_H,
      active: a.active === true,
      version: a.version,
      tables: counts[a.id] ? counts[a.id].n : 0,
      seats: counts[a.id] ? counts[a.id].s : 0,
    }));
}

/** An area by id or name at the caller's outlet (or the outlet the area belongs to, checked). */
function areaRef(ctx, ref, outletId) {
  const util = u();
  const r = String(ref || '').trim();
  if (r === '') throw util.fail(400, 'Give the area id or name (areas.list shows them).', 'missing_param', { param: 'area' });
  let rec = util.byId(ctx.app, 'areas', r);
  if (rec === null) {
    const o = outletId || L('lib_outlets').outletOf(ctx, {}).id;
    const found = util.rows(ctx.app, 'SELECT id FROM areas WHERE outlet = {:o} AND LOWER(name) = LOWER({:n}) LIMIT 1', { id: '' }, { o: o, n: r });
    if (found.length === 0) throw util.fail(404, 'No area "' + r + '". Run areas.list to see them.', 'not_found', { param: 'area' });
    rec = ctx.app.findRecordById('areas', found[0].id);
  }
  L('lib_outlets').mustSee(ctx, rec.getString('outlet'));
  return rec;
}

/** A table or bar seat by id, or by its label at the outlet. */
function tableRef(ctx, ref, outletId) {
  const util = u();
  const r = String(ref || '').trim();
  if (r === '') throw util.fail(400, 'Give the table id or label (floor.live lists them).', 'missing_param', { param: 'table' });
  let rec = util.byId(ctx.app, 'floor_items', r);
  if (rec === null) {
    const o = outletId || L('lib_outlets').outletOf(ctx, {}).id;
    const found = util.rows(ctx.app, "SELECT id FROM floor_items WHERE outlet = {:o} AND kind IN ('table', 'bar_seat') AND LOWER(label) = LOWER({:l}) LIMIT 2", { id: '' }, { o: o, l: r });
    if (found.length === 1) rec = ctx.app.findRecordById('floor_items', found[0].id);
  }
  if (rec === null || SEATING.indexOf(rec.getString('kind')) < 0) throw util.fail(404, 'No table "' + r + '". Run floor.live or tables.list to see them.', 'not_found', { param: 'table' });
  L('lib_outlets').mustSee(ctx, rec.getString('outlet'));
  return rec;
}

/** Contract: the label of a table ('T12'), '' when unknown. */
function tableLabel(app, tableId) {
  const rec = u().byId(app, 'floor_items', String(tableId || ''));
  return rec === null ? '' : rec.getString('label');
}

/* ---------------------------------------------------------------- live */

/** Staff who may own tables at an outlet (service or register edit), with their badge colour. */
function servers(app, outletId) {
  const util = u();
  const roles = {};
  const rank = { none: 0, view: 1, edit: 2, full: 3 };
  for (const r of util.findMany(app, 'roles', '1=1', 'sort', 0)) {
    const lv = util.jsonOf(r, 'levels', {}) || {};
    roles[r.id] = { code: r.getString('code'), name: r.getString('name'), serves: (rank[lv.service] || 0) >= 2 || (rank[lv.register] || 0) >= 2 };
  }
  const out = [];
  for (const s of util.rows(app, 'SELECT id, name, display_name, colour, photo, role, outlets FROM staff WHERE active = TRUE ORDER BY name COLLATE NOCASE', { id: '', name: '', display_name: '', colour: 0, photo: '', role: '', outlets: '' })) {
    let outs = [];
    try {
      outs = s.outlets === '' || s.outlets === 'null' ? [] : JSON.parse(s.outlets);
    } catch {
      outs = [];
    }
    if (Array.isArray(outs) && outs.length > 0 && outs.indexOf(outletId) < 0) continue;
    const role = roles[s.role];
    if (!role || !role.serves) continue;
    out.push({ id: s.id, name: s.name, display_name: s.display_name !== '' ? s.display_name : s.name, colour: s.colour > 0 ? s.colour : 1, photo: s.photo, role: { id: s.role, code: role.code, name: role.name } });
  }
  return out;
}

function sectionsOf(app, outletId) {
  const util = u();
  return util.findMany(app, 'sections', 'outlet = {:o}', 'sort,created', 0, { o: outletId }).map((s) => ({
    id: s.id,
    name: s.getString('name'),
    tables: (util.jsonOf(s, 'tables', []) || []).filter((x) => typeof x === 'string'),
    staff: s.getString('staff'),
    active: s.getBool('active'),
    sort: s.getInt('sort'),
  }));
}

function prefsOf(app, outletId) {
  const rec = u().findOne(app, 'floor_prefs', 'outlet = {:o}', { o: outletId });
  return { dirty_after_paid: rec === null ? true : rec.getBool('dirty_after_paid') };
}

/** The open checks on tables of an outlet with their course counts, by table: { tableId: [check] } oldest first. */
function openChecks(app, outletId) {
  const util = u();
  const list = util.rows(
    app,
    "SELECT id, [[table]] AS tbl, number, covers, staff, opened_at, first_sent_at, printed_at, agent_draft, CAST(COALESCE(json_extract(totals, '$.total_minor'), 0) AS INTEGER) AS total FROM checks WHERE outlet = {:o} AND status = 'open' AND [[table]] != '' ORDER BY opened_at, created",
    { id: '', tbl: '', number: 0, covers: 0, staff: '', opened_at: '', first_sent_at: '', printed_at: '', agent_draft: false, total: 0 },
    { o: outletId },
  );
  const lines = {};
  if (list.length > 0) {
    const agg = util.rows(
      app,
      "SELECT l.[[check]] AS chk, COUNT(DISTINCT COALESCE(NULLIF(l.course, ''), '_')) AS courses, COUNT(DISTINCT CASE WHEN l.state IN ('fired', 'ready', 'served') THEN COALESCE(NULLIF(l.course, ''), '_') END) AS fired, CAST(COALESCE(SUM(CASE WHEN l.state IN ('fired', 'ready', 'served') THEN 1 ELSE 0 END), 0) AS INTEGER) AS sent, CAST(COALESCE(SUM(CASE WHEN l.state = 'ready' THEN 1 ELSE 0 END), 0) AS INTEGER) AS ready, COUNT(*) AS n FROM check_lines l JOIN checks c ON c.id = l.[[check]] WHERE c.outlet = {:o} AND c.status = 'open' AND c.[[table]] != '' AND l.state != 'void' GROUP BY l.[[check]]",
      { chk: '', courses: 0, fired: 0, sent: 0, ready: 0, n: 0 },
      { o: outletId },
    );
    for (const a of agg) lines[a.chk] = a;
  }
  const by = {};
  for (const c of list) {
    const a = lines[c.id] || { courses: 0, fired: 0, sent: 0, ready: 0, n: 0 };
    const sent = a.sent > 0 || c.first_sent_at !== '';
    const check = {
      id: c.id,
      number: c.number,
      covers: c.covers,
      staff: c.staff,
      opened_at: c.opened_at,
      first_sent_at: c.first_sent_at,
      printed_at: c.printed_at,
      total_minor: c.total,
      courses_fired: a.fired,
      courses_total: a.courses,
      lines: a.n,
      ready: a.ready,
      agent_draft: c.agent_draft === true,
      state: c.printed_at !== '' ? 'printed' : sent ? 'ordered' : 'seated',
    };
    if (by[c.tbl] === undefined) by[c.tbl] = [];
    by[c.tbl].push(check);
  }
  return by;
}

/**
 * Contract: the live floor of an outlet (one area, or every area).
 * { outlet, now, areas, items: [{ ...layer, state, check, checks, section, owner }], sections, servers, staff, prefs, counts }
 */
function live(app, outletId, areaId) {
  const util = u();
  const areas = areasOf(app, outletId, false);
  const active = {};
  for (const a of areas) active[a.id] = true;
  const rows = areaId ? itemRows(app, 'area = {:a} AND hidden = FALSE', { a: areaId }) : itemRows(app, 'outlet = {:o} AND hidden = FALSE', { o: outletId });
  const checks = openChecks(app, outletId);
  const upcoming = L('lib_bookings').upcomingByTable(app, outletId, Date.now());
  const sections = sectionsOf(app, outletId);
  const sectionOf = {};
  for (const s of sections) if (s.active) for (const t of s.tables) if (sectionOf[t] === undefined) sectionOf[t] = s;
  const team = servers(app, outletId);
  const staff = {};
  for (const s of team) staff[s.id] = { id: s.id, name: s.name, display_name: s.display_name, colour: s.colour, photo: s.photo };
  const missing = [];
  const counts = { tables: 0, free: 0, reserved: 0, seated: 0, ordered: 0, printed: 0, dirty: 0, blocked: 0, covers: 0, seats_free: 0 };
  const items = [];
  for (const r of rows) {
    if (!active[r.area]) continue;
    const it = itemOf(r);
    if (SEATING.indexOf(r.kind) >= 0) {
      const list = checks[r.id] || [];
      const first = list.length > 0 ? list[0] : null;
      const sec = sectionOf[r.id];
      it.state = first !== null ? first.state : it.status;
      it.booking = upcoming[r.id] || null;
      if (it.state === 'free' && it.booking !== null) it.state = 'reserved';
      it.check = first;
      it.checks = list.length;
      it.covers = list.reduce((n, c) => n + c.covers, 0);
      it.section = sec ? sec.id : '';
      it.owner = first !== null && first.staff !== '' ? first.staff : sec ? sec.staff : '';
      counts.tables++;
      counts[it.state] = (counts[it.state] || 0) + 1;
      counts.covers += it.covers;
      if (it.state === 'free') counts.seats_free += r.seats;
      for (const c of list) if (c.staff !== '' && staff[c.staff] === undefined && missing.indexOf(c.staff) < 0) missing.push(c.staff);
    }
    items.push(it);
  }
  // Owners who are not servers by role (a manager who opened a check) still get their badge.
  for (const id of missing) {
    const s = util.byId(app, 'staff', id);
    if (s !== null) staff[id] = { id: id, name: s.getString('name'), display_name: s.getString('display_name') || s.getString('name'), colour: s.getInt('colour') > 0 ? s.getInt('colour') : 1, photo: s.getString('photo') };
  }
  return { outlet: outletId, now: util.nowIso(), areas: areas, items: items, sections: sections, servers: team, staff: staff, prefs: prefsOf(app, outletId), counts: counts };
}

/* ---------------------------------------------------------- operations */

function audit(ctx, collection, record, summary, extra) {
  ctx.auditInfo = Object.assign({ collection: collection, record: record, summary: summary }, extra || {});
}

/** floor.live */
function liveOp(ctx, p) {
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const area = u().str(p, 'area', '');
  const a = area !== '' ? areaRef(ctx, area, outlet.id) : null;
  if (a !== null && a.getString('outlet') !== outlet.id) throw u().fail(400, 'That area is at another outlet.', 'invalid_param', { param: 'area' });
  return live(ctx.app, outlet.id, a !== null ? a.id : '');
}

/** tables.list: the tables and bar seats with their live state, optionally of one area or one state. */
function tablesListOp(ctx, p) {
  const util = u();
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const area = util.str(p, 'area', '');
  const a = area !== '' ? areaRef(ctx, area, outlet.id) : null;
  const state = util.oneOf(p, 'state', ['free', 'reserved', 'seated', 'ordered', 'printed', 'dirty', 'blocked', 'busy'], '');
  const f = live(ctx.app, outlet.id, a !== null ? a.id : '');
  const names = {};
  for (const x of f.areas) names[x.id] = x.name;
  return f.items
    .filter((it) => SEATING.indexOf(it.kind) >= 0)
    .filter((it) => state === '' || (state === 'busy' ? it.check !== null : it.state === state))
    .map((it) => ({ id: it.id, label: it.label, kind: it.kind, area: it.area, area_name: names[it.area] || '', seats: it.seats, seats_min: it.seats_min, state: it.state, check: it.check, checks: it.checks, covers: it.covers, owner: it.owner, owner_name: it.owner !== '' && f.staff[it.owner] ? f.staff[it.owner].display_name : '', section: it.section }))
    .sort((x, y) => natural(x.label, y.label));
}

/** tables.get: one table with its live state, check, section and owner. */
function tableGetOp(ctx, p) {
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const t = tableRef(ctx, u().req(p, 'table'), outlet.id);
  const f = live(ctx.app, t.getString('outlet'), t.getString('area'));
  const it = f.items.find((x) => x.id === t.id);
  if (it === undefined) return Object.assign(itemOf(rowOf(ctx.app, t.id)), { state: 'free', check: null, checks: 0, covers: 0, section: '', owner: '' });
  const area = f.areas.find((x) => x.id === it.area);
  return Object.assign({}, it, { area_name: area ? area.name : '', owner_name: it.owner !== '' && f.staff[it.owner] ? f.staff[it.owner].display_name : '' });
}

function rowOf(app, id) {
  return itemRows(app, 'id = {:id}', { id: id })[0];
}

/**
 * tables.suggest: the best free tables for a party (plain code): free tables
 * that seat the party (seats at least the covers, seats_min at most), the
 * least empty seats first, walk-in tables before in-house before online ones,
 * then the section with the fewest guests seated, then the label.
 */
function suggestOp(ctx, p) {
  const util = u();
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const covers = util.int(p, 'covers', 0, 1, 99);
  if (covers < 1) throw util.fail(400, 'covers is required: how many guests (1 to 99).', 'missing_param', { param: 'covers' });
  const area = util.str(p, 'area', '');
  const a = area !== '' ? areaRef(ctx, area, outlet.id) : null;
  const f = live(ctx.app, outlet.id, a !== null ? a.id : '');
  const load = {};
  for (const it of f.items) if (it.section && it.section !== '' && it.covers > 0) load[it.section] = (load[it.section] || 0) + it.covers;
  const avail = { walk_in: 0, in_house: 1, '': 1, online: 2 };
  const names = {};
  for (const x of f.areas) names[x.id] = x.name;
  const free = f.items.filter((it) => SEATING.indexOf(it.kind) >= 0 && it.state === 'free');
  const fits = free
    .filter((it) => it.seats >= covers && (it.seats_min === 0 || it.seats_min <= covers))
    .map((it) => ({ it: it, waste: it.seats - covers, avail: avail[it.availability] === undefined ? 1 : avail[it.availability], load: it.section ? load[it.section] || 0 : 0 }))
    .sort((x, y) => x.waste - y.waste || x.avail - y.avail || x.load - y.load || natural(x.it.label, y.it.label));
  const view = (it) => ({ id: it.id, label: it.label, kind: it.kind, area: it.area, area_name: names[it.area] || '', seats: it.seats, seats_min: it.seats_min, section: it.section, owner: it.owner, availability: it.availability });
  return { covers: covers, best: fits.length > 0 ? view(fits[0].it) : null, tables: fits.slice(0, 8).map((x) => view(x.it)), free: free.length, fits: fits.length };
}

/** tables.status: mark a table dirty, clean (free) or blocked. */
function statusOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const t = tableRef(ctx, util.req(p, 'table'));
  const status = util.oneOf(p, 'status', STATUSES, '');
  if (status === '') throw util.fail(400, 'status is free, dirty or blocked.', 'missing_param', { param: 'status' });
  const note = util.text(p, 'note', 160, '');
  if (status !== 'free') {
    const busy = util.count(app, "SELECT COUNT(*) AS n FROM checks WHERE [[table]] = {:t} AND status = 'open'", { t: t.id });
    if (busy > 0) throw util.fail(409, t.getString('label') + ' has an open check. Pay or move it first.', 'table_busy', { table: t.id });
  }
  const before = t.getString('status') || 'free';
  t.set('status', status);
  t.set('status_at', util.nowIso());
  t.set('status_by', util.clip(ctx.name || '', 120));
  t.set('status_note', status === 'blocked' ? note : '');
  app.save(t);
  const words = { free: 'clean', dirty: 'dirty', blocked: 'blocked' };
  audit(ctx, 'floor_items', t.id, 'Marked ' + t.getString('label') + ' ' + words[status], { outlet: t.getString('outlet'), before: { status: before }, after: { status: status } });
  return tableGetOp(ctx, { table: t.id, outlet: t.getString('outlet') });
}

/* -------------------------------------------------------------- areas */

function areasListOp(ctx, p) {
  const outlet = L('lib_outlets').outletOf(ctx, p);
  return areasOf(ctx.app, outlet.id, u().bool(p, 'all', false));
}

function nameOf(p, required) {
  const util = u();
  const name = util.squash(util.text(p, 'name', 60, ''));
  if (required && name === '') throw util.fail(400, 'name is required, e.g. --name Patio', 'missing_param', { param: 'name' });
  return name;
}

function sizeOf(p, name, dflt) {
  const v = u().int(p, name, dflt, 200, 20000);
  return v === null ? dflt : v;
}

function nameTaken(app, outletId, name, exceptId) {
  return u().count(app, 'SELECT COUNT(*) AS n FROM areas WHERE outlet = {:o} AND LOWER(name) = LOWER({:n}) AND id != {:x}', { o: outletId, n: name, x: exceptId || '' }) > 0;
}

/** areas.add */
function areasAddOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const name = nameOf(p, true);
  if (nameTaken(app, outlet.id, name, '')) throw util.fail(409, 'There is already an area called ' + name + '.', 'duplicate_name', { param: 'name' });
  const rec = util.newRecord(app, 'areas');
  rec.set('outlet', outlet.id);
  rec.set('name', name);
  rec.set('sort', util.count(app, 'SELECT CAST(COALESCE(MAX(sort), 0) AS INTEGER) AS n FROM areas WHERE outlet = {:o}', { o: outlet.id }) + 1);
  rec.set('width', sizeOf(p, 'width', DEFAULT_W));
  rec.set('height', sizeOf(p, 'height', DEFAULT_H));
  rec.set('active', true);
  rec.set('version', 0);
  app.save(rec);
  audit(ctx, 'areas', rec.id, 'Added the area ' + name, { outlet: outlet.id });
  return areasOf(app, outlet.id, true).find((a) => a.id === rec.id);
}

/** areas.update: rename, resize, or switch an area off (it leaves the live floor). */
function areasUpdateOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const rec = areaRef(ctx, util.req(p, 'area'));
  const outletId = rec.getString('outlet');
  const before = { name: rec.getString('name'), width: rec.getInt('width'), height: rec.getInt('height'), active: rec.getBool('active') };
  const name = nameOf(p, false);
  if (name !== '') {
    if (nameTaken(app, outletId, name, rec.id)) throw util.fail(409, 'There is already an area called ' + name + '.', 'duplicate_name', { param: 'name' });
    rec.set('name', name);
  }
  if (util.has(p, 'width')) rec.set('width', sizeOf(p, 'width', DEFAULT_W));
  if (util.has(p, 'height')) rec.set('height', sizeOf(p, 'height', DEFAULT_H));
  const act = util.bool(p, 'active', undefined);
  if (act !== undefined) {
    if (act === false && util.count(app, 'SELECT COUNT(*) AS n FROM areas WHERE outlet = {:o} AND active = TRUE AND id != {:x}', { o: outletId, x: rec.id }) === 0) throw util.fail(409, 'Keep at least one area on.', 'last_area');
    rec.set('active', act);
  }
  app.save(rec);
  const after = { name: rec.getString('name'), width: rec.getInt('width'), height: rec.getInt('height'), active: rec.getBool('active') };
  audit(ctx, 'areas', rec.id, 'Changed the area ' + rec.getString('name'), { outlet: outletId, before: before, after: after });
  return areasOf(app, outletId, true).find((a) => a.id === rec.id);
}

/** areas.reorder: the areas of an outlet in a new order (a JSON list of ids). */
function areasReorderOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const ids = util.list(p, 'areas');
  if (!ids || ids.length === 0) throw util.fail(400, 'areas is required: a JSON list of area ids in the new order.', 'missing_param', { param: 'areas' });
  const own = util.findMany(app, 'areas', 'outlet = {:o}', 'sort,created', 0, { o: outlet.id });
  const byId = {};
  for (const a of own) byId[a.id] = a;
  for (const id of ids) if (typeof id !== 'string' || byId[id] === undefined) throw util.fail(400, 'areas: ' + String(id) + ' is not an area of this outlet.', 'invalid_param', { param: 'areas' });
  const order = ids.concat(own.map((a) => a.id).filter((id) => ids.indexOf(id) < 0));
  app.runInTransaction((tx) => {
    order.forEach((id, i) => {
      const a = tx.findRecordById('areas', id);
      if (a.getInt('sort') !== i + 1) {
        a.set('sort', i + 1);
        tx.save(a);
      }
    });
  });
  audit(ctx, 'areas', '', 'Put the areas in a new order', { outlet: outlet.id });
  return areasOf(app, outlet.id, true);
}

/** areas.delete: an area without tables (its walls, labels, zones and doors go with it). */
function areasDeleteOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const rec = areaRef(ctx, util.req(p, 'area'));
  const outletId = rec.getString('outlet');
  const tables = util.count(app, "SELECT COUNT(*) AS n FROM floor_items WHERE area = {:a} AND kind IN ('table', 'bar_seat')", { a: rec.id });
  if (tables > 0) throw util.fail(409, rec.getString('name') + ' still has ' + tables + (tables === 1 ? ' table' : ' tables') + '. Move or delete them first.', 'area_not_empty', { tables: tables });
  if (util.count(app, 'SELECT COUNT(*) AS n FROM areas WHERE outlet = {:o} AND id != {:x}', { o: outletId, x: rec.id }) === 0) throw util.fail(409, 'An outlet keeps at least one area.', 'last_area');
  const name = rec.getString('name');
  app.delete(rec);
  audit(ctx, 'areas', rec.id, 'Deleted the area ' + name, { outlet: outletId });
  return areasOf(app, outletId, true);
}

/* ------------------------------------------------------------- sections */

function sectionView(app, s) {
  const util = u();
  const tables = (util.jsonOf(s, 'tables', []) || []).filter((x) => typeof x === 'string');
  const labels = {};
  if (tables.length > 0) {
    const bind = {};
    const ids = tables.map((t, i) => ((bind['t' + i] = t), '{:t' + i + '}'));
    for (const r of util.rows(app, 'SELECT id, label FROM floor_items WHERE id IN (' + ids.join(',') + ')', { id: '', label: '' }, bind)) labels[r.id] = r.label;
  }
  const st = util.byId(app, 'staff', s.getString('staff'));
  return {
    id: s.id,
    name: s.getString('name'),
    tables: tables.filter((t) => labels[t] !== undefined),
    labels: tables.filter((t) => labels[t] !== undefined).map((t) => labels[t]),
    staff: s.getString('staff'),
    staff_name: st !== null ? st.getString('display_name') || st.getString('name') : '',
    colour: st !== null ? st.getInt('colour') : 0,
    active: s.getBool('active'),
    sort: s.getInt('sort'),
  };
}

function sectionsListOp(ctx, p) {
  const outlet = L('lib_outlets').outletOf(ctx, p);
  return u()
    .findMany(ctx.app, 'sections', 'outlet = {:o}', 'sort,created', 0, { o: outlet.id })
    .map((s) => sectionView(ctx.app, s));
}

function sectionRef(ctx, ref) {
  const util = u();
  const rec = util.byId(ctx.app, 'sections', String(ref || '').trim());
  if (rec === null) throw util.fail(404, 'No section "' + String(ref || '') + '". Run sections.list to see them.', 'not_found', { param: 'section' });
  L('lib_outlets').mustSee(ctx, rec.getString('outlet'));
  return rec;
}

/** The table ids of a tables param, each a table or bar seat of the outlet. */
function tableIds(ctx, p, outletId) {
  const util = u();
  const list = util.list(p, 'tables');
  if (list === undefined) return undefined;
  const out = [];
  for (const ref of list) {
    const t = tableRef(ctx, String(ref), outletId);
    if (t.getString('outlet') !== outletId) throw util.fail(400, 'tables: ' + t.getString('label') + ' is at another outlet.', 'invalid_param', { param: 'tables' });
    if (out.indexOf(t.id) < 0) out.push(t.id);
  }
  return out;
}

function staffParam(ctx, p, outletId) {
  const util = u();
  if (!util.has(p, 'staff')) return undefined;
  const id = util.str(p, 'staff', '');
  if (id === '') return '';
  const s = util.byId(ctx.app, 'staff', id);
  if (s === null || !s.getBool('active')) throw util.fail(404, 'No active staff member ' + id + '. floor.live lists the servers.', 'not_found', { param: 'staff' });
  const outs = util.jsonOf(s, 'outlets', []) || [];
  if (outs.length > 0 && outs.indexOf(outletId) < 0) throw util.fail(400, s.getString('name') + ' does not work at this outlet.', 'invalid_param', { param: 'staff' });
  return s.id;
}

/** A table sits in one section: taking tables into a section takes them out of the others. */
function takeFromOthers(app, outletId, sectionId, ids) {
  const util = u();
  if (ids.length === 0) return;
  for (const o of util.findMany(app, 'sections', 'outlet = {:o} && id != {:x}', '', 0, { o: outletId, x: sectionId })) {
    const t = (util.jsonOf(o, 'tables', []) || []).filter((x) => typeof x === 'string');
    const kept = t.filter((x) => ids.indexOf(x) < 0);
    if (kept.length !== t.length) {
      o.set('tables', kept);
      app.save(o);
    }
  }
}

function sectionsAddOp(ctx, p) {
  const util = u();
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const name = nameOf(p, true);
  if (util.count(ctx.app, 'SELECT COUNT(*) AS n FROM sections WHERE outlet = {:o} AND LOWER(name) = LOWER({:n})', { o: outlet.id, n: name }) > 0) throw util.fail(409, 'There is already a section called ' + name + '.', 'duplicate_name', { param: 'name' });
  const ids = tableIds(ctx, p, outlet.id) || [];
  const staff = staffParam(ctx, p, outlet.id) || '';
  let id = '';
  ctx.app.runInTransaction((tx) => {
    const rec = util.newRecord(tx, 'sections');
    rec.set('outlet', outlet.id);
    rec.set('name', name);
    rec.set('tables', ids);
    rec.set('staff', staff);
    rec.set('active', true);
    rec.set('sort', util.count(tx, 'SELECT CAST(COALESCE(MAX(sort), 0) AS INTEGER) AS n FROM sections WHERE outlet = {:o}', { o: outlet.id }) + 1);
    tx.save(rec);
    id = rec.id;
    takeFromOthers(tx, outlet.id, rec.id, ids);
  });
  audit(ctx, 'sections', id, 'Added the section ' + name, { outlet: outlet.id });
  return sectionView(ctx.app, ctx.app.findRecordById('sections', id));
}

function sectionsUpdateOp(ctx, p) {
  const util = u();
  const rec = sectionRef(ctx, util.req(p, 'section'));
  const outletId = rec.getString('outlet');
  const before = sectionView(ctx.app, rec);
  const name = nameOf(p, false);
  if (name !== '' && util.count(ctx.app, 'SELECT COUNT(*) AS n FROM sections WHERE outlet = {:o} AND LOWER(name) = LOWER({:n}) AND id != {:x}', { o: outletId, n: name, x: rec.id }) > 0) throw util.fail(409, 'There is already a section called ' + name + '.', 'duplicate_name', { param: 'name' });
  const ids = tableIds(ctx, p, outletId);
  const staff = staffParam(ctx, p, outletId);
  const act = util.bool(p, 'active', undefined);
  ctx.app.runInTransaction((tx) => {
    const r = tx.findRecordById('sections', rec.id);
    if (name !== '') r.set('name', name);
    if (ids !== undefined) r.set('tables', ids);
    if (staff !== undefined) r.set('staff', staff);
    if (act !== undefined) r.set('active', act);
    tx.save(r);
    if (ids !== undefined) takeFromOthers(tx, outletId, r.id, ids);
  });
  const after = sectionView(ctx.app, ctx.app.findRecordById('sections', rec.id));
  audit(ctx, 'sections', rec.id, 'Changed the section ' + after.name + (staff !== undefined ? (after.staff_name !== '' ? ' (now ' + after.staff_name + ')' : ' (no server)') : ''), { outlet: outletId, before: { name: before.name, tables: before.labels, staff: before.staff_name }, after: { name: after.name, tables: after.labels, staff: after.staff_name } });
  return after;
}

function sectionsDeleteOp(ctx, p) {
  const rec = sectionRef(ctx, u().req(p, 'section'));
  const name = rec.getString('name');
  const outletId = rec.getString('outlet');
  ctx.app.delete(rec);
  audit(ctx, 'sections', rec.id, 'Deleted the section ' + name, { outlet: outletId });
  return sectionsListOp(ctx, { outlet: outletId });
}

/* ---------------------------------------------------------------- prefs */

function prefsOp(ctx, p) {
  const outlet = L('lib_outlets').outletOf(ctx, p);
  return Object.assign({ outlet: outlet.id }, prefsOf(ctx.app, outlet.id));
}

function prefsSaveOp(ctx, p) {
  const util = u();
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const v = util.bool(p, 'dirty_after_paid', undefined);
  if (v === undefined) throw util.fail(400, 'dirty_after_paid is required (true or false).', 'missing_param', { param: 'dirty_after_paid' });
  let rec = util.findOne(ctx.app, 'floor_prefs', 'outlet = {:o}', { o: outlet.id });
  const before = rec === null ? true : rec.getBool('dirty_after_paid');
  if (rec === null) {
    rec = util.newRecord(ctx.app, 'floor_prefs');
    rec.set('outlet', outlet.id);
  }
  rec.set('dirty_after_paid', v);
  ctx.app.save(rec);
  audit(ctx, 'floor_prefs', rec.id, (v ? 'Tables are marked dirty' : 'Tables stay as they are') + ' after payment', { outlet: outlet.id, before: { dirty_after_paid: before }, after: { dirty_after_paid: v } });
  return Object.assign({ outlet: outlet.id }, prefsOf(ctx.app, outlet.id));
}

/* ------------------------------------------------------------- events */

/** outlet.created: the first area ("Main", no tables) and the floor settings. */
function onOutlet(ctx, payload) {
  const util = u();
  const app = ctx.app;
  const outletId = payload && payload.outlet;
  if (!outletId) return null;
  if (util.findOne(app, 'areas', 'outlet = {:o}', { o: outletId }) === null) {
    const a = util.newRecord(app, 'areas');
    a.set('outlet', outletId);
    a.set('name', 'Main');
    a.set('sort', 1);
    a.set('width', DEFAULT_W);
    a.set('height', DEFAULT_H);
    a.set('active', true);
    a.set('version', 0);
    app.save(a);
  }
  if (util.findOne(app, 'floor_prefs', 'outlet = {:o}', { o: outletId }) === null) {
    const pr = util.newRecord(app, 'floor_prefs');
    pr.set('outlet', outletId);
    pr.set('dirty_after_paid', true);
    app.save(pr);
  }
  return null;
}

/** check.closed: the table goes dirty when the outlet wants that and nobody else sits there. */
function onCheckClosed(ctx, payload) {
  const util = u();
  const app = ctx.app;
  const check = (payload && payload.check) || {};
  const table = String(check.table || '');
  if (table === '') return null;
  const t = util.byId(app, 'floor_items', table);
  if (t === null) return null;
  if (!prefsOf(app, t.getString('outlet')).dirty_after_paid) return null;
  if (util.count(app, "SELECT COUNT(*) AS n FROM checks WHERE [[table]] = {:t} AND status = 'open' AND id != {:c}", { t: table, c: String(check.id || '') }) > 0) return null;
  if (t.getString('status') === 'dirty') return null;
  t.set('status', 'dirty');
  t.set('status_at', util.nowIso());
  t.set('status_by', 'paid');
  t.set('status_note', '');
  app.save(t);
  return { table: table, status: 'dirty' };
}

/** check.opened: a party sat down, so the table is no longer dirty or blocked. */
function onCheckOpened(ctx, payload) {
  const util = u();
  const app = ctx.app;
  const check = (payload && payload.check) || {};
  const table = String(check.table || '');
  if (table === '') return null;
  const t = util.byId(app, 'floor_items', table);
  if (t === null || t.getString('status') === '' || t.getString('status') === 'free') return null;
  t.set('status', 'free');
  t.set('status_at', util.nowIso());
  t.set('status_by', 'seated');
  t.set('status_note', '');
  app.save(t);
  return { table: table, status: 'free' };
}

/** Setup step "Floor": done once the outlet has a table (counter-only businesses need none). */
function setupDone(app, outletId) {
  const util = u();
  const s = util.findOne(app, 'settings', '1=1');
  if (s !== null && s.getString('service_style') === 'counter') return true;
  if (!outletId) return false;
  return util.count(app, "SELECT COUNT(*) AS n FROM floor_items WHERE outlet = {:o} AND kind IN ('table', 'bar_seat')", { o: outletId }) > 0;
}

module.exports = {
  natural: natural,
  SEATING: SEATING,
  DEFAULT_W: DEFAULT_W,
  DEFAULT_H: DEFAULT_H,
  ITEM_COLS: ITEM_COLS,
  ITEM_SHAPE: ITEM_SHAPE,
  itemOf: itemOf,
  itemRows: itemRows,
  itemsOf: itemsOf,
  areasOf: areasOf,
  areaRef: areaRef,
  tableRef: tableRef,
  tableLabel: tableLabel,
  servers: servers,
  live: live,
  liveOp: liveOp,
  tablesListOp: tablesListOp,
  tableGetOp: tableGetOp,
  suggestOp: suggestOp,
  statusOp: statusOp,
  areasListOp: areasListOp,
  areasAddOp: areasAddOp,
  areasUpdateOp: areasUpdateOp,
  areasReorderOp: areasReorderOp,
  areasDeleteOp: areasDeleteOp,
  sectionsListOp: sectionsListOp,
  sectionsAddOp: sectionsAddOp,
  sectionsUpdateOp: sectionsUpdateOp,
  sectionsDeleteOp: sectionsDeleteOp,
  prefsOp: prefsOp,
  prefsSaveOp: prefsSaveOp,
  onOutlet: onOutlet,
  onCheckClosed: onCheckClosed,
  onCheckOpened: onCheckOpened,
  setupDone: setupDone,
};
