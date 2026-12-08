/// <reference path="../pb_data/types.d.ts" />
/**
 * Attachments (AUTOPILOT.md A4): files sent with an outreach's emails.
 * PDF, PNG, JPG, DOCX, XLSX, PPTX, CSV or TXT; 10 MB each; 15 MB of
 * attachments per email at most (Gmail takes 25 MB per message, base64
 * included). attach_to: first (the first email, the default), all (every
 * email: first, follow-ups and answers) or answers (answers to replies).
 *
 * The screens upload `file` (multipart); your AI agent gives `paths`
 * (absolute paths). lib_send attaches them to each email by its kind;
 * lib_mime builds the multipart message.
 */

const MAX_FILE = 10 * 1024 * 1024;
const MAX_EMAIL = 15 * 1024 * 1024;
const GMAIL_MAX = 25 * 1024 * 1024;
const MAX_COUNT = 10;
const ATTACH_TO = ['first', 'all', 'answers'];
const TYPES = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  csv: 'text/csv',
  txt: 'text/plain',
};
const KINDS_TEXT = 'PDF, PNG, JPG, DOCX, XLSX, PPTX, CSV or TXT';
/** The first bytes each binary kind starts with (a PDF that is not a PDF is refused). */
const MAGIC = { pdf: [0x25, 0x50, 0x44, 0x46, 0x2d], png: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], jpg: [0xff, 0xd8, 0xff], jpeg: [0xff, 0xd8, 0xff], docx: [0x50, 0x4b, 0x03, 0x04], xlsx: [0x50, 0x4b, 0x03, 0x04], pptx: [0x50, 0x4b, 0x03, 0x04] };

/** Does a file start as its kind does (CSV and TXT: any text)? head: its first bytes. */
function magicOk(ext, head) {
  const m = MAGIC[ext];
  if (m === undefined) return true;
  for (let i = 0; i < m.length; i++) if (Number(head[i]) !== m[i]) return false;
  return true;
}

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}

/** The extension of a file name, lower case ('' when none). */
function extOf(name) {
  const s = String(name || '');
  const i = s.lastIndexOf('.');
  return i < 0 ? '' : s.slice(i + 1).toLowerCase();
}

/** "1.2 MB", "340 KB", "0 KB". */
function sizeText(n) {
  if (n >= 1048576) return (Math.round((n * 10) / 1048576) / 10).toFixed(1) + ' MB';
  if (n <= 0) return '0 KB';
  return Math.max(1, Math.round(n / 1024)) + ' KB';
}

function ref(app, id) {
  const u = L('lib_util');
  const r = u.byId(app, 'attachments', String(id || '').trim());
  if (r === null) throw u.fail(404, 'That attachment is no longer there.', 'not_found', { param: 'attachment' });
  return r;
}

function out(r) {
  const u = L('lib_util');
  return { id: r.id, outreach: r.getString('outreach'), name: r.getString('name'), size: r.getInt('size'), size_text: sizeText(r.getInt('size')), type: r.getString('type'), ext: extOf(r.getString('name')), attach_to: r.getString('attach_to'), added_by: r.getString('added_by') || 'you', created: u.iso(r.getString('created')) };
}

function rowsOf(app, oid) {
  return L('lib_util').findMany(app, 'attachments', 'outreach = {:o}', 'created', 0, { o: oid });
}

/** Bytes of attachments each kind of email carries: { first, followups, answers }. */
function totals(list) {
  const sum = { first: 0, all: 0, answers: 0 };
  for (const x of list) sum[x.attach_to] = (sum[x.attach_to] || 0) + x.size;
  return { first: sum.first + sum.all, followups: sum.all, answers: sum.answers + sum.all };
}

/** Refuse a set of attachments that makes any email carry more than 15 MB. */
function checkTotals(list) {
  const u = L('lib_util');
  const t = totals(list);
  const words = { first: 'the first email', followups: 'each follow-up', answers: 'each answer' };
  for (const k of ['first', 'followups', 'answers']) {
    if (t[k] > MAX_EMAIL) throw u.fail(400, 'Then ' + words[k] + ' would carry ' + sizeText(t[k]) + ' of attachments: 15 MB per email at most. Attach fewer files to it.', 'too_large', { param: 'attach_to' });
  }
}

/** attachments.list: an outreach's attachments, what each kind of email carries and the limits. */
function list(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const o = L('lib_outreach').ref(app, u.req(p, 'outreach'));
  const items = rowsOf(app, o.id).map(out);
  const t = totals(items);
  return {
    outreach: o.id,
    attachments: items,
    totals: { first: t.first, followups: t.followups, answers: t.answers, first_text: sizeText(t.first), followups_text: sizeText(t.followups), answers_text: sizeText(t.answers) },
    limits: { file_bytes: MAX_FILE, email_bytes: MAX_EMAIL, count: MAX_COUNT, types: Object.keys(TYPES).filter((k) => k !== 'jpeg') },
  };
}

