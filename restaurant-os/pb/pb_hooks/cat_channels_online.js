/**
 * Catalog: the own online ordering page of an outlet (pickup, delivery
 * zones, slots, payment) and the QR codes of its tables (make, rotate, on
 * or off) with the guests' calls.
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const B = (desc) => ({ type: 'boolean', desc: desc });
const OUTLET = S('Outlet id, name or code (default the current one)');
const TABLE = S('Table id (qr.list)', { required: true });

module.exports = [
  { name: 'online.settings', method: 'GET', fn: 'lib_channels_online.settingsOp', perm: 'channels:view', effect: 'read', desc: 'The own ordering page: link, pickup, delivery zones and fees, slots, payment, note.', params: { outlet: OUTLET } },
  {
    name: 'online.save',
    method: 'POST',
    fn: 'lib_channels_online.saveOp',
    perm: 'channels:edit',
    agent: 'propose',
    kind: 'channels',
    effect: 'write',
    desc: 'Change the ordering page. public: {pickup, delivery, zones:[{name, kind postcodes|radius, postcodes, radius_km, fee_minor, min_minor}], origin, slot_min, days_ahead, slot_max, scheduled, note, fee_tax_class}; payment: {at_pickup, cash_on_delivery}.',
    params: { outlet: OUTLET, public: S('JSON, e.g. {"pickup":true,"delivery":true,"zones":[{"name":"Near","kind":"radius","radius_km":3,"fee_minor":500,"min_minor":3000}],"slot_min":15,"days_ahead":2,"note":"..."}'), payment: S('JSON, e.g. {"at_pickup":true,"cash_on_delivery":false}') },
  },
  { name: 'qr.list', method: 'GET', fn: 'lib_channels_qr.listOp', perm: 'channels:view|service:view', device: true, effect: 'read', desc: 'Every table and bar seat with its QR link and on or off.', params: { outlet: OUTLET } },
  { name: 'qr.get', method: 'GET', fn: 'lib_channels_qr.getOp', perm: 'channels:view|service:view', device: true, effect: 'read', desc: "One table's QR link.", params: { table: TABLE } },
  { name: 'qr.make', method: 'POST', fn: 'lib_channels_qr.makeOp', perm: 'channels:edit', effect: 'write', desc: 'QR codes for every table without one (or one table).', params: { outlet: OUTLET, table: S('One table') } },
  { name: 'qr.rotate', method: 'POST', fn: 'lib_channels_qr.rotateOp', perm: 'channels:edit', agent: 'deny', effect: 'write', desc: 'A new code for a table; the printed one stops working.', params: { table: TABLE } },
  { name: 'qr.set', method: 'POST', fn: 'lib_channels_qr.setOp', perm: 'channels:edit', agent: 'deny', effect: 'write', desc: "Switch a table's QR ordering on or off.", params: { table: TABLE, active: B('On') } },
  { name: 'qr.calls', method: 'GET', fn: 'lib_channels_qr.callsOp', perm: 'channels:view|service:view|register:view', device: true, effect: 'read', desc: 'Guests waiting for their server or their bill.', params: { outlet: OUTLET } },
  { name: 'qr.call-done', method: 'POST', fn: 'lib_channels_qr.callDoneOp', perm: 'channels:edit|service:edit|register:edit', device: true, agent: 'deny', effect: 'write', desc: 'Someone went to the table.', params: { call: S('Call id (qr.calls)', { required: true }) } },
];
