/// <reference path="../pb_data/types.d.ts" />
/**
 * What is told to the platforms, and when: an outbox (channel_pushes) sent
 * by plain code, never by your AI agent.
 *
 *   status      an order was accepted, rejected, is preparing, ready, handed over
 *   menu        the menu, prices and hours at the channel's price level
 *   eighty_six  an item or option is off (item.86) or back (item.back), at
 *               every connected channel of the outlet: 86 once, everywhere
 *   pause       the channel was paused or opened again
 *
 * A push is tried at once when a person acts (accept, publish, sync now)
 * and by the minute job otherwise; a failure is tried again after 1, 2, 4,
 * 8, 16, 32 and 60 minutes, then it stops (gave_up) and shows on the channel
 * with the platform's words until a person syncs again. Pushes of one order
 * go in the order they were made. A manual channel (a platform tablet) gets
 * a to-do for a person instead ("mark Laksa sold out on the tablet").
 *
 * Adapters get the unsealed credentials for one call only; nothing here
 * logs a header, a token or a secret.
 */

const BACKOFF_MIN = [1, 2, 4, 8, 16, 32, 60];
const MAX_ATTEMPTS = BACKOFF_MIN.length + 1;
const TOKEN_KEY = 'ro_ch_tok_';

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}
function CH() {
  return L('lib_channels');
}

/* ------------------------------------------------------------------ http */

/** One HTTP call for an adapter: { status, json, text, error }. Never throws, never logs headers. */
function http(req) {
  let res;
  try {
    res = $http.send({ url: req.url, method: req.method || 'POST', body: req.body === undefined ? '' : typeof req.body === 'string' ? req.body : JSON.stringify(req.body), headers: req.headers || {}, timeout: req.timeout || 15 });
  } catch (err) {
    return { status: 0, json: null, text: '', error: 'Could not reach ' + hostOf(req.url) + ': ' + u().clip((err && err.message) || err, 160) };
  }
  let json = null;
  let text = '';
  try {
    text = toString(res.body);
  } catch {
    text = '';
  }
  try {
    json = res.json !== undefined && res.json !== null ? res.json : JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.statusCode, json: json, text: u().clip(text, 2000), error: '' };
}

function hostOf(url) {
  const m = /^https?:\/\/([^/]+)/.exec(String(url || ''));
  return m ? m[1] : 'the platform';
}

/** The words of a failed answer, without anything secret (bodies are the platform's own messages). */
function failWords(r) {
  if (r.error) return r.error;
  const j = r.json || {};
  const msg = j.message || j.error_description || j.error || j.detail || j.description || '';
  return 'HTTP ' + r.status + (msg ? ': ' + u().clip(typeof msg === 'string' ? msg : JSON.stringify(msg), 200) : r.text ? ': ' + u().clip(r.text, 200) : '');
}

/* ----------------------------------------------------------- the tokens */

function cachedToken(channelId) {
  try {
    const raw = $app.store().get(TOKEN_KEY + channelId);
    if (typeof raw !== 'string' || raw === '') return '';
    const t = JSON.parse(raw);
    return t && t.exp > Date.now() + 30000 ? t.token : '';
  } catch {
    return '';
  }
}

function keepToken(channelId, token, seconds) {
  try {
    $app.store().set(TOKEN_KEY + channelId, JSON.stringify({ token: token, exp: Date.now() + Math.max(60, Number(seconds) || 600) * 1000 }));
  } catch {
    /* a token is fetched again next time */
  }
}

function forgetToken(channelId) {
  try {
    $app.store().remove(TOKEN_KEY + channelId);
  } catch {
    /* nothing kept */
  }
}

/* ------------------------------------------------------------- the menu */

