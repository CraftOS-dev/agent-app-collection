/**
 * Reading pasted people and CSV files by structure (SPEC 7.6, 4.3):
 *
 *   - a header row (cells that name known columns: name, first name, last
 *     name, email, company, title or role, website, linkedin, notes, source)
 *     maps the columns of every row below it;
 *   - without one, each line is `email`, `Name <email>`, or delimited cells
 *     (tab, semicolon or comma) where the cell holding an address is the
 *     email, the cells before it the name, the cells after it company and
 *     role, and a cell holding a link is the website (a linkedin.com link is
 *     the LinkedIn profile).
 *
 * The decisions read structure only: an address token, a link's host,
 * the header names (a closed list). Pure: no PocketBase globals.
 */

let _n = null;
function N() {
  if (_n === null) _n = require((typeof __hooks === 'string' ? __hooks : __dirname) + '/lib_norm.js');
  return _n;
}

/** Header names (lower case, spaces and _ - . collapsed) -> field. */
const HEADERS = {
  name: 'name', 'full name': 'name', fullname: 'name', contact: 'name', 'contact name': 'name', person: 'name',
  'first name': 'first', firstname: 'first', first: 'first', 'given name': 'first',
  'last name': 'last', lastname: 'last', last: 'last', surname: 'last', 'family name': 'last',
  email: 'email', 'e mail': 'email', 'email address': 'email', 'work email': 'email', mail: 'email',
  company: 'company', 'company name': 'company', organization: 'company', organisation: 'company', account: 'company', employer: 'company',
  title: 'role', role: 'role', 'job title': 'role', position: 'role',
  website: 'website', 'company website': 'website', url: 'website', domain: 'website', site: 'website', web: 'website',
  linkedin: 'linkedin', 'linkedin url': 'linkedin', 'linkedin profile': 'linkedin',
  notes: 'notes', note: 'notes',
  source: 'source_url', 'source url': 'source_url',
};
const FIELDS = ['name', 'email', 'company', 'role', 'website', 'linkedin', 'notes', 'source_url'];

