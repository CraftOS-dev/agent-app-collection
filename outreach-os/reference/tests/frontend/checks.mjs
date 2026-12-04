// In-page checks (each runs in the page via page.evaluate), from Venture OS's kernel-frontend checks.

export const tokenCheck = () => {
  const rgb = (v) => {
    const c = document.createElement('canvas').getContext('2d');
    c.fillStyle = v;
    c.fillRect(0, 0, 1, 1);
    const d = c.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2]];
  };
  const tok = (n) => {
    const p = document.createElement('span');
    p.style.color = `var(--oo-${n})`;
    document.body.appendChild(p);
    const c = getComputedStyle(p).color;
    p.remove();
    return rgb(c);
  };
  const lin = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const lum = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
  const cr = (a, b) => {
    const x = lum(a);
    const y = lum(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  };
  const out = [];
  const need = (fg, bg, min) => {
    const r = cr(tok(fg), tok(bg));
    if (r < min) out.push(`${fg} on ${bg} ${r.toFixed(2)} < ${min}`);
  };
  for (const s of ['page', 'side', 'panel', 'raised', 'sunk', 'hover', 'active', 'active-hover']) for (const f of ['ink', 'ink-2', 'muted', 'a', 'bad', 'warn', 'good']) need(f, s, 4.5);
  for (const s of ['page', 'side', 'panel', 'raised', 'sunk']) need('faint', s, 4.5);
  need('on-ink', 'ink', 4.5);
  need('agent-ink', 'agent', 4.5);
  need('page', 'bad', 4.5);
  // The flow: every ramp step and the win green stand off the page and the panel (filled bars).
  for (const s of ['page', 'panel']) {
    for (let i = 0; i < 7; i++) need(`f${i}`, s, 2);
    need('f6', s, 4.5);
    need('fwin', s, 3);
  }
  const apart = (a, b, min) => {
    const r = cr(tok(a), tok(b));
    if (r < min) out.push(`${a} vs ${b} ${r.toFixed(3)} < ${min}`);
  };
  apart('hover', 'panel', 1.04);
  apart('hover', 'page', 1.04);
  apart('hover', 'raised', 1.04);
  apart('hover', 'side', 1.04);
  apart('active', 'hover', 1.03);
  apart('active-hover', 'active', 1.03);
  apart('active-hover', 'panel', 1.04);
  apart('active-hover', 'page', 1.04);
  apart('active-hover', 'side', 1.04);
  apart('line', 'panel', 1.25);
  apart('line-2', 'panel', 1.5);
  return out;
};

export const textCheck = () => {
  const rgba = (v) => {
    const m = v.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
    return [p[0], p[1], p[2], p[3] === undefined ? 1 : p[3]];
  };
  const lin = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const lum = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
  const cr = (a, b) => {
    const x = lum(a);
    const y = lum(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  };
  const bgOf = (el) => {
    const stack = [];
    for (let e = el; e !== null; e = e.parentElement) {
      const b = rgba(getComputedStyle(e).backgroundColor);
      if (b !== null && b[3] > 0) {
        stack.push(b);
        if (b[3] >= 0.99) break;
      }
    }
    let c = [255, 255, 255];
    for (const b of stack.reverse()) c = [c[0] + (b[0] - c[0]) * b[3], c[1] + (b[1] - c[1]) * b[3], c[2] + (b[2] - c[2]) * b[3]];
    return c;
  };
  const bad = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const seen = new Set();
  for (let n = walker.nextNode(); n !== null; n = walker.nextNode()) {
    const el = n.parentElement;
    if (el === null || seen.has(el) || n.textContent.trim() === '') continue;
    if (el.closest('svg') !== null) continue;
    seen.add(el);
    const st = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0 || st.visibility === 'hidden' || r.bottom < 0 || r.top > innerHeight) continue;
    let op = 1;
    for (let e = el; e !== null; e = e.parentElement) op *= Number(getComputedStyle(e).opacity);
    if (op < 0.5) continue;
    // A disabled control (Start before the goal is typed) is exempt (WCAG 1.4.3 incidental).
    if (el.closest('button:disabled') !== null) continue;
    const fg = rgba(st.color);
    if (fg === null || fg[3] === 0) continue;
    const bg = bgOf(el);
    const f = [bg[0] + (fg[0] - bg[0]) * fg[3], bg[1] + (fg[1] - bg[1]) * fg[3], bg[2] + (fg[2] - bg[2]) * fg[3]];
    const size = parseFloat(st.fontSize);
    const large = size >= 18 || (size >= 14 && Number(st.fontWeight) >= 700);
    const ratio = cr(f, bg);
    if (ratio < (large ? 3 : 4.5) - 0.05) bad.push(`${ratio.toFixed(2)} "${n.textContent.trim().slice(0, 28)}"`);
  }
  return bad.slice(0, 8);
};

export const cursorCheck = () => {
  const sel = 'button:not(:disabled), a[href], [role=button], [role=tab], [role=radio], [role=switch], [role=checkbox], [role=menuitem], [role=option], [role=treeitem], select:not(:disabled)';
  const bad = [];
  for (const el of document.querySelectorAll(sel)) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    if (el.getAttribute('aria-disabled') === 'true') continue;
    if (getComputedStyle(el).cursor !== 'pointer') bad.push(`${el.tagName.toLowerCase()} "${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 30)}" cursor ${getComputedStyle(el).cursor}`);
  }
  return bad.slice(0, 10);
};

/** Characters the owner bans in copy: em and en dashes. */
export const dashCheck = () => {
  const t = document.body.innerText;
  const out = [];
  for (const ch of [String.fromCharCode(0x2014), String.fromCharCode(0x2013)]) {
    const i = t.indexOf(ch);
    if (i >= 0) out.push(`dash U+${ch.charCodeAt(0).toString(16)} near "${t.slice(Math.max(0, i - 20), i + 20)}"`);
  }
  return out;
};
