// Guests and reach flows end to end (BUILD_SPEC 14.3, phase2-contract 1) on a
// freshly reset scratch database prepared by prep.sh (test ops, mock Twilio
// and Meta inside the scratch server, the bookings stub, events.json):
//   check.closed with a guest writes the visit, totals, auto tags, points and
//   the feedback row; consent granted and revoked is honoured at send time;
//   marketing without consent is blocked; Malaysian and US rules; the none
//   provider blocks honestly; the mock providers prove the request shapes;
//   the feedback page always carries the public links; a low score alerts a
//   manager; reviews import, draft, approval fires review_reply_post once;
//   the agent's campaign becomes a proposal with recipients and cost; the
//   budget cap refuses; journeys send once per guest per rule; a slow shift
//   asks once with the switch on and never with it off; merge keeps visits
//   and consent history; the agent's rules; delete with purge; unsubscribe;
//   catering; a server on a register.
//   node flows.mjs <app dir> <port>
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { t, done, sleep } from './harness.mjs';

const [appDir, portArg] = process.argv.slice(2);
const port = Number(portArg || 3248);
const { client, DEMO } = await import(pathToFileURL(join(appDir, 'tools', 'dev', 'api.mjs')).href);
const api = client({ port, app: appDir });
const base = 'http://127.0.0.1:' + port;
const agentToken = readFileSync(join(appDir, '.agent-token'), 'utf8').trim();
const O = { as: 'owner' };
const A = { as: 'agent' };
const tasks = async () => {
  const r = await fetch(base + '/api/_a2app/tasks', { headers: { 'X-A2App-Token': agentToken } });
  const j = await r.json();
  return (j.tasks || (j.result && j.result.tasks) || j.items || []).concat([]);
};
const tasksFor = async (id, job) => (await tasks()).filter((x) => JSON.stringify(x).indexOf(id) >= 0 && (job === undefined || JSON.stringify(x).indexOf(job) >= 0));
const cron = (job) => api.op('test.cron', { job }, O);

/* -------------------------------------------------------------- setup */

const setup = await api.setup();
const outlet = setup.outlet.id;
await api.op('settings.update', { public_base_url: base }, O);
const st = await api.op('stations.list', { outlet }, O);
const kitchen = (st.stations ?? st).find((s) => s.kind === 'prep');
const cat = await api.op('categories.add', { name: 'Mains', station: kitchen.id, course: 'mains' }, O);
const item = (name, price) => api.op('items.add', { name, category: cat.id, price, tax_class: 'food' }, O).then((r) => r.id);
const I = { laksa: await item('Laksa', '18.00'), satay: await item('Satay', '12.00'), cendol: await item('Cendol', '8.00') };

/** A paid counter check (card), with a guest or none. */
async function sale(lines, guest, as = O) {
  const c = await api.op('checks.open', { mode: 'counter', lines, ...(guest ? { guest } : {}) }, as);
  const paid = await api.op('checks.pay', { check: c.id, payments: [{ tender: 'card', ref: 'x' }] }, as);
  return { check: c.id, sale: paid.sale };
}

/* ------------------------------------------------- none provider first */

const ana0 = await api.op('guests.upsert', { name: 'Ana Silva', phone: '012-345 6789', email: 'Ana@Example.com' }, O);
const ana = ana0.guest;
t('upsert normalises the Malaysian phone to E.164 and the email to lower case', ana.phone === '+60123456789' && ana.email === 'ana@example.com', ana);
const again = await api.op('guests.upsert', { name: 'A. Silva', phone: '+60 12-345 6789' }, O);
t('upsert by the same phone finds the same guest', again.guest.id === ana.id && again.created === false, again);
const found = await api.op('guests.find', { q: '0123456789' }, O);
t('guests.find by a local phone', found.guests.length === 1 && found.guests[0].id === ana.id, found);
const none = await api.op('test.send', { outlet, guest: ana.id, channel: 'sms', purpose: 'transactional', template: 'table_ready' }, O);
t('with no SMS provider a message is blocked honestly (no_provider)', none.status === 'blocked' && none.error.indexOf('no_provider') === 0, none);
const testNone = await api.op('messages.test', { channel: 'whatsapp', to: '+60123456789' }, O);
t('messages.test without a provider answers blocked', testNone.message.status === 'blocked', testNone);

/* ------------------------------------------------------------ providers */

await api.op('messages.settings-save', { sms: { provider: 'twilio', account: 'ACtest0001', from: '+60111111111' }, whatsapp: { provider: 'meta', phone_number_id: '1098765', business_id: '555', templates: { marketing: { name: 'offer_v1', language: 'en' }, utility: { name: 'service_v1', language: 'en' } } }, costs: { [outlet]: { sms: 10 } }, windows: { [outlet]: { from: '00:00', to: '23:59' } } }, O);
const key1 = await api.call('messages.set-key', { channel: 'sms', key: 'tok_sms_SECRET' }, A);
t('the agent cannot set a provider key', key1.status === 403, key1.body);
await api.op('messages.set-key', { channel: 'sms', key: 'tok_sms_SECRET' }, O);
await api.op('messages.set-key', { channel: 'whatsapp', key: 'tok_wa_SECRET' }, O);
const ms = await api.op('messages.settings', {}, O);
const msA = await api.op('messages.settings', {}, A);
t('keys are never returned (owner or agent)', JSON.stringify(ms).indexOf('SECRET') < 0 && JSON.stringify(msA).indexOf('SECRET') < 0 && ms.providers.sms.key_set === true && ms.providers.sms.ready === true, ms.providers);
t('Malaysian rules are shown (RM0.00, window 08:00 to 20:00, WhatsApp prices)', ms.outlets[0].rules.sms_prefix === 'RM0.00' && ms.outlets[0].legal_window.from === '08:00' && ms.outlets[0].default_costs.whatsapp_marketing === 35, ms.outlets[0]);

