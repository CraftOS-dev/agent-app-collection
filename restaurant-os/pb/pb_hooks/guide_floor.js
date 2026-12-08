/**
 * app.guide section: the floor (areas, tables, sections). Plain data.
 */
module.exports = {
  title: 'The floor: areas, tables and sections',
  rules: [
    'floor.live --outlet {id}: one read of the live floor. Each table has state free, seated (open check, nothing sent), ordered (lines sent), printed (check printed for the guest), dirty or blocked, and its open check: covers, server, opened_at, total_minor, courses_fired of courses_total. counts sums them.',
    'tables.list --state free|busy|dirty answers "which tables are free"; tables.get --table T12 shows one; tables.suggest --covers 4 ranks the free tables that seat a party (fewest empty seats, walk-in tables first, then the least busy section).',
    'Areas (areas.list) hold the layers: tables, bar seats, walls, labels, zones and doors. floor.items --area {id} lists them with position, size and rotation in centimetres.',
    'Sections (sections.list) give tables to a server; the server of an open check owns its table.',
    'People change the floor: the layout (floor.save, areas.*), table states (tables.status) and sections. Seating, moving, merging and transferring a check are the register\'s checks.open, checks.move, checks.merge and checks.transfer, done by a person.',
  ],
  events: ['Listens to check.opened (the table is no longer dirty or blocked) and check.closed (the table goes dirty when the outlet asks for it).'],
};
