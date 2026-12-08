/// <reference path="../pb_data/types.d.ts" />
/**
 * Ctrl K search across what modules register (BUILD_SPEC 2.1). Each module
 * ships pb_hooks/search_<module>.js, plain data:
 *
 *   module.exports = [{
 *     kind: 'item',                       // what the screens group by
 *     collection: 'menu_items',
 *     fields: ['name', 'kitchen_name', 'plu'],   // searched with LIKE
 *     label: 'name',                      // shown
 *     sub: 'plu',                         // optional second line
 *     to: '#/menu/items/{id}',            // the route; {id} is the record id
 *     perm: 'menu:view',                  // optional: who may see these
 *     outlet: 'outlet',                   // optional: field scoping rows to the caller's outlets
 *     filter: "status != 'archived'",     // optional SQL condition (code, never user input)
 *     device: true,                       // optional: paired devices may search it too
 *   }];
 *
 * search.query answers [{ kind, id, label, sub, to }].
 */

const KEY = 'ro_search_v1';
const FIELD = /^[a-z_][a-z0-9_]*$/;

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}

function load() {
  const out = [];
  const names = [];
  for (const f of $os.readDir(__hooks)) {
    const n = f.name();
    if (/^search_[a-z0-9_]+\.js$/.test(n)) names.push(n.slice(0, -3));
  }
  names.sort();
  for (const n of names) {
    const list = require(`${__hooks}/${n}.js`);
    for (const p of Array.isArray(list) ? list : []) {
      const fields = Array.isArray(p.fields) ? p.fields.filter((x) => FIELD.test(x)) : [];
      if (!p || typeof p.kind !== 'string' || !FIELD.test(String(p.collection || '')) || fields.length === 0 || !FIELD.test(String(p.label || ''))) {
        console.error('[ro] ' + n + '.js: a search provider needs kind, collection, fields and label');
        continue;
      }
      out.push({ module: n.slice(7), kind: p.kind, collection: p.collection, fields: fields, label: p.label, sub: FIELD.test(String(p.sub || '')) ? p.sub : '', to: String(p.to || ''), perm: String(p.perm || ''), outlet: FIELD.test(String(p.outlet || '')) ? p.outlet : '', filter: String(p.filter || ''), device: p.device === true });
    }
  }
  return out;
}

function providers() {
  return L('lib_util').shared(KEY, load);
}

function warm(app) {
  L('lib_util').sharedReset(app, KEY);
  return providers().length;
}

function allowed(ctx, perm) {
  if (perm === '' || ctx.isAgent) return true;
  const auth = L('lib_auth');
  return perm.split('|').some((alt) => {
    if (alt === 'signed') return true;
    const p = alt === 'admin' ? 'admin:full' : alt;
    const parts = p.split(':');
    return auth.can(ctx, parts[0], parts[1] || 'view');
  });
}

function query(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const q = u.squash(u.str(p, 'q', ''));
  if (q.length < 2) return [];
  const per = u.int(p, 'limit', 6, 1, 20);
  const like = u.like(q);
  const sc = L('lib_auth').scope(ctx);
  const out = [];
  for (const pr of providers()) {
    if (ctx.device !== null && !pr.device) continue;
    if (!allowed(ctx, pr.perm)) continue;
    const bind = { q: like };
    const where = ['(' + pr.fields.map((f) => '[[' + f + "]] LIKE {:q} ESCAPE '\\'").join(' OR ') + ')'];
    if (pr.filter !== '') where.push('(' + pr.filter + ')');
    if (pr.outlet !== '' && sc.length > 0) where.push('([[' + pr.outlet + "]] = '' OR [[" + pr.outlet + ']] IN (' + sc.map((x, i) => ((bind['s' + i] = x), '{:s' + i + '}')).join(',') + '))');
    const sql = 'SELECT id, [[' + pr.label + ']] AS label' + (pr.sub !== '' ? ', [[' + pr.sub + ']] AS sub' : ", '' AS sub") + ' FROM ' + pr.collection + ' WHERE ' + where.join(' AND ') + ' ORDER BY [[' + pr.label + ']] COLLATE NOCASE LIMIT ' + per;
    for (const r of u.rows(app, sql, { id: '', label: '', sub: '' }, bind)) out.push({ kind: pr.kind, id: r.id, label: r.label, sub: r.sub, to: pr.to.split('{id}').join(r.id) });
  }
  return out;
}

module.exports = { warm: warm, providers: providers, query: query };
