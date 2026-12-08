/// <reference path="../pb_data/types.d.ts" />
/**
 * The HACCP plan of an outlet: its process steps, each with hazards, whether
 * it is a critical control point, the critical limit, monitoring, the
 * corrective action, verification and the records kept.
 *
 * One draft and one active plan per outlet. A draft comes from your AI agent
 * (job safety_plan_draft, fired by a person's "Draft with agent"; the agent
 * reads haccp.context and saves with haccp.save), from the standard steps
 * (plain code: the steps every kitchen has, with the country's limits where
 * a source gives them), or from a person. Only a manager activates a draft
 * (with their approval PIN); the plan it replaces is kept as retired.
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

const JOB = 'safety_plan_draft';
const HAZARDS = ['biological', 'chemical', 'physical', 'allergen'];
const FIELDS = ['limit', 'monitoring', 'corrective', 'verification', 'records'];
const MAX_STEPS = 40;

function limitText(lim, unit, word) {
  if (lim === null) return '';
  const v = unit === 'f' ? lim.f : lim.c;
  return word + ' ' + v + ' °' + unit.toUpperCase();
}

/** The standard steps of a kitchen, with this outlet's limits where the rules give them (plain code). */
function standard(app, outletId) {
  const rl = S().rules(app, outletId);
  const unit = S().settingsOf(app, outletId).unit;
  const t = rl.temps || {};
  const cold = limitText(t.fridge ? t.fridge.max : null, unit, 'At or below');
  const frozen = limitText(t.freezer ? t.freezer.max : null, unit, 'At or below');
  const hot = limitText(t.hot_hold ? t.hot_hold.min : null, unit, 'At or above');
  const deliv = limitText(t.delivery ? t.delivery.max : null, unit, 'Chilled deliveries at or below');
  const H = (kind, text) => ({ kind: kind, text: text });
  const step = (name, ccp, hazards, f) => Object.assign({ id: name.toLowerCase().replace(/[^a-z]+/g, '_'), step: name, ccp: ccp, hazards: hazards }, { limit: '', monitoring: '', corrective: '', verification: '', records: '' }, f);
  return [
    step('Receiving', true, [H('biological', 'Bacteria grow in chilled or frozen food delivered too warm'), H('physical', 'Damaged packaging or foreign bodies'), H('allergen', 'Wrong or unlabelled ingredients')], {
      limit: deliv,
      monitoring: 'Probe chilled and frozen deliveries on arrival; check use-by dates, packaging and labels.',
      corrective: 'Reject the delivery or the item and tell the supplier.',
      verification: 'A manager reviews the delivery log every week.',
      records: 'Delivery temperature log.',
    }),
    step('Cold storage', true, [H('biological', 'Bacteria grow when chilled food warms up')], {
      limit: cold,
      monitoring: 'Read every fridge on its temperature schedule and in the opening and closing checks.',
      corrective: 'Move the food to another fridge, adjust the thermostat and recheck; throw food away when it was too warm for too long; call an engineer.',
      verification: 'A manager reviews the temperature logs every week and checks the probe thermometer every month.',
      records: 'Temperature logs with corrective actions.',
    }),
    step('Frozen storage', true, [H('biological', 'Thawing lets bacteria grow')], {
      limit: frozen,
      monitoring: 'Read every freezer on its temperature schedule.',
      corrective: 'Move the food to another freezer; food that thawed is used at once or thrown away; call an engineer.',
      verification: 'A manager reviews the temperature logs every week.',
      records: 'Temperature logs with corrective actions.',
    }),
    step('Dry storage', false, [H('physical', 'Pests and foreign bodies'), H('chemical', 'Cleaning chemicals stored near food')], {
      monitoring: 'Food kept off the floor in closed containers; pest checks in the opening checks.',
      corrective: 'Throw away damaged or contaminated food; call pest control.',
      records: 'Opening checks.',
    }),
    step('Preparation', false, [H('biological', 'Cross contamination between raw and ready to eat food'), H('allergen', 'Allergens carried between dishes')], {
      monitoring: 'Separate boards and utensils; hand washing; prepared food labelled with its use-by.',
      corrective: 'Throw away food that may be contaminated; retrain staff.',
      records: 'Labels and cleaning checks.',
    }),
    step('Cooking', true, [H('biological', 'Bacteria survive undercooking')], {
      monitoring: 'Probe the core temperature of each batch of high risk food.',
      corrective: 'Keep cooking until the limit is reached.',
      verification: 'A manager checks the probe thermometer every month.',
      records: 'Cooking temperatures in the checklists.',
    }),
    step('Cooling', true, [H('biological', 'Spores grow while food cools slowly')], {
      monitoring: 'Probe food being cooled and log the time it reaches the limit.',
      corrective: 'Food that did not cool in time is thrown away.',
      records: 'Cooling logs.',
    }),
    step('Hot holding', true, [H('biological', 'Bacteria grow when hot food cools')], {
      limit: hot,
      monitoring: 'Read every hot hold on its temperature schedule.',
      corrective: 'Reheat to a safe temperature once, or throw the food away.',
      verification: 'A manager reviews the temperature logs every week.',
      records: 'Temperature logs with corrective actions.',
    }),
    step('Reheating', true, [H('biological', 'Bacteria survive when food is not reheated enough')], {
      monitoring: 'Probe the core temperature of reheated food.',
      corrective: 'Keep reheating until the limit is reached; reheat only once.',
      records: 'Checklists.',
    }),
    step('Service', false, [H('allergen', 'A guest is served an allergen they asked to avoid')], {
      monitoring: 'The allergen matrix is checked after every recipe change; allergies are marked on the order and the kitchen ticket.',
      corrective: 'Remake the dish from clean equipment; tell the manager.',
      verification: 'A manager signs the allergen matrix off after menu changes.',
      records: 'Allergen matrix sign-offs.',
    }),
  ];
}