/* --------------------------------------------- consent and the first sale */

const g1 = await api.call('consent.grant', { guest: ana.id, channel: 'sms', purpose: 'marketing' }, A);
t('the agent cannot grant consent', g1.status === 403, g1.body);
await api.op('consent.grant', { guest: ana.id, channel: 'sms', purpose: 'marketing', wording: 'Offers by SMS?' }, O);
await api.op('consent.grant', { guest: ana.id, channel: 'sms', purpose: 'feedback' }, O);
await api.op('consent.grant', { guest: ana.id, channel: 'whatsapp', purpose: 'marketing' }, O);
await api.op('loyalty.program-save', { active: true, earn: 'visit', earn_rate: 1, tiers: [{ name: 'Regular', min_points: 0 }, { name: 'Silver', min_points: 3 }], rewards: [{ name: '10 off', points: 2, kind: 'amount', value_minor: 1000 }] }, O);
const s1 = await sale([{ item: I.laksa, qty: 2 }], ana.id);
const prof1 = await api.op('guests.get', { guest: ana.id }, O);
const sv = await api.op('sales.get', { sale: s1.sale.id }, O);
t('check.closed with a guest writes the visit with the spend before tax', prof1.visits.length === 1 && prof1.visits[0].spend_minor === sv.net_minor && prof1.guest.visits === 1 && prof1.guest.spend_minor === sv.net_minor, { v: prof1.visits, net: sv.net_minor });
t('auto tags: first_timer', prof1.guest.auto_tags.includes('first_timer'), prof1.guest.auto_tags);
t('loyalty: one point for the visit', prof1.loyalty.points === 1 && prof1.moves[0].kind === 'earn', prof1.loyalty);
t('favourite items from the visit', prof1.favourites[0].name === 'Laksa' && prof1.favourites[0].qty === 2, prof1.favourites);
const rc = await api.op('reach.receipt', { token: sv.token }, { as: 'anon' });
t('the receipt carries a feedback token', typeof rc.feedback === 'string' && rc.feedback.length >= 16, rc);
const s2 = await sale([{ item: I.satay, qty: 1 }]);
const att = await api.op('guests.attach', { check: s2.check, guest: ana.id }, O);
const prof2 = await api.op('guests.get', { guest: ana.id }, O);
t('attaching a guest to a paid check writes the visit and the points', att.guest.visits === 2 && prof2.loyalty.points === 2, { att: att.guest, p: prof2.loyalty.points });

/* ------------------------------------------------------------ redeem */

const c3 = await api.op('checks.open', { mode: 'counter', lines: [{ item: I.laksa, qty: 1 }] }, O);
const red = await api.op('loyalty.redeem', { guest: ana.id, check: c3.id, reward: '10_off' }, O);
t('a reward becomes a check discount (reason loyalty) and puts the guest on the check', red.check.discounts[0].reason === 'loyalty' && red.balance.points === 0, red.check.discounts);
const red2 = await api.call('loyalty.redeem', { guest: ana.id, check: c3.id, reward: '10_off' }, O);
t('a second discount on the same check is refused', red2.status === 409, red2.body);
await api.op('checks.discount', { check: c3.id, remove: true }, O);
await api.op('checks.pay', { check: c3.id, payments: [{ tender: 'card' }] }, O);
const bal = await api.op('loyalty.balance', { guest: ana.id }, O);
t('the discount taken off before paying gives the points back (and the visit earns one)', bal.points === 3, bal);
const redA = await api.call('loyalty.redeem', { guest: ana.id, check: c3.id, reward: '10_off' }, A);
t('the agent cannot redeem', redA.status === 403, redA.body);

/* ----------------------------------------------------- sends and rules */

