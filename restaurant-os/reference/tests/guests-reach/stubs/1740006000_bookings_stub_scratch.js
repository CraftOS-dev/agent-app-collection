/// <reference path="../pb_data/types.d.ts" />
// SCRATCH ONLY (guests-reach tests): the bookings collection with the
// phase2-contract 2 fields the reach code reads (guest, outlet, day, status),
// until the bookings builder's migration is in the same copy. Never shipped.
migrate(
  (app) => {
    const guests = app.findCollectionByNameOrId('guests');
    const outlets = app.findCollectionByNameOrId('outlets');
    const c = new Collection({
      type: 'base',
      name: 'bookings',
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        { name: 'outlet', type: 'relation', maxSelect: 1, collectionId: outlets.id },
        { name: 'guest', type: 'relation', maxSelect: 1, collectionId: guests.id },
        { name: 'name', type: 'text' },
        { name: 'day', type: 'text' },
        { name: 'time', type: 'text' },
        { name: 'party', type: 'number' },
        { name: 'status', type: 'select', maxSelect: 1, values: ['booked', 'confirmed', 'late', 'seated', 'finished', 'cancelled', 'no_show'] },
        { name: 'source', type: 'select', maxSelect: 1, values: ['phone', 'walk_in', 'online', 'agent', 'google', 'other'] },
        { name: 'created', type: 'autodate', onCreate: true },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
    });
    app.save(c);
  },
  (app) => {
    try {
      app.delete(app.findCollectionByNameOrId('bookings'));
    } catch {
      /* gone */
    }
  },
);
