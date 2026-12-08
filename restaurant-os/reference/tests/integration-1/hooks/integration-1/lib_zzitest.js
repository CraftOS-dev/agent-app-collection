/// <reference path="../pb_data/types.d.ts" />
/** SCRATCH ONLY (integration-1 tests): the events seen, kept in the app store. Never shipped. */
const KEY = 'zzitest.events';
function push(ctx, name, payload) {
  const store = ctx.app.store();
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
module.exports = {
  onMoved: (ctx, p) => push(ctx, 'check.moved', p),
  onTransferred: (ctx, p) => push(ctx, 'check.transferred', p),
  onMerged: (ctx, p) => push(ctx, 'check.merged', p),
  onSplit: (ctx, p) => push(ctx, 'check.split', p),
  onAllergy: (ctx, p) => push(ctx, 'check.allergy', p),
  events: (ctx) => {
    ctx.audited = true;
    try {
      return { events: JSON.parse(ctx.app.store().get(KEY) || '[]') };
    } catch {
      return { events: [] };
    }
  },
};
