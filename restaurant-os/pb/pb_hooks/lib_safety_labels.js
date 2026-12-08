/// <reference path="../pb_data/types.d.ts" />
/**
 * Shelf lives and use-by labels.
 *
 * A shelf life belongs to a stock item (an ingredient or a prep item made in
 * house) or a recipe (a base or a dish made ahead), per storage (fridge,
 * freezer...). Its basis says how the use-by is worked out, always in the
 * outlet's time zone:
 *   hours  exactly that many hours after it was made (a 4 hour hot hold,
 *          a 24 hour sauce): across midnight and daylight saving the label
 *          shows the local wall time of that instant;
 *   days   calendar days, the day it was made counting as day 1, used by
 *          the end of the last day (23:59 local), as date marking rules do
 *          (FDA Food Code 3-501.17).
 * A label is one record per print (copies and a batch for the print view);
 * your AI agent never prints. Allergens on the label come from the stock
 * item and its recipe (names from the outlet's allergen list).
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

/* ----------------------------------------------------------- use-by */

/** The use-by instant (ms) of something made at `madeMs` in `zone`. */
function useBy(zone, madeMs, hours, basis) {
  const util = u();
  if (basis === 'days') {
    const days = Math.max(1, Math.round(hours / 24));
    const day1 = util.localAt(zone, madeMs).day;
    return util.utcOf(zone, util.dayAdd(day1, days - 1), '23:59');
  }
  return madeMs + Math.round(hours * 3600000);
}

function localParts(zone, ms) {
  const at = u().localAt(zone, ms);
  return { day: at.day, time: at.time, weekday: at.weekday, offset: at.offset };
}

/* ---------------------------------------------------------- targets */

const ITEM_SHAPE = { id: '', name: '', kind: '', storage: '', allergens: '', active: false };
const RECIPE_SHAPE = { id: '', name: '', kind: '', item: '', stock_item: '', item_name: '', allergens: '' };
const LIFE_SHAPE = { id: '', stock_item: '', recipe: '', hours: -0, basis: '', storage: '', note: '', agent_made: false };