function headerKey(cell) {
  return String(cell || '')
    .toLowerCase()
    .replace(/[_\-.]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The delimiter of a line: tab, else semicolon when it has no comma, else comma. */
function delimiterOf(line) {
  if (line.indexOf('\t') >= 0) return '\t';
  if (line.indexOf(';') >= 0 && line.indexOf(',') < 0) return ';';
  return ',';
}

/** Split one line by a delimiter, with double quotes around a cell. */
function cells(line, dl) {
  const out = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line.charAt(i);
    if (quoted) {
      if (c === '"') {
        if (line.charAt(i + 1) === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += c;
      continue;
    }
    if (c === '"' && cell.trim() === '') {
      quoted = true;
      cell = '';
    } else if (c === dl) {
      out.push(cell.trim());
      cell = '';
    } else cell += c;
  }
  out.push(cell.trim());
  return out;
}

/** Is a cell an email address token? */
function isEmail(cell) {
  const e = N().email(cell);
  return e.indexOf('@') > 0 && N().validEmail(e);
}

/** Is a cell a link (scheme or www. prefix, or a host with a dot and no spaces)? */
function isLink(cell) {
  const s = String(cell || '').trim();
  if (s === '' || /\s/.test(s) || s.indexOf('@') >= 0) return false;
  if (/^https?:\/\//i.test(s) || /^www\./i.test(s)) return true;
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(s);
}

function isLinkedIn(cell) {
  return N().domain(cell) === 'linkedin.com';
}

/** Is this row a header (a cell names the email column, or two cells name known columns, and no cell holds an address)? */
function headerOf(row) {
  const map = row.map((c) => HEADERS[headerKey(c)] || '');
  const known = map.filter((x) => x !== '').length;
  if (row.some(isEmail)) return null;
  if (map.indexOf('email') >= 0 || known >= 2) return map;
  return null;
}

function blank() {
  return { name: '', email: '', company: '', role: '', website: '', linkedin: '', notes: '', source_url: '' };
}

function fromHeader(map, row) {
  const x = blank();
  let first = '';
  let last = '';
  map.forEach((f, i) => {
    const v = String(row[i] === undefined ? '' : row[i]).trim();
    if (f === '' || v === '') return;
    if (f === 'first') first = v;
    else if (f === 'last') last = v;
    else if (x[f] === '') x[f] = v;
  });
  if (x.name === '' && (first !== '' || last !== '')) x.name = (first + ' ' + last).trim();
  return x;
}

/** One line without a header -> a person's fields, or { error } when nothing in it is an address or a link. */
function fromLine(line) {
  const x = blank();
  const s = line.trim();
  const lt = s.lastIndexOf('<');
  const gt = s.lastIndexOf('>');
  if (lt >= 0 && gt > lt && isEmail(s.slice(lt + 1, gt))) {
    x.email = s.slice(lt + 1, gt).trim();
    let name = s.slice(0, lt).trim();
    if (name.length >= 2 && name.charAt(0) === '"' && name.charAt(name.length - 1) === '"') name = name.slice(1, -1);
    x.name = name.replace(/[,;\t]+$/, '').trim();
    const rest = cells(s.slice(gt + 1).replace(/^[,;\t\s]+/, ''), delimiterOf(s.slice(gt + 1)));
    const plain = rest.filter((c) => c !== '');
    if (plain[0] !== undefined) x.company = plain[0];
    if (plain[1] !== undefined) x.role = plain[1];
    return x;
  }
  const row = cells(s, delimiterOf(s));
  const rest = [];
  for (const c of row) {
    if (c === '') continue;
    if (isLink(c)) {
      if (isLinkedIn(c)) {
        if (x.linkedin === '') x.linkedin = c;
      } else if (x.website === '') x.website = c;
      continue;
    }
    rest.push(c);
  }
  const ei = rest.findIndex(isEmail);
  if (ei >= 0) {
    x.email = rest[ei];
    x.name = rest.slice(0, ei).join(' ').trim();
    if (rest[ei + 1] !== undefined) x.company = rest[ei + 1];
    if (rest[ei + 2] !== undefined) x.role = rest[ei + 2];
    return x;
  }
  const bad = rest.find((c) => c.indexOf('@') >= 0);
  if (bad !== undefined) return { error: 'Not a valid email address', email: bad };
  if (x.website === '' && x.linkedin === '') return { error: 'No email address', email: '' };
  if (rest[0] !== undefined) x.name = rest[0];
  if (rest[1] !== undefined) x.company = rest[1];
  if (rest[2] !== undefined) x.role = rest[2];
  return x;
}

/**
 * Pasted text or CSV -> { rows: [{ row, ...fields }], errors: [{ row, email, reason }] }
 * (row = 1-based line number). requireHeader: a CSV file (columns by header name).
 */
function parse(text, requireHeader) {
  const lines = String(text || '')
    .replace(/^\uFEFF/, '')
    .split(/\r\n|\n|\r/);
  const rows = [];
  const errors = [];
  let map = null;
  let headerSeen = false;
  let dl = ',';
  lines.forEach((raw, i) => {
    const line = raw.trim();
    if (line === '') return;
    if (!headerSeen) {
      headerSeen = true;
      dl = delimiterOf(line);
      map = headerOf(cells(line, dl));
      if (map !== null) return;
      if (requireHeader) {
        errors.push({ row: i + 1, email: '', reason: 'The first row must name the columns (name, email, company, title, website, linkedin)' });
        return;
      }
    }
    if (map !== null) {
      const x = fromHeader(map, cells(line, dl));
      if (Object.keys(x).every((k) => x[k] === '')) return;
      rows.push(Object.assign({ row: i + 1 }, x));
      return;
    }
    if (requireHeader) return;
    const x = fromLine(line);
    if (x.error) errors.push({ row: i + 1, email: x.email || '', reason: x.error });
    else rows.push(Object.assign({ row: i + 1 }, x));
  });
  return { rows: rows, errors: errors, header: map !== null };
}

module.exports = { FIELDS: FIELDS, HEADERS: HEADERS, parse: parse, fromLine: fromLine, cells: cells, isEmail: isEmail, isLink: isLink };
