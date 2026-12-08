/// <reference path="../pb_data/types.d.ts" />
/**
 * The floor editor's operations: read the layers of an area (floor.items) and
 * apply a batch of layer edits (floor.save).
 *
 * floor.save takes the area, the version the editor loaded and a list of
 * edits, applied together or not at all:
 *
 *   { op: 'add', id?, kind, label?, shape?, seats?, seats_min?, x, y, w?, h?, rotation?, z?, locked?, hidden?, combinable?, availability? }
 *   { op: 'update', id, ...fields }
 *   { op: 'delete', id }
 *
 * An add may bring its own id (15 characters a to z and 0 to 9) so the
 * editor can undo it later. A batch made on an older version is refused
 * (409 stale_version with the current version); each saved batch moves the
 * area to the next version. Tables and bar seats always have a label, unique
 * at the outlet (a new one without a label gets the next T or B number). A
 * table with an open check cannot be deleted.
 */

const KINDS = ['table', 'bar_seat', 'wall', 'label', 'zone', 'door'];
const SHAPES = ['round', 'square', 'rect', 'booth'];
const AVAIL = ['online', 'in_house', 'walk_in'];
const FIELDS = ['kind', 'label', 'shape', 'seats', 'seats_min', 'x', 'y', 'w', 'h', 'rotation', 'z', 'locked', 'hidden', 'combinable', 'availability'];
const EDIT_KEYS = ['op', 'id'].concat(FIELDS);
const MAX_EDITS = 500;
const ID = /^[a-z0-9]{15}$/;
const DEFAULTS = {
  table: { shape: 'square', w: 90, h: 90, seats: 4, label: '' },
  bar_seat: { shape: 'round', w: 50, h: 50, seats: 1, label: '' },
  wall: { shape: '', w: 300, h: 12, seats: 0, label: '' },
  label: { shape: '', w: 160, h: 40, seats: 0, label: 'Label' },
  zone: { shape: '', w: 400, h: 300, seats: 0, label: 'Zone' },
  door: { shape: '', w: 90, h: 90, seats: 0, label: '' },
};

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}
function F() {
  return L('lib_floor');
}

/** floor.items: every layer of one area (hidden ones too) with the outlet's areas and the version. */
function itemsOp(ctx, p) {
  const util = u();
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const areas = F().areasOf(ctx.app, outlet.id, true);
  const ref = util.str(p, 'area', '');
  let area = null;
  if (ref !== '') {
    const rec = F().areaRef(ctx, ref, outlet.id);
    if (rec.getString('outlet') !== outlet.id) throw util.fail(400, 'That area is at another outlet.', 'invalid_param', { param: 'area' });
    area = areas.find((a) => a.id === rec.id) || null;
  } else area = areas.find((a) => a.active) || areas[0] || null;
  if (area === null) return { outlet: outlet.id, areas: areas, area: '', version: 0, width: F().DEFAULT_W, height: F().DEFAULT_H, items: [] };
  return { outlet: outlet.id, areas: areas, area: area.id, version: area.version, width: area.width, height: area.height, items: F().itemsOf(ctx.app, area.id, true) };
}

/* ----------------------------------------------------------- validation */

function bad(i, msg, extra) {
  return u().fail(400, 'edits[' + i + ']: ' + msg, 'invalid_edit', Object.assign({ index: i }, extra || {}));
}

function intIn(i, name, v, min, max) {
  const n = typeof v === 'number' ? v : Number(String(v).trim());
  if (v === '' || v === null || !Number.isFinite(n)) throw bad(i, name + ' must be a number.', { field: name });
  const r = Math.round(n);
  if (r < min || r > max) throw bad(i, name + ' must be from ' + min + ' to ' + max + '.', { field: name });
  return r;
}

function boolOf(i, name, v) {
  if (v === true || v === 'true' || v === 1 || v === '1') return true;
  if (v === false || v === 'false' || v === 0 || v === '0' || v === '') return false;
  throw bad(i, name + ' must be true or false.', { field: name });
}

