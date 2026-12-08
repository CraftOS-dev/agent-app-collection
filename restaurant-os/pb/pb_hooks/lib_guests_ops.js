/// <reference path="../pb_data/types.d.ts" />
/**
 * Guest operations (cat_guests_core.js): the list with segments, a profile,
 * edits (proposed when your AI agent asks, except notes and tags, which it
 * writes and Activity can put back), attaching a guest to a check, merge
 * (proposed for your AI agent), export and delete with purge (people only).
 */

const SEGMENTS = ['all', 'regulars', 'first_timers', 'lapsed', 'vip', 'birthdays', 'unhappy', 'allergy'];

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}
function G() {
  return L('lib_guests');
}

function segmentSql(seg) {
  if (seg === 'regulars') return 'visits >= ' + G().REGULAR_AT;
  if (seg === 'first_timers') return 'visits = 1';
  if (seg === 'lapsed') return "auto_tags LIKE '%\"lapsed\"%'";
  if (seg === 'vip') return 'vip = TRUE';
  if (seg === 'birthdays') return "auto_tags LIKE '%\"birthday_soon\"%'";
  if (seg === 'unhappy') return "auto_tags LIKE '%\"unhappy\"%'";
  if (seg === 'allergy') return "auto_tags LIKE '%\"allergy\"%'";
  return '1=1';
}

/** guests.list: guests (search a name, phone or email), a segment and a staff tag, with the segment counts. */
function listOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const where = ['deleted = FALSE', "merged_into = ''"];
  const bind = {};
  const q = util.squash(util.str(p, 'q', ''));
  if (q !== '') {
    const digits = q.replace(/[^0-9]/g, '');
    const ors = ["name_key LIKE {:q} ESCAPE '\\'", "email LIKE {:q} ESCAPE '\\'"];
    bind.q = util.like(q.toLowerCase());
    if (digits.length >= 3) {
      ors.push("phone LIKE {:d} ESCAPE '\\'");
      bind.d = '%' + digits + '%';
    }
    where.push('(' + ors.join(' OR ') + ')');
  }
  const tag = util.str(p, 'tag', '');
  if (tag !== '') {
    where.push("tags LIKE {:t} ESCAPE '\\'");
    bind.t = '%"' + tag.replace(/[\\%_]/g, (c) => '\\' + c) + '"%';
  }
  const o = util.str(p, 'outlet', '');
  if (o !== '') {
    where.push('outlets LIKE {:o}');
    bind.o = '%"' + L('lib_outlets').ref(app, o).id + '"%';
  }
  const base = where.join(' AND ');
  const seg = util.oneOf(p, 'segment', SEGMENTS, 'all');
  const sort = util.oneOf(p, 'sort', ['recent', 'visits', 'spend', 'name'], 'recent');
  const order = sort === 'visits' ? 'visits DESC, last_visit DESC' : sort === 'spend' ? 'spend_minor DESC' : sort === 'name' ? 'name_key' : 'last_visit DESC, created DESC';
  const pg = util.page(p, 60, 500);
  const ids = util.rows(app, 'SELECT id FROM guests WHERE ' + base + ' AND ' + segmentSql(seg) + ' ORDER BY ' + order + ' LIMIT ' + pg.limit + ' OFFSET ' + pg.offset, { id: '' }, bind);
  const cnt = {};
  const sel = SEGMENTS.map((s) => 'CAST(COALESCE(SUM(CASE WHEN ' + segmentSql(s) + ' THEN 1 ELSE 0 END), 0) AS INTEGER) AS seg_' + s).join(', ');
  const shape = {};
  for (const s of SEGMENTS) shape['seg_' + s] = 0;
  const c = util.one(app, 'SELECT ' + sel + ' FROM guests WHERE ' + base, shape, bind);
  for (const s of SEGMENTS) cnt[s] = c['seg_' + s];
  const tags = {};
  for (const r of util.rows(app, "SELECT tags FROM guests WHERE deleted = FALSE AND merged_into = '' AND tags != '[]' AND tags != '' LIMIT 3000", { tags: '' })) {
    let list = [];
    try {
      list = JSON.parse(r.tags) || [];
    } catch {
      list = [];
    }
    for (const t of list) tags[t] = (tags[t] || 0) + 1;
  }
  return {
    guests: ids.map((r) => G().view(app.findRecordById('guests', r.id))),
    total: cnt[seg],
    segments: cnt,
    tags: Object.keys(tags)
      .sort((a, b) => tags[b] - tags[a])
      .slice(0, 30)
      .map((t) => ({ tag: t, count: tags[t] })),
  };
}

