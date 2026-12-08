/// <reference path="../pb_data/types.d.ts" />
/**
 * Menus in and out (cat_menu_io.js, cat_menu_imports.js).
 *
 * CSV: menu.export writes every item (one row each, lists joined with |);
 * menu.import-check reads a CSV and answers what each row would do, with
 * its problems, changing nothing; menu.import-csv does exactly that (rows
 * with problems are skipped). A row with an id updates that item (only the
 * columns the file has); a row without one adds an item. Prices are major
 * units of the business currency; station, modifier groups and categories
 * are by name; a new category name makes the category.
 *
 * Menu files: a person uploads a photo, PDF or spreadsheet of a menu
 * (menu-imports.add); that click asks your AI agent once (job menu_import,
 * jobs_menu.js). It reads the file (menu-imports.file), adds what it finds
 * as draft items tied to the import (items.add --import), and finishes
 * (menu-imports.finish) or says why it could not (menu-imports.fail). A
 * person reviews the drafts and publishes them in one go or one by one.
 */

const COLUMNS = ['id', 'category', 'name', 'kitchen_name', 'description', 'price', 'price_takeaway', 'price_delivery', 'price_online', 'tax_class', 'station', 'course', 'prep_min', 'allergens', 'diets', 'plu', 'barcode', 'channels', 'modifier_groups', 'status', 'favourite'];
const LIST_COLUMNS = ['allergens', 'diets', 'channels', 'modifier_groups'];
const PRICE_COLUMNS = { price: 'default', price_takeaway: 'takeaway', price_delivery: 'delivery', price_online: 'online' };
const MAX_ROWS = 2000;

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}
function M() {
  return L('lib_menu');
}
function I() {
  return L('lib_menu_items');
}

/* ------------------------------------------------------------- export */

function fmtMajor(minor, cur) {
  return typeof minor === 'number' ? L('lib_money').fromMinor(minor, cur) : '';
}

function exportRows(app, outletId) {
  const menu = M();
  const cur = menu.currency(app);
  const cats = {};
  for (const c of menu.categoriesAll(app)) cats[c.id] = c;
  const stations = menu.stationsAll(app);
  const groups = {};
  for (const g of menu.groupsAll(app).groups) groups[g.id] = g.name;
  const codes = {};
  for (const r of u().rows(app, 'SELECT id, code FROM tax_classes', { id: '', code: '' })) codes[r.id] = r.code;
  const rows = [COLUMNS.slice()];
  const items = menu.itemsWhere(app, '1=1', {}).sort((a, b) => {
    const ca = cats[a.category] ? cats[a.category].sort : 0;
    const cb = cats[b.category] ? cats[b.category].sort : 0;
    return ca - cb || a.sort - b.sort;
  });
  for (const it of items) {
    // The item's own station at the outlet (even a removed one), so a round trip changes nothing.
    const r = it.routes[outletId];
    const st = typeof r === 'string' && stations[r] ? r : it.station !== '' && stations[it.station] && stations[it.station].outlet === outletId ? it.station : '';
    rows.push([
      it.id,
      cats[it.category] ? cats[it.category].name : '',
      it.name,
      it.kitchen_name,
      it.description,
      fmtMajor(it.prices.default, cur),
      fmtMajor(it.prices.takeaway, cur),
      fmtMajor(it.prices.delivery, cur),
      fmtMajor(it.prices.online, cur),
      codes[it.tax_class] || '',
      st !== '' ? stations[st].name : '',
      it.course,
      it.prep_min ? String(it.prep_min) : '',
      it.allergens.join('|'),
      it.diets.join('|'),
      it.plu,
      it.barcode,
      it.channels.join('|'),
      it.groups.map((g) => groups[g] || '').filter((x) => x !== '').join('|'),
      it.status,
      it.favourite ? 'yes' : '',
    ]);
  }
  return rows;
}

function exportOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const o = L('lib_outlets').outletOf(ctx, p);
  const rows = exportRows(app, o.id);
  const csv = util.csvText(rows);
  const file = 'menu-' + util.slug(o.getString('name') || 'outlet') + '-' + L('lib_outlets').today(app, o.id) + '.csv';
  L('lib_audit').write(ctx, { op: 'menu.export', collection: 'menu_items', summary: 'Exported the menu (' + (rows.length - 1) + ' items)', outlet: o.id });
  if (ctx.e === null || ctx.e === undefined) return { file: file, rows: rows.length - 1, csv: csv };
  ctx.e.response.header().set('Content-Disposition', 'attachment; filename="' + file + '"');
  ctx.e.response.header().set('Content-Type', 'text/csv; charset=utf-8');
  ctx.e.response.header().set('Cache-Control', 'no-store');
  ctx.e.string(200, csv);
  return { __streamed: true };
}

/* ------------------------------------------------------------- import */

function cellList(v) {
  return String(v || '')
    .split(/[|;]/)
    .map((x) => x.trim())
    .filter((x) => x !== '');
}

/** One CSV row -> item params (only the columns the file has; a new item skips empty cells). */
function rowParams(row, header, adding) {
  const p = {};
  const prices = {};
  let hasPrices = false;
  for (const h of header) {
    const v = row[h] === undefined ? '' : row[h];
    if (h === 'id' || h === 'category' || h === 'status') continue;
    if (adding && String(v).trim() === '') continue;
    if (PRICE_COLUMNS[h] !== undefined) {
      hasPrices = true;
      prices[PRICE_COLUMNS[h]] = v === '' ? null : v;
      continue;
    }
    if (LIST_COLUMNS.indexOf(h) >= 0) p[h] = cellList(v);
    else if (h === 'favourite') p[h] = ['yes', 'true', '1', 'y'].indexOf(String(v).toLowerCase()) >= 0;
    else if (h === 'prep_min') p[h] = v === '' ? 0 : v;
    else p[h] = v;
  }
  if (hasPrices) p.prices = prices;
  return p;
}

/**
 * Check (apply false) or import (apply true) CSV text. Each row: add,
 * update, unchanged or skip (with problems). Answers { rows, counts,
 * categories_new, columns, unknown_columns }.
 */