/** The fields an edit sets, checked and normalised (only the keys it gives). */
function fieldsOf(i, e, kind) {
  const util = u();
  const out = {};
  for (const k of FIELDS) {
    if (e[k] === undefined || k === 'kind') continue;
    const v = e[k];
    if (k === 'label') {
      if (typeof v !== 'string' && typeof v !== 'number') throw bad(i, 'label must be text.', { field: k });
      const s = util.squash(String(v));
      if (s.length > 40) throw bad(i, 'label is at most 40 characters.', { field: k });
      out.label = s;
    } else if (k === 'shape') {
      const s = String(v || '');
      if (kind === 'table' || kind === 'bar_seat') {
        if (SHAPES.indexOf(s) < 0) throw bad(i, 'shape is one of ' + SHAPES.join(', ') + '.', { field: k });
        out.shape = s;
      } else out.shape = '';
    } else if (k === 'seats' || k === 'seats_min') out[k] = intIn(i, k, v, 0, 99);
    else if (k === 'x' || k === 'y') out[k] = intIn(i, k, v, -100000, 100000);
    else if (k === 'w' || k === 'h') out[k] = intIn(i, k, v, 4, 20000);
    else if (k === 'rotation') {
      const r = intIn(i, k, v, -100000, 100000);
      out.rotation = ((r % 360) + 360) % 360;
    } else if (k === 'z') out.z = intIn(i, k, v, -1000000, 1000000);
    else if (k === 'locked' || k === 'hidden' || k === 'combinable') out[k] = boolOf(i, k, v);
    else if (k === 'availability') {
      const s = String(v || '');
      if (s !== '' && AVAIL.indexOf(s) < 0) throw bad(i, 'availability is online, in_house or walk_in.', { field: k });
      out.availability = s;
    }
  }
  return out;
}

/** The next free table number at an outlet: T13 after T12 (bar seats: B). */
function nextLabel(app, outletId, kind, taken) {
  const prefix = kind === 'bar_seat' ? 'B' : 'T';
  let max = 0;
  const all = u()
    .rows(app, "SELECT label FROM floor_items WHERE outlet = {:o} AND kind IN ('table', 'bar_seat')", { label: '' }, { o: outletId })
    .map((r) => r.label)
    .concat(taken);
  for (const l of all) {
    const m = new RegExp('^' + prefix + '(\\d+)$', 'i').exec(String(l));
    if (m) max = Math.max(max, Number(m[1]));
  }
  return prefix + (max + 1);
}

/* ---------------------------------------------------------------- save */

