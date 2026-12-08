/// <reference path="../pb_data/types.d.ts" />
/**
 * Channels (BUILD_SPEC 2.3, phase5-contract): where orders come from besides
 * the register. A channel belongs to an outlet and has a kind (online: the
 * restaurant's own ordering page or a website through the webhook adapter;
 * qr: ordering at the table; delivery: a platform) and a provider (own,
 * deliverect, otter, urbanpiper, grabfood, webhook, manual). Each provider
 * is an adapter file (lib_channels_adapters_<provider>.js): it verifies and
 * reads what the platform sends and tells the platform what happened here.
 *
 * The channel strip: a channel is open, paused (20 or 40 minutes, the rest
 * of the trading day, or until a time; plain code opens it again) or closed;
 * delay_min adds minutes to every quote without telling guests why.
 * isOpen also honours the channel's hours (else the outlet's) and its
 * throttle (orders per 15 minutes).
 *
 * Secrets: the webhook secret and the credentials are sealed (lib_seal) and
 * never returned by any operation, never written to the audit trail and never
 * readable by your AI agent. A secret this app makes is shown once, to the
 * person who connected the channel or rotated it.
 *
 * Contract (phase5-contract):
 *   intake(app, channelId, normalizedOrder) -> { order, check }   (lib_channels_orders)
 *   status(app, orderId, status)                                   (lib_channels_orders)
 *   isOpen(app, channelId, at) -> { open, reason, until }
 *   on86(app, itemId, available)                                   (lib_channels_sync)
 */

const KINDS = ['online', 'qr', 'delivery'];
const PROVIDERS = ['own', 'deliverect', 'otter', 'urbanpiper', 'grabfood', 'webhook', 'manual'];
const LEVELS = ['default', 'takeaway', 'delivery', 'online'];
const PAUSES = ['20', '40', 'day', 'until'];
const ALNUM = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const DEFAULT_PREP = 20;

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}

/* ------------------------------------------------------------ adapters */

/** The adapter of a provider (lib_channels_adapters_<provider>.js). */
function adapter(provider) {
  if (PROVIDERS.indexOf(provider) < 0) throw u().fail(400, 'provider is one of ' + PROVIDERS.join(', ') + '.', 'invalid_param', { param: 'provider' });
  return L('lib_channels_adapters_' + provider);
}

/** What the Connect dialog and your AI agent need to know about each provider (no secrets). */
function providerInfo(provider) {
  const a = adapter(provider);
  return { provider: provider, label: a.label, kinds: a.kinds, hook: a.hook === true, api: a.api === true, secret: a.secret || 'none', secret_label: a.secret_label || '', fields: a.fields || [], pause: typeof a.pushPause === 'function', menu: typeof a.pushMenu === 'function', eighty_six: typeof a.push86 === 'function', strict: a.strict === true };
}

/* -------------------------------------------------------------- records */

function ref(app, id) {
  const util = u();
  const r = String(id || '').trim();
  if (r === '') throw util.fail(400, 'Give the channel id (channels.list).', 'missing_param', { param: 'channel' });
  const rec = util.byId(app, 'channels', r);
  if (rec === null) throw util.fail(404, 'No channel ' + r + '. Run channels.list to see them.', 'not_found', { param: 'channel' });
  return rec;
}

/** A channel the caller may see (in their outlets). */
function seen(ctx, id) {
  const rec = ref(ctx.app, id);
  L('lib_outlets').mustSee(ctx, rec.getString('outlet'));
  return rec;
}

/** A channel the caller may change (not archived). */
function live(ctx, id) {
  const rec = seen(ctx, id);
  if (rec.getBool('archived')) throw u().fail(409, rec.getString('name') + ' was removed.', 'archived');
  return rec;
}

function expectVersion(rec, p) {
  const v = u().num(p, 'expected_version', { whole: true, min: 0 });
  if (v === null || v === rec.getInt('version')) return;
  throw u().fail(409, 'This channel changed on another screen. It is shown again as it is now.', 'stale', { version: rec.getInt('version') });
}

function bump(app, rec) {
  rec.set('version', rec.getInt('version') + 1);
  app.save(rec);
  return rec;
}

/** A context for plain code acting for a channel (intake, pushes): the kernel's system context named after the channel. */
function sysCtx(app, name) {
  const c = L('lib_auth').systemCtx(app);
  c.name = name || 'Restaurant OS';
  return c;
}

/* ----------------------------------------------------------------- time */

function msOf(v) {
  if (v === undefined || v === null || v === '') return 0;
  const n = Date.parse(String(v).replace(' ', 'T'));
  return Number.isNaN(n) ? 0 : n;
}

function iso(v) {
  const n = msOf(v);
  return n === 0 ? '' : new Date(n).toISOString();
}

/** Minutes of an 'HH:MM' text. */
function mins(hhmm) {
  return Number(String(hhmm).slice(0, 2)) * 60 + Number(String(hhmm).slice(3, 5));
}

/** The hours a channel keeps: its own, else the outlet's ([] = always). */
function hoursOf(app, rec) {
  const own = u().jsonOf(rec, 'hours', null);
  if (Array.isArray(own)) return own;
  const o = u().byId(app, 'outlets', rec.getString('outlet'));
  const h = o !== null ? u().jsonOf(o, 'hours', []) : [];
  return Array.isArray(h) ? h : [];
}

/** Is local time lt ({ weekday 0 Sunday, time }) inside the hours? */
function inHours(hours, lt) {
  if (hours.length === 0) return true;
  const t = mins(lt.time);
  const prev = (lt.weekday + 6) % 7;
  for (const h of hours) {
    const o = mins(h.open);
    const c = mins(h.close);
    if (o === c) {
      if (h.dow === lt.weekday) return true;
      continue;
    }
    if (o < c) {
      if (h.dow === lt.weekday && t >= o && t < c) return true;
    } else {
      if (h.dow === lt.weekday && t >= o) return true;
      if (h.dow === prev && t < c) return true;
    }
  }
  return false;
}