/** Steps from a param, checked. */
function readPoints(raw) {
  const util = u();
  if (!Array.isArray(raw) || raw.length === 0) throw util.fail(400, 'points is a JSON list of steps: [{"step":"Cold storage","ccp":true,"hazards":[{"kind":"biological","text":"..."}],"limit":"...","monitoring":"...","corrective":"...","verification":"...","records":"..."}]', 'invalid_param', { param: 'points' });
  if (raw.length > MAX_STEPS) throw util.fail(400, 'At most ' + MAX_STEPS + ' steps.', 'invalid_param', { param: 'points' });
  const ids = {};
  return raw.map((x, i) => {
    const where = 'points[' + i + ']';
    if (x === null || typeof x !== 'object') throw util.fail(400, where + ' must be an object', 'invalid_param', { param: 'points' });
    util.keysOnly(x, ['id', 'step', 'ccp', 'hazards'].concat(FIELDS), where);
    const step = util.squash(String(x.step || ''));
    if (step === '' || step.length > 120) throw util.fail(400, where + '.step is required (at most 120 characters).', 'invalid_param', { param: 'points' });
    let id = typeof x.id === 'string' && /^[a-z0-9_]{1,40}$/.test(x.id) ? x.id : step.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 40) || 'step';
    while (ids[id]) id = id + '_' + (i + 1);
    ids[id] = true;
    const hz = Array.isArray(x.hazards) ? x.hazards : [];
    if (hz.length > 12) throw util.fail(400, where + ': at most 12 hazards.', 'invalid_param', { param: 'points' });
    const out = {
      id: id,
      step: step,
      ccp: x.ccp === true,
      hazards: hz.map((h, j) => {
        if (h === null || typeof h !== 'object') throw util.fail(400, where + '.hazards[' + j + '] must be {"kind":"biological","text":"..."}', 'invalid_param', { param: 'points' });
        const kind = String(h.kind || '');
        if (HAZARDS.indexOf(kind) < 0) throw util.fail(400, where + '.hazards[' + j + '].kind is one of ' + HAZARDS.join(', '), 'invalid_param', { param: 'points' });
        const text = util.squash(String(h.text || ''));
        if (text === '' || text.length > 300) throw util.fail(400, where + '.hazards[' + j + '].text is required (at most 300 characters).', 'invalid_param', { param: 'points' });
        return { kind: kind, text: text };
      }),
    };
    for (const f of FIELDS) {
      const v = util.squash(String(x[f] === undefined || x[f] === null ? '' : x[f]));
      if (v.length > 1000) throw util.fail(400, where + '.' + f + ' is at most 1000 characters.', 'invalid_param', { param: 'points' });
      out[f] = v;
    }
    return out;
  });
}

/** CCP steps missing what activation needs. */
function gaps(points) {
  const out = [];
  for (const s of points) {
    if (!s.ccp) continue;
    const missing = ['limit', 'monitoring', 'corrective'].filter((f) => String(s[f] || '') === '');
    if (missing.length > 0) out.push({ id: s.id, step: s.step, missing: missing });
  }
  return out;
}

function planView(r) {
  const points = u().jsonOf(r, 'points', []) || [];
  return {
    id: r.id,
    outlet: r.getString('outlet'),
    status: r.getString('status'),
    version: r.getInt('version'),
    points: points,
    basis: u().jsonOf(r, 'basis', {}) || {},
    made_by: r.getString('made_by'),
    made_kind: r.getString('made_kind'),
    activated_by: r.getString('activated_by'),
    activated_at: r.getString('activated_at'),
    retired_at: r.getString('retired_at'),
    note: r.getString('note'),
    created: r.getString('created'),
    updated: r.getString('updated'),
    gaps: gaps(points),
  };
}