await api.op('test.mock-reset', { inbound: '[]' }, O);
const ben = (await api.op('guests.upsert', { name: 'Ben Tan', phone: '0198765432' }, O)).guest;
const blocked = await api.op('test.send', { outlet, guest: ben.id, channel: 'sms', purpose: 'marketing', text: 'Laksa night' }, O);
t('marketing to a guest without consent is blocked (no_consent)', blocked.status === 'blocked' && blocked.error.indexOf('no_consent') === 0, blocked);
const fbBlocked = await api.op('test.send', { outlet, guest: ben.id, channel: 'sms', purpose: 'feedback', text: 'How was it?' }, O);
t('feedback messages need feedback consent', fbBlocked.status === 'blocked', fbBlocked);
const tx = await api.op('test.send', { outlet, guest: ben.id, channel: 'sms', purpose: 'transactional', template: 'booking_confirmed' }, O);
t('transactional messages need no consent and go out', tx.status === 'sent' && tx.body.indexOf('Bangsar: your table for 2 on Fri 20 Nov at 7:30 pm') === 0 && tx.body.indexOf('RM0.00') < 0, tx);
const words = await api.op('test.words', { day: '2026-11-21', time: '19:30', locales: 'en-MY,en-US,en-GB,de-DE,fr-FR,ja-JP,ms-MY,th-TH' }, O);
const wantWords = { 'en-MY': 'Sat 21 Nov | 7:30 pm', 'en-US': 'Sat, Nov 21 | 7:30 pm', 'en-GB': 'Sat 21 Nov | 19:30', 'de-DE': 'Sa., 21. Nov. | 19:30', 'fr-FR': 'sam. 21 nov. | 19:30', 'ja-JP': '11月21日(土) | 19:30', 'ms-MY': 'Sab 21 Nov | 19:30', 'th-TH': 'Sat 21 Nov | 19:30' };
t('days and times in texts follow the outlet locale, never ISO', Object.keys(wantWords).every((k) => words[k] === wantWords[k]), words);
const mk = await api.op('test.send', { outlet, guest: ana.id, channel: 'sms', purpose: 'marketing', text: 'Hi {first_name}, laksa night on Friday!' }, O);
// The Malaysian legal window applies to SMS marketing whatever the owner set.
const klNow = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kuala_Lumpur', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());
const inMy = klNow >= '08:00' && klNow < '20:00';
t('Malaysian marketing SMS: RM0.00, the business name, the opt-out line', mk.body === 'RM0.00 Demo Kitchen: Hi Ana, laksa night on Friday! Reply STOP to opt out.', mk.body);
t('Malaysian window 08:00 to 20:00 enforced (' + klNow + ' local)', inMy ? mk.status === 'sent' : mk.status === 'queued' && mk.scheduled_for.indexOf(' 00:00:00') > 0, mk);
const pv = await api.op('messages.preview', { text: 'Book at www.demo.my or call 03-1234 5678', channel: 'sms', purpose: 'marketing' }, O);
t('a link or a phone number in a Malaysian promotional SMS is a broken rule', pv.problems.map((x) => x.code).join(',') === 'sms_no_links,sms_no_phone_numbers' && pv.window.from === '08:00' && pv.window.to === '20:00', pv);
const linkSend = await api.op('test.send', { outlet, guest: ana.id, channel: 'sms', purpose: 'marketing', text: 'See www.demo.my' }, O);
t('such an SMS is blocked at send time', linkSend.status === 'blocked' && linkSend.error.indexOf('sms_no_links') === 0, linkSend);
const mock1 = await api.op('test.mock', {}, O);
const tw = mock1.requests.filter((r) => r.provider === 'twilio' && r.body && r.body.To === '+60123456789')[0] ?? mock1.requests.filter((r) => r.provider === 'twilio')[0];
t('Twilio request shape: form body To, From, Body; Basic auth of the account and token', tw && tw.type === 'application/x-www-form-urlencoded' && tw.auth === 'Basic ' + Buffer.from('ACtest0001:tok_sms_SECRET').toString('base64') && tw.sid === 'ACtest0001' && tw.body.From === '+60111111111' && typeof tw.body.Body === 'string', tw);
const wa = await api.op('test.send', { outlet, guest: ana.id, channel: 'whatsapp', purpose: 'marketing', text: 'Hi {first_name}, cendol is back.' }, O);
const mock2 = await api.op('test.mock', {}, O);
const me = mock2.requests.filter((r) => r.provider === 'meta').pop();
t('Meta request shape: template message with the text as the body variable, Bearer token, number without +', wa.status === 'sent' && me && me.id === '1098765' && me.auth === 'Bearer tok_wa_SECRET' && me.body.messaging_product === 'whatsapp' && me.body.type === 'template' && me.body.to === '60123456789' && me.body.template.name === 'offer_v1' && me.body.template.components[0].parameters[0].text.indexOf('Demo Kitchen: Hi Ana, cendol is back.') === 0, { wa, me });
t('WhatsApp marketing costs the Malaysian price (35 sen)', wa.cost_minor === 35 && wa.currency === 'MYR', wa);
const bad = (await api.op('guests.upsert', { name: 'Wrong Number', phone: '+60100000000' }, O)).guest;
const failed = await api.op('test.send', { outlet, guest: bad.id, channel: 'sms', purpose: 'transactional', text: 'Hello' }, O);
t('a provider refusal leaves the message failed with the reason', failed.status === 'failed' && failed.error.indexOf('Twilio answered 400') === 0, failed);

// US: quiet hours 08:00 to 21:00 (owner window 07:00 to 23:00 is narrowed by the law).
const us = await api.op('outlets.add', { name: 'Midtown', country: 'US', region: 'NY', city: 'New York', taxes: [{ class: 'food', name: 'Sales tax', label: 'Tax', rate_bp: 887.5, mode: 'all', stack_order: 0 }, { class: 'drink', name: 'Sales tax', label: 'Tax', rate_bp: 887.5, mode: 'all', stack_order: 0 }, { class: 'alcohol', name: 'Sales tax', label: 'Tax', rate_bp: 887.5, mode: 'all', stack_order: 0 }] }, O);
await api.op('messages.settings-save', { windows: { [us.id]: { from: '07:00', to: '23:00' } } }, O);
const pvUs = await api.op('messages.preview', { outlet: us.id, text: 'Happy hour', channel: 'sms', purpose: 'marketing' }, O);
t('US marketing SMS window is 08:00 to 21:00 (TCPA quiet hours)', pvUs.window.from === '08:00' && pvUs.window.to === '21:00' && pvUs.text.endsWith('Reply STOP to opt out.') && pvUs.text.indexOf('RM0.00') < 0, pvUs);
const cal = (await api.op('guests.upsert', { name: 'Cal Jones', phone: '(212) 555-0142', outlet: us.id }, O)).guest;
t('a US phone is read with +1', cal.phone === '+12125550142', cal.phone);
await api.op('consent.grant', { guest: cal.id, channel: 'sms', purpose: 'marketing' }, O);
const usMsg = await api.op('test.send', { outlet: us.id, guest: cal.id, channel: 'sms', purpose: 'marketing', text: 'Happy hour today' }, O);
const nyNow = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());
const inUs = nyNow >= '08:00' && nyNow < '21:00';
t('US quiet hours enforced (' + nyNow + ' in New York)', inUs ? usMsg.status === 'sent' : usMsg.status === 'queued' && (usMsg.scheduled_for.indexOf(' 13:00:00') > 0 || usMsg.scheduled_for.indexOf(' 12:00:00') > 0), usMsg);
const usTx = await api.op('test.send', { outlet: us.id, guest: cal.id, channel: 'sms', purpose: 'transactional', template: 'table_ready' }, O);
t('transactional messages go out at any hour', usTx.status === 'sent', usTx);