/** guests.find (contract): guests by phone, email or name, for the register's guest picker. */
function findOp(ctx, p) {
  const util = u();
  const outlet = L('lib_outlets').pick(ctx, util.str(p, 'outlet', ''));
  const q = util.str(p, 'q', '');
  const query = { phone: util.str(p, 'phone', ''), email: util.str(p, 'email', ''), name: util.str(p, 'name', ''), outlet: outlet ? outlet.id : '' };
  if (q !== '') {
    if (q.indexOf('@') >= 0) query.email = q;
    else if (q.replace(/[^0-9]/g, '').length >= 6) query.phone = q;
    else query.name = q;
  }
  return { guests: G().find(ctx.app, query) };
}

function visitView(app, v, names) {
  const util = u();
  const oid = v.getString('outlet');
  if (names[oid] === undefined) {
    const o = util.byId(app, 'outlets', oid);
    names[oid] = o ? o.getString('name') : '';
  }
  return {
    id: v.id,
    day: v.getString('day'),
    outlet: oid,
    outlet_name: names[oid],
    covers: v.getInt('covers'),
    spend_minor: v.getInt('spend_minor') - v.getInt('refund_minor'),
    currency: v.getString('currency'),
    items: util.jsonOf(v, 'items', []) || [],
    mode: v.getString('mode'),
    table_label: v.getString('table_label'),
    staff_name: v.getString('staff_name'),
    check: v.getString('check'),
    sale: v.getString('sale'),
    booking: v.getString('booking'),
  };
}

/** guests.get: the whole profile: visits and spend by month, last visits, favourite items, consent with its history, loyalty, feedback. */
function getOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const g = G().ref(app, util.req(p, 'guest'));
  const names = {};
  const visits = util.findMany(app, 'guest_visits', 'guest = {:g}', '-day,-created', 20, { g: g.id }).map((v) => visitView(app, v, names));
  const today = util.today(app);
  const start = util.addMonths(today.slice(0, 8) + '01', -11);
  const months = [];
  for (let i = 0; i < 12; i++) months.push({ month: util.addMonths(start, i).slice(0, 7), visits: 0, spend_minor: 0 });
  for (const r of util.rows(app, "SELECT substr(day, 1, 7) AS m, COUNT(*) AS n, CAST(COALESCE(SUM(CASE WHEN currency = {:c} THEN spend_minor - refund_minor ELSE 0 END), 0) AS INTEGER) AS s FROM guest_visits WHERE guest = {:g} AND day >= {:st} GROUP BY m", { m: '', n: 0, s: 0 }, { g: g.id, st: start, c: g.getString('currency') })) {
    const x = months.filter((mm) => mm.month === r.m)[0];
    if (x) {
      x.visits = r.n;
      x.spend_minor = r.s;
    }
  }
  const fav = {};
  for (const r of util.rows(app, 'SELECT items FROM guest_visits WHERE guest = {:g} ORDER BY day DESC LIMIT 200', { items: '' }, { g: g.id })) {
    let list = [];
    try {
      list = JSON.parse(r.items) || [];
    } catch {
      list = [];
    }
    for (const it of list) {
      const k = it.item || it.name;
      if (fav[k] === undefined) fav[k] = { item: it.item || '', name: it.name, qty: 0, visits: 0 };
      fav[k].qty += Number(it.qty || 0);
      fav[k].visits++;
    }
  }
  const favourites = Object.keys(fav)
    .map((k) => fav[k])
    .sort((a, b) => b.visits - a.visits || b.qty - a.qty)
    .slice(0, 8);
  const feedback = util.findMany(app, 'feedback', "guest = {:g} && answered_at != ''", '-answered_at', 10, { g: g.id }).map((f) => ({ id: f.id, day: f.getString('day'), score: f.getInt('score'), comment: f.getString('comment'), recovery_status: f.getString('recovery_status') }));
  const messages = util.findMany(app, 'messages', 'guest = {:g}', '-created', 10, { g: g.id }).map((m) => ({ id: m.id, channel: m.getString('channel'), purpose: m.getString('purpose'), status: m.getString('status'), error: m.getString('error'), body: m.getString('body'), created: m.getString('created'), journey: m.getString('journey'), campaign: m.getString('campaign') }));
  return {
    guest: G().full(g),
    visits: visits,
    months: months,
    favourites: favourites,
    consent: { current: G().consentView(g), history: L('lib_guests_consent').history(app, g.id, 100) },
    loyalty: L('lib_loyalty').balance(app, g),
    moves: util.findMany(app, 'loyalty_moves', 'guest = {:g}', '-at,-created', 20, { g: g.id }).map(L('lib_loyalty').moveView),
    feedback: feedback,
    messages: messages,
  };
}