function parse(text) {
  try {
    const v = text ? JSON.parse(text) : [];
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function union(a, b) {
  const out = a.slice();
  for (const x of b) if (out.indexOf(x) < 0) out.push(x);
  return out;
}

/** What can be labelled, with its shelf lives: stock items and the recipes that are not stocked (base, dish). */
function targets(app) {
  const util = u();
  const lives = {};
  for (const l of util.rows(app, 'SELECT ' + Object.keys(LIFE_SHAPE).join(', ') + ' FROM shelf_lives ORDER BY storage', LIFE_SHAPE)) {
    const key = l.stock_item !== '' ? 's:' + l.stock_item : 'r:' + l.recipe;
    (lives[key] = lives[key] || []).push({ id: l.id, hours: l.hours, basis: l.basis, storage: l.storage, note: l.note, agent_made: l.agent_made });
  }
  const prepAllergens = {};
  for (const r of util.rows(app, "SELECT stock_item, allergens FROM recipes WHERE stock_item != ''", { stock_item: '', allergens: '' })) prepAllergens[r.stock_item] = parse(r.allergens);
  const out = [];
  for (const it of util.rows(app, 'SELECT ' + Object.keys(ITEM_SHAPE).join(', ') + ' FROM stock_items WHERE active = TRUE ORDER BY name', ITEM_SHAPE)) {
    out.push({ key: 's:' + it.id, kind: 'stock_item', id: it.id, name: it.name, type: it.kind, storage: it.storage, allergens: union(parse(it.allergens), prepAllergens[it.id] || []), lives: lives['s:' + it.id] || [] });
  }
  for (const r of util.rows(app, "SELECT r.id AS id, r.name AS name, r.kind AS kind, r.item AS item, r.stock_item AS stock_item, COALESCE(m.name, '') AS item_name, r.allergens AS allergens FROM recipes r LEFT JOIN menu_items m ON m.id = r.item WHERE r.stock_item = '' ORDER BY COALESCE(NULLIF(r.name, ''), m.name)", RECIPE_SHAPE)) {
    const name = r.name !== '' ? r.name : r.item_name;
    if (name === '') continue;
    out.push({ key: 'r:' + r.id, kind: 'recipe', id: r.id, name: name, type: r.kind, storage: '', allergens: parse(r.allergens), lives: lives['r:' + r.id] || [] });
  }
  return out;
}

function targetOf(app, p) {
  const util = u();
  const si = util.str(p, 'stock_item', '');
  const rc = util.str(p, 'recipe', '');
  if ((si === '') === (rc === '')) throw util.fail(400, 'Give one of stock_item or recipe.', 'missing_param', { param: 'stock_item' });
  const key = si !== '' ? 's:' + si : 'r:' + rc;
  const t = targets(app).find((x) => x.key === key);
  if (t === undefined) throw util.fail(404, 'No such ' + (si !== '' ? 'stock item' : 'recipe') + ' to label (labels.shelf-lives lists them).', 'not_found', { param: si !== '' ? 'stock_item' : 'recipe' });
  return t;
}

function allergenNames(app, outletId, codes) {
  const o = u().byId(app, 'outlets', outletId);
  const list = L('lib_countries').allergens(o !== null && o.getString('allergen_list') !== '' ? o.getString('allergen_list') : 'eu14');
  const names = {};
  for (const a of list) names[a.code] = a.name;
  return codes.map((c) => names[c] || c);
}

/* -------------------------------------------------------------- ops */

function shelfLivesOp(ctx, p) {
  const util = u();
  const o = S().outletOf(ctx, p);
  const q = util.str(p, 'q', '').toLowerCase();
  const rl = S().rules(ctx.app, o.id);
  let list = targets(ctx.app);
  if (q !== '') list = list.filter((t) => t.name.toLowerCase().indexOf(q) >= 0);
  if (util.bool(p, 'with_life', false)) list = list.filter((t) => t.lives.length > 0);
  return { outlet: o.id, rule: rl.labels, targets: list.slice(0, 1000) };
}

/** labels.shelf-life-save: how long a stock item or recipe keeps in a storage. */
function shelfLifeSaveOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const id = util.str(p, 'shelf_life', '');
  let rec = null;
  if (id !== '') {
    rec = util.byId(app, 'shelf_lives', id);
    if (rec === null) throw util.fail(404, 'No such shelf life.', 'not_found', { param: 'shelf_life' });
  }
  const days = util.int(p, 'days', null, 1, 730);
  const basis = util.oneOf(p, 'basis', ['hours', 'days'], days !== null ? 'days' : rec !== null ? rec.getString('basis') : 'hours');
  let hours = util.num(p, 'hours', { min: 0.25, max: 24 * 730 });
  if (days !== null) hours = days * 24;
  if (hours === null && rec !== null) hours = rec.getFloat('hours');
  if (hours === null) throw util.fail(400, 'Give hours (e.g. --hours 4) or days (e.g. --days 3).', 'missing_param', { param: 'hours' });
  if (basis === 'days' && Math.abs(hours / 24 - Math.round(hours / 24)) > 1e-9) throw util.fail(400, 'A shelf life in days is whole days (hours a multiple of 24).', 'invalid_param', { param: 'hours' });
  const before = rec !== null ? { hours: rec.getFloat('hours'), basis: rec.getString('basis'), storage: rec.getString('storage'), note: rec.getString('note') } : null;
  const r = rec !== null ? rec : util.newRecord(app, 'shelf_lives');
  if (rec === null) {
    const t = targetOf(app, p);
    r.set(t.kind === 'stock_item' ? 'stock_item' : 'recipe', t.id);
    r.set('agent_made', ctx.isAgent);
  }
  const storage = util.text(p, 'storage', 60, undefined);
  if (storage !== undefined) r.set('storage', util.squash(storage));
  r.set('hours', hours);
  r.set('basis', basis);
  const note = util.text(p, 'note', 300, undefined);
  if (note !== undefined) r.set('note', note);
  try {
    app.save(r);
  } catch (err) {
    if (u().statusOf(err) === 409) throw util.fail(409, 'This has a shelf life for that storage already: change it instead.', 'duplicate');
    throw err;
  }
  const name = targets(app).find((t) => t.key === (r.getString('stock_item') !== '' ? 's:' + r.getString('stock_item') : 'r:' + r.getString('recipe')));
  ctx.auditInfo = { collection: 'shelf_lives', record: r.id, summary: 'Shelf life of ' + (name ? name.name : '') + ': ' + (basis === 'days' ? hours / 24 + ' days' : hours + ' hours') + (r.getString('storage') !== '' ? ' (' + r.getString('storage') + ')' : ''), before: before, after: { hours: hours, basis: basis, storage: r.getString('storage'), note: r.getString('note') } };
  const out = { id: r.id, stock_item: r.getString('stock_item'), recipe: r.getString('recipe'), hours: hours, basis: basis, storage: r.getString('storage'), note: r.getString('note') };
  return Object.assign(out, { undo: rec === null ? { collection: 'shelf_lives', id: r.id, created: true } : { collection: 'shelf_lives', id: r.id, before: before } });
}

function shelfLifeRemoveOp(ctx, p) {
  const util = u();
  const rec = util.byId(ctx.app, 'shelf_lives', util.req(p, 'shelf_life'));
  if (rec === null) throw util.fail(404, 'No such shelf life.', 'not_found', { param: 'shelf_life' });
  const before = { stock_item: rec.getString('stock_item'), recipe: rec.getString('recipe'), hours: rec.getFloat('hours'), basis: rec.getString('basis'), storage: rec.getString('storage') };
  ctx.app.delete(rec);
  ctx.auditInfo = { collection: 'shelf_lives', record: rec.id, summary: 'Removed a shelf life', before: before };
  return { removed: true };
}

/** The label a print would make (no record): name, made, use-by in local time, allergens. */
function compute(ctx, o, p) {
  const util = u();
  const app = ctx.app;
  const t = targetOf(app, p);
  const clk = S().clock(app, o.id);
  const madeText = util.str(p, 'made_at', '');
  let made = clk.ms;
  if (madeText !== '') {
    const ms = S().msOf(madeText);
    if (ms === null) throw util.fail(400, 'made_at is a date and time, e.g. 2026-11-19 14:30:00Z', 'invalid_param', { param: 'made_at' });
    made = ms;
  }
  let hours = null;
  let basis = 'hours';
  let storage = util.text(p, 'storage', 60, '');
  const lifeId = util.str(p, 'shelf_life', '');
  if (lifeId !== '') {
    const life = t.lives.find((l) => l.id === lifeId);
    if (life === undefined) throw util.fail(400, 'That shelf life is not of ' + t.name + '.', 'invalid_param', { param: 'shelf_life' });
    hours = life.hours;
    basis = life.basis;
    if (storage === '') storage = life.storage;
  }
  const h = util.num(p, 'hours', { min: 0.25, max: 24 * 730 });
  if (h !== null) {
    hours = h;
    basis = util.oneOf(p, 'basis', ['hours', 'days'], 'hours');
  }
  if (hours === null && t.lives.length > 0) {
    hours = t.lives[0].hours;
    basis = t.lives[0].basis;
    if (storage === '') storage = t.lives[0].storage;
  }
  if (hours === null) throw util.fail(409, t.name + ' has no shelf life yet: give hours, or save one with labels.shelf-life-save.', 'no_shelf_life', { target: t.key });
  const end = useBy(clk.zone, made, hours, basis);
  const rl = S().rules(app, o.id);
  const over = rl.labels !== null && basis === 'days' && Math.round(hours / 24) > rl.labels.max_days ? rl.labels.max_days : null;
  return { target: t, made: made, use_by: end, hours: hours, basis: basis, storage: storage, zone: clk.zone, over_rule_days: over, allergens: allergenNames(app, o.id, t.allergens), allergen_codes: t.allergens };
}

function previewOp(ctx, p) {
  const o = S().outletOf(ctx, p);
  const c = compute(ctx, o, p);
  return { name: c.target.name, made_at: S().iso(c.made), use_by: S().iso(c.use_by), made_local: localParts(c.zone, c.made), use_by_local: localParts(c.zone, c.use_by), hours: c.hours, basis: c.basis, storage: c.storage, allergens: c.allergens, allergen_codes: c.allergen_codes, over_rule_days: c.over_rule_days };
}

/** labels.print: one label record (with its copies) for the print view; a person prints. */
function printOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const o = S().outletOf(ctx, p);
  const c = compute(ctx, o, p);
  const me = S().who(ctx);
  const batch = util.token(12).toLowerCase();
  const r = util.newRecord(app, 'labels');
  r.set('outlet', o.id);
  r.set(c.target.kind === 'stock_item' ? 'stock_item' : 'recipe', c.target.id);
  r.set('name', c.target.name);
  r.set('made_at', S().iso(c.made));
  r.set('use_by', S().iso(c.use_by));
  r.set('hours', c.hours);
  r.set('basis', c.basis);
  r.set('storage', c.storage);
  r.set('qty', util.clip(util.squash(util.text(p, 'qty', 40, '')), 40));
  r.set('staff', me.name);
  r.set('staff_id', me.id);
  r.set('printed', true);
  r.set('copies', util.int(p, 'copies', 1, 1, 50));
  r.set('allergens', c.allergen_codes);
  r.set('batch', batch);
  app.save(r);
  ctx.auditInfo = { collection: 'labels', record: r.id, summary: 'Printed ' + r.getInt('copies') + ' label' + (r.getInt('copies') === 1 ? '' : 's') + ': ' + c.target.name, outlet: o.id };
  return { label: r.id, batch: batch, copies: r.getInt('copies') };
}