/** floor.save: apply a batch of layer edits to one area, or none of them. */
function saveOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const area = F().areaRef(ctx, util.req(p, 'area'));
  const outletId = area.getString('outlet');
  const expected = util.num(p, 'expected_version', { whole: true, min: 0 });
  if (expected === null) throw util.fail(400, 'expected_version is required: the version floor.items gave you.', 'missing_param', { param: 'expected_version' });
  const edits = util.list(p, 'edits');
  if (edits === undefined || edits.length === 0) throw util.fail(400, 'edits is required: a JSON list of {op: add|update|delete, id, ...fields}.', 'missing_param', { param: 'edits' });
  if (edits.length > MAX_EDITS) throw util.fail(400, 'At most ' + MAX_EDITS + ' edits in one batch.', 'invalid_param', { param: 'edits' });
  const counts = { added: 0, changed: 0, removed: 0 };
  const added = [];
  let version = expected;
  app.runInTransaction((tx) => {
    const a = tx.findRecordById('areas', area.id);
    if (a.getInt('version') !== expected) throw util.fail(409, 'The floor of ' + a.getString('name') + ' changed since it was loaded (now version ' + a.getInt('version') + ', yours ' + expected + '). Load it again.', 'stale_version', { version: a.getInt('version'), area: a.id });
    const zTop = util.count(tx, 'SELECT CAST(COALESCE(MAX(z), 0) AS INTEGER) AS n FROM floor_items WHERE area = {:a}', { a: area.id });
    let top = zTop;
    let bottom = util.count(tx, 'SELECT CAST(COALESCE(MIN(z), 0) AS INTEGER) AS n FROM floor_items WHERE area = {:a}', { a: area.id });
    const removed = [];
    const newLabels = [];
    edits.forEach((e, i) => {
      if (e === null || typeof e !== 'object' || Array.isArray(e)) throw bad(i, 'each edit is an object {op, id, ...fields}.');
      util.keysOnly(e, EDIT_KEYS, 'edits[' + i + ']');
      const opName = String(e.op || '');
      if (opName === 'add') {
        const kind = String(e.kind || '');
        if (KINDS.indexOf(kind) < 0) throw bad(i, 'kind is one of ' + KINDS.join(', ') + '.', { field: 'kind' });
        const id = e.id === undefined || e.id === null || e.id === '' ? '' : String(e.id);
        if (id !== '' && !ID.test(id)) throw bad(i, 'id is 15 characters a to z and 0 to 9 (or leave it out).', { field: 'id' });
        if (id !== '' && util.byId(tx, 'floor_items', id) !== null) throw util.fail(409, 'edits[' + i + ']: a layer ' + id + ' exists already.', 'duplicate_id', { index: i, id: id });
        if (e.x === undefined || e.y === undefined) throw bad(i, 'x and y are required for a new layer.', { field: e.x === undefined ? 'x' : 'y' });
        const d = DEFAULTS[kind];
        const f = Object.assign({ shape: d.shape, w: d.w, h: d.h, seats: d.seats, seats_min: 0, rotation: 0, locked: false, hidden: false, combinable: false, availability: '', label: d.label }, fieldsOf(i, e, kind));
        if (f.z === undefined) f.z = kind === 'zone' ? --bottom : ++top;
        if ((kind === 'table' || kind === 'bar_seat') && f.label === '') {
          f.label = nextLabel(tx, outletId, kind, newLabels);
          newLabels.push(f.label);
        }
        if (f.seats_min > f.seats && f.seats > 0) throw bad(i, 'seats_min is more than seats.', { field: 'seats_min' });
        const rec = util.newRecord(tx, 'floor_items');
        if (id !== '') rec.set('id', id);
        rec.set('area', area.id);
        rec.set('outlet', outletId);
        rec.set('kind', kind);
        for (const k of Object.keys(f)) rec.set(k, f[k]);
        rec.set('status', kind === 'table' || kind === 'bar_seat' ? 'free' : '');
        tx.save(rec);
        added.push(rec.id);
        counts.added++;
        return;
      }
      if (opName !== 'update' && opName !== 'delete') throw bad(i, 'op is add, update or delete.', { field: 'op' });
      const rec = util.byId(tx, 'floor_items', String(e.id || ''));
      if (rec === null || rec.getString('area') !== area.id) throw util.fail(404, 'edits[' + i + ']: no layer ' + String(e.id || '') + ' on ' + a.getString('name') + '.', 'not_found', { index: i, id: String(e.id || '') });
      const kind = rec.getString('kind');
      const seating = kind === 'table' || kind === 'bar_seat';
      if (opName === 'delete') {
        if (seating && util.count(tx, "SELECT COUNT(*) AS n FROM checks WHERE [[table]] = {:t} AND status = 'open'", { t: rec.id }) > 0) throw util.fail(409, rec.getString('label') + ' has an open check. Pay or move it before you delete the table.', 'table_busy', { index: i, id: rec.id });
        removed.push(rec.id);
        tx.delete(rec);
        counts.removed++;
        return;
      }
      if (e.kind !== undefined && String(e.kind) !== kind) throw bad(i, 'a layer keeps its kind (delete it and add another).', { field: 'kind' });
      const f = fieldsOf(i, e, kind);
      if (seating && f.label !== undefined && f.label === '') throw bad(i, 'a table needs a label.', { field: 'label' });
      for (const k of Object.keys(f)) rec.set(k, f[k]);
      if (rec.getInt('seats_min') > rec.getInt('seats') && rec.getInt('seats') > 0) throw bad(i, 'seats_min is more than seats.', { field: 'seats_min' });
      tx.save(rec);
      counts.changed++;
    });
    const dup = util.rows(tx, "SELECT LOWER(label) AS l, COUNT(*) AS n FROM floor_items WHERE outlet = {:o} AND kind IN ('table', 'bar_seat') AND label != '' GROUP BY LOWER(label) HAVING COUNT(*) > 1", { l: '', n: 0 }, { o: outletId });
    if (dup.length > 0) throw util.fail(409, 'Two tables would share the label ' + dup.map((d) => d.l.toUpperCase()).join(', ') + '. Each table needs its own.', 'duplicate_label', { labels: dup.map((d) => d.l) });
    if (removed.length > 0) {
      for (const s of util.findMany(tx, 'sections', 'outlet = {:o}', '', 0, { o: outletId })) {
        const t = (util.jsonOf(s, 'tables', []) || []).filter((x) => typeof x === 'string');
        const kept = t.filter((x) => removed.indexOf(x) < 0);
        if (kept.length !== t.length) {
          s.set('tables', kept);
          tx.save(s);
        }
      }
    }
    version = expected + 1;
    a.set('version', version);
    tx.save(a);
  });
  const words = [];
  if (counts.added > 0) words.push(counts.added + ' added');
  if (counts.changed > 0) words.push(counts.changed + ' changed');
  if (counts.removed > 0) words.push(counts.removed + ' removed');
  ctx.auditInfo = { collection: 'floor_items', record: area.id, summary: 'Changed the floor of ' + area.getString('name') + ': ' + words.join(', '), outlet: outletId, after: counts };
  return { area: area.id, version: version, added: added, counts: counts, items: F().itemsOf(app, area.id, true) };
}

module.exports = { KINDS: KINDS, SHAPES: SHAPES, DEFAULTS: DEFAULTS, itemsOp: itemsOp, saveOp: saveOp, nextLabel: nextLabel };
