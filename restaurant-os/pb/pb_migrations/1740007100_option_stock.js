/// <reference path="../pb_data/types.d.ts" />
/**
 * Stock links (integration fix, 2026-11-19).
 *
 *   modifier_options.stock    json { stock_item, recipe, qty, unit }: what one choice
 *                             of the option takes from stock (lib_stock_options.js);
 *                             depleted with its sale line like a set-meal part
 *   stock_settings.refund_unopened_back
 *                             bool (default on): the refund dialog's "Back to stock"
 *                             starts ticked for a line the kitchen never made (never
 *                             sent); the person ticks or unticks it per line
 */
migrate(
  (app) => {
    const opts = app.findCollectionByNameOrId('modifier_options');
    opts.fields.add(new JSONField({ name: 'stock', maxSize: 2000 }));
    app.save(opts);
    const s = app.findCollectionByNameOrId('stock_settings');
    s.fields.add(new BoolField({ name: 'refund_unopened_back' }));
    app.save(s);
    for (const r of app.findRecordsByFilter('stock_settings', '', '', 0, 0)) {
      r.set('refund_unopened_back', true);
      app.save(r);
    }
  },
  (app) => {
    for (const [name, field] of [
      ['modifier_options', 'stock'],
      ['stock_settings', 'refund_unopened_back'],
    ]) {
      try {
        const c = app.findCollectionByNameOrId(name);
        c.fields.removeByName(field);
        app.save(c);
      } catch {
        /* already gone */
      }
    }
  },
);