function labelView(app, r, zone) {
  const made = S().msOf(r.getString('made_at'));
  const end = S().msOf(r.getString('use_by'));
  const codes = u().jsonOf(r, 'allergens', []) || [];
  return {
    id: r.id,
    name: r.getString('name'),
    stock_item: r.getString('stock_item'),
    recipe: r.getString('recipe'),
    made_at: r.getString('made_at'),
    use_by: r.getString('use_by'),
    made_local: made !== null ? localParts(zone, made) : null,
    use_by_local: end !== null ? localParts(zone, end) : null,
    hours: r.getFloat('hours'),
    basis: r.getString('basis'),
    storage: r.getString('storage'),
    qty: r.getString('qty'),
    staff: r.getString('staff'),
    copies: r.getInt('copies'),
    allergens: allergenNames(app, r.getString('outlet'), codes),
    allergen_codes: codes,
    batch: r.getString('batch'),
    expired: end !== null && end < Date.now(),
  };
}

function listOp(ctx, p) {
  const util = u();
  const o = S().outletOf(ctx, p);
  const zone = S().clock(ctx.app, o.id).zone;
  const rows = util.findMany(ctx.app, 'labels', 'outlet = {:o}', '-made_at', util.int(p, 'limit', 40, 1, 500), { o: o.id });
  return { outlet: o.id, labels: rows.map((r) => labelView(ctx.app, r, zone)) };
}

