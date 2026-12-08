// Scan files for en and em dashes, emoji, non-ASCII characters outside i18n and placeholder words.
//   node scan.mjs <file> ...
import { readFileSync } from 'node:fs';
let bad = 0;
for (const p of process.argv.slice(2)) {
  const s = readFileSync(p, 'utf8');
  const lines = s.split('\n');
  lines.forEach((l, i) => {
    const hits = [];
    if (/[\u2013\u2014]/.test(l)) hits.push('dash');
    if (/\p{Extended_Pictographic}/u.test(l)) hits.push('emoji');
    if (/coming soon|lorem|\bTODO\b|\bFIXME\b|craftbot/i.test(l)) hits.push('placeholder or name');
    if (/[^\x00-\x7f]/.test(l) && !/[·]/.test(l.replace(/[^\x80-￿]/g, '').replace(/·/g, '') === '' ? '' : l)) hits.push('non-ascii');
    if (hits.length > 0) {
      bad++;
      console.log(`${p}:${i + 1}: ${hits.join(', ')}: ${l.trim().slice(0, 140)}`);
    }
  });
}
console.log(bad === 0 ? 'scan: clean' : `scan: ${bad} lines`);