/** The next instant the hours open after `ms` (ISO), within a week; '' when never. */
function nextOpen(app, outletId, hours, ms) {
  if (hours.length === 0) return '';
  const zone = u().zoneOf(app, outletId);
  const start = u().localAt(zone, ms);
  let best = 0;
  for (let d = 0; d <= 7; d++) {
    const dayText = u().dayAdd(start.day, d);
    const wd = (start.weekday + d) % 7;
    for (const h of hours) {
      if (h.dow !== wd) continue;
      const at = u().utcOf(zone, dayText, h.open);
      if (at > ms && (best === 0 || at < best)) best = at;
    }
    if (best > 0) break;
  }
  return best === 0 ? '' : new Date(best).toISOString();
}

/** The next trading-day cutoff of an outlet after now (end of the trading day). */
function endOfDay(app, outletId) {
  const lt = L('lib_outlets').localTime(app, outletId);
  const zone = lt.zone;
  const next = u().dayAdd(lt.trading_day, 1);
  return new Date(u().utcOf(zone, next, lt.cutoff)).toISOString();
}

/* ---------------------------------------------------------------- state */

/** Orders a channel took in the 15 minutes before `ms` (rejected and cancelled ones left out). */
function lastQuarter(app, channelId, ms) {
  const from = new Date(ms - 15 * 60000).toISOString().replace('T', ' ');
  const to = new Date(ms + 1000).toISOString().replace('T', ' ');
  return u().rows(app, "SELECT placed_at FROM channel_orders WHERE channel = {:c} AND placed_at > {:f} AND placed_at <= {:t} AND status NOT IN ('rejected', 'cancelled') ORDER BY placed_at", { placed_at: '' }, { c: channelId, f: from, t: to });
}

/**
 * Contract: can the channel take an order at `at`? { open, reason, until }
 * reason: off (switched off or removed), closed, paused, hours, busy (throttle), '' when open.
 */
function isOpenRec(app, rec, at) {
  const ms = at ? msOf(at) || Date.now() : Date.now();
  if (!rec.getBool('active') || rec.getBool('archived')) return { open: false, reason: 'off', until: '' };
  const st = rec.getString('status');
  if (st === 'closed') return { open: false, reason: 'closed', until: '' };
  if (st === 'paused') {
    const until = msOf(rec.getString('paused_until'));
    if (until === 0 || until > ms) return { open: false, reason: 'paused', until: until === 0 ? '' : new Date(until).toISOString() };
  }
  const outletId = rec.getString('outlet');
  const hours = hoursOf(app, rec);
  if (hours.length > 0) {
    const lt = L('lib_outlets').localTime(app, outletId, new Date(ms).toISOString());
    if (!inHours(hours, lt)) return { open: false, reason: 'hours', until: nextOpen(app, outletId, hours, ms) };
  }
  const th = u().jsonOf(rec, 'throttle', {}) || {};
  const per = Number(th.per_15_min) || 0;
  if (per > 0) {
    const rows = lastQuarter(app, rec.id, ms);
    if (rows.length >= per) {
      const first = msOf(rows[rows.length - per].placed_at);
      return { open: false, reason: 'busy', until: new Date(first + 15 * 60000).toISOString() };
    }
  }
  return { open: true, reason: '', until: '' };
}

function isOpen(app, channelId, at) {
  return isOpenRec(app, ref(app, channelId), at);
}

/** Minutes quoted for a new order: prep time plus the delay (the delay is never shown as such). */
function quoteMin(rec) {
  const prep = rec.getInt('prep_min') > 0 ? rec.getInt('prep_min') : DEFAULT_PREP;
  return prep + Math.max(0, rec.getInt('delay_min'));
}

/** The menu channel a channel's orders are priced on (lib_menu reads it from the check's channel). */
function menuChannel(rec) {
  if (rec.getString('kind') === 'qr') return 'qr';
  const lvl = rec.getString('price_level');
  if (lvl === 'takeaway' || lvl === 'delivery' || lvl === 'online') return lvl;
  if (lvl === 'default') return 'dine_in';
  return rec.getString('kind') === 'online' ? 'online' : 'delivery';
}

/* ---------------------------------------------------------------- links */

