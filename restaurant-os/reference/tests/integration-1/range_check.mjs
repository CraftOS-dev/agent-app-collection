const RANGE_DASH = /[\s\u2009\u202f]*[\u2012\u2013\u2014][\s\u2009\u202f]*/;
for (const loc of ['en-MY', 'en-US', 'de-DE', 'ja-JP', 'fr-FR', 'en-GB', 'ar-AE', 'zh-CN']) {
  const g = new Intl.DateTimeFormat(loc, { timeZone: 'UTC', day: 'numeric', month: 'short' });
  for (const [a, b] of [['2026-11-12', '2026-11-18'], ['2026-10-28', '2026-11-03']]) {
    const out = g.formatRangeToParts(new Date(a + 'T12:00Z'), new Date(b + 'T12:00Z')).map((p) => (p.type === 'literal' && p.source === 'shared' ? p.value.replace(RANGE_DASH, ' to ') : p.value)).join('');
    console.log(loc, out, /[\u2013\u2014]/.test(out) ? 'DASH' : 'ok');
  }
}
