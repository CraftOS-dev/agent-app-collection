/// <reference path="../pb_data/types.d.ts" />
/**
 * Register: guest allergies (integration fix, 2026-11-19).
 *
 *   check_lines.allergy  json { codes: [allergen codes of the outlet's list], note }
 *                        the allergy of the guest this line is for; it travels
 *                        to the kitchen with the line (kitchen_items.allergy)
 *   checks.allergies     json { all: {codes, note}, "<seat>": {codes, note} }
 *                        allergies marked on the whole check or on a seat; lines
 *                        added later to that seat (or to the check) carry them
 */
migrate(
  (app) => {
    const lines = app.findCollectionByNameOrId('check_lines');
    lines.fields.add(new JSONField({ name: 'allergy', maxSize: 2000 }));
    app.save(lines);
    const checks = app.findCollectionByNameOrId('checks');
    checks.fields.add(new JSONField({ name: 'allergies', maxSize: 8000 }));
    app.save(checks);
  },
  (app) => {
    for (const [name, field] of [
      ['check_lines', 'allergy'],
      ['checks', 'allergies'],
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
