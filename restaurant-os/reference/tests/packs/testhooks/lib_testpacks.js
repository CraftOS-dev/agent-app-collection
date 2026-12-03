/// <reference path="../pb_data/types.d.ts" />
/** SCRATCH ONLY (packs tests). Never shipped. */
function price(ctx, p) {
  const u = require(`${__hooks}/lib_util.js`);
  const tax = require(`${__hooks}/lib_tax.js`);
  const outlet = require(`${__hooks}/lib_outlets.js`).ref(ctx.app, p.outlet);
  const lines = u.list(p, 'lines').map((l, i) => ({ key: 'l' + i, qty: l.qty || 1, unit_minor: l.unit_minor, tax_class: tax.classRef(ctx.app, l.class, '', false).id }));
  return require(`${__hooks}/lib_calc.js`).price(ctx.app, outlet.id, { mode: p.mode || 'dine_in', day: p.day, covers: Number(p.covers || 2), lines: lines });
}
module.exports = { price: price };