/** guests.visits: a guest's visits, newest first (paged). */
function visitsOp(ctx, p) {
  const util = u();
  const g = G().ref(ctx.app, util.req(p, 'guest'), { deleted: true });
  const pg = util.page(p, 50, 500);
  const names = {};
  return { visits: util.findMany(ctx.app, 'guest_visits', 'guest = {:g}', '-day,-created', pg.limit + pg.offset, { g: g.id }).slice(pg.offset).map((v) => visitView(ctx.app, v, names)) };
}

/** guests.upsert (contract): find by phone or email and fill in, or add the guest. */
function upsertOp(ctx, p) {
  const util = u();
  const outlet = L('lib_outlets').pick(ctx, util.str(p, 'outlet', ''));
  const r = G().upsertRec(ctx, { name: util.text(p, 'name', 160, ''), phone: util.str(p, 'phone', ''), email: util.str(p, 'email', ''), outlet: outlet ? outlet.id : '', source: util.text(p, 'source', 40, '') });
  L('lib_audit').note(ctx, { collection: 'guests', record: r.rec.id, summary: (r.created ? 'Added the guest ' : 'Found the guest ') + r.rec.getString('name') });
  return { guest: G().view(r.rec), created: r.created };
}

function readAllergies(ctx, p) {
  const util = u();
  const raw = util.obj(p, 'allergies') || {};
  util.keysOnly(raw, ['codes', 'note'], 'allergies');
  const codes = Array.isArray(raw.codes) ? raw.codes.map((c) => util.clip(String(c).trim().toLowerCase(), 30)).filter((c) => c !== '') : [];
  return { codes: codes.filter((c, i) => codes.indexOf(c) === i).slice(0, 30), note: util.clip(util.squash(raw.note || ''), 300) };
}

/** Another live guest already has this phone or email: refuse and name them (merge instead). */
function taken(app, g, field, value) {
  const util = u();
  if (value === '') return;
  const other = util.findOne(app, 'guests', field + ' = {:v} && id != {:id} && deleted = false && merged_into = ""', { v: value, id: g.id });
  if (other !== null) throw util.fail(409, other.getString('name') + ' already has this ' + (field === 'phone' ? 'phone number' : 'email') + '. Merge the two guests instead.', 'duplicate_guest', { guest: other.id, name: other.getString('name') });
}

/** guests.update: change a guest's details (name, phone, email, occasions, language, allergies, diets, VIP); proposed when your AI agent asks. */
function updateOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const g = G().ref(app, util.req(p, 'guest'));
  const country = G().countryOf(app, g.getString('last_outlet'));
  if (util.has(p, 'name')) {
    const n = util.clip(util.squash(util.str(p, 'name', '')), 160);
    if (n === '') throw util.fail(400, 'A guest needs a name.', 'missing_param', { param: 'name' });
    g.set('name', n);
    g.set('name_key', G().nameKey(n));
  }
  if (util.has(p, 'phone')) {
    const raw = util.str(p, 'phone', '');
    const ph = G().normPhone(raw, country);
    if (raw !== '' && ph === '') throw util.fail(400, 'That phone number does not look right. Write it with the country code, e.g. +60 12 345 6789.', 'invalid_param', { param: 'phone' });
    taken(app, g, 'phone', ph);
    g.set('phone', ph);
  }
  if (util.has(p, 'email')) {
    const raw = util.str(p, 'email', '');
    const em = G().normEmail(raw);
    if (raw !== '' && em === '') throw util.fail(400, 'That is not an email address.', 'invalid_param', { param: 'email' });
    taken(app, g, 'email', em);
    g.set('email', em);
  }
  if (util.has(p, 'birthday')) g.set('birthday', G().occasion(p, 'birthday'));
  if (util.has(p, 'anniversary')) g.set('anniversary', G().occasion(p, 'anniversary'));
  if (util.has(p, 'language')) g.set('language', util.text(p, 'language', 12, ''));
  if (util.has(p, 'allergies')) g.set('allergies', readAllergies(ctx, p));
  if (util.has(p, 'diets')) g.set('diets', (util.list(p, 'diets') || []).map((d) => util.clip(String(d).trim().toLowerCase(), 30)).filter((d) => d !== '').slice(0, 20));
  if (util.has(p, 'vip')) g.set('vip', util.bool(p, 'vip', false));
  app.save(g);
  G().retag(app, g);
  L('lib_audit').note(ctx, { collection: 'guests', record: g.id, summary: 'Changed the guest ' + g.getString('name') });
  return { guest: G().full(app.findRecordById('guests', g.id)) };
}