/** One new file checked: its kind by name, its size. Answers { name, type }. */
function checkFile(u, name, size) {
  const ext = extOf(name);
  if (TYPES[ext] === undefined) throw u.fail(400, name + ' is not a ' + KINDS_TEXT + ' file.', 'invalid_type', { param: 'file' });
  if (size > MAX_FILE) throw u.fail(400, name + ' is ' + sizeText(size) + ': 10 MB per file at most.', 'too_large', { param: 'file' });
  if (size === 0) throw u.fail(400, name + ' is empty.', 'invalid_param', { param: 'file' });
  return { type: TYPES[ext] };
}

/**
 * attachments.add: files uploaded (`file`, the screens) or `paths` (your
 * AI agent: absolute paths), attached to `attach_to` (first by default).
 * Answers the outreach's attachments (as attachments.list) and the new ids.
 */
function add(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const o = L('lib_outreach').ref(app, u.req(p, 'outreach'));
  if (o.getString('status') === 'archived') throw u.fail(409, o.getString('name') + ' is archived.', 'archived');
  const to = u.oneOf(p, 'attach_to', ATTACH_TO, 'first');
  const files = [];
  if (ctx.e) {
    try {
      for (const f of ctx.e.findUploadedFiles('file')) {
        const rd = f.reader.open();
        let head = [];
        try {
          head = toBytes(rd, 8);
        } finally {
          rd.close();
        }
        files.push({ file: f, name: String(f.originalName || f.name), size: Number(f.size), head: head, bytes: () => readAll(f) });
      }
    } catch {
      // no upload
    }
  }
  const paths = u.paths(p, 'paths') || [];
  if (paths.length > 5) throw u.fail(400, 'paths takes at most 5 files.', 'invalid_param', { param: 'paths' });
  for (const path of paths) {
    const real = u.agentPath(ctx, String(path), 'paths');
    const size = Number($os.stat(real).size());
    const head = size > 0 && size <= MAX_FILE ? toBytes($os.readFile(real), 8) : [];
    files.push({ file: $filesystem.fileFromPath(real), name: String($filepath.base(real)), size: size, head: head, bytes: () => $os.readFile(real) });
  }
  if (files.length === 0) throw u.fail(400, 'Give the file: file (upload) or paths (your AI agent: a JSON list of absolute paths).', 'missing_param', { param: 'file' });
  const rename = u.squash(u.text(p, 'name', 200, ''));
  if (rename !== '' && files.length > 1) throw u.fail(400, 'name renames one file: add the files one at a time.', 'invalid_param', { param: 'name' });
  // The same file twice is attached once (same size and the same bytes): the copy is skipped, named.
  const skipped = [];
  const existing = rowsOf(app, o.id);
  const fresh = files.filter((f, i) => {
    const twin = existing.find((r) => r.getInt('size') === f.size && sameBytes(f.bytes(), storedBytes(app, r)));
    const before = files.slice(0, i).some((g) => g.size === f.size && sameBytes(f.bytes(), g.bytes()));
    if (twin !== undefined) skipped.push({ name: f.name, reason: 'Already attached as ' + twin.getString('name') + ' (' + twin.getString('attach_to') + '): attachments.update changes which emails carry it.', attachment: twin.id });
    else if (before) skipped.push({ name: f.name, reason: 'Given twice: attached once.' });
    return twin === undefined && !before;
  });
  if (fresh.length === 0) return Object.assign({ added: [], skipped: skipped }, list(ctx, { outreach: o.id }));
  files.length = 0;
  for (const f of fresh) files.push(f);
  const current = existing.map(out);
  if (current.length + files.length > MAX_COUNT) throw u.fail(409, o.getString('name') + ' has ' + current.length + ' attachments: ' + MAX_COUNT + ' at most.', 'too_many');
  const next = current.slice();
  const checked = files.map((f) => {
    const name = rename !== '' ? rename : u.clip(u.squash(f.name), 200);
    // A new name keeps the file's own kind.
    if (rename !== '' && extOf(rename) !== extOf(f.name)) throw u.fail(400, 'name keeps the file kind: end it with .' + extOf(f.name) + '.', 'invalid_param', { param: 'name' });
    const c = checkFile(u, name, f.size);
    if (!magicOk(extOf(name), f.head)) throw u.fail(400, f.name + ' is not a ' + KINDS_TEXT + ' file (its content does not match its name).', 'invalid_type', { param: 'file' });
    next.push({ size: f.size, attach_to: to });
    return Object.assign({}, f, { name: name, type: c.type });
  });
  checkTotals(next);
  const ids = [];
  for (const f of checked) {
    const r = u.newRecord(app, 'attachments');
    r.set('outreach', o.id);
    r.set('file', f.file);
    r.set('name', f.name);
    r.set('size', f.size);
    r.set('type', f.type);
    r.set('attach_to', to);
    r.set('added_by', ctx.isAgent ? 'agent' : 'you');
    try {
      app.save(r);
    } catch (err) {
      // The file's content is not what its name says (PocketBase checks the content).
      throw u.fail(400, f.name + ' is not a ' + KINDS_TEXT + ' file (its content does not match its name).', 'invalid_type', { param: 'file' });
    }
    ids.push(r.id);
    L('lib_activity').write(ctx, { verb: 'attached', outreach: o, value: f.name });
    L('lib_audit').note(ctx, { collection: 'attachments', record: r.id, summary: 'Attached ' + f.name + ' (' + sizeText(f.size) + ') to ' + o.getString('name') });
  }
  return Object.assign({ added: ids, skipped: skipped }, list(ctx, { outreach: o.id }));
}

