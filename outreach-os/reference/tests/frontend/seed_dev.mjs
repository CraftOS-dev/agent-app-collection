// A small realistic data set through the real operations (scratch only, port 3202 with the mock
// bridge 3302): two outreaches, people prepared by the agent simulator, some approved, emails sent by
// the sender cron in an all-day window, replies dropped into threads and labelled.
//   node seed_dev.mjs <app dir> [phase]   phase: setup (default) | replies
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';

const APP = process.argv[2];
const { client } = await import(pathToFileURL(join(APP, 'tools/dev/api.mjs')).href);
const { simulate } = await import(pathToFileURL(join(APP, 'tools/dev/agent_sim.mjs')).href);
const phase = process.argv[3] ?? 'setup';
const PORT = 3202;
const api = client({ port: PORT, app: APP });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function prepareAll() {
  for (let i = 0; i < 12; i++) {
    const done = await simulate({ port: PORT, app: APP }, { labelOf: (r) => (/#label=([a-z_]+)/.exec(r.body ?? '')?.[1] ?? 'interested') });
    if (done.length === 0) {
      await sleep(1500);
      const again = await simulate({ port: PORT, app: APP });
      if (again.length === 0) break;
    }
  }
}

if (phase === 'setup') {
  await api.op('setup.init', { timezone: 'Asia/Tokyo' }).catch(() => undefined);
  await api.op('settings.update', { send_start: '00:00', send_end: '23:59', send_days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'], gap_minutes: 1, daily_limit: 200, sender_name: 'Sam Carter', signature: 'Sam Carter\nCarter Freight Software' });
  await api.op('mail.status', {}).catch((e) => console.log('mail.status', e.message));
  const a = await api.op('outreach.create', { goal: 'Logistics CTOs in Japan\nWe build route planning software for mid-size freight companies. I would like a 20 minute call to show how it cuts empty miles.', website: 'https://carterfreight.example' });
  const b = await api.op('outreach.create', { goal: 'Series A fintech founders\nIntroducing our ledger API; looking for two design partners this quarter.' });
  const ida = a.outreach.id;
  const idb = b.outreach.id;
  await api.op('people.add', { outreach: ida, text: ['Aiko Tanaka <aiko@acmefreight.example>', 'Kenji Sato, kenji@tokaiexpress.example, Tokai Express, CTO', 'Maya Lin, maya@nipponhaul.example, Nippon Haul, VP Engineering', 'Hana Ito <hana@sakurashipping.example>', 'Ravi Kim <ravi@blueharbor.example>', 'Yuki Brown <yuki@kantomovers.example>', 'Leah Weber <leah@ryokancargo.example>', 'Omar Nair <omar@shinkaiports.example>', 'Ines Costa <ines@hokutolines.example>'].join('\n') });
  await api.op('people.add', { outreach: idb, text: ['Sofia Meyer <sofia@ledgerly.example>', 'Noah Fischer <noah@paylane.example>', 'Clara Rossi <clara@coinbridge.example>', 'Felix Berg <felix@tallyhub.example>', 'Mei Haddad <mei@monetalabs.example>'].join('\n') });
  await api.op('outreach.start', { outreach: ida });
  await api.op('outreach.start', { outreach: idb });
  await prepareAll();
  // Approve most of the Review queue (the rest stays for the Review page).
  const cards = await api.op('emails.list', { status: 'review' });
  let n = 0;
  for (const c of cards.cards) {
    if (c.type !== 'person') continue;
    if (n++ >= 8) break;
    await api.op('emails.approve', { person: c.person.id });
  }
  console.log(JSON.stringify((await api.op('app.home', {})).columns));
}

if (phase === 'replies') {
  const people = (await api.op('people.list', { column: 'sent', limit: 50 })).people.concat((await api.op('people.list', { column: 'followup', limit: 50 })).people);
  const kinds = ['interested', 'not_now', 'question', 'bounce', 'auto'];
  let i = 0;
  for (const p of people.slice(0, 5)) {
    const detail = await api.op('people.get', { person: p.id });
    const thread = detail.person.thread_id;
    if (!thread) continue;
    const k = kinds[i++ % kinds.length];
    const body = k === 'interested' ? 'Hi Sam, thanks. Empty miles on the Nagoya routes are exactly what we look at this quarter. Could you send a short overview first? #label=interested' : k === 'not_now' ? 'We are mid-migration. Could you check back in Q2? #label=not_now' : k === 'question' ? 'Who else do you work with in Japan? #label=question' : 'Out of office until Monday.';
    const res = await fetch('http://127.0.0.1:3302/mock/inbox', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ thread_id: thread, from: p.email, from_name: p.name, kind: k === 'bounce' ? 'bounce' : k === 'auto' ? 'auto' : 'human', body }) });
    console.log(p.email, k, res.status);
  }
  await api.op('mail.sweep', {}).catch((e) => console.log('sweep', e.message));
  await sleep(1000);
  await prepareAll();
  console.log(JSON.stringify((await api.op('app.home', {})).columns));
}
