/**
 * Catalog: tables and server sections. Your AI agent reads them; marking a
 * table dirty, clean or blocked and assigning sections is for people.
 * Opening, moving, merging and transferring a table's check are the
 * register's operations (checks.open, checks.move, checks.merge, checks.transfer).
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
const B = (desc, extra) => Object.assign({ type: 'boolean', desc: desc }, extra || {});
const OUTLET = S('Outlet id, name or code (default: yours)');
const TABLE = S('Table id or label, e.g. T12', { required: true });
const SECTION = S('Section id', { required: true });
const TABLES = S('JSON list of table ids or labels, e.g. ["T1","T2","<table id>"]');

module.exports = [
  {
    name: 'tables.list',
    method: 'GET',
    fn: 'lib_floor.tablesListOp',
    perm: 'service:view|register:view',
    device: true,
    effect: 'read',
    desc: 'Tables and bar seats with their live state and open check, by label. state busy means any open check.',
    params: { outlet: OUTLET, area: S('Area id or name'), state: S('free, seated, ordered, printed, dirty, blocked or busy', { enum: ['free', 'reserved', 'seated', 'ordered', 'printed', 'dirty', 'blocked', 'busy'] }) },
  },
  {
    name: 'tables.get',
    method: 'GET',
    fn: 'lib_floor.tableGetOp',
    perm: 'service:view|register:view',
    device: true,
    effect: 'read',
    desc: 'One table: seats, state, open check (covers, server, opened at, total, courses fired of total), section and owner.',
    params: { table: TABLE, outlet: OUTLET },
  },
  {
    name: 'tables.suggest',
    method: 'GET',
    fn: 'lib_floor.suggestOp',
    perm: 'service:view|register:view',
    device: true,
    effect: 'read',
    desc: 'The best free tables for a party: fewest empty seats, walk-in tables first, then the least busy section.',
    params: { covers: N('Guests', { required: true }), outlet: OUTLET, area: S('Only this area') },
  },
  {
    name: 'tables.status',
    method: 'POST',
    fn: 'lib_floor.statusOp',
    perm: 'service:edit',
    device: true,
    agent: 'deny',
    effect: 'write',
    desc: 'Mark a table dirty, clean (free) or blocked. A table with an open check cannot be marked.',
    params: { table: TABLE, status: S('free, dirty or blocked', { required: true, enum: ['free', 'dirty', 'blocked'] }), note: S('Why it is blocked') },
  },

  {
    name: 'sections.list',
    method: 'GET',
    fn: 'lib_floor.sectionsListOp',
    perm: 'service:view|register:view',
    device: true,
    effect: 'read',
    desc: 'Server sections of an outlet: name, tables and the server who owns them.',
    params: { outlet: OUTLET },
  },
  {
    name: 'sections.add',
    method: 'POST',
    fn: 'lib_floor.sectionsAddOp',
    perm: 'service:full',
    device: true,
    agent: 'deny',
    effect: 'write',
    desc: 'Add a server section. A table sits in one section: tables given here leave the others.',
    params: { outlet: OUTLET, name: S('Name, e.g. Window', { required: true }), tables: TABLES, staff: S('Staff id of the server') },
  },
  {
    name: 'sections.update',
    method: 'POST',
    fn: 'lib_floor.sectionsUpdateOp',
    perm: 'service:full',
    device: true,
    agent: 'deny',
    effect: 'write',
    desc: 'Rename a section, change its tables, give it to a server (empty staff: nobody) or switch it off.',
    params: { section: SECTION, name: S('New name'), tables: TABLES, staff: S('Staff id of the server, empty for nobody'), active: B('false switches it off') },
  },
  {
    name: 'sections.delete',
    method: 'POST',
    fn: 'lib_floor.sectionsDeleteOp',
    perm: 'service:full',
    device: true,
    agent: 'deny',
    effect: 'write',
    destructive: true,
    desc: 'Delete a section (its tables stay).',
    params: { section: SECTION },
  },
];
