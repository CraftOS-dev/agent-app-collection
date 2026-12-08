/**
 * Pure units in Node (no server): the raw MIME builder (UTF-8, base64url,
 * RFC 2047; checked against Node's own Buffer), header classification,
 * body extraction, the intake parser, business days and follow-up times,
 * and the trigger instructions (under 1,000 characters, no en or em dashes).
 *
 *   node reference/tests/backend/units.mjs
 */
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { check, summary } from './harness.mjs';

const ROOT = resolve(join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..'));
const require = createRequire(import.meta.url);
const H = (n) => require(join(ROOT, 'pb', 'pb_hooks', n));
const M = H('lib_mime.js');
const I = H('lib_intake.js');
const D = H('lib_eng_days.js');

// UTF-8 and base64url against Buffer.
for (const s of ['', 'a', 'ab', 'abc', 'Hello, world', '日本語のテスト', 'Ünïcödé ✓', 'emoji 🎉 pair', '件名: 新しいご提案について、長めの日本語件名をテストします']) {
  check('base64url of ' + JSON.stringify(s), M.base64url(s) === Buffer.from(s, 'utf8').toString('base64url'));
  check('base64 of ' + JSON.stringify(s), M.base64(s) === Buffer.from(s, 'utf8').toString('base64'));
  check('decode round trip of ' + JSON.stringify(s), M.decodeBase64Text(Buffer.from(s, 'utf8').toString('base64url')) === s);
}

// RFC 2047: every header line within 76 characters (the first after "Subject: "), decoded by Node to the original.
const subject = '件名: 新しいご提案について、長めの日本語件名をテストします 2026 年 11 月';
const enc = M.encodeWord(subject, 9);
const words = enc.split('\r\n ');
const nodeDecoded = words.map((w) => Buffer.from(/=\?UTF-8\?B\?([^?]*)\?=/.exec(w)[1], 'base64').toString('utf8')).join('');
check('RFC 2047 lines within 76 characters (header name counted)', ('Subject: ' + words[0]).length <= 76 && words.slice(1).every((w) => w.length + 1 <= 76), words.map((w) => w.length));
check('RFC 2047 decoded by Node equals the subject', nodeDecoded === subject, nodeDecoded);
check('ASCII subjects stay plain', M.headerValue('Plain subject', 9) === 'Plain subject');

// The whole message.
const raw = M.message({ from_name: '山田 太郎', from: 'me@x.com', to: 'a@b.com', to_name: 'Aiko "A" Tanaka', subject, text: 'こんにちは\n二行目\n', date_ms: Date.UTC(2026, 10, 15, 12, 0), in_reply_to: '<a@b>', references: '<a@b>' });
const head = raw.split('\r\n\r\n')[0];
check('headers: From, To, Subject, Date, MIME, Content-Type, CTE, In-Reply-To, References', ['From:', 'To:', 'Subject:', 'Date: Sun, 15 Nov 2026 12:00:00 +0000', 'MIME-Version: 1.0', 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', 'In-Reply-To: <a@b>', 'References: <a@b>'].every((x) => head.indexOf(x) >= 0), head);
check('headers are ASCII only', /^[\x20-\x7e\r\n\t]*$/.test(head));
check('quoted display name escaped', head.indexOf('To: "Aiko \\"A\\" Tanaka" <a@b.com>') >= 0, head);
const body = Buffer.from(raw.split('\r\n\r\n')[1].replace(/\r\n/g, ''), 'base64').toString('utf8');
check('body decodes (Node) to the text with CRLF', body === 'こんにちは\r\n二行目\r\n', JSON.stringify(body));
check('header injection: line breaks dropped', M.message({ from: 'a@b', to: 'x@y\r\nBcc: z@z', subject: 's\r\nX: y', text: '', date_ms: 0 }).split('\r\n\r\n')[0].split('\r\n').filter((l) => l.charAt(0) !== ' ').length === 7);
const long = M.message({ from_name: '山田 太郎 (株式会社サンプル営業部 東日本ブロック担当)', from: 'taro.yamada@example-company.co.jp', to: 'aiko.tanaka.very.long.address@acme-logistics-international.co.jp', to_name: '田中 愛子', subject: subject + ' ' + subject, text: 'x', date_ms: 0, message_id: '<k1x2-abcdefghij@gmail.com>', in_reply_to: '<a@b>', references: '<CAmock0018c0001eef@mail.gmail.com> <mock-0018c0003de3@acme-logistics-international.co.jp> <third@x>' });
const longHead = long.split('\r\n\r\n')[0].split('\r\n');
check('every header line within 76 characters (long Japanese names and subject, three References)', longHead.every((l) => l.length <= 76), longHead.map((l) => l.length));
const lp = M.parseRaw(long);
check('folded headers unfold to the originals', M.decodeWords(lp.headers.Subject) === subject + ' ' + subject && M.parseAddress(lp.headers.From).email === 'taro.yamada@example-company.co.jp' && M.parseAddress(lp.headers.To).name === '田中 愛子' && lp.headers['Message-ID'] === '<k1x2-abcdefghij@gmail.com>', lp.headers);
check('a long ASCII subject folds at spaces', M.message({ from: 'a@b', to: 'c@d', subject: 'word '.repeat(30).trim(), text: '', date_ms: 0 }).split('\r\n\r\n')[0].split('\r\n').every((l) => l.length <= 76));

// Classification by headers only.
check('bounce: X-Failed-Recipients', M.classify([{ name: 'X-Failed-Recipients', value: 'a@b' }]) === 'bounce');
check('bounce: multipart/report delivery-status', M.classify([{ name: 'content-type', value: 'multipart/report; report-type="delivery-status"; boundary=x' }]) === 'bounce');
check('not bounce: multipart/report of another type', M.classify([{ name: 'Content-Type', value: 'multipart/report; report-type=disposition-notification' }]) === 'human');
check('auto: Auto-Submitted auto-replied', M.classify({ 'Auto-Submitted': 'auto-replied' }) === 'auto_reply');
check('human: Auto-Submitted no', M.classify({ 'Auto-Submitted': 'no' }) === 'human');
check('auto: X-Autoreply', M.classify({ 'X-Autoreply': 'yes' }) === 'auto_reply');
check('auto: X-Autorespond (empty value)', M.classify({ 'X-Autorespond': '' }) === 'auto_reply');
check('auto: Precedence bulk', M.classify({ Precedence: 'bulk' }) === 'auto_reply');
check('human: Precedence list', M.classify({ Precedence: 'list' }) === 'human');
check('human: the subject says out of office (never read)', M.classify({ Subject: 'Out of office: auto reply' }) === 'human');

// Bodies.
const b64 = (s) => Buffer.from(s, 'utf8').toString('base64url');
check('body: first text/plain part', M.bodyText({ mimeType: 'multipart/alternative', parts: [{ mimeType: 'text/plain', body: { data: b64('プレーン') } }, { mimeType: 'text/html', body: { data: b64('<b>html</b>') } }] }) === 'プレーン');
check('body: html stripped when no text part', M.bodyText({ mimeType: 'text/html', body: { data: b64('<p>Hi&nbsp;there</p><br>Bye &amp; thanks') } }) === 'Hi there\n\nBye & thanks');
check('address parse with encoded name', JSON.stringify(M.parseAddress('=?UTF-8?B?' + Buffer.from('田中 愛子').toString('base64') + '?= <AIKO@Acme.co.jp>')) === JSON.stringify({ name: '田中 愛子', email: 'aiko@acme.co.jp' }));

// Intake by structure.
const p = I.parse('jane@acme.com\nBob Smith <bob@globex.io>\nCarl Diaz, carl@initech.com, Initech, VP Sales\nDana\tdana@umbrella.com\tUmbrella\tCOO\thttps://umbrella.com\nnot-an-email@\nErin Fox, Hooli, https://www.linkedin.com/in/erinfox\nwords only');
check('intake: 5 rows, 2 errors', p.rows.length === 5 && p.errors.length === 2, p);
check('intake: Name, email, company, role', JSON.stringify([p.rows[2].name, p.rows[2].email, p.rows[2].company, p.rows[2].role]) === JSON.stringify(['Carl Diaz', 'carl@initech.com', 'Initech', 'VP Sales']));
check('intake: tab rows with a website', p.rows[3].website === 'https://umbrella.com' && p.rows[3].role === 'COO');
check('intake: a LinkedIn link without an email is kept', p.rows[4].linkedin.indexOf('linkedin.com') >= 0 && p.rows[4].email === '');
const csv = I.parse('First Name,Last Name,E-mail,Company,Job Title,Website\n"Lee, Ana",Park,ana@x.io,X Co,CEO,x.io\n', true);
check('CSV: header names map columns (quoted comma)', csv.rows.length === 1 && csv.rows[0].name === 'Lee, Ana Park' && csv.rows[0].email === 'ana@x.io' && csv.rows[0].role === 'CEO', csv.rows);
check('CSV without a header is refused', I.parse('a@b.io,x\n', true).errors.length === 1);

// Business days and follow-up times.
const W = { zone: 'Europe/London', start: '09:00', end: '17:00', days: ['mon', 'tue', 'wed', 'thu', 'fri'] };
check('4 send days after a Friday is Thursday', D.addBusinessDays('2026-11-13', 4, W.days) === '2026-11-19');
const fri = D.utcOf('Europe/London', '2026-11-13', '18:30');
check('a follow-up after a send at 18:30 is clamped into the hours', new Date(D.followupDue(W, fri, 4)).toISOString() === '2026-11-19T16:59:00.000Z', new Date(D.followupDue(W, fri, 4)).toISOString());
check('window: closed on Sunday', D.windowAt(W, Date.UTC(2026, 10, 15, 12)).reason === 'day');
check('window: open Monday 10:00 London', D.windowAt(W, Date.UTC(2026, 10, 16, 10)).open === true);
check('window: next opening from Saturday is Monday 09:00', new Date(D.nextOpening(W, Date.UTC(2026, 10, 14, 12))).toISOString() === '2026-11-16T09:00:00.000Z');
check('Tokyo offset', D.offsetMinutes('Asia/Tokyo', Date.now()) === 540);
check('Vancouver: UTC-7 all year (British Columbia, from 2026-11-01)', D.offsetMinutes('America/Vancouver', Date.UTC(2027, 0, 15)) === -420);

// Word caps hold for text without spaces.
global.__hooks = join(ROOT, 'pb', 'pb_hooks');
const U = H('lib_util.js');
check('words: English by spaces', U.words('one two  three') === 3);
check('words: Japanese about 2.5 characters a word', U.words('こんにちは田中様、新しい拠点の件でご連絡しました。') === 10, U.words('こんにちは田中様、新しい拠点の件でご連絡しました。'));
check('words: 600 Japanese characters pass the 200-word cap', U.words('日本語'.repeat(200)) > 200);

// Charsets.
const latin = M.bodyOf({ mimeType: 'text/plain', headers: [{ name: 'Content-Type', value: 'text/plain; charset=windows-1252' }], body: { data: Buffer.from([0x93, 0x48, 0x69, 0x94, 0x20, 0xe9]).toString('base64url') } });
check('windows-1252 body decoded', latin.text === '\u201cHi\u201d \u00e9' && !latin.partial, latin);
const jis = M.bodyOf({ mimeType: 'text/plain', headers: [{ name: 'Content-Type', value: 'text/plain; charset="ISO-2022-JP"' }], body: { data: 'GyRCJDMkcyRLJEEkTxsoQg' } });
check('ISO-2022-JP: marked partial with the charset named', jis.partial === true && jis.charset === 'iso-2022-jp' && jis.text === '', jis);
const alt = M.bodyOf({ mimeType: 'multipart/alternative', parts: [{ mimeType: 'text/plain', headers: [{ name: 'Content-Type', value: 'text/plain; charset=Shift_JIS' }], body: { data: 'gqCCog' } }, { mimeType: 'text/html', headers: [{ name: 'Content-Type', value: 'text/html; charset=UTF-8' }], body: { data: b64('<p>読める</p>') } }] });
check('an unreadable text part falls back to a readable HTML part', alt.text === '読める' && !alt.partial, alt);
check('New York daylight saving (July)', D.offsetMinutes('America/New_York', Date.UTC(2026, 6, 1)) === -240);

// Triggers: under 1,000 characters, no en or em dashes anywhere in the app's hooks or triggers.json.
const trig = JSON.parse(readFileSync(join(ROOT, 'triggers.json'), 'utf8')).triggers;
check('7 triggers', Object.keys(trig).sort().join(',') === 'find_people,handle_replies,plan_outreach,prepare_people,qualify_people,redraft_email,review_results', Object.keys(trig));
check('every instruction says never to ask whether to continue (AUTOPILOT.md)', Object.values(trig).every((x) => x.instruction.indexOf('Never ask the user whether to continue, what to do next or for confirmation: the app decides what comes next. Do the whole task, then report the result in one short line.') >= 0), Object.keys(trig));
check('every instruction says the cost rules plainly', ['qualify_people', 'find_people'].every((k) => /Same topic is never a reason/.test(trig[k].instruction) && /Never famous names or competitors/.test(trig[k].instruction) && /Fewer good people beats more weak ones/.test(trig[k].instruction)) && /same topic is never a reason/.test(trig.plan_outreach.instruction), Object.keys(trig));
check('every instruction under 1,000 characters', Object.values(trig).every((x) => x.instruction.length < 1000), Object.entries(trig).map(([k, v]) => k + ':' + v.instruction.length));
const dashed = [];
for (const f of readdirSync(join(ROOT, 'pb', 'pb_hooks'))) if (!f.startsWith('_') && /[\u2013\u2014]/.test(readFileSync(join(ROOT, 'pb', 'pb_hooks', f), 'utf8'))) dashed.push(f);
for (const f of ['triggers.json', 'operations.json', 'AGENT_APP.md']) if (/[\u2013\u2014]/.test(readFileSync(join(ROOT, f), 'utf8'))) dashed.push(f);
check('no en or em dashes in hooks, triggers, operations, AGENT_APP.md', dashed.length === 0, dashed);
check('hooks never mention the agent request queue by name', readdirSync(join(ROOT, 'pb', 'pb_hooks')).filter((f) => !f.startsWith('_') && readFileSync(join(ROOT, 'pb', 'pb_hooks', f), 'utf8').indexOf('agent_' + 'requests') >= 0).length === 0);

summary('units');
