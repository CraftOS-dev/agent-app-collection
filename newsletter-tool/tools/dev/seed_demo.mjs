#!/usr/bin/env node
/**
 * Demo data for a scratch copy (never a real install): "The Field Notes", a
 * newsletter by Mira Chen about growing food on balconies, windowsills and
 * rooftops.
 *
 *   node tools/dev/seed_demo.mjs <base url> <app dir>
 *
 * The story, in the order it happened: about fourteen weeks ago Mira set up
 * sending and imported her old list (about 130 people) from Substack, wrote
 * the welcome email and put the signup form on her website. Since then the
 * form brought in most new readers, a balcony workshop and a seed swap
 * brought a few dozen more, and nine issues went out. A few people left
 * through an issue's unsubscribe link and one address stopped existing.
 *
 * The story is played in that order through the app's own operations and its
 * public pages (the signup form, the open pixel, tracked links, unsubscribe
 * links), so each issue reaches exactly the people who were subscribed when
 * it went out, welcome emails really go out, and every unsubscribe is
 * credited to the email it came from. Mail goes to a catcher this script runs
 * itself (nothing leaves the computer; the catcher refuses one address so it
 * bounces for real).
 *
 * Then the history is moved to the times the story gives, with direct writes
 * to the copy's database, and every counter is recounted from the sends and
 * events tables. That is why this must only ever run on a scratch copy.
 */
import net from 'node:net';
import zlib from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';

const [base, appDir] = process.argv.slice(2);
if (!base || !appDir) {
  console.error('usage: seed_demo.mjs <base url> <app dir>');
  process.exit(2);
}
const started = Date.now();
const UI = { Origin: base, 'Sec-Fetch-Site': 'same-origin' };
const JSON_UI = { ...UI, 'content-type': 'application/json' };
const get = async (op, q = {}) => {
  const r = await fetch(`${base}/api/ops/${op}?` + new URLSearchParams(q), { headers: JSON_UI });
  const j = await r.json();
  if (r.status !== 200) throw new Error(op + ' ' + r.status + ' ' + JSON.stringify(j));
  return j;
};
const post = async (op, b = {}) => {
  const r = await fetch(`${base}/api/ops/${op}`, { method: 'POST', headers: JSON_UI, body: JSON.stringify(b) });
  const j = await r.json();
  if (r.status !== 200) throw new Error(op + ' ' + r.status + ' ' + JSON.stringify(j));
  return j;
};
/** A public page, the way a reader's browser or mail app reaches it. */
const postForm = async (path, fields, headers) => {
  const r = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', ...headers }, body: new URLSearchParams(fields).toString(), redirect: 'manual' });
  return { status: r.status, text: await r.text() };
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(`[${Math.round((Date.now() - started) / 1000)}s]`, ...a);

let seed = 11;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const pick = (a) => a[Math.floor(rnd() * a.length)];
const between = (a, b) => a + rnd() * (b - a);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/** Run fn over items, n at a time. */
async function pool(items, n, fn) {
  let i = 0;
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (i < items.length) {
        const k = i++;
        await fn(items[k], k);
      }
    }),
  );
}

/* ------------------------------------------------------------ the mail catcher */

/** Accepts everything and keeps nothing, except addresses in `reject`, which bounce. */
const reject = new Set();
const sink = net.createServer((sock) => {
  let buf = '';
  let data = false;
  sock.write('220 demo ESMTP\r\n');
  sock.on('data', (c) => {
    buf += c.toString('latin1');
    for (;;) {
      if (data) {
        const end = buf.indexOf('\r\n.\r\n');
        if (end < 0) return;
        buf = buf.slice(end + 5);
        data = false;
        sock.write('250 ok\r\n');
        continue;
      }
      const i = buf.indexOf('\r\n');
      if (i < 0) return;
      const raw = buf.slice(0, i);
      const line = raw.toUpperCase();
      buf = buf.slice(i + 2);
      if (line.startsWith('EHLO') || line.startsWith('HELO')) sock.write('250-demo\r\n250 AUTH PLAIN LOGIN\r\n');
      else if (line.startsWith('AUTH')) sock.write('235 ok\r\n');
      else if (line.startsWith('RCPT TO')) {
        const m = /<([^>]*)>/.exec(raw);
        if (m && reject.has(m[1].toLowerCase())) sock.write('550 5.1.1 The email account that you tried to reach does not exist.\r\n');
        else sock.write('250 ok\r\n');
      } else if (line === 'DATA') {
        data = true;
        sock.write('354 go\r\n');
      } else if (line === 'QUIT') {
        sock.end('221 bye\r\n');
        return;
      } else sock.write('250 ok\r\n');
    }
  });
  sock.on('error', () => {});
});
await new Promise((r) => sink.listen(0, '127.0.0.1', r));
const sinkPort = sink.address().port;

/* --------------------------------------------------------------- pictures */

