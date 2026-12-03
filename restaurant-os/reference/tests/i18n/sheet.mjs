// Contact sheets of screenshots for review: node sheet.mjs <dir> <pattern> <out prefix> [cols=3] [width=620] [per=6]
// Each sheet holds `per` shots (cropped to the first viewport height), with their names.
import { chromium } from 'file:///C:/Users/zfoong/Desktop/agent/code/git/craftbot/living-ui-v2/node_modules/playwright/index.mjs';
import fs from 'node:fs';
import path from 'node:path';

const [dir, pattern, prefix, colsArg, widthArg, perArg] = process.argv.slice(2);
const cols = Number(colsArg ?? 3);
const W = Number(widthArg ?? 620);
const per = Number(perArg ?? 6);
const re = new RegExp(pattern);
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.png') && re.test(f)).sort();
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: cols * (W + 8) + 8, height: 800 } });
for (let i = 0; i < files.length; i += per) {
  const chunk = files.slice(i, i + per);
  const cells = chunk.map((f) => `<figure style="margin:0;width:${W}px"><div style="font:600 13px system-ui;padding:2px 0">${f}</div><div style="width:${W}px;max-height:${Math.round(W * 1.25)}px;overflow:hidden;border:1px solid #999"><img style="width:${W}px;display:block" src="data:image/png;base64,${fs.readFileSync(path.join(dir, f)).toString('base64')}"></div></figure>`).join('');
  await p.setContent(`<body style="margin:0;background:#ccc"><div style="display:grid;grid-template-columns:repeat(${cols},${W}px);gap:8px;padding:8px">${cells}</div></body>`);
  await p.waitForTimeout(300);
  const out = `${prefix}-${String(i / per + 1).padStart(2, '0')}.png`;
  await p.screenshot({ path: out, fullPage: true });
  console.log(out, chunk.length);
}
await b.close();
