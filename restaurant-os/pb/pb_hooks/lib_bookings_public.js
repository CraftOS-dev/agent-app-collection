/// <reference path="../pb_data/types.d.ts" />
/**
 * The public booking and waitlist pages (cat_bookings_public.js): no sign-in,
 * reached by the outlet's public address (its slug) and, once booked or
 * joined, by an unguessable token. Each answer carries only what the page
 * shows: the outlet's public facts, the free times (never tables, covers or
 * other guests), and the guest's own booking or place in line. Rate limits per
 * address come from the bookings migration; one phone number holds at most
 * four bookings to come at an outlet.
 *
 * Online bookings go through the same engine as people's (lib_bookings.place
 * in mode online): online tables only, pacing and the lead time enforced,
 * parties up to the shift's online maximum.
 */

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}
function B() {
  return L('lib_bookings');
}
function O() {
  return L('lib_bookings_ops');
}

const MAX_OPEN_PER_PHONE = 4;
const NOT_FOUND = 'There is no booking page at this address.';

/** The active outlet behind a public address. */
function outletBySlug(app, slug) {
  const util = u();
  const s = util.slug(String(slug || ''));
  const o = s === '' ? null : util.findOne(app, 'outlets', 'public_slug = {:s} && active = true', { s: s });
  if (o === null) throw util.fail(404, NOT_FOUND, 'not_found');
  return o;
}

function outletFacts(o) {
  return { name: o.getString('name'), address: o.getString('address'), city: o.getString('city'), phone: o.getString('phone'), currency: o.getString('currency'), locale: o.getString('locale'), timezone: o.getString('timezone'), language: L('lib_i18n').outletLanguage(o), slug: o.getString('public_slug') };
}

function guestCtx(ctx) {
  return Object.assign({}, ctx, { name: 'Online guest' });
}

/* ---------------------------------------------------------- the booking page */

/** book.page: what the booking page needs to open. */
function pageOp(ctx, p) {
  const util = u();
  const o = outletBySlug(ctx.app, util.req(p, 'slug'));
  const s = B().settingsOf(ctx.app, o.id);
  const shifts = B()
    .shiftsOf(ctx.app, o.id, false)
    .filter((x) => x.online);
  const maxParty = shifts.reduce((m, x) => Math.max(m, x.max_party > 0 ? x.max_party : 12), 0);
  const now = B().nowAt(ctx.app, o.id);
  // After midnight, last night's late shift is "today" only while its seatings are still to come.
  const today = now.day === now.cal_day || B().shiftsOn(shifts, now.day).some((x) => B().stopOf(x) >= now.min) ? now.day : now.cal_day;
  const dep = s.policies.deposit;
  return {
    outlet: outletFacts(o),
    on: s.public.on && shifts.length > 0,
    today: today,
    last_day: util.dayAdd(now.day, s.public.days_ahead),
    lead_min: s.public.lead_min,
    note: s.public.note,
    max_party: maxParty,
    weekdays: shifts.reduce((all, x) => all.concat(x.days.filter((d) => all.indexOf(d) < 0)), []),
    occasions: B().OCCASIONS,
    allergens: L('lib_countries').allergens(o.getString('allergen_list'), L('lib_i18n').outletLanguage(o)),
    deposit: dep.on ? { min_party: dep.min_party, amount_minor: dep.amount_minor, per: dep.per, currency: o.getString('currency') } : null,
    cancel_hours: s.policies.cancel_hours,
    waitlist: s.public.waitlist,
  };
}

function marketingConsent(ctx, p, phone, email) {
  if (!u().bool(p, 'marketing', false)) return {};
  let ip = '';
  try {
    ip = ctx.e ? String(ctx.e.realIP() || '') : '';
  } catch {
    ip = '';
  }
  const channels = [];
  if (phone !== '') channels.push('sms', 'whatsapp');
  if (email !== '') channels.push('email');
  return { marketing: { granted: true, channels: channels, at: u().nowIso(), source: 'booking page', proof: ip } };
}

