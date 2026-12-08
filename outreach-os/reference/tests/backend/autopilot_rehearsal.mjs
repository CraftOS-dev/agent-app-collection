/**
 * The autopilot migration (1750000004) rehearsed on a COPY of the live
 * database taken before the screen (outreach_os_before_qualify_20261116):
 * every migration runs, the people and emails are the same, every
 * outreach gets its autopilot (lead target 50), the settings review every
 * 20 sends, the change log and attachments start empty, and the pages
 * read. The original file is only read (its hash is the same after).
 *
 *   node reference/tests/backend/autopilot_rehearsal.mjs [path to the copied-from data.db]
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { boot, check, summary } from './harness.mjs';

const SOURCE = process.argv[2] || 'C:/Users/zfoong/Desktop/agent/code/git/CraftBot/_agentapp_migration_backup/outreach_os_before_qualify_20261116/data.db';
if (!existsSync(SOURCE)) {
  console.log('autopilot_rehearsal: no database at ' + SOURCE + ' (skipped)');
  console.log('\nautopilot_rehearsal: 0 passed, 0 failed');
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

const t = await boot({ name: 'autopilot_rehearsal', db: SOURCE });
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
} catch (err) {
  check('no exception', false, String(err.stack || err));
} finally {
  t.stop();
}
check('the original database is untouched (same hash)', hash() === h0, [h0, hash()]);
summary('autopilot_rehearsal');
