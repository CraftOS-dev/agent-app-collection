/**
 * pipeline.export (owner request 2026-11-16): the pipeline as a CRM file.
 * The .xlsx is unzipped here (stored entries, CRC32 checked) and its XML
 * parsed: the four sheets, the Leads columns in order, a bold frozen
 * header, autofilters, numbers as numbers, dates in the user's zone,
 * Japanese intact. CSV: RFC 4180 quoting (commas, quotes, newlines read
 * back exactly), a UTF-8 BOM, CRLF. The download route, your AI agent may
 * export, the file only in the app's exports folder, the newest 20 kept;
 * an empty database and the demo seed. openpyxl reads the file too when
 * Python has it.
 *
 *   node reference/tests/backend/pipeline_export.mjs
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { crc32 } from 'node:zlib';
import { boot, check, summary, PORT, BRIDGE } from './harness.mjs';

const LEADS = ['First name', 'Last name', 'Email', 'Company', 'Job title', 'Website', 'LinkedIn URL', 'Outreach', 'Group', 'Pipeline step', 'Status', 'Fit score', 'Fit band', 'Lead source', 'Source URL', 'Added', 'First contacted', 'Last contacted', 'Emails sent', 'Next step', 'Next step date', 'Replied', 'Reply type', 'Reply summary', 'Outcome', 'Outcome reason', 'Meeting', 'Research summary', 'Hook', 'Notes', 'Lead ID'];
const DATE = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/;

/** The entries of a ZIP of stored files: { name: Buffer }, each CRC checked (throws on a bad one). */
function unzip(buf) {
  let eocd = buf.length - 22;
  while (eocd >= 0 && buf.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  if (eocd < 0) throw new Error('no end of central directory');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const out = {};
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('bad central entry ' + i);
    const method = buf.readUInt16LE(p + 10);
    const crc = buf.readUInt32LE(p + 16);
    const size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extra = buf.readUInt16LE(p + 30);
    const comment = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nameLen).toString('utf8');
    if (method !== 0) throw new Error('not stored: ' + name);
    if (buf.readUInt32LE(local) !== 0x04034b50) throw new Error('bad local header ' + name);
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const data = buf.slice(start, start + size);
    if ((crc32(data) >>> 0) !== crc) throw new Error('CRC mismatch: ' + name);
    out[name] = data;
    p += 46 + nameLen + extra + comment;
  }
  return out;
}

const unesc = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

/** A worksheet's cells: rows of { v, number, bold } by column, plus its header facts. */
function parseSheet(xml) {
  const rows = [];
  for (const rm of xml.matchAll(/<row r="(\d+)">(.*?)<\/row>/gs)) {
    const r = Number(rm[1]) - 1;
    const cells = [];
    for (const cm of rm[2].matchAll(/<c r="([A-Z]+)\d+"([^>]*)>(.*?)<\/c>/gs)) {
      let col = 0;
      for (const ch of cm[1]) col = col * 26 + (ch.charCodeAt(0) - 64);
      const attrs = cm[2];
      const body = cm[3];
      const inline = /t="inlineStr"/.test(attrs);
      const text = inline ? unesc((/<t[^>]*>(.*?)<\/t>/s.exec(body) || [])[1] || '') : Number((/<v>(.*?)<\/v>/.exec(body) || [])[1]);
      cells[col - 1] = { v: text, number: !inline, bold: /s="1"/.test(attrs) };
    }
    rows[r] = cells;
  }
  return {
    rows: rows,
    frozen: /<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"\/>/.test(xml),
    filter: (/<autoFilter ref="([^"]+)"\/>/.exec(xml) || [])[1] || '',
    cols: (xml.match(/<col /g) || []).length,
  };
}

/** The workbook: { sheets: { name: parsed }, bold } from the file's bytes. */
function readWorkbook(buf) {
  const files = unzip(buf);
  const need = ['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml'];
  for (const n of need) if (!files[n]) throw new Error('missing part ' + n);
  const wb = files['xl/workbook.xml'].toString('utf8');
  const names = [...wb.matchAll(/<sheet name="([^"]+)" sheetId="(\d+)"/g)].map((m) => unesc(m[1]));
  const sheets = {};
  names.forEach((n, i) => {
    const part = files['xl/worksheets/sheet' + (i + 1) + '.xml'];
    if (!part) throw new Error('missing sheet ' + n);
    sheets[n] = parseSheet(part.toString('utf8'));
  });
  return { names: names, sheets: sheets, bold: /<font><b\/>/.test(files['xl/styles.xml'].toString('utf8')), types: files['[Content_Types].xml'].toString('utf8') };
}