/** book.create: a guest books on the public page. */
function createOp(ctx, p) {
  const util = u();
  const o = outletBySlug(ctx.app, util.req(p, 'slug'));
  const s = B().settingsOf(ctx.app, o.id);
  if (!s.public.on) throw util.fail(409, 'This restaurant takes bookings by phone for now.', 'closed');
  const day = util.day(p, 'day', '');
  if (day === '') throw util.fail(400, 'Pick a day.', 'missing_param', { param: 'day' });
  const now = B().nowAt(ctx.app, o.id);
  if (day < now.day || day > util.dayAdd(now.day, s.public.days_ahead)) throw util.fail(409, 'Pick a day from today to ' + util.dayAdd(now.day, s.public.days_ahead) + '.', 'not_available', { reason: 'day' });
  const name = util.squash(util.text(p, 'name', 120, ''));
  if (name === '') throw util.fail(400, 'Your name, please.', 'missing_param', { param: 'name' });
  const phone = O().phoneOf(p);
  const email = O().emailOf(p);
  if (phone === '' && email === '') throw util.fail(400, 'A phone number or an email, so the restaurant can reach you.', 'missing_param', { param: 'phone' });
  if (phone !== '') {
    const digits = phone.replace(/[^0-9]/g, '');
    const open = util.rows(ctx.app, "SELECT phone FROM bookings WHERE outlet = {:o} AND day >= {:d} AND status IN ('booked', 'confirmed') AND phone != ''", { phone: '' }, { o: o.id, d: now.day }).filter((r) => r.phone.replace(/[^0-9]/g, '') === digits).length;
    if (open >= MAX_OPEN_PER_PHONE) throw util.fail(409, 'This phone number holds ' + open + ' bookings already. Call the restaurant for more.', 'too_many');
  }
  const r = O().create(guestCtx(ctx), {
    outlet: o,
    day: day,
    time: O().timeOf(p, 'time', true),
    party: O().partyOf(p, true),
    name: name,
    phone: phone,
    email: email,
    guest: '',
    tables: undefined,
    force: false,
    mode: 'online',
    source: 'online',
    note: util.clip(util.squash(util.text(p, 'note', 500, '')), 500),
    occasion: O().occasionOf(p),
    allergies: O().allergiesOf(p),
    keep_allergies: util.bool(p, 'keep_allergies', false) === true,
    consent: marketingConsent(ctx, p, phone, email),
  });
  ctx.name = 'Online guest';
  ctx.auditInfo = { collection: 'bookings', record: r.id, outlet: o.id, summary: 'Booked online: ' + r.getString('name') + ', ' + r.getInt('party') + ', ' + day + ' ' + r.getString('time') };
  return publicView(ctx.app, r, o);
}

function byToken(app, token) {
  const util = u();
  const t = String(token || '').trim();
  const r = t.length >= 20 ? util.findOne(app, 'bookings', 'token = {:t}', { t: t }) : null;
  if (r === null) throw util.fail(404, 'This booking link does not work. Check the link in your message.', 'not_found');
  return r;
}

/** What the guest sees of their own booking (and what they may still do). */
function publicView(app, r, outlet) {
  const util = u();
  const o = outlet || app.findRecordById('outlets', r.getString('outlet'));
  const s = B().settingsOf(app, o.id);
  const starts = B().msOf(r.getString('starts_at'));
  const until = starts - s.policies.cancel_hours * 3600000;
  const open = B().WAITING.indexOf(r.getString('status')) >= 0 && r.getString('status') !== 'late';
  const dep = util.jsonOf(r, 'deposit', { status: 'none' }) || { status: 'none' };
  return {
    token: r.getString('token'),
    name: r.getString('name'),
    phone: r.getString('phone'),
    email: r.getString('email'),
    party: r.getInt('party'),
    day: r.getString('day'),
    // The calendar day the guest comes (a late shift's 01:30 is the morning after its day).
    cal_day: Number.isNaN(starts) ? r.getString('day') : util.localAt(o.getString('timezone') || util.zoneOf(app, o.id), starts).day,
    time: r.getString('time'),
    end: r.getString('end'),
    status: r.getString('status'),
    occasion: r.getString('occasion'),
    note: r.getString('note'),
    allergies: util.jsonOf(r, 'allergies', { codes: [], note: '' }),
    starts_at: r.getString('starts_at'),
    ends_at: r.getString('ends_at'),
    deposit: dep.status === 'none' ? null : { status: dep.status, amount_minor: dep.amount_minor || 0, currency: dep.currency || o.getString('currency') },
    outlet: outletFacts(o),
    can_change: open && Date.now() < until,
    can_cancel: open && Date.now() < until,
    can_confirm: r.getString('status') === 'booked' && Date.now() < starts,
    change_until: Number.isNaN(until) ? '' : new Date(until).toISOString(),
    cancel_hours: s.policies.cancel_hours,
  };
}

/** book.get */
function getOp(ctx, p) {
  return publicView(ctx.app, byToken(ctx.app, u().req(p, 'token')), null);
}

function mustChange(app, r) {
  const v = publicView(app, r, null);
  if (!v.can_change) throw u().fail(409, B().WAITING.indexOf(r.getString('status')) < 0 ? 'This booking is ' + r.getString('status').replace('_', ' ') + '.' : 'Changes close ' + v.cancel_hours + ' hours before the time. Call the restaurant.', 'too_late', { phone: v.outlet.phone });
}

