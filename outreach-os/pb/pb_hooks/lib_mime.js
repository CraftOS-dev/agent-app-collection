/**
 * Email in pure JavaScript (Goja has no Buffer, TextEncoder or atob):
 * UTF-8 bytes, base64 and base64url, RFC 2047 encoded words, an RFC 5322
 * text/plain message (multipart/mixed with attachments: base64 files, RFC
 * 2231 file names), header reading and the structural classification of
 * a received message (bounce, auto-reply, human).
 *
 * Classification reads headers only, as tokens (SPEC 7.3): never searches
 * subjects or bodies for words.
 *
 * Pure: no PocketBase globals (tests run it in Node).
 */

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/* ------------------------------------------------------------ UTF-8 */

/** A string -> UTF-8 bytes (surrogate pairs joined; a lone surrogate becomes U+FFFD). */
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
      } else c = 0xfffd;
    } else if (c >= 0xd800 && c <= 0xdfff) c = 0xfffd;
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return out;
}

/** UTF-8 bytes -> a string (invalid sequences become U+FFFD). */
function fromUtf8(bytes) {
  let out = '';
  let i = 0;
  const n = bytes.length;
  const push = (cp) => {
    if (cp >= 0x10000) {
      const v = cp - 0x10000;
      out += String.fromCharCode(0xd800 + (v >> 10), 0xdc00 + (v & 1023));
    } else out += String.fromCharCode(cp);
  };
  while (i < n) {
    const b = bytes[i];
    if (b < 0x80) {
      push(b);
      i++;
      continue;
    }
    let need = 0;
    let cp = 0;
    if (b >= 0xc2 && b <= 0xdf) {
      need = 1;
      cp = b & 31;
    } else if (b >= 0xe0 && b <= 0xef) {
      need = 2;
      cp = b & 15;
    } else if (b >= 0xf0 && b <= 0xf4) {
      need = 3;
      cp = b & 7;
    } else {
      push(0xfffd);
      i++;
      continue;
    }
    if (i + need > n - 1) {
      push(0xfffd);
      break;
    }
    let ok = true;
    for (let k = 1; k <= need; k++) {
      const x = bytes[i + k];
      if (x === undefined || (x & 0xc0) !== 0x80) {
        ok = false;
        break;
      }
      cp = (cp << 6) | (x & 63);
    }
    if (!ok) {
      push(0xfffd);
      i++;
      continue;
    }
    push(cp);
    i += need + 1;
  }
  return out;
}

/* ----------------------------------------------------------- base64 */

function encode(bytes, table, padded) {
  let out = '';
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const v = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    out += table.charAt((v >> 18) & 63) + table.charAt((v >> 12) & 63) + table.charAt((v >> 6) & 63) + table.charAt(v & 63);
  }
  const left = bytes.length - i;
  if (left === 1) {
    const v = bytes[i] << 16;
    out += table.charAt((v >> 18) & 63) + table.charAt((v >> 12) & 63) + (padded ? '==' : '');
  } else if (left === 2) {
    const v = (bytes[i] << 16) | (bytes[i + 1] << 8);
    out += table.charAt((v >> 18) & 63) + table.charAt((v >> 12) & 63) + table.charAt((v >> 6) & 63) + (padded ? '=' : '');
  }
  return out;
}

/**
 * Large data -> base64 (or base64url) in linear time: bytes (an array or a
 * Go byte slice) or an ASCII string (each character one byte), built in
 * chunks (no character-by-character string growth). wrap: a CRLF after
 * every `wrap` characters (MIME bodies: 76), none after the last line.
 */
function encodeLarge(src, table, padded, wrap) {
  const isStr = typeof src === 'string';
  const n = src.length;
  const T = [];
  for (let k = 0; k < 64; k++) T.push(table.charCodeAt(k));
  const parts = [];
  let codes = [];
  let col = 0;
  const flush = () => {
    if (codes.length > 0) parts.push(String.fromCharCode.apply(null, codes));
    codes = [];
  };
  let i = 0;
  for (; i + 2 < n; i += 3) {
    const v = isStr ? (src.charCodeAt(i) << 16) | (src.charCodeAt(i + 1) << 8) | src.charCodeAt(i + 2) : (src[i] << 16) | (src[i + 1] << 8) | src[i + 2];
    if (wrap && col >= wrap) {
      codes.push(13, 10);
      col = 0;
    }
    codes.push(T[(v >> 18) & 63], T[(v >> 12) & 63], T[(v >> 6) & 63], T[v & 63]);
    col += 4;
    if (codes.length >= 8192) flush();
  }
  const left = n - i;
  if (left > 0) {
    const b0 = isStr ? src.charCodeAt(i) : src[i];
    const b1 = left === 2 ? (isStr ? src.charCodeAt(i + 1) : src[i + 1]) : 0;
    const v = (b0 << 16) | (b1 << 8);
    if (wrap && col >= wrap) codes.push(13, 10);
    codes.push(T[(v >> 18) & 63], T[(v >> 12) & 63]);
    if (left === 2) codes.push(T[(v >> 6) & 63]);
    if (padded) codes.push(61);
    if (padded && left === 1) codes.push(61);
  }
  flush();
  return parts.join('');
}

