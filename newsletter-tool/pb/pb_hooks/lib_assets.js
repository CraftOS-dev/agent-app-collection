/// <reference path="../pb_data/types.d.ts" />
/**
 * Images: uploaded once, referenced by id from blocks, the logo and the
 * brand. The screens resize an upload in the browser (at most 1,200 px wide,
 * re-compressed) before sending it; the agent uploads a local file or a URL.
 *
 * In an email an image travels one of two ways: as a link to the public
 * address (when it is set and checked) or inside the email as an inline
 * attachment (cid:). Never as a data: URL, which Gmail and Outlook drop.
 * The app's own pages show it from /nl/i/<id>/<file>.
 */

const TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };
const MAX_BYTES = 15 * 1024 * 1024;

function U() {
  return require(`${__hooks}/lib_util.js`);
}

/** Width and height read from the file's own header (PNG, GIF, JPEG, WebP). */
function imageSize(b) {
  const n = b.length;
  const at = (i) => (i < n ? b[i] & 255 : 0);
  if (n > 24 && at(0) === 0x89 && at(1) === 0x50) return { w: (at(16) << 24) | (at(17) << 16) | (at(18) << 8) | at(19), h: (at(20) << 24) | (at(21) << 16) | (at(22) << 8) | at(23) };
  if (n > 10 && at(0) === 0x47 && at(1) === 0x49) return { w: at(6) | (at(7) << 8), h: at(8) | (at(9) << 8) };
  if (n > 30 && at(0) === 0x52 && at(8) === 0x57) {
    const kind = String.fromCharCode(at(12), at(13), at(14), at(15));
    if (kind === 'VP8 ') return { w: (at(26) | (at(27) << 8)) & 0x3fff, h: (at(28) | (at(29) << 8)) & 0x3fff };
    if (kind === 'VP8L') return { w: 1 + (at(21) | ((at(22) & 0x3f) << 8)), h: 1 + (((at(22) & 0xc0) >> 6) | (at(23) << 2) | ((at(24) & 0x0f) << 10)) };
    if (kind === 'VP8X') return { w: 1 + (at(24) | (at(25) << 8) | (at(26) << 16)), h: 1 + (at(27) | (at(28) << 8) | (at(29) << 16)) };
  }
  if (n > 4 && at(0) === 0xff && at(1) === 0xd8) {
    let i = 2;
    while (i + 9 < n) {
      if (at(i) !== 0xff) {
        i += 1;
        continue;
      }
      const marker = at(i + 1);
      const len = (at(i + 2) << 8) | at(i + 3);
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return { w: (at(i + 7) << 8) | at(i + 8), h: (at(i + 5) << 8) | at(i + 6) };
      i += 2 + len;
    }
  }
  return { w: 0, h: 0 };
}

function extOf(name) {
  const m = /\.([a-z0-9]+)$/i.exec(String(name || ''));
  return m ? m[1].toLowerCase() : '';
}

function shape(rec) {
  const u = U();
  const file = rec.getString('file');
  return {
    id: rec.id,
    name: rec.getString('name'),
    url: '/nl/i/' + rec.id + '/' + file,
    width: rec.getInt('width'),
    height: rec.getInt('height'),
    bytes: rec.getInt('bytes'),
    alt: rec.getString('alt'),
    created: u.iso(rec.getString('created')),
  };
}

function list(app, p) {
  const u = U();
  const limit = u.int(p, 'limit', 60, 1, 500);
  const rows = app.findRecordsByFilter('assets', "id != ''", '-created', limit, u.int(p, 'offset', 0, 0, 100000));
  return { assets: rows.map(shape), total: u.count(app, 'SELECT COUNT(*) AS n FROM assets') };
}

/** Save a file (an uploaded one, a local path, or a URL) as an asset. */
function store(app, file, o) {
  const u = U();
  const rec = new Record(app.findCollectionByNameOrId('assets'));
  rec.set('file', file);
  rec.set('name', String(o.name || file.originalName || 'image').slice(0, 200));
  rec.set('alt', String(o.alt || '').slice(0, 300));
  rec.set('by', o.by || 'you');
  app.save(rec);
  const sf = u.storedFile(app, rec, 'file');
  let bytes = null;
  try {
    bytes = $os.readFile($filepath.join(sf.dir, sf.name));
  } catch {
    bytes = null;
  }
  if (bytes) {
    const size = imageSize(bytes);
    rec.set('bytes', bytes.length);
    rec.set('width', o.width > 0 ? o.width : size.w);
    rec.set('height', o.height > 0 ? o.height : size.h);
    app.save(rec);
  }
  return rec;
}

