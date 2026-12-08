/// <reference path="../pb_data/types.d.ts" />
/** SCRATCH ONLY (guests-reach tests). Never shipped. */
function cron(ctx, p) {
  ctx.audited = true;
  const job = String(p.job);
  if (job === 'reach_send') return require(`${__hooks}/lib_reach.js`).minute(ctx.app);
  if (job === 'reach_journeys') return require(`${__hooks}/lib_journeys.js`).runDue(ctx.app);
  if (job === 'reach_replies') return { revoked: require(`${__hooks}/lib_messaging.js`).syncInbound(ctx.app) };
  if (job === 'guests_nightly') return { changed: require(`${__hooks}/lib_guests.js`).daily(ctx.app) };
  if (job === 'deferred') return { sent: require(`${__hooks}/lib_agent.js`).sendDeferred(ctx.app) };
  throw new Error('unknown job ' + job);
}
function slowShift(ctx, p) {
  ctx.audited = true;
  return require(`${__hooks}/lib_reach.js`).noteSlowShift(ctx.app, { outlet: p.outlet, day: p.day, period: p.period || 'Dinner', booked_covers: p.booked || 4, capacity: p.capacity || 60 });
}
function booking(ctx, p) {
  ctx.audited = true;
  const u = require(`${__hooks}/lib_util.js`);
  const r = u.newRecord(ctx.app, 'bookings');
  r.set('outlet', p.outlet);
  r.set('guest', p.guest);
  r.set('day', p.day);
  r.set('time', '19:00');
  r.set('name', 'Test guest');
  r.set('source', 'phone');
  r.set('party', 2);
  r.set('status', p.status);
  ctx.app.save(r);
  return { id: r.id };
}
function age(ctx, p) {
  ctx.audited = true;
  const u = require(`${__hooks}/lib_util.js`);
  const field = p.field || 'created';
  const at = new Date(Date.now() - Number(p.minutes) * 60000).toISOString().replace('T', ' ');
  if (!/^[a-z_]+$/.test(p.collection) || !/^[a-z_]+$/.test(field)) throw new Error('bad name');
  u.exec(ctx.app, 'UPDATE ' + p.collection + ' SET [[' + field + ']] = {:t} WHERE id = {:id}', { t: at, id: p.record });
  return { at: at };
}
function set(ctx, p) {
  ctx.audited = true;
  const r = ctx.app.findRecordById(p.collection, p.record);
  const f = typeof p.fields === 'string' ? JSON.parse(p.fields) : p.fields;
  for (const k of Object.keys(f)) r.set(k, f[k]);
  ctx.app.save(r);
  return { id: r.id };
}
function mock(ctx) {
  return { requests: JSON.parse($app.store().get('mock_reqs') || '[]') };
}
function mockReset(ctx, p) {
  ctx.audited = true;
  $app.store().set('mock_reqs', '[]');
  $app.store().set('mock_inbound', typeof p.inbound === 'string' && p.inbound !== '' ? p.inbound : JSON.stringify(p.inbound || []));
  return { ok: true };
}
function ageAsk(ctx, p) {
  const ag = require(`${__hooks}/lib_agent.js`);
  const t = ag.def(p.job);
  const rec = ctx.app.findRecordById(t.collection, p.record);
  const all = JSON.parse(rec.getString('agent_asks') || '{}');
  const at = new Date(Date.now() - Number(p.hours) * 3600000).toISOString();
  all[p.job].asked_at = at;
  rec.set('agent_asks', all);
  ctx.app.save(rec);
  require(`${__hooks}/lib_util.js`).exec(ctx.app, 'UPDATE asks SET asked_at = {:t} WHERE job = {:j} AND record = {:r}', { t: at, j: p.job, r: p.record });
  ctx.audited = true;
  return { asked_at: at };
}
function send(ctx, p) {
  ctx.audited = true;
  return require(`${__hooks}/lib_messaging.js`).send(ctx.app, { outlet: p.outlet || '', guest: p.guest || null, channel: p.channel, to: p.to || '', purpose: p.purpose, template: p.template || '', text: p.text || '', vars: { party: 2, day: '2026-11-20', time: '19:30' } }, { queue: p.queue === 'true' });
}
function get(ctx, p) {
  if (!/^[a-z_]+$/.test(p.collection) || !/^[a-z_]+$/.test(p.field)) throw new Error('bad name');
  const r = ctx.app.findFirstRecordByData(p.collection, p.field, p.value);
  return JSON.parse(JSON.stringify(r));
}
function recompute(ctx) {
  ctx.audited = true;
  const G = require(`${__hooks}/lib_guests.js`);
  let n = 0;
  for (const g of ctx.app.findRecordsByFilter('guests', 'deleted = false', '', 0, 0)) {
    G.recompute(ctx.app, g.id);
    require(`${__hooks}/lib_loyalty.js`).refresh(ctx.app, g.id);
    n++;
  }
  return { n: n };
}
function emit(ctx, p) {
  ctx.audited = true;
  return { results: require(`${__hooks}/lib_events.js`).emit(ctx, String(p.event), typeof p.payload === 'string' ? JSON.parse(p.payload) : p.payload) };
}
function words(ctx, p) {
  const m = require(`${__hooks}/lib_messaging.js`);
  const out = {};
  for (const loc of String(p.locales).split(',')) out[loc] = m.dayWords(p.day, loc) + ' | ' + m.timeWords(p.time, loc);
  return out;
}

module.exports = { words: words, emit: emit, recompute: recompute, get: get, send: send, cron: cron, slowShift: slowShift, booking: booking, age: age, set: set, mock: mock, mockReset: mockReset, ageAsk: ageAsk };
