/**
 * Spreadsheet files in plain JavaScript (no PocketBase globals, no
 * packages): an .xlsx workbook (SpreadsheetML in a ZIP of stored entries,
 * CRC32) and RFC 4180 CSV (UTF-8 with a BOM, CRLF), so Excel and CRMs open
 * them, Japanese included.
 *
 *   workbook([{ name, rows: [[cell, ...], ...] }]) -> bytes (number[])
 *   csv(rows) -> string
 *
 * A cell is a string (an inline string), a finite number (a number) or
 * null/'' (empty). The first row of every sheet is the header: bold,
 * frozen, with an autofilter; column widths follow the content.
 */

/** UTF-8 bytes of a string (surrogate pairs joined). */
function utf8(s) {
  const str = String(s === undefined || s === null ? '' : s);
  const out = [];
  for (let i = 0; i < str.length; i++) {
    let c = str.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
      const d = str.charCodeAt(i + 1);
      if (d >= 0xdc00 && d <= 0xdfff) {
        c = 0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00);
        i++;
      }
    }
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return out;
}

let CRC = null;
function crcTable() {
  if (CRC !== null) return CRC;
  CRC = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    CRC.push(c >>> 0);
  }
  return CRC;
}

/** CRC32 of bytes (as ZIP uses it). */
function crc32(bytes) {
  const t = crcTable();
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = t[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function u16(out, v) {
  out.push(v & 0xff, (v >>> 8) & 0xff);
}
function u32(out, v) {
  out.push(v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff);
}
function append(out, bytes) {
  for (let i = 0; i < bytes.length; i++) out.push(bytes[i]);
}

/** A ZIP of stored (uncompressed) entries: [{ name, data: bytes }] -> bytes. UTF-8 names. */
function zip(files, when) {
  const d = when instanceof Date ? when : new Date();
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2);
  const date = ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  const out = [];
  const central = [];
  for (const f of files) {
    const name = utf8(f.name);
    const crc = crc32(f.data);
    const offset = out.length;
    u32(out, 0x04034b50);
    u16(out, 20);
    u16(out, 0x0800);
    u16(out, 0);
    u16(out, time);
    u16(out, date);
    u32(out, crc);
    u32(out, f.data.length);
    u32(out, f.data.length);
    u16(out, name.length);
    u16(out, 0);
    append(out, name);
    append(out, f.data);
    u32(central, 0x02014b50);
    u16(central, 20);
    u16(central, 20);
    u16(central, 0x0800);
    u16(central, 0);
    u16(central, time);
    u16(central, date);
    u32(central, crc);
    u32(central, f.data.length);
    u32(central, f.data.length);
    u16(central, name.length);
    u16(central, 0);
    u16(central, 0);
    u16(central, 0);
    u16(central, 0);
    u32(central, 0);
    u32(central, offset);
    append(central, name);
  }
  const cdOffset = out.length;
  append(out, central);
  u32(out, 0x06054b50);
  u16(out, 0);
  u16(out, 0);
  u16(out, files.length);
  u16(out, files.length);
  u32(out, central.length);
  u32(out, cdOffset);
  u16(out, 0);
  return out;
}

/** Text for XML: the five entities escaped, characters XML forbids dropped. */
function esc(s) {
  return String(s === undefined || s === null ? '' : s)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** The column letters of a zero-based index (0 A, 25 Z, 26 AA). */
function colName(i) {
  let n = i + 1;
  let s = '';
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function isNumber(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

/** How wide a text reads: wide (CJK) characters count twice. */
function textWidth(s) {
  let w = 0;
  const str = String(s);
  for (let i = 0; i < str.length && w < 120; i++) w += str.charCodeAt(i) >= 0x1100 ? 2 : 1;
  return w;
}

function widths(rows) {
  const n = rows.length > 0 ? rows[0].length : 0;
  const out = [];
  for (let c = 0; c < n; c++) {
    let w = 8;
    for (let r = 0; r < rows.length && r < 500; r++) {
      const v = rows[r][c];
      if (v === null || v === undefined || v === '') continue;
      const line = String(v).split('\n')[0];
      w = Math.max(w, textWidth(isNumber(v) ? String(v) : line) + (r === 0 ? 3 : 1));
    }
    out.push(Math.min(60, w));
  }
  return out;
}

/** One worksheet: the header bold and frozen, an autofilter over every row, widths from the content. */
function sheetXml(rows) {
  const cols = rows.length > 0 ? rows[0].length : 1;
  const last = colName(Math.max(1, cols) - 1) + Math.max(1, rows.length);
  const parts = [];
  parts.push('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n');
  parts.push('<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">');
  parts.push('<dimension ref="A1:' + last + '"/>');
  parts.push('<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews>');
  parts.push('<sheetFormatPr defaultRowHeight="15"/>');
  if (rows.length > 0) {
    parts.push('<cols>');
    widths(rows).forEach((w, i) => parts.push('<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>'));
    parts.push('</cols>');
  }
  parts.push('<sheetData>');
  rows.forEach((row, r) => {
    parts.push('<row r="' + (r + 1) + '">');
    row.forEach((v, c) => {
      if (v === null || v === undefined || v === '') return;
      const ref = colName(c) + (r + 1);
      const style = r === 0 ? ' s="1"' : '';
      if (isNumber(v) && r > 0) parts.push('<c r="' + ref + '"' + style + '><v>' + v + '</v></c>');
      else parts.push('<c r="' + ref + '" t="inlineStr"' + style + '><is><t xml:space="preserve">' + esc(v) + '</t></is></c>');
    });
    parts.push('</row>');
  });
  parts.push('</sheetData>');
  parts.push('<autoFilter ref="A1:' + last + '"/>');
  parts.push('<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>');
  parts.push('</worksheet>');
  return parts.join('');
}

const STYLES =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
  '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
  '<fonts count="2"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font></fonts>' +
  '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
  '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
  '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>' +
  '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
  '</styleSheet>';

/** The workbook: [{ name, rows }] -> the .xlsx file as bytes. */
function workbook(sheets, when) {
  const files = [];
  const ct = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">', '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>', '<Default Extension="xml" ContentType="application/xml"/>', '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>', '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'];
  sheets.forEach((s, i) => ct.push('<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'));
  ct.push('</Types>');
  files.push({ name: '[Content_Types].xml', data: utf8(ct.join('')) });
  files.push({ name: '_rels/.rels', data: utf8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>') });
  const wb = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'];
  sheets.forEach((s, i) => wb.push('<sheet name="' + esc(s.name) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'));
  wb.push('</sheets><definedNames>');
  sheets.forEach((s, i) => {
    const cols = s.rows.length > 0 ? s.rows[0].length : 1;
    wb.push('<definedName name="_xlnm._FilterDatabase" localSheetId="' + i + '" hidden="1">\'' + esc(s.name) + "'!$A$1:$" + colName(Math.max(1, cols) - 1) + '$' + Math.max(1, s.rows.length) + '</definedName>');
  });
  wb.push('</definedNames></workbook>');
  files.push({ name: 'xl/workbook.xml', data: utf8(wb.join('')) });
  const rels = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'];
  sheets.forEach((s, i) => rels.push('<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'));
  rels.push('<Relationship Id="rId' + (sheets.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>');
  files.push({ name: 'xl/_rels/workbook.xml.rels', data: utf8(rels.join('')) });
  files.push({ name: 'xl/styles.xml', data: utf8(STYLES) });
  sheets.forEach((s, i) => files.push({ name: 'xl/worksheets/sheet' + (i + 1) + '.xml', data: utf8(sheetXml(s.rows)) }));
  return zip(files, when);
}

/** One CSV field (RFC 4180); a text a spreadsheet would run as a formula starts with a quote mark. */
function csvCell(v) {
  if (v === null || v === undefined) return '';
  let s = isNumber(v) ? String(v) : String(v);
  if (!isNumber(v) && s !== '' && '=+-@\t\r'.indexOf(s.charAt(0)) >= 0) s = "'" + s;
  if (/[",\r\n]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
  return s;
}

/** CSV text: UTF-8 BOM (Excel then reads Japanese right), CRLF line ends. */
function csv(rows) {
  return '\uFEFF' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

module.exports = { utf8: utf8, crc32: crc32, zip: zip, esc: esc, colName: colName, sheetXml: sheetXml, workbook: workbook, csv: csv, csvCell: csvCell };