/** A PNG from RGB bytes (Paeth-filtered rows, deflated). */
function png(w, h, rgb) {
  const stride = w * 3;
  const raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++) {
    const o = y * (stride + 1);
    raw[o] = 4;
    for (let i = 0; i < stride; i++) {
      const x = rgb[y * stride + i];
      const a = i >= 3 ? rgb[y * stride + i - 3] : 0;
      const b = y > 0 ? rgb[(y - 1) * stride + i] : 0;
      const c = i >= 3 && y > 0 ? rgb[(y - 1) * stride + i - 3] : 0;
      const p = a + b - c;
      const pa = Math.abs(p - a);
      const pb = Math.abs(p - b);
      const pc = Math.abs(p - c);
      raw[o + 1 + i] = (x - (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255;
    }
  }
  const chunk = (type, body) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(body.length);
    const td = Buffer.concat([Buffer.from(type, 'latin1'), body]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(zlib.crc32(td) >>> 0);
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

/* Shapes as signed distances (negative inside), painted in order with soft edges. */
const circle = (cx, cy, r, col, o = {}) => ({ box: [cx - r - 2, cy - r - 2, cx + r + 2, cy + r + 2], d: (x, y) => Math.hypot(x - cx, y - cy) - r, col, ...o });
const ellipse = (cx, cy, rx, ry, rot, col, o = {}) => {
  const c = Math.cos(-rot);
  const s = Math.sin(-rot);
  const m = Math.max(rx, ry) + 2;
  return { box: [cx - m, cy - m, cx + m, cy + m], d: (x, y) => { const px = (x - cx) * c - (y - cy) * s; const py = (x - cx) * s + (y - cy) * c; return (Math.hypot(px / rx, py / ry) - 1) * Math.min(rx, ry); }, col, ...o };
};
const rrect = (x0, y0, x1, y1, rad, col, o = {}) => {
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const hx = (x1 - x0) / 2;
  const hy = (y1 - y0) / 2;
  return { box: [x0 - 2, y0 - 2, x1 + 2, y1 + 2], d: (x, y) => { const qx = Math.abs(x - cx) - hx + rad; const qy = Math.abs(y - cy) - hy + rad; return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - rad; }, col, ...o };
};
/** A pot: wider at the top (y0) than at the bottom (y1). */
const pot = (cx, y0, y1, wTop, wBot, col, o = {}) => ({ box: [cx - wTop / 2 - 2, y0 - 2, cx + wTop / 2 + 2, y1 + 2], d: (x, y) => Math.max(Math.abs(x - cx) - (wTop / 2 + ((wBot - wTop) / 2) * clamp((y - y0) / (y1 - y0), 0, 1)), y0 - y, y - y1), col, ...o });
const vgrad = (y0, y1, a, b) => (x, y) => { const t = clamp((y - y0) / (y1 - y0), 0, 1); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; };
const shadow = (cx, cy, rx, ry) => ellipse(cx, cy, rx, ry, 0, [30, 26, 20], { a: 0.22, soft: 14 });

function paint(w, h, bg, shapes) {
  const px = new Uint8ClampedArray(w * h * 3);
  for (let y = 0; y < h; y++) {
    const live = shapes.filter((s) => y >= s.box[1] - (s.soft || 1) && y <= s.box[3] + (s.soft || 1));
    for (let x = 0; x < w; x++) {
      let [r, g, b] = bg(x, y);
      for (const s of live) {
        const soft = s.soft || 1;
        if (x < s.box[0] - soft || x > s.box[2] + soft) continue;
        const d = s.d(x + 0.5, y + 0.5);
        if (d >= soft / 2) continue;
        const cov = clamp(0.5 - d / soft, 0, 1) * (s.a === undefined ? 1 : s.a);
        if (cov <= 0) continue;
        const c = typeof s.col === 'function' ? s.col(x, y) : s.col;
        r += (c[0] - r) * cov;
        g += (c[1] - g) * cov;
        b += (c[2] - b) * cov;
      }
      const k = (y * w + x) * 3;
      px[k] = r;
      px[k + 1] = g;
      px[k + 2] = b;
    }
  }
  return png(w, h, px);
}

const W = 800;
const H = 450;
const GREENS = [[58, 110, 52], [76, 132, 60], [94, 150, 70], [46, 92, 44], [110, 160, 80]];
function leaves(cx, cy, sx, sy, n, size, colors, shapes) {
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2;
    const r = Math.sqrt(rnd());
    shapes.push(ellipse(cx + Math.cos(a) * sx * r, cy + Math.sin(a) * sy * r, size * between(0.8, 1.3), size * between(0.35, 0.5), rnd() * Math.PI, pick(colors)));
  }
}

const PICTURES = {
  tomatoes: () => {
    const s = [rrect(560, 0, 800, 300, 0, [226, 214, 196])];
    s.push(rrect(0, 238, 800, 250, 3, [58, 64, 66]));
    for (let x = 14; x < W; x += 38) s.push(rrect(x, 250, x + 6, 400, 1, [70, 76, 78]));
    s.push(rrect(0, 400, 800, 450, 0, vgrad(400, 450, [168, 158, 146], [140, 130, 120])));
    s.push(shadow(400, 414, 140, 14));
    s.push(rrect(396, 46, 404, 300, 3, [140, 110, 70]));
    leaves(400, 175, 175, 125, 90, 30, GREENS, s);
    for (let t = 0; t < 4; t++) {
      const cx = between(300, 500);
      const cy = between(110, 250);
      for (let i = 0; i < 6; i++) {
        const x = cx + between(-26, 26);
        const y = cy + between(-18, 22);
        const r = between(10, 14);
        s.push(circle(x, y, r, pick([[236, 120, 36], [244, 146, 40], [226, 92, 38]])));
        s.push(circle(x - r * 0.35, y - r * 0.35, r * 0.28, [255, 226, 190], { a: 0.55, soft: 3 }));
      }
    }
    s.push(pot(400, 306, 410, 250, 190, vgrad(306, 410, [204, 112, 70], [170, 90, 56])));
    s.push(rrect(268, 294, 532, 320, 6, [210, 120, 78]));
    return paint(W, H, vgrad(0, 400, [205, 222, 236], [240, 233, 219]), s);
  },
  compost: () => {
    const s = [rrect(0, 360, 800, 450, 0, vgrad(360, 450, [160, 150, 136], [134, 124, 112]))];
    s.push(shadow(275, 398, 150, 12), shadow(560, 396, 92, 10));
    const trays = [[150, 108, 70], [138, 98, 62], [126, 88, 56]];
    trays.forEach((c, i) => {
      s.push(rrect(150, 150 + i * 82, 400, 228 + i * 82, 8, c));
      for (let k = 1; k < 4; k++) s.push(rrect(160, 150 + i * 82 + k * 19, 390, 151 + i * 82 + k * 19, 1, [90, 62, 40], { a: 0.25 }));
    });
    s.push(rrect(138, 128, 412, 152, 6, [104, 74, 48]));
    s.push(rrect(398, 368, 424, 380, 3, [72, 72, 72]));
    s.push(pot(560, 206, 392, 154, 132, vgrad(206, 392, [116, 140, 106], [92, 114, 86])));
    s.push(rrect(476, 190, 644, 210, 7, [84, 104, 78]));
    s.push(rrect(520, 260, 600, 310, 4, [240, 236, 226]));
    for (let i = 0; i < 3; i++) s.push(rrect(530, 272 + i * 11, 590 - i * 14, 276 + i * 11, 2, [150, 150, 140]));
    leaves(720, 40, 90, 60, 40, 24, GREENS, s);
    return paint(W, H, vgrad(0, 360, [234, 228, 216], [220, 212, 198]), s);
  },
  watering: () => {
    const s = [rrect(0, 390, 800, 450, 0, vgrad(390, 450, [176, 166, 154], [150, 140, 130]))];
    s.push(shadow(400, 396, 310, 14));
    [[190, [150, 200, 100]], [300, [120, 180, 80]], [410, [150, 72, 84]], [520, [170, 214, 120]], [620, [120, 180, 80]]].forEach(([x, c]) => {
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        s.push(ellipse(x + Math.cos(a) * 26, 232 + Math.sin(a) * 18, 34, 15, a, i % 2 ? c : [c[0] * 0.85, c[1] * 0.85, c[2] * 0.85]));
      }
      s.push(circle(x, 230, 16, [Math.min(255, c[0] + 30), Math.min(255, c[1] + 30), Math.min(255, c[2] + 30)]));
    });
    s.push(rrect(106, 250, 694, 392, 12, vgrad(250, 392, [238, 238, 234], [214, 214, 208])));
    s.push(rrect(106, 250, 694, 262, 6, [196, 196, 190]));
    s.push(rrect(650, 206, 668, 282, 5, [96, 156, 206]));
    s.push(circle(659, 226, 6, [250, 250, 250]));
    return paint(W, H, vgrad(0, 390, [222, 233, 226], [242, 241, 233]), s);
  },
  herbs: () => {
    const s = [rrect(166, 26, 634, 334, 4, [247, 247, 245])];
    s.push(rrect(184, 44, 616, 316, 2, vgrad(44, 316, [186, 204, 214], [216, 226, 230])));
    s.push(rrect(394, 44, 406, 316, 1, [247, 247, 245]), rrect(184, 174, 616, 184, 1, [247, 247, 245]));
    s.push(shadow(400, 356, 270, 10));
    s.push(rrect(136, 332, 664, 352, 3, [250, 250, 248]));
    leaves(262, 222, 62, 50, 34, 20, [[70, 140, 70], [90, 160, 80], [60, 120, 60]], s);
    for (let i = 0; i < 70; i++) s.push(circle(400 + between(-52, 52), 216 + between(-46, 40), between(5, 8), pick([[40, 96, 44], [52, 112, 52], [34, 84, 40]])));
    for (let i = 0; i < 26; i++) s.push(ellipse(540 + between(-34, 34), 214 + between(-12, 22), 3, between(40, 62), between(-0.25, 0.25), pick([[72, 142, 62], [60, 128, 54]])));
    s.push(circle(522, 160, 8, [176, 124, 206]), circle(556, 150, 7, [176, 124, 206]));
    s.push(pot(262, 268, 332, 100, 78, vgrad(268, 332, [204, 112, 70], [176, 92, 58])));
    s.push(pot(400, 268, 332, 100, 80, [242, 240, 236]));
    s.push(pot(540, 268, 332, 100, 78, [128, 150, 120]));
    return paint(W, H, vgrad(0, 450, [230, 226, 218], [216, 210, 200]), s);
  },
  peppers: () => {
    const s = [rrect(180, 18, 620, 36, 6, [64, 62, 70]), rrect(194, 30, 606, 38, 3, [255, 196, 240])];
    s.push(rrect(118, 330, 682, 424, 10, [30, 30, 32]));
    for (let i = 0; i < 6; i++) {
      const x = 170 + i * 92;
      s.push(rrect(x - 36, 330, x + 36, 352, 4, [52, 44, 40]));
      const tall = between(70, 130);
      s.push(rrect(x - 2, 330 - tall, x + 2, 334, 2, [120, 170, 92]));
      const big = between(16, 28);
      s.push(ellipse(x - big * 0.9, 330 - tall, big, big * 0.45, -0.45, [104, 176, 84]), ellipse(x + big * 0.9, 330 - tall, big, big * 0.45, 0.45, [118, 190, 96]));
      if (tall > 100) s.push(ellipse(x - 14, 330 - tall * 0.6, 16, 7, -0.6, [96, 160, 78]), ellipse(x + 14, 330 - tall * 0.6, 16, 7, 0.6, [108, 172, 86]));
    }
    const bg = (x, y) => {
      const t = clamp(y / H, 0, 1);
      const glow = Math.exp(-Math.hypot((x - 400) * 0.7, y + 20) / 230) * 0.7;
      return [36 - 10 * t + (210 - 36) * glow, 32 - 8 * t + (130 - 32) * glow, 46 - 12 * t + (220 - 46) * glow];
    };
    return paint(W, H, bg, s);
  },
};

/* ------------------------------------------------------------------ the clock */

const MIN = 60000;
const HOUR = 3600000;
const DAY = 86400000;
const NOW = Date.now();
const dayStart = (t) => Math.floor(t / DAY) * DAY;
const pbt = (ms) => new Date(ms).toISOString().replace('T', ' ');

/* ------------------------------------------------------------------ the issues */

const LINK = (path) => 'https://fieldnotes.example' + path;
const a = (path, text) => `<a href="${LINK(path)}">${text}</a>`;
const H1 = (text) => ({ type: 'heading', text, level: 1 });
const H2 = (text) => ({ type: 'heading', text, level: 2 });
const H3 = (text) => ({ type: 'heading', text, level: 3 });
const P = (html) => ({ type: 'text', html });
const LIST = (items, ordered = false) => ({ type: 'list', items, ordered });
const BTN = (label, path, align = 'left') => ({ type: 'button', label, url: LINK(path), align });
const QUOTE = (html, cite) => ({ type: 'quote', html, cite });
const IMG = (asset, alt, caption) => ({ type: 'image', asset, alt, caption, width: 'full', align: 'center' });
const SIGN = P('Until next week,<br>Mira');

const ISSUES = [
  {
    weeks: 12,
    tpl: 'Classic issue',
    open: 0.52,
    click: 0.07,
    subject: 'Tomatoes on a balcony: what worked',
    preheader: 'Three plants, one windy railing, and the variety I would grow again',
    blocks: (img) => [
      H1('Tomatoes on a balcony: what worked'),
      P('Hi {first_name|there},<br><br>I grew three tomato plants on a two-metre balcony this year, four floors up and facing south-west. One sulked, one split every fruit, and one gave me more cherry tomatoes than I could eat. Here is what made the difference.'),
      IMG(img.tomatoes, 'A cherry tomato plant heavy with orange fruit, in a terracotta tub and tied to a cane by a balcony railing', 'The Sungold in the big tub out-cropped the other two plants together.'),
      H2('Pot size beat everything else'),
      P('The plant in a 40-litre tub gave twice as much as the two in 20-litre pots. Bigger pots dry out more slowly, and on a windy balcony that matters more than feed or variety. If you change one thing next time, go up a pot size.'),
      LIST([
        '<b>Water deeply, less often.</b> A full can every second morning beat a splash every evening.',
        '<b>Pinch out side shoots</b> on tall varieties, so the wind has less to grab.',
        `<b>Feed once the first flowers set fruit</b>, with tomato feed at half strength. ${a('/guides/feeding-containers', 'My feeding chart')}`,
      ]),
      BTN('Read my full tomato notes', '/posts/balcony-tomatoes'),
      SIGN,
    ],
  },
  {
    weeks: 11,
    tpl: 'Link roundup',
    open: 0.49,
    click: 0.1,
    subject: 'Five seed catalogues worth your time',
    preheader: 'Small seed houses that tell you how big a plant gets',
    blocks: () => [
      H1('Five seed catalogues worth your time'),
      P('Every catalogue makes me want to grow forty things I have no room for. These five are the ones I actually order from, because they say how big a plant gets and whether it is happy in a pot.'),
      LIST([
        `<b>${a('/links/small-plot-seed-co', 'Small Plot Seed Co.')}</b>: every packet lists the pot size the plant needs. Rare, and very welcome.`,
        `<b>${a('/links/northside-heirlooms', 'Northside Heirlooms')}</b>: old tomato and bean varieties, with notes from people who grow them on rooftops.`,
        `<b>${a('/links/windowbox-seeds', 'Windowbox Seeds')}</b>: packets of twenty seeds instead of two hundred, at small prices. Perfect when you have room for four plants.`,
        `<b>${a('/links/the-herb-house', 'The Herb House')}</b>: the best range of basil, coriander and chervil I know, including slow-bolting kinds.`,
        `<b>${a('/links/city-seed-library', 'The city seed library')}</b>: free seed, borrowed and paid back with seed you save. Worth a visit even if you only take one packet.`,
      ]),
      QUOTE('The best variety is the one that fits the space you actually have.', 'Jonah, a reader in Seattle'),
      P('Found a catalogue I should know about? Reply and send it my way.<br><br>Mira'),
    ],
  },
  {
    weeks: 10,
    tpl: 'Personal letter',
    open: 0.55,
    click: 0.03,
    subject: 'Why my basil keeps bolting',
    preheader: 'It was not the heat. It was the pot, the picking and me.',
    blocks: () => [
      P('Hi {first_name|there},'),
      P('My basil flowered again last week, barely a month after I sowed it. For years I blamed the heat, but this time I kept notes, and the pattern was plain: basil runs to flower when it is stressed, and I was stressing it.'),
      P(`Three things changed when I fixed it. I moved it from a 10 cm pot to a 20 cm one, so the roots stopped drying out by noon. I started picking from the top every few days, just above a pair of leaves, so the plant branches instead of reaching for flowers. And I stopped sowing one big batch: a pinch of seed every three weeks means there is always a young plant coming on. ${a('/guides/basil-in-pots', 'My basil notes are here')} if you want the details.`),
      P('What are you growing that keeps running to seed? Reply and tell me. I read every answer, and the best ones end up in a future letter.'),
      P('Talk soon,<br>Mira'),
    ],
  },
  {
    weeks: 8,
    tpl: 'Classic issue',
    open: 0.5,
    click: 0.08,
    subject: 'Composting in 1 square metre',
    preheader: 'A worm bin, a bokashi bucket, and what each one is good for',
    blocks: (img) => [
      H1('Composting in 1 square metre'),
      P('Hi {first_name|there},<br><br>You do not need a garden to make compost. For two years every kitchen scrap in our flat has gone into one worm bin and one bokashi bucket, both on a balcony barely wider than a door.'),
      IMG(img.compost, 'A stacked wooden worm bin next to a sage-green bokashi bucket on a balcony floor', 'Worm bin on the left, bokashi on the right. Neither of them smells.'),
      H2('A worm bin for the steady trickle'),
      P('Worms turn peelings, coffee grounds and torn cardboard into the richest compost I have used. Keep the bin out of full sun, feed it little and often, and add a handful of shredded paper with every load of scraps.'),
      BTN('How to start a worm bin', '/guides/worm-bin'),
      P(`<b>Bokashi for everything else.</b> It ferments what worms cannot handle, like cooked food and citrus. After two weeks, dig it into a big pot of old compost and it is gone within a month. ${a('/guides/bokashi', 'My bokashi routine')}`),
      SIGN,
    ],
  },
  {
    weeks: 7,
    tpl: 'Event invitation',
    open: 0.47,
    click: 0.12,
    subject: 'Join the seed swap',
    preheader: 'Saturday, 10 am to 1 pm · Elm Row Community Hall',
    blocks: () => [
      H1('You’re invited'),
      P('<b>The Field Notes seed swap</b><br>Saturday the week after next, 10 am to 1 pm<br>Elm Row Community Hall, 41 Elm Row, Portland'),
      P('Bring the seeds you saved, the half-used packets in your drawer, or nothing at all. Every table is free to take from, and there will be people on hand who know which tomatoes do well in a pot.'),
      H3('What to expect'),
      LIST(['A short talk on saving seed from tomatoes, peppers and beans', 'Swap tables sorted by plant, with envelopes and pens', 'Tea, coffee and something baked by the neighbours']),
      BTN('Save my seat', '/events/seed-swap', 'center'),
      P('There is room for about 80 people. Reply if you have a question, or if you would like to help set up.'),
    ],
  },
  {
    weeks: 5,
    tpl: 'Classic issue',
    open: 0.51,
    click: 0.08,
    bounce: true,
    subject: 'Water less, grow more',
    preheader: 'Self-watering pots, mulch and the finger test',
    blocks: (img) => [
      H1('Water less, grow more'),
      P('Hi {first_name|there},<br><br>Most of the plants I have lost on the balcony did not die of thirst. They drowned, or swung between soaked and bone dry. This week: three habits that halved my watering and made the plants happier.'),
      IMG(img.watering, 'A self-watering trough of lettuces with a water-level gauge at one end', 'A self-watering trough: fill it twice a week, not twice a day.'),
      H2('Do the finger test first'),
      P('Push a finger into the compost up to the second knuckle. If it is damp, wait. It takes two seconds and it is the most reliable watering schedule there is.'),
      LIST([
        '<b>Mulch the top of every pot</b> with bark, gravel or pebbles. It halves the water lost to the air.',
        `<b>Try a self-watering pot</b> for thirsty crops like tomatoes and cucumbers. ${a('/guides/self-watering-pots', 'How to make one from two buckets')}`,
        '<b>Group pots together</b> so they shade each other’s sides.',
      ]),
      BTN('Read the full watering guide', '/guides/watering-containers'),
      SIGN,
    ],
  },
  {
    weeks: 4,
    tpl: 'Link roundup',
    open: 0.46,
    click: 0.09,
    subject: 'This week’s best reads',
    preheader: 'Peat-free compost tested, a phone light meter and an orchard on a fire escape',
    blocks: () => [
      H1('This week’s best reads'),
      P('Five things I read this week and kept thinking about, from a side-by-side test of peat-free composts to an orchard on a fire escape.'),
      LIST([
        `<b>${a('/links/peat-free-trial', 'Peat-free compost, tested side by side')}</b>: a year-long trial of eight bags. Two did as well as peat; one grew almost nothing.`,
        `<b>${a('/links/phone-light-meter', 'Measuring light with your phone')}</b>: a free light-meter app is close enough to tell a bright windowsill from a dim one.`,
        `<b>${a('/links/fire-escape-orchard', 'An orchard on a fire escape')}</b>: four dwarf fruit trees in tubs, and the pruning that keeps them small.`,
        `<b>${a('/links/hand-pollination', 'Hand-pollinating indoors')}</b>: a soft brush and two minutes a day for peppers and tomatoes with no bees around.`,
        `<b>${a('/links/reusing-compost', 'Reusing last year’s compost')}</b>: sieve it, feed it, and mix in a third of fresh. Cheaper, and kinder to peat bogs.`,
      ]),
      QUOTE('Gardening in a small space is mostly the art of choosing what to leave out.', 'Priya, a reader in Oakland'),
      P('Found something good? Reply and send it my way.<br><br>Mira'),
    ],
  },
  {
    weeks: 2,
    tpl: 'Classic issue',
    open: 0.53,
    click: 0.08,
    subject: 'Herbs that survive a shady window',
    preheader: 'Mint, parsley, chives and three more for a north-facing sill',
    blocks: (img) => [
      H1('Herbs that survive a shady window'),
      P('Hi {first_name|there},<br><br>Not every window gets sun. My kitchen window faces north and sees about three hours of bright light on a good day. After a lot of trial and some sad, leggy basil, these are the herbs that actually grow there.'),
      IMG(img.herbs, 'Pots of mint, parsley and flowering chives on a white windowsill in front of a north-facing window', 'The north window: mint, parsley and chives, all doing fine.'),
      H2('The reliable six'),
      LIST([
        '<b>Mint</b>: grows almost anywhere. Keep it in a pot of its own.',
        '<b>Parsley</b>: flat-leaf copes with low light better than curly.',
        '<b>Chives</b>: cut them back to 5 cm and they regrow in two weeks.',
        '<b>Chervil</b>: actually prefers shade, and bolts in full sun.',
        '<b>Lemon balm</b>: tough, and it smells wonderful when you brush past it.',
        '<b>Coriander</b>: grows slowly in shade, which keeps it from flowering.',
      ]),
      BTN('See the full shade herb list', '/guides/shade-herbs'),
      P(`<b>One tip:</b> give the pots a quarter turn every few days so they do not lean towards the glass. ${a('/posts/north-window', 'More about my north window')}`),
      SIGN,
    ],
  },
  {
    weeks: 1,
    tpl: 'Monthly digest',
    open: 0.5,
    click: 0.07,
    subject: 'The month in review',
    preheader: 'The seed swap, your shade herb tips, and what is coming up',
    blocks: () => [
      H1('The month in review'),
      P('Hi {first_name|there}, here is what happened on the balcony and in my inbox this month.'),
      {
        type: 'columns',
        left: { heading: 'The seed swap', html: 'Eighty of you came, and the tomato table was empty by noon. Thank you to everyone who brought saved seed.', button_label: 'See the photos', button_url: LINK('/posts/seed-swap-photos') },
        right: { heading: 'Your shade herb tips', html: 'More than forty replies to the shady window letter. The favourite surprise: Vietnamese coriander.', button_label: 'Read the replies', button_url: LINK('/posts/shade-herb-replies') },
      },
      { type: 'divider', style: 'line' },
      H2('Coming up'),
      LIST(['<b>Next week</b>: what to sow over the coming month, with a printable calendar', '<b>In two weeks</b>: peppers indoors, from seed to the first fruit', '<b>After that</b>: how to save seed from your own tomatoes']),
      P('See you next month,<br>Mira'),
    ],
  },
];

const WELCOME = {
  subject: 'Welcome to The Field Notes',
  preheader: 'Here is what to expect.',
  blocks: [
    H1('Welcome, {first_name|friend}!'),
    P('Thanks for subscribing to {newsletter}. I write about growing food in small city spaces: balconies, windowsills, rooftops and the odd fire escape.'),
    H3('What to expect'),
    LIST(['<b>One letter most weeks</b>, short enough to read with your morning coffee.', '<b>Practical notes from my own balcony</b>: what worked, what did not, and why.', '<b>Seed swaps and workshops</b>, announced here first.']),
    BTN('Start with the beginner’s guide', '/guides/start-here'),
    P('Reply to this email and tell me what you would like to read about. I read every reply.<br><br>Mira'),
  ],
};

const PEPPERS = {
  subject: 'Peppers indoors: light, warmth, patience',
  preheader: 'Growing chillies on a windowsill',
  blocks: (img) => [
    H1('Peppers indoors: light, warmth, patience'),
    P('Hi {first_name|there},<br><br>Peppers are the slowest thing I grow, and the most rewarding. A single chilli plant on a warm windowsill can keep you in fruit for months. Here is how I start mine.'),
    IMG(img.peppers, 'A tray of young chilli seedlings glowing under a small pink LED grow light', 'Six weeks old and finally putting on proper leaves.'),
    H2('Start them warm'),
    P('Pepper seed wants about 25 °C to germinate. A heated propagator or the top of the fridge both work. Expect to wait two weeks, sometimes three, and do not give up on a slow tray.'),
    BTN('Read the full pepper guide', '/guides/peppers-indoors'),
    SIGN,
  ],
};
const RECAP = {
  subject: 'Seed swap recap',
  preheader: '80 people, 140 packets and an empty tomato table',
  blocks: [
    H1('Thank you for coming'),
    P('Hi {first_name|there}, about 80 of you came to the seed swap, and the tomato table was empty within the hour. Here is what happened, and what we will do differently next time.'),
    LIST(['<b>140 packets</b> of saved seed changed hands.', '<b>Most wanted:</b> cherry tomatoes, climbing beans and anything chilli.', '<b>Next time:</b> more envelopes, more labels, and a table just for herbs.']),
    P(`Photos from the day are ${a('/posts/seed-swap-photos', 'on the website')}. If you took some, reply and send them over.`),
  ],
};
const NEXT = {
  subject: 'What to sow next month',
  preheader: 'A planting calendar for the next four weeks',
  blocks: [
    H1('What to sow next month'),
    P('Hi {first_name|there}, here is the short list for the next four weeks. All of it is happy in a pot, a window box or a bag of compost on the balcony floor.'),
    LIST([
      `<b>Week one</b>: pea shoots and microgreens on the windowsill, ready to cut in ten days. ${a('/guides/microgreens', 'How I grow them')}`,
      '<b>Week two</b>: chillies and sweet peppers, somewhere warm. They need the long run.',
      '<b>Week three</b>: lettuce and rocket in a shallow trough, sown thinly.',
      '<b>Week four</b>: a pinch of basil, then another three weeks later.',
    ]),
    BTN('Download the printable calendar', '/downloads/sowing-calendar'),
    P('Happy sowing,<br>Mira'),
  ],
};

/* ------------------------------------------------------------------ the people */

const FIRST = ['Ada', 'Ben', 'Chloe', 'Dev', 'Elena', 'Femi', 'Grace', 'Hiro', 'Ines', 'Jonah', 'Kai', 'Lena', 'Marco', 'Nia', 'Omar', 'Priya', 'Quinn', 'Rosa', 'Sam', 'Tara', 'Uma', 'Victor', 'Wen', 'Yara', 'Zoe', 'Aiko', 'Bruno', 'Cleo', 'Diego', 'Esme', 'Felix', 'Gita', 'Hugo', 'Isla', 'Jae', 'Kofi', 'Luz', 'Mei', 'Nils', 'Olu', 'Anna', 'Daniel', 'Emma', 'Lucas', 'Maya', 'Noah', 'Olivia', 'Leo', 'Sofia', 'Ethan', 'Hannah', 'Ravi', 'Amara', 'Tomás', 'Freya', 'Mateo', 'Ingrid', 'Yusuf', 'Clara', 'Theo', 'Ruth', 'Arjun', 'Lucia', 'Owen', 'Nadia', 'Simon', 'Keiko', 'Pablo', 'Alice', 'Jamal', 'Bea', 'Callum', 'Dina', 'Erik', 'Fatima', 'George', 'Helen', 'Ivan', 'Julia', 'Kenji', 'Laila', 'Matteo', 'Nora', 'Oscar', 'Paula', 'Rafael', 'Sara', 'Tom', 'Vera', 'Will'];
const LAST = ['Okafor', 'Lindqvist', 'Moreau', 'Patel', 'Rossi', 'Nakamura', 'Garcia', 'Kowalski', 'Haddad', 'Berg', 'Silva', 'Novak', 'Tanaka', 'Mensah', 'Dubois', 'Reyes', 'Fischer', 'Ito', 'Costa', 'Murphy', 'Nguyen', 'Kim', 'Chen', 'Walsh', 'Schmidt', 'Hughes', 'Ahmed', 'Bianchi', 'Larsen', 'Petrov', 'Romero', 'Sato', 'Jensen', 'Martin', 'Ferreira', 'Brennan', 'Osei', 'Kaur', 'Duarte', 'Varga', 'Holm', 'Abiodun', 'Castro', 'Yilmaz', 'Park', 'Lopez', 'Weber', 'Russo', 'Andersen', 'Morales', 'Clarke', 'Das', 'Eriksson', 'Fontaine', 'Gallo', 'Hall', 'Iyer', 'Jovanovic', 'Klein', 'Lambert', 'Mori', 'Nash', 'Oliveira', 'Price', 'Quint', 'Rahman', 'Stone', 'Torres', 'Usman', 'Vidal'];
const DOMAINS = ['gmail.com', 'gmail.com', 'gmail.com', 'gmail.com', 'outlook.com', 'outlook.com', 'icloud.com', 'icloud.com', 'yahoo.com', 'proton.me', 'fastmail.com', 'hey.com'];
const CITIES = ['Portland', 'Portland', 'Portland', 'Seattle', 'Oakland', 'Austin', 'Brooklyn', 'Toronto', 'Melbourne', 'London', 'Vancouver', 'Chicago'];

const usedEmails = new Set();
const plain = (s) => s.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '');
function emailFor(first, last) {
  const f = plain(first);
  const l = plain(last);
  const n2 = () => Math.floor(between(10, 99));
  const styles = [() => `${f}.${l}`, () => `${f}.${l}`, () => `${f}${l}`, () => `${f[0]}${l}`, () => `${f}.${l}${n2()}`, () => `${f}_${l[0]}`, () => `${f}${n2()}`, () => `${l}.${f}`];
  for (let k = 0; ; k++) {
    const e = (k < 20 ? pick(styles)() : `${f}.${l}${k}`) + '@' + pick(DOMAINS);
    if (!usedEmails.has(e)) {
      usedEmails.add(e);
      return e;
    }
  }
}