function base(app) {
  const b = String(L('lib_settings').row(app).getString('public_base_url') || '').trim();
  return b === '' ? '' : b.replace(/#.*$/, '').replace(/\/+$/, '');
}

function hookPath(rec) {
  return '/api/channels/hook/' + rec.id;
}

/* ---------------------------------------------------------------- views */

function todayCounts(app, outletId) {
  const day = L('lib_outlets').today(app, outletId);
  const out = {};
  for (const r of u().rows(app, "SELECT channel, COUNT(*) AS n, CAST(COALESCE(SUM(CASE WHEN status = 'new' THEN 1 ELSE 0 END), 0) AS INTEGER) AS waiting, CAST(COALESCE(SUM(CASE WHEN status IN ('rejected', 'cancelled') THEN 0 ELSE minor_total END), 0) AS INTEGER) AS total FROM channel_orders WHERE outlet = {:o} AND day = {:d} GROUP BY channel", { channel: '', n: 0, waiting: 0, total: 0 }, { o: outletId, d: day })) {
    out[r.channel] = { orders: r.n, waiting: r.waiting, total_minor: r.total };
  }
  return out;
}

function syncOf(app, rec) {
  const util = u();
  const s = util.jsonOf(rec, 'sync', {}) || {};
  const counts = { queued: 0, failed: 0, manual: 0 };
  for (const r of util.rows(app, "SELECT state, COUNT(*) AS n FROM channel_pushes WHERE channel = {:c} AND state IN ('queued', 'failed', 'manual') GROUP BY state", { state: '', n: 0 }, { c: rec.id })) counts[r.state] = r.n;
  const errors = util
    .rows(app, "SELECT id, kind, label, last_error, attempts, updated FROM channel_pushes WHERE channel = {:c} AND state IN ('failed', 'gave_up') ORDER BY updated DESC LIMIT 5", { id: '', kind: '', label: '', last_error: '', attempts: 0, updated: '' }, { c: rec.id })
    .map((r) => ({ id: r.id, kind: r.kind, label: r.label, error: r.last_error, attempts: r.attempts, at: iso(r.updated) }));
  const manual = util
    .rows(app, "SELECT id, kind, label, created FROM channel_pushes WHERE channel = {:c} AND state = 'manual' ORDER BY created LIMIT 30", { id: '', kind: '', label: '', created: '' }, { c: rec.id })
    .map((r) => ({ id: r.id, kind: r.kind, label: r.label, at: iso(r.created) }));
  return {
    menu_at: s.menu_at || '',
    menu_status: s.menu_status || 'never',
    menu_items: s.menu_items || 0,
    menu_note: s.menu_note || '',
    eighty_six_at: s.eighty_six_at || '',
    queued: counts.queued,
    failed: counts.failed,
    manual: manual,
    errors: errors,
    state: counts.failed > 0 || errors.length > 0 ? 'error' : counts.queued > 0 ? 'pending' : manual.length > 0 ? 'manual' : 'ok',
  };
}

/** A channel as screens and your AI agent read it (never a secret). */
function view(app, rec, extra) {
  const util = u();
  const x = extra || {};
  const ext = util.jsonOf(rec, 'external', {}) || {};
  const prov = rec.getString('provider');
  const info = providerInfo(prov);
  const state = isOpenRec(app, rec);
  const b = base(app);
  const outlet = util.byId(app, 'outlets', rec.getString('outlet'));
  const slug = outlet !== null ? outlet.getString('public_slug') : '';
  const out = {
    id: rec.id,
    outlet: rec.getString('outlet'),
    kind: rec.getString('kind'),
    provider: prov,
    provider_label: info.label,
    name: rec.getString('name'),
    active: rec.getBool('active'),
    archived: rec.getBool('archived'),
    status: rec.getString('status'),
    open: state.open,
    reason: state.reason,
    until: state.until,
    paused_until: iso(rec.getString('paused_until')),
    pause_kind: rec.getString('pause_kind'),
    delay_min: rec.getInt('delay_min'),
    prep_min: rec.getInt('prep_min') > 0 ? rec.getInt('prep_min') : DEFAULT_PREP,
    quote_min: quoteMin(rec),
    throttle: { per_15_min: Number((util.jsonOf(rec, 'throttle', {}) || {}).per_15_min) || 0 },
    auto_accept: rec.getBool('auto_accept'),
    auto_fire: rec.getBool('auto_fire'),
    price_level: rec.getString('price_level') || (rec.getString('kind') === 'online' ? 'online' : rec.getString('kind') === 'qr' ? 'default' : 'delivery'),
    menus: util.jsonOf(rec, 'menus', []) || [],
    commission_bp: rec.getFloat('commission_bp'),
    order_fee_minor: rec.getInt('order_fee_minor'),
    hours: util.jsonOf(rec, 'hours', null),
    hours_own: Array.isArray(util.jsonOf(rec, 'hours', null)),
    external: publicExternal(info, ext),
    has_credentials: rec.getString('credentials') !== '',
    has_secret: rec.getString('webhook_secret') !== '',
    secret_hint: rec.getString('secret_hint'),
    secret_kind: info.secret,
    hook: info.hook,
    hook_path: info.hook ? hookPath(rec) : '',
    hook_url: info.hook && b !== '' ? b + hookPath(rec) : '',
    public_path: rec.getString('kind') === 'online' && prov === 'own' && slug !== '' ? '#/p/order/' + slug : '',
    public_link: rec.getString('kind') === 'online' && prov === 'own' && slug !== '' && b !== '' ? b + '/#/p/order/' + slug : '',
    api: info.api,
    can_pause: info.pause,
    tender: rec.getString('tender'),
    options: util.jsonOf(rec, 'options', {}) || {},
    sync: syncOf(app, rec),
    today: x.today || { orders: 0, waiting: 0, total_minor: 0 },
    agent: L('lib_agent').view(rec, 'channel_publish'),
    sort: rec.getInt('sort'),
    version: rec.getInt('version'),
    created: iso(rec.getString('created')),
  };
  return out;
}

/** The provider's non-secret settings (ids, environment, callback addresses) as stored. */
function publicExternal(info, ext) {
  const out = {};
  for (const f of info.fields) if (f.where === 'external' && ext[f.key] !== undefined) out[f.key] = ext[f.key];
  return out;
}

/* -------------------------------------------------------- reading params */

function readHours(p) {
  const util = u();
  if (!util.has(p, 'hours')) return undefined;
  const raw = p.hours;
  if (raw === 'outlet' || raw === '' || raw === null) return null;
  const list = util.list(p, 'hours');
  if (list.length > 28) throw util.fail(400, 'hours is a list of at most 28 {dow, open, close} rows (dow 0 = Sunday), or "outlet" for the outlet hours.', 'invalid_param', { param: 'hours' });
  return list.map((h, i) => {
    if (!h || !Number.isInteger(h.dow) || h.dow < 0 || h.dow > 6 || !util.isTime(h.open) || !util.isTime(h.close)) throw util.fail(400, 'hours[' + i + '] needs dow 0 to 6 and open, close as HH:MM (close before open runs past midnight).', 'invalid_param', { param: 'hours' });
    return { dow: h.dow, open: h.open, close: h.close };
  });
}

function readThrottle(p) {
  const util = u();
  if (!util.has(p, 'throttle')) return undefined;
  const v = util.num(p, 'throttle', { whole: true, min: 0, max: 500 });
  return { per_15_min: v === null ? 0 : v };
}

/** Commission in basis points (1850 = 18.50%). */
function readCommission(p) {
  const util = u();
  if (!util.has(p, 'commission_bp')) return undefined;
  const v = util.num(p, 'commission_bp', { min: 0, max: 10000 });
  return v === null ? 0 : Math.round(v);
}

function readMenus(ctx, outletId, p) {
  const util = u();
  if (!util.has(p, 'menus')) return undefined;
  const list = (util.list(p, 'menus') || []).map((x) => String(x || '').trim()).filter((x) => x !== '');
  for (const id of list) {
    const m = util.byId(ctx.app, 'menus', id);
    if (m === null || m.getString('outlet') !== outletId) throw util.fail(400, 'No menu ' + id + ' at this outlet (menus.list).', 'invalid_param', { param: 'menus' });
  }
  return list;
}

function readTender(app, outletId, p) {
  const util = u();
  if (!util.has(p, 'tender')) return undefined;
  const code = util.str(p, 'tender', '');
  if (code === '') return '';
  const o = app.findRecordById('outlets', outletId);
  const tenders = (util.jsonOf(o, 'tenders', []) || []).filter((t) => t && t.active !== false && t.kind !== 'cash');
  if (!tenders.some((t) => t.code === code)) throw util.fail(400, 'tender is the code of one of the outlet\'s non-cash tenders: ' + tenders.map((t) => t.code).join(', ') + '.', 'invalid_param', { param: 'tender' });
  return code;
}

/** The code of a channel's own platform tender. */
function ownTenderCode(chId) {
  return 'paid_' + chId;
}

/**
 * The tender a platform-paid order of this channel closes with: the active
 * tender the channel names, else the channel's own "Paid by <channel>"
 * tender (kind platform), made the first time it is needed and kept active,
 * so each platform's money shows apart in the day's tenders and in payouts.
 * Saves the outlet and the channel when it makes or renames that tender.
 */
function platformTender(app, chRec) {
  const util = u();
  const o = app.findRecordById('outlets', chRec.getString('outlet'));
  const list = (util.jsonOf(o, 'tenders', []) || []).filter((t) => t && typeof t === 'object');
  const named = chRec.getString('tender');
  const own = ownTenderCode(chRec.id);
  if (named !== '' && named !== own && list.some((t) => t.code === named && t.active !== false)) return named;
  const name = util.clip('Paid by ' + chRec.getString('name'), 40);
  const i = list.findIndex((t) => t.code === own);
  const want = { code: own, name: name, kind: 'platform', active: true };
  if (i < 0 || list[i].name !== name || list[i].kind !== 'platform' || list[i].active === false) {
    if (i < 0) list.push(want);
    else list[i] = want;
    o.set('tenders', list);
    app.save(o);
  }
  if (named !== own) {
    chRec.set('tender', own);
    app.save(chRec);
  }
  return own;
}

/** Split the provider fields of a `settings` object into the external part (kept plain) and check them. */
function readExternal(info, given, current) {
  const util = u();
  const out = Object.assign({}, current || {});
  const src = given || {};
  for (const k of Object.keys(src)) {
    const f = info.fields.filter((x) => x.key === k)[0];
    if (f === undefined || f.where !== 'external') throw util.fail(400, 'settings takes: ' + info.fields.filter((x) => x.where === 'external').map((x) => x.key).join(', ') + ' (credentials go in credentials).', 'invalid_param', { param: 'settings' });
    let v = String(src[k] === undefined || src[k] === null ? '' : src[k]).trim();
    if (v.length > 300) throw util.fail(400, f.label + ' is too long.', 'invalid_param', { param: 'settings' });
    if (f.options && v !== '' && f.options.indexOf(v) < 0) throw util.fail(400, f.label + ' is one of ' + f.options.join(', ') + '.', 'invalid_param', { param: 'settings' });
    if (f.url && v !== '' && !/^https:\/\/[^\s]+$/.test(v) && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(v)) throw util.fail(400, f.label + ' must be an https:// address.', 'invalid_param', { param: 'settings' });
    out[k] = v;
  }
  return out;
}

function readCredentials(info, given) {
  const util = u();
  const out = {};
  for (const k of Object.keys(given || {})) {
    const f = info.fields.filter((x) => x.key === k)[0];
    if (f === undefined || f.where !== 'credentials') throw util.fail(400, 'credentials takes: ' + info.fields.filter((x) => x.where === 'credentials').map((x) => x.key).join(', ') + '.', 'invalid_param', { param: 'credentials' });
    const v = String(given[k] === undefined || given[k] === null ? '' : given[k]).trim();
    if (v.length > 2000) throw util.fail(400, f.label + ' is too long.', 'invalid_param', { param: 'credentials' });
    if (v !== '') out[k] = v;
  }
  return out;
}

function requiredMissing(info, ext, creds, secretGiven) {
  const miss = [];
  for (const f of info.fields) {
    if (!f.required) continue;
    if (f.where === 'external' && String(ext[f.key] || '') === '') miss.push(f.label);
    if (f.where === 'credentials' && String(creds[f.key] || '') === '') miss.push(f.label);
  }
  if (info.secret === 'theirs' && !secretGiven) miss.push(info.secret_label || 'Signing secret');
  return miss;
}

function newSecret() {
  return $security.randomStringWithAlphabet(40, ALNUM);
}

/* ------------------------------------------------------------------ ops */

function outletParam(ctx, p) {
  return L('lib_outlets').outletOf(ctx, p);
}

/** channels.list: the channels of an outlet with their state, today's orders and sync. */
function listOp(ctx, p) {
  const util = u();
  const o = outletParam(ctx, p);
  const counts = todayCounts(ctx.app, o.id);
  const all = util.findMany(ctx.app, 'channels', 'outlet = {:o} && archived = false', 'sort,created', 0, { o: o.id });
  const tenders = (util.jsonOf(o, 'tenders', []) || []).filter((t) => t && t.active !== false && t.kind !== 'cash').map((t) => ({ code: t.code, name: t.name, kind: t.kind }));
  return {
    outlet: { id: o.id, name: o.getString('name'), currency: o.getString('currency'), slug: o.getString('public_slug'), hours: util.jsonOf(o, 'hours', []) || [] },
    base: base(ctx.app),
    channels: all.map((r) => view(ctx.app, r, { today: counts[r.id] })),
    tenders: tenders,
    menus: util.rows(ctx.app, 'SELECT id, name FROM menus WHERE outlet = {:o} AND active = TRUE ORDER BY sort, name', { id: '', name: '' }, { o: o.id }),
  };
}

/** channels.get: one channel with its sync log and the last orders. */
function getOp(ctx, p) {
  const util = u();
  const rec = seen(ctx, util.req(p, 'channel'));
  const counts = todayCounts(ctx.app, rec.getString('outlet'));
  const v = view(ctx.app, rec, { today: counts[rec.id] });
  v.log = util
    .rows(ctx.app, 'SELECT id, kind, state, label, last_error, attempts, sent_at, updated FROM channel_pushes WHERE channel = {:c} ORDER BY updated DESC LIMIT 40', { id: '', kind: '', state: '', label: '', last_error: '', attempts: 0, sent_at: '', updated: '' }, { c: rec.id })
    .map((r) => ({ id: r.id, kind: r.kind, state: r.state, label: r.label, error: r.last_error, attempts: r.attempts, sent_at: iso(r.sent_at), at: iso(r.updated) }));
  v.fields = providerInfo(rec.getString('provider')).fields;
  return v;
}

/** channels.providers: what each provider needs to connect (no secrets). */
function providersOp() {
  return { providers: PROVIDERS.map(providerInfo) };
}

const SETTINGS_KEYS = ['name', 'prep_min', 'throttle', 'auto_accept', 'auto_fire', 'price_level', 'menus', 'commission_bp', 'order_fee_minor', 'hours', 'tender', 'options', 'active'];

/** Apply the shared settings params to a channel record (connect and update). */
function applySettings(ctx, rec, p, creating) {
  const util = u();
  const app = ctx.app;
  const outletId = rec.getString('outlet');
  if (util.has(p, 'name')) {
    const name = util.squash(util.text(p, 'name', 60, ''));
    if (name === '') throw util.fail(400, 'A channel needs a name (it shows on tickets and reports).', 'missing_param', { param: 'name' });
    rec.set('name', name);
  }
  if (util.has(p, 'prep_min')) rec.set('prep_min', util.int(p, 'prep_min', DEFAULT_PREP, 1, 600));
  const th = readThrottle(p);
  if (th !== undefined) rec.set('throttle', th);
  if (util.has(p, 'auto_accept')) rec.set('auto_accept', util.bool(p, 'auto_accept', false));
  if (util.has(p, 'auto_fire')) rec.set('auto_fire', util.bool(p, 'auto_fire', false));
  if (util.has(p, 'price_level')) {
    if (rec.getString('kind') === 'qr') throw util.fail(400, 'QR orders join the table check: they use its prices.', 'invalid_param', { param: 'price_level' });
    rec.set('price_level', util.oneOf(p, 'price_level', LEVELS, 'default'));
  }
  const menus = readMenus(ctx, outletId, p);
  if (menus !== undefined) rec.set('menus', menus);
  const cm = readCommission(p);
  if (cm !== undefined) rec.set('commission_bp', cm);
  if (util.has(p, 'order_fee_minor')) rec.set('order_fee_minor', util.int(p, 'order_fee_minor', 0, 0, 100000000));
  const hours = readHours(p);
  if (hours !== undefined) rec.set('hours', hours);
  const tender = readTender(app, outletId, p);
  if (tender !== undefined) rec.set('tender', tender);
  if (util.has(p, 'options')) {
    const opt = util.obj(p, 'options');
    const cur = util.jsonOf(rec, 'options', {}) || {};
    for (const k of Object.keys(opt)) {
      if (['text_guest', 'guest_start', 'print_new'].indexOf(k) < 0) throw util.fail(400, 'options takes text_guest, guest_start, print_new (true or false).', 'invalid_param', { param: 'options' });
      cur[k] = opt[k] === true;
    }
    rec.set('options', cur);
  }
  if (util.has(p, 'active')) rec.set('active', util.bool(p, 'active', true));
  if (creating && rec.getString('price_level') === '' && rec.getString('kind') !== 'qr') rec.set('price_level', rec.getString('kind') === 'online' ? 'online' : 'delivery');
}

/** channels.connect: a new channel at an outlet; a secret this app makes is answered once. */
function connectOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const o = outletParam(ctx, p);
  const provider = util.oneOf(p, 'provider', PROVIDERS, '');
  if (provider === '') throw util.fail(400, 'provider is one of ' + PROVIDERS.join(', ') + ' (channels.providers).', 'missing_param', { param: 'provider' });
  const info = providerInfo(provider);
  const kind = util.oneOf(p, 'kind', KINDS, info.kinds[0]);
  if (info.kinds.indexOf(kind) < 0) throw util.fail(400, info.label + ' takes kind ' + info.kinds.join(' or ') + '.', 'invalid_param', { param: 'kind' });
  if (provider === 'own') {
    const dup = util.findOne(app, 'channels', 'outlet = {:o} && provider = {:p} && kind = {:k} && archived = false', { o: o.id, p: 'own', k: kind });
    if (dup !== null) throw util.fail(409, (kind === 'qr' ? 'QR at the table' : 'Online ordering') + ' is on already at this outlet: ' + dup.getString('name') + '.', 'duplicate', { channel: dup.id });
  }
  const ext = readExternal(info, util.obj(p, 'settings') || {}, {});
  for (const f of info.fields) if (f.where === 'external' && f.dflt !== undefined && (ext[f.key] === undefined || ext[f.key] === '')) ext[f.key] = f.dflt;
  const creds = readCredentials(info, util.obj(p, 'credentials') || {});
  const given = util.str(p, 'secret', '');
  const miss = requiredMissing(info, ext, creds, given !== '');
  if (miss.length > 0) throw util.fail(400, info.label + ' needs: ' + miss.join(', ') + '.', 'missing_param', { param: 'credentials', missing: miss });
  let once = '';
  const rec = util.newRecord(app, 'channels');
  rec.set('outlet', o.id);
  rec.set('kind', kind);
  rec.set('provider', provider);
  rec.set('name', info.label);
  rec.set('active', true);
  rec.set('archived', false);
  rec.set('status', 'open');
  rec.set('delay_min', 0);
  rec.set('prep_min', DEFAULT_PREP);
  rec.set('throttle', { per_15_min: 0 });
  rec.set('auto_accept', provider === 'own' || provider === 'manual');
  rec.set('auto_fire', provider === 'own' && kind === 'qr' ? false : true);
  rec.set('menus', []);
  rec.set('commission_bp', 0);
  rec.set('order_fee_minor', 0);
  rec.set('hours', null);
  rec.set('external', ext);
  rec.set('options', { text_guest: provider === 'own', guest_start: true, print_new: false });
  rec.set('sync', {});
  rec.set('agent_asks', {});
  rec.set('version', 0);
  rec.set('sort', util.count(app, 'SELECT COUNT(*) AS n FROM channels WHERE outlet = {:o}', { o: o.id }) * 10);
  if (info.secret === 'ours') {
    once = newSecret();
    rec.set('webhook_secret', L('lib_seal').seal(app, once));
    rec.set('secret_hint', once.slice(-4));
  } else if (info.secret === 'theirs') {
    rec.set('webhook_secret', L('lib_seal').seal(app, given));
    rec.set('secret_hint', given.slice(-4));
  }
  if (Object.keys(creds).length > 0) rec.set('credentials', L('lib_seal').seal(app, JSON.stringify(creds)));
  // A tender named for the platform itself (e.g. a country's own GrabPay tender) is its tender; else the channel gets its own below.
  if (provider !== 'own' && !util.has(p, 'tender')) {
    const pick = (util.jsonOf(o, 'tenders', []) || []).filter((t) => t && t.active !== false && t.kind !== 'cash' && t.code === provider)[0] || null;
    if (pick !== null) rec.set('tender', pick.code);
  }
  applySettings(ctx, rec, p, true);
  if (!util.has(p, 'name')) rec.set('name', kind === 'qr' ? 'Table QR' : provider === 'own' ? 'Online' : info.label);
  app.save(rec);
  if (provider !== 'own') platformTender(app, rec);
  ctx.auditInfo = { collection: 'channels', record: rec.id, outlet: o.id, summary: 'Connected ' + rec.getString('name') + ' (' + info.label + ')' };
  if (kind === 'online' && provider === 'own') L('lib_channels_online').ensure(app, o.id);
  const v = view(app, rec, {});
  if (once !== '') v.secret_once = once;
  return v;
}

