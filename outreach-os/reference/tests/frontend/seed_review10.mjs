// The owner's live state for the screen (QUALIFY.md Q5): a fresh database, one running outreach whose 10 people
// were researched and drafted before the screen existed (in Review, never checked). Through the real operations
// and the agent simulator; prints the outreach id.
//   node seed_review10.mjs <app dir>      (server on 3202, mock bridge 3302, database just wiped)
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';

const APP = process.argv[2];
const { client } = await import(pathToFileURL(join(APP, 'tools/dev/api.mjs')).href);
const { simulate } = await import(pathToFileURL(join(APP, 'tools/dev/agent_sim.mjs')).href);
const api = client({ port: 3202, app: APP });
await api.op('setup.init', { timezone: 'Asia/Tokyo' });
await api.op('settings.update', { sender_name: 'Maya Chen', signature: 'Maya Chen\nFounder, Fieldnote' });
const o = (await api.op('outreach.create', { goal: 'People who would use CraftBot and give it a star: developers who run AI agents on their own machines.', website: 'https://craftbot.example', audience: 'Developers who run local AI agents' })).outreach;
const names = [
  ['Peter Steinberger', 'Creator of OpenClaw', 'OpenClaw / OpenAI', 'openclaw.ai'],
  ['Lena Fischer', 'Staff Engineer', 'Tidewater Labs', 'tidewater.dev'],
  ['Marco Bianchi', 'Founder', 'Quayside Tools', 'quayside.tools'],
  ['Sofia Lind', 'Developer Advocate', 'Northwind Cloud', 'northwind.dev'],
  ['Ravi Menon', 'Indie Hacker', 'ravi.build', 'ravi.build'],
  ['Hana Kim', 'ML Engineer', 'Pinecone Row', 'pineconerow.io'],
  ['Tom Becker', 'CTO', 'Lantern Ops', 'lanternops.com'],
  ['Ana Costa', 'Open Source Maintainer', 'agentkit', 'agentkit.dev'],
  ['Yuki Sato', 'Engineering Manager', 'Kumo Systems', 'kumo.systems'],
  ['Omar Haddad', 'Platform Engineer', 'Siteflow', 'siteflow.ae'],
];
const people = names.map(([name, role, company, domain]) => ({ name, role, company, email: name.split(' ')[0].toLowerCase() + '@' + domain, website: 'https://' + domain }));
await api.op('people.add', { outreach: o.id, people: JSON.stringify(people) });
await api.op('outreach.start', { outreach: o.id });
// Screen (everyone kept, as before the screen existed) and prepare until all ten wait in Review.
const stages = async () => (await api.op('people.list', { outreach: o.id, limit: 50 })).people.map((p) => p.stage);
for (let i = 0; i < 60 && !(await stages()).every((s) => s === 'review'); i++) {
  await simulate({ port: 3202, app: APP }, { only: (r) => r.trigger === 'prepare_people' || r.trigger === 'qualify_people' });
  const st = await stages();
  if (st.some((s) => s === 'qualified') && !st.some((s) => s === 'researching' || s === 'drafting')) await api.op('agent.retry', { trigger: 'prepare_people', record: o.id }).catch(() => undefined);
  await new Promise((r) => setTimeout(r, 1200));
}
// The live database before the screen: the people never screened (Not checked), drafts in Review.
const { DatabaseSync } = await import('node:sqlite');
const db = new DatabaseSync(join(APP, 'pb', 'pb_data', 'data.db'));
db.exec('PRAGMA busy_timeout = 10000');
db.prepare("UPDATE people SET qualify = NULL, qualified_at = '' WHERE outreach = ?").run(o.id);
db.close();
console.log(o.id, (await stages()).join(','));