function runCsv(ctx, text, outletId, apply) {
  const util = u();
  const app = ctx.app;
  const parsed = util.csvObjects(text);
  const header = parsed.header.map((h) => h.replace(/\s+/g, '_'));
  if (header.length === 0 || parsed.items.length === 0) throw util.fail(400, 'The file has no rows. The first row names the columns: ' + COLUMNS.join(', ') + '.', 'empty_csv');
  if (header.indexOf('name') < 0 && header.indexOf('id') < 0) throw util.fail(400, 'The file needs a name column (or id to update items). Columns: ' + COLUMNS.join(', ') + '.', 'invalid_csv');
  if (parsed.items.length > MAX_ROWS) throw util.fail(400, 'At most ' + MAX_ROWS + ' rows at once.', 'too_many');
  const unknown = header.filter((h) => COLUMNS.indexOf(h) < 0);
  const known = header.filter((h) => COLUMNS.indexOf(h) >= 0);
  const items = parsed.items.map((r) => {
    const o = {};
    parsed.header.forEach((h, i) => {
      o[header[i]] = r[h];
    });
    return o;
  });
  const catByName = {};
  for (const c of M().categoriesAll(app)) catByName[c.name.toLowerCase()] = c.id;
  const newCats = {};
  const out = [];
  const counts = { add: 0, update: 0, unchanged: 0, skip: 0 };
  const seen = {};
  items.forEach((row, i) => {
    const line = i + 2;
    const problems = [];
    const res = { line: line, action: 'skip', id: '', name: row.name || '', category: row.category || '', category_new: false, price_minor: null, status: '', problems: problems };
    try {
      const id = String(row.id || '').trim();
      let cur = null;
      if (id !== '') {
        cur = M().itemById(app, id);
        if (cur === null) throw util.fail(404, 'No item with the id ' + id + '.', 'not_found');
        if (seen[id]) throw util.fail(400, 'The id ' + id + ' is on line ' + seen[id] + ' too.', 'duplicate');
        seen[id] = line;
        if (ctx.isAgent && cur.status !== 'draft') throw util.fail(409, cur.name + ' is ' + cur.status + ': change it with items.change.', 'live_item');
        res.name = row.name || cur.name;
      }
      // Category: existing (by name, any case) or new.
      let catId = cur !== null ? cur.category : '';
      const cname = util.squash(row.category || '');
      if (cname !== '') {
        const hit = catByName[cname.toLowerCase()];
        if (hit !== undefined) catId = hit;
        else {
          catId = '';
          newCats[cname.toLowerCase()] = cname;
          res.category_new = true;
        }
      } else if (cur === null) throw util.fail(400, 'category is empty.', 'missing_param');
      res.category = cname || res.category;
      const p = rowParams(row, known, cur === null);
      if (cur === null && util.squash(p.name || '') === '') throw util.fail(400, 'name is empty.', 'missing_param');
      const f = I().readFields(ctx, p, cur, outletId);
      let status = String(row.status || '').trim().toLowerCase();
      if (status !== '' && ['draft', 'live', 'archived'].indexOf(status) < 0) throw util.fail(400, 'status is draft, live or archived.', 'invalid_param');
      const prices = f.set.prices !== undefined ? f.set.prices : cur !== null ? cur.prices : {};
      if (cur === null) {
        if (status === '') status = ctx.isAgent ? 'draft' : typeof prices.default === 'number' ? 'live' : 'draft';
        if (ctx.isAgent && status !== 'draft') status = 'draft';
        if (status === 'live' && typeof prices.default !== 'number') throw util.fail(400, 'An item on sale needs a price.', 'missing_price');
        if (cur === null && util.one(app, "SELECT id FROM menu_items WHERE LOWER(name) = LOWER({:n}) AND category = {:c} AND status != 'archived'", { id: '' }, { n: util.squash(p.name), c: catId }) !== null) throw util.fail(409, 'An item called ' + util.squash(p.name) + ' is already in ' + cname + ': add its id to update it.', 'duplicate');
        res.action = 'add';
      } else {
        if (ctx.isAgent && status !== '' && status !== cur.status) throw util.fail(409, 'Status changes of your items go through items.publish.', 'not_permitted');
        const diff = Object.keys(f.set).filter((k) => M().canon(k === 'modifier_groups' ? cur.groups : cur[k]) !== M().canon(f.set[k]));
        if (catId !== '' && catId !== cur.category) diff.push('category');
        if (res.category_new) diff.push('category');
        if (status !== '' && status !== cur.status) diff.push('status');
        if (status === 'live' && typeof prices.default !== 'number') throw util.fail(400, 'An item on sale needs a price.', 'missing_price');
        res.action = diff.length > 0 ? 'update' : 'unchanged';
        res.changes = diff;
      }
      res.status = status || (cur !== null ? cur.status : '');
      res.price_minor = typeof prices.default === 'number' ? prices.default : null;
      res.id = cur !== null ? cur.id : '';
      if (apply && (res.action === 'add' || res.action === 'update')) {
        if (catId === '') {
          catId = I().categoryRef(ctx, cname, true).id;
          catByName[cname.toLowerCase()] = catId;
        }
        let rec;
        if (cur === null) {
          rec = util.newRecord(app, 'menu_items');
          rec.set('prices', {});
          rec.set('allergens', []);
          rec.set('diets', []);
          rec.set('channels', []);
          rec.set('modifier_groups', []);
          rec.set('outlets', []);
          rec.set('routes', {});
          rec.set('agent_asks', {});
          rec.set('agent_made', ctx.isAgent);
          rec.set('sort', 10 + util.count(app, 'SELECT COALESCE(MAX(sort), 0) AS n FROM menu_items WHERE category = {:c}', { c: catId }));
          if (f.set.tax_class === undefined) {
            const food = util.one(app, "SELECT id FROM tax_classes WHERE code = 'food'", { id: '' });
            if (food !== null) rec.set('tax_class', food.id);
          }
        } else rec = app.findRecordById('menu_items', cur.id);
        I().applySet(rec, f.set);
        rec.set('category', catId);
        if (status !== '') {
          rec.set('status', status);
          if (status === 'live' && rec.getString('published_at') === '') rec.set('published_at', util.nowIso());
        }
        app.save(rec);
        res.id = rec.id;
      }
      counts[res.action]++;
    } catch (err) {
      if (util.statusOf(err) >= 500) throw err;
      res.action = 'skip';
      problems.push(String((err && err.message) || err));
      counts.skip++;
    }
    out.push(res);
  });
  return { rows: out, counts: counts, categories_new: Object.keys(newCats).map((k) => newCats[k]), columns: known, unknown_columns: unknown };
}

