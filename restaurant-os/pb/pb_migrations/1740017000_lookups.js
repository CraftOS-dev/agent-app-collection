/// <reference path="../pb_data/types.d.ts" />
/**
 * Lookups on a busy restaurant (2026-11-19, the polish pass).
 *
 * SQLite never uses a partial index (`... WHERE x != ''`) for `x = {:value}`:
 * it cannot prove a bound value is not empty, so those lookups read the whole
 * table. On 60 days of trading (20,000 sales) that made every payment read
 * every feedback row. These plain indexes serve the lookups by value; the
 * partial unique ones stay for their uniqueness.
 *
 *   feedback (check)          the sale's feedback row, at every close
 *   guest_visits (check)      the visit of a check (guests, at every close)
 *   bookings (check)          the booking seated on a check (at every close)
 *   sales (token)             the public e-receipt
 *   bookings (token), waitlist (token), channel_orders (token)
 *                             the guests' own pages
 *   recipes (item), recipes (stock_item)
 *                             depletion and costing by dish or prep item
 *
 * And one index that was missing: payments (sale). Tip runs and the day's
 * tenders join payments to the sales of a period; without it SQLite read
 * every payment for every sale of the period whenever it had no statistics
 * yet (a new install, or before PocketBase's nightly optimize): 14 s for a
 * week's tip run on 60 days of trading, 30 ms with it.
 */
/** The collection's indexes as a plain list of strings. */
function listOf(c) {
  const out = [];
  for (const x of c.indexes || []) out.push(String(x));
  return out;
}

const ADD = [
  ['feedback', 'idx_feedback_check_any', 'CREATE INDEX idx_feedback_check_any ON feedback (`check`)'],
  ['guest_visits', 'idx_guest_visits_check_any', 'CREATE INDEX idx_guest_visits_check_any ON guest_visits (`check`)'],
  ['bookings', 'idx_bookings_check_any', 'CREATE INDEX idx_bookings_check_any ON bookings (`check`)'],
  ['sales', 'idx_sales_token_any', 'CREATE INDEX idx_sales_token_any ON sales (token)'],
  ['bookings', 'idx_bookings_token_any', 'CREATE INDEX idx_bookings_token_any ON bookings (token)'],
  ['waitlist', 'idx_waitlist_token_any', 'CREATE INDEX idx_waitlist_token_any ON waitlist (token)'],
  ['channel_orders', 'idx_channel_orders_token_any', 'CREATE INDEX idx_channel_orders_token_any ON channel_orders (token)'],
  ['recipes', 'idx_recipes_item_any', 'CREATE INDEX idx_recipes_item_any ON recipes (item)'],
  ['recipes', 'idx_recipes_stock_item_any', 'CREATE INDEX idx_recipes_stock_item_any ON recipes (stock_item)'],
  ['payments', 'idx_payments_sale', 'CREATE INDEX idx_payments_sale ON payments (sale)'],
];

migrate(
  (app) => {
    const by = {};
    for (const [name, , sql] of ADD) (by[name] = by[name] || []).push(sql);
    for (const name of Object.keys(by)) {
      const c = app.findCollectionByNameOrId(name);
      c.indexes = listOf(c).concat(by[name]);
      app.save(c);
    }
  },
  (app) => {
    const by = {};
    for (const [name, idx] of ADD) (by[name] = by[name] || []).push(idx);
    for (const name of Object.keys(by)) {
      try {
        const c = app.findCollectionByNameOrId(name);
        c.indexes = listOf(c).filter((x) => !by[name].some((idx) => x.indexOf(' ' + idx + ' ') >= 0));
        app.save(c);
      } catch {
        /* already gone */
      }
    }
  },
);
