/// <reference path="../pb_data/types.d.ts" />
/**
 * The email's content: an ordered list of blocks, and the design that dresses
 * them. Everything that stores blocks (the editor, templates, the agent's
 * blocks.edit, AI drafts) goes through normalize(), so what is stored is
 * always valid and safe to render: unknown fields dropped, values clamped,
 * rich text reduced to the inline markup email clients support.
 *
 * Block types and their fields (the agent reads the same list from app.guide):
 *   heading  text, level 1-3, align
 *   text     html (inline markup: b i u s a br, span color), align, size small|normal|large
 *   image    asset (an uploaded image's id) or src (https URL), alt, link, width full|wide|half, align, caption
 *   button   label, url, align, color, text_color, full (bool)
 *   quote    html, cite
 *   list     items (list of inline-markup strings), ordered (bool)
 *   divider  (no fields; style line|dots|space)
 *   spacer   height 8-96 (steps of 4)
 *   columns  left, right: { asset|src, alt, link, heading, html, button_label, button_url }
 *   social   links: [{ network, url }]
 *   html     html (raw HTML for email, kept as written; the person's or agent's own)
 * Every block also has an `id` (kept stable so the editor can track it).
 */

const TYPES = ['heading', 'text', 'image', 'button', 'quote', 'list', 'divider', 'spacer', 'columns', 'social', 'html'];
const ALIGNS = ['left', 'center', 'right'];
const SIZES = ['small', 'normal', 'large'];
const WIDTHS = ['full', 'wide', 'half'];
const NETWORKS = ['website', 'x', 'linkedin', 'instagram', 'facebook', 'youtube', 'tiktok', 'github', 'bluesky', 'threads', 'mastodon', 'email'];
const FONTS = ['sans', 'serif', 'mono', 'rounded'];
const MAX_BLOCKS = 200;

function U() {
  return require(`${__hooks}/lib_util.js`);
}

function s(v, max) {
  const t = v == null ? '' : String(v);
  return max ? t.slice(0, max) : t;
}