function csvOf(ctx, p) {
  return L('lib_files').csvInput(ctx, p, 'file', 'csv');
}

function importCheckOp(ctx, p) {
  const o = L('lib_outlets').outletOf(ctx, p);
  const text = csvOf(ctx, p);
  let out = null;
  const OK = '__menu_csv_check__';
  try {
    ctx.app.runInTransaction((tx) => {
      out = runCsv(L('lib_auth').withApp(ctx, tx), text, o.id, false);
      throw new Error(OK);
    });
  } catch (err) {
    if (String((err && err.message) || err).indexOf(OK) < 0) throw err;
  }
  return out;
}

function importCsvOp(ctx, p) {
  const util = u();
  const o = L('lib_outlets').outletOf(ctx, p);
  const text = csvOf(ctx, p);
  let out = null;
  ctx.app.runInTransaction((tx) => {
    out = runCsv(L('lib_auth').withApp(ctx, tx), text, o.id, true);
  });
  L('lib_files').recordImport(ctx, 'menu_csv', 'committed', { counts: out.counts, categories_new: out.categories_new }, out.rows.length);
  L('lib_audit').note(ctx, { collection: 'menu_items', summary: 'Imported a menu CSV: ' + out.counts.add + ' added, ' + out.counts.update + ' updated, ' + out.counts.skip + ' skipped', outlet: o.id });
  return Object.assign({}, out, { rows: out.rows.filter((r) => r.action !== 'unchanged') });
}

/* -------------------------------------------------------- menu files */

function kindOf(name) {
  const n = String(name || '').toLowerCase();
  if (/\.(jpe?g|png|webp|gif|heic|heif)$/.test(n)) return 'photo';
  if (/\.pdf$/.test(n)) return 'pdf';
  if (/\.(csv|tsv|txt|xlsx|xls|ods)$/.test(n)) return 'sheet';
  return '';
}

function importView(app, r) {
  const util = u();
  const drafts = util.count(app, "SELECT COUNT(*) AS n FROM menu_items WHERE [[import]] = {:i} AND status = 'draft'", { i: r.id });
  const total = util.count(app, 'SELECT COUNT(*) AS n FROM menu_items WHERE [[import]] = {:i}', { i: r.id });
  return {
    id: r.id,
    outlet: r.getString('outlet'),
    filename: r.getString('filename'),
    kind: r.getString('kind'),
    status: r.getString('status'),
    note: r.getString('note'),
    result: M().parse(r.getString('result'), {}) || {},
    by: r.getString('by'),
    by_name: r.getString('by_name'),
    drafts: drafts,
    items: total,
    ask: L('lib_agent').view(r, 'menu_import'),
    created: r.getString('created'),
    updated: r.getString('updated'),
  };
}

function importRef(ctx, ref) {
  const util = u();
  const r = util.byId(ctx.app, 'menu_imports', String(ref || ''));
  if (r === null) throw util.fail(404, 'No menu import ' + ref + '. Run menu-imports.list.', 'not_found', { param: 'import' });
  if (r.getString('outlet') !== '') L('lib_outlets').mustSee(ctx, r.getString('outlet'));
  return r;
}

function importsList(ctx, p) {
  const util = u();
  const status = util.oneOf(p, 'status', ['waiting', 'working', 'done', 'failed', 'all'], 'all');
  const rows = util.findMany(ctx.app, 'menu_imports', status === 'all' ? '1=1' : 'status = {:s}', '-created', util.int(p, 'limit', 30, 1, 200), { s: status });
  return { imports: rows.map((r) => importView(ctx.app, r)) };
}