/** guests.note: the guest's notes (replace them, or add a line with append true). */
function noteOp(ctx, p) {
  const util = u();
  const g = G().ref(ctx.app, util.req(p, 'guest'));
  const before = g.getString('notes');
  const text = util.text(p, 'text', 4000, '');
  let next = text;
  if (util.bool(p, 'append', false)) {
    if (util.squash(text) === '') throw util.fail(400, 'Write the note.', 'missing_param', { param: 'text' });
    next = (before !== '' ? before + '\n' : '') + util.today(ctx.app) + ' ' + util.squash(text);
  }
  if (next.length > 4000) next = next.slice(next.length - 4000);
  g.set('notes', next);
  ctx.app.save(g);
  L('lib_audit').note(ctx, { collection: 'guests', record: g.id, summary: 'Notes of ' + g.getString('name'), before: { notes: before }, after: { notes: next } });
  return { guest: G().view(g), notes: next, before: before };
}

function undoNote(ctx, x) {
  const util = u();
  const g = util.byId(ctx.app, 'guests', String((x.params || {}).guest || ''));
  if (g === null || !x.result || g.getString('notes') !== x.result.notes) throw util.fail(409, 'The notes changed since; left as they are.', 'conflict');
  g.set('notes', x.result.before || '');
  ctx.app.save(g);
  return { ok: true };
}

function tagList(p, name) {
  const util = u();
  if (!util.has(p, name)) return [];
  const v = p[name];
  const raw = Array.isArray(v) ? v : String(v).trim().charAt(0) === '[' ? util.list(p, name) : String(v).split(',');
  return raw.map((t) => util.clip(util.squash(t).toLowerCase(), 40)).filter((t) => t !== '');
}

/** guests.tag: add or remove staff tags (free words such as regular-table-4, wine-lover). */
function tagOp(ctx, p) {
  const util = u();
  const g = G().ref(ctx.app, util.req(p, 'guest'));
  const add = tagList(p, 'add');
  const remove = tagList(p, 'remove');
  if (add.length === 0 && remove.length === 0) throw util.fail(400, 'Give tags to add or remove.', 'missing_param', { param: 'add' });
  const before = util.jsonOf(g, 'tags', []) || [];
  let tags = before.filter((t) => remove.indexOf(t) < 0);
  const added = [];
  for (const t of add)
    if (tags.indexOf(t) < 0) {
      tags.push(t);
      added.push(t);
    }
  const removed = before.filter((t) => remove.indexOf(t) >= 0);
  tags = tags.slice(0, 40);
  g.set('tags', tags);
  ctx.app.save(g);
  L('lib_audit').note(ctx, { collection: 'guests', record: g.id, summary: 'Tags of ' + g.getString('name') + (added.length > 0 ? ' +' + added.join(', +') : '') + (removed.length > 0 ? ' -' + removed.join(', -') : '') });
  return { guest: G().view(g), added: added, removed: removed };
}

function undoTag(ctx, x) {
  const util = u();
  const g = util.byId(ctx.app, 'guests', String((x.params || {}).guest || ''));
  if (g === null || !x.result) throw util.fail(409, 'Nothing to put back.', 'conflict');
  let tags = (util.jsonOf(g, 'tags', []) || []).filter((t) => (x.result.added || []).indexOf(t) < 0);
  for (const t of x.result.removed || []) if (tags.indexOf(t) < 0) tags.push(t);
  g.set('tags', tags);
  ctx.app.save(g);
  return { ok: true };
}