function color(v) {
  const t = s(v).trim();
  if (/^#[0-9a-fA-F]{6}$/.test(t)) return t.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(t)) return ('#' + t[1] + t[1] + t[2] + t[2] + t[3] + t[3]).toLowerCase();
  return '';
}

/** A link people may click: http(s), mailto, or a personal tag ({unsubscribe_url}). */
function link(v) {
  const t = s(v, 2000).trim();
  if (t === '') return '';
  if (/^https?:\/\/[^\s<>"]+$/i.test(t)) return t;
  if (/^mailto:[^\s<>"]+$/i.test(t)) return t;
  if (/^\{[a-z_|. -]+\}$/i.test(t)) return t;
  if (/^[a-z0-9.-]+\.[a-z]{2,}(\/[^\s<>"]*)?$/i.test(t)) return 'https://' + t;
  return '';
}

function imageSrc(v) {
  const t = s(v, 2000).trim();
  return /^https?:\/\/[^\s<>"]+$/i.test(t) ? t : '';
}

function escText(t) {
  return s(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escAttr(t) {
  return escText(t).replace(/"/g, '&quot;');
}

/**
 * Inline rich text reduced to what every email client renders: <b>/<strong>,
 * <i>/<em>, <u>, <s>, <a href>, <br>, and <span style="color:#rrggbb">.
 * Anything else is unwrapped to its text. Entities are kept; stray < and >
 * become entities.
 */
function cleanInline(input) {
  let html = s(input, 20000).replace(/\r\n?/g, '\n');
  // Script, style and comment content is never text.
  html = html.replace(/<(script|style|head|title)[\s\S]*?<\/\1\s*>/gi, '').replace(/<!--[\s\S]*?-->/g, '');
  // Block-level breaks people paste become line breaks.
  html = html.replace(/<\/(p|div|li|h[1-6])\s*>/gi, '<br>').replace(/<(p|div|li|h[1-6])(\s[^>]*)?>/gi, '');
  html = html.replace(/\n/g, '<br>');
  const out = [];
  const open = [];
  const re = /<\s*(\/)?\s*([a-zA-Z0-9]+)([^>]*)>|([^<]+)|(<)/g;
  let m;
  while ((m = re.exec(html)) !== null) {
    if (m[4] !== undefined) {
      out.push(m[4].replace(/>/g, '&gt;'));
      continue;
    }
    if (m[5] !== undefined) {
      out.push('&lt;');
      continue;
    }
    const closing = !!m[1];
    let tag = m[2].toLowerCase();
    const attrs = m[3] || '';
    if (tag === 'strong') tag = 'b';
    if (tag === 'em') tag = 'i';
    if (tag === 'strike' || tag === 'del') tag = 's';
    if (tag === 'br') {
      if (!closing) out.push('<br>');
      continue;
    }
    if (['b', 'i', 'u', 's', 'a', 'span'].indexOf(tag) < 0) continue;
    if (closing) {
      const at = open.lastIndexOf(tag);
      if (at < 0) continue;
      while (open.length > at) out.push('</' + open.pop() + '>');
      continue;
    }
    if (tag === 'a') {
      const hm = /href\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attrs);
      const href = link(hm ? (hm[2] !== undefined ? hm[2] : hm[3] !== undefined ? hm[3] : hm[4]).replace(/&amp;/g, '&') : '');
      if (href === '') continue;
      out.push('<a href="' + escAttr(href) + '">');
      open.push('a');
      continue;
    }
    if (tag === 'span') {
      const cm = /color\s*:\s*(#[0-9a-fA-F]{3,6})/i.exec(attrs);
      const c = cm ? color(cm[1]) : '';
      if (c === '') continue;
      out.push('<span style="color:' + c + '">');
      open.push('span');
      continue;
    }
    out.push('<' + tag + '>');
    open.push(tag);
  }
  while (open.length > 0) out.push('</' + open.pop() + '>');
  let res = out.join('');
  res = res.replace(/(<br>\s*){3,}/g, '<br><br>').replace(/^(\s*<br>)+|(<br>\s*)+$/g, '');
  return res;
}

/** Plain text of inline markup (for the text part, search and previews). */
function textOf(html) {
  return s(html)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<a\s[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_m, href, inner) => {
      const label = inner.replace(/<[^>]+>/g, '');
      return href && href !== label ? label + ' (' + href.replace(/&amp;/g, '&') + ')' : label;
    })
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

function pick(v, values, dflt) {
  return values.indexOf(v) >= 0 ? v : dflt;
}

function idOf(b) {
  const id = s(b && b.id, 20);
  return /^[a-z0-9]{6,20}$/i.test(id) ? id : U().newId().slice(0, 10);
}

function side(c) {
  const x = c && typeof c === 'object' ? c : {};
  return {
    asset: s(x.asset, 20),
    src: imageSrc(x.src || x.url),
    alt: s(x.alt, 300),
    link: link(x.link),
    heading: s(x.heading, 300),
    html: cleanInline(x.html !== undefined ? x.html : x.text),
    button_label: s(x.button_label, 80),
    button_url: link(x.button_url),
  };
}

/** One block made valid, or null when its type is unknown. Old (1.0) shapes are read too. */
function block(raw) {
  if (!raw || typeof raw !== 'object') return null;
  let type = s(raw.type).toLowerCase();
  if (type === 'paragraph') type = 'text';
  if (TYPES.indexOf(type) < 0) return null;
  const b = { id: idOf(raw), type: type };
  const align = pick(s(raw.align).toLowerCase(), ALIGNS, '');
  switch (type) {
    case 'heading':
      b.text = s(textOf(raw.text), 300).replace(/\n+/g, ' ');
      b.level = Math.max(1, Math.min(3, parseInt(raw.level, 10) || 1));
      if (align) b.align = align;
      break;
    case 'text':
      b.html = cleanInline(raw.html !== undefined ? raw.html : raw.text);
      if (align) b.align = align;
      b.size = pick(s(raw.size), SIZES, 'normal');
      break;
    case 'image': {
      b.asset = s(raw.asset, 20);
      b.src = b.asset ? '' : imageSrc(raw.src || raw.url);
      b.alt = s(raw.alt, 300);
      b.link = link(raw.link);
      const w = s(raw.width);
      b.width = w === 'small' ? 'half' : w === 'medium' ? 'wide' : pick(w, WIDTHS, 'full');
      b.align = align || 'center';
      b.caption = s(raw.caption, 300);
      break;
    }
    case 'button':
      b.label = s(raw.label || raw.text, 80) || 'Read more';
      b.url = link(raw.url);
      b.align = align || 'center';
      b.color = color(raw.color || raw.backgroundColor);
      b.text_color = color(raw.text_color || raw.textColor);
      b.full = raw.full === true || raw.full === 'true';
      break;
    case 'quote':
      b.html = cleanInline(raw.html !== undefined ? raw.html : raw.text);
      b.cite = s(raw.cite, 200);
      break;
    case 'list': {
      const items = Array.isArray(raw.items) ? raw.items : s(raw.text).split('\n');
      b.items = items
        .map((x) => cleanInline(s(x).replace(/^\s*([-*•]|\d+[.)])\s+/, '')))
        .filter((x) => x !== '')
        .slice(0, 50);
      b.ordered = raw.ordered === true || raw.ordered === 'true';
      break;
    }
    case 'divider':
      b.style = pick(s(raw.style), ['line', 'dots', 'space'], 'line');
      break;
    case 'spacer': {
      const h = Math.round((parseInt(raw.height, 10) || 24) / 4) * 4;
      b.height = Math.max(8, Math.min(96, h));
      break;
    }
    case 'columns':
      b.left = side(raw.left);
      b.right = side(raw.right);
      break;
    case 'social': {
      const links = Array.isArray(raw.links) ? raw.links : [];
      b.links = links
        .map((l) => ({ network: pick(s(l && l.network).toLowerCase(), NETWORKS, 'website'), url: link(l && l.url) }))
        .filter((l) => l.url !== '')
        .slice(0, 12);
      b.align = align || 'center';
      break;
    }
    case 'html':
      b.html = s(raw.html, 100000);
      break;
  }
  return b;
}

/**
 * A whole block list made valid. Returns { blocks, problems }: problems name
 * each block that was dropped (unknown type) so callers can refuse or report.
 */
function normalize(list) {
  const problems = [];
  const out = [];
  if (!Array.isArray(list)) return { blocks: [], problems: list == null ? [] : ['blocks must be a list'] };
  for (let i = 0; i < list.length; i++) {
    const b = block(list[i]);
    if (!b) {
      problems.push('block ' + (i + 1) + ': unknown type "' + s(list[i] && list[i].type) + '" (one of ' + TYPES.join(', ') + ')');
      continue;
    }
    out.push(b);
  }
  if (out.length > MAX_BLOCKS) problems.push('at most ' + MAX_BLOCKS + ' blocks');
  const seen = {};
  for (const b of out) {
    if (seen[b.id]) b.id = U().newId().slice(0, 10);
    seen[b.id] = true;
  }
  return { blocks: out.slice(0, MAX_BLOCKS), problems: problems };
}

const DESIGN_DEFAULT = {
  background: '#f4f4f5',
  content: '#ffffff',
  text: '#27272a',
  heading: '#18181b',
  link: '#ff4f18',
  button: '#ff4f18',
  button_text: '#ffffff',
  font: 'sans',
  heading_font: 'sans',
  width: 600,
  radius: 8,
  logo: '',
  logo_width: 120,
  header: 'none',
};

function design(raw) {
  const d = raw && typeof raw === 'object' ? raw : {};
  const out = {};
  for (const k of ['background', 'content', 'text', 'heading', 'link', 'button', 'button_text']) {
    // 1.0 names: emailBg, cardBg, textColor, headingColor, buttonBg, buttonTextColor
    const old = { background: 'emailBg', content: 'cardBg', text: 'textColor', heading: 'headingColor', button: 'buttonBg', button_text: 'buttonTextColor' }[k];
    out[k] = color(d[k] !== undefined ? d[k] : old ? d[old] : '') || DESIGN_DEFAULT[k];
  }
  let font = s(d.font || d.fontFamily);
  if (font === 'system') font = 'sans';
  out.font = pick(font, FONTS, 'sans');
  out.heading_font = pick(s(d.heading_font), FONTS, out.font);
  out.width = Math.max(480, Math.min(720, parseInt(d.width, 10) || 600));
  out.radius = Math.max(0, Math.min(24, parseInt(d.radius, 10) >= 0 ? parseInt(d.radius, 10) : 8));
  out.logo = s(d.logo, 20);
  out.logo_width = Math.max(40, Math.min(300, parseInt(d.logo_width, 10) || 120));
  out.header = pick(s(d.header), ['none', 'logo', 'name', 'logo_name'], 'none');
  return out;
}

/** Plain text of a block list (search, previews, the text part's skeleton). */
function plain(blocks) {
  const out = [];
  for (const b of blocks || []) {
    if (b.type === 'heading') out.push(b.text);
    else if (b.type === 'text' || b.type === 'quote' || b.type === 'html') out.push(textOf(b.html));
    else if (b.type === 'list') out.push(b.items.map((x) => textOf(x)).join('\n'));
    else if (b.type === 'button') out.push(b.label);
    else if (b.type === 'columns') out.push([b.left.heading, textOf(b.left.html), b.right.heading, textOf(b.right.html)].filter(Boolean).join('\n'));
  }
  return out.filter((x) => x && x.trim() !== '').join('\n\n');
}

/** Asset ids the blocks use (images, columns, logo). */
function assetsOf(blocks, d) {
  const ids = [];
  const add = (id) => {
    if (id && ids.indexOf(id) < 0) ids.push(id);
  };
  for (const b of blocks || []) {
    if (b.type === 'image') add(b.asset);
    if (b.type === 'columns') {
      add(b.left.asset);
      add(b.right.asset);
    }
  }
  if (d && d.logo) add(d.logo);
  return ids;
}

module.exports = {
  TYPES: TYPES,
  NETWORKS: NETWORKS,
  FONTS: FONTS,
  DESIGN_DEFAULT: DESIGN_DEFAULT,
  normalize: normalize,
  block: block,
  design: design,
  cleanInline: cleanInline,
  textOf: textOf,
  plain: plain,
  assetsOf: assetsOf,
  link: link,
  color: color,
  escText: escText,
  escAttr: escAttr,
};