function planOf(app, outletId, status) {
  return u().findOne(app, 'haccp_plans', 'outlet = {:o} && status = {:s}', { o: outletId, s: status });
}

/** haccp.get: the active plan and the draft of an outlet, with the ask (or one version by id). */
function getOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const id = util.str(p, 'plan', '');
  if (id !== '') {
    const r = util.byId(app, 'haccp_plans', id);
    if (r === null) throw util.fail(404, 'No such plan.', 'not_found', { param: 'plan' });
    S().seeOutlet(ctx, r.getString('outlet'));
    return { outlet: r.getString('outlet'), plan: planView(r) };
  }
  const o = S().outletOf(ctx, p);
  const a = planOf(app, o.id, 'active');
  const d = planOf(app, o.id, 'draft');
  const row = util.byId(app, 'safety_outlets', o.id);
  return { outlet: o.id, outlet_name: o.getString('name'), active: a !== null ? planView(a) : null, draft: d !== null ? planView(d) : null, ask: row !== null ? L('lib_agent').view(row, JOB) : null, versions: util.count(app, 'SELECT COUNT(*) AS n FROM haccp_plans WHERE outlet = {:o}', { o: o.id }) };
}

function historyOp(ctx, p) {
  const util = u();
  const o = S().outletOf(ctx, p);
  const rows = util.findMany(ctx.app, 'haccp_plans', 'outlet = {:o}', '-version', 100, { o: o.id });
  return { outlet: o.id, plans: rows.map((r) => { const v = planView(r); return { id: v.id, status: v.status, version: v.version, made_by: v.made_by, made_kind: v.made_kind, activated_by: v.activated_by, activated_at: v.activated_at, retired_at: v.retired_at, steps: v.points.length, ccps: v.points.filter((s) => s.ccp).length, created: v.created }; }) };
}

/** haccp.context: what a plan is drafted from (your AI agent reads this first). */
function contextOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const o = S().outletOf(ctx, p);
  const rl = S().rules(app, o.id);
  const settings = S().settingsOf(app, o.id);
  const storage = util.rows(app, "SELECT storage, kind, COUNT(*) AS n FROM stock_items WHERE active = TRUE GROUP BY storage, kind ORDER BY storage", { storage: '', kind: '', n: 0 });
  const recipes = util.rows(app, "SELECT r.kind AS kind, COALESCE(NULLIF(r.name, ''), m.name, s.name, '') AS name, r.status AS status FROM recipes r LEFT JOIN menu_items m ON m.id = r.item LEFT JOIN stock_items s ON s.id = r.stock_item ORDER BY r.kind, name LIMIT 300", { kind: '', name: '', status: '' });
  const points = util.rows(app, 'SELECT ' + Object.keys(S().POINT_SHAPE).join(', ') + ' FROM temp_points WHERE outlet = {:o} AND active = TRUE ORDER BY sort', S().POINT_SHAPE, { o: o.id }).map(S().pointView);
  const lists = util.rows(app, "SELECT name, kind, status FROM checklists WHERE outlet = {:o} AND status != 'archived' ORDER BY sort", { name: '', kind: '', status: '' }, { o: o.id });
  const cats = util.rows(app, "SELECT c.name AS name, COUNT(i.id) AS n FROM menu_categories c LEFT JOIN menu_items i ON i.category = c.id AND i.status = 'live' GROUP BY c.id ORDER BY c.sort", { name: '', n: 0 });
  const a = planOf(app, o.id, 'active');
  const d = planOf(app, o.id, 'draft');
  return {
    outlet: { id: o.id, name: o.getString('name'), country: o.getString('country'), allergen_list: o.getString('allergen_list') },
    unit: settings.unit,
    rules: { verified: rl.verified, temps: rl.temps, labels: rl.labels, notes: rl.notes, sources: rl.sources },
    storage: storage,
    temp_points: points,
    checklists: lists,
    menu_categories: cats,
    recipes: { dishes: recipes.filter((r) => r.kind === 'dish').length, prep: recipes.filter((r) => r.kind === 'prep').map((r) => r.name), base: recipes.filter((r) => r.kind === 'base').map((r) => r.name), dish_names: recipes.filter((r) => r.kind === 'dish').slice(0, 80).map((r) => r.name) },
    active: a !== null ? planView(a) : null,
    draft: d !== null ? planView(d) : null,
    standard: standard(app, o.id),
  };
}