/** channels.update: the settings of a channel (hours, prep time, throttle, auto accept, auto fire, price level, commission, tender). */
function updateOp(ctx, p) {
  const util = u();
  const rec = live(ctx, util.req(p, 'channel'));
  expectVersion(rec, p);
  const before = { name: rec.getString('name'), prep_min: rec.getInt('prep_min'), auto_accept: rec.getBool('auto_accept'), auto_fire: rec.getBool('auto_fire'), price_level: rec.getString('price_level'), commission_bp: rec.getFloat('commission_bp') };
  applySettings(ctx, rec, p, false);
  if (util.has(p, 'settings')) {
    const info = providerInfo(rec.getString('provider'));
    rec.set('external', readExternal(info, util.obj(p, 'settings') || {}, util.jsonOf(rec, 'external', {}) || {}));
  }
  bump(ctx.app, rec);
  // Its own tender follows its name; an emptied tender becomes its own again.
  if (rec.getString('provider') !== 'own') platformTender(ctx.app, rec);
  ctx.auditInfo = { collection: 'channels', record: rec.id, outlet: rec.getString('outlet'), summary: 'Changed the settings of ' + rec.getString('name'), before: before, after: { name: rec.getString('name'), prep_min: rec.getInt('prep_min'), auto_accept: rec.getBool('auto_accept'), auto_fire: rec.getBool('auto_fire'), price_level: rec.getString('price_level'), commission_bp: rec.getFloat('commission_bp') } };
  return view(ctx.app, rec, {});
}

