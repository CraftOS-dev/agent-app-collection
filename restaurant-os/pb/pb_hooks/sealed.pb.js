/// <reference path="../pb_data/types.d.ts" />
/**
 * Sealed credentials never leave in a record answer (agent surface,
 * 2026-11-19).
 *
 * The sealed fields are hidden (migration 1740013000_agent_hidden.js), but
 * PocketBase still answers hidden fields to a superuser, and the A2App
 * adapter lets a credentialled agent act as the app's superuser on the raw
 * records API. This enrich hook empties them in every records API answer
 * (the answer's copy only; nothing is saved), whoever asks. The app's own
 * code reads them from the stored record (record.getString), which no
 * enrich hook touches.
 *
 *   channels             webhook_secret, credentials
 *   messaging_settings   secrets
 */
onRecordEnrich(
  (e) => {
    e.record.set('webhook_secret', '');
    e.record.set('credentials', '');
    e.record.hide('webhook_secret', 'credentials');
    e.next();
  },
  'channels',
);

onRecordEnrich(
  (e) => {
    e.record.set('secrets', {});
    e.record.hide('secrets');
    e.next();
  },
  'messaging_settings',
);
