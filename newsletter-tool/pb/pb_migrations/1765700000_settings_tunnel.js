/// <reference path="../pb_data/types.d.ts" />
/**
 * The free web address (lib_tunnel.js): whether it is on, the port it serves,
 * its current and previous address.
 */
migrate(
  (app) => {
    const set = app.findCollectionByNameOrId('settings');
    if (!set.fields.getByName('tunnel')) set.fields.add(new JSONField({ name: 'tunnel', maxSize: 4000 }));
    app.save(set);
  },
  (app) => {
    const set = app.findCollectionByNameOrId('settings');
    set.fields.removeByName('tunnel');
    app.save(set);
  },
);
