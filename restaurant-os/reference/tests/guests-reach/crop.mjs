// SCRATCH: crop a tall screenshot into a readable window: node crop.mjs <png> <y> <h> <out>
import { chromium } from 'file:///C:/Users/zfoong/Desktop/agent/code/git/craftbot/living-ui-v2/node_modules/playwright/index.mjs';
import fs from 'node:fs';
const [png, y, h, out] = process.argv.slice(2);
const b = await chromium.launch();
const p = await b.newPage();
const data = fs.readFileSync(png).toString('base64');
await p.setContent(`<body style="margin:0"><img id=i src="data:image/png;base64,${data}"></body>`);
const w = await p.evaluate(() => document.getElementById('i').naturalWidth);
await p.setViewportSize({ width: w, height: Number(h) });
await p.evaluate((yy) => window.scrollTo(0, yy), Number(y));
await p.screenshot({ path: out });
await b.close();
