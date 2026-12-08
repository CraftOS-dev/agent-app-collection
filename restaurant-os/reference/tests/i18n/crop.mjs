// Crop and zoom a region of a PNG: node crop.mjs <in> <out> x y w h [scale]
import { chromium } from 'file:///C:/Users/zfoong/Desktop/agent/code/git/craftbot/living-ui-v2/node_modules/playwright/index.mjs';
import fs from 'node:fs';
const [inp, out, x, y, w, h, sc] = process.argv.slice(2);
const s = Number(sc ?? 3);
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: Number(w) * s, height: Number(h) * s } });
const data = 'data:image/png;base64,' + fs.readFileSync(inp).toString('base64');
await p.setContent(`<body style="margin:0;overflow:hidden"><div style="width:${w * s}px;height:${h * s}px;background:url(${data}) -${x * s}px -${y * s}px / auto;background-size:auto;"></div><img id=i src="${data}" style="display:none"></body>`);
await p.evaluate(async ([x, y, w, h, s]) => { const i = document.getElementById('i'); await i.decode(); const c = document.createElement('canvas'); c.width = w * s; c.height = h * s; const g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(i, x, y, w, h, 0, 0, w * s, h * s); document.body.innerHTML = ''; document.body.appendChild(c); }, [Number(x), Number(y), Number(w), Number(h), s]);
await p.screenshot({ path: out });
await b.close();
