/// <reference path="../pb_data/types.d.ts" />
/**
 * Sealed credentials are hidden fields (agent surface, 2026-11-19).
 *
 *   channels.webhook_secret        the sealed webhook signing secret
 *   channels.credentials           the sealed platform credentials
 *   messaging_settings.secrets     the sealed provider keys per channel
 *
 * A hidden field is never in a PocketBase API answer and the A2App adapter
 * maps it write-only, so no raw read returns the sealed text, whoever asks;
 * the app reads and writes them in its own code (record.getString), as
 * before. The collections are also off the agent's data plane
 * (tools/gen.mjs x-agent-hidden-collections): this is the second lock.
 */
const HIDE = {
  channels: ['webhook_secret', 'credentials'],
  messaging_settings: ['secrets'],
};

function setHidden(app, on) {
  for (const name of Object.keys(HIDE)) {
    const col = app.findCollectionByNameOrId(name);
    for (const field of HIDE[name]) {
      const f = col.fields.getByName(field);
      if (f) f.hidden = on;
    }
    app.save(col);
  }
}

migrate(
  (app) => setHidden(app, true),
  (app) => setHidden(app, false),
);
