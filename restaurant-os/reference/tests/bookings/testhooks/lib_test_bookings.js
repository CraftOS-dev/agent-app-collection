/// <reference path="../pb_data/types.d.ts" />
/** SCRATCH ONLY (bookings tests). Never shipped. */
function u() {
  return require(`${__hooks}/lib_util.js`);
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
    .map((m) => ({ id: m.id, channel: m.getString('channel'), to: m.getString('to'), template: m.getString('template'), status: m.getString('status'), error: m.getString('error'), ref_id: m.getString('ref_id'), vars: u().jsonOf(m, 'vars', {}) }));
}
function slow(ctx) {
  return u()
    .findMany(ctx.app, 'slow_shifts', '1=1', 'created', 0)
    .map((m) => ({ id: m.id, day: m.getString('day'), period: m.getString('period'), booked_covers: m.getInt('booked_covers'), capacity: m.getInt('capacity'), fill_pct: m.getFloat('fill_pct') }));
}
function block(ctx, p) {
  $app.store().set('ro_test_block_' + p.channel, p.on === true);
  ctx.audited = true;
  return { ok: true };
}
function ageCheck(ctx, p) {
  const r = ctx.app.findRecordById('bookings', p.booking);
  const t = Date.parse(r.getString('seated_at').replace(' ', 'T'));
  r.set('seated_at', new Date(t - Number(p.minutes) * 60000).toISOString());
  ctx.app.save(r);
  ctx.audited = true;
  return { seated_at: r.getString('seated_at') };
}
function notes(ctx) {
  return u()
    .findMany(ctx.app, 'notifications', "kind ~ 'booking'", 'created', 0)
    .map((n) => ({ kind: n.getString('kind'), title: n.getString('title'), ref: n.getString('ref'), member: n.getString('member') }));
}
function check(ctx, p) {
  const r = ctx.app.findRecordById('checks', p.check);
  return { id: r.id, booking: r.getString('booking'), guest: r.getString('guest'), table: r.getString('table'), covers: r.getInt('covers'), source: r.getString('source'), note: r.getString('note'), status: r.getString('status') };
}
function ageCreated(ctx, p) {
  const r = ctx.app.findRecordById('bookings', p.booking);
  const t = Date.parse(r.getString('created').replace(' ', 'T')) - Number(p.minutes) * 60000;
  u().exec(ctx.app, 'UPDATE bookings SET created = {:c} WHERE id = {:id}', { c: new Date(t).toISOString().replace('T', ' '), id: r.id });
  ctx.audited = true;
  return { created: new Date(t).toISOString() };
}
module.exports = { check: check, ageCreated: ageCreated, cron: cron, messages: messages, slow: slow, block: block, ageCheck: ageCheck, notes: notes };
