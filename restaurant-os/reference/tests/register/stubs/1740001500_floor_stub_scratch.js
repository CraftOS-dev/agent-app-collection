/// <reference path="../pb_data/types.d.ts" />
// SCRATCH ONLY (register builder): the floor collections of the phase 1 contract, until the floor builder lands.
migrate((app) => {
  const closed = { listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null };
  const stamps = [{ name: 'created', type: 'autodate', onCreate: true }, { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true }];
  const id = (n) => app.findCollectionByNameOrId(n).id;
  const txt = (name, max) => ({ name, type: 'text', max: max || 200 });
  const num = (name) => ({ name, type: 'number' });
  const bool = (name) => ({ name, type: 'bool' });
  const rel = (name, t) => ({ name, type: 'relation', maxSelect: 1, collectionId: id(t), cascadeDelete: false });
  const make = (name, fields) => { const c = new Collection(Object.assign({ type: 'base', name, fields: fields.concat(stamps) }, closed)); app.save(c); };
  make('areas', [rel('outlet', 'outlets'), txt('name'), num('sort'), num('width'), num('height'), bool('active')]);
  make('floor_items', [rel('area', 'areas'), txt('kind'), txt('label'), txt('shape'), num('seats'), num('seats_min'), num('x'), num('y'), num('w'), num('h'), num('rotation'), num('z'), bool('locked'), bool('hidden'), bool('combinable'), txt('availability'), txt('status')]);
}, (app) => {});
