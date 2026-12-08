/**
 * Catalog: the change log (what your AI agent changed in an outreach's strategy, with Undo) and attachments.
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
const REF = S('The outreach: its id or exact name', { required: true });

module.exports = [
  { name: 'changes.list', method: 'GET', fn: 'lib_changes.list', effect: 'read', desc: "An outreach's change log, newest first: each change your AI agent made (or a suggestion applied) to its groups, exclusions, brief or settings, by whom, what it was before and after, and whether it can be undone.", params: { outreach: REF, area: S('Only this area', { enum: ['groups', 'exclusions', 'brief', 'settings'] }), limit: N('At most (default 50)'), cursor: S('Where the last page ended') } },
  { name: 'changes.undo', method: 'POST', fn: 'lib_changes.undo', effect: 'write', desc: 'Undo a change: what it replaced comes back (a group it added goes, unless people are in it: pause the group instead). Your AI agent undoes its own changes (by agent) when the user asks; a change the user made is theirs to undo.', params: { change: S('The change (its id)', { required: true }) } },
  { name: 'attachments.list', method: 'GET', fn: 'lib_attachments.list', effect: 'read', desc: "An outreach's attachments (name, size, kind, which emails carry it: first, all or answers), what each kind of email carries and the limits (10 MB a file, 15 MB an email, 10 files).", params: { outreach: REF } },
  { name: 'attachments.add', method: 'POST', fn: 'lib_attachments.add', effect: 'write', files: ['file'], desc: 'Attach files to the emails of an outreach: PDF, PNG, JPG, DOCX, XLSX, PPTX, CSV or TXT, 10 MB each, 15 MB per email. A file attached already is skipped (named in skipped). Your AI agent gives --paths; the screens upload file.', params: { outreach: REF, paths: S('Your AI agent: the absolute path of a file (plain text), or a JSON list of paths (at most 5)'), attach_to: S('Which emails carry it: first (default), all or answers', { enum: ['first', 'all', 'answers'] }), name: S('The name the person sees (one file; keeps its kind)') } },
  { name: 'attachments.update', method: 'POST', fn: 'lib_attachments.update', effect: 'write', desc: 'Change which emails carry an attachment (first, all or answers) or its name.', params: { attachment: S('The attachment (its id)', { required: true }), attach_to: S('first, all or answers', { enum: ['first', 'all', 'answers'] }), name: S('A new name (keeps its kind)') } },
  { name: 'attachments.remove', method: 'POST', fn: 'lib_attachments.remove', effect: 'write', destructive: true, desc: 'Remove an attachment: emails not yet sent go without it. Your AI agent removes only files it attached (added_by agent).', params: { attachment: S('The attachment (its id)', { required: true }) } },
];
