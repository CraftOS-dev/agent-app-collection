// A realistic guests and reach state for screenshots, made through the
// operations (and the scratch test ops for dates in the past): a Malaysian
// outlet, a menu, 24 guests with visits over a year, consent, a loyalty
// program, feedback over 12 weeks, two review sites with reviews and
// replies, campaigns (sent, drafted by your AI agent, scheduled), journeys
// on, slow shifts, catering requests, messaging set up against the mock.
//   import { seed } from './seed.mjs'; const ids = await seed(api, base);
export async function seed(api, base, o = {}) {
  const O = { as: 'owner' };
  const A = { as: 'agent' };
  const setup = o.setup ?? (await api.setup());
  const outlet = setup.outlet.id;
  await api.op('settings.update', { public_base_url: base }, O);
  await api.op('outlets.update', { outlet, public_slug: 'demo-bangsar', address: '12 Jalan Telawi', city: 'Kuala Lumpur' }, O);
  const st = await api.op('stations.list', { outlet }, O);
  const kitchen = (st.stations ?? st).find((s) => s.kind === 'prep');
  const cat = await api.op('categories.add', { name: 'Mains', station: kitchen.id, course: 'mains' }, O);
  const dr = await api.op('categories.add', { name: 'Drinks', station: kitchen.id, course: 'drinks' }, O);
  const items = {};
  for (const [n, c, p] of [['Laksa', cat.id, '18.00'], ['Nasi lemak', cat.id, '16.90'], ['Satay', cat.id, '12.00'], ['Char kway teow', cat.id, '17.50'], ['Cendol', cat.id, '8.00'], ['Teh tarik', dr.id, '5.50'], ['Iced lime', dr.id, '6.00']]) items[n] = (await api.op('items.add', { name: n, category: c, price: p, tax_class: 'food' }, O)).id;
  const names = Object.keys(items);

  await api.op('messages.settings-save', { sms: { provider: 'twilio', account: 'ACdemo0001', from: '+60111111111' }, whatsapp: { provider: 'meta', phone_number_id: '1098765', business_id: '555', templates: { marketing: { name: 'offer_v1', language: 'en' }, utility: { name: 'service_v1', language: 'en' } } }, costs: { [outlet]: { sms: 9 } }, windows: { [outlet]: { from: '00:00', to: '23:59' } }, options: { gap_days: 2, low_at: 3 } }, O);
  await api.op('messages.set-key', { channel: 'sms', key: 'demo-token' }, O);
  await api.op('messages.set-key', { channel: 'whatsapp', key: 'demo-token' }, O);
  await api.op('settings.guards', { campaign_budget_minor_month: 50000, recovery_offer_cap_minor: 2000 }, O);
  await api.op('loyalty.program-save', { name: 'Makan Club', active: true, earn: 'visit', earn_rate: 1, tiers: [{ name: 'Member', min_points: 0 }, { name: 'Regular', min_points: 4 }, { name: 'VIP', min_points: 10 }], rewards: [{ name: 'RM 10 off', points: 5, kind: 'amount', value_minor: 1000 }, { name: 'Free cendol', points: 3, kind: 'item', item: items.Cendol }], birthday_reward: { name: 'Birthday cendol', kind: 'item', item: items.Cendol } }, O);

  const people = [
    ['Aisha Tan', '012-345 6789', 'aisha.tan@example.com', 12, '04-21', ['window-seat', 'wine-lover'], ['peanuts']],
    ['Daniel Lim', '016-222 3344', '', 9, '', ['regular-table-4'], []],
    ['Priya Nair', '017-555 1212', 'priya@example.com', 7, '11-27', [], ['shellfish']],
    ['Marcus Wong', '019-888 0001', 'marcus.wong@example.com', 5, '', ['business-lunch'], []],
    ['Siti Rahman', '013-777 4545', '', 4, '12-03', [], []],
    ['Hiroshi Sato', '', 'hiroshi.sato@example.jp', 3, '', [], ['gluten']],
    ['Elena Garcia', '011-2345 6789', 'elena@example.com', 3, '', [], []],
    ['Kevin Ong', '012-909 8080', '', 2, '', [], []],
    ['Farah Aziz', '014-321 7654', 'farah.aziz@example.com', 2, '11-25', ['birthday-cake'], ['milk']],
    ['Tom Becker', '', 'tom.becker@example.de', 1, '', [], []],
    ['Mei Ling Chua', '018-456 1234', '', 1, '', [], []],
    ['Ravi Shankar', '019-765 4321', 'ravi@example.com', 1, '', [], []],
  ];
  const guests = [];
  for (const [n, ph, em, visits, bd, tags, allergies] of people) {
    const g = (await api.op('guests.upsert', { name: n, phone: ph, email: em, outlet }, O)).guest;
    guests.push({ id: g.id, name: n, visits, phone: ph, email: em });
    if (bd) await api.op('guests.update', { guest: g.id, birthday: bd }, O);
    if (allergies.length > 0) await api.op('guests.update', { guest: g.id, allergies: { codes: allergies, note: '' } }, O);
    if (tags.length > 0) await api.op('guests.tag', { guest: g.id, add: tags }, O);
    if (ph) {
      await api.op('consent.grant', { guest: g.id, channel: 'sms', purpose: 'feedback', wording: 'May we send you a short question by sms after your visit?' }, O);
      if (visits >= 3) await api.op('consent.grant', { guest: g.id, channel: 'sms', purpose: 'marketing', wording: 'May we send you offers by sms?' }, O);
      if (visits >= 5) await api.op('consent.grant', { guest: g.id, channel: 'whatsapp', purpose: 'marketing', wording: 'May we send you offers by whatsapp?' }, O);
    }
    if (em && visits >= 2) await api.op('consent.grant', { guest: g.id, channel: 'email', purpose: 'marketing', wording: 'May we send you offers by email?' }, O);
  }
  await api.op('guests.update', { guest: guests[0].id, vip: true }, O);
  await api.op('guests.note', { guest: guests[0].id, text: 'Prefers the corner table by the window. Celebrates anniversaries here in June.' }, O);
  await api.op('consent.revoke', { guest: guests[6].id, channel: 'email', purpose: 'marketing', source: 'Asked at the table' }, O);

  // Visits: closed checks, then spread over the past year.
  const today = new Date();
  const dayBack = (n) => new Date(today.getTime() - n * 86400000).toISOString().slice(0, 10);
  const fbTokens = [];
  let k = 0;
  for (const g of guests) {
    for (let v = 0; v < g.visits; v++) {
      const lines = [{ item: items[names[(k + v) % names.length]], qty: 1 + (v % 2) }, { item: items[names[(k + v + 3) % names.length]], qty: 1 }];
      const c = await api.op('checks.open', { mode: 'counter', covers: 1 + (v % 4), guest: g.id, lines }, O);
      const paid = await api.op('checks.pay', { check: c.id, payments: [{ tender: 'card', ref: 'x' }] }, O);
      const back = Math.round((g.visits - v) * (300 / Math.max(1, g.visits))) - (k % 5);
      const visit = await api.op('test.get', { collection: 'guest_visits', field: 'check', value: c.id }, O);
      await api.op('test.set', { collection: 'guest_visits', record: visit.id, fields: JSON.stringify({ day: dayBack(Math.max(0, back)) }) }, O);
      const sale = await api.op('sales.get', { sale: paid.sale.id }, O);
      fbTokens.push({ token: (await api.op('reach.receipt', { token: sale.token }, { as: 'anon' })).feedback, guest: g.id, back: Math.max(0, back), receipt: sale.token, sale: sale.id });
    }
    k++;
  }
  // Walk-ins without a guest, for the feedback page and the receipt.
  for (let i = 0; i < 6; i++) {
    const c = await api.op('checks.open', { mode: 'counter', lines: [{ item: items[names[i % names.length]], qty: 1 }] }, O);
    const paid = await api.op('checks.pay', { check: c.id, payments: [{ tender: 'card', ref: 'x' }] }, O);
    const sale = await api.op('sales.get', { sale: paid.sale.id }, O);
    fbTokens.push({ token: (await api.op('reach.receipt', { token: sale.token }, { as: 'anon' })).feedback, guest: '', back: i * 9, receipt: sale.token, sale: sale.id });
  }
  await api.op('test.recompute', {}, O);

  // Reviews first so the feedback page shows the links.
  const google = (await api.op('reviews.source-save', { platform: 'google', public_url: 'https://g.page/r/demo-kitchen-bangsar/review', listing_url: 'https://maps.google.com/?cid=1234567' }, O)).source;
  const ta = (await api.op('reviews.source-save', { platform: 'tripadvisor', public_url: 'https://www.tripadvisor.com.my/UserReviewEdit-demo', listing_url: 'https://www.tripadvisor.com.my/Restaurant_Review-demo' }, O)).source;

  // Feedback over 12 weeks.
  const comments = ['', 'Laksa was perfect, thank you!', 'Waited 35 minutes for our mains.', '', 'Lovely service from Nur.', 'Too salty this time.', '', 'Great as always', 'Table was sticky and nobody came by.', ''];
  const scores = [5, 5, 2, 4, 5, 3, 4, 5, 1, 4, 5, 4, 3, 5, 5, 4, 2, 5, 4, 5];
  let i = 0;
  for (const f of fbTokens.slice(0, 40)) {
    if (i % 5 === 4) {
      i++;
      continue;
    }
    const s = scores[i % scores.length];
    await api.op('feedback.answer', { token: f.token, score: s, comment: comments[i % comments.length] }, { as: 'anon' });
    const row = await api.op('test.get', { collection: 'feedback', field: 'token', value: f.token }, O);
    const back = Math.min(80, (i * 4) % 84);
    await api.op('test.set', { collection: 'feedback', record: row.id, fields: JSON.stringify({ day: dayBack(back), answered_at: new Date(today.getTime() - back * 86400000).toISOString() }) }, O);
    i++;
  }
  const lows = (await api.op('feedback.list', { filter: 'low', from: '2000-01-01' }, O)).rows.filter((r) => r.guest !== '');
  if (lows[0]) await api.op('feedback.recovery-draft', { feedback: lows[0].id, message: 'Sorry about the wait on your last visit, ' + lows[0].guest_name.split(' ')[0] + '. We have added a second cook on weekends. Your next cendol is on us.', offer: '8.00', offer_name: 'A cendol on us' }, A);
  if (lows[1]) await api.op('feedback.resolve', { feedback: lows[1].id, note: 'Called and apologised; they will come back.' }, O);

  const now = Date.now();
  await api.op('reviews.import', { source: google.id, items: [
    { ext_id: 'g-101', author: 'Mei Ling', rating: 5, text: 'Best laksa in Bangsar. The broth is rich and the prawns are fresh. Friendly staff too.', posted_at: new Date(now - 2 * 86400000).toISOString() },
    { ext_id: 'g-102', author: 'Raj K', rating: 2, text: 'Food was good but we waited almost 40 minutes on Friday night and nobody told us why.', posted_at: new Date(now - 3 * 86400000).toISOString() },
    { ext_id: 'g-103', author: 'Sarah W', rating: 4, text: 'Lovely place for a weekday lunch. A bit loud at peak hours.', posted_at: new Date(now - 6 * 86400000).toISOString() },
    { ext_id: 'g-104', author: 'Ahmad Z', rating: 5, text: 'Teh tarik is spot on.', posted_at: new Date(now - 12 * 86400000).toISOString(), reply: 'Thank you Ahmad! See you soon.' },
  ] }, A);
  await api.op('reviews.import', { source: ta.id, items: [
    { ext_id: 't-201', author: 'TravellerJen', rating: 4, text: 'Great local food close to the station. Portions are generous.', posted_at: new Date(now - 4 * 86400000).toISOString() },
    { ext_id: 't-202', author: 'Ben from Perth', rating: 3, text: 'Satay was dry, cendol was excellent.', posted_at: new Date(now - 9 * 86400000).toISOString() },
  ] }, A);
  const rv = (await api.op('reviews.list', { status: 'all' }, O)).reviews;
  const raj = rv.find((r) => r.author === 'Raj K');
  await api.op('reviews.reply-draft', { review: raj.id, text: 'Thank you for telling us, Raj. We are sorry about the wait on Friday; we have added a cook on weekend nights. We would love to welcome you back.' }, A);
  await api.op('reviews.approve-reply', { review: raj.id, why: 'A sincere apology for the wait' }, A);
  const sarah = rv.find((r) => r.author === 'Sarah W');
  await api.op('reviews.reply-draft', { review: sarah.id, text: 'Thank you Sarah! Weekday lunch is our favourite too. We will look at the noise at peak hours.' }, A);
  await api.op('reviews.approve-reply', { review: sarah.id }, O);

  // Campaigns: one sent by WhatsApp, one drafted by your AI agent (proposed), one scheduled.
  const sent = (await api.op('campaigns.save', { name: 'Cendol is back', channel: 'whatsapp', audience: { preset: 'regulars' }, body: 'Hi {first_name}, cendol season is back at {outlet}. Two for one until Sunday.' }, O)).campaign;
  await api.op('campaigns.send', { campaign: sent.id }, O);
  await api.op('test.cron', { job: 'reach_send' }, O);
  const ag = (await api.op('campaigns.save', { name: 'Quiet Tuesday dinner', channel: 'sms', audience: { preset: 'lapsed', lapsed_days: 45 }, body: 'Hi {first_name}, we miss you at {outlet}. Come for dinner this Tuesday and the teh tarik is on us.' }, A)).campaign;
  await api.op('campaigns.send', { campaign: ag.id, why: 'Tuesday dinner is booked at 20%' }, A);
  const later = (await api.op('campaigns.save', { name: 'Year end set menu', channel: 'email', audience: { preset: 'everyone' }, subject: 'Our year end set menu', body: 'Hi {first_name},\nOur year end set menu starts on 1 December at {outlet}. Book a table for your group.' }, O)).campaign;
  await api.op('campaigns.send', { campaign: later.id, at: new Date(now + 5 * 86400000).toISOString() }, O).catch(() => undefined);
  await api.op('campaigns.save', { name: 'Birthday month', channel: 'sms', audience: { preset: 'birthdays' }, body: 'Happy birthday month {first_name}! Your cendol at {outlet} is on us.' }, O);

  await api.op('journeys.save', { key: 'post_visit', active: true, channel: 'sms' }, O);
  await api.op('journeys.save', { key: 'birthday', active: true, channel: 'whatsapp' }, O);
  await api.op('test.slow-shift', { outlet, day: dayBack(-2), period: 'Lunch', booked: 6, capacity: 60 }, O);
  await api.op('test.slow-shift', { outlet, day: dayBack(-3), period: 'Dinner', booked: 14, capacity: 80 }, O);

  await api.op('catering.add', { name: 'Hana Events', email: 'hana@events.example', phone: '012-777 1111', day: dayBack(-14), guests: 60, budget: '4500.00', note: 'Company year end dinner, buffet, halal, some vegetarians.' }, O);
  const l2 = (await api.op('catering.add', { name: 'Kumar family', phone: '019-333 2222', day: dayBack(-21), guests: 25, budget: '1800.00', note: 'Birthday lunch for my mother, 25 people, long table.' }, A)).lead;
  await api.op('catering.update', { lead: l2.id, quote: { lines: [{ name: 'Laksa', qty: 25, unit_minor: 1800, item: items.Laksa }, { name: 'Satay platter', qty: 5, unit_minor: 6000 }, { name: 'Cendol', qty: 25, unit_minor: 800, item: items.Cendol }], reply: 'Dear Mr Kumar, thank you for thinking of us. For 25 guests we suggest laksa, satay platters and cendol for MYR 1,000.00. We can set one long table by the window. Shall we hold the date?' } }, A);
  await api.op('catering.submit', { outlet: 'demo-bangsar', name: 'Lim Wei', email: 'wei@corp.example', guests: 12, day: dayBack(-9), note: 'Team lunch' }, { as: 'anon' });

  return { outlet, guests, fbTokens, campaigns: { sent: sent.id, agent: ag.id, later: later.id }, reviews: rv, lows };
}