/** channels.credentials: replace the credentials (and a provider's signing secret); nothing is answered back. */
function credentialsOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const rec = live(ctx, util.req(p, 'channel'));
  const info = providerInfo(rec.getString('provider'));
  const creds = readCredentials(info, util.obj(p, 'credentials') || {});
  const given = util.str(p, 'secret', '');
  if (Object.keys(creds).length === 0 && given === '') throw util.fail(400, 'Give the new credentials or the signing secret.', 'missing_param', { param: 'credentials' });
  if (Object.keys(creds).length > 0) {
    let cur = {};
    if (rec.getString('credentials') !== '') {
      try {
        cur = JSON.parse(L('lib_seal').unseal(app, rec.getString('credentials'))) || {};
      } catch {
        cur = {};
      }
    }
    rec.set('credentials', L('lib_seal').seal(app, JSON.stringify(Object.assign(cur, creds))));
  }
  if (given !== '') {
    if (info.secret !== 'theirs') throw util.fail(400, info.label + ' signs with a secret this app makes: use channels.rotate-secret.', 'invalid_param', { param: 'secret' });
    rec.set('webhook_secret', L('lib_seal').seal(app, given));
    rec.set('secret_hint', given.slice(-4));
  }
  L('lib_channels_sync').forgetToken(rec.id);
  bump(app, rec);
  ctx.auditInfo = { collection: 'channels', record: rec.id, outlet: rec.getString('outlet'), summary: 'Replaced the credentials of ' + rec.getString('name') };
  return view(app, rec, {});
}