/** How likely someone is to open and click (0-1), by where they came from. */
function engagement(batch) {
  if (batch === 'substack') return rnd() < 0.22 ? rnd() * 0.12 : Math.pow(rnd(), 1.2) * 0.95;
  if (batch === 'form') return 0.08 + Math.pow(rnd(), 0.85) * 0.9;
  return 0.15 + Math.pow(rnd(), 0.7) * 0.85;
}

const people = new Map();
function newPerson(source, batch, joined, o = {}) {
  const first = pick(FIRST);
  const last = pick(LAST);
  const p = { email: emailFor(first, last), first, last, source, batch, joined, e: engagement(batch), tags: o.tags || [], city: o.city || '', consent: o.consent || '', status: 'new', addedAt: o.addedAt || joined };
  if (source === 'form') {
    // The form asks for a first name only, and some leave it empty.
    p.last = '';
    if (rnd() < 0.08) p.first = '';
  }
  people.set(p.email, p);
  return p;
}
const someTags = () => {
  const t = [];
  if (rnd() < 0.24) t.push('balcony');
  if (rnd() < 0.18) t.push('community garden');
  if (rnd() < 0.06) t.push('vip');
  return t;
};

for (const it of ISSUES) it.t = dayStart(NOW - it.weeks * 7 * DAY) + 16 * HOUR + Math.floor(rnd() * 9) * MIN;
const T1 = ISSUES[0].t;
const IMPORT_T = dayStart(T1 - 12 * DAY) + 19 * HOUR + 14 * MIN;
const CHANNEL_T = IMPORT_T - 22 * HOUR;
const WELCOME_T = IMPORT_T + 2 * HOUR + 5 * MIN;
const FORM_START = IMPORT_T + 20 * HOUR;
const FORM_END = NOW - 25 * MIN;
const WORKSHOP_T = dayStart(NOW - 66 * DAY) + 17 * HOUR;
const WORKSHOP_IMPORT_T = WORKSHOP_T + DAY + 3 * HOUR + 20 * MIN;
let SWAP_T = dayStart(ISSUES[4].t + 8 * DAY);
while (new Date(SWAP_T).getUTCDay() !== 6) SWAP_T += DAY;
SWAP_T += 18 * HOUR;
const SCHED_T = dayStart(NOW + 3 * DAY) + 16 * HOUR;