/** Every byte of an uploaded file. */
function readAll(f) {
  const rd = f.reader.open();
  try {
    return toBytes(rd);
  } finally {
    rd.close();
  }
}

/** The bytes of a stored attachment ([] when its file cannot be read). */
function storedBytes(app, r) {
  try {
    return $os.readFile($filepath.join(app.dataDir(), 'storage', r.baseFilesPath(), r.getString('file')));
  } catch {
    return [];
  }
}

/** Are two byte lists the same (arrays or Go byte slices)? */
function sameBytes(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** attachments.update: which emails carry it (attach_to), or its name (the kind stays). */
function update(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const r = ref(app, u.req(p, 'attachment'));
  const changed = [];
  if (u.has(p, 'attach_to')) {
    const to = u.oneOf(p, 'attach_to', ATTACH_TO, r.getString('attach_to'));
    if (to !== r.getString('attach_to')) {
      const next = rowsOf(app, r.getString('outreach')).map((x) => (x.id === r.id ? { size: x.getInt('size'), attach_to: to } : { size: x.getInt('size'), attach_to: x.getString('attach_to') }));
      checkTotals(next);
      r.set('attach_to', to);
      changed.push('attach_to');
    }
  }
  if (u.has(p, 'name')) {
    const name = u.squash(u.text(p, 'name', 200, ''));
    if (name === '') throw u.fail(400, 'name cannot be empty.', 'invalid_param', { param: 'name' });
    if (extOf(name) !== extOf(r.getString('name'))) throw u.fail(400, 'name keeps the file kind: end it with .' + extOf(r.getString('name')) + '.', 'invalid_param', { param: 'name' });
    if (name !== r.getString('name')) {
      r.set('name', name);
      changed.push('name');
    }
  }
  if (changed.length === 0) throw u.fail(400, 'Nothing to change: give attach_to (first, all or answers) or name.', 'missing_param');
  app.save(r);
  L('lib_audit').note(ctx, { collection: 'attachments', record: r.id, summary: 'Changed ' + changed.join(', ') + ' of the attachment ' + r.getString('name') });
  return { attachment: out(app.findRecordById('attachments', r.id)) };
}

/** attachments.remove: the file is no longer sent (emails already sent keep it). Your AI agent removes only files it attached. */
function remove(ctx, p) {
  const u = L('lib_util');
  const app = ctx.app;
  const r = ref(app, u.req(p, 'attachment'));
  if (ctx.isAgent && r.getString('added_by') !== 'agent') throw u.fail(403, r.getString('name') + ' was attached by the user: they remove it in the outreach page, Brief, Attachments.', 'agent_not_permitted');
  const name = r.getString('name');
  const o = app.findRecordById('outreaches', r.getString('outreach'));
  app.delete(r);
  L('lib_activity').write(ctx, { verb: 'detached', outreach: o, value: name });
  L('lib_audit').note(ctx, { collection: 'attachments', record: r.id, summary: 'Removed the attachment ' + name + ' from ' + o.getString('name') });
  return { removed: r.id, name: name };
}

/**
 * The files an email carries: step 0 the first and all ones, a follow-up
 * the all ones, an answer the answers and all ones. Answers { files: [{
 * name, type, bytes, size }], error } (error in plain words when a file
 * cannot be read: the email is not sent).
 */
function forEmail(app, oid, kind, step) {
  const want = kind === 'answer' ? ['answers', 'all'] : step === 0 ? ['first', 'all'] : ['all'];
  const files = [];
  for (const r of rowsOf(app, oid)) {
    if (want.indexOf(r.getString('attach_to')) < 0) continue;
    try {
      const path = $filepath.join(app.dataDir(), 'storage', r.baseFilesPath(), r.getString('file'));
      files.push({ name: r.getString('name'), type: r.getString('type'), bytes: $os.readFile(path), size: r.getInt('size') });
    } catch (err) {
      return { files: [], error: 'The attachment ' + r.getString('name') + ' could not be read: remove it and add it again.' };
    }
  }
  return { files: files, error: '' };
}

module.exports = { MAX_FILE: MAX_FILE, MAX_EMAIL: MAX_EMAIL, GMAIL_MAX: GMAIL_MAX, MAX_COUNT: MAX_COUNT, ATTACH_TO: ATTACH_TO, TYPES: TYPES, extOf: extOf, sizeText: sizeText, totals: totals, list: list, add: add, update: update, remove: remove, forEmail: forEmail, out: out };
