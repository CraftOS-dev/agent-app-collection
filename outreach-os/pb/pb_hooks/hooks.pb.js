/// <reference path="../pb_data/types.d.ts" />
/**
 * Boot, live-update marks, write guards and the one minute job (Venture OS
 * hooks.pb.js, trimmed).
 *
 * Boot: keep the app handle for cron (a pooled runtime can carry a finished
 * transaction as $app into a cron job), quiet the SQL echo, put the catalog
 * into the app store and load every library once so a broken file is named
 * at boot. Nothing asks your AI agent at boot: triggers fire only from an
 * op where you act, or from a switch you left on (lib_agent.js).
 *
 * Every saved or deleted record marks its collection as changed; the
 * dispatcher (or the minute job) then tells open screens (lib_bus).
 * Collections change only through the app's operations: raw API writes,
 * even a superuser's, are refused (the platform's trigger queue is its own).
 *
 * Cron: one minute job runs every entry of every pb_hooks/cron_*.js whose
 * schedule matches this minute in the user's zone (lib_cron.runDue).
 */

onBootstrap((e) => {
  e.next();
  e.app.store().set('oo_app', e.app);
  for (const name of ['concurrentDB', 'nonconcurrentDB', 'auxConcurrentDB', 'auxNonconcurrentDB']) {
    try {
      const db = $app[name]();
      db.queryLogFunc = null;
      db.execLogFunc = null;
    } catch (err) {
      console.log('[oo] could not quiet ' + name + ': ' + err);
    }
  }
  try {
    require(`${__hooks}/lib_catalog.js`).warm(e.app);
  } catch (err) {
    console.error('[oo] boot catalog:', err);
  }
  require(`${__hooks}/lib_util.js`).warmRuntime();
});

// The data version (lib_send.slotIso reuses its slot finder while it holds) moves after every committed change.
onRecordAfterCreateSuccess((e) => {
  e.app.store().set('oo_dv', String(Date.now()) + '.' + e.record.id);
  e.next();
});

onRecordAfterUpdateSuccess((e) => {
  e.app.store().set('oo_dv', String(Date.now()) + '.' + e.record.id);
  e.next();
});

onRecordAfterDeleteSuccess((e) => {
  e.app.store().set('oo_dv', String(Date.now()) + '.' + e.record.id);
  e.next();
});

onRecordCreate((e) => {
  e.app.store().set('oo_d_' + e.record.collection().name, true);
  e.app.store().set('oo_d__any', true);
  e.next();
});

onRecordUpdate((e) => {
  // A save writes only what the code changed: a stale copy never rewrites what a nested call wrote (lib_guard).
  require(`${__hooks}/lib_guard.js`).freshen(e.app, e.record);
  e.app.store().set('oo_d_' + e.record.collection().name, true);
  e.app.store().set('oo_d__any', true);
  e.next();
});

onRecordDelete((e) => {
  e.app.store().set('oo_d_' + e.record.collection().name, true);
  e.app.store().set('oo_d__any', true);
  e.next();
});

onRecordCreateRequest((e) => {
  if (e.record.collection().name === require(`${__hooks}/_triggers_lib.js`).TRIGGER_COLLECTION) return e.next();
  throw new BadRequestError('"' + e.record.collection().name + '" changes only through the app\'s operations (they keep the pipeline, the feed and the audit trail right). Run app.guide to see them.');
});

onRecordUpdateRequest((e) => {
  if (e.record.collection().name === require(`${__hooks}/_triggers_lib.js`).TRIGGER_COLLECTION) return e.next();
  throw new BadRequestError('"' + e.record.collection().name + '" changes only through the app\'s operations. Run app.guide to see them.');
});

onRecordDeleteRequest((e) => {
  if (e.record.collection().name === require(`${__hooks}/_triggers_lib.js`).TRIGGER_COLLECTION) return e.next();
  throw new BadRequestError('"' + e.record.collection().name + '" changes only through the app\'s operations. Run app.guide to see them.');
});

cronAdd('oo_minute', '* * * * *', () => {
  const app = $app.store().get('oo_app') || $app;
  if (app.isTransactional()) return;
  try {
    require(`${__hooks}/lib_cron.js`).runDue(app);
  } catch (err) {
    console.error('[oo] cron failed:', err);
  }
  require(`${__hooks}/lib_bus.js`).flush(app);
});
