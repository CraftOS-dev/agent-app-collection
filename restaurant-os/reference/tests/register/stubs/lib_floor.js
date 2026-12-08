/// <reference path="../pb_data/types.d.ts" />
// SCRATCH ONLY (register builder): a stand-in for the floor builder's lib_floor.tableLabel.
function tableLabel(app, tableId) {
  const r = require(`${__hooks}/lib_util.js`).byId(app, 'floor_items', tableId);
  return r === null ? '' : r.getString('label');
}
module.exports = { tableLabel };
