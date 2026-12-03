/// <reference path="../pb_data/types.d.ts" />
/** SCRATCH ONLY (integration-3 tests): an event recorder and set-up helpers. Never shipped. */
const KEY = 'zzi3.events';
function u() {
  return require(`${__hooks}/lib_util.js`);
}
function push(ctx, name, payload) {
  const store = $app.store();
  let list = [];
  try {
    list = JSON.parse(store.get(KEY) || '[]');
  } catch {
    list = [];
  }
  list.push({ name: name, payload: payload });
  store.set(KEY, JSON.stringify(list));
  return { seen: list.length };
}
function rec(app, col, fields) {
  const r = new Record(app.findCollectionByNameOrId(col));
  for (const k of Object.keys(fields)) r.set(k, fields[k]);
  app.save(r);
  return r;
}
module.exports = {
  onKitchenReady: (ctx, p) => push(ctx, 'kitchen.ready', { check: p.check.id, number: p.check.number, station: p.station, lines: p.lines }),
  onOrderReady: (ctx, p) => push(ctx, 'order.ready', { check: p.check.id, number: p.check.number }),
  onRefunded: (ctx, p) => push(ctx, 'sale.refunded', { sale: p.sale.id, back_to_stock: p.back_to_stock }),
  events: (ctx) => {
    ctx.audited = true;
    try {
      return { events: JSON.parse($app.store().get(KEY) || '[]') };
    } catch {
      return { events: [] };
    }
  },
  reset: (ctx) => {
    ctx.audited = true;
    $app.store().set(KEY, '[]');
    return { ok: true };
  },
  tables: (ctx, p) => {
    const app = ctx.app;
    const outlet = require(`${__hooks}/lib_outlets.js`).ref(app, p.outlet);
    let area = u().findOne(app, 'areas', 'outlet = {:o}', { o: outlet.id });
    if (area === null) area = rec(app, 'areas', { outlet: outlet.id, name: 'Main', sort: 1, width: 1000, height: 600, active: true });
    const out = {};
    for (let i = 1; i <= 6; i++) {
      const have = u().findOne(app, 'floor_items', 'outlet = {:o} && label = {:l}', { o: outlet.id, l: 'T' + i });
      out['T' + i] = have !== null ? have.id : rec(app, 'floor_items', { area: area.id, outlet: outlet.id, kind: 'table', label: 'T' + i, shape: 'square', seats: 4, seats_min: 1, x: i * 120, y: 100, w: 80, h: 80, rotation: 0, z: i, locked: false, hidden: false, combinable: true, availability: 'in_house', status: 'free' }).id;
    }
    ctx.audited = true;
    return { tables: out, area: area.id };
  },
  minute: (ctx) => {
    ctx.audited = true;
    return { sent: require(`${__hooks}/lib_channels_sync.js`).minute($app) };
  },
  pushes: (ctx, p) =>
    u()
      .findMany(ctx.app, 'channel_pushes', 'channel = {:c}', 'created', 0, { c: p.channel })
      .map((r) => ({ id: r.id, kind: r.getString('kind'), state: r.getString('state'), label: r.getString('label'), payload: JSON.parse(r.getString('payload') || '{}'), order: r.getString('order') })),
  moves: (ctx, p) =>
    u()
      .findMany(ctx.app, 'stock_moves', 'ref_id = {:r}', 'created', 0, { r: p.ref })
      .map((r) => ({ item: r.getString('item'), kind: r.getString('kind'), qty: r.getFloat('qty'), ref_line: r.getString('ref_line'), key: r.getString('key') })),
  hookCount: (ctx) => {
    ctx.audited = true;
    // The channels' old record hook on kitchen_orders is gone: no route file registers one.
    const src = $os.readFile(__hooks + '/lib_channels_routes.pb.js');
    return { kitchen_orders_hook: String.fromCharCode.apply(null, src).indexOf("'kitchen_orders'") >= 0 };
  },
};
