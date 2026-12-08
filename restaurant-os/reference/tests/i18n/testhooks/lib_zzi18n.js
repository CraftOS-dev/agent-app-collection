/// <reference path="../pb_data/types.d.ts" />
/** SCRATCH ONLY (i18n tests): read rows, set fields, guest words for unsaved outlets. Never shipped. */
module.exports = {
  rows: (ctx, p) => {
    ctx.audited = true;
    let recs = [];
    try {
      recs = ctx.app.findRecordsByFilter(p.collection, p.sql || '1=1', '-created', 200, 0);
    } catch (e) {
      recs = [];
    }
    return { rows: recs.map((r) => JSON.parse(JSON.stringify(r.publicExport ? r.publicExport() : r))) };
  },
  set: (ctx, p) => {
    ctx.audited = true;
    const r = ctx.app.findRecordById(p.collection, p.id);
    const f = JSON.parse(p.fields);
    for (const k of Object.keys(f)) r.set(k, f[k]);
    ctx.app.save(r);
    return { ok: true };
  },
  // A MyInvois connection without the service (screens only): the buyer's request page opens.
  fakeMyinvois: (ctx, p) => {
    ctx.audited = true;
    const r = require(`${__hooks}/lib_fiscal.js`).ensureRow(ctx.app, p.outlet);
    r.set('provider', 'myinvois');
    r.set('status', 'connected');
    r.set('config', { name: 'Rumah Makan Seri Bangsar Sdn Bhd', tin: 'C12345678901', cutoff_day: 28 });
    ctx.app.save(r);
    return { ok: true };
  },
  // For each case { country, locale, language, currency }: what a guest gets (texts, money, receipt words).
  words: (ctx, p) => {
    ctx.audited = true;
    const M = require(`${__hooks}/lib_messaging.js`);
    const I = require(`${__hooks}/lib_i18n.js`);
    const out = [];
    for (const c of JSON.parse(p.cases)) {
      const o = new Record(ctx.app.findCollectionByNameOrId('outlets'));
      o.set('name', 'Seri Bangsar');
      o.set('country', c.country);
      o.set('locale', c.locale);
      o.set('language', c.language || '');
      o.set('currency', c.currency);
      const lang = I.outletLanguage(o);
      const loc = M.localeOf(ctx.app, o);
      const vars = { party: 4, day: '2026-11-21', time: '19:30', link: 'https://seri.example/b/AB12', quote: 25, first_name: 'Aisha' };
      const msgs = {};
      for (const k of Object.keys(M.TEMPLATES)) {
        const r = M.render(ctx.app, { outlet: o, channel: 'email', purpose: 'transactional', text: I.t(lang, 'msg.' + k + '.text'), subject: I.t(lang, 'msg.' + k + '.subject'), guest: null, vars: Object.assign({}, vars) });
        msgs[k] = r.subject + ' | ' + r.text;
      }
      out.push({
        case: c,
        language: lang,
        locale: loc,
        day: M.dayWords('2026-11-21', loc),
        time: M.timeWords('19:30', loc),
        morning: M.timeWords('09:05', loc),
        money: M.moneyWords(123450, c.currency, loc),
        negative: M.moneyWords(-990, c.currency, loc),
        offer: I.t(lang, 'offer.next_visit', { amount: M.moneyWords(1000, c.currency, loc) }),
        receipt_subject: I.t(lang, 'receipt.email_subject', { number: 'R-000123' }),
        points: I.t(lang, 'receipt.points', { program: I.t(lang, 'receipt.points_name'), earned: 12, balance: 340 }),
        msgs: msgs,
      });
    }
    return { cases: out, languages: I.languages() };
  },
};