/** RFC 4180 rows from CSV text (BOM stripped). */
function parseCsv(text) {
  const s = text.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let f = '';
  let q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"' && s[i + 1] === '"') {
        f += '"';
        i++;
      } else if (c === '"') q = false;
      else f += c;
    } else if (c === '"') q = true;
    else if (c === ',') {
      row.push(f);
      f = '';
    } else if (c === '\r' && s[i + 1] === '\n') {
      row.push(f);
      rows.push(row);
      row = [];
      f = '';
      i++;
    } else f += c;
  }
  if (f !== '' || row.length > 0) {
    row.push(f);
    rows.push(row);
  }
  return rows;
}

const dense = (cells, n) => Array.from({ length: Math.max(n || 0, cells.length) }, (_, i) => (cells[i] ? cells[i].v : ''));
const valuesOf = (sheet, r) => dense(sheet.rows[r] || [], LEADS.length);
const col = (name) => LEADS.indexOf(name);

const t = await boot({ name: 'pipeline_export' });
const { api } = t;
const exportsDir = resolve(join(t.dir, 'pb', 'pb_data', 'exports'));
const inExports = (p) => resolve(p).toLowerCase().indexOf(exportsDir.toLowerCase()) === 0;

try {
  await api.op('setup.init', { timezone: 'Asia/Tokyo' });

  /* ------------------------------------------------------ empty database */
  const e0 = await api.op('pipeline.export', {});
  check('empty: xlsx by default, 0 rows, all in the name, today', e0.format === 'xlsx' && e0.rows === 0 && /^outreach-pipeline_all_\d{4}-\d{2}-\d{2}\.xlsx$/.test(e0.filename) && e0.url === '/api/exports/' + e0.filename, e0);
  check('the file is written only in the app\'s exports folder', inExports(e0.path) && resolve(e0.path).toLowerCase().indexOf(resolve(t.dir).toLowerCase()) === 0, e0.path);
  const wb0 = readWorkbook(readFileSync(e0.path));
  check('empty xlsx: a valid zip with the four sheets in order', wb0.names.join() === 'Leads,Emails,Replies,Outreaches', wb0.names);
  const l0 = wb0.sheets.Leads;
  check('empty Leads: the header only, the CRM columns in order, bold', l0.rows.length === 1 && valuesOf(l0, 0).join('|') === LEADS.join('|') && l0.rows[0].every((c) => c.bold) && wb0.bold, valuesOf(l0, 0));
  check('every sheet: frozen header and an autofilter over it', Object.values(wb0.sheets).every((s) => s.frozen && /^A1:[A-Z]+\d+$/.test(s.filter)) && l0.filter === 'A1:AE1' && l0.cols === LEADS.length, Object.values(wb0.sheets).map((s) => [s.frozen, s.filter]));
  const c0 = await api.op('pipeline.export', { format: 'csv' });
  const csv0 = readFileSync(c0.path, 'utf8');
  check('empty csv: BOM, the header, CRLF', csv0.charCodeAt(0) === 0xfeff && csv0 === '\uFEFF' + LEADS.join(',') + '\r\n' && c0.rows === 0, JSON.stringify(csv0.slice(0, 60)));
  const ag = await api.call('pipeline.export', { format: 'csv' }, { as: 'agent' });
  check('your AI agent may export', ag.status === 200 && ag.body.rows === 0 && typeof ag.body.path === 'string', ag.body);
  const bad = await api.call('pipeline.export', { format: 'pdf' });
  check('a format other than xlsx or csv: 400', bad.status === 400, bad.body);

  // The download route.
  const base = 'http://127.0.0.1:' + PORT;
  const dl = await fetch(base + e0.url);
  const dlBytes = Buffer.from(await dl.arrayBuffer());
  check('GET /api/exports/<file> downloads it', dl.status === 200 && dl.headers.get('content-type').indexOf('spreadsheetml') > 0 && /attachment; filename="outreach-pipeline_all_/.test(dl.headers.get('content-disposition') || '') && dlBytes.equals(readFileSync(e0.path)), { status: dl.status, type: dl.headers.get('content-type') });
  const trav = await fetch(base + '/api/exports/' + encodeURIComponent('../data.db'));
  const odd = await fetch(base + '/api/exports/notes.txt');
  const gone = await fetch(base + '/api/exports/outreach-pipeline_nothing_2000-01-01.xlsx');
  check('only export files from the folder: a path out, another type, a missing file refused', [400, 404].includes(trav.status) && odd.status === 400 && gone.status === 404, [trav.status, odd.status, gone.status]);

  /* ------------------------------------------- Japanese, quoting, numbers */
  const o = (await api.op('outreach.create', { goal: '物流の担当者へのご案内', name: '物流 アウトリーチ' })).outreach;
  const tricky = 'Line one, with a comma\n"Quoted" line two';
  await api.op('people.add', { outreach: o.id, people: [{ name: '山田 太郎', email: 'yamada@butsuryu.example', company: '物流テスト株式会社', role: '営業部長', notes: tricky }, { name: 'Cher', email: 'cher@one.example', company: '=HYPERLINK("x")' }] });
  const ex = await api.op('pipeline.export', { outreach: o.id });
  check('one outreach: its name in the file name (a slug), 2 rows', ex.rows === 2 && /^outreach-pipeline_[a-z0-9-]+_\d{4}-\d{2}-\d{2}\.xlsx$/.test(ex.filename), ex);
  const wb = readWorkbook(readFileSync(ex.path));
  const L1 = wb.sheets.Leads;
  const yamada = valuesOf(L1, 1);
  check('Japanese kept: first and last name split, company, job title', yamada[col('First name')] === '山田' && yamada[col('Last name')] === '太郎' && yamada[col('Company')] === '物流テスト株式会社' && yamada[col('Job title')] === '営業部長' && yamada[col('Outreach')] === '物流 アウトリーチ', yamada);
  check('a single word goes to First name', valuesOf(L1, 2)[col('First name')] === 'Cher' && (valuesOf(L1, 2)[col('Last name')] || '') === '');
  check('notes with commas, quotes and newlines kept in the sheet', yamada[col('Notes')] === tricky);
  check('status, step and source in plain words; a date in the user zone; Emails sent a number', yamada[col('Status')] === 'Added' && yamada[col('Pipeline step')] === 'Added' && yamada[col('Lead source')] === 'Added by you' && DATE.test(yamada[col('Added')]) && L1.rows[1][col('Emails sent')].number === true && yamada[col('Emails sent')] === 0 && yamada[col('Next step')] === 'Check fit' && yamada[col('Replied')] === 'No' && yamada[col('Meeting')] === 'No' && yamada[col('Lead ID')].length === 15, yamada);
  const cx = await api.op('pipeline.export', { outreach: o.id, format: 'csv' });
  const raw = readFileSync(cx.path);
  check('csv: UTF-8 with a BOM (Japanese bytes intact) and CRLF line ends', raw[0] === 0xef && raw[1] === 0xbb && raw[2] === 0xbf && raw.toString('utf8').indexOf('山田') > 0 && raw.toString('utf8').split('\r\n').length >= 4);
  const rows = parseCsv(raw.toString('utf8'));
  check('csv quoting: commas, quotes and newlines read back exactly', rows.length === 3 && rows[1][col('Notes')] === tricky && rows[1][col('First name')] === '山田' && rows[0].join('|') === LEADS.join('|'), rows[1]);
  check('csv: a cell a spreadsheet would run as a formula starts with a quote mark', rows[2][col('Company')] === "'=HYPERLINK(\"x\")", rows[2][col('Company')]);

  /* ------------------------------------------------------------ demo seed */
  execFileSync('node', [join(t.dir, 'tools', 'dev', 'seed_demo.mjs'), t.dir, String(PORT), String(BRIDGE), '--fresh'], { stdio: 'ignore' });
  const all = await api.op('pipeline.export', {});
  const db = t.sql();
  const live = "outreach IN (SELECT id FROM outreaches WHERE status != 'archived')";
  const people = db.prepare('SELECT COUNT(*) AS n FROM people WHERE ' + live).get().n;
  const emails = db.prepare("SELECT COUNT(*) AS n FROM emails WHERE status != 'cancelled' AND " + live).get().n;
  const replies = db.prepare('SELECT COUNT(*) AS n FROM replies WHERE ' + live).get().n;
  const meetings = db.prepare("SELECT COUNT(*) AS n FROM people WHERE stage = 'meeting' AND " + live).get().n;
  const threads = db.prepare("SELECT COUNT(*) AS n FROM emails WHERE status = 'sent' AND thread_id != '' AND " + live).get().n;
  db.close();
  const W = readWorkbook(readFileSync(all.path));
  check('demo: every lead of every outreach not archived', all.rows === people && W.sheets.Leads.rows.length === people + 1, { rows: all.rows, people });
  check('demo: Emails, Replies and Outreaches sheets complete', W.sheets.Emails.rows.length === emails + 1 && W.sheets.Replies.rows.length === replies + 1 && W.sheets.Outreaches.rows.length === 5, { emails: W.sheets.Emails.rows.length, replies: W.sheets.Replies.rows.length, outreaches: W.sheets.Outreaches.rows.length });
  const leads = W.sheets.Leads.rows.slice(1).map((r) => dense(r, LEADS.length));
  check('demo: scores are numbers with a band; people not checked have none', W.sheets.Leads.rows.slice(1).every((r) => !r[col('Fit score')] || (r[col('Fit score')].number && ['High', 'Medium', 'Low'].includes(r[col('Fit band')].v))) && leads.some((r) => r[col('Fit score')] === '' ), leads.slice(0, 2).map((r) => [r[col('Fit score')], r[col('Fit band')]]));
  check('demo: Meeting Yes for every meeting, outcomes in plain words for closed people', leads.filter((r) => r[col('Meeting')] === 'Yes').length === meetings && leads.some((r) => r[col('Outcome')] === 'Not a fit' && r[col('Outcome reason')] !== '') && leads.some((r) => r[col('Outcome')] === 'No reply'), leads.filter((r) => r[col('Outcome')] !== '').slice(0, 3).map((r) => [r[col('Outcome')], r[col('Outcome reason')]]));
  check('demo: dates in YYYY-MM-DD HH:MM, contacted people with emails sent', leads.every((r) => DATE.test(r[col('Added')]) && (r[col('First contacted')] === '' || DATE.test(r[col('First contacted')]))) && leads.some((r) => r[col('Emails sent')] >= 2), leads[0]);
  check('demo: replies with their type and summary', leads.some((r) => r[col('Replied')] === 'Yes' && r[col('Reply type')] !== '' && r[col('Reply summary')] !== ''));
  check('demo: lead sources in plain words; research summary and hook', leads.every((r) => ['Found by your AI agent', 'Added by you', 'Imported', 'Referral'].includes(r[col('Lead source')])) && leads.some((r) => r[col('Research summary')] !== '' && r[col('Hook')] !== ''));
  const emRows = W.sheets.Emails.rows.slice(1).map((r) => dense(r, 8));
  check('demo Emails: a Gmail thread link for every sent email in a thread', emRows.filter((r) => /^https:\/\/mail\.google\.com\/mail\/u\/0\/#all\/\S+$/.test(r[7])).length === threads && emRows.some((r) => r[3] === 'First email') && emRows.some((r) => r[3] === 'Follow-up 1'), emRows[0]);
  const orows = W.sheets.Outreaches.rows.slice(1);
  check('demo Outreaches: counts and the reply rate as numbers', orows.every((r) => r[3].number && r[8].number) && orows.some((r) => r[0].v === 'Logistics CTOs in Europe' && r[3].v === 32), orows.map((r) => [r[0].v, r[3] && r[3].v]));
  const one = (await api.op('outreach.list')).outreaches.find((x) => x.name === 'Logistics CTOs in Europe');
  const rv = await api.op('pipeline.export', { outreach: one.id, stage: 'review', format: 'csv' });
  const listed = (await api.op('people.list', { outreach: one.id, column: 'review' })).total;
  check('one outreach and one column: the same people as the People tab', rv.rows === listed && /^outreach-pipeline_logistics-ctos-in-europe-review_\d{4}-\d{2}-\d{2}\.csv$/.test(rv.filename), { rows: rv.rows, listed, filename: rv.filename });
  const rx = await api.op('results.export', { outreach: one.id, kind: 'people' });
  const rxd = await fetch(base + rx.url);
  check('results.export writes to the same folder and downloads through the same route', inExports(rx.path) && rxd.status === 200 && (await rxd.text()).indexOf('Name,Email') >= 0, rx.url);

  // An independent reader, when Python has openpyxl.
  const py = spawnSync('python', ['-c', "import sys, openpyxl; wb = openpyxl.load_workbook(sys.argv[1]); ws = wb['Leads']; print(ws.max_row, ws.freeze_panes, ws.auto_filter.ref, ws['A1'].font.b, ','.join(wb.sheetnames))", all.path], { encoding: 'utf8', env: Object.assign({}, process.env, { PYTHONIOENCODING: 'utf-8' }) });
  if (py.status === 0) check('openpyxl opens the workbook: rows, frozen pane, filter, bold, sheets', py.stdout.trim() === people + 1 + ' A2 A1:AE' + (people + 1) + ' True Leads,Emails,Replies,Outreaches', py.stdout.trim());
  else console.log('  (openpyxl not available: skipped) ' + String(py.stderr || py.error || '').trim().split('\n').slice(-1)[0]);
  // The newest 20 kept.
  const stages = ['added', 'qualify', 'research', 'draft', 'review', 'scheduled', 'sent', 'followup', 'replied', 'interested', 'closed', 'no_reply'];
  for (const s of stages) for (const f of ['xlsx', 'csv']) await api.op('pipeline.export', { stage: s, format: f });
  const files = readdirSync(exportsDir).filter((n) => /\.(xlsx|csv)$/.test(n));
  check('the exports folder keeps the newest 20', files.length === 20, files.length);

} catch (err) {
  check('no exception', false, String(err.stack || err));
} finally {
  t.stop();
}
summary('pipeline_export');