/** channels.rotate-secret: a new webhook secret, answered once; the old one stops working at once. */
function rotateOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const rec = live(ctx, util.req(p, 'channel'));
  const info = providerInfo(rec.getString('provider'));
  if (info.secret !== 'ours') throw util.fail(409, info.label + (info.secret === 'theirs' ? ' gives the signing secret: paste the new one with channels.credentials.' : ' has no webhook secret.'), 'no_secret');
  const once = newSecret();
  rec.set('webhook_secret', L('lib_seal').seal(app, once));
  rec.set('secret_hint', once.slice(-4));
  bump(app, rec);
  ctx.auditInfo = { collection: 'channels', record: rec.id, outlet: rec.getString('outlet'), summary: 'Made a new webhook secret for ' + rec.getString('name') };
  const v = view(app, rec, {});
  v.secret_once = once;
  return v;
}

/** channels.remove: the channel stops taking orders and leaves the lists; its orders and payouts stay. */
function removeOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const rec = live(ctx, util.req(p, 'channel'));
  rec.set('archived', true);
  rec.set('active', false);
  rec.set('webhook_secret', '');
  rec.set('credentials', '');
  rec.set('secret_hint', '');
  bump(app, rec);
  util.exec(app, "UPDATE channel_pushes SET state = 'done', last_error = 'Channel removed' WHERE channel = {:c} AND state IN ('queued', 'failed', 'manual')", { c: rec.id });
  ctx.auditInfo = { collection: 'channels', record: rec.id, outlet: rec.getString('outlet'), summary: 'Removed ' + rec.getString('name') };
  return { removed: rec.id };
}

