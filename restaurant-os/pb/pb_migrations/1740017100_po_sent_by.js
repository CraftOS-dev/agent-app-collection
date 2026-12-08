/// <reference path="../pb_data/types.d.ts" />
/**
 * Purchase orders (2026-11-19, the polish pass): who sent an order.
 *
 *   purchase_orders.sent_by   the person who marked it sent ("I sent it
 *                             myself", with how it went and a note), or
 *                             "Your AI agent" when the agent sent it
 *                             (orders.mark-sent closes its order_send ask).
 */
migrate(
  (app) => {
    const c = app.findCollectionByNameOrId('purchase_orders');
    c.fields.add(new TextField({ name: 'sent_by', max: 160 }));
    app.save(c);
  },
  (app) => {
    try {
      const c = app.findCollectionByNameOrId('purchase_orders');
      c.fields.removeByName('sent_by');
      app.save(c);
    } catch {
      /* already gone */
    }
  },
);