/** Keep joins away from the minutes an issue goes out (its welcome email would cross the issue). */
function clear(t) {
  for (const it of ISSUES) if (t > it.t - 10 * MIN && t < it.t + 12 * MIN) return it.t + 12 * MIN + rnd() * 40 * MIN;
  return Math.min(t, FORM_END);
}

// The old list, imported from Substack a couple of weeks before the first issue.
const substack = [];
for (let i = 0; i < 132; i++) {
  const joined = IMPORT_T - DAY * (1 + Math.pow(rnd(), 1.6) * 700) - rnd() * DAY;
  substack.push(newPerson('import', 'substack', joined, { tags: someTags(), city: pick(CITIES), addedAt: IMPORT_T }));
}
// A balcony workshop's sign-up sheet, imported the next day.
const workshop = [];
for (let i = 0; i < 36; i++) {
  const tags = ['workshop'];
  if (rnd() < 0.45) tags.push('balcony');
  workshop.push(newPerson('import', 'workshop', WORKSHOP_T + rnd() * 110 * MIN, { tags, city: rnd() < 0.85 ? 'Portland' : pick(CITIES), addedAt: WORKSHOP_IMPORT_T }));
}
// The signup form: a growing trickle, a bump after each issue (people forward it), a rush at the seed swap.
const form = [];
for (let i = 0; i < 356; i++) {
  let x;
  for (;;) {
    x = rnd();
    if (rnd() * 3.5 <= 0.5 + 3 * Math.pow(x, 1.6)) break;
  }
  form.push(newPerson('form', 'form', clear(FORM_START + x * (FORM_END - FORM_START))));
}
for (const it of ISSUES) for (let i = 0; i < 6; i++) form.push(newPerson('form', 'form', clear(Math.min(it.t + 15 * MIN - Math.log(1 - rnd() * 0.95) * 20 * HOUR, it.t + 3 * DAY))));
for (let i = 0; i < 30; i++) form.push(newPerson('form', 'form', clear(SWAP_T + rnd() * 3 * HOUR)));
// Added by hand: the seed swap's paper sheet the morning after, and a few friends along the way.
const manual = [];
for (let i = 0; i < 16; i++) manual.push(newPerson('manual', 'swap', clear(SWAP_T + DAY - 30 * MIN + i * 95 * 1000), { tags: ['seed swap'], consent: 'Signed the sign-up sheet at the seed swap' }));
for (let i = 0; i < 6; i++) manual.push(newPerson('manual', 'friend', clear(FORM_START + rnd() * (NOW - 3 * DAY - FORM_START)), { tags: rnd() < 0.5 ? ['vip'] : [], consent: pick(['Asked me in person to add them', 'Asked by email to be added']) }));

