/// <reference path="../pb_data/types.d.ts" />
/**
 * Templates: reusable starting points for issues (blocks, subject, preview
 * text and design overrides). The seven starters are ordinary templates
 * marked built-in; templates.restore brings back any that were deleted.
 */

function U() {
  return require(`${__hooks}/lib_util.js`);
}

function B() {
  return require(`${__hooks}/lib_blocks.js`);
}

function shape(app, rec, full) {
  const u = U();
  const blocks = B().normalize(u.getJson(rec, 'blocks') || []).blocks;
  const out = {
    id: rec.id,
    name: rec.getString('name'),
    about: rec.getString('about'),
    subject: rec.getString('subject'),
    preheader: rec.getString('preheader'),
    builtin: rec.getBool('builtin'),
    uses: rec.getInt('uses'),
    blocks_count: blocks.length,
    updated: u.iso(rec.getString('updated')),
  };
  if (full) {
    out.blocks = blocks;
    out.design = u.getJson(rec, 'design') || {};
  } else {
    // A short outline for the template picker's thumbnail.
    out.outline = blocks.slice(0, 8).map((b) => ({ type: b.type, text: b.type === 'heading' ? b.text : b.type === 'button' ? b.label : '' }));
  }
  return out;
}

function list(app, p) {
  const u = U();
  const rows = app.findRecordsByFilter('templates', "id != ''", '-uses,-updated', u.int(p, 'limit', 200, 1, 500), u.int(p, 'offset', 0, 0, 100000));
  return { templates: rows.map((r) => shape(app, r, false)), total: u.count(app, 'SELECT COUNT(*) AS n FROM templates') };
}

function must(app, p) {
  const u = U();
  return u.must(app, 'templates', u.req(p, 'template', '{id}'), 'template');
}

function get(app, p) {
  return { template: shape(app, must(app, p), true) };
}

function apply(app, rec, p, isNew) {
  const u = U();
  if (u.has(p, 'name') || isNew) rec.set('name', (u.str(p, 'name', '') || 'Untitled template').slice(0, 200));
  if (u.has(p, 'about')) rec.set('about', u.str(p, 'about', '').slice(0, 200));
  if (u.has(p, 'subject')) rec.set('subject', u.str(p, 'subject', '').slice(0, 300));
  if (u.has(p, 'preheader')) rec.set('preheader', u.str(p, 'preheader', '').slice(0, 300));
  if (u.has(p, 'blocks')) {
    const n = B().normalize(u.list(p, 'blocks', '[{"type":"heading","text":"Hello"}]'));
    if (n.problems.length) throw u.fail(400, n.problems.join('; '));
    rec.set('blocks', n.blocks);
  }
  if (u.has(p, 'design')) {
    const prev = u.getJson(rec, 'design') || {};
    const next = u.obj(p, 'design', '{"font":"serif"}') || {};
    const merged = Object.assign({}, prev, next);
    for (const k of Object.keys(next)) if (next[k] === '' || next[k] === null) delete merged[k];
    rec.set('design', merged);
  }
}

/** A new template: blank, or saved from an issue (from_issue). */
function create(app, e, p) {
  const u = U();
  const rec = new Record(app.findCollectionByNameOrId('templates'));
  const from = u.str(p, 'from_issue', '');
  if (from) {
    const i = u.must(app, 'issues', from, 'issue');
    rec.set('subject', i.getString('subject'));
    rec.set('preheader', i.getString('preheader'));
    rec.set('blocks', B().normalize(u.getJson(i, 'blocks') || []).blocks);
    rec.set('design', u.getJson(i, 'design') || {});
    if (!u.has(p, 'name')) p.name = (i.getString('subject') || 'Issue') + ' template';
  } else {
    rec.set('blocks', [
      { id: u.newId().slice(0, 10), type: 'heading', text: 'Hello {first_name|there}', level: 1 },
      { id: u.newId().slice(0, 10), type: 'text', html: '', size: 'normal' },
    ]);
    rec.set('design', {});
  }
  rec.set('builtin', false);
  rec.set('uses', 0);
  apply(app, rec, p, true);
  app.save(rec);
  return { template: shape(app, rec, true) };
}

function update(app, e, p) {
  const u = U();
  const rec = must(app, p);
  const base = u.str(p, 'base_updated', '');
  if (base && u.ms(base) && Math.abs(u.ms(base) - u.ms(rec.getString('updated'))) > 1) {
    throw u.fail(409, 'This template changed while you were editing it.', { template: shape(app, rec, true), conflict: true });
  }
  apply(app, rec, p, false);
  app.save(rec);
  return { template: shape(app, rec, true) };
}

function duplicate(app, e, p) {
  const u = U();
  const src = must(app, p);
  const rec = new Record(app.findCollectionByNameOrId('templates'));
  rec.set('name', (u.str(p, 'name', '') || src.getString('name') + ' (copy)').slice(0, 200));
  rec.set('about', src.getString('about'));
  rec.set('subject', src.getString('subject'));
  rec.set('preheader', src.getString('preheader'));
  rec.set('blocks', B().normalize(u.getJson(src, 'blocks') || []).blocks);
  rec.set('design', u.getJson(src, 'design') || {});
  rec.set('builtin', false);
  rec.set('uses', 0);
  app.save(rec);
  return { template: shape(app, rec, true) };
}

function remove(app, e, p) {
  const rec = must(app, p);
  app.delete(rec);
  return { ok: true };
}

/** Bring back the starter templates that were deleted (by key). */
function restore(app) {
  const u = U();
  const S = require(`${__hooks}/lib_starters.js`).STARTERS;
  let added = 0;
  for (const s of S) {
    if (u.findOne(app, 'templates', 'key = {:k}', { k: s.key })) continue;
    const r = new Record(app.findCollectionByNameOrId('templates'));
    r.set('name', s.name);
    r.set('key', s.key);
    r.set('about', s.about);
    r.set('subject', s.subject);
    r.set('preheader', s.preheader);
    r.set('blocks', B().normalize(s.blocks).blocks);
    r.set('design', s.design || {});
    r.set('builtin', true);
    r.set('uses', 0);
    app.save(r);
    added += 1;
  }
  return { restored: added };
}

/** The template as an email (for thumbnails and a look before using it). */
function preview(app, p) {
  const rec = must(app, p);
  const Send = require(`${__hooks}/lib_send.js`);
  const ctx = Send.context(app, rec, { mode: 'app', preview: true });
  const r = Send.renderFor(app, ctx, null, 'preview');
  return { subject: r.subject, html: r.html };
}

module.exports = { shape: shape, list: list, get: get, preview: preview, create: create, update: update, duplicate: duplicate, remove: remove, restore: restore, must: must };
