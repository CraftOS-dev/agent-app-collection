/**
 * Catalog: the order board (collection numbers preparing and ready) and
 * handing an order over. Your AI agent reads the board only.
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
const B = (desc) => ({ type: 'boolean', desc: desc });
const OUTLET = S('Outlet id, name or code (default the current one)');

module.exports = [
  { name: 'board.orders', method: 'GET', fn: 'lib_kitchen_read.boardOrdersOp', perm: 'kitchen:view', device: true, agent: 'allow', effect: 'read', desc: 'The order board: numbers preparing and ready (ready ones for the dwell minutes or until collected), of the order types it shows.', params: { outlet: OUTLET } },
  { name: 'board.collect', method: 'POST', fn: 'lib_kitchen_ops.collect', perm: 'kitchen:edit', device: true, agent: 'deny', effect: 'write', desc: 'The guest collected a ready order: it leaves the board. collected false puts it back.', params: { check: S('Check id'), number: N('Order number today (instead of check)'), collected: B('false puts it back on the board'), outlet: OUTLET } },
];
