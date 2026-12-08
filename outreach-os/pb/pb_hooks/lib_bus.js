/// <reference path="../pb_data/types.d.ts" />
/**
 * Live updates without exposing records (Venture OS lib_bus). Every
 * collection is closed to the raw API, so screens cannot subscribe to
 * records. A record hook (and touch()) marks a collection as changed in
 * memory; when an operation or a cron job ends, flush() sends ONE message on
 * the realtime topic "oo" naming the changed collections, and the pipeline
 * moves that happened (move()), for the flow's pulse dots:
 *
 *   {"c": ["people", "emails"], "m": [{"from": "sent", "to": "replied", "person": "<id>"}]}
 *
 * `from` and `to` are flow column keys (added, research, draft, review,
 * sent, followup, replied, interested) or outcome keys (no_reply,
 * not_interested, later, bounced, opted_out, skipped, stopped).
 * Screens reload what they show through operations.
 */

const PREFIX = 'oo_d_';
const ANY = 'oo_d__any';
const MOVES = 'oo_moves';
const TOPIC = 'oo';

let _names = null;

/** Every collection name of the app (cached per runtime; collections change only with migrations). */
function names(app) {
  if (_names === null) {
    const u = require(`${__hooks}/lib_util.js`);
    _names = u.rows(app, "SELECT name FROM _collections WHERE name NOT LIKE '\\_%' ESCAPE '\\'", { name: '' }).map((r) => r.name);
  }
  return _names;
}

/** Mark a collection as changed (record hooks do this for every save and delete). */
function touch(collection) {
  const store = $app.store();
  store.set(PREFIX + collection, true);
  store.set(ANY, true);
}

/** Remember a pipeline move for the next flush (column or outcome keys). */
function move(from, to, person) {
  if (!from || !to || from === to) return;
  const store = $app.store();
  let list = [];
  try {
    const raw = store.get(MOVES);
    list = typeof raw === 'string' && raw !== '' ? JSON.parse(raw) : [];
  } catch {
    list = [];
  }
  list.push({ from: from, to: to, person: person || '' });
  store.set(MOVES, JSON.stringify(list.slice(-200)));
  store.set(ANY, true);
}

/** Send one "oo" message naming every collection changed (and every move) since the last flush. */
function flush(app) {
  const store = app.store();
  if (store.get(ANY) !== true) return;
  store.remove(ANY);
  const changed = [];
  for (const c of names(app)) {
    if (store.get(PREFIX + c) === true) {
      store.remove(PREFIX + c);
      changed.push(c);
    }
  }
  let moves = [];
  try {
    const raw = store.get(MOVES);
    moves = typeof raw === 'string' && raw !== '' ? JSON.parse(raw) : [];
  } catch {
    moves = [];
  }
  store.remove(MOVES);
  if (changed.length === 0 && moves.length === 0) return;
  try {
    const data = { c: changed };
    if (moves.length > 0) data.m = moves;
    const msg = new SubscriptionMessage({ name: TOPIC, data: JSON.stringify(data) });
    const clients = app.subscriptionsBroker().clients();
    for (const id in clients) {
      try {
        if (clients[id].hasSubscription(TOPIC)) clients[id].send(msg);
      } catch {
        /* a client that just left */
      }
    }
  } catch (err) {
    console.error('[oo] realtime flush failed:', err);
  }
}

module.exports = { PREFIX: PREFIX, ANY: ANY, TOPIC: TOPIC, touch: touch, move: move, flush: flush, names: names };
