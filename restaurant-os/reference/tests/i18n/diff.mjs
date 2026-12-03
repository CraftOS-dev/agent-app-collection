// Pixel diff of two folders of PNGs with the same names (in a browser canvas).
//   node diff.mjs <dir a> <dir b> <out dir>
import { chromium } from 'file:///C:/Users/zfoong/Desktop/agent/code/git/craftbot/living-ui-v2/node_modules/playwright/index.mjs';
import fs from 'node:fs';
import path from 'node:path';

const [A, B, OUT] = process.argv.slice(2);
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent('<canvas id="c"></canvas>');
let changed = 0;
const lines = [];
for (const f of fs.readdirSync(A).filter((x) => x.endsWith('.png')).sort()) {
  if (!fs.existsSync(path.join(B, f))) {
    lines.push(`${f}: missing in b`);
    changed++;
    continue;
  }
  const a = 'data:image/png;base64,' + fs.readFileSync(path.join(A, f)).toString('base64');
  const b = 'data:image/png;base64,' + fs.readFileSync(path.join(B, f)).toString('base64');
  const r = await page.evaluate(async ([a, b]) => {
    const load = (src) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.src = src; });
    const [ia, ib] = await Promise.all([load(a), load(b)]);
    if (ia.width !== ib.width || ia.height !== ib.height) return { size: `${ia.width}x${ia.height} vs ${ib.width}x${ib.height}`, n: -1 };
    const c = document.getElementById('c');
    c.width = ia.width; c.height = ia.height;
    const x = c.getContext('2d');
    x.drawImage(ia, 0, 0); const da = x.getImageData(0, 0, c.width, c.height).data;
    x.drawImage(ib, 0, 0); const db = x.getImageData(0, 0, c.width, c.height);
    let n = 0; let minX = 1e9, minY = 1e9, maxX = -1, maxY = -1;
    for (let i = 0; i < da.length; i += 4) {
      const d = Math.abs(da[i] - db.data[i]) + Math.abs(da[i + 1] - db.data[i + 1]) + Math.abs(da[i + 2] - db.data[i + 2]);
      if (d > 24) {
        n++;
        const p = i / 4, px = p % c.width, py = Math.floor(p / c.width);
        if (px < minX) minX = px; if (py < minY) minY = py; if (px > maxX) maxX = px; if (py > maxY) maxY = py;
        db.data[i] = 255; db.data[i + 1] = 0; db.data[i + 2] = 0; db.data[i + 3] = 255;
      }
    }
    let img = '';
    if (n > 0) { x.putImageData(db, 0, 0); img = c.toDataURL('image/png'); }
    return { n, box: n > 0 ? `${minX},${minY} to ${maxX},${maxY}` : '', img };
  }, [a, b]);
  if (r.n !== 0) {
    changed++;
    lines.push(`${f}: ${r.n < 0 ? 'size ' + r.size : r.n + ' pixels differ in ' + r.box}`);
    if (r.img) fs.writeFileSync(path.join(OUT, f), Buffer.from(r.img.split(',')[1], 'base64'));
  } else lines.push(`${f}: identical`);
}
await browser.close();
fs.writeFileSync(path.join(OUT, 'report.txt'), lines.join('\n'));
console.log(lines.join('\n'));
console.log(changed === 0 ? 'NO VISUAL CHANGE' : `${changed} changed`);