/** labels.get: labels for the print view (a batch, or ids), with the outlet's name. */
function getOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const batch = util.str(p, 'batch', '');
  const ids = util.list(p, 'ids') || [];
  let rows = [];
  if (batch !== '') rows = util.findMany(app, 'labels', 'batch = {:b}', 'made_at', 100, { b: batch });
  else if (ids.length > 0) rows = ids.slice(0, 100).map((id) => util.byId(app, 'labels', String(id))).filter((r) => r !== null);
  else throw util.fail(400, 'Give a batch or ids.', 'missing_param', { param: 'batch' });
  if (rows.length === 0) throw util.fail(404, 'No such labels.', 'not_found');
  const oid = rows[0].getString('outlet');
  S().seeOutlet(ctx, oid);
  const o = util.byId(app, 'outlets', oid);
  const zone = S().clock(app, oid).zone;
  return { outlet: oid, outlet_name: o ? o.getString('name') : '', size: S().settingsOf(app, oid).label_size, labels: rows.filter((r) => r.getString('outlet') === oid).map((r) => labelView(app, r, zone)) };
}

module.exports = { useBy: useBy, targets: targets, shelfLivesOp: shelfLivesOp, shelfLifeSaveOp: shelfLifeSaveOp, shelfLifeRemoveOp: shelfLifeRemoveOp, previewOp: previewOp, printOp: printOp, listOp: listOp, getOp: getOp };