/* --------------------------------------- consent honoured at send time */

const now = new Date();
const klH = Number(klNow.slice(0, 2));
const off = { from: String((klH + 3) % 24).padStart(2, '0') + ':00', to: String((klH + 4) % 24).padStart(2, '0') + ':00' };
if (off.to > off.from) {
  await api.op('messages.settings-save', { windows: { [outlet]: off } }, O);
  const q = await api.op('test.send', { outlet, guest: ana.id, channel: 'whatsapp', purpose: 'marketing', text: 'Later offer' }, O);
  t('outside the owner window a message waits (queued)', q.status === 'queued', q);
  await api.op('consent.revoke', { guest: ana.id, channel: 'whatsapp', purpose: 'marketing' }, A);
  await api.op('messages.settings-save', { windows: { [outlet]: { from: '00:00', to: '23:59' } } }, O);
  await api.op('test.age', { collection: 'messages', record: q.id, field: 'scheduled_for', minutes: 1 }, O);
  await cron('reach_send');
  const after = await api.op('messages.list', { guest: ana.id, channel: 'whatsapp' }, O);
  const qm = after.messages.find((m) => m.id === q.id);
  t('a revocation (by your AI agent, on request) is honoured at send time: the queued message is blocked', qm.status === 'blocked' && qm.error.indexOf('no_consent') === 0, qm);
} else t('outside the owner window (skipped near midnight)', true);
const prof3 = await api.op('guests.get', { guest: ana.id }, O);
t('the consent history keeps grant and revoke', prof3.consent.history.filter((h) => h.channel === 'whatsapp').map((h) => h.status).join(',') === 'revoked,granted', prof3.consent.history);
await api.op('consent.grant', { guest: ana.id, channel: 'whatsapp', purpose: 'marketing' }, O);
const msg2 = await api.op('test.send', { outlet, guest: ana.id, channel: 'whatsapp', purpose: 'marketing', text: 'Back again' }, O);
t('a fresh grant is honoured', msg2.status === 'sent', msg2);

// An SMS reply "stop" (polled from Twilio) revokes SMS consent.
await api.op('test.mock-reset', { inbound: JSON.stringify([{ sid: 'SMin1', from: '+60123456789', body: ' stop. ', direction: 'inbound', date_sent: new Date().toUTCString() }, { sid: 'SMin2', from: '+60198765432', body: 'please stop sending', direction: 'inbound', date_sent: new Date().toUTCString() }]) }, O);
await cron('reach_replies');
const prof4 = await api.op('guests.get', { guest: ana.id }, O);
const benP = await api.op('guests.get', { guest: ben.id }, O);
t('an SMS reply that is exactly STOP revokes SMS marketing and feedback', prof4.guest.consent.sms.marketing === 'revoked' && prof4.guest.consent.sms.feedback === 'revoked' && prof4.consent.history[0].source.indexOf('SMS reply') === 0, prof4.guest.consent);
t('a sentence that only contains stop is not an opt-out word', benP.consent.history.length === 0, benP.consent.history);
const mock3 = await api.op('test.mock', {}, O);
t('the reply check reads Twilio messages to our number', mock3.requests.some((r) => r.method === 'GET' && r.query.indexOf('To=%2B60111111111') >= 0), mock3.requests.filter((r) => r.method === 'GET'));
const rep = await api.op('consent.reply', { guest: ben.id, text: 'BERHENTI' }, A);
t('consent.reply with a Malay opt-out word (your AI agent read it) records the revocation', rep.revoked === true && rep.word === 'BERHENTI', rep);
const rep2 = await api.op('consent.reply', { guest: ben.id, text: 'Thanks, see you' }, A);
t('consent.reply with other words changes nothing', rep2.revoked === false && rep2.word === '', rep2);
await api.op('consent.grant', { guest: ana.id, channel: 'sms', purpose: 'marketing' }, O);
await api.op('consent.grant', { guest: ana.id, channel: 'sms', purpose: 'feedback' }, O);

/* ------------------------------------------------------------ feedback */

