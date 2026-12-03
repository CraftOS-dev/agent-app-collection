/// <reference path="../pb_data/types.d.ts" />
/**
 * Boot, live-update marks, write guards and background jobs.
 *
 * Boot: keep the app handle for the jobs (a pooled runtime can carry a
 * finished transaction as $app into a cron job), quiet the SQL echo, make
 * the key file when missing, build the caches every runtime reads from the
 * app store (catalog, shipped modules, events, guide, countries, search
 * providers, jobs) and add the holidays new country data brings. Nothing
 * asks your AI agent at boot.
 *
 * Every saved or deleted record marks its collection as changed; the
 * dispatcher then tells open screens (lib_bus). Collections change only
 * through the app's operations: raw API writes, even a superuser's, are
 * refused (the platform's trigger queue is its own), and the collections
 * holding PIN and token hashes, sessions and approvals cannot be read raw.
 *
 * Jobs (plain code; a job never fires a trigger except an ask a cooldown
 * held back, sent once): every minute the deferred asks, idle staff
 * sessions locked, module cron jobs due (cron_<module>.js); nightly the
 * proposal expiry.
 */

onBootstrap((e) => {
  e.next();
  e.app.store().set('ro_app', e.app);
  for (const name of ['concurrentDB', 'nonconcurrentDB', 'auxConcurrentDB', 'auxNonconcurrentDB']) {
    try {
      const db = $app[name]();
      db.queryLogFunc = null;
      db.execLogFunc = null;
    } catch (err) {
      console.log('[ro] could not quiet ' + name + ': ' + err);
    }
  }
  try {
    if (require(`${__hooks}/lib_seal.js`).ensureKey()) console.log('[ro] made a new key file (.seal-key)');
  } catch (err) {
    console.error('[ro] key file:', err);
  }
  const t0 = Date.now();
  for (const lib of ['lib_catalog', 'lib_events', 'lib_guide', 'lib_countries', 'lib_search', 'lib_agent']) {
    try {
      require(`${__hooks}/${lib}.js`).warm(e.app);
    } catch (err) {
      console.error('[ro] boot cache ' + lib + ':', err);
    }
  }
  // Load the kernel libraries once here, so the pool's runtimes reuse their compiled code.
  for (const lib of ['lib_util', 'lib_money', 'lib_auth', 'lib_ops', 'lib_bus', 'lib_audit', 'lib_settings', 'lib_outlets', 'lib_tax', 'lib_staff', 'lib_devices', 'lib_approve', 'lib_calendar', 'lib_seal', 'lib_proposals', 'lib_agent', 'lib_notify', 'lib_search', 'lib_files', 'lib_shell', 'lib_inbox']) {
    try {
      require(`${__hooks}/${lib}.js`);
    } catch (err) {
      console.error('[ro] boot load ' + lib + ':', err);
    }
  }
  const t1 = Date.now();
  if (!e.app.hasTable('settings')) return;
  try {
    const n = require(`${__hooks}/lib_calendar.js`).seedAll(e.app);
    if (n > 0) console.log('[ro] added ' + n + ' holidays from new country data');
  } catch (err) {
    console.error('[ro] holiday seeding failed:', err);
  }
  console.log('[ro] boot: caches ' + (t1 - t0) + ' ms, seeding ' + (Date.now() - t1) + ' ms');
});

// No app-wide routerUse here: a JS middleware holds one of PocketBase's pooled
// runtimes for the whole request. Operation answers are gzip-compressed by the
// Go middleware on each generated route (tools/gen.mjs).

onRecordCreate((e) => {
  e.app.store().set('ro_d_' + e.record.collection().name, true);
  e.app.store().set('ro_d__any', true);
  e.next();
});

onRecordUpdate((e) => {
  e.app.store().set('ro_d_' + e.record.collection().name, true);
  e.app.store().set('ro_d__any', true);
  e.next();
});

onRecordDelete((e) => {
  e.app.store().set('ro_d_' + e.record.collection().name, true);
  e.app.store().set('ro_d__any', true);
  e.next();
});

onRecordCreateRequest((e) => {
  if (e.record.collection().name === require(`${__hooks}/_triggers_lib.js`).TRIGGER_COLLECTION) return e.next();
  throw new BadRequestError('"' + e.record.collection().name + '" changes only through the app\'s operations (they check rights, keep history and write the audit trail). Run app.guide to see them.');
});

onRecordUpdateRequest((e) => {
  if (e.record.collection().name === require(`${__hooks}/_triggers_lib.js`).TRIGGER_COLLECTION) return e.next();
  throw new BadRequestError('"' + e.record.collection().name + '" changes only through the app\'s operations. Run app.guide to see them.');
});

onRecordDeleteRequest((e) => {
  if (e.record.collection().name === require(`${__hooks}/_triggers_lib.js`).TRIGGER_COLLECTION) return e.next();
  throw new BadRequestError('"' + e.record.collection().name + '" changes only through the app\'s operations. Run app.guide to see them.');
});

onRecordsListRequest(
  (e) => {
    throw new ForbiddenError('This collection is read through the app\'s operations only.');
  },
  'pin_vault',
  'members',
  'staff',
  'staff_sessions',
  'devices',
  'approvals_used',
  'counters',
);

onRecordViewRequest(
  (e) => {
    throw new ForbiddenError('This collection is read through the app\'s operations only.');
  },
  'pin_vault',
  'members',
  'staff',
  'staff_sessions',
  'devices',
  'approvals_used',
  'counters',
);

// The platform's task queue changes outside the app's operations (your AI agent claims, progresses and
// completes a task through the framework's routes; _triggers.pb.js mirrors it onto agent_requests). Tell open
// screens at once instead of at the next minute's flush, so a person sees the agent take and finish the work.
onRecordAfterCreateSuccess((e) => {
  e.next();
  require(`${__hooks}/lib_bus.js`).flush(e.app);
}, '_a2app_tasks');

onRecordAfterUpdateSuccess((e) => {
  e.next();
  require(`${__hooks}/lib_bus.js`).flush(e.app);
}, '_a2app_tasks');

cronAdd('ro_minute', '* * * * *', () => {
  const app = $app.store().get('ro_app') || $app;
  if (app.isTransactional()) return;
  if (!app.hasTable('settings')) return;
  try {
    require(`${__hooks}/lib_agent.js`).sendDeferred(app);
  } catch (err) {
    console.error('[ro] asking your AI agent failed:', err);
  }
  try {
    require(`${__hooks}/lib_devices.js`).expireSessions(app);
  } catch (err) {
    console.error('[ro] locking idle sessions failed:', err);
  }
  try {
    require(`${__hooks}/lib_events.js`).runDue(app, Date.now());
  } catch (err) {
    console.error('[ro] module cron failed:', err);
  }
  require(`${__hooks}/lib_bus.js`).flush(app);
});

cronAdd('ro_nightly', '23 3 * * *', () => {
  const app = $app.store().get('ro_app') || $app;
  if (app.isTransactional()) return;
  if (!app.hasTable('settings')) return;
  try {
    require(`${__hooks}/lib_proposals.js`).expire(app);
  } catch (err) {
    console.error('[ro] proposal expiry failed:', err);
  }
  require(`${__hooks}/lib_bus.js`).flush(app);
});