/* ------------------------------------------------------------- what we record */

// Times the story gives, keyed by the database rows the app made.
const V = { created: new Map(), sent: new Map(), open: new Map(), clicks: new Map(), unsub: new Map(), bounce: null, issue: new Map(), asset: new Map() };
const dbPath = join(appDir, 'pb', 'pb_data', 'data.db');
let rdb = null;
const q1 = (sql, ...a) => rdb.prepare(sql).get(...a);
const qa = (sql, ...a) => rdb.prepare(sql).all(...a);
let ipN = 0;
const nextIp = () => {
  const n = ipN++;
  return ['198.51.100', '203.0.113', '192.0.2'][Math.floor(n / 250) % 3] + '.' + (1 + (n % 250));
};
const REFERERS = [LINK('/'), LINK('/'), LINK('/posts/balcony-tomatoes'), LINK('/guides/start-here'), LINK('/guides/worm-bin'), LINK('/about')];

async function pixel(token) {
  const r = await fetch(`${base}/nl/o/${token}.gif`);
  await r.arrayBuffer();
  if (r.status !== 200) throw new Error('open pixel ' + r.status);
}
async function follow(token, n) {
  const r = await fetch(`${base}/nl/l/${token}/${n}`, { redirect: 'manual' });
  await r.text();
  if (r.status !== 302) throw new Error('tracked link ' + r.status);
}
/** Opens and clicks, as planned for one email (plan: { token, open, reopen, clicks: [[t, n]] }). */
async function readEmail(pl) {
  if (!pl.open) return;
  await pixel(pl.token);
  if (pl.reopen) await pixel(pl.token);
  for (const [, n] of pl.clicks) await follow(pl.token, n);
}
/** Pick a link: the first ones (the lead story, the main button) get more clicks. */
const linkPick = (links, not) => {
  const w = links.map((_l, i) => (i === not ? 0 : 1 / (1 + i * 0.6)));
  let r = rnd() * w.reduce((s, x) => s + x, 0);
  for (let i = 0; i < w.length; i++) if ((r -= w[i]) <= 0) return i;
  return links.length - 1;
};
/** Plan one person reading one email that reached them at `sentAt`. */
function plan(sendId, token, sentAt, pOpen, pClick, links, latest) {
  const pl = { token, open: 0, reopen: false, clicks: [] };
  if (rnd() >= pOpen) return pl;
  const u = rnd();
  const delay = u < 0.45 ? between(2 * MIN, 2 * HOUR) : u < 0.75 ? between(2 * HOUR, 12 * HOUR) : u < 0.95 ? between(12 * HOUR, 48 * HOUR) : between(2 * DAY, 6 * DAY);
  const t = sentAt + delay;
  if (t > latest) return pl;
  pl.open = t;
  pl.reopen = rnd() < 0.15;
  if (links.length && rnd() < pClick) {
    let c = t + between(15 * 1000, 25 * MIN);
    const n = linkPick(links, -1);
    if (c < latest) pl.clicks.push([c, n]);
    if (links.length > 1 && rnd() < 0.2) {
      c += between(20 * 1000, 10 * MIN);
      if (c < latest) pl.clicks.push([c, linkPick(links, n)]);
    }
  }
  V.open.set(sendId, pl.open);
  if (pl.clicks.length) V.clicks.set(sendId, pl.clicks.map((c) => c[0]));
  return pl;
}