await api.op('reviews.source-save', { platform: 'google', public_url: 'https://g.page/r/demo-kitchen/review', listing_url: 'https://maps.google.com/?cid=1' }, O);
await api.op('reviews.source-save', { platform: 'tripadvisor', public_url: 'https://www.tripadvisor.com/UserReview-demo' }, O);
const fbs = [];
for (let i = 0; i < 6; i++) {
  const s = await sale([{ item: I.cendol, qty: 1 }], i === 0 ? ana.id : undefined);
  const r = await api.op('reach.receipt', { token: (await api.op('sales.get', { sale: s.sale.id }, O)).token }, { as: 'anon' });
  fbs.push(r.feedback);
}
const open0 = await api.op('feedback.public', { token: fbs[5] }, { as: 'anon' });
t('the feedback page shows the public links to a guest who has not answered', open0.score === 0 && open0.links.length === 2 && open0.links[0].url === 'https://g.page/r/demo-kitchen/review', open0);
let allLinks = true;
for (let sc = 1; sc <= 5; sc++) {
  const r = await api.op('feedback.answer', { token: fbs[sc - 1 + (sc === 1 ? 0 : 0)], score: sc, comment: sc <= 2 ? 'Soup was cold' : '' }, { as: 'anon' });
  if (!(r.links.length === 2 && r.score === sc)) allLinks = false;
}
t('after a score of 1, 2, 3, 4 or 5 the public links are still there', allLinks);
const ag = await api.call('feedback.answer', { token: fbs[5], score: 5 }, A);
t('your AI agent cannot answer feedback as a guest', ag.status === 403, ag.body);
const notes = await api.op('notifications.list', {}, O);
const low = notes.notifications ? notes.notifications.filter((n) => n.kind === 'feedback') : (notes.items || []).filter((n) => n.kind === 'feedback');
t('a low score goes privately to a manager (the owner, nobody on duty)', low.length >= 1 && low[0].title.indexOf('of 5') > 0, low.slice(0, 2));
const fl = await api.op('feedback.list', {}, O);
const anaFb = fl.rows.find((r) => r.guest === ana.id);
t('feedback.list: average, low count, trend, rows', fl.summary.answered === 5 && fl.summary.low === 3 && fl.trend.length === 12 && anaFb && anaFb.low === true, fl.summary);
t('no recovery asked while the switch is off', (await tasksFor(anaFb.id, 'guest_recovery')).length === 0);
await api.op('settings.automatic', { key: 'recovery_on_low', on: true }, O);
const s7 = await sale([{ item: I.satay, qty: 1 }], ana.id);
const tok7 = (await api.op('reach.receipt', { token: (await api.op('sales.get', { sale: s7.sale.id }, O)).token }, { as: 'anon' })).feedback;
await api.op('feedback.answer', { token: tok7, score: 1, comment: 'Waited 40 minutes' }, { as: 'anon' });
await api.op('feedback.answer', { token: tok7, score: 2 }, { as: 'anon' });
const fl2 = await api.op('feedback.list', { filter: 'low' }, O);
const f7 = fl2.rows.find((r) => r.comment === 'Waited 40 minutes');
t('with the switch on a low score asks your AI agent once (guest_recovery)', (await tasksFor(f7.id, 'guest_recovery')).length === 1, await tasksFor(f7.id));
await api.op('settings.guards', { recovery_offer_cap_minor: 1500 }, O);
const over = await api.call('feedback.recovery-draft', { feedback: f7.id, message: 'So sorry', offer: '20.00' }, A);
t('your AI agent cannot offer over the recovery cap', over.status === 409 && over.body.code === 'over_cap', over.body);
await api.op('feedback.recovery-draft', { feedback: f7.id, message: 'Sorry about the wait, Ana. Your next dessert is on us.', offer: '12.00', offer_name: 'A dessert on us' }, A);
t('the draft closes the ask', (await api.op('feedback.get', { feedback: f7.id }, O)).ask.ended_at !== '');
const prop = await api.op('feedback.recovery-send', { feedback: f7.id, why: 'Low score' }, A);
t('sending a recovery is proposed for your AI agent', prop.proposed === true, prop);
const acc = await api.op('proposals.accept', { proposal: prop.proposal }, O);
const f7b = await api.op('feedback.get', { feedback: f7.id }, O);
const bal2 = await api.op('loyalty.balance', { guest: ana.id }, O);
t('accepted: the recovery is sent and the offer is on the guest', acc.applied === 1 && f7b.recovery_status === 'sent' && bal2.offers.some((o) => o.value_minor === 1200), { acc: acc.proposal.status, f: f7b.recovery_status, offers: bal2.offers });

/* ------------------------------------------------------------- reviews */

const srcs = await api.op('reviews.sources', {}, O);
const google = srcs.sources.find((s) => s.platform === 'google');
t('reviews.sources suggests the country platforms', srcs.suggested.some((x) => x.platform === 'google'), srcs.suggested);
const sync = await api.op('reviews.sync', { source: google.id }, O);
t('Sync reviews asks your AI agent once (reviews_sync)', sync.asked === true && (await tasksFor(google.id, 'reviews_sync')).length === 1);
const imp = await api.op('reviews.import', { source: google.id, items: [{ ext_id: 'g1', author: 'Mei Ling', rating: 5, text: 'Best laksa in Bangsar', posted_at: '2026-11-17' }, { ext_id: 'g2', author: 'Raj K', rating: 2, text: 'Slow service on Friday', posted_at: '2026-11-18' }] }, A);
t('import adds the reviews and closes the sync ask', imp.added === 2 && imp.source.ask.ended_at !== '', imp);
const rl = await api.op('reviews.list', {}, O);
const r1 = rl.reviews.find((r) => r.ext_id === 'g1');
const r2 = rl.reviews.find((r) => r.ext_id === 'g2');
t('no reply drafts asked while the switch is off', (await tasksFor(r1.id, 'review_reply_draft')).length === 0);
await api.op('settings.automatic', { key: 'review_draft_on_import', on: true }, O);
const imp2 = await api.op('reviews.import', { source: google.id, items: [{ ext_id: 'g2', author: 'Raj K', rating: 2, text: 'Slow service on Friday (edited)' }, { ext_id: 'g3', author: 'Tom', rating: 4, text: 'Good' }] }, A);
const r3 = (await api.op('reviews.list', {}, O)).reviews.find((r) => r.ext_id === 'g3');
await cron('deferred');
t('with the switch on, only the new review asks for a draft, once', imp2.added === 1 && imp2.updated === 1 && (await tasksFor(r3.id, 'review_reply_draft')).length === 1 && (await tasksFor(r2.id, 'review_reply_draft')).length === 0, imp2);
await api.op('reviews.reply-draft', { review: r2.id, text: 'Thank you, Raj. We are sorry Friday was slow; please let us make it up to you.' }, A);
const apr = await api.op('reviews.approve-reply', { review: r2.id, why: 'Reply ready' }, A);
t('posting a reply is proposed for your AI agent; nothing is asked yet', apr.proposed === true && (await tasksFor(r2.id, 'review_reply_post')).length === 0, apr);
const rv2 = await api.op('reviews.get', { review: r2.id }, O);
t('the review shows the waiting proposal', rv2.proposal === apr.proposal && rv2.reply_status === 'drafted', rv2);
await api.op('proposals.accept', { proposal: apr.proposal }, O);
t('approval by a person fires review_reply_post exactly once', (await tasksFor(r2.id, 'review_reply_post')).length === 1, await tasksFor(r2.id));
const again2 = await api.op('reviews.approve-reply', { review: r2.id }, O);
t('approving again while it is open does not fire a second time', again2.post_asked === false && (await tasksFor(r2.id, 'review_reply_post')).length === 1, again2);
await api.op('reviews.reply-posted', { review: r2.id, url: 'https://maps.google.com/reply/1' }, A);
const rv2b = await api.op('reviews.get', { review: r2.id }, O);
t('reply posted closes the ask', rv2b.reply_status === 'posted' && rv2b.ask_post.ended_at !== '', rv2b);