/** The menu as a channel sells it now: its price level, its menus, what is 86, with the references platforms use. */
function menuOf(app, chRec) {
  const util = u();
  const outletId = chRec.getString('outlet');
  const kind = chRec.getString('kind');
  const g = L('lib_menu').grid(app, outletId, { channel: CH().menuChannel(chRec), mode: kind === 'online' ? 'online' : kind === 'qr' ? 'qr' : 'delivery' });
  const pick = util.jsonOf(chRec, 'menus', []) || [];
  const cats = g.categories.filter((c) => pick.length === 0 || (c.menus || []).some((m) => pick.indexOf(m) >= 0));
  const catIds = cats.map((c) => c.id);
  const items = g.items.filter((it) => catIds.indexOf(it.category) >= 0);
  const desc = {};
  if (items.length > 0) {
    const ids = items.map((x) => "'" + x.id + "'").join(',');
    for (const r of util.rows(app, 'SELECT id, description FROM menu_items WHERE id IN (' + ids + ')', { id: '', description: '' })) desc[r.id] = r.description;
  }
  const usedGroups = {};
  for (const it of items) for (const gid of it.groups) usedGroups[gid] = true;
  const optById = {};
  for (const o of g.options) optById[o.id] = o;
  const outlet = util.byId(app, 'outlets', outletId);
  const allergenNames = {};
  for (const a of L('lib_countries').allergens(outlet !== null ? outlet.getString('allergen_list') : 'eu14')) allergenNames[a.code] = a.name;
  return {
    channel: chRec.id,
    name: chRec.getString('name'),
    currency: g.currency,
    price_level: g.level,
    at: g.at,
    hours: CH().hoursOf(app, chRec),
    categories: cats.map((c) => ({ id: c.id, name: c.name, icon: c.icon, sort: c.sort, open: c.open })),
    items: items.map((it) => ({
      id: it.id,
      ref: it.plu !== '' ? it.plu : it.id,
      plu: it.plu,
      category: it.category,
      name: it.name,
      description: desc[it.id] || '',
      price_minor: it.price_minor,
      base_minor: it.base_minor,
      tax_class: it.tax_class_code,
      allergens: it.allergens.map((code) => ({ code: code, name: allergenNames[code] || code })),
      diets: it.diets,
      groups: it.groups,
      required: it.required,
      photo: it.photo !== '',
      eighty_six: it.eighty_six !== null,
      until: it.eighty_six ? it.eighty_six.until : '',
    })),
    groups: g.groups
      .filter((x) => usedGroups[x.id])
      .map((x) => ({
        id: x.id,
        name: x.name,
        min: x.min,
        max: x.max,
        free: x.free,
        options: x.options
          .map((oid) => optById[oid])
          .filter((o) => o !== undefined)
          .map((o) => ({ id: o.id, ref: o.id, name: o.name, delta_minor: o.delta_minor, eighty_six: o.eighty_six !== null, allergens: (o.allergens || []).map((code) => ({ code: code, name: allergenNames[code] || code })) })),
      })),
  };
}

/* --------------------------------------------------------- queueing */

function newPush(app, chRec, kind, o) {
  const util = u();
  const r = util.newRecord(app, 'channel_pushes');
  r.set('channel', chRec.id);
  r.set('outlet', chRec.getString('outlet'));
  if (o.order) r.set('order', o.order);
  r.set('kind', kind);
  r.set('dedupe', util.clip(o.dedupe || '', 120));
  r.set('payload', o.payload || {});
  r.set('state', o.state || 'queued');
  r.set('attempts', 0);
  r.set('next_at', '');
  r.set('label', util.clip(o.label || kind, 200));
  app.save(r);
  return r;
}

/** Older waiting pushes of the same thing are not needed any more (a newer one replaces them). */
function supersede(app, chId, dedupe) {
  if (!dedupe) return;
  u().exec(app, "UPDATE channel_pushes SET state = 'done', last_error = 'Replaced by a newer update' WHERE channel = {:c} AND dedupe = {:d} AND state IN ('queued', 'failed', 'gave_up', 'manual')", { c: chId, d: dedupe });
}

function takes(chRec, what) {
  if (chRec.getBool('archived')) return false;
  const prov = chRec.getString('provider');
  if (prov === 'own') return false;
  const a = CH().adapter(prov);
  if (prov === 'webhook') return typeof a[what] === 'function' && String((u().jsonOf(chRec, 'external', {}) || {}).callback_url || '') !== '';
  return typeof a[what] === 'function';
}

const STATUS_WORD = { accepted: 'Accepted', rejected: 'Rejected', preparing: 'Preparing', ready: 'Ready', picked_up: 'Handed over', delivered: 'Delivered', cancelled: 'Cancelled' };

