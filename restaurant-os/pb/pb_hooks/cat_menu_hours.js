/**
 * Catalog: menus with their hours and channels, price windows (happy hour),
 * kitchen stations and courses. Every change from your AI agent is a
 * proposal; deletions are for people.
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
const B = (desc) => ({ type: 'boolean', desc: desc });
const OUTLET = S('Outlet id, name or code (default the current one)');
const UNDO = 'lib_menu_undo.restore';
const STATION_VIEW = 'menu:view|register:view|service:view|kitchen:view';

const MENU = {
  name: S('Name, e.g. Lunch'),
  channels: S('JSON list of dine_in, takeaway, delivery, online, qr (empty means all), e.g. ["dine_in","takeaway"]'),
  windows: S('JSON list [{"days": [1,2,3,4,5], "from": "11:00", "to": "15:00"}] (1 is Monday; empty means always)'),
  categories: S('JSON list of category ids on this menu (empty means every category), e.g. ["<category id>"]'),
  active: B('false switches the menu off'),
  sort: N('Order'),
};

const WINDOW = {
  name: S('Name, e.g. Happy hour'),
  days: S('JSON list of days 1 (Monday) to 7 (empty means every day), e.g. [1,2,3,4,5]'),
  from: S('Start HH:MM'),
  to: S('End HH:MM (before from crosses midnight)'),
  pct: N('Percent off, e.g. 20'),
  amount: S('Amount off each item in major units, e.g. 2.00', { money: true }),
  categories: S('JSON list of category ids it applies to, e.g. ["<category id>"]'),
  items: S('JSON list of item ids it applies to (with categories empty too, everything), e.g. ["<item id>"]'),
  levels: S('JSON list of price levels: default, takeaway, delivery, online (default: default), e.g. ["default","takeaway"]'),
  active: B('false switches it off'),
};

const STATION = { name: S('Name, e.g. Grill'), kind: S('Kind', { enum: ['prep', 'bar', 'expo'] }), print: B('Send printed chits too'), sort: N('Order') };

module.exports = [
  { name: 'menus.list', method: 'GET', fn: 'lib_menu_setup.menusList', perm: 'menu:view', effect: 'read', desc: 'Menus of an outlet: channels, day and time windows, the categories on each and whether it is open now. With no menus everything is on sale at any time.', params: { outlet: OUTLET } },
  { name: 'menus.add', method: 'POST', fn: 'lib_menu_setup.menuAdd', perm: 'menu:edit', agent: 'propose', kind: 'menu', effect: 'write', preview: 'lib_menu_setup.previewMenuAdd', undo: UNDO, desc: 'Add a menu: which categories, on which channels, at which hours. From your AI agent it is a proposal.', params: Object.assign({}, MENU, { name: S('Name', { required: true }), outlet: OUTLET }) },
  { name: 'menus.update', method: 'POST', fn: 'lib_menu_setup.menuUpdate', perm: 'menu:edit', agent: 'propose', kind: 'menu', effect: 'write', preview: 'lib_menu_setup.previewMenuUpdate', undo: UNDO, desc: 'Change a menu. From your AI agent it is a proposal.', params: Object.assign({ menu: S('Menu id or name', { required: true }) }, MENU) },
  { name: 'menus.delete', method: 'POST', fn: 'lib_menu_setup.menuDelete', perm: 'menu:full', agent: 'deny', effect: 'write', destructive: true, desc: 'Delete a menu.', params: { menu: S('Menu id or name', { required: true }) } },
  { name: 'price-windows.list', method: 'GET', fn: 'lib_menu_setup.windowsListOp', perm: 'menu:view', effect: 'read', desc: 'Price windows of an outlet (happy hour): days, times, discount, what they apply to and whether open now.', params: { outlet: OUTLET } },
  { name: 'price-windows.add', method: 'POST', fn: 'lib_menu_setup.windowAdd', perm: 'menu:edit', agent: 'propose', kind: 'menu', effect: 'write', preview: 'lib_menu_setup.previewWindowAdd', guard: 'lib_menu_setup.guardWindow', undo: UNDO, desc: 'Add a price window: a percent or an amount off at set days and times. From your AI agent it is a proposal.', params: Object.assign({}, WINDOW, { name: S('Name', { required: true }), outlet: OUTLET }) },
  { name: 'price-windows.update', method: 'POST', fn: 'lib_menu_setup.windowUpdate', perm: 'menu:edit', agent: 'propose', kind: 'menu', effect: 'write', preview: 'lib_menu_setup.previewWindowUpdate', guard: 'lib_menu_setup.guardWindow', undo: UNDO, desc: 'Change a price window. From your AI agent it is a proposal.', params: Object.assign({ window: S('Window id or name', { required: true }) }, WINDOW) },
  { name: 'price-windows.delete', method: 'POST', fn: 'lib_menu_setup.windowDelete', perm: 'menu:full', agent: 'deny', effect: 'write', destructive: true, desc: 'Delete a price window.', params: { window: S('Window id or name', { required: true }) } },
  { name: 'stations.list', method: 'GET', fn: 'lib_menu_setup.stationsListOp', perm: STATION_VIEW, device: true, effect: 'read', desc: 'Kitchen stations of an outlet (prep, bar, expo), whether each prints chits, and how many categories route there. Unrouted items go to the default station.', params: { outlet: OUTLET, all: B('Include removed stations') } },
  { name: 'stations.add', method: 'POST', fn: 'lib_menu_setup.stationAdd', perm: 'menu:edit', agent: 'propose', kind: 'menu', effect: 'write', preview: 'lib_menu_setup.previewStationAdd', undo: UNDO, desc: 'Add a kitchen station. From your AI agent it is a proposal.', params: Object.assign({}, STATION, { name: S('Name', { required: true }), outlet: OUTLET }) },
  { name: 'stations.update', method: 'POST', fn: 'lib_menu_setup.stationUpdate', perm: 'menu:edit', agent: 'propose', kind: 'menu', effect: 'write', preview: 'lib_menu_setup.previewStationUpdate', undo: UNDO, desc: 'Rename a station, change its kind, printing or order. From your AI agent it is a proposal.', params: Object.assign({ station: S('Station id or name', { required: true }) }, STATION) },
  { name: 'stations.remove', method: 'POST', fn: 'lib_menu_setup.stationRemove', perm: 'menu:full', agent: 'deny', effect: 'write', desc: 'Remove a station: what routed there goes to the default station.', params: { station: S('Station id or name', { required: true }) } },
  { name: 'courses.list', method: 'GET', fn: 'lib_menu_setup.coursesListOp', perm: STATION_VIEW, device: true, effect: 'read', desc: 'Courses in serving order (code, name) and how many categories and items use each.' },
  { name: 'courses.add', method: 'POST', fn: 'lib_menu_setup.courseAdd', perm: 'menu:edit', agent: 'propose', kind: 'menu', effect: 'write', preview: 'lib_menu_setup.previewCourseAdd', undo: UNDO, desc: 'Add a course. From your AI agent it is a proposal.', params: { name: S('Name, e.g. Sharing', { required: true }), code: S('Code (default from the name)'), sort: N('Serving order') } },
  { name: 'courses.update', method: 'POST', fn: 'lib_menu_setup.courseUpdate', perm: 'menu:edit', agent: 'propose', kind: 'menu', effect: 'write', preview: 'lib_menu_setup.previewCourseUpdate', undo: UNDO, desc: 'Rename a course or change its serving order. From your AI agent it is a proposal.', params: { course: S('Course code, id or name', { required: true }), name: S('Name'), sort: N('Serving order') } },
  { name: 'courses.delete', method: 'POST', fn: 'lib_menu_setup.courseDelete', perm: 'menu:full', agent: 'deny', effect: 'write', destructive: true, desc: 'Delete a course no category or item uses.', params: { course: S('Course code, id or name', { required: true }) } },
];
