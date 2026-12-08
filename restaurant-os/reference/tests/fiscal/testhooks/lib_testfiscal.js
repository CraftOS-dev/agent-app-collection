/// <reference path="../pb_data/types.d.ts" />
/** SCRATCH ONLY (fiscal builder tests). Never shipped. */
function age(ctx, p) {
  const e = ctx.app.findRecordById('einvoices', p.einvoice);
  const ms = Date.parse(e.getString('validated_at').replace(' ', 'T')) - Number(p.hours) * 3600000;
  e.set('validated_at', new Date(ms).toISOString());
  ctx.app.save(e);
  return { validated_at: e.getString('validated_at') };
}
function saleDay(ctx, p) {
  const s = ctx.app.findRecordById('sales', p.sale);
  s.set('day', p.day);
  ctx.app.save(s);
  return { day: p.day };
}
function raw(ctx, p) {
  const u = require(`${__hooks}/lib_util.js`);
  const rows = u.findMany(ctx.app, 'fiscal_outlets', 'outlet = {:o}', '', 1, { o: p.outlet });
  const r = rows[0];
  return { has_secrets_text: r ? r.getString('secrets') !== '' : false, sealed_prefix: r ? r.getString('secrets').slice(0, 3) : '', tx: u.findMany(ctx.app, 'fiscal_tx', 'outlet = {:o}', 'created', 0, { o: p.outlet }).map((t) => ({ id: t.id, kind: t.getString('kind'), state: t.getString('state'), check: t.getString('check'), sale: t.getString('sale'), refund: t.getString('refund'), revision: t.getInt('revision'), error: t.getString('error'), late: t.getBool('late'), tries: t.getInt('tries'), schema: u.jsonOf(t, 'schema', null), lines: u.jsonOf(t, 'lines', null), result: u.jsonOf(t, 'result', null) })) };
}
function cron(ctx, p) {
  if (p.which === 'daily') require(`${__hooks}/lib_einvoices.js`).daily(ctx.app);
  else if (p.which === 'minute_raw') require(`${__hooks}/lib_fiscal.js`).minute(ctx.app);
  else {
    // Due now: failed transactions get their try.
    const u = require(`${__hooks}/lib_util.js`);
    for (const t of u.findMany(ctx.app, 'fiscal_tx', "state = 'failed'", '', 0)) {
      t.set('next_try_at', new Date(Date.now() - 1000).toISOString());
      ctx.app.save(t);
    }
    try {
      ctx.app.store().remove('ro_fiscal_down:' + (p.outlet || ''));
    } catch (e) {}
    require(`${__hooks}/lib_fiscal.js`).minute(ctx.app);
  }
  return { ok: true };
}
module.exports = { age: age, saleDay: saleDay, raw: raw, cron: cron };
