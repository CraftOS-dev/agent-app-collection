/// <reference path="../pb_data/types.d.ts" />
/**
 * The app's secret key, in APP/.seal-key (32 random bytes as hex, made at
 * first boot), never in the database and never logged, so a copy of pb_data
 * alone opens nothing:
 *
 *   seal(app, plain) / unseal(app, sealed)   AES-256-GCM through $security.encrypt
 *                                            (provider keys and other secrets modules keep)
 *   mask(plain, kind)                        a masked form for screens
 *   pepper(purpose, text)                    a keyed hash (HMAC-SHA256): staff PINs are
 *                                            stored this way, so a database copy cannot be
 *                                            searched for 4 to 6 digit PINs without the key
 *
 * Losing the key file makes sealed values unreadable and every staff PIN
 * invalid: an owner then sets new PINs (staff.set-pin).
 */

const PREFIX = 'v1:';

let _key = null;
let _hex = null;

function keyPath() {
  return $filepath.join(__hooks, '..', '..', '.seal-key');
}

/** Make the key file when it is missing (boot). Returns true when a new key was made. */
function ensureKey() {
  try {
    const t = toString($os.readFile(keyPath())).trim();
    if (/^[0-9a-f]{64}$/.test(t)) return false;
    if (t !== '') throw new Error('.seal-key is not 64 hex characters; refusing to replace it');
  } catch (err) {
    if (String(err).indexOf('refusing') >= 0) throw err;
  }
  $os.writeFile(keyPath(), $security.randomStringWithAlphabet(64, '0123456789abcdef') + '\n', 0o600);
  _key = null;
  _hex = null;
  return true;
}

function hex() {
  if (_hex === null) {
    let t = '';
    try {
      t = toString($os.readFile(keyPath())).trim();
    } catch {
      t = '';
    }
    if (!/^[0-9a-f]{64}$/.test(t)) {
      ensureKey();
      t = toString($os.readFile(keyPath())).trim();
    }
    _hex = t;
  }
  return _hex;
}

/** The 32-character AES key derived from the key file. */
function key() {
  if (_key === null) _key = $security.sha256('ro-seal:' + hex()).slice(0, 32);
  return _key;
}

function seal(app, plain) {
  const s = String(plain === undefined || plain === null ? '' : plain);
  if (s === '') return '';
  return PREFIX + $security.encrypt(s, key());
}

function unseal(app, sealed) {
  const s = String(sealed || '');
  if (s === '') return '';
  if (s.indexOf(PREFIX) !== 0) throw new Error('unknown seal format');
  const out = $security.decrypt(s.slice(PREFIX.length), key());
  return typeof out === 'string' ? out : toString(out);
}

/** A keyed hash of `text` for one purpose (hex). */
function pepper(purpose, text) {
  return $security.hs256(String(purpose) + ':' + String(text), hex());
}

/** A masked form for screens: kind last4 (default) | last3 | none. */
function mask(plain, kind) {
  const s = String(plain || '');
  if (s === '') return '';
  const k = kind || 'last4';
  if (k === 'none') return '•'.repeat(Math.min(8, s.length));
  const n = k === 'last3' ? 3 : 4;
  if (s.length <= n) return '•'.repeat(s.length);
  return '•'.repeat(Math.min(8, s.length - n)) + s.slice(-n);
}

module.exports = { ensureKey: ensureKey, seal: seal, unseal: unseal, pepper: pepper, mask: mask };