/* ----------------------------------------------------------- campaigns */

const cy = (await api.op('guests.upsert', { name: 'Cy Lim', phone: '0171112222' }, O)).guest;
await api.op('consent.grant', { guest: cy.id, channel: 'whatsapp', purpose: 'marketing' }, O);
const draft = await api.op('campaigns.save', { name: 'Cendol week', channel: 'whatsapp', audience: { preset: 'everyone' }, body: 'Hi {first_name}, cendol is two for one this week.' }, A);
t('your AI agent drafts a campaign directly', draft.created === true && draft.campaign.made_by === 'agent', draft.campaign);
const est = await api.op('campaigns.get', { campaign: draft.campaign.id }, A);
t('the estimate counts recipients with consent and those without', est.live.recipients >= 1 && est.live.blocked_no_consent >= 1 && est.live.cost_minor === est.live.recipients * 35, est.live);
const send = await api.op('campaigns.send', { campaign: draft.campaign.id, why: 'Quiet week' }, A);
const pp = await api.op('proposals.get', { proposal: send.proposal }, O);
const fields = Object.fromEntries(pp.proposal.changes[0].fields.map((f) => [f.name, f.after]));
t('the agent\'s send becomes a proposal with recipients and cost', send.proposed === true && Number(fields.recipients) === est.live.recipients && String(fields.cost).indexOf('MYR') === 0, fields);
const cl = await api.op('campaigns.list', {}, O);
t('the campaign shows as proposed', cl.campaigns.find((c) => c.id === draft.campaign.id).status === 'proposed');
await api.op('settings.guards', { campaign_budget_minor_month: 20 }, O);
const capped = await api.call('campaigns.send', { campaign: draft.campaign.id }, O);
t('the monthly budget cap refuses a campaign that costs more', capped.status === 409 && capped.body.code === 'budget_cap', capped.body);
await api.op('settings.guards', { campaign_budget_minor_month: 100000 }, O);
const sent = await api.op('proposals.accept', { proposal: send.proposal }, O);
await cron('reach_send');
const sentC = await api.op('campaigns.get', { campaign: draft.campaign.id }, O);
t('accepted: the campaign goes to the guests with consent only', sent.applied === 1 && sentC.status === 'sent' && sentC.sent.sent + sentC.sent.queued === est.live.recipients, sentC.sent);
const ms2 = await api.op('messages.list', { campaign: draft.campaign.id }, O);
t('no campaign message to a guest without consent', ms2.messages.every((m) => m.guest !== ben.id), ms2.messages.map((m) => m.guest));
const sms2 = await api.op('campaigns.save', { name: 'Gap test', channel: 'whatsapp', audience: { preset: 'everyone' }, body: 'Another offer' }, O);
const est2 = await api.op('campaigns.get', { campaign: sms2.campaign.id }, O);
t('guests messaged with marketing in the last days are skipped (gap)', est2.live.recent >= 1, est2.live);

/* ------------------------------------------------------------ journeys */