function importGet(ctx, p) {
  const util = u();
  const app = ctx.app;
  const r = importRef(ctx, util.req(p, 'import'));
  const v = importView(app, r);
  const cats = {};
  for (const c of M().categoriesAll(app)) cats[c.id] = c.name;
  v.draft_items = M()
    .itemsWhere(app, '[[import]] = {:i}', { i: r.id })
    .map((it) => ({ id: it.id, name: it.name, category: it.category, category_name: cats[it.category] || '', status: it.status, price_minor: typeof it.prices.default === 'number' ? it.prices.default : null, description: it.description, allergens: it.allergens, diets: it.diets, modifier_groups: it.groups, agent_made: it.agent_made }));
  v.currency = M().currency(app);
  return v;
}

function importAdd(ctx, p) {
  const util = u();
  const app = ctx.app;
  const o = L('lib_outlets').outletOf(ctx, p);
  const f = L('lib_files').fileParam(ctx, p, 'file', 'path');
  if (f === null) throw util.fail(400, 'Attach the menu: a photo, a PDF or a spreadsheet.', 'missing_param', { param: 'file' });
  const name = String(f.originalName || f.name || '');
  const kind = kindOf(name);
  if (kind === '') throw util.fail(400, 'A menu file is a photo (JPEG, PNG, WebP, HEIC), a PDF or a spreadsheet (CSV, XLSX, ODS).', 'invalid_param', { param: 'file' });
  if (f.size > 26214400) throw util.fail(400, 'The file is too large (25 MB at most).', 'invalid_param', { param: 'file' });
  const r = util.newRecord(app, 'menu_imports');
  r.set('outlet', o.id);
  r.set('file', f);
  r.set('filename', util.clip(name.split(/[\\/]/).pop(), 200));
  r.set('kind', kind);
  r.set('status', 'waiting');
  r.set('result', {});
  r.set('note', util.text(p, 'note', 1000, ''));
  r.set('by', ctx.isAgent ? 'agent' : ctx.memberId || ctx.staffId || '');
  r.set('by_name', util.clip(ctx.isAgent ? 'Your AI agent' : ctx.name || '', 160));
  r.set('agent_asks', {});
  app.save(r);
  let asked = null;
  if (!ctx.isAgent) {
    // All or nothing: a file your AI agent could not be asked about is not kept.
    try {
      asked = L('lib_agent').ask(ctx, r, 'menu_import', { note: r.getString('note'), defer: true });
    } catch (err) {
      try {
        app.delete(app.findRecordById('menu_imports', r.id));
        const row = util.findOne(app, 'asks', 'job = {:j} && collection = {:c} && record = {:r}', { j: 'menu_import', c: 'menu_imports', r: r.id });
        if (row !== null) app.delete(row);
      } catch (cleanup) {
        console.error('[ro] removing an unasked menu file failed:', cleanup);
      }
      throw err;
    }
  }
  L('lib_audit').note(ctx, { collection: 'menu_imports', record: r.id, summary: 'Uploaded the menu file ' + r.getString('filename') + (asked !== null ? ' for your AI agent to read' : ''), outlet: o.id });
  return Object.assign(importView(app, app.findRecordById('menu_imports', r.id)), { asked: asked !== null && asked.asked === true });
}

/** Who may ask again: a person who edits the menu (never your AI agent itself). */
function mayRetry(ctx, rec) {
  if (ctx.isAgent || !L('lib_auth').can(ctx, 'menu', 'edit')) throw u().fail(403, 'Asking your AI agent again about a menu file needs menu edit rights.', 'not_permitted');
  if (rec.getString('outlet') !== '') L('lib_outlets').mustSee(ctx, rec.getString('outlet'));
}

function importFile(ctx, p) {
  const r = importRef(ctx, u().req(p, 'import'));
  return L('lib_files').serve(ctx, r, 'file', r.getString('filename') || 'menu', false);
}

function importStart(ctx, p) {
  const util = u();
  const r = importRef(ctx, util.req(p, 'import'));
  if (r.getString('status') === 'done') throw util.fail(409, 'This menu file is done. A person asks again when needed.', 'import_done');
  r.set('status', 'working');
  ctx.app.save(r);
  L('lib_audit').note(ctx, { collection: 'menu_imports', record: r.id, summary: 'Started reading ' + r.getString('filename') });
  return importView(ctx.app, r);
}

