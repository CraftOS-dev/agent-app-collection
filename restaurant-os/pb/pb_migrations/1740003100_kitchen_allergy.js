/// <reference path="../pb_data/types.d.ts" />
/**
 * Kitchen: guest allergies on tickets (integration fix, 2026-11-19).
 *
 *   kitchen_items.allergy                json { codes, note }: the guest's allergy from
 *                                        the check line (the red ALLERGY chip)
 *   kitchen_settings.show_dish_allergens bool (default off): show each dish's own
 *                                        allergens on tickets and chits, small and grey
 */
migrate(
  (app) => {
    const items = app.findCollectionByNameOrId('kitchen_items');
    items.fields.add(new JSONField({ name: 'allergy', maxSize: 2000 }));
    app.save(items);
    const settings = app.findCollectionByNameOrId('kitchen_settings');
    settings.fields.add(new BoolField({ name: 'show_dish_allergens' }));
    app.save(settings);
  },
  (app) => {
    for (const [name, field] of [
      ['kitchen_items', 'allergy'],
      ['kitchen_settings', 'show_dish_allergens'],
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
