/**
 * Attachments (AUTOPILOT.md A4): the multipart message read back by an
 * independent parser (boundaries, base64 round trip, a Japanese file name
 * in RFC 2231), the limits (kind, 10 MB a file, 15 MB an email), the
 * attach_to rules (first, all, answers), uploads from the screens and
 * paths from your AI agent, the mock bridge receiving the raw message, the
 * test send carrying them, and an unreadable file failing the send in
 * plain words with nothing sent.
 *
 *   node reference/tests/backend/attachments.mjs
 */
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { boot, check, summary, openWindow, planned, DAY, PORT } from './harness.mjs';

const t = await boot({ name: 'attachments' });
const { api, mock } = t;
const require = createRequire(import.meta.url);
const M = require(join(t.dir, 'pb', 'pb_hooks', 'lib_mime.js'));
const AT = require(join(t.dir, 'pb', 'pb_hooks', 'lib_attachments.js'));
const { simulate } = await import('file:///' + (t.dir + '/tools/dev/agent_sim.mjs').replace(/\\/g, '/'));
const sim = (o) => simulate({ port: PORT, app: t.dir }, o || {});
const sha = (b) => createHash('sha256').update(b).digest('hex');
let offset = 0;
const advance = async (ms) => {
  offset += ms;
  await t.clock(offset);
};

/** An independent reading of a raw message (Node's Buffer): headers, parts, every line's length. */
function read(raw) {
  const split = raw.indexOf('\r\n\r\n');
  const head = raw.slice(0, split).replace(/\r\n[ \t]/g, ' ');
  const body = raw.slice(split + 4);
  const b = /boundary="([^"]+)"/.exec(head);
  const parts = [];
  if (b) {
    const segs = body.split('--' + b[1]);
    for (const s of segs.slice(1)) {
      if (s.startsWith('--')) break;
      const x = s.replace(/^\r\n/, '');
      const i = x.indexOf('\r\n\r\n');
      const hs = x.slice(0, i).replace(/\r\n[ \t]/g, ' ');
      const data = x.slice(i + 4).replace(/\r\n$/, '');
      const cont = [...hs.matchAll(/filename\*(\d+)\*=([^;\s]+)/g)].sort((p, q) => Number(p[1]) - Number(q[1])).map((m) => m[2]).join('');
      const plain = /filename="([^"]*)"/.exec(hs);
      parts.push({ headers: hs, name: cont ? decodeURIComponent(cont.replace(/^UTF-8''/, '')) : plain ? plain[1] : '', bytes: Buffer.from(data.replace(/\r\n/g, ''), 'base64'), lines: data.split('\r\n') });
    }
  }
  return { head, boundary: b ? b[1] : '', parts, closed: b ? body.trimEnd().endsWith('--' + b[1] + '--') : false, maxLine: Math.max(...raw.split('\r\n').map((l) => l.length)) };
}

