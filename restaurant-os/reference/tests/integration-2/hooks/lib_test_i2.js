/// <reference path="../pb_data/types.d.ts" />
/** SCRATCH ONLY (integration-2 tests). Never shipped. */
function u() {
  return require(`${__hooks}/lib_util.js`);
}
function outlet(app) {
  return u().findMany(app, 'outlets', '1=1', 'created', 1)[0].id;
}
function now(ctx, p) {
  const B = require(`${__hooks}/lib_bookings.js`);
  return B.nowAt(ctx.app, outlet(ctx.app), Date.parse(String(p.at)));
}
function avail(ctx, p) {
  const B = require(`${__hooks}/lib_bookings.js`);
  return B.availability(ctx.app, outlet(ctx.app), { day: p.day, party: Number(p.party || 2), mode: p.mode || 'in_house', nowMs: Date.parse(String(p.at)) });
}
function cron(ctx, p) {
  const c = require(`${__hooks}/lib_bookings_cron.js`);
  const ms = Date.parse(String(p.at));
  ctx.audited = true;
  return p.job === 'hourly' ? { ran: c.hourly(ctx.app, ms) } : { ran: c.minute(ctx.app, ms) };
}
function messages(ctx, p) {
  const f = p.ref ? 'ref_id = {:r}' : '1=1';
  return u()
    .findMany(ctx.app, 'messages', f, 'created', 0, { r: p.ref || '' })
    .map((m) => ({ id: m.id, channel: m.getString('channel'), template: m.getString('template'), status: m.getString('status'), error: m.getString('error'), body: m.getString('body'), ref_id: m.getString('ref_id'), purpose: m.getString('purpose') }));
}
function words(ctx, p) {
  const M = require(`${__hooks}/lib_messaging.js`);
  return { money: M.moneyWords(Number(p.minor || 0), p.currency || 'MYR', p.locale || 'en'), day: p.day ? M.dayWords(p.day, p.locale || 'en') : '', time: p.time ? M.timeWords(p.time, p.locale || 'en') : '' };
}
function booking(ctx, p) {
  const r = ctx.app.findRecordById('bookings', p.booking);
  return { id: r.id, day: r.getString('day'), time: r.getString('time'), end: r.getString('end'), starts_at: r.getString('starts_at'), ends_at: r.getString('ends_at'), status: r.getString('status'), reminders: u().jsonOf(r, 'reminders', {}), tables: u().jsonOf(r, 'tables', []) };
}
function notes(ctx, p) {
  return u()
    .findMany(ctx.app, 'notifications', p.kind ? 'kind = {:k}' : '1=1', '-created', 50, { k: p.kind || '' })
    .map((n) => ({ id: n.id, kind: n.getString('kind'), title: n.getString('title'), member: n.getString('member') }));
}
function checked(ctx) {
  const r = u().findOne(ctx.app, 'booking_settings', 'outlet = {:o}', { o: outlet(ctx.app) });
  return r === null ? {} : u().jsonOf(r, 'checked', {}) || {};
}
function exception(ctx, p) {
  const util = u();
  const o = outlet(ctx.app);
  const r = util.newRecord(ctx.app, 'exceptions');
  r.set('outlet', o);
  r.set('day', require(`${__hooks}/lib_outlets.js`).today(ctx.app, o));
  r.set('kind', p.kind);
  r.set('label', p.label || 'Test');
  r.set('amount_minor', 0);
  r.set('over', true);
  ctx.app.save(r);
  ctx.audited = true;
  return { id: r.id };
}
module.exports = { exception: exception, checked: checked, now: now, avail: avail, cron: cron, messages: messages, words: words, booking: booking, notes: notes };
