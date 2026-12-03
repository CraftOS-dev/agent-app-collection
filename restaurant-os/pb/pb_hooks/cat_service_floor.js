/**
 * Catalog: the floor. Areas of an outlet, the layers on them (tables, bar
 * seats, walls, labels, zones, doors) and the live floor. Your AI agent reads
 * the floor; changing the layout is for people.
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
const B = (desc, extra) => Object.assign({ type: 'boolean', desc: desc }, extra || {});
const OUTLET = S('Outlet id, name or code (default: yours)');
const AREA = S('Area id or name', { required: true });
const EDITS =
  'JSON list of edits applied together: {"op":"add","kind":"table","shape":"round","seats":4,"x":100,"y":80} | {"op":"update","id":"<id>","x":140,"rotation":45} | {"op":"delete","id":"<id>"}. Fields: label, shape, seats, seats_min, x, y, w, h, rotation, z, locked, hidden, combinable, availability.';

module.exports = [
  {
    name: 'floor.live',
    method: 'GET',
    fn: 'lib_agent_views.floorLive',
    perm: 'service:view|register:view|kitchen:view',
    device: true,
    effect: 'read',
    desc: 'The live floor: areas, tables with their state (free, seated, ordered, printed, dirty, blocked), open check (covers, server, opened at, total, courses fired of total), sections, servers and counts. Your AI agent gets the room in words (one row per busy table, free ones by label); --full for the drawing.',
    params: { outlet: OUTLET, area: S('Only this area (id or name)'), full: B('true: the drawing too (positions, sizes, walls); your AI agent gets the room in words without it') },
  },
  {
    name: 'floor.items',
    method: 'GET',
    fn: 'lib_floor_edit.itemsOp',
    perm: 'service:view',
    device: true,
    effect: 'read',
    desc: 'Every layer of one area (hidden ones too) with its position, size, rotation and stacking, the version floor.save needs, and the outlet\'s areas.',
    params: { outlet: OUTLET, area: S('Area id or name (default: the first)') },
  },
  {
    name: 'floor.save',
    method: 'POST',
    fn: 'lib_floor_edit.saveOp',
    perm: 'service:full',
    agent: 'deny',
    effect: 'write',
    desc: 'Apply a batch of layer edits to one area, all or none. Refused as stale when the area moved past expected_version. Canvas units are centimetres; rotation in degrees.',
    params: { area: AREA, expected_version: N('The version floor.items gave you', { required: true }), edits: S(EDITS, { required: true }) },
  },
  {
    name: 'floor.prefs',
    method: 'GET',
    fn: 'lib_floor.prefsOp',
    perm: 'service:view',
    device: true,
    effect: 'read',
    desc: 'Floor settings of an outlet: dirty_after_paid (a table goes dirty when its check is paid).',
    params: { outlet: OUTLET },
  },
  {
    name: 'floor.prefs-save',
    method: 'POST',
    fn: 'lib_floor.prefsSaveOp',
    perm: 'service:full',
    agent: 'deny',
    effect: 'write',
    desc: 'Change the floor settings of an outlet.',
    params: { outlet: OUTLET, dirty_after_paid: B('Mark a table dirty when its check is paid', { required: true }) },
  },

  {
    name: 'areas.list',
    method: 'GET',
    fn: 'lib_floor.areasListOp',
    perm: 'service:view|register:view',
    device: true,
    effect: 'read',
    desc: 'The areas of an outlet in order (dining room, patio, bar) with their size, version, tables and seats.',
    params: { outlet: OUTLET, all: B('Include areas switched off') },
  },
  {
    name: 'areas.add',
    method: 'POST',
    fn: 'lib_floor.areasAddOp',
    perm: 'service:full',
    agent: 'deny',
    effect: 'write',
    desc: 'Add an area to an outlet.',
    params: { outlet: OUTLET, name: S('Name, e.g. Patio', { required: true }), width: N('Width in centimetres (default 1600)'), height: N('Height in centimetres (default 1000)') },
  },
  {
    name: 'areas.update',
    method: 'POST',
    fn: 'lib_floor.areasUpdateOp',
    perm: 'service:full',
    agent: 'deny',
    effect: 'write',
    desc: 'Rename or resize an area, or switch it off (it leaves the live floor).',
    params: { area: AREA, name: S('New name'), width: N('Width in centimetres'), height: N('Height in centimetres'), active: B('false switches the area off') },
  },
  {
    name: 'areas.reorder',
    method: 'POST',
    fn: 'lib_floor.areasReorderOp',
    perm: 'service:full',
    agent: 'deny',
    effect: 'write',
    desc: 'Put the areas of an outlet in a new order.',
    params: { outlet: OUTLET, areas: S('JSON list of area ids in the new order, e.g. ["<area id>","<area id>"]', { required: true }) },
  },
  {
    name: 'areas.delete',
    method: 'POST',
    fn: 'lib_floor.areasDeleteOp',
    perm: 'service:full',
    agent: 'deny',
    effect: 'write',
    destructive: true,
    desc: 'Delete an area without tables; its walls, labels, zones and doors go with it. The last area stays.',
    params: { area: AREA },
  },
];