/** haccp.save: the outlet's draft plan (made or replaced). Your AI agent's save answers its ask. */
function saveOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const o = S().outletOf(ctx, p);
  const fromStandard = util.bool(p, 'standard', false);
  let points = null;
  if (fromStandard) points = standard(app, o.id);
  else points = readPoints(util.list(p, 'points'));
  const prev = planOf(app, o.id, 'draft');
  const before = prev !== null ? planView(prev) : null;
  const r = prev !== null ? prev : util.newRecord(app, 'haccp_plans');
  if (prev === null) {
    const top = util.one(app, 'SELECT COALESCE(MAX(version), 0) AS v FROM haccp_plans WHERE outlet = {:o}', { v: 0 }, { o: o.id });
    r.set('outlet', o.id);
    r.set('status', 'draft');
    r.set('version', (top !== null ? top.v : 0) + 1);
  }
  r.set('points', points);
  r.set('made_by', S().who(ctx).name);
  r.set('made_kind', ctx.isAgent ? 'agent' : fromStandard ? 'standard' : 'person');
  r.set('basis', { country: o.getString('country'), rules_verified: S().rules(app, o.id).verified, unit: S().settingsOf(app, o.id).unit });
  const note = util.text(p, 'note', 2000, undefined);
  if (note !== undefined) r.set('note', note);
  app.save(r);
  if (ctx.isAgent) {
    const row = util.byId(app, 'safety_outlets', o.id);
    if (row !== null) L('lib_agent').end(app, row, JOB, 'done', 'Draft plan v' + r.getInt('version') + ' with ' + points.length + ' steps');
  }
  const after = planView(r);
  ctx.auditInfo = { collection: 'haccp_plans', record: r.id, summary: 'Saved the draft HACCP plan v' + after.version + ' of ' + o.getString('name') + ' (' + points.length + ' steps)', before: before !== null ? { steps: before.points.length } : null, after: { steps: points.length, made_kind: after.made_kind }, outlet: o.id };
  return Object.assign(after, { undo: prev === null ? { collection: 'haccp_plans', id: r.id, created: true } : { collection: 'haccp_plans', id: r.id, before: { points: before.points, note: before.note, made_by: before.made_by, made_kind: before.made_kind } } });
}

/** haccp.draft: a person asks your AI agent to draft the plan (one ask per outlet while it is open). */
function draftOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const o = S().outletOf(ctx, p);
  const row = S().ensureRow(app, o.id);
  const r = L('lib_agent').ask(ctx, row, JOB, { note: util.text(p, 'note', 1000, ''), defer: true });
  ctx.auditInfo = { collection: 'safety_outlets', record: o.id, summary: 'Asked your AI agent to draft the HACCP plan of ' + o.getString('name'), outlet: o.id };
  return { asked: r.asked === true, open: r.open === true, ask: L('lib_agent').view(app.findRecordById('safety_outlets', o.id), JOB) };
}

/** haccp.activate: a manager makes the draft the outlet's plan (approval PIN); the old one is retired. */
function activateOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const o = S().outletOf(ctx, p);
  const d = planOf(app, o.id, 'draft');
  if (d === null) throw util.fail(409, 'There is no draft plan to activate.', 'no_draft');
  const missing = gaps(util.jsonOf(d, 'points', []) || []);
  if (missing.length > 0) throw util.fail(409, 'Each critical control point needs a limit, monitoring and a corrective action: ' + missing.map((m) => m.step + ' (' + m.missing.join(', ') + ')').join('; '), 'plan_incomplete', { steps: missing });
  const me = S().who(ctx);
  app.runInTransaction((tx) => {
    const a = util.findOne(tx, 'haccp_plans', "outlet = {:o} && status = 'active'", { o: o.id });
    if (a !== null) {
      a.set('status', 'retired');
      a.set('retired_at', util.nowIso());
      tx.save(a);
    }
    const dd = tx.findRecordById('haccp_plans', d.id);
    dd.set('status', 'active');
    dd.set('activated_by', me.name);
    dd.set('activated_at', util.nowIso());
    tx.save(dd);
  });
  const out = planView(app.findRecordById('haccp_plans', d.id));
  ctx.auditInfo = { collection: 'haccp_plans', record: d.id, summary: 'Activated the HACCP plan v' + out.version + ' of ' + o.getString('name'), before: { status: 'draft' }, after: { status: 'active' }, outlet: o.id };
  return out;
}

function discardOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const o = S().outletOf(ctx, p);
  const d = planOf(app, o.id, 'draft');
  if (d === null) throw util.fail(409, 'There is no draft plan.', 'no_draft');
  const v = d.getInt('version');
  app.delete(d);
  ctx.auditInfo = { collection: 'haccp_plans', record: d.id, summary: 'Discarded the draft HACCP plan v' + v + ' of ' + o.getString('name'), outlet: o.id };
  return { discarded: true };
}

module.exports = { JOB: JOB, standard: standard, readPoints: readPoints, gaps: gaps, getOp: getOp, historyOp: historyOp, contextOp: contextOp, saveOp: saveOp, draftOp: draftOp, activateOp: activateOp, discardOp: discardOp };