/** Is every character of a string one byte (code below 128)? */
function asciiOnly(s) {
  for (let i = 0; i < s.length; i++) if (s.charCodeAt(i) > 127) return false;
  return true;
}

/** Bytes (or a string, taken as UTF-8) -> base64 with padding. */
function base64(x) {
  return encode(typeof x === 'string' ? utf8(x) : x, B64, true);
}

/** Bytes (or a string, taken as UTF-8) -> base64url without padding (Gmail's `raw`; an ASCII message in linear time). */
function base64url(x) {
  if (typeof x === 'string' && x.length > 4096 && asciiOnly(x)) return encodeLarge(x, B64URL, false, 0);
  return encode(typeof x === 'string' ? utf8(x) : x, B64URL, false);
}

/** base64 or base64url text (padding and line breaks allowed) -> bytes. */
function decodeBase64(text) {
  const s = String(text || '');
  const out = [];
  let buf = 0;
  let bits = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charAt(i);
    let v = B64.indexOf(ch);
    if (v < 0) v = B64URL.indexOf(ch);
    if (v < 0) continue; // '=', whitespace
    buf = (buf << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push((buf >> bits) & 255);
    }
  }
  return out;
}

/** base64 or base64url text -> a UTF-8 string. */
function decodeBase64Text(text) {
  return fromUtf8(decodeBase64(text));
}

/* -------------------------------------------------------- headers out */

function isAscii(s) {
  for (let i = 0; i < s.length; i++) if (s.charCodeAt(i) > 126 || s.charCodeAt(i) < 32) return false;
  return true;
}

/** Header lines stay within 76 characters (RFC 5322 recommends 78). */
const LINE = 76;

/** The longest UTF-8 byte run whose encoded word fits `chars` characters ('=?UTF-8?B?' and '?=' take 12). */
function wordBytes(chars) {
  return Math.floor((chars - 12) / 4) * 3;
}

/**
 * RFC 2047 encoded words (UTF-8, base64) for `text`, folded so that no line
 * passes 76 characters: the first word fits after `used` characters already
 * on its line, the next ones after the folding space. Never splits a
 * character.
 */
function encodeWord(text, used) {
  const s = String(text || '');
  const lead = used === undefined ? 0 : used;
  const out = [];
  let chunk = '';
  let bytes = 0;
  let budget = wordBytes(LINE - lead);
  if (budget < 4) {
    out.push('');
    budget = wordBytes(LINE - 1);
  }
  for (let i = 0; i < s.length; i++) {
    let ch = s.charAt(i);
    const c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
      ch += s.charAt(i + 1);
      i++;
    }
    const n = utf8(ch).length;
    if (bytes + n > budget && chunk !== '') {
      out.push('=?UTF-8?B?' + base64(chunk) + '?=');
      chunk = '';
      bytes = 0;
      budget = wordBytes(LINE - 1);
    }
    chunk += ch;
    bytes += n;
  }
  if (chunk !== '') out.push('=?UTF-8?B?' + base64(chunk) + '?=');
  return out.join('\r\n ');
}

/** Printable ASCII folded at spaces so that no line passes 76 characters (a single longer token stays whole). */
function foldPlain(text, used) {
  const parts = String(text || '').split(' ');
  let line = used || 0;
  let out = '';
  parts.forEach((w, i) => {
    if (i === 0) {
      out = w;
      line += w.length;
    } else if (line + 1 + w.length > LINE) {
      out += '\r\n ' + w;
      line = 1 + w.length;
    } else {
      out += ' ' + w;
      line += 1 + w.length;
    }
  });
  return out;
}