try {
  /* ------------------------------------------------ 1. the message, read back (Node) */
  const bin = randomBytes(300001);
  const csv = Buffer.from('name,email\nAiko,aiko@acme.example\n');
  const jp = '提案書 2026年 物流向け 最終版 とても長いファイル名のテスト資料.pdf';
  const raw = M.message({ from_name: 'Maya', from: 'me@outreach.test', to: 'aiko@acme.example', subject: '物流のご提案', text: 'こんにちは\n資料をお送りします。', date_ms: Date.now(), attachments: [{ name: jp, type: 'application/pdf', bytes: Array.from(bin) }, { name: 'list.csv', type: 'text/csv', bytes: Array.from(csv) }, { name: 'deck.pptx', type: AT.TYPES.pptx, bytes: [1, 2, 3] }] });
  const r = read(raw);
  check('multipart/mixed with a quoted boundary, closed at the end', /Content-Type: multipart\/mixed; boundary="=_oo_/.test(r.head) && r.closed, r.head);
  check('the text first: base64 UTF-8 that reads back', r.parts[0].headers.indexOf('text/plain; charset=UTF-8') >= 0 && r.parts[0].bytes.toString('utf8') === 'こんにちは\r\n資料をお送りします。', r.parts[0].bytes.toString('utf8'));
  check('each file as an attachment, base64 round trip exact', r.parts.length === 4 && r.parts[1].bytes.equals(bin) && r.parts[2].bytes.equals(csv) && r.parts[3].bytes.equals(Buffer.from([1, 2, 3])) && r.parts.slice(1).every((p) => /Content-Disposition: attachment;/.test(p.headers) && /Content-Transfer-Encoding: base64/.test(p.headers)), r.parts.map((p) => p.bytes.length));
  check('the Japanese name in RFC 2231 (UTF-8, percent-encoded, continued)', r.parts[1].name === jp && /filename\*0\*=UTF-8''%E6/.test(r.parts[1].headers) && /filename\*1\*=/.test(r.parts[1].headers), r.parts[1].headers.slice(0, 200));
  check('a plain ASCII name stays plain', r.parts[2].name === 'list.csv' && /name="list.csv"/.test(r.parts[2].headers));
  check('no line passes 76 characters; base64 lines are 76', r.maxLine <= 76 && r.parts[1].lines.slice(0, -1).every((l) => l.length === 76), r.maxLine);
  check('the message is ASCII only', /^[\x00-\x7f]*$/.test(raw));
  check('base64url of the message matches Node', M.base64url(raw) === Buffer.from(raw, 'latin1').toString('base64url'));
  const badLengths = [];
  for (const n of [0, 1, 2, 3, 4, 56, 57, 58, 1000]) {
    const x = randomBytes(n);
    const enc = M.encodeLarge(Array.from(x), 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/', true, 76);
    if (enc.replace(/\r\n/g, '') !== x.toString('base64') || enc.split('\r\n').some((l) => l.length > 76) || enc.endsWith('\r\n')) badLengths.push(n);
  }
  check('base64 padding and line breaks right for every length', badLengths.length === 0, badLengths);
  const big = M.message({ from: 'a@b.c', to: 'c@d.e', subject: 's', text: 't', date_ms: 0, attachments: [{ name: 'a.pdf', type: 'application/pdf', bytes: new Uint8Array(19 * 1024 * 1024) }] });
  check('19 MB of files make a message over 25 MB (why an email carries 15 MB at most)', big.length > AT.GMAIL_MAX && AT.MAX_EMAIL * 4 / 3 + 100000 < AT.GMAIL_MAX, big.length);
  const tot = AT.totals([{ size: 5, attach_to: 'first' }, { size: 7, attach_to: 'all' }, { size: 11, attach_to: 'answers' }]);
  check('what each email carries: first = first + all, follow-ups = all, answers = answers + all', tot.first === 12 && tot.followups === 7 && tot.answers === 18, tot);

  /* ------------------------------------------------ 2. adding, the limits */
  await api.op('setup.init', { timezone: 'UTC' });
  await openWindow(api, { review_before_send: false, followups: 1, wait_days: 1, agent: { prepare_auto: true, replies_auto: true } });
  const o = (await api.op('outreach.create', { goal: 'Fieldnote for logistics' })).outreach;
  const ok = (k) => ({ pass: true, reason: 'Passes ' + k, url: 'https://example.com/' + k });
  const qualify = { score: 80, checks: { uses_it: ok('uses_it'), reachable: ok('reachable'), no_conflict: ok('no_conflict'), email_ok: ok('email_ok') } };
  await api.op('people.add', { outreach: o.id, people: [{ name: 'Aiko Tanaka', email: 'aiko@acme.example', company: 'Acme', qualify }] }, { as: 'agent' });
  await planned(api, o.id);

  const cookie = await (async () => {
    const res = await fetch(t.base + '/', { redirect: 'manual' });
    await res.text();
    return res.headers.getSetCookie().map((c) => c.split(';')[0]).filter((c) => c.startsWith('a2app_s_')).join('; ');
  })();
  const upload = async (fields, files) => {
    const fd = new FormData();
    for (const [k, v] of Object.entries(fields)) fd.set(k, v);
    for (const f of files) fd.append('file', new Blob([f.bytes], { type: f.type }), f.name);
    const res = await fetch(t.base + '/api/ops/attachments/add', { method: 'POST', headers: { cookie }, body: fd });
    return { status: res.status, body: await res.json() };
  };
  const pdf = Buffer.concat([Buffer.from('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n1 0 obj << /Type /Catalog >> endobj\n'), randomBytes(200000), Buffer.from('\n%%EOF\n')]);
  const pdfName = 'Fieldnote 提案書.pdf';
  const up = await upload({ outreach: o.id }, [{ name: pdfName, type: 'application/pdf', bytes: pdf }]);
  check('the screens upload a file: first email by default', up.status === 200 && up.body.added.length === 1 && up.body.attachments[0].name === pdfName && up.body.attachments[0].attach_to === 'first' && up.body.attachments[0].size === pdf.length && up.body.attachments[0].type === 'application/pdf', up.body);
  const dir = join(tmpdir(), 'oo_attach_test');
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const file = (name, bytes) => {
    writeFileSync(join(dir, name), bytes);
    return join(dir, name);
  };
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), randomBytes(50000)]);
  const added = await api.op('attachments.add', { outreach: o.id, paths: [file('list.csv', csv), file('chart.png', png)], attach_to: 'all' }, { as: 'agent' });
  check('your AI agent attaches files by path (to all emails)', added.added.length === 2 && added.attachments.filter((a) => a.attach_to === 'all').length === 2, added.attachments);
  const pathsYou = await api.call('attachments.add', { outreach: o.id, paths: [join(dir, 'list.csv')] });
  check('paths are for your AI agent only', pathsYou.status === 403, pathsYou.body);
  const exe = await api.call('attachments.add', { outreach: o.id, paths: [file('tool.exe', Buffer.from('MZ'))] }, { as: 'agent' });
  check('another kind of file is refused in plain words', exe.status === 400 && exe.body.message === 'tool.exe is not a PDF, PNG, JPG, DOCX, XLSX, PPTX, CSV or TXT file.', exe.body);
  const fake = await api.call('attachments.add', { outreach: o.id, paths: [file('fake.pdf', Buffer.from('just text, not a pdf'))] }, { as: 'agent' });
  check('a file whose content is not its kind is refused', fake.status === 400 && /content does not match/.test(fake.body.message), fake.body);
  const huge = await api.call('attachments.add', { outreach: o.id, paths: [file('huge.txt', Buffer.alloc(10 * 1024 * 1024 + 10, 97))] }, { as: 'agent' });
  check('over 10 MB is refused: 10 MB per file', huge.status === 400 && /10 MB per file at most/.test(huge.body.message), huge.body);
  const list0 = await api.op('attachments.list', { outreach: o.id });
  const nine = await api.op('attachments.add', { outreach: o.id, paths: [file('nine.txt', Buffer.alloc(9 * 1024 * 1024, 98))], attach_to: 'first' }, { as: 'agent' });
  const nineId = nine.added[0];
  const seven = await api.call('attachments.add', { outreach: o.id, paths: [file('seven.txt', Buffer.alloc(7 * 1024 * 1024, 99))], attach_to: 'all' }, { as: 'agent' });
  check('15 MB per email: the first email would carry too much', seven.status === 400 && /^Then the first email would carry 16\.\d MB of attachments: 15 MB per email at most/.test(seven.body.message), seven.body);
  await api.op('attachments.update', { attachment: nineId, attach_to: 'answers' });
  const seven2 = await api.call('attachments.add', { outreach: o.id, paths: [join(dir, 'seven.txt')], attach_to: 'all' }, { as: 'agent' });
  check('then each answer would carry too much', seven2.status === 400 && /^Then each answer would carry 16\.\d MB/.test(seven2.body.message), seven2.body);
  const pdfId = list0.attachments.find((a) => a.name === pdfName).id;
  const rmAgent = await api.call('attachments.remove', { attachment: pdfId, confirm: true }, { as: 'agent' });
  check('a file the user uploaded is theirs to remove (your AI agent removes only its own)', rmAgent.status === 403, rmAgent.body);
  await api.op('attachments.remove', { attachment: nineId });
  const answersFile = Buffer.from('Prices on request.\n価格はお問い合わせください。\n');
  await api.op('attachments.add', { outreach: o.id, paths: [file('Pricing 価格表.txt', answersFile)], attach_to: 'answers' }, { as: 'agent' });
  const list = await api.op('attachments.list', { outreach: o.id });
  check('the list: four files, what each email carries, the limits', list.attachments.length === 4 && list.totals.first === pdf.length + csv.length + png.length && list.totals.followups === csv.length + png.length && list.totals.answers === csv.length + png.length + answersFile.length && list.limits.email_bytes === 15 * 1024 * 1024 && list.limits.types.join(',') === 'pdf,png,jpg,docx,xlsx,pptx,csv,txt', list);
  const feed = (await api.op('activity.list', { outreach: o.id })).activity.map((a) => a.text);
  check('the feed says what was attached', feed.some((x) => x === 'Your AI agent attached list.csv to the emails of ' + o.name) && feed.some((x) => x === 'Removed the attachment nine.txt from ' + o.name), feed);

  /* ------------------------------------------------ 3. sending carries them */
  await api.op('outreach.start', { outreach: o.id });
  await sim({});
  const sent0 = await t.run('send_due');
  check('the first email is sent', sent0.result && sent0.result.sent, sent0);
  const s1 = (await mock.sent()).slice(-1)[0];
  const names = (x) => x.attachments.map((a) => a.name).sort().join(' | ');
  check('the first email carries first and all: the PDF, the CSV and the PNG', names(s1) === [pdfName, 'chart.png', 'list.csv'].sort().join(' | '), s1.attachments);
  const byName = (x, n) => x.attachments.find((a) => a.name === n);
  check('the mock read the same bytes (sha256) and the kinds', byName(s1, pdfName).sha256 === sha(pdf) && byName(s1, 'chart.png').sha256 === sha(png) && byName(s1, 'list.csv').sha256 === sha(csv) && byName(s1, pdfName).type === 'application/pdf' && byName(s1, 'chart.png').disposition === 'attachment', s1.attachments);
  check('the body is still the text part', s1.body.indexOf('Hi') >= 0 && s1.raw_bytes > pdf.length, s1.raw_bytes);
  const email0 = (await api.op('people.get', { person: 'aiko@acme.example' })).emails.find((e) => e.step === 0);
  const test = await api.op('emails.send-test', { email: email0.id });
  const st = (await mock.sent()).slice(-1)[0];
  check('the test send carries them too', /^\[Test\]/.test(st.subject) && names(st) === names(s1) && test.attachments.length === 3, [st.subject, st.attachments]);
  await advance(3 * DAY);
  const sent1 = await t.run('send_due');
  const f1 = (await mock.sent()).slice(-1)[0];
  check('the follow-up carries only the all ones: the CSV and the PNG', sent1.result && sent1.result.step === 1 && names(f1) === ['chart.png', 'list.csv'].join(' | '), [sent1.result, f1.attachments]);

  // A reply: the answer carries the answers ones and the all ones.
  await mock.inbox({ thread_id: s1.threadId, from: 'aiko@acme.example', from_name: 'Aiko Tanaka', kind: 'human', body: 'What does it cost? #label=question', hours_ago: -(offset / 3600000) - 0.1 });
  await t.run('sweep');
  await sim({});
  const ans = (await api.op('emails.list', { status: 'review' })).cards.find((c) => c.type === 'answer');
  await api.op('emails.approve', { email: ans.email.id });
  await advance(2 * 60000);
  const sa = await t.run('send_due');
  const a1 = (await mock.sent()).slice(-1)[0];
  check('the answer carries answers and all: the price list, the CSV and the PNG', sa.result && sa.result.kind === 'answer' && names(a1) === ['Pricing 価格表.txt', 'chart.png', 'list.csv'].sort().join(' | '), a1.attachments);

  /* ------------------------------------------------ 4. an unreadable file: nothing sent */
  await api.op('people.add', { outreach: o.id, people: [{ name: 'Bo Chen', email: 'bo@cargo.example', company: 'Cargo', qualify }] }, { as: 'agent' });
  await new Promise((res) => setTimeout(res, 10700));
  await t.run('agent');
  await sim({});
  const storage = join(t.dir, 'pb', 'pb_data', 'storage');
  const db = t.sql();
  const pdfRow = db.prepare("SELECT a.id AS id, c.id AS cid FROM attachments a JOIN _collections c ON c.name = 'attachments' WHERE a.name = ?").get(pdfName);
  db.close();
  const pdfDir = join(storage, pdfRow.cid, pdfRow.id);
  for (const f of readdirSync(pdfDir)) rmSync(join(pdfDir, f), { recursive: true, force: true });
  const before = (await mock.sent()).length;
  await advance(2 * 60000);
  const sb = await t.run('send_due');
  const bo = (await api.op('people.get', { person: 'bo@cargo.example' })).emails.find((e) => e.step === 0);
  check('the email fails in plain words', sb.result && sb.result.failed === bo.id && bo.status === 'failed' && bo.error === 'The attachment ' + pdfName + ' could not be read: remove it and add it again.', [sb.result, bo.status, bo.error]);
  check('nothing reached Gmail (never half sent)', (await mock.sent()).length === before);
} catch (err) {
  check('no exception', false, String(err.stack || err));
} finally {
  t.stop();
}
summary('attachments');