/** guests.attach: put a guest on a check (or take them off with guest ''); a paid check gets its visit now. */
function attachOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const check = L('lib_checks').seen(ctx, util.req(p, 'check'));
  const gid = util.str(p, 'guest', '');
  const g = gid !== '' ? G().ref(app, gid) : null;
  if (ctx.isAgent && !check.getBool('agent_draft')) throw util.fail(403, 'Your AI agent attaches guests only to the checks it drafted. ' + L('lib_auth').handOff(ctx.op), 'agent_not_permitted');
  const status = check.getString('status');
  if (status === 'void' || status === 'merged') throw util.fail(409, 'This check is ' + status + '.', 'check_closed');
  const before = check.getString('guest');
  if (status === 'open') {
    // An open check: the guest's allergies become the whole check's mark (the kitchen sees them in red).
    app.runInTransaction((tx) => {
      const rec = tx.findRecordById('checks', check.id);
      const changed = L('lib_checks').putGuest(tx, rec, g !== null ? g.id : '');
      L('lib_checks').commit(tx, rec);
      L('lib_checks').allergyEvent(L('lib_auth').withApp(ctx, tx), rec, changed);
    });
  } else {
    check.set('guest', g !== null ? g.id : '');
    app.save(check);
  }
  if (status === 'paid' && check.getString('sale') !== '') {
    const sale = util.byId(app, 'sales', check.getString('sale'));
    if (sale !== null) {
      if (g !== null) G().onCheckClosed(app, L('lib_checks').summary(check), L('lib_sales').view(app, sale));
      else {
        const v = util.findOne(app, 'guest_visits', 'check = {:c}', { c: check.id });
        if (v !== null) {
          app.delete(v);
          G().recompute(app, before);
        }
      }
    }
  }
  L('lib_audit').note(ctx, { collection: 'checks', record: check.id, outlet: check.getString('outlet'), summary: g !== null ? 'Guest ' + g.getString('name') + ' on check ' + check.getInt('number') : 'Guest taken off check ' + check.getInt('number') });
  return { check: check.id, guest: g !== null ? G().view(app.findRecordById('guests', g.id)) : null, check_view: L('lib_checks').view(app, app.findRecordById('checks', check.id)) };
}

/* -------------------------------------------------------------- merge */

function mergeRefs(ctx, p) {
  const util = u();
  const keep = G().ref(ctx.app, util.req(p, 'keep'));
  const other = G().ref(ctx.app, util.req(p, 'merge'), { follow: false });
  if (keep.id === other.id) throw util.fail(400, 'Choose two different guests.', 'invalid_param', { param: 'merge' });
  if (other.getString('merged_into') !== '') throw util.fail(409, other.getString('name') + ' was already merged.', 'conflict');
  return { keep: keep, other: other };
}

/** Guard for automatic merges: the two share a phone or an email. */
function mergeGuard(ctx, p) {
  try {
    const r = mergeRefs(ctx, p);
    const same = (r.keep.getString('phone') !== '' && r.keep.getString('phone') === r.other.getString('phone')) || (r.keep.getString('email') !== '' && r.keep.getString('email') === r.other.getString('email'));
    return same ? { ok: true, reasons: [] } : { ok: false, reasons: ['the two guests share no phone or email'] };
  } catch (err) {
    return { ok: false, reasons: [String((err && err.message) || err)] };
  }
}

function mergePreview(ctx, p) {
  const r = mergeRefs(ctx, p);
  const k = r.keep;
  const o = r.other;
  const pick = (f) => (k.getString(f) !== '' ? k.getString(f) : o.getString(f));
  return {
    label: 'Merge ' + o.getString('name') + ' into ' + k.getString('name'),
    target: 'guests:' + k.id,
    fields: [
      { name: 'name', before: k.getString('name'), after: k.getString('name') },
      { name: 'phone', before: k.getString('phone'), after: pick('phone') },
      { name: 'email', before: k.getString('email'), after: pick('email') },
      { name: 'visits', before: k.getInt('visits'), after: k.getInt('visits') + o.getInt('visits') },
      { name: 'merged', before: '', after: o.getString('name') + ' (' + o.getInt('visits') + ' visits)' },
    ],
    notes: [],
    risk: 'medium',
  };
}