function importFinish(ctx, p) {
  const util = u();
  const app = ctx.app;
  const r = importRef(ctx, util.req(p, 'import'));
  const summary = util.squash(util.text(p, 'summary', 1000, ''));
  if (summary === '') throw util.fail(400, 'summary is required: what you added and what you skipped, e.g. "24 items in 5 categories; 2 lines without prices skipped".', 'missing_param', { param: 'summary' });
  const added = util.count(app, 'SELECT COUNT(*) AS n FROM menu_items WHERE [[import]] = {:i}', { i: r.id });
  r.set('status', 'done');
  r.set('result', { summary: summary, added: added, finished_at: util.nowIso() });
  app.save(r);
  L('lib_agent').end(app, r, 'menu_import', 'done', summary);
  const by = r.getString('by');
  if (by !== '' && by !== 'agent' && util.byId(app, 'members', by) !== null) L('lib_notify').notify(app, [by], { kind: 'agent', title: 'Your AI agent read ' + r.getString('filename') + ': ' + added + ' draft items to review', body: summary, link: '#/menu/imports/' + r.id, ref: 'menu_import|' + r.id });
  L('lib_audit').note(ctx, { collection: 'menu_imports', record: r.id, summary: 'Finished ' + r.getString('filename') + ': ' + summary });
  return importView(app, app.findRecordById('menu_imports', r.id));
}

function importFail(ctx, p) {
  const util = u();
  const app = ctx.app;
  const r = importRef(ctx, util.req(p, 'import'));
  const reason = util.squash(util.text(p, 'reason', 600, ''));
  if (reason === '') throw util.fail(400, 'reason is required: why the file could not be read, in words the person can act on.', 'missing_param', { param: 'reason' });
  r.set('status', 'failed');
  r.set('result', { reason: reason, failed_at: util.nowIso() });
  app.save(r);
  L('lib_agent').end(app, r, 'menu_import', 'failed', reason);
  L('lib_audit').note(ctx, { collection: 'menu_imports', record: r.id, summary: 'Could not read ' + r.getString('filename') + ': ' + reason });
  return importView(app, app.findRecordById('menu_imports', r.id));
}

/** Discard a menu file and the drafts it made that were never on sale. */
function importDiscard(ctx, p) {
  const util = u();
  const app = ctx.app;
  const r = importRef(ctx, util.req(p, 'import'));
  const name = r.getString('filename');
  let n = 0;
  app.runInTransaction((tx) => {
    for (const it of util.findMany(tx, 'menu_items', 'import = {:i}', '', 0, { i: r.id })) {
      if (it.getString('published_at') !== '') {
        it.set('import', '');
        tx.save(it);
        continue;
      }
      tx.delete(it);
      n++;
    }
    const fresh = tx.findRecordById('menu_imports', r.id);
    L('lib_agent').end(tx, fresh, 'menu_import', 'cancelled');
    tx.delete(tx.findRecordById('menu_imports', r.id));
    const ask = util.findOne(tx, 'asks', 'job = {:j} && collection = {:c} && record = {:r}', { j: 'menu_import', c: 'menu_imports', r: r.id });
    if (ask !== null) tx.delete(ask);
  });
  L('lib_audit').note(ctx, { collection: 'menu_imports', record: r.id, summary: 'Discarded the menu file ' + name + ' and ' + n + ' draft items' });
  return { deleted: r.id, drafts_deleted: n };
}

module.exports = {
  COLUMNS: COLUMNS,
  exportRows: exportRows,
  exportOp: exportOp,
  runCsv: runCsv,
  importCheckOp: importCheckOp,
  importCsvOp: importCsvOp,
  kindOf: kindOf,
  importsList: importsList,
  importGet: importGet,
  importAdd: importAdd,
  importFile: importFile,
  importStart: importStart,
  importFinish: importFinish,
  importFail: importFail,
  importDiscard: importDiscard,
  mayRetry: mayRetry,
};
