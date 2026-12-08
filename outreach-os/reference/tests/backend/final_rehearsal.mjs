/**
 * The final migrations (1750000004 autopilot, 1750000005 referred)
 * rehearsed on a COPY of the live database taken before the autopilot
 * (outreach_os_before_autopilot_20261117):
 * every migration runs, the people and emails are the same, every
 * outreach gets its autopilot (lead target 50), the settings review every
 * 20 sends, the change log and attachments start empty, and the pages
 * read. The original file is only read (its hash is the same after).
 *
 *   node reference/tests/backend/final_rehearsal.mjs [path to the copied-from data.db]
 */
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { boot, check, summary } from './harness.mjs';

const SOURCE = process.argv[2] || 'C:/Users/zfoong/Desktop/agent/code/git/CraftBot/_agentapp_migration_backup/outreach_os_before_autopilot_20261117/data.db';
if (!existsSync(SOURCE)) {
  console.log('final_rehearsal: no database at ' + SOURCE + ' (skipped)');
  console.log('\nfinal_rehearsal: 0 passed, 0 failed');
  process.exit(0);
}
const hash = () => createHash('md5').update(readFileSync(SOURCE)).digest('hex');
const h0 = hash();
const before = (() => {
  const db = new DatabaseSync(SOURCE, { readOnly: true });
  const people = db.prepare('SELECT id, stage FROM people ORDER BY id').all();
  const emails = db.prepare('SELECT id, status, subject, body FROM emails ORDER BY id').all();
  const outreaches = db.prepare('SELECT id, status FROM outreaches ORDER BY id').all();
  db.close();
  return { people, emails, outreaches };
})();

const t = await boot({ name: 'final_rehearsal', db: SOURCE });
const { api } = t;
try {
  const db = t.sql();
  const files = db.prepare("SELECT file FROM _migrations WHERE file LIKE '1750%' ORDER BY file").all().map((r) => r.file);
  check('every app migration ran on the copy, the autopilot and then the referred stage', files[files.length - 2] === '1750000004_autopilot.js' && files[files.length - 1] === '1750000005_referred.js' && files.length === 6, files);
  const people = db.prepare('SELECT id, stage FROM people ORDER BY id').all();
  const emails = db.prepare('SELECT id, status, subject, body FROM emails ORDER BY id').all();
  const aps = db.prepare('SELECT id, status, autopilot FROM outreaches ORDER BY id').all();
  const settings = db.prepare('SELECT review_every_sends FROM settings').all();
  const changes = db.prepare('SELECT COUNT(*) AS n FROM changes').get().n;
  const attachments = db.prepare('SELECT COUNT(*) AS n FROM attachments').get().n;
  db.close();
  check('the same ' + before.people.length + ' people in the same stages', people.length === before.people.length && people.every((p, i) => p.id === before.people[i].id && p.stage === before.people[i].stage));
  check('the same ' + before.emails.length + ' emails, unchanged', emails.length === before.emails.length && emails.every((e, i) => e.id === before.emails[i].id && e.status === before.emails[i].status && e.subject === before.emails[i].subject && e.body === before.emails[i].body));
  check('every outreach has its autopilot: lead target 50, no empty finds', aps.length === before.outreaches.length && aps.every((o) => JSON.parse(o.autopilot).lead_target === 50 && JSON.parse(o.autopilot).empty_finds === 0), aps.map((o) => o.autopilot));
  check('the settings review the results every 20 sends', settings.length === 1 && settings[0].review_every_sends === 20, settings);
  check('the change log and the attachments start empty', changes === 0 && attachments === 0, [changes, attachments]);
  const list = await api.op('outreach.list', {});
  check('outreach.list reads: the overview and each autopilot in words', typeof list.overview.running === 'number' && list.outreaches.every((r) => r.autopilot && typeof r.autopilot.label === 'string' && r.spark.length === 14), list.overview);
  const o = before.outreaches[0];
  const og = await api.op('outreach.get', { outreach: o.id });
  check('the outreach page loads with its autopilot and an empty change log', og.outreach.autopilot.lead_target === 50 && Array.isArray(og.outreach.changes) && og.outreach.changes.length === 0, og.outreach.autopilot);
  const home = await api.op('app.home', {});
  check('Home reads, nothing waiting for Keep looking', Array.isArray(home.attention) && home.attention.length === 0, home.attention);
  check('settings carry review_every_sends', (await api.op('settings.get', {})).review_every_sends === 20);
  check('the attachments list reads empty', (await api.op('attachments.list', { outreach: o.id })).attachments.length === 0);
  const db2 = t.sql();
  const cols = db2.prepare("SELECT name FROM pragma_table_info('attachments')").all().map((r) => r.name);
  const referred = db2.prepare("SELECT COUNT(*) AS n FROM people WHERE stage = 'referred'").get().n;
  db2.close();
  check('attachments keep who added them (added_by); nobody was a referral', cols.indexOf('added_by') >= 0 && referred === 0, cols);
  const sum = await api.op('outreach.summary', {}, { as: 'agent' });
  check('outreach.summary reads the migrated outreaches', sum.total === before.outreaches.length && sum.outreaches.every((x) => typeof x.state === 'string'), sum);
  const og2 = await api.op('outreach.get', { outreach: o.id }, { as: 'agent' });
  check('the compact outreach.get reads (your AI agent)', og2.outreach.id === o.id && og2.feed === undefined, Object.keys(og2));
} catch (err) {
  check('no exception', false, String(err.stack || err));
} finally {
  t.stop();
}
// A referral moved to Interested before this release becomes referred: rehearsed on a second COPY with one such person written in.
const copyDir = join(tmpdir(), 'oo_final_rehearsal_referral');
mkdirSync(copyDir, { recursive: true });
const copy = join(copyDir, 'data.db');
copyFileSync(SOURCE, copy);
const pid = (() => {
  const db = new DatabaseSync(copy);
  const p = db.prepare("SELECT id, outreach FROM people WHERE stage = 'contacted' LIMIT 1").get();
  db.prepare("UPDATE people SET stage = 'interested', won_at = '2026-11-16 10:00:00.000Z', replied_at = '2026-11-16 10:00:00.000Z' WHERE id = ?").run(p.id);
  db.prepare("INSERT INTO replies (id, person, outreach, gmail_id, thread_id, message_id, from_email, from_name, received_at, subject, snippet, body, kind, label, summary, needs_you, handled, agent, created, updated) VALUES ('referralreply01', ?, ?, 'g1', 't1', '<m1@x>', 'a@b.c', 'A', '2026-11-16 10:00:00.000Z', 'Re: hi', 'Ask Kim', 'Ask Kim', 'human', 'referral', 'Points to Kim', 0, 1, '{}', '2026-11-16 10:00:00.000Z', '2026-11-16 10:00:00.000Z')").run(p.id, p.outreach);
  db.close();
  return p.id;
})();
const t2 = await boot({ name: 'final_rehearsal_referral', db: copy });
try {
  const db = t2.sql();
  const p = db.prepare('SELECT stage, won_at, closed_from FROM people WHERE id = ?').get(pid);
  db.close();
  check('a referral that was counted interested is now referred, the interested milestone gone', p.stage === 'referred' && p.won_at === '' && p.closed_from === 'interested', p);
} catch (err) {
  check('no exception (referral copy)', false, String(err.stack || err));
} finally {
  t2.stop();
}
check('the original database is untouched (same hash)', hash() === h0, [h0, hash()]);
summary('final_rehearsal');
