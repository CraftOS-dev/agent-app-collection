/**
 * Catalog: menu files your AI agent reads into draft items (job
 * menu_import). A person uploads; your AI agent reads, adds drafts and
 * finishes; a person reviews and publishes.
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
const IMPORT = S('Menu file id', { required: true });

module.exports = [
  { name: 'menu-imports.list', method: 'GET', fn: 'lib_menu_io.importsList', perm: 'menu:view', effect: 'read', desc: 'Menu files: name, kind, status (waiting, working, done, failed), drafts left to review and your AI agent\'s ask.', params: { status: S('Status', { enum: ['waiting', 'working', 'done', 'failed', 'all'] }), limit: N('At most (default 30)') } },
  { name: 'menu-imports.get', method: 'GET', fn: 'lib_menu_io.importGet', perm: 'menu:view', effect: 'read', desc: 'One menu file: outlet, kind, note, status, result and the draft items it made.', params: { import: IMPORT } },
  { name: 'menu-imports.add', method: 'POST', fn: 'lib_menu_io.importAdd', perm: 'menu:edit', effect: 'write', files: ['file'], desc: 'Upload a menu (photo, PDF or spreadsheet, up to 25 MB). A person\'s upload asks your AI agent once to read it into draft items.', params: { note: S('What to read or skip, e.g. only the drinks page'), path: S('Absolute path of the file (your AI agent)'), outlet: S('Outlet id, name or code (default the current one)') } },
  { name: 'menu-imports.file', method: 'GET', fn: 'lib_menu_io.importFile', perm: 'menu:view', effect: 'read', desc: 'The menu file itself: your AI agent gets { path, name, mime, size } and, for a text file (CSV, TXT) of 64 KB or less, its content inline; read a photo or PDF at path.', params: { import: IMPORT } },
  { name: 'menu-imports.start', method: 'POST', fn: 'lib_menu_io.importStart', perm: 'menu:edit', effect: 'write', desc: 'Mark a menu file as being read.', params: { import: IMPORT } },
  { name: 'menu-imports.finish', method: 'POST', fn: 'lib_menu_io.importFinish', perm: 'menu:edit', effect: 'write', desc: 'Finish reading a menu file with a summary: what was added and what was skipped. The person who uploaded it is told.', params: { import: IMPORT, summary: S('What you added and skipped', { required: true }) } },
  { name: 'menu-imports.fail', method: 'POST', fn: 'lib_menu_io.importFail', perm: 'menu:edit', effect: 'write', desc: 'Say why a menu file could not be read, in words the person can act on.', params: { import: IMPORT, reason: S('Why', { required: true }) } },
  { name: 'menu-imports.discard', method: 'POST', fn: 'lib_menu_io.importDiscard', perm: 'menu:edit', agent: 'deny', effect: 'write', destructive: true, desc: 'Discard a menu file and the drafts it made that were never on sale.', params: { import: IMPORT } },
];