/** channels.pause: stop orders for 20 or 40 minutes, the rest of the trading day, or until a time. */
function pauseOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const rec = live(ctx, util.req(p, 'channel'));
  const kind = util.oneOf(p, 'for', PAUSES, '20');
  let until = 0;
  if (kind === '20') until = Date.now() + 20 * 60000;
  else if (kind === '40') until = Date.now() + 40 * 60000;
  else if (kind === 'day') until = msOf(endOfDay(app, rec.getString('outlet')));
  else {
    const at = util.req(p, 'until', '2026-11-19T18:30:00Z');
    if (util.isTime(at)) {
      const lt = L('lib_outlets').localTime(app, rec.getString('outlet'));
      let ms = u().utcOf(lt.zone, lt.day, at);
      if (ms <= Date.now()) ms = u().utcOf(lt.zone, util.dayAdd(lt.day, 1), at);
      until = ms;
    } else until = msOf(at);
    if (until <= Date.now()) throw util.fail(400, 'until is a time to come (HH:MM or a timestamp).', 'invalid_param', { param: 'until' });
  }
  rec.set('status', 'paused');
  rec.set('paused_until', new Date(until).toISOString());
  rec.set('pause_kind', kind);
  bump(app, rec);
  L('lib_channels_sync').queuePause(app, rec, true, Math.round((until - Date.now()) / 60000));
  ctx.auditInfo = { collection: 'channels', record: rec.id, outlet: rec.getString('outlet'), summary: 'Paused ' + rec.getString('name') + ' until ' + new Date(until).toISOString() };
  return view(app, rec, {});
}

/** channels.resume: take orders again now. */
function resumeOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const rec = live(ctx, util.req(p, 'channel'));
  const was = rec.getString('status');
  rec.set('status', 'open');
  rec.set('paused_until', '');
  rec.set('pause_kind', '');
  bump(app, rec);
  if (was !== 'open') L('lib_channels_sync').queuePause(app, rec, false, 0);
  ctx.auditInfo = { collection: 'channels', record: rec.id, outlet: rec.getString('outlet'), summary: 'Opened ' + rec.getString('name') + ' again' };
  return view(app, rec, {});
}

/** channels.close: closed until a person opens it again (resume). */
function closeOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const rec = live(ctx, util.req(p, 'channel'));
  rec.set('status', 'closed');
  rec.set('paused_until', '');
  rec.set('pause_kind', '');
  bump(app, rec);
  L('lib_channels_sync').queuePause(app, rec, true, 0);
  ctx.auditInfo = { collection: 'channels', record: rec.id, outlet: rec.getString('outlet'), summary: 'Closed ' + rec.getString('name') };
  return view(app, rec, {});
}

/** channels.delay: minutes added to every quote of the channel (0 clears it). */
function delayOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const rec = live(ctx, util.req(p, 'channel'));
  let n = util.int(p, 'minutes', null, 0, 240);
  const add = util.int(p, 'add', null, -240, 240);
  if (n === null && add === null) throw util.fail(400, 'Give minutes (the delay) or add (minutes more or less).', 'missing_param', { param: 'minutes' });
  if (n === null) n = Math.max(0, Math.min(240, rec.getInt('delay_min') + add));
  rec.set('delay_min', n);
  bump(app, rec);
  ctx.auditInfo = { collection: 'channels', record: rec.id, outlet: rec.getString('outlet'), summary: (n === 0 ? 'No delay on ' : n + ' minutes delay on ') + rec.getString('name') };
  return view(app, rec, {});
}

/** channels.strip: every channel of the outlet with its state, for the strip on the register and the kitchen. */
function stripOp(ctx, p) {
  const util = u();
  const o = outletParam(ctx, p);
  const counts = todayCounts(ctx.app, o.id);
  const all = util.findMany(ctx.app, 'channels', 'outlet = {:o} && archived = false && active = true', 'sort,created', 0, { o: o.id });
  return {
    outlet: o.id,
    now: util.nowIso(),
    channels: all.map((r) => {
      const st = isOpenRec(ctx.app, r);
      const c = counts[r.id] || { orders: 0, waiting: 0, total_minor: 0 };
      return { id: r.id, name: r.getString('name'), kind: r.getString('kind'), provider: r.getString('provider'), status: r.getString('status'), open: st.open, reason: st.reason, until: st.until, pause_kind: r.getString('pause_kind'), delay_min: r.getInt('delay_min'), quote_min: quoteMin(r), orders: c.orders, waiting: c.waiting, version: r.getInt('version') };
    }),
  };
}

/** channels.menu: the menu as the channel sells it (its price level, what is 86), with the references platforms use. */
function menuOp(ctx, p) {
  const util = u();
  const rec = seen(ctx, util.req(p, 'channel'));
  return L('lib_channels_sync').menuOf(ctx.app, rec);
}

/**
 * channels.publish: send the menu, prices and hours to the channel. Through
 * the adapter where the provider has an API (plain code); else your AI agent
 * is asked to publish it with its own tools (channel_publish). From your AI
 * agent this is a proposal.
 */
function publishOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const rec = live(ctx, util.req(p, 'channel'));
  const info = providerInfo(rec.getString('provider'));
  if (rec.getString('provider') === 'own') throw util.fail(409, 'Your own ordering pages read the menu live: nothing to publish.', 'nothing_to_publish');
  if (ctx.dryRun) return { channel: rec.id, dry_run: true };
  if (info.menu && rec.getString('provider') !== 'manual' && (rec.getString('provider') !== 'webhook' || (util.jsonOf(rec, 'external', {}) || {}).callback_url)) {
    const r = L('lib_channels_sync').queueMenu(app, rec, ctx.name || '');
    const sent = L('lib_channels_sync').runChannel(app, rec.id);
    ctx.auditInfo = { collection: 'channels', record: rec.id, outlet: rec.getString('outlet'), summary: 'Published the menu to ' + rec.getString('name') };
    return { channel: view(app, app.findRecordById('channels', rec.id), {}), push: r, sent: sent, asked: false };
  }
  const note = util.text(p, 'note', 1000, '');
  const s = util.jsonOf(rec, 'sync', {}) || {};
  s.menu_status = 'agent';
  s.menu_note = '';
  rec.set('sync', s);
  app.save(rec);
  const a = L('lib_agent').ask(ctx, rec, 'channel_publish', { note: note, defer: true });
  ctx.auditInfo = { collection: 'channels', record: rec.id, outlet: rec.getString('outlet'), summary: 'Asked your AI agent to publish the menu to ' + rec.getString('name') };
  return { channel: view(app, app.findRecordById('channels', rec.id), {}), asked: a.asked === true || a.waiting === true, open: a.open === true };
}

/** channels.publish-done: the menu was published by hand or by your AI agent (or could not be). */
function publishDoneOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const rec = live(ctx, util.req(p, 'channel'));
  const ok = util.oneOf(p, 'result', ['published', 'failed'], 'published') === 'published';
  const note = util.squash(util.text(p, 'note', 1000, ''));
  const s = util.jsonOf(rec, 'sync', {}) || {};
  s.menu_status = ok ? 'published' : 'failed';
  s.menu_note = note;
  if (ok) {
    s.menu_at = util.nowIso();
    s.menu_items = L('lib_channels_sync').menuOf(app, rec).items.length;
  }
  rec.set('sync', s);
  app.save(rec);
  L('lib_agent').end(app, rec, 'channel_publish', ok ? 'done' : 'failed', note);
  ctx.auditInfo = { collection: 'channels', record: rec.id, outlet: rec.getString('outlet'), summary: (ok ? 'Menu published to ' : 'Menu not published to ') + rec.getString('name') + (note !== '' ? ': ' + note : '') };
  return view(app, app.findRecordById('channels', rec.id), {});
}

/** channels.sync-now: send what is waiting for this channel now (status, 86, menu, pause). */
function syncNowOp(ctx, p) {
  const util = u();
  const rec = live(ctx, util.req(p, 'channel'));
  util.exec(ctx.app, "UPDATE channel_pushes SET state = 'queued', next_at = '' WHERE channel = {:c} AND state IN ('failed', 'gave_up')", { c: rec.id });
  const sent = L('lib_channels_sync').runChannel(ctx.app, rec.id);
  return { channel: view(ctx.app, ctx.app.findRecordById('channels', rec.id), {}), sent: sent };
}

/** channels.push-done: a change made by hand on a platform tablet (a manual channel) is done. */
function pushDoneOp(ctx, p) {
  const util = u();
  const push = util.byId(ctx.app, 'channel_pushes', util.req(p, 'push'));
  if (push === null) throw util.fail(404, 'No such update.', 'not_found', { param: 'push' });
  L('lib_outlets').mustSee(ctx, push.getString('outlet'));
  if (push.getString('state') !== 'manual' && push.getString('state') !== 'failed' && push.getString('state') !== 'gave_up') return { push: push.id, state: push.getString('state') };
  push.set('state', 'done');
  push.set('done_by', util.clip(ctx.name || '', 120));
  push.set('sent_at', util.nowIso());
  ctx.app.save(push);
  ctx.auditInfo = { collection: 'channel_pushes', record: push.id, outlet: push.getString('outlet'), summary: 'Done by hand: ' + push.getString('label') };
  return { push: push.id, state: 'done' };
}

/** Retry of channel_publish (kernel agent.retry): only on a channel that is not removed. */
function mayAskPublish(ctx, rec) {
  if (rec.getBool('archived')) throw u().fail(409, 'That channel was removed.', 'archived');
}

/* ------------------------------------------------------------ contract */

function intake(app, channelId, normalized) {
  return L('lib_channels_orders').intake(app, channelId, normalized);
}

function status(app, orderId, st) {
  return L('lib_channels_orders').status(app, orderId, st);
}

function on86(app, itemId, available) {
  return L('lib_channels_sync').on86(app, itemId, available);
}

module.exports = {
  platformTender: platformTender,
  ownTenderCode: ownTenderCode,
  KINDS: KINDS,
  PROVIDERS: PROVIDERS,
  LEVELS: LEVELS,
  DEFAULT_PREP: DEFAULT_PREP,
  adapter: adapter,
  providerInfo: providerInfo,
  ref: ref,
  seen: seen,
  live: live,
  sysCtx: sysCtx,
  msOf: msOf,
  iso: iso,
  hoursOf: hoursOf,
  inHours: inHours,
  nextOpen: nextOpen,
  endOfDay: endOfDay,
  isOpenRec: isOpenRec,
  isOpen: isOpen,
  quoteMin: quoteMin,
  menuChannel: menuChannel,
  base: base,
  view: view,
  todayCounts: todayCounts,
  listOp: listOp,
  getOp: getOp,
  providersOp: providersOp,
  connectOp: connectOp,
  updateOp: updateOp,
  credentialsOp: credentialsOp,
  rotateOp: rotateOp,
  removeOp: removeOp,
  pauseOp: pauseOp,
  resumeOp: resumeOp,
  closeOp: closeOp,
  delayOp: delayOp,
  stripOp: stripOp,
  menuOp: menuOp,
  publishOp: publishOp,
  publishDoneOp: publishDoneOp,
  syncNowOp: syncNowOp,
  pushDoneOp: pushDoneOp,
  mayAskPublish: mayAskPublish,
  intake: intake,
  status: status,
  on86: on86,
  SETTINGS_KEYS: SETTINGS_KEYS,
};