/**
 * guests.merge: two profiles of one person become one. The kept guest takes
 * the visits, the consent ledger, points, feedback, messages, checks and
 * leads; empty details are filled, the other phone and email become aliases.
 */
function mergeOp(ctx, p) {
  const util = u();
  let out = null;
  ctx.app.runInTransaction((tx) => {
    const c = Object.assign({}, ctx, { app: tx });
    const r = mergeRefs(c, p);
    const k = r.keep;
    const o = r.other;
    const move = (collection, field) => util.exec(tx, 'UPDATE ' + collection + ' SET [[' + field + ']] = {:k} WHERE [[' + field + ']] = {:o}', { k: k.id, o: o.id });
    for (const x of [['guest_visits', 'guest'], ['guest_consents', 'guest'], ['loyalty_moves', 'guest'], ['feedback', 'guest'], ['messages', 'guest'], ['reviews', 'guest'], ['checks', 'guest'], ['catering_leads', 'guest']]) move(x[0], x[1]);
    if (tx.hasTable('bookings')) move('bookings', 'guest');
    const aliases = util.jsonOf(k, 'aliases', []) || [];
    for (const f of ['phone', 'email']) {
      const v = o.getString(f);
      if (v === '') continue;
      if (k.getString(f) === '') k.set(f, v);
      else if (k.getString(f) !== v && aliases.indexOf(v) < 0) aliases.push(v);
    }
    for (const a of util.jsonOf(o, 'aliases', []) || []) if (aliases.indexOf(a) < 0) aliases.push(a);
    if (o.getString('name') !== '' && o.getString('name') !== k.getString('name') && aliases.indexOf(o.getString('name')) < 0) aliases.push(o.getString('name'));
    k.set('aliases', aliases.slice(-40));
    for (const f of ['birthday', 'anniversary', 'language']) if (k.getString(f) === '') k.set(f, o.getString(f));
    if (o.getBool('vip')) k.set('vip', true);
    const tags = util.jsonOf(k, 'tags', []) || [];
    for (const t of util.jsonOf(o, 'tags', []) || []) if (tags.indexOf(t) < 0) tags.push(t);
    k.set('tags', tags);
    const ka = util.jsonOf(k, 'allergies', {}) || {};
    const oa = util.jsonOf(o, 'allergies', {}) || {};
    const codes = (ka.codes || []).slice();
    for (const x of oa.codes || []) if (codes.indexOf(x) < 0) codes.push(x);
    k.set('allergies', { codes: codes, note: [ka.note || '', oa.note || ''].filter((x) => x !== '').join('; ').slice(0, 300) });
    const diets = util.jsonOf(k, 'diets', []) || [];
    for (const x of util.jsonOf(o, 'diets', []) || []) if (diets.indexOf(x) < 0) diets.push(x);
    k.set('diets', diets);
    if (o.getString('notes') !== '') k.set('notes', (k.getString('notes') + '\n' + o.getString('notes')).trim().slice(-4000));
    const offers = (util.jsonOf(k, 'offers', []) || []).concat(util.jsonOf(o, 'offers', []) || []);
    k.set('offers', offers.slice(-30));
    tx.save(k);
    o.set('merged_into', k.id);
    o.set('phone', '');
    o.set('email', '');
    o.set('offers', []);
    o.set('unsub_token', '');
    tx.save(o);
    L('lib_guests_consent').rebuild(tx, tx.findRecordById('guests', k.id));
    G().recompute(tx, k.id);
    L('lib_loyalty').refresh(tx, k.id);
    out = { guest: G().full(tx.findRecordById('guests', k.id)), merged: o.id };
    for (const n of ['guest_visits', 'guest_consents', 'loyalty_moves', 'feedback', 'messages', 'reviews', 'checks', 'catering_leads']) L('lib_bus').touch(n);
    L('lib_audit').note(ctx, { collection: 'guests', record: k.id, summary: 'Merged ' + o.getString('name') + ' into ' + k.getString('name') });
  });
  return out;
}

/* ---------------------------------------------------- delete and export */

/**
 * guests.delete: erase a guest's personal details (name, phone, email,
 * occasions, notes, allergies, tags, comments, message addresses and
 * texts). Visits, points and the consent ledger stay, without a person.
 */
