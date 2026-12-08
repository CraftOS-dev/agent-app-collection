/// <reference path="../pb_data/types.d.ts" />
/**
 * Languages (2026-11-19).
 *
 *   outlets.language    the language the outlet's guests read: public pages,
 *                       texts, receipts and bills (Settings, Outlets, Details;
 *                       offered from the country data's languages). Staff
 *                       screens start in it unless a member (Your account,
 *                       members.prefs.language) or a device (devices.prefs.language)
 *                       picks another. Empty: the country's first language
 *                       with copy (lib_i18n.outletLanguage).
 *   journeys            a journey whose subject and message are empty sends
 *                       the default words in each outlet's language
 *                       (data/i18n/<lang>.js journey.<key>.*); the English
 *                       words the reach migration wrote, still unchanged by
 *                       the owner, become empty so every language gets its own.
 */
const SEEDED = {
  post_visit: ['Thank you for visiting {outlet}', 'Thank you for visiting {outlet}, {first_name}. How was it? {feedback_link}'],
  first_visit: ['Thanks for your first visit', 'Thank you for your first visit to {outlet}, {first_name}. Tell us how it went: {feedback_link}'],
  fourth_visit: ['', 'Hi {first_name}, thanks for coming back to {outlet}. Your next visit is on us: show this message for a free dessert.'],
  birthday: ['', 'Happy birthday {first_name}! Celebrate at {outlet} this week and the dessert is ours.'],
  lapsed: ['', 'We miss you at {outlet}, {first_name}. Come back this month and the first drink is on us.'],
  rebook: ['', 'Sorry we missed you at {outlet}, {first_name}. Book again any time.'],
  slow_shift: ['', 'Tables free at {outlet} on {day}, {first_name}. Book now and the first round is on us.'],
};

migrate(
  (app) => {
    const c = app.findCollectionByNameOrId('outlets');
    c.fields.add(new TextField({ name: 'language', max: 12 }));
    app.save(c);
    for (const r of app.findRecordsByFilter('journeys', '', '', 0, 0)) {
      const seed = SEEDED[r.getString('key')];
      if (seed === undefined || r.getString('subject') !== seed[0] || r.getString('template') !== seed[1]) continue;
      r.set('subject', '');
      r.set('template', '');
      app.save(r);
    }
  },
  (app) => {
    for (const r of app.findRecordsByFilter('journeys', '', '', 0, 0)) {
      const seed = SEEDED[r.getString('key')];
      if (seed === undefined || r.getString('template') !== '') continue;
      r.set('subject', seed[0]);
      r.set('template', seed[1]);
      app.save(r);
    }
    try {
      const c = app.findCollectionByNameOrId('outlets');
      c.fields.removeByName('language');
      app.save(c);
    } catch {
      /* already gone */
    }
  },
);
