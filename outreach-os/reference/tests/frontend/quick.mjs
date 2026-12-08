// Quick look: one route at a width and scheme. node quick.mjs <route> <width> <light|dark> <name>
import { BASE, chromium, open, settle, tallShot, theme } from './lib.mjs';

const [route = '', width = '1440', scheme = 'light', name = 'quick', wait = '1600'] = process.argv.slice(2);
const browser = await chromium.launch({ headless: true });
const { page, errors } = await open(browser, { width: Number(width), height: 900, scheme, mobile: Number(width) < 500 });
await page.goto(BASE + '#/' + (route === '-' ? '' : route));
await settle(page, 400);
if (scheme === 'dark') await theme(page, 'craftbot', 'dark');
await page.waitForTimeout(Number(wait));
await tallShot(page, name);
console.log(errors.length === 0 ? 'no console errors' : errors.join('\n'));
await browser.close();