/* ---------------------------------------------------------------- the actions */

let welcomeId = '';
const seenWelcome = new Set();

async function pumpUntil(done, what) {
  for (let k = 0; k < 600; k++) {
    if (done()) return;
    const r = await post('send/pump');
    if (!(r.done && r.done.sent + r.done.bounced + r.done.failed > 0)) await sleep(400);
  }
  throw new Error('gave up waiting for ' + what);
}

/** Send the welcome emails that are queued, then let their readers open them. */
async function flushWelcomes() {
  if (!welcomeId) return;
  await pumpUntil(() => q1("SELECT COUNT(*) AS n FROM sends WHERE issue = ? AND status IN ('queued','sending')", welcomeId).n === 0, 'welcome emails');
  const links = JSON.parse(q1('SELECT links FROM issues WHERE id = ?', welcomeId).links || '[]');
  const plans = [];
  for (const s of qa('SELECT s.id, s.token, s.status, sub.email FROM sends s JOIN subscribers sub ON sub.id = s.subscriber WHERE s.issue = ? ORDER BY s.rowid', welcomeId)) {
    if (seenWelcome.has(s.id)) continue;
    seenWelcome.add(s.id);
    const p = people.get(s.email);
    if (!p || p.source !== 'form' || s.status !== 'sent') throw new Error('unexpected welcome email to ' + s.email + ' (' + s.status + ')');
    const sentAt = p.joined + between(35 * 1000, 140 * 1000);
    V.created.set(s.id, p.joined + 900);
    V.sent.set(s.id, sentAt);
    plans.push(plan(s.id, s.token, sentAt, clamp(0.3 + 0.7 * p.e, 0, 0.95), 0.3, links, NOW - 3 * MIN));
  }
  await pool(plans, 8, readEmail);
}

async function runImport(people_, file) {
  const realAt = Date.now();
  const rows = ['email,first_name,last_name,tags,joined,city'];
  for (const p of people_) rows.push([p.email, p.first, p.last, '"' + p.tags.join(', ') + '"', new Date(p.joined).toISOString(), p.city].join(','));
  const r = await post('subscribers/import', { csv: rows.join('\n'), consent: true, file_name: file });
  if (r.added !== people_.length) throw new Error('import added ' + r.added + ' of ' + people_.length);
  for (const p of people_) {
    p.status = 'subscribed';
    p.importedReally = realAt;
  }
}

async function formSignup(p) {
  const r = await postForm('/nl/s', { email: p.email, first_name: p.first, website: '' }, { 'X-Forwarded-For': nextIp(), Referer: pick(REFERERS), 'User-Agent': 'Mozilla/5.0' });
  if (r.status !== 200 || !/You are subscribed/.test(r.text)) throw new Error('signup failed for ' + p.email + ': ' + r.status + ' ' + r.text.slice(0, 300));
  p.status = 'subscribed';
}

async function manualAdd(p) {
  await post('subscribers/add', { email: p.email, first_name: p.first, last_name: p.last, tags: p.tags.join(', '), consent: p.consent });
  p.status = 'subscribed';
}

/** Fail loudly when an issue would carry leftovers: placeholders, example links, empty pictures. */
async function mustBeClean(id) {
  const c = await get('issues/checks', { issue: id });
  const bad = c.checks.filter((x) => ['placeholder', 'link', 'image_empty', 'alt', 'button_link', 'unknown_tag', 'render', 'empty', 'no_subject'].includes(x.code));
  if (bad.length) throw new Error('issue ' + id + ' is not clean: ' + JSON.stringify(bad));
}

async function writeIssue(tplName, content, img) {
  const created = (await post('issues/create', tplName ? { template: TPL(tplName) } : {})).issue;
  await post('issues/update', { issue: created.id, subject: content.subject, preheader: content.preheader, blocks: typeof content.blocks === 'function' ? content.blocks(img) : content.blocks, audience: { mode: 'all' } });
  await mustBeClean(created.id);
  return created.id;
}

let bounced = null;
async function sendIssue(it, k, img) {
  const id = await writeIssue(it.tpl, it, img);
  it.id = id;
  await post('send/test', { issue: id });
  const expected = [...people.values()].filter((p) => p.status === 'subscribed');
  if (it.bounce) {
    const cands = expected.filter((p) => p.batch === 'substack' && p.e < 0.3);
    bounced = cands[Math.floor(rnd() * cands.length)];
    reject.add(bounced.email);
  }
  await post('send/now', { issue: id, delay_seconds: 0 });
  await pumpUntil(() => q1('SELECT status FROM issues WHERE id = ?', id).status === 'sent', 'issue ' + it.subject);
  reject.clear();
  const rows = qa('SELECT s.id, s.token, s.status, sub.email FROM sends s JOIN subscribers sub ON sub.id = s.subscriber WHERE s.issue = ? ORDER BY s.id', id);
  if (rows.length !== expected.length) throw new Error(`${it.subject}: ${rows.length} emails, expected ${expected.length}`);
  const links = JSON.parse(q1('SELECT links FROM issues WHERE id = ?', id).links || '[]');
  const next = k + 1 < ISSUES.length ? ISSUES[k + 1].t : NOW;
  const latest = Math.min(next - 3 * HOUR, NOW - 5 * MIN);
  let at = it.t + 12 * 1000;
  const plans = [];
  const sentRows = [];
  for (const s of rows) {
    const p = people.get(s.email);
    if (!p || p.status !== 'subscribed') throw new Error('sent to someone not subscribed: ' + s.email);
    at += between(300, 600);
    V.created.set(s.id, it.t);
    V.sent.set(s.id, at);
    if (s.status === 'bounced') {
      if (p !== bounced) throw new Error('unexpected bounce: ' + s.email);
      V.bounce = at;
      p.status = 'bounced';
      continue;
    }
    if (s.status !== 'sent') throw new Error(s.email + ': ' + s.status);
    sentRows.push({ s, p, at });
  }
  if (it.bounce && !V.bounce) throw new Error('the bounce did not happen');
  it.sentAt = at + 1500;
  // A few people leave through this email's unsubscribe link: mostly long-time readers from the old list.
  const leaving = new Set();
  const want = [3, 2, 2, 1, 2, 1, 2, 1, 1][k];
  const cands = sentRows.filter((r) => r.p.source !== 'form');
  while (leaving.size < want) {
    const w = cands.map((r) => (leaving.has(r) ? 0 : (1.1 - r.p.e) * (r.p.batch === 'substack' ? 2 : 1)));
    let x = rnd() * w.reduce((s, v) => s + v, 0);
    let i = 0;
    while (i < cands.length - 1 && (x -= w[i]) > 0) i++;
    leaving.add(cands[i]);
  }
  const unsubs = [];
  for (const r of sentRows) {
    if (leaving.has(r)) {
      // From the mail app's own button (no need to open it), or from the link in the footer.
      const oneClick = (k === 1 || k === 6) && unsubs.length === 0;
      let t;
      if (oneClick) t = Math.min(r.at + between(10 * MIN, 30 * HOUR), latest);
      else {
        const o = Math.min(r.at + between(3 * MIN, 5 * HOUR), latest - 10 * MIN);
        V.open.set(r.s.id, o);
        plans.push({ token: r.s.token, open: o, reopen: false, clicks: [] });
        t = o + between(20 * 1000, 4 * MIN);
      }
      V.unsub.set(r.s.id, t);
      r.p.unsubAt = t;
      unsubs.push({ token: r.s.token, oneClick, p: r.p });
      continue;
    }
    plans.push(plan(r.s.id, r.s.token, r.at, clamp(it.open * (0.2 + 1.6 * r.p.e), 0, 0.96), clamp((it.click / it.open) * (0.3 + 1.0 * r.p.e), 0, 0.8), links, NOW - 5 * MIN));
  }
  await pool(plans, 8, readEmail);
  for (const u of unsubs) {
    const r = await postForm('/nl/u/' + u.token, u.oneClick ? { 'List-Unsubscribe': 'One-Click' } : {}, { 'X-Forwarded-For': nextIp() });
    if (r.status !== 200) throw new Error('unsubscribe ' + r.status + ' ' + r.text.slice(0, 200));
    u.p.status = 'unsubscribed';
  }
  V.issue.set(id, { created: it.t - between(2, 5) * DAY, tested: it.t - between(20, 70) * MIN, started: it.t, sent: it.sentAt });
  log(`  ${it.subject}: ${rows.length} emails, ${plans.filter((x) => x.open).length} opened, ${unsubs.length} unsubscribed${it.bounce ? ', 1 bounced' : ''}`);
}

/* ---------------------------------------------------------------- the story */

