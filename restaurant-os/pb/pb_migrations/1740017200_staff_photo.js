/// <reference path="../pb_data/types.d.ts" />
/**
 * Staff photos (2026-12-03): a face for every badge.
 *
 *   staff.photo   a JPEG, PNG or WebP picture of the person (5 MB at most,
 *                 protected: read through staff.photo with a session or a
 *                 paired device); empty means the initials in their colour.
 */
migrate(
  (app) => {
    const c = app.findCollectionByNameOrId('staff');
    if (c.fields.getByName('photo') === null) {
      c.fields.add(new FileField({ name: 'photo', maxSelect: 1, maxSize: 5242880, mimeTypes: ['image/jpeg', 'image/png', 'image/webp'], protected: true }));
      app.save(c);
    }
  },
  (app) => {
    try {
      const c = app.findCollectionByNameOrId('staff');
      c.fields.removeByName('photo');
      app.save(c);
    } catch {
      /* already gone */
    }
  },
);