/** An order's new status, to be told to its platform. */
function queueStatus(app, orderRec, status, extra) {
  const chRec = u().byId(app, 'channels', orderRec.getString('channel'));
  if (chRec === null || !takes(chRec, 'pushStatus')) return null;
  if (chRec.getString('provider') === 'manual') return null;
  return newPush(app, chRec, 'status', { order: orderRec.id, payload: Object.assign({ status: status, external_id: orderRec.getString('external_id'), display_id: orderRec.getString('display_id') }, extra || {}), label: (STATUS_WORD[status] || status) + ' ' + orderRec.getString('display_id') });
}

function queueMenu(app, chRec, by) {
  supersede(app, chRec.id, 'menu');
  return newPush(app, chRec, 'menu', { dedupe: 'menu', payload: { by: by || '' }, label: 'Menu, prices and hours' }).id;
}

function queuePause(app, chRec, paused, minutes) {
  if (!takes(chRec, 'pushPause')) return null;
  supersede(app, chRec.id, 'pause');
  if (chRec.getString('provider') === 'manual') return newPush(app, chRec, 'pause', { dedupe: 'pause', state: 'manual', payload: { paused: paused, minutes: minutes }, label: paused ? 'Pause ' + chRec.getString('name') + ' on its tablet' : 'Open ' + chRec.getString('name') + ' again on its tablet' }).id;
  return newPush(app, chRec, 'pause', { dedupe: 'pause', payload: { paused: paused, minutes: minutes }, label: paused ? 'Paused' + (minutes > 0 ? ' for ' + minutes + ' min' : '') : 'Open again' }).id;
}

/**
 * Contract (phase5-contract): an item (or option) went off or came back at
 * an outlet; every connected channel of that outlet is told. own channels
 * read the 86 live.
 */
function on86(app, itemId, available, o) {
  const util = u();
  const opts = o || {};
  let outletId = opts.outlet || '';
  const isOption = opts.option === true;
  const recName = isOption ? util.one(app, 'SELECT name FROM modifier_options WHERE id = {:i}', { name: '' }, { i: itemId }) : util.one(app, 'SELECT name, plu FROM menu_items WHERE id = {:i}', { name: '', plu: '' }, { i: itemId });
  if (recName === null) return 0;
  const refKey = isOption ? itemId : recName.plu !== '' ? recName.plu : itemId;
  let n = 0;
  const filter = outletId !== '' ? 'outlet = {:o} && archived = false && active = true' : 'archived = false && active = true';
  for (const ch of util.findMany(app, 'channels', filter, 'sort', 0, { o: outletId })) {
    if (!takes(ch, 'push86')) continue;
    const dedupe = (isOption ? 'option:' : 'item:') + itemId;
    supersede(app, ch.id, dedupe);
    const payload = { kind: isOption ? 'option' : 'item', id: itemId, ref: refKey, name: recName.name, available: available === true, until: opts.until || '' };
    if (ch.getString('provider') === 'manual') newPush(app, ch, 'eighty_six', { dedupe: dedupe, state: 'manual', payload: payload, label: (available ? 'Back on: ' : 'Sold out: ') + recName.name });
    else newPush(app, ch, 'eighty_six', { dedupe: dedupe, payload: payload, label: (available ? 'Back on: ' : '86: ') + recName.name });
    n++;
  }
  return n;
}

/** item.86 subscriber. */
function onItem86(ctx, p) {
  if (!p) return 0;
  if (p.option) return on86(ctx.app, p.option, false, { outlet: p.outlet, option: true, until: p.until || '' });
  return on86(ctx.app, p.item, false, { outlet: p.outlet, until: p.until || '' });
}

/** item.back subscriber. */
function onItemBack(ctx, p) {
  if (!p) return 0;
  if (p.option) return on86(ctx.app, p.option, true, { outlet: p.outlet, option: true });
  return on86(ctx.app, p.item, true, { outlet: p.outlet });
}

/* ------------------------------------------------------------- sending */

function credsOf(app, chRec) {
  const s = chRec.getString('credentials');
  if (s === '') return {};
  try {
    return JSON.parse(L('lib_seal').unseal(app, s)) || {};
  } catch {
    return {};
  }
}