log('settings and sending');
await post('settings/update', {
  sender_name: 'Mira Chen',
  newsletter_name: 'The Field Notes',
  about: 'A weekly letter about growing food in small city spaces.',
  org_name: 'Field Notes Studio',
  org_address: '41 Elm Row, Portland, OR 97214, USA',
  reply_to: 'mira@fieldnotes.example',
  footer_note: 'You get this because you subscribed to {newsletter}.',
  brand: { button: '#2f6b3b', link: '#2f6b3b', heading: '#1d2a20', text: '#2b2f2c', background: '#eef1ec', header: 'name', font: 'sans', heading_font: 'serif' },
  timezone: 'America/Los_Angeles',
  public_url: 'https://fieldnotes.example',
  track_opens: true,
  track_clicks: true,
  double_opt_in: false,
  welcome_on: true,
  form: { heading: 'Get The Field Notes', text: 'A letter most weeks about growing food on balconies, windowsills and rooftops. Free, and you can leave any time.', button: 'Subscribe', success_direct: 'You are in. Your first letter is on its way.', ask_name: true },
});
// The public address is a pretend one: mark it checked, as a working tunnel would be.
{
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA busy_timeout = 10000');
  db.prepare("UPDATE settings SET public_ok_at = ?, public_error = ''").run(pbt(Date.now()));
  db.close();
}
await post('channel/setup', { preset: 'custom', host: '127.0.0.1', port: sinkPort, security: 'starttls', username: 'mira@fieldnotes.example', password: 'demo-password', from_email: 'mira@fieldnotes.example', daily_limit: 100000, per_minute: 6000, test: true });
rdb = new DatabaseSync(dbPath, { readOnly: true });
const tpls = (await get('templates/list')).templates;
const TPL = (name) => tpls.find((t) => t.name === name).id;

log('pictures');
const img = {};
const imgTime = { tomatoes: ISSUES[0].t - 3 * DAY, compost: ISSUES[3].t - 3 * DAY, watering: ISSUES[5].t - 3 * DAY, herbs: ISSUES[7].t - 3 * DAY, peppers: NOW - 4 * DAY - 2 * HOUR };
const ALT = {
  tomatoes: 'Cherry tomato plant in a terracotta tub by a balcony railing',
  compost: 'Wooden worm bin and a bokashi bucket on a balcony',
  watering: 'Self-watering trough of lettuces',
  herbs: 'Mint, parsley and chives on a north-facing windowsill',
  peppers: 'Chilli seedlings under a grow light',
};
for (const name of Object.keys(PICTURES)) {
  const bytes = PICTURES[name]();
  const fd = new FormData();
  fd.append('file', new Blob([bytes], { type: 'image/png' }), name + '.png');
  fd.append('alt', ALT[name]);
  fd.append('name', name + '.png');
  fd.append('width', String(W));
  fd.append('height', String(H));
  const r = await fetch(`${base}/api/ops/assets/upload`, { method: 'POST', headers: UI, body: fd });
  const j = await r.json();
  if (r.status !== 200) throw new Error('upload ' + r.status + ' ' + JSON.stringify(j));
  img[name] = j.asset.id;
  V.asset.set(j.asset.id, imgTime[name]);
}

const acts = [{ t: IMPORT_T, kind: 'import', people: substack, file: 'substack-export.csv' }, { t: WELCOME_T, kind: 'welcome' }, { t: WORKSHOP_IMPORT_T, kind: 'import', people: workshop, file: 'balcony-workshop-signups.csv' }];
for (const p of form) acts.push({ t: p.joined, kind: 'form', p });
for (const p of manual) acts.push({ t: p.joined, kind: 'manual', p });
ISSUES.forEach((it, k) => acts.push({ t: it.t, kind: 'issue', it, k }));
acts.sort((x, y) => x.t - y.t);

log(`history: ${people.size} people, ${ISSUES.length} issues`);
let signups = 0;
for (const act of acts) {
  if (act.kind === 'import') {
    await runImport(act.people, act.file);
    log(`  imported ${act.people.length} from ${act.file}`);
  } else if (act.kind === 'welcome') {
    welcomeId = (await post('growth/welcome')).issue.id;
    await post('issues/update', { issue: welcomeId, subject: WELCOME.subject, preheader: WELCOME.preheader, blocks: WELCOME.blocks });
    await mustBeClean(welcomeId);
    await post('send/test', { issue: welcomeId });
  } else if (act.kind === 'form') {
    await formSignup(act.p);
    signups += 1;
  } else if (act.kind === 'manual') await manualAdd(act.p);
  else if (act.kind === 'issue') {
    await flushWelcomes();
    await sendIssue(act.it, act.k, img);
  }
}
await flushWelcomes();
log(`  ${signups} signed up on the form`);

log('drafts, scheduled, segments');
const peppers = await writeIssue('Classic issue', PEPPERS, img);
const recap = await writeIssue('', RECAP, img);
const nextId = await writeIssue('Link roundup', NEXT, img);
await post('send/test', { issue: nextId });
await post('send/schedule', { issue: nextId, at: new Date(SCHED_T).toISOString() });
V.issue.set(peppers, { created: NOW - 4 * DAY - 2 * HOUR, updated: NOW - 2 * HOUR - 10 * MIN });
V.issue.set(recap, { created: SWAP_T + DAY + 5 * HOUR, updated: SWAP_T + 2 * DAY + 1 * HOUR });
V.issue.set(nextId, { created: NOW - 3 * DAY - 2 * HOUR, updated: NOW - DAY - 4 * HOUR, tested: NOW - DAY - 4 * HOUR - 3 * MIN });
V.issue.set(welcomeId, { created: WELCOME_T, updated: WELCOME_T + 18 * MIN, tested: WELCOME_T + 12 * MIN });
const SEGMENTS = [
  ['Balcony growers', [{ field: 'tag', op: 'has', value: 'balcony' }], IMPORT_T + 2 * DAY],
  ['Seed swap crowd', [{ field: 'tag', op: 'has', value: 'seed swap' }], SWAP_T + DAY + 2 * HOUR],
  ['Engaged, last 30 days', [{ field: 'clicked', op: 'within_days', value: '30' }], ISSUES[6].t - 2 * DAY],
];
for (const [name, rules] of SEGMENTS) await post('segments/save', { name, rules });
rdb.close();

/* ----------------------------------------------------- moving it back in time */