/** An unstructured header value: plain (folded) when printable ASCII, else encoded words. */
function headerValue(text, used) {
  const s = String(text || '');
  return isAscii(s) ? foldPlain(s, used) : encodeWord(s, used);
}

/** Characters on the last line of a folded value that started after `used` characters. */
function lastLine(value, used) {
  const i = value.lastIndexOf('\r\n');
  return i < 0 ? used + value.length : value.length - i - 2;
}

/** A display name: quoted when short printable ASCII, encoded words otherwise. */
function displayName(name, used) {
  const n = String(name || '')
    .split(/[\r\n]+/)
    .join(' ')
    .trim();
  if (n === '') return '';
  if (!isAscii(n) || n.length > 60) return encodeWord(n, used);
  return '"' + n.split('\\').join('\\\\').split('"').join('\\"') + '"';
}

/** "Name" <addr> (folded before the address when the line would pass 76), or the bare address. */
function address(name, email, used) {
  const lead = used || 0;
  const d = displayName(name, lead);
  if (d === '') return String(email);
  const addr = '<' + String(email) + '>';
  return lastLine(d, lead) + 1 + addr.length > LINE ? d + '\r\n ' + addr : d + ' ' + addr;
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function two(n) {
  return n < 10 ? '0' + n : String(n);
}

/** An RFC 5322 date in UTC: "Sun, 15 Nov 2026 13:04:05 +0000". */
function rfcDate(ms) {
  const d = new Date(ms);
  return DAYS[d.getUTCDay()] + ', ' + d.getUTCDate() + ' ' + MONTHS[d.getUTCMonth()] + ' ' + d.getUTCFullYear() + ' ' + two(d.getUTCHours()) + ':' + two(d.getUTCMinutes()) + ':' + two(d.getUTCSeconds()) + ' +0000';
}

/** Header values never carry line breaks (header injection). */
function oneLine(v) {
  return String(v || '')
    .split(/[\r\n]+/)
    .join(' ')
    .trim();
}

/** RFC 2231 attribute characters (sent as they are; everything else is %XX of its UTF-8 bytes). */
function attrChar(c) {
  return (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || '!#$&+-.^_`|~'.indexOf(String.fromCharCode(c)) >= 0;
}

/**
 * A file name parameter (RFC 2231): name="report.pdf" when it is short
 * printable ASCII, else name*0*=UTF-8''...; name*1*=... (UTF-8,
 * percent-encoded, cut into pieces so that no header line passes 76
 * characters; a %XX is never split). Answers the parameter text, each
 * piece on its own folded line.
 */
function fileParam(key, name) {
  const s = oneLine(name);
  if (isAscii(s) && s.length <= 50 && s.indexOf('"') < 0 && s.indexOf('\\') < 0) return '\r\n ' + key + '="' + s + '"';
  const bytes = utf8(s);
  let enc = '';
  const HEX = '0123456789ABCDEF';
  const tokens = [];
  for (const b of bytes) tokens.push(attrChar(b) ? String.fromCharCode(b) : '%' + HEX.charAt(b >> 4) + HEX.charAt(b & 15));
  const pieces = [];
  let cur = "UTF-8''";
  for (const t of tokens) {
    if (cur.length + t.length > 54) {
      pieces.push(cur);
      cur = '';
    }
    cur += t;
  }
  pieces.push(cur);
  enc = pieces.map((p, i) => '\r\n ' + key + '*' + i + '*=' + p).join(';');
  return enc;
}

/** A MIME boundary: no base64 line or text line can start with it. */
function boundary() {
  let s = '';
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  for (let i = 0; i < 28; i++) s += A.charAt(Math.floor(Math.random() * A.length));
  return '=_oo_' + s;
}

/** The text part's base64 body (lines of 76). */
function textBody(text) {
  const t = String(text || '')
    .split('\r\n')
    .join('\n')
    .split('\n')
    .join('\r\n');
  const b = base64(t);
  const body = [];
  for (let i = 0; i < b.length; i += 76) body.push(b.slice(i, i + 76));
  return body.join('\r\n');
}

/**
 * The whole RFC 5322 message, text/plain UTF-8, base64 body (lines of 76).
 * m: { from_name, from, to, to_name?, subject, text, date_ms, message_id?, in_reply_to?, references?, attachments?, boundary? }
 * message_id is the app's own Message-ID (<send_key@domain>): the sender
 * finds the message in Sent by it when Gmail's answer was lost.
 * attachments: [{ name, type, bytes }] (bytes: an array or a Go byte
 * slice): the message is multipart/mixed, the text first, then each file
 * base64 (lines of 76) with Content-Disposition attachment and its name
 * (RFC 2231 when not plain ASCII).
 * Every header line stays within 76 characters. Answers the message text
 * (CRLF line ends; always ASCII).
 */
function message(m) {
  const lines = [];
  lines.push('From: ' + address(oneLine(m.from_name), oneLine(m.from), 6));
  lines.push('To: ' + address(oneLine(m.to_name || ''), oneLine(m.to), 4));
  lines.push('Subject: ' + headerValue(oneLine(m.subject), 9));
  lines.push('Date: ' + rfcDate(m.date_ms));
  if (m.message_id) lines.push('Message-ID: ' + oneLine(m.message_id));
  lines.push('MIME-Version: 1.0');
  const files = Array.isArray(m.attachments) ? m.attachments : [];
  if (files.length === 0) {
    lines.push('Content-Type: text/plain; charset=UTF-8');
    lines.push('Content-Transfer-Encoding: base64');
  } else lines.push('Content-Type: multipart/mixed;\r\n boundary="' + (m.boundary || (m.boundary = boundary())) + '"');
  if (m.in_reply_to) lines.push('In-Reply-To: ' + oneLine(m.in_reply_to));
  if (m.references) lines.push('References: ' + foldPlain(oneLine(m.references), 12));
  if (files.length === 0) return lines.join('\r\n') + '\r\n\r\n' + textBody(m.text) + '\r\n';
  const b = m.boundary;
  const out = [lines.join('\r\n'), '', 'This is a multi-part message in MIME format.', '--' + b, 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', textBody(m.text)];
  for (const f of files) {
    out.push('--' + b);
    const type = oneLine(f.type || 'application/octet-stream');
    // A long type (the Office ones) goes on its own folded line.
    out.push('Content-Type:' + (14 + type.length + 1 > LINE ? '\r\n ' : ' ') + type + ';' + fileParam('name', f.name));
    out.push('Content-Disposition: attachment;' + fileParam('filename', f.name));
    out.push('Content-Transfer-Encoding: base64');
    out.push('');
    out.push(encodeLarge(f.bytes, B64, true, 76));
  }
  out.push('--' + b + '--');
  return out.join('\r\n') + '\r\n';
}

/** The body text with the signature: text + blank line + signature. */
function withSignature(text, signature) {
  const t = String(text || '').trim();
  const s = String(signature || '').trim();
  return s === '' ? t : t + '\n\n' + s;
}

/* --------------------------------------------------------- headers in */

/** A header's value from Gmail's [{name, value}] (or a { Name: value } map), case-insensitive; '' when absent. */
function header(headers, name) {
  const want = String(name).toLowerCase();
  if (Array.isArray(headers)) {
    for (const h of headers) if (h && String(h.name || '').toLowerCase() === want) return String(h.value === undefined || h.value === null ? '' : h.value);
    return '';
  }
  if (headers && typeof headers === 'object') {
    for (const k of Object.keys(headers)) if (k.toLowerCase() === want) return String(headers[k] === undefined || headers[k] === null ? '' : headers[k]);
  }
  return '';
}

/** Is a header present (any value, even empty)? */
function hasHeader(headers, name) {
  const want = String(name).toLowerCase();
  if (Array.isArray(headers)) return headers.some((h) => h && String(h.name || '').toLowerCase() === want);
  if (headers && typeof headers === 'object') return Object.keys(headers).some((k) => k.toLowerCase() === want);
  return false;
}

/** Decode RFC 2047 encoded words (B and Q) inside a header value. */
function decodeWords(value) {
  const s = String(value || '');
  const re = /=\?([^?]+)\?([bBqQ])\?([^?]*)\?=/g;
  let out = '';
  let last = 0;
  let m;
  let prevWasWord = false;
  while ((m = re.exec(s)) !== null) {
    const between = s.slice(last, m.index);
    // Whitespace between two encoded words is dropped (RFC 2047 6.2).
    if (!(prevWasWord && between.trim() === '')) out += between;
    const enc = m[2].toUpperCase();
    let bytes;
    if (enc === 'B') bytes = decodeBase64(m[3]);
    else {
      bytes = [];
      const q = m[3].split('_').join(' ');
      for (let i = 0; i < q.length; i++) {
        if (q.charAt(i) === '=' && i + 2 < q.length && /^[0-9A-Fa-f]{2}$/.test(q.slice(i + 1, i + 3))) {
          bytes.push(parseInt(q.slice(i + 1, i + 3), 16));
          i += 2;
        } else bytes.push(q.charCodeAt(i) & 255);
      }
    }
    out += fromUtf8(bytes);
    last = m.index + m[0].length;
    prevWasWord = true;
  }
  out += s.slice(last);
  return out;
}

/** The first address of an address header: { name, email } (email lower-cased; '' when none). */
function parseAddress(value) {
  const v = decodeWords(value).trim();
  const lt = v.lastIndexOf('<');
  const gt = v.lastIndexOf('>');
  if (lt >= 0 && gt > lt) {
    let name = v.slice(0, lt).trim();
    if (name.charAt(0) === '"' && name.charAt(name.length - 1) === '"' && name.length >= 2) name = name.slice(1, -1).split('\\"').join('"');
    return { name: name, email: v.slice(lt + 1, gt).trim().toLowerCase() };
  }
  const first = v.split(',')[0].trim();
  return { name: '', email: first.indexOf('@') > 0 ? first.toLowerCase() : '' };
}

/** A structured header value "type/subtype; key=value; ..." -> { type, params: { key: value } } (lower-case type and keys). */
function parseParams(value) {
  const parts = String(value || '').split(';');
  const type = parts[0].trim().toLowerCase();
  const params = {};
  for (let i = 1; i < parts.length; i++) {
    const p = parts[i];
    const eq = p.indexOf('=');
    if (eq < 0) continue;
    const k = p.slice(0, eq).trim().toLowerCase();
    let v = p.slice(eq + 1).trim();
    if (v.length >= 2 && v.charAt(0) === '"' && v.charAt(v.length - 1) === '"') v = v.slice(1, -1);
    params[k] = v;
  }
  return { type: type, params: params };
}

/** A header value's first token, lower case ("auto-replied; x" -> "auto-replied"). */
function token(value) {
  return String(value || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
}

const AUTO_PRECEDENCE = ['auto_reply', 'bulk', 'junk'];

/**
 * How a message from someone else came (SPEC 7.3), from its headers only:
 * 'bounce' when X-Failed-Recipients is present or Content-Type is
 * multipart/report with report-type=delivery-status; 'auto_reply' when
 * Auto-Submitted is present and not "no", or X-Autoreply / X-Autorespond is
 * present, or Precedence is auto_reply, bulk or junk; else 'human'.
 */
function classify(headers) {
  if (hasHeader(headers, 'X-Failed-Recipients')) return 'bounce';
  const ct = parseParams(header(headers, 'Content-Type'));
  if (ct.type === 'multipart/report' && String(ct.params['report-type'] || '').toLowerCase() === 'delivery-status') return 'bounce';
  if (hasHeader(headers, 'Auto-Submitted') && token(header(headers, 'Auto-Submitted')) !== 'no') return 'auto_reply';
  if (hasHeader(headers, 'X-Autoreply') || hasHeader(headers, 'X-Autorespond')) return 'auto_reply';
  if (AUTO_PRECEDENCE.indexOf(token(header(headers, 'Precedence'))) >= 0) return 'auto_reply';
  return 'human';
}

/* ------------------------------------------------------------ bodies in */

/** Every part of a Gmail payload, depth first. */
function parts(payload) {
  const out = [];
  const walk = (p, depth) => {
    if (!p || depth > 12) return;
    out.push(p);
    for (const c of Array.isArray(p.parts) ? p.parts : []) walk(c, depth + 1);
  };
  walk(payload, 0);
  return out;
}

/** HTML -> text: tags dropped, block ends as line breaks, the common entities decoded. */
function htmlText(html) {
  let s = String(html || '');
  s = s.replace(/<(script|style)[^>]*>[\s\S]*?<\/(script|style)>/gi, '');
  s = s.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n');
  s = s.replace(/<[^>]+>/g, '');
  s = s
    .split('&nbsp;')
    .join(' ')
    .split('&lt;')
    .join('<')
    .split('&gt;')
    .join('>')
    .split('&quot;')
    .join('"')
    .split('&#39;')
    .join("'")
    .split('&amp;')
    .join('&');
  return s
    .split('\n')
    .map((l) => l.trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// Windows-1252 bytes 0x80 to 0x9F (the rest of the range is ISO-8859-1).
const CP1252 = [0x20ac, 0xfffd, 0x201a, 0x192, 0x201e, 0x2026, 0x2020, 0x2021, 0x2c6, 0x2030, 0x160, 0x2039, 0x152, 0xfffd, 0x17d, 0xfffd, 0xfffd, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014, 0x2dc, 0x2122, 0x161, 0x203a, 0x153, 0xfffd, 0x17e, 0x178];

/** Bytes in a charset -> text, or null for a charset this app cannot read (the caller names it instead). */
function decodeCharset(bytes, charset) {
  const cs = String(charset || '').toLowerCase();
  if (cs === '' || cs === 'utf-8' || cs === 'utf8' || cs === 'us-ascii' || cs === 'ascii') return fromUtf8(bytes);
  if (cs === 'iso-8859-1' || cs === 'latin1' || cs === 'iso8859-1' || cs === 'windows-1252' || cs === 'cp1252') {
    const win = cs.indexOf('1252') >= 0;
    let out = '';
    for (const b of bytes) out += String.fromCharCode(win && b >= 0x80 && b <= 0x9f ? CP1252[b - 0x80] : b);
    return out;
  }
  return null;
}

/** The charset of a part (its own Content-Type, else the message's). */
function charsetOf(part, top) {
  const own = header(part.headers || [], 'Content-Type');
  return String(parseParams(own !== '' ? own : header((top && top.headers) || [], 'Content-Type')).params.charset || '').toLowerCase();
}

/**
 * The text of a Gmail message payload (format=full): the first text/plain
 * part, else the text/html part with tags stripped, in its charset (UTF-8,
 * ASCII, ISO-8859-1, Windows-1252). Answers { text, charset, partial }:
 * partial when the only text is in a charset the app cannot read
 * (ISO-2022-JP, Shift_JIS...): the caller shows Gmail's preview and says so.
 */
function bodyOf(payload) {
  const all = parts(payload);
  let unread = '';
  for (const type of ['text/plain', 'text/html']) {
    for (const p of all) {
      if (String(p.mimeType || '').toLowerCase() !== type || !p.body || !p.body.data) continue;
      const cs = charsetOf(p, payload);
      const t = decodeCharset(decodeBase64(p.body.data), cs);
      if (t === null) {
        if (unread === '') unread = cs;
        continue;
      }
      return { text: type === 'text/html' ? htmlText(t) : t, charset: cs || 'utf-8', partial: false };
    }
  }
  return { text: '', charset: unread, partial: unread !== '' };
}

/** The text of a payload (bodyOf().text). */
function bodyText(payload) {
  return bodyOf(payload).text;
}

/** A raw RFC 5322 message (as Gmail's `raw` decodes) -> { headers: {Name: value}, body (decoded text) } for tests and the mock. */
function parseRaw(raw) {
  const text = String(raw || '');
  const split = text.indexOf('\r\n\r\n');
  const head = split >= 0 ? text.slice(0, split) : text;
  const rest = split >= 0 ? text.slice(split + 4) : '';
  const headers = {};
  let last = '';
  for (const line of head.split('\r\n')) {
    if ((line.charAt(0) === ' ' || line.charAt(0) === '\t') && last !== '') {
      headers[last] += line.trim() === '' ? '' : line;
      continue;
    }
    const i = line.indexOf(':');
    if (i <= 0) continue;
    last = line.slice(0, i);
    headers[last] = line.slice(i + 1).trim();
  }
  const cte = token(header(headers, 'Content-Transfer-Encoding'));
  const body = cte === 'base64' ? decodeBase64Text(rest) : rest;
  return { headers: headers, body: body };
}

module.exports = {
  utf8: utf8,
  fromUtf8: fromUtf8,
  base64: base64,
  base64url: base64url,
  encodeLarge: encodeLarge,
  fileParam: fileParam,
  decodeBase64: decodeBase64,
  decodeBase64Text: decodeBase64Text,
  encodeWord: encodeWord,
  foldPlain: foldPlain,
  headerValue: headerValue,
  decodeWords: decodeWords,
  address: address,
  rfcDate: rfcDate,
  message: message,
  withSignature: withSignature,
  header: header,
  hasHeader: hasHeader,
  parseAddress: parseAddress,
  parseParams: parseParams,
  classify: classify,
  bodyText: bodyText,
  bodyOf: bodyOf,
  decodeCharset: decodeCharset,
  htmlText: htmlText,
  parseRaw: parseRaw,
};