const dee = (await api.op('guests.upsert', { name: 'Dee Wong', phone: '0122223333', email: 'dee@example.com' }, O)).guest;
await api.op('consent.grant', { guest: dee.id, channel: 'email', purpose: 'feedback' }, O);
await api.op('consent.grant', { guest: dee.id, channel: 'sms', purpose: 'marketing' }, O);
const jn = await api.call('journeys.save', { key: 'first_visit', active: true }, A);
t('your AI agent cannot switch journeys', jn.status === 403);
await api.op('journeys.save', { key: 'first_visit', active: true, channel: 'sms' }, O);
await api.op('consent.grant', { guest: dee.id, channel: 'sms', purpose: 'feedback' }, O);
const sd = await sale([{ item: I.laksa, qty: 1 }], dee.id);
const fbDee = (await api.op('reach.receipt', { token: (await api.op('sales.get', { sale: sd.sale.id }, O)).token }, { as: 'anon' })).feedback;
await cron('reach_journeys');
let jm = (await api.op('messages.list', { guest: dee.id }, O)).messages.filter((m) => m.journey === 'first_visit');
t('first_visit waits for its delay', jm.length === 0, jm);
await api.op('test.age', { collection: 'feedback', record: (await api.op('test.get', { collection: 'feedback', field: 'token', value: fbDee }, O)).id, minutes: 200 }, O);
await cron('reach_journeys');
await cron('reach_journeys');
jm = (await api.op('messages.list', { guest: dee.id }, O)).messages.filter((m) => m.journey === 'first_visit');
t('first_visit sends once, with the feedback link', jm.length === 1 && jm[0].purpose === 'feedback' && jm[0].body.indexOf(base + '/#/p/feedback/' + fbDee) > 0, jm);
const today = new Date();
const bd = new Date(today.getTime() + 3 * 86400000);
const mmdd = String(bd.getUTCMonth() + 1).padStart(2, '0') + '-' + String(bd.getUTCDate()).padStart(2, '0');
await api.op('guests.update', { guest: dee.id, birthday: mmdd }, O);
await api.op('journeys.save', { key: 'birthday', active: true, channel: 'sms', settings: { days_before: 7 } }, O);
await api.op('messages.settings-save', { options: { gap_days: 0 } }, O);
await cron('reach_journeys');
await cron('reach_journeys');
const bm = (await api.op('messages.list', { guest: dee.id }, O)).messages.filter((m) => m.journey === 'birthday');
t('the birthday journey sends once per guest per year', bm.length === 1 && bm[0].purpose === 'marketing', bm);
await api.op('journeys.save', { key: 'rebook', active: true, channel: 'sms', settings: { delay_days: 1 } }, O);
const yday = new Date(Date.now() - 1 * 86400000).toISOString().slice(0, 10);
const ellie = (await api.op('guests.upsert', { name: 'Ellie Ho', phone: '0133334444' }, O)).guest;
await api.op('consent.grant', { guest: ellie.id, channel: 'sms', purpose: 'marketing' }, O);
await api.op('test.booking', { outlet, guest: ellie.id, day: yday, status: 'no_show' }, O);
await cron('reach_journeys');
await cron('reach_journeys');
const rbm = (await api.op('messages.list', { guest: ellie.id }, O)).messages.filter((m) => m.journey === 'rebook');
t('the rebook journey sends once per missed booking', rbm.length === 1, rbm);
await cron('guests_nightly');

/* ---------------------------------------------------------- slow shifts */

const d2 = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
const d3 = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
const ss1 = await api.op('test.slow-shift', { outlet, day: d2, period: 'Lunch' }, O);
t('a slow shift with the switch off makes no campaign and asks nothing', ss1.created === true && ss1.slow_shift.campaign === '', ss1);
await api.op('settings.automatic', { key: 'campaign_on_slow_shift', on: true }, O);
const ss2 = await api.op('test.slow-shift', { outlet, day: d3, period: 'Dinner' }, O);
t('with the switch on a slow shift gets a draft campaign', ss2.created === true && ss2.slow_shift.campaign !== '', ss2);
const ss2b = await api.op('test.slow-shift', { outlet, day: d3, period: 'Dinner', booked: 10 }, O);
t('noting it again changes the figures only', ss2b.created === false && ss2b.slow_shift.booked_covers === 10);
await cron('deferred');
t('campaign_draft fired exactly once for that slow shift', (await tasksFor(ss2.slow_shift.campaign, 'campaign_draft')).length === 1, await tasksFor(ss2.slow_shift.campaign));
t('and never for the shift found with the switch off', (await tasks()).filter((x) => JSON.stringify(x).indexOf('campaign_draft') >= 0).length === 1);

/* --------------------------------------------- the booking page's tick */

const gil = (await api.op('guests.upsert', { name: 'Gil Park', phone: '0166667777', email: 'gil@example.com' }, O)).guest;
await api.op('test.emit', { event: 'booking.created', payload: JSON.stringify({ booking: { id: 'b1', guest: gil.id, outlet }, consent: { marketing: { granted: true, channels: ['sms', 'whatsapp', 'email'], at: new Date().toISOString(), source: 'booking page', proof: '203.0.113.9' } } }) }, O);
const gilP = await api.op('guests.get', { guest: gil.id }, O);
t('the booking page marketing tick goes into the consent ledger', gilP.guest.consent.sms.marketing === 'granted' && gilP.guest.consent.email.marketing === 'granted' && gilP.consent.history.every((h) => h.source === 'Booking page' && h.wording === 'Send me news and offers'), gilP.consent.history);

/* ------------------------------------------------------------- merge */

const fay1 = (await api.op('guests.upsert', { name: 'Fay Ng', phone: '0144445555' }, O)).guest;
const fay2 = (await api.op('guests.upsert', { name: 'Fay Ng', email: 'fay@example.com' }, O)).guest;
await api.op('consent.grant', { guest: fay1.id, channel: 'sms', purpose: 'marketing' }, O);
await api.op('consent.grant', { guest: fay2.id, channel: 'email', purpose: 'marketing' }, O);
await api.op('consent.revoke', { guest: fay2.id, channel: 'email', purpose: 'marketing' }, O);
await sale([{ item: I.laksa, qty: 1 }], fay1.id);
await sale([{ item: I.satay, qty: 1 }], fay2.id);
const mp = await api.op('guests.merge', { keep: fay1.id, merge: fay2.id, why: 'Same person' }, A);
t('a merge from your AI agent is proposed', mp.proposed === true, mp);
await api.op('proposals.accept', { proposal: mp.proposal }, O);
const fay = await api.op('guests.get', { guest: fay1.id }, O);
t('merge keeps both visits', fay.guest.visits === 2 && fay.visits.length === 2, fay.guest);
t('merge keeps the consent history of both', fay.consent.history.length === 3 && fay.guest.consent.email.marketing === 'revoked' && fay.guest.consent.sms.marketing === 'granted' && fay.guest.email === 'fay@example.com', fay.consent);
const old = await api.op('guests.get', { guest: fay2.id }, O);
t('the merged guest opens as the kept one', old.guest.id === fay1.id);

/* ---------------------------------------------------------- agent rules */