log('moving the history back in time');
const db = new DatabaseSync(dbPath);
db.exec('PRAGMA busy_timeout = 20000');
db.exec('BEGIN IMMEDIATE');
const problems = [];
try {
  const subById = new Map();
  for (const r of db.prepare('SELECT id, email FROM subscribers').all()) {
    const p = people.get(r.email);
    if (!p) throw new Error('a subscriber the story does not know: ' + r.email);
    p.id = r.id;
    subById.set(r.id, p);
  }
  // The app writes the day of the import into its texts (2026-12-13, 13 Dec 2026 or Dec 13, 2026): make it the story's day.
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const days = (t) => {
    const d = new Date(t);
    return [d.toISOString().slice(0, 10), d.getUTCDate() + ' ' + MON[d.getUTCMonth()] + ' ' + d.getUTCFullYear(), MON[d.getUTCMonth()] + ' ' + d.getUTCDate() + ', ' + d.getUTCFullYear()];
  };
  const fixImportDate = (text, p) => {
    if (!p.importedReally) return text;
    const real = days(p.importedReally);
    const story = days(p.addedAt);
    let out = String(text);
    real.forEach((r, k) => (out = out.split(r).join(story[k])));
    return out;
  };

  // Subscribers: when they joined, were added, confirmed, left.
  const upSub = db.prepare('UPDATE subscribers SET joined_at = ?, created = ?, confirmed_at = ?, unsubscribed_at = ?, bounced_at = ?, consent = ?, updated = ? WHERE id = ?');
  for (const r of db.prepare('SELECT id, consent, status, unsubscribed_at, bounced_at FROM subscribers').all()) {
    const p = subById.get(r.id);
    if ((r.status === 'unsubscribed') !== !!p.unsubAt || (r.status === 'bounced') !== (p === bounced)) throw new Error('status differs from the story for ' + p.email + ': ' + r.status);
    const bouncedAt = p === bounced ? V.bounce : 0;
    upSub.run(pbt(p.joined), pbt(p.addedAt), pbt(p.addedAt), p.unsubAt ? pbt(p.unsubAt) : '', bouncedAt ? pbt(bouncedAt) : '', fixImportDate(r.consent, p), pbt(Math.max(p.addedAt, p.unsubAt || 0, bouncedAt)), r.id);
  }

  // Events: each at the moment it happened.
  const upEv = db.prepare('UPDATE events SET created = ?, detail = ? WHERE id = ?');
  const clickN = new Map();
  for (const ev of db.prepare('SELECT id, kind, subscriber, send, detail FROM events ORDER BY rowid').all()) {
    const p = subById.get(ev.subscriber);
    let t = 0;
    let detail = ev.detail;
    if (ev.kind === 'joined') {
      t = p.joined;
      detail = fixImportDate(detail, p);
    } else if (ev.kind === 'welcomed') t = V.sent.get(ev.send);
    else if (ev.kind === 'opened') t = V.open.get(ev.send);
    else if (ev.kind === 'clicked') {
      const k = clickN.get(ev.send) || 0;
      clickN.set(ev.send, k + 1);
      t = (V.clicks.get(ev.send) || [])[k];
    } else if (ev.kind === 'unsubscribed') t = V.unsub.get(ev.send);
    else if (ev.kind === 'bounced') t = V.bounce;
    if (!t) throw new Error(`no time for a ${ev.kind} event (${ev.id})`);
    upEv.run(pbt(t), detail, ev.id);
  }

  // Emails: queued, sent, opened, clicked, unsubscribed from.
  const upSend = db.prepare('UPDATE sends SET created = ?, claimed_at = ?, sent_at = ?, opened_at = ?, clicked_at = ?, unsubscribed_at = ?, updated = ? WHERE id = ?');
  for (const s of db.prepare('SELECT id, status, opened_at, clicked_at, unsubscribed_at FROM sends').all()) {
    const created = V.created.get(s.id);
    const at = V.sent.get(s.id);
    if (!created || !at) throw new Error('an email the story does not know: ' + s.id);
    const o = V.open.get(s.id) || 0;
    const cl = V.clicks.get(s.id) || [];
    const un = V.unsub.get(s.id) || 0;
    if (!!s.opened_at !== !!o || !!s.clicked_at !== cl.length > 0 || !!s.unsubscribed_at !== !!un) throw new Error('email ' + s.id + ' differs from the story');
    upSend.run(pbt(created), pbt(at - 250), s.status === 'sent' ? pbt(at) : '', o ? pbt(o) : '', cl.length ? pbt(cl[0]) : '', un ? pbt(un) : '', pbt(Math.max(at, o, un, ...cl)), s.id);
  }

  // Issues: written, tested, sent.
  for (const it of ISSUES) {
    const v = V.issue.get(it.id);
    db.prepare('UPDATE issues SET created = ?, tested_at = ?, scheduled_at = ?, started_at = ?, sent_at = ?, updated = ? WHERE id = ?').run(pbt(v.created), pbt(v.tested), pbt(v.started), pbt(v.started), pbt(v.sent), pbt(v.sent), it.id);
  }
  for (const id of [peppers, recap, nextId, welcomeId]) {
    const v = V.issue.get(id);
    db.prepare("UPDATE issues SET created = ?, updated = ?, tested_at = CASE WHEN tested_at != '' THEN ? ELSE '' END WHERE id = ?").run(pbt(v.created), pbt(v.updated), pbt(v.tested || v.updated), id);
  }
  for (const [id, t] of V.asset) db.prepare('UPDATE assets SET created = ?, updated = ? WHERE id = ?').run(pbt(t), pbt(t), id);
  for (const [name, , t] of SEGMENTS) db.prepare('UPDATE segments SET created = ?, updated = ? WHERE name = ?').run(pbt(t), pbt(t), name);
  // Templates came with the app; the ones used were last touched when an issue was made from them.
  db.prepare('UPDATE templates SET created = ?, updated = ?').run(pbt(CHANNEL_T - HOUR), pbt(CHANNEL_T - HOUR));
  db.prepare("UPDATE templates SET updated = COALESCE((SELECT MAX(i.created) FROM issues i WHERE i.template = templates.id), updated) WHERE uses > 0").run();
  const lastTest = NOW - DAY - 4 * HOUR - 3 * MIN;
  db.prepare('UPDATE channel SET created = ?, updated = ?, verified_at = ?').run(pbt(CHANNEL_T), pbt(lastTest), pbt(lastTest));
  db.prepare('UPDATE settings SET public_ok_at = ?, updated = ?').run(pbt(NOW - 2 * HOUR - 7 * MIN), pbt(NOW - 2 * HOUR - 7 * MIN));
  const jobs = db.prepare('SELECT COUNT(*) AS n FROM jobs').get().n;
  if (jobs) problems.push(jobs + ' jobs exist (none expected)');

  // Every counter, recounted from the emails and events tables. Differences
  // from what the app kept are reported: they would be app bugs.
  const ISSUE_COUNTS = {
    recipients_count: 'SELECT COUNT(*) FROM sends s WHERE s.issue = issues.id',
    sent_count: "SELECT COUNT(*) FROM sends s WHERE s.issue = issues.id AND s.status = 'sent'",
    failed_count: "SELECT COUNT(*) FROM sends s WHERE s.issue = issues.id AND s.status = 'failed'",
    bounced_count: "SELECT COUNT(*) FROM sends s WHERE s.issue = issues.id AND s.status = 'bounced'",
    open_count: "SELECT COUNT(*) FROM sends s WHERE s.issue = issues.id AND COALESCE(s.opened_at, '') != ''",
    click_count: "SELECT COUNT(*) FROM sends s WHERE s.issue = issues.id AND COALESCE(s.clicked_at, '') != ''",
    unsub_count: "SELECT COUNT(*) FROM events e WHERE e.issue = issues.id AND e.kind = 'unsubscribed'",
    complaint_count: "SELECT COUNT(*) FROM events e WHERE e.issue = issues.id AND e.kind = 'complained'",
  };
  const SUB_COUNTS = {
    sent_count: "SELECT COUNT(*) FROM sends s WHERE s.subscriber = subscribers.id AND s.status = 'sent'",
    open_count: "SELECT COUNT(*) FROM sends s WHERE s.subscriber = subscribers.id AND COALESCE(s.opened_at, '') != ''",
    click_count: "SELECT COUNT(*) FROM events e WHERE e.subscriber = subscribers.id AND e.kind = 'clicked'",
  };
  const issueWhere = "kind = 'welcome' OR status IN ('sent','stopped')";
  for (const [table, counts, where] of [['issues', ISSUE_COUNTS, issueWhere], ['subscribers', SUB_COUNTS, '1 = 1']]) {
    const cols = Object.keys(counts);
    const off = db.prepare(`SELECT id, ${cols.map((c) => `COALESCE(${c}, 0) AS ${c}, (${counts[c]}) AS real_${c}`).join(', ')} FROM ${table} WHERE ${where}`).all();
    for (const r of off) for (const c of cols) if (r[c] !== r['real_' + c]) problems.push(`${table} ${r.id}: ${c} was ${r[c]}, the tables say ${r['real_' + c]}`);
    db.prepare(`UPDATE ${table} SET ${cols.map((c) => `${c} = (${counts[c]})`).join(', ')} WHERE ${where}`).run();
  }
  db.prepare(
    `UPDATE subscribers SET
      last_sent_at = COALESCE((SELECT MAX(s.sent_at) FROM sends s WHERE s.subscriber = subscribers.id AND s.status = 'sent'), ''),
      last_opened_at = COALESCE((SELECT MAX(s.opened_at) FROM sends s WHERE s.subscriber = subscribers.id AND COALESCE(s.opened_at, '') != ''), ''),
      last_clicked_at = COALESCE((SELECT MAX(e.created) FROM events e WHERE e.subscriber = subscribers.id AND e.kind = 'clicked'), '')`,
  ).run();
  const future = [];
  for (const [table, cols] of Object.entries({ subscribers: ['joined_at', 'created', 'updated', 'confirmed_at', 'unsubscribed_at', 'bounced_at', 'last_sent_at', 'last_opened_at', 'last_clicked_at'], sends: ['created', 'updated', 'claimed_at', 'sent_at', 'opened_at', 'clicked_at', 'unsubscribed_at'], events: ['created'], issues: ['created', 'updated', 'started_at', 'sent_at', 'tested_at'], assets: ['created', 'updated'], segments: ['created', 'updated'], channel: ['created', 'updated', 'verified_at'] })) {
    for (const c of cols) {
      const n = db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE COALESCE(${c}, '') > ?`).get(pbt(NOW)).n;
      if (n) future.push(`${table}.${c}: ${n}`);
    }
  }
  if (future.length) throw new Error('dates in the future: ' + future.join(', '));
  db.exec('COMMIT');
} catch (err) {
  db.exec('ROLLBACK');
  throw err;
}

const sum = (sql) => db.prepare(sql).get();
const st = sum("SELECT SUM(status = 'subscribed') AS subscribed, SUM(status = 'unsubscribed') AS unsubscribed, SUM(status = 'bounced') AS bounced, SUM(source = 'form') AS form, COUNT(*) AS total FROM subscribers");
const wel = sum("SELECT sent_count AS n FROM issues WHERE kind = 'welcome'");
db.close();
sink.close();
if (problems.length) {
  console.log(`counters the app kept that disagreed with its own tables (${problems.length}, now recounted):`);
  for (const p of problems.slice(0, 20)) console.log('  ' + p);
}
log(`done: ${st.subscribed} subscribed of ${st.total} (${st.unsubscribed} unsubscribed, ${st.bounced} bounced), ${st.form} from the signup form, welcome sent to ${wel.n}`);
for (const it of ISSUES) console.log(`  ${new Date(it.t).toISOString().slice(0, 10)}  ${it.subject}`);
process.exit(0);