/** POST from the screens (multipart `file`, with width/height measured in the browser), or from the agent (path or url). */
function upload(app, e, p) {
  const u = U();
  const by = u.actor(e);
  let file = null;
  try {
    const files = e.findUploadedFiles('file');
    if (files && files.length > 0) file = files[0];
  } catch {
    file = null;
  }
  if (!file) {
    const path = u.str(p, 'path', '');
    const url = u.str(p, 'url', '');
    if (path) {
      let st = null;
      try {
        st = $os.stat(path);
      } catch {
        throw u.fail(400, 'No file at path "' + path + '". Give the absolute path of an image.');
      }
      if (st.isDir()) throw u.fail(400, path + ' is a folder, not an image');
      if (st.size() > MAX_BYTES) throw u.fail(400, 'The image is over 15 MB.');
      file = $filesystem.fileFromPath(path);
    } else if (url) {
      if (!/^https?:\/\//i.test(url)) throw u.fail(400, 'url must start with http:// or https://');
      try {
        file = $filesystem.fileFromURL(url, 30);
      } catch (err) {
        throw u.fail(400, 'Could not download ' + url + ': ' + String((err && err.message) || err).slice(0, 200));
      }
    } else throw u.fail(400, 'Give an image: path (a local file) or url');
  }
  const ext = extOf(file.originalName || file.name);
  if (!TYPES[ext]) throw u.fail(400, 'Only PNG, JPEG, GIF and WebP images can go in an email (got "' + (file.originalName || file.name) + '")');
  const rec = store(app, file, { name: u.str(p, 'name', '') || file.originalName, alt: u.str(p, 'alt', ''), by: by, width: u.int(p, 'width', 0, 0, 20000), height: u.int(p, 'height', 0, 0, 20000) });
  return { asset: shape(rec) };
}

function update(app, e, p) {
  const u = U();
  const rec = u.must(app, 'assets', u.req(p, 'asset', '{id}'), 'image');
  if (u.has(p, 'alt')) rec.set('alt', u.str(p, 'alt', '').slice(0, 300));
  if (u.has(p, 'name')) rec.set('name', u.str(p, 'name', '').slice(0, 200));
  app.save(rec);
  return { asset: shape(rec) };
}

/** Where an image is used (issues, templates, the brand logo). */
function usedBy(app, id) {
  const out = [];
  for (const col of ['issues', 'templates']) {
    const rows = app.findRecordsByFilter(col, 'blocks ~ {:id} || design ~ {:id}', '', 50, 0, { id: id });
    for (const r of rows) out.push({ kind: col === 'issues' ? 'issue' : 'template', id: r.id, name: col === 'issues' ? r.getString('subject') || 'Untitled issue' : r.getString('name'), status: col === 'issues' ? r.getString('status') : '' });
  }
  const s = require(`${__hooks}/lib_settings.js`).row(app);
  if (s.getString('brand').indexOf(id) >= 0) out.push({ kind: 'brand', id: '', name: 'Brand logo' });
  return out;
}

function remove(app, e, p) {
  const u = U();
  const rec = u.must(app, 'assets', u.req(p, 'asset', '{id}'), 'image');
  const used = usedBy(app, rec.id).filter((x) => x.kind !== 'issue' || ['sent', 'stopped'].indexOf(x.status) < 0);
  if (used.length && !u.bool(p, 'force', false)) throw u.fail(409, 'This image is used in ' + used.map((x) => x.name).join(', ') + '. Remove it there first.', { used: used });
  app.delete(rec);
  return { ok: true };
}

/**
 * The image resolver the renderer calls. mode: 'app' (the app's own pages),
 * 'public' (hosted on the web address) or 'inline' (cid: attachments).
 */
function resolver(app, mode, base) {
  const u = U();
  const cache = {};
  return (id) => {
    if (cache[id] !== undefined) return cache[id];
    const rec = u.byId(app, 'assets', id);
    if (!rec) return (cache[id] = null);
    const file = rec.getString('file');
    let out;
    if (mode === 'inline') {
      const sf = u.storedFile(app, rec, 'file');
      out = { cid: 'img-' + rec.id + '.' + (extOf(file) || 'png'), dir: sf.dir, name: sf.name, type: TYPES[extOf(file)] || 'image/png' };
    } else if (mode === 'public') out = { src: base + '/nl/i/' + rec.id + '/' + file };
    else out = { src: '/nl/i/' + rec.id + '/' + file };
    cache[id] = out;
    return out;
  };
}

/** Serve an image (GET /nl/i/{id}/{file}): public, since images in sent emails are. */
function serve(e) {
  const u = U();
  const id = e.request.pathValue('id');
  const rec = u.byId($app, 'assets', id);
  if (!rec || rec.getString('file') !== e.request.pathValue('file')) return e.string(404, 'Not found');
  const sf = u.storedFile($app, rec, 'file');
  let bytes;
  try {
    bytes = $os.readFile($filepath.join(sf.dir, sf.name));
  } catch {
    return e.string(404, 'Not found');
  }
  e.response.header().set('Cache-Control', 'public, max-age=31536000, immutable');
  return e.blob(200, TYPES[extOf(sf.name)] || 'application/octet-stream', bytes);
}

module.exports = { TYPES: TYPES, imageSize: imageSize, list: list, upload: upload, update: update, remove: remove, usedBy: usedBy, resolver: resolver, serve: serve, shape: shape };