/** book.change: a new day, time or party size, if still free online. */
function changeOp(ctx, p) {
  const util = u();
  const r0 = byToken(ctx.app, util.req(p, 'token'));
  mustChange(ctx.app, r0);
  const o = ctx.app.findRecordById('outlets', r0.getString('outlet'));
  const s = B().settingsOf(ctx.app, o.id);
  const day = util.day(p, 'day', r0.getString('day'));
  const now = B().nowAt(ctx.app, o.id);
  if (day < now.day || day > util.dayAdd(now.day, s.public.days_ahead)) throw util.fail(409, 'Pick a day from today to ' + util.dayAdd(now.day, s.public.days_ahead) + '.', 'not_available', { reason: 'day' });
  const time = O().timeOf(p, 'time', false) || r0.getString('time');
  const party = O().partyOf(p, false) || r0.getInt('party');
  const c0 = Object.assign(guestCtx(ctx), { isAgent: false });
  let moved = false;
  O().tx(c0, (c, t) => {
    const r = t.findRecordById('bookings', r0.id);
    const cx = B().dayContext(t, o.id, day);
    const placed = B().place(cx, { time: time, party: party, mode: 'online', exclude: r.id, excludeCovers: day === r.getString('day') ? r.getInt('party') : 0 });
    moved = day !== r.getString('day') || time !== r.getString('time');
    r.set('day', day);
    r.set('time', time);
    r.set('party', party);
    r.set('end', placed.end);
    r.set('shift', placed.shift.id);
    r.set('tables', placed.tables);
    r.set('starts_at', new Date(B().instant(t, o.id, day, B().svcIn(cx.night, time))).toISOString());
    r.set('ends_at', new Date(B().instant(t, o.id, day, B().svcIn(cx.night, time) + placed.turn)).toISOString());
    if (moved) {
      const rem = util.jsonOf(r, 'reminders', {}) || {};
      r.set('reminders', rem.confirm ? { confirm: rem.confirm } : {});
    }
    t.save(r);
  });
  const r = ctx.app.findRecordById('bookings', r0.id);
  if (moved) {
    try {
      L('lib_bookings_cron').deliverBooking(ctx.app, r.id, 'changed:' + day + 'T' + time);
    } catch (err) {
      console.error('[ro] booking change message failed:', err);
    }
  }
  ctx.name = 'Online guest';
  ctx.auditInfo = { collection: 'bookings', record: r.id, outlet: o.id, summary: 'Changed online: ' + r.getString('name') + ', ' + party + ', ' + day + ' ' + time };
  return publicView(ctx.app, r, o);
}

/** book.cancel */
function cancelOp(ctx, p) {
  const util = u();
  const r = byToken(ctx.app, util.req(p, 'token'));
  mustChange(ctx.app, r);
  r.set('status', 'cancelled');
  r.set('status_at', util.nowIso());
  r.set('offer', null);
  ctx.app.save(r);
  L('lib_events').emit(guestCtx(ctx), 'booking.cancelled', { booking: B().view(ctx.app, r, null, false) });
  ctx.name = 'Online guest';
  ctx.auditInfo = { collection: 'bookings', record: r.id, outlet: r.getString('outlet'), summary: 'Cancelled online: ' + r.getString('name') + ', ' + r.getString('day') + ' ' + r.getString('time') };
  return publicView(ctx.app, r, null);
}

/** book.confirm: the guest says they are coming (from the reminder's link). */
function confirmOp(ctx, p) {
  const util = u();
  const r = byToken(ctx.app, util.req(p, 'token'));
  if (r.getString('status') !== 'booked' && r.getString('status') !== 'confirmed') throw util.fail(409, 'This booking is ' + r.getString('status').replace('_', ' ') + '.', 'conflict');
  if (r.getString('status') === 'booked') {
    r.set('status', 'confirmed');
    r.set('status_at', util.nowIso());
    ctx.app.save(r);
  }
  ctx.name = 'Online guest';
  ctx.auditInfo = { collection: 'bookings', record: r.id, outlet: r.getString('outlet'), summary: 'Confirmed online: ' + r.getString('name') };
  return publicView(ctx.app, r, null);
}

/* --------------------------------------------------------- the waitlist page */

/** Is a shift running now (from half an hour before the first seating to an hour after the last)? */
function serving(app, o) {
  const now = B().nowAt(app, o.id);
  return B()
    .shiftsOn(B().shiftsOf(app, o.id, false), now.day)
    .some((s) => now.min >= B().startOf(s) - 30 && now.min <= B().stopOf(s) + 60);
}