/** What an adapter gets for one call: the channel's settings, the unsealed credentials, http and a token cache. */
function adapterCtx(app, chRec) {
  const outlet = u().byId(app, 'outlets', chRec.getString('outlet'));
  return {
    channel: { id: chRec.id, name: chRec.getString('name'), outlet: chRec.getString('outlet'), outlet_code: outlet !== null ? outlet.getString('code') : '', currency: outlet !== null ? outlet.getString('currency') : '', external: u().jsonOf(chRec, 'external', {}) || {}, kind: chRec.getString('kind') },
    creds: credsOf(app, chRec),
    secret: chRec.getString('webhook_secret') !== '' ? L('lib_seal').unseal(app, chRec.getString('webhook_secret')) : '',
    http: http,
    failWords: failWords,
    token: { get: () => cachedToken(chRec.id), keep: (t, s) => keepToken(chRec.id, t, s), forget: () => forgetToken(chRec.id) },
  };
}

function sendOne(app, push) {
  const util = u();
  const chRec = util.byId(app, 'channels', push.getString('channel'));
  if (chRec === null || chRec.getBool('archived')) return { ok: false, skip: true, error: 'Channel removed' };
  const a = CH().adapter(chRec.getString('provider'));
  const actx = adapterCtx(app, chRec);
  const p = util.jsonOf(push, 'payload', {}) || {};
  const kind = push.getString('kind');
  try {
    if (kind === 'status') {
      if (typeof a.pushStatus !== 'function') return { ok: false, skip: true, error: 'Not taken by ' + a.label };
      const order = util.byId(app, 'channel_orders', push.getString('order'));
      if (order === null) return { ok: false, skip: true, error: 'Order removed' };
      const info = { external_id: order.getString('external_id'), display_id: order.getString('display_id'), mode: order.getString('mode'), raw: util.jsonOf(order, 'raw', null), prep_min: p.prep_min || 0, reason: p.reason || '', note: p.note || '' };
      return a.pushStatus(actx, info, p.status);
    }
    if (kind === 'menu') {
      if (typeof a.pushMenu !== 'function') return { ok: false, skip: true, error: 'Not taken by ' + a.label };
      const menu = menuOf(app, chRec);
      const r = a.pushMenu(actx, menu);
      if (r && r.ok) r.items = menu.items.length;
      return r;
    }
    if (kind === 'eighty_six') {
      if (typeof a.push86 !== 'function') return { ok: false, skip: true, error: 'Not taken by ' + a.label };
      return a.push86(actx, [{ kind: p.kind, id: p.id, ref: p.ref, name: p.name }], p.available === true, { until: p.until || '' });
    }
    if (kind === 'pause') {
      if (typeof a.pushPause !== 'function') return { ok: false, skip: true, error: 'Not taken by ' + a.label };
      return a.pushPause(actx, p.paused === true, Number(p.minutes) || 0);
    }
  } catch (err) {
    return { ok: false, error: 'The ' + a.label + ' adapter failed: ' + util.clip((err && err.message) || err, 200) };
  }
  return { ok: false, skip: true, error: 'Unknown update' };
}

/** Send one push now and keep the outcome (sent, retry later, or stop). */
function attempt(app, push) {
  const util = u();
  const r = sendOne(app, push) || { ok: false, error: 'No answer from the adapter' };
  const fresh = app.findRecordById('channel_pushes', push.id);
  fresh.set('attempts', fresh.getInt('attempts') + 1);
  if (r.ok) {
    fresh.set('state', 'sent');
    fresh.set('sent_at', util.nowIso());
    fresh.set('last_error', '');
    app.save(fresh);
    const ch = util.byId(app, 'channels', push.getString('channel'));
    if (ch !== null && (push.getString('kind') === 'menu' || push.getString('kind') === 'eighty_six')) {
      const s = util.jsonOf(ch, 'sync', {}) || {};
      if (push.getString('kind') === 'menu') {
        s.menu_at = util.nowIso();
        s.menu_status = 'published';
        s.menu_items = r.items || 0;
        s.menu_note = '';
      } else s.eighty_six_at = util.nowIso();
      ch.set('sync', s);
      app.save(ch);
    }
    return true;
  }
  if (r.skip) {
    fresh.set('state', 'done');
    fresh.set('last_error', util.clip(r.error || '', 300));
    app.save(fresh);
    return false;
  }
  const n = fresh.getInt('attempts');
  fresh.set('last_error', util.clip(r.error || 'Failed', 300));
  if (r.retry === false || n >= MAX_ATTEMPTS) {
    fresh.set('state', 'gave_up');
    fresh.set('next_at', '');
  } else {
    fresh.set('state', 'failed');
    fresh.set('next_at', new Date(Date.now() + BACKOFF_MIN[Math.min(n - 1, BACKOFF_MIN.length - 1)] * 60000).toISOString());
  }
  app.save(fresh);
  if (push.getString('kind') === 'menu') {
    const ch = util.byId(app, 'channels', push.getString('channel'));
    if (ch !== null) {
      const s = util.jsonOf(ch, 'sync', {}) || {};
      s.menu_status = 'failed';
      s.menu_note = util.clip(r.error || '', 300);
      ch.set('sync', s);
      app.save(ch);
    }
  }
  return false;
}