const nt = await api.op('guests.note', { guest: ana.id, text: 'Prefers the window table', append: true }, A);
t('your AI agent writes notes', nt.notes.indexOf('Prefers the window table') > 0);
const tg = await api.op('guests.tag', { guest: ana.id, add: ['window-seat'] }, A);
t('your AI agent writes staff tags', tg.added[0] === 'window-seat');
const audit = await api.op('audit.list', { op: 'guests.tag' }, O);
const row = (audit.rows || audit.entries || audit).find?.((x) => x.op === 'guests.tag');
t('its tag is revertible from Activity', row && row.revertible === true, row);
if (row) {
  await api.op('audit.revert', { entry: row.id }, O);
  const back = await api.op('guests.get', { guest: ana.id }, O);
  t('Activity puts the tag back', !back.guest.tags.includes('window-seat'), back.guest.tags);
}
const upd = await api.op('guests.update', { guest: ana.id, allergies: { codes: ['peanuts'], note: 'severe' } }, A);
t('other edits from your AI agent are proposed', upd.proposed === true);
for (const [op, p] of [['guests.delete', { guest: ana.id }], ['guests.export', {}], ['messages.test', { channel: 'sms', to: '+60123456789' }], ['loyalty.adjust', { guest: ana.id, points: 5, reason: 'x' }], ['consent.grant', { guest: ana.id, channel: 'email', purpose: 'marketing' }], ['messages.settings-save', {}], ['campaigns.ask', {}]]) {
  const r = await api.call(op, p, A);
  t('your AI agent is refused ' + op, r.status === 403 && r.body.code === 'agent_not_permitted', r.body);
}

/* ------------------------------------------------------ delete, export */

const exp = await fetch(base + '/api/ops/guests/export?guest=' + ana.id, { headers: { authorization: (await api.op('auth.refresh', {}, O)).token, Origin: base } });
const expText = await exp.text();
t('export of one guest is JSON with visits and consent', exp.status === 200 && JSON.parse(expText).guest.id === ana.id && JSON.parse(expText).consent.history.length > 0, expText.slice(0, 200));
api.forget(DEMO.owner);
const gone = await api.call('guests.delete', { guest: ben.id }, { as: 'owner', pin: true });
const benAfter = await api.call('guests.get', { guest: ben.id }, O);
t('delete purges a guest (needs the approval PIN)', gone.status === 200 && benAfter.status === 410, { gone: gone.body, after: benAfter.status });
const bm2 = await api.op('messages.list', { guest: ben.id }, O);
t('the deleted guest\'s message texts and addresses are erased', bm2.messages.every((m) => m.to === '' && m.body === ''), bm2.messages);

/* ------------------------------------------------------- public pages */

const unsubTok = { token: (await api.op('test.get', { collection: 'guests', field: 'id', value: cy.id }, O)).unsub_token };
if (unsubTok.token) {
  const up = await api.op('reach.unsubscribe-page', { token: unsubTok.token }, { as: 'anon' });
  t('the unsubscribe page names the business and the channels', up.business === 'Demo Kitchen' && up.channels.find((c) => c.channel === 'whatsapp').marketing === true, up);
  const us2 = await api.op('reach.unsubscribe', { token: unsubTok.token }, { as: 'anon' });
  t('unsubscribe revokes marketing everywhere', us2.channels.every((c) => c.marketing === false), us2);
}
await api.op('outlets.update', { outlet, public_slug: 'demo-bangsar' }, O);
const page = await api.op('catering.page', { outlet: 'demo-bangsar' }, { as: 'anon' });
t('the catering form page by slug', page.outlet === 'Bangsar', page);
await api.op('settings.automatic', { key: 'catering_on_submit', on: true }, O);
await api.op('catering.submit', { outlet: 'demo-bangsar', name: 'Office party', email: 'hr@corp.example', guests: 40, day: d3, budget: '3000.00', note: 'Lunch buffet' }, { as: 'anon' });
const leads = await api.op('catering.list', {}, O);
await cron('deferred');
t('a form request becomes a lead and asks your AI agent once', leads.leads.length === 1 && (await tasksFor(leads.leads[0].id, 'catering_lead')).length === 1);
const links = await api.op('reach.links', { outlet: 'demo-bangsar' }, { as: 'anon' });
t('reach.links by slug', links.links.length === 2);
const sum = await api.op('reach.summary', {}, O);
t('reach.summary for Home', sum.has_data === true && sum.weeks.length === 8 && sum.reviews[0].platform === 'google', sum);

/* ------------------------------------------------- a server on a device */

const staff = await api.op('staff.add', { name: 'Sam Server', role: 'server', pin: '2468' }, O);
await api.device('register');
await api.unlock('register', staff.id, '2468');
const D = { as: 'device:register' };
const dfind = await api.call('guests.find', { q: 'Ana' }, D);
const dlist = await api.call('guests.list', {}, D);
const dup = await api.call('guests.upsert', { name: 'Walk In', phone: '0155556666' }, D);
t('a server on a register finds and adds guests', dfind.status === 200 && dfind.body.guests.length >= 1 && dup.status === 200, { dfind: dfind.status, dup: dup.body });
t('the guest list is a back-office page', dlist.status === 403 && dlist.body.code === 'not_on_device', dlist.body);
const dc = await api.op('checks.open', { mode: 'counter', lines: [{ item: I.laksa, qty: 1 }] }, D);
const datt = await api.call('guests.attach', { check: dc.id, guest: dup.body.guest.id }, D);
const dbal = await api.call('loyalty.balance', { guest: ana.id }, D);
t('a server attaches a guest and reads loyalty on the register', datt.status === 200 && dbal.status === 200, { datt: datt.body, dbal: dbal.status });
const ddel = await api.call('guests.delete', { guest: ana.id }, D);
t('a server cannot delete guests', ddel.status === 403, ddel.body);

done('flows');