function deleteOp(ctx, p) {
  const util = u();
  let name = '';
  ctx.app.runInTransaction((tx) => {
    const g = G().ref(tx, util.req(p, 'guest'));
    name = g.getString('name');
    for (const f of ['phone', 'email', 'birthday', 'anniversary', 'language', 'notes', 'unsub_token']) g.set(f, '');
    g.set('name', 'Deleted guest');
    g.set('name_key', '');
    for (const f of ['tags', 'auto_tags', 'diets', 'aliases', 'offers']) g.set(f, []);
    g.set('allergies', { codes: [], note: '' });
    g.set('vip', false);
    g.set('deleted', true);
    g.set('deleted_at', util.nowIso());
    tx.save(g);
    util.exec(tx, "UPDATE messages SET [[to]] = '', body = '', subject = '' WHERE guest = {:g}", { g: g.id });
    util.exec(tx, "UPDATE messages SET status = 'blocked', error = 'guest_deleted' WHERE guest = {:g} AND status = 'queued'", { g: g.id });
    util.exec(tx, "UPDATE feedback SET comment = '' WHERE guest = {:g}", { g: g.id });
    util.exec(tx, "UPDATE guest_consents SET proof = '' WHERE guest = {:g}", { g: g.id });
    util.exec(tx, "UPDATE reviews SET guest = '' WHERE guest = {:g}", { g: g.id });
    util.exec(tx, "UPDATE catering_leads SET guest = '' WHERE guest = {:g}", { g: g.id });
    for (const n of ['messages', 'feedback', 'guest_consents', 'reviews', 'catering_leads']) L('lib_bus').touch(n);
  });
  L('lib_audit').note(ctx, { collection: 'guests', record: p.guest, summary: 'Deleted the guest ' + name + ' (personal details erased)' });
  return { deleted: true, guest: p.guest };
}

/** guests.export: one guest's data as JSON (portability), or every guest as CSV. */
function exportOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const gid = util.str(p, 'guest', '');
  let text;
  let file;
  let mime;
  if (gid !== '') {
    const prof = getOp(ctx, { guest: gid });
    prof.visits = visitsOp(ctx, { guest: gid, limit: 500 }).visits;
    text = JSON.stringify(prof, null, 2);
    file = 'guest-' + util.slug(prof.guest.name || 'guest') + '.json';
    mime = 'application/json';
  } else {
    const rows = [['Name', 'Phone', 'Email', 'Birthday', 'Visits', 'Spend', 'Currency', 'First visit', 'Last visit', 'Tags', 'Allergies', 'SMS offers', 'WhatsApp offers', 'Email offers', 'Points']];
    const M = L('lib_money');
    for (const g of util.findMany(app, 'guests', "deleted = false && merged_into = ''", 'name_key', 0)) {
      const v = G().view(g);
      rows.push([v.name, v.phone, v.email, g.getString('birthday'), v.visits, M.toMajor(v.spend_minor, v.currency || 'USD'), v.currency, v.first_visit, v.last_visit, v.tags.join('|'), v.allergies.codes.join('|'), v.consent.sms.marketing, v.consent.whatsapp.marketing, v.consent.email.marketing, v.points]);
    }
    text = util.csvText(rows);
    file = 'guests-' + util.today(app) + '.csv';
    mime = 'text/csv';
  }
  L('lib_audit').write(ctx, { op: 'guests.export', collection: 'guests', record: gid, summary: gid !== '' ? 'Exported one guest\'s data' : 'Exported the guest list' });
  if (ctx.e === null || ctx.e === undefined) return { file: file, text: text };
  ctx.e.response.header().set('Content-Disposition', 'attachment; filename="' + file + '"');
  ctx.e.response.header().set('Content-Type', mime + '; charset=utf-8');
  ctx.e.response.header().set('Cache-Control', 'no-store');
  ctx.e.string(200, text);
  return { __streamed: true };
}

module.exports = {
  SEGMENTS: SEGMENTS,
  listOp: listOp,
  findOp: findOp,
  getOp: getOp,
  visitsOp: visitsOp,
  upsertOp: upsertOp,
  updateOp: updateOp,
  noteOp: noteOp,
  undoNote: undoNote,
  tagOp: tagOp,
  undoTag: undoTag,
  attachOp: attachOp,
  mergeGuard: mergeGuard,
  mergePreview: mergePreview,
  mergeOp: mergeOp,
  deleteOp: deleteOp,
  exportOp: exportOp,
};