/** Due pushes (queued, or failed with their retry time come), oldest first; pushes of an order wait for its earlier ones. */
function due(app, channelId, kind, limit) {
  const util = u();
  const now = new Date().toISOString().replace('T', ' ');
  let where = "(state = 'queued' || (state = 'failed' && (next_at = '' || next_at <= {:n})))";
  if (channelId) where += ' && channel = {:c}';
  if (kind) where += ' && kind = {:k}';
  const rows = util.findMany(app, 'channel_pushes', where, 'created', limit || 50, { n: now, c: channelId || '', k: kind || '' });
  const blocked = {};
  for (const r of util.rows(app, "SELECT [[order]] AS o FROM channel_pushes WHERE state = 'failed' AND next_at > {:n} AND [[order]] != ''", { o: '' }, { n: now })) blocked[r.o] = true;
  return { rows: rows, blocked: blocked };
}

function runList(app, list) {
  let sent = 0;
  for (const push of list.rows) {
    const order = push.getString('order');
    if (order !== '' && list.blocked[order]) continue;
    let ok = false;
    try {
      ok = attempt(app, push);
    } catch (err) {
      console.error('[ro] channels: push ' + push.id + ' failed:', err);
    }
    if (ok) sent++;
    else if (order !== '') list.blocked[order] = true;
  }
  return sent;
}

/** Send what is due for one channel now (a person acted, or "Sync now"). */
function runChannel(app, channelId, kind) {
  try {
    return runList(app, due(app, channelId, kind || '', 30));
  } catch (err) {
    console.error('[ro] channels: sync failed:', err);
    return 0;
  }
}

/* --------------------------------------------------------- the minute job */

/** Every minute: paused channels whose time is up open again, scheduled orders fire, due pushes go out. */
function minute(app) {
  const util = u();
  const now = new Date().toISOString().replace('T', ' ');
  for (const ch of util.findMany(app, 'channels', "status = 'paused' && paused_until != '' && paused_until <= {:n} && archived = false", 'sort', 50, { n: now })) {
    try {
      ch.set('status', 'open');
      ch.set('paused_until', '');
      ch.set('pause_kind', '');
      ch.set('version', ch.getInt('version') + 1);
      app.save(ch);
      queuePause(app, ch, false, 0);
      L('lib_audit').write(CH().sysCtx(app, 'Restaurant OS'), { op: 'channels.resume', collection: 'channels', record: ch.id, outlet: ch.getString('outlet'), summary: ch.getString('name') + ' open again (the pause ended)' });
    } catch (err) {
      console.error('[ro] channels: reopening ' + ch.id + ' failed:', err);
    }
  }
  try {
    L('lib_channels_orders').fireDue(app);
  } catch (err) {
    console.error('[ro] channels: scheduled orders failed:', err);
  }
  return runList(app, due(app, '', '', 60));
}

/** Nightly: sent and finished pushes older than 30 days go. */
function prune(app) {
  const before = new Date(Date.now() - 30 * 86400000).toISOString().replace('T', ' ');
  u().exec(app, "DELETE FROM channel_pushes WHERE state IN ('sent', 'done') AND updated < {:b}", { b: before });
  return true;
}

module.exports = {
  BACKOFF_MIN: BACKOFF_MIN,
  http: http,
  failWords: failWords,
  forgetToken: forgetToken,
  menuOf: menuOf,
  queueStatus: queueStatus,
  queueMenu: queueMenu,
  queuePause: queuePause,
  on86: on86,
  onItem86: onItem86,
  onItemBack: onItemBack,
  adapterCtx: adapterCtx,
  attempt: attempt,
  runChannel: runChannel,
  minute: minute,
  prune: prune,
};
