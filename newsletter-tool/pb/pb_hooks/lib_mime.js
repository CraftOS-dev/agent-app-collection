/// <reference path="../pb_data/types.d.ts" />
/**
 * Email messages in pure JavaScript (Goja has no Buffer, TextEncoder or atob):
 * UTF-8 bytes, base64, RFC 2047 encoded words, addresses and dates (the
 * helpers come from Outreach OS's lib_mime.js, unchanged), and the newsletter's
 * own message shape: multipart/alternative (text + HTML), wrapped in
 * multipart/related when images travel inside the email (Content-ID).
 *
 * Used where the app hands a finished message to someone else to send:
 * CraftBot's Gmail (raw base64url) and the agent's delivery batch (.eml).
 * SMTP sends go through PocketBase's own mailer instead (lib_mail.js).
 *
 * Pure: no PocketBase globals except in fileBytes().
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

/** Base64 of a body part, lines of 76. */
function b64Lines(x) {
  return encodeLarge(typeof x === 'string' ? utf8(x) : x, B64, true, 76);
}

/** Text with CRLF line ends. */
function crlf(t) {
  return String(t || '')
    .split('\r\n')
    .join('\n')
    .split('\n')
    .join('\r\n');
}

/**
 * A newsletter email, ready for any SMTP relay or Gmail's raw send.
 * m: { from_name, from, to, to_name, reply_to, subject, text, html, date_ms,
 *      message_id, headers: { name: value }, inline: [{ cid, type, bytes, name }] }
 * Answers the message text (CRLF line ends; always ASCII).
 */
function newsletter(m) {
  const lines = [];
  lines.push('From: ' + address(oneLine(m.from_name), oneLine(m.from), 6));
  lines.push('To: ' + address(oneLine(m.to_name || ''), oneLine(m.to), 4));
  if (m.reply_to) lines.push('Reply-To: ' + oneLine(m.reply_to));
  lines.push('Subject: ' + headerValue(oneLine(m.subject), 9));
  lines.push('Date: ' + rfcDate(m.date_ms || Date.now()));
  const domain = (String(m.from || '').split('@')[1] || 'newsletter.local').replace(/[^a-z0-9.-]/gi, '');
  lines.push('Message-ID: ' + oneLine(m.message_id || '<' + boundary().slice(5).toLowerCase() + '.' + Date.now().toString(36) + '@' + domain + '>'));
  const extra = m.headers || {};
  for (const k of Object.keys(extra)) {
    if (!/^[A-Za-z0-9-]+$/.test(k)) continue;
    lines.push(k + ': ' + headerValue(oneLine(extra[k]), k.length + 2));
  }
  lines.push('MIME-Version: 1.0');
  const alt = boundary();
  const altPart = [
    'Content-Type: multipart/alternative;\r\n boundary="' + alt + '"',
    '',
    '--' + alt,
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    b64Lines(crlf(m.text)),
    '--' + alt,
    'Content-Type: text/html; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    b64Lines(crlf(m.html)),
    '--' + alt + '--',
  ].join('\r\n');
  const inline = Array.isArray(m.inline) ? m.inline.filter((f) => f && f.bytes) : [];
  if (inline.length === 0) return lines.join('\r\n') + '\r\n' + altPart + '\r\n';
  const rel = boundary();
  const out = [lines.join('\r\n'), 'Content-Type: multipart/related;\r\n boundary="' + rel + '"', '', '--' + rel, altPart];
  for (const f of inline) {
    out.push('--' + rel);
    out.push('Content-Type: ' + oneLine(f.type || 'image/png') + ';' + fileParam('name', f.name || f.cid));
    out.push('Content-Disposition: inline;' + fileParam('filename', f.name || f.cid));
    out.push('Content-ID: <' + oneLine(f.cid) + '>');
    out.push('Content-Transfer-Encoding: base64');
    out.push('');
    out.push(encodeLarge(f.bytes, B64, true, 76));
  }
  out.push('--' + rel + '--');
  return out.join('\r\n') + '\r\n';
}

/** A stored file's bytes (PocketBase storage), or null. */
function fileBytes(dir, name) {
  try {
    return $os.readFile($filepath.join(dir, name));
  } catch {
    return null;
  }
}

module.exports = {
  utf8: utf8,
  fromUtf8: fromUtf8,
  base64: base64,
  base64url: base64url,
  encodeLarge: encodeLarge,
  decodeBase64: decodeBase64,
  headerValue: headerValue,
  address: address,
  rfcDate: rfcDate,
  oneLine: oneLine,
  newsletter: newsletter,
  fileBytes: fileBytes,
  B64: B64,
  B64URL: B64URL,
};