/** wait.page */
function waitPageOp(ctx, p) {
  const util = u();
  const o = outletBySlug(ctx.app, util.req(p, 'slug'));
  const s = B().settingsOf(ctx.app, o.id);
  const on = s.public.waitlist && serving(ctx.app, o);
  const quotes = {};
  if (on) for (const n of [2, 4]) quotes[n] = L('lib_bookings_wait').suggest(ctx.app, o.id, n, Date.now(), '').quote_min;
  const waiting = util.count(ctx.app, "SELECT COUNT(*) AS n FROM waitlist WHERE outlet = {:o} AND day = {:d} AND status IN ('waiting', 'notified')", { o: o.id, d: B().nowAt(ctx.app, o.id).day });
  return { outlet: outletFacts(o), on: on, enabled: s.public.waitlist, waiting: waiting, quotes: quotes, max_party: 20 };
}

/** wait.join */
function waitJoinOp(ctx, p) {
  const util = u();
  const o = outletBySlug(ctx.app, util.req(p, 'slug'));
  const s = B().settingsOf(ctx.app, o.id);
  if (!s.public.waitlist || !serving(ctx.app, o)) throw util.fail(409, 'The waitlist is not open right now.', 'closed');
  const name = util.squash(util.text(p, 'name', 120, ''));
  if (name === '') throw util.fail(400, 'Your name, please.', 'missing_param', { param: 'name' });
  const phone = O().phoneOf(p);
  if (phone === '') throw util.fail(400, 'Your phone number, for the text when your table is ready.', 'missing_param', { param: 'phone' });
  const party = util.int(p, 'party', null, 1, 20);
  if (party === null) throw util.fail(400, 'How many of you?', 'missing_param', { param: 'party' });
  const digits = phone.replace(/[^0-9]/g, '');
  const day = B().nowAt(ctx.app, o.id).day;
  const dup = util.rows(ctx.app, "SELECT id, phone, token FROM waitlist WHERE outlet = {:o} AND day = {:d} AND status IN ('waiting', 'notified')", { id: '', phone: '', token: '' }, { o: o.id, d: day }).filter((r) => r.phone.replace(/[^0-9]/g, '') === digits);
  if (dup.length > 0) throw util.fail(409, 'This phone number is on the list already.', 'already_waiting');
  const c = guestCtx(ctx);
  const r = L('lib_bookings_wait').add(c, o.id, { name: name, phone: phone, party: party, quote_min: null, note: util.clip(util.squash(util.text(p, 'note', 300, '')), 300), source: 'remote' });
  ctx.name = 'Online guest';
  ctx.auditInfo = { collection: 'waitlist', record: r.id, outlet: o.id, summary: 'Joined the waitlist online: ' + name + ', ' + party };
  return waitView(ctx.app, r, o);
}

function waitByToken(app, token) {
  const util = u();
  const t = String(token || '').trim();
  const r = t.length >= 20 ? util.findOne(app, 'waitlist', 'token = {:t}', { t: t }) : null;
  if (r === null) throw util.fail(404, 'This waitlist link does not work.', 'not_found');
  return r;
}

function waitView(app, r, outlet) {
  const o = outlet || app.findRecordById('outlets', r.getString('outlet'));
  const open = L('lib_bookings_wait').OPEN.indexOf(r.getString('status')) >= 0;
  return {
    token: r.getString('token'),
    name: r.getString('name'),
    party: r.getInt('party'),
    status: r.getString('status'),
    quote_min: r.getInt('quote_min'),
    quoted_at: r.getString('quoted_at'),
    notified_at: r.getString('notified_at'),
    position: open ? L('lib_bookings_wait').position(app, r) : 0,
    outlet: outletFacts(o),
    now: u().nowIso(),
  };
}

/** wait.status */
function waitStatusOp(ctx, p) {
  return waitView(ctx.app, waitByToken(ctx.app, u().req(p, 'token')), null);
}

/** wait.leave */
function waitLeaveOp(ctx, p) {
  const util = u();
  const r = waitByToken(ctx.app, util.req(p, 'token'));
  if (L('lib_bookings_wait').OPEN.indexOf(r.getString('status')) < 0) throw util.fail(409, 'You are not on the list any more.', 'conflict');
  r.set('status', 'left');
  r.set('left_at', util.nowIso());
  ctx.app.save(r);
  ctx.name = 'Online guest';
  ctx.auditInfo = { collection: 'waitlist', record: r.id, outlet: r.getString('outlet'), summary: 'Left the waitlist online: ' + r.getString('name') };
  return waitView(ctx.app, r, null);
}

module.exports = { outletBySlug: outletBySlug, pageOp: pageOp, createOp: createOp, getOp: getOp, changeOp: changeOp, cancelOp: cancelOp, confirmOp: confirmOp, waitPageOp: waitPageOp, waitJoinOp: waitJoinOp, waitStatusOp: waitStatusOp, waitLeaveOp: waitLeaveOp, publicView: publicView };
