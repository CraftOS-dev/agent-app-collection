/// <reference path="../pb_data/types.d.ts" />
/**
 * Blocks -> the email people receive: an HTML part built the way email
 * clients need it (tables, inline styles, a 600px column that shrinks on
 * phones, bulletproof buttons, hidden preview text) and a plain-text part.
 *
 * One renderer for everything: the editor's preview, test emails, the send
 * itself, the agent's campaigns.preview and the public web copy. Personal
 * tags are filled per recipient: {first_name}, {first_name|there} (a fallback
 * after the bar), {last_name}, {name}, {email}, any custom field {company},
 * and {unsubscribe_url}. 1.0's {firstName}-style tags are read too.
 *
 * opts:
 *   subject, preheader, blocks, design         the content (blocks already normalized)
 *   settings                                    { newsletter_name, org_name, org_address, footer_note, sender_name }
 *   person                                      { first_name, last_name, email, fields } or null (preview: sample)
 *   image(assetId) -> { src, cid?, dir?, name? } how an uploaded image is reached (hosted URL or inline attachment)
 *   links: { unsubscribe, web, open, click(url) -> url }   per-recipient links (any may be '')
 * returns { html, text, inline: [{ cid, dir, name }], bytes }
 */

function B() {
  return require(`${__hooks}/lib_blocks.js`);
}

const FONT_STACK = {
  sans: "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif",
  serif: "Georgia,'Times New Roman',Times,serif",
  mono: "'SFMono-Regular',Menlo,Consolas,'Liberation Mono',monospace",
  rounded: "'Trebuchet MS','Segoe UI',Helvetica,Arial,sans-serif",
};
const TEXT_PX = { small: 14, normal: 16, large: 18 };
const HEAD_PX = { 1: 28, 2: 22, 3: 18 };
const NETWORK_LABEL = { website: 'Website', x: 'X', linkedin: 'LinkedIn', instagram: 'Instagram', facebook: 'Facebook', youtube: 'YouTube', tiktok: 'TikTok', github: 'GitHub', bluesky: 'Bluesky', threads: 'Threads', mastodon: 'Mastodon', email: 'Email' };

function esc(t) {
  return B().escText(t);
}

function escAttr(t) {
  return B().escAttr(t);
}

/* ------------------------------------------------------- personal tags */

const LEGACY = { firstName: 'first_name', lastName: 'last_name', fullName: 'name', unsubscribeUrl: 'unsubscribe_url' };

function tagValue(key, ctx) {
  const k = LEGACY[key] || key;
  const p = ctx.person;
  if (k === 'first_name') return p ? p.first_name : '';
  if (k === 'last_name') return p ? p.last_name : '';
  if (k === 'name') return p ? [p.first_name, p.last_name].filter(Boolean).join(' ') : '';
  if (k === 'email') return p ? p.email : '';
  if (k === 'unsubscribe_url') return ctx.links.unsubscribe || '';
  if (k === 'newsletter') return ctx.settings.newsletter_name || '';
  if (p && p.fields && Object.prototype.hasOwnProperty.call(p.fields, k)) return String(p.fields[k] == null ? '' : p.fields[k]);
  return null;
}

/**
 * Fill {tag} and {tag|fallback} in text. `html` true escapes the values.
 * Unknown tags stay as written, so a typo shows in the preview.
 */
function fill(text, ctx, html) {
  return String(text == null ? '' : text).replace(/\{([a-zA-Z_][a-zA-Z0-9_]*)(\|([^{}]*))?\}/g, (m, key, _bar, fb) => {
    const v = tagValue(key, ctx);
    if (v === null) return m;
    const out = v !== '' ? v : fb !== undefined ? fb : '';
    return html ? esc(out) : out;
  });
}

/** Tags used in a text that no recipient value answers (for the pre-send check). */
function unknownTags(text, fieldNames) {
  const known = ['first_name', 'last_name', 'name', 'email', 'unsubscribe_url', 'newsletter'].concat(Object.keys(LEGACY)).concat(fieldNames || []);
  const out = [];
  String(text || '').replace(/\{([a-zA-Z_][a-zA-Z0-9_]*)(\|[^{}]*)?\}/g, (m, key) => {
    if (known.indexOf(key) < 0 && out.indexOf(m) < 0) out.push(m);
    return m;
  });
  return out;
}

/* --------------------------------------------------------------- blocks */

function linkStyle(d) {
  return 'color:' + d.link + ';text-decoration:underline;';
}

/** Inline markup with tags filled and links styled (and tracked when asked). */
function rich(html, ctx, d) {
  let out = fill(html, ctx, false);
  out = out.replace(/<a href="([^"]*)">/g, (_m, href) => {
    const url = href.replace(/&amp;/g, '&');
    return '<a href="' + escAttr(ctx.click(url)) + '" style="' + linkStyle(d) + '" target="_blank">';
  });
  return out;
}

function imageTag(ref, alt, widthPx, ctx, extraStyle) {
  if (!ref) return '';
  return (
    '<img src="' +
    escAttr(ref) +
    '" alt="' +
    escAttr(alt) +
    '" width="' +
    widthPx +
    '" style="display:block;width:100%;max-width:' +
    widthPx +
    'px;height:auto;border:0;outline:none;text-decoration:none;' +
    (extraStyle || '') +
    '">'
  );
}

/** The src for an image block side: an uploaded asset or an https URL. */
function srcOf(asset, src, ctx) {
  if (asset) {
    const r = ctx.image(asset);
    if (!r) return '';
    if (r.cid) {
      if (!ctx.inline.some((x) => x.cid === r.cid)) ctx.inline.push({ cid: r.cid, dir: r.dir, name: r.name, type: r.type || '' });
      return 'cid:' + r.cid;
    }
    return r.src || '';
  }
  return src || '';
}

function wrapLink(inner, url, ctx) {
  if (!url) return inner;
  return '<a href="' + escAttr(ctx.click(fill(url, ctx, false))) + '" target="_blank" style="text-decoration:none;">' + inner + '</a>';
}

function button(label, url, color, textColor, full, align, ctx, d) {
  const bg = color || d.button;
  const fg = textColor || d.button_text;
  const href = escAttr(ctx.click(fill(url || '#', ctx, false)));
  const radius = Math.min(d.radius, 24);
  const width = full ? ' width="100%"' : '';
  return (
    '<table role="presentation" border="0" cellpadding="0" cellspacing="0"' +
    width +
    ' align="' +
    (align === 'left' ? 'left' : align === 'right' ? 'right' : 'center') +
    '" style="margin:0 auto;"><tr><td align="center" bgcolor="' +
    bg +
    '" style="border-radius:' +
    radius +
    'px;background:' +
    bg +
    ';">' +
    '<a href="' +
    href +
    '" target="_blank" style="display:' +
    (full ? 'block' : 'inline-block') +
    ';padding:13px 26px;font-family:' +
    FONT_STACK[d.font] +
    ';font-size:16px;font-weight:600;line-height:20px;color:' +
    fg +
    ';text-decoration:none;border-radius:' +
    radius +
    'px;">' +
    esc(fill(label, ctx, false)) +
    '</a></td></tr></table>'
  );
}

function row(inner, pad) {
  return '<tr><td style="padding:' + (pad || '0 32px 20px 32px') + ';" class="nl-pad">' + inner + '</td></tr>\n';
}

function renderBlock(b, ctx, d, inner) {
  const font = 'font-family:' + FONT_STACK[d.font] + ';';
  const hfont = 'font-family:' + FONT_STACK[d.heading_font] + ';';
  switch (b.type) {
    case 'heading': {
      const px = HEAD_PX[b.level] || 28;
      return row(
        '<h' +
          b.level +
          ' style="margin:0;' +
          hfont +
          'font-size:' +
          px +
          'px;line-height:' +
          Math.round(px * 1.25) +
          'px;font-weight:700;color:' +
          d.heading +
          ';text-align:' +
          (b.align || 'left') +
          ';">' +
          esc(fill(b.text, ctx, false)) +
          '</h' +
          b.level +
          '>',
      );
    }
    case 'text': {
      if (!b.html) return '';
      const px = TEXT_PX[b.size] || 16;
      return row('<div style="margin:0;' + font + 'font-size:' + px + 'px;line-height:' + Math.round(px * 1.6) + 'px;color:' + d.text + ';text-align:' + (b.align || 'left') + ';">' + rich(b.html, ctx, d) + '</div>');
    }
    case 'image': {
      const src = srcOf(b.asset, b.src, ctx);
      if (!src) return '';
      const w = b.width === 'half' ? Math.round(inner / 2) : b.width === 'wide' ? Math.round(inner * 0.8) : inner;
      const img = wrapLink(imageTag(src, b.alt, w, ctx, 'border-radius:' + Math.min(d.radius, 12) + 'px;'), b.link, ctx);
      const cap = b.caption ? '<div style="' + font + 'font-size:13px;line-height:18px;color:' + d.text + ';opacity:0.75;padding-top:8px;text-align:' + b.align + ';">' + esc(fill(b.caption, ctx, false)) + '</div>' : '';
      // The width attribute is for Outlook; the CSS width lets the table shrink on a phone
      // (a fixed-width table inside an auto table would otherwise hold the email at full width).
      return row('<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="' + w + '" align="' + b.align + '" style="width:100%;max-width:' + w + 'px;"><tr><td>' + img + cap + '</td></tr></table>');
    }
    case 'button':
      return row(button(b.label, b.url, b.color, b.text_color, b.full, b.align, ctx, d), '4px 32px 24px 32px');
    case 'quote':
      return row(
        '<div style="margin:0;padding:4px 12px;text-align:center;' +
          font +
          'font-size:19px;line-height:29px;font-style:italic;color:' +
          d.heading +
          ';"><div style="font-family:Georgia,serif;font-size:44px;line-height:30px;font-style:normal;color:' +
          d.link +
          ';">&ldquo;</div>' +
          rich(b.html, ctx, d) +
          (b.cite ? '<div style="font-size:14px;line-height:20px;font-style:normal;color:' + d.text + ';padding-top:6px;">' + esc(fill(b.cite, ctx, false)) + '</div>' : '') +
          '</div>',
      );
    case 'list': {
      if (b.items.length === 0) return '';
      const tag = b.ordered ? 'ol' : 'ul';
      const items = b.items.map((x) => '<li style="margin:0 0 8px 0;">' + rich(x, ctx, d) + '</li>').join('');
      return row('<' + tag + ' style="margin:0;padding:0 0 0 24px;' + font + 'font-size:16px;line-height:26px;color:' + d.text + ';">' + items + '</' + tag + '>');
    }
    case 'divider':
      if (b.style === 'space') return row('<div style="height:16px;line-height:16px;font-size:1px;">&nbsp;</div>', '0 32px 8px 32px');
      return row('<div style="height:1px;line-height:1px;font-size:1px;border-top:1px ' + (b.style === 'dots' ? 'dotted' : 'solid') + ' ' + mix(d.text, d.content, 0.18) + ';">&nbsp;</div>', '8px 32px 24px 32px');
    case 'spacer':
      return row('<div style="height:' + b.height + 'px;line-height:' + b.height + 'px;font-size:1px;">&nbsp;</div>', '0');
    case 'columns':
      return row(columns(b, ctx, d, inner));
    case 'social': {
      if (b.links.length === 0) return '';
      const parts = b.links.map((l) => '<a href="' + escAttr(ctx.click(l.url)) + '" target="_blank" style="' + font + 'font-size:14px;line-height:20px;color:' + d.link + ';text-decoration:none;font-weight:600;">' + esc(NETWORK_LABEL[l.network] || 'Link') + '</a>');
      return row('<div style="text-align:' + b.align + ';">' + parts.join('<span style="color:' + mix(d.text, d.content, 0.4) + ';padding:0 10px;">&middot;</span>') + '</div>');
    }
    case 'html':
      return row(fill(b.html, ctx, false));
    default:
      return '';
  }
}

function columns(b, ctx, d, inner) {
  const font = 'font-family:' + FONT_STACK[d.font] + ';';
  const half = Math.floor((inner - 24) / 2);
  const cell = (c) => {
    const src = srcOf(c.asset, c.src, ctx);
    const parts = [];
    if (src) parts.push(wrapLink(imageTag(src, c.alt, half, ctx, 'border-radius:' + Math.min(d.radius, 12) + 'px;'), c.link, ctx));
    if (c.heading) parts.push('<div style="' + font + 'font-size:18px;line-height:24px;font-weight:700;color:' + d.heading + ';padding-top:' + (src ? 12 : 0) + 'px;">' + esc(fill(c.heading, ctx, false)) + '</div>');
    if (c.html) parts.push('<div style="' + font + 'font-size:15px;line-height:24px;color:' + d.text + ';padding-top:6px;">' + rich(c.html, ctx, d) + '</div>');
    if (c.button_label && c.button_url) parts.push('<div style="padding-top:12px;">' + button(c.button_label, c.button_url, '', '', false, 'left', ctx, d) + '</div>');
    return parts.join('');
  };
  const left = cell(b.left);
  const right = cell(b.right);
  return (
    '<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%"><tr>' +
    '<td class="nl-col" width="' +
    half +
    '" valign="top" style="width:' +
    half +
    'px;vertical-align:top;">' +
    left +
    '</td><td class="nl-gap" width="24" style="width:24px;font-size:1px;">&nbsp;</td>' +
    '<td class="nl-col" width="' +
    half +
    '" valign="top" style="width:' +
    half +
    'px;vertical-align:top;">' +
    right +
    '</td></tr></table>'
  );
}

/** A colour between two #rrggbb colours (t of the way from b to a). */
function mix(a, b, t) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  const out = pa.map((x, i) => Math.round(pb[i] + (x - pb[i]) * t));
  return '#' + out.map((x) => ('0' + x.toString(16)).slice(-2)).join('');
}

/* ------------------------------------------------------------------ text */

function textBlock(b, ctx) {
  const T = (h) => B().textOf(fill(h, ctx, false));
  switch (b.type) {
    case 'heading':
      return fill(b.text, ctx, false).toUpperCase();
    case 'text':
      return T(b.html);
    case 'quote':
      return '"' + T(b.html) + '"' + (b.cite ? '\n- ' + fill(b.cite, ctx, false) : '');
    case 'list':
      return b.items.map((x, i) => (b.ordered ? i + 1 + '. ' : '- ') + T(x)).join('\n');
    case 'button':
      return fill(b.label, ctx, false) + ': ' + fill(b.url, ctx, false);
    case 'image':
      return b.link ? (b.alt || 'Image') + ': ' + b.link : b.alt ? '[' + b.alt + ']' : '';
    case 'divider':
      return '----';
    case 'columns':
      return [b.left, b.right]
        .map((c) => [c.heading ? fill(c.heading, ctx, false) : '', c.html ? T(c.html) : '', c.button_label && c.button_url ? fill(c.button_label, ctx, false) + ': ' + fill(c.button_url, ctx, false) : ''].filter(Boolean).join('\n'))
        .filter(Boolean)
        .join('\n\n');
    case 'social':
      return b.links.map((l) => (NETWORK_LABEL[l.network] || 'Link') + ': ' + l.url).join('\n');
    case 'html':
      return T(b.html.replace(/<\/(p|div|tr|h[1-6]|li)>/gi, '\n'));
    default:
      return '';
  }
}

/* ----------------------------------------------------------------- email */

function render(opts) {
  const d = opts.design;
  const settings = opts.settings || {};
  const links = opts.links || {};
  const ctx = {
    person: opts.person,
    settings: settings,
    links: links,
    image: opts.image || (() => null),
    click: links.click || ((u) => u),
    inline: [],
  };
  const inner = d.width - 64;
  const font = FONT_STACK[d.font];
  const body = [];

  // Header: logo and/or the newsletter's name.
  if (d.header !== 'none') {
    const parts = [];
    if ((d.header === 'logo' || d.header === 'logo_name') && d.logo) {
      const src = srcOf(d.logo, '', ctx);
      if (src) parts.push('<img src="' + escAttr(src) + '" alt="' + escAttr(settings.newsletter_name || 'Logo') + '" width="' + d.logo_width + '" style="display:inline-block;width:' + d.logo_width + 'px;max-width:100%;height:auto;border:0;">');
    }
    if ((d.header === 'name' || d.header === 'logo_name') && settings.newsletter_name) {
      parts.push('<div style="font-family:' + FONT_STACK[d.heading_font] + ';font-size:20px;line-height:26px;font-weight:700;color:' + d.heading + ';padding-top:' + (parts.length ? 10 : 0) + 'px;">' + esc(settings.newsletter_name) + '</div>');
    }
    if (parts.length) body.push(row('<div style="text-align:center;">' + parts.join('') + '</div>', '28px 32px 8px 32px'));
  }
  body.push('<tr><td style="height:28px;line-height:28px;font-size:1px;">&nbsp;</td></tr>\n');
  for (const b of opts.blocks || []) body.push(renderBlock(b, ctx, d, inner));

  // Footer: why they get it, who sends it, the way out.
  const foot = [];
  const who = [settings.org_name, settings.org_address].filter((x) => x && String(x).trim() !== '').map((x) => esc(x));
  if (settings.footer_note) foot.push(esc(fill(settings.footer_note, ctx, false)));
  if (who.length) foot.push(who.join(' &middot; '));
  const actions = [];
  if (links.web) actions.push('<a href="' + escAttr(links.web) + '" style="color:inherit;text-decoration:underline;">View in browser</a>');
  if (links.unsubscribe) actions.push('<a href="' + escAttr(links.unsubscribe) + '" style="color:inherit;text-decoration:underline;">Unsubscribe</a>');
  if (actions.length) foot.push(actions.join(' &nbsp;&middot;&nbsp; '));
  const muted = mix(d.text, d.background, 0.62);
  const preheader = fill(opts.preheader || '', ctx, false);
  // Filler after the preview text keeps the body from showing after it in the inbox list.
  const filler = preheader ? new Array(60).join('&#847;&zwnj;&nbsp;') : '';

  const html =
    '<!DOCTYPE html>\n<html lang="en" xmlns="http://www.w3.org/1999/xhtml">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1">\n<meta name="x-apple-disable-message-reformatting">\n<meta name="color-scheme" content="light">\n<meta name="supported-color-schemes" content="light">\n<title>' +
    esc(fill(opts.subject || '', ctx, false)) +
    '</title>\n<style>\n  body{margin:0;padding:0;-webkit-text-size-adjust:100%;}\n  table{border-collapse:collapse;}\n  img{-ms-interpolation-mode:bicubic;}\n  a{color:' +
    d.link +
    ';}\n  @media only screen and (max-width:620px){\n    .nl-wrap{width:100%!important;}\n    .nl-pad{padding-left:20px!important;padding-right:20px!important;}\n    .nl-col{display:block!important;width:100%!important;padding-bottom:16px;}\n    .nl-gap{display:none!important;}\n  }\n</style>\n</head>\n<body style="margin:0;padding:0;background:' +
    d.background +
    ';">\n' +
    (preheader ? '<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:' + d.background + ';opacity:0;">' + esc(preheader) + filler + '</div>\n' : '') +
    '<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" bgcolor="' +
    d.background +
    '" style="background:' +
    d.background +
    ';">\n<tr><td align="center" style="padding:24px 12px;">\n<!--[if mso]><table role="presentation" width="' +
    d.width +
    '" align="center"><tr><td><![endif]-->\n<table role="presentation" class="nl-wrap" width="' +
    d.width +
    '" border="0" cellpadding="0" cellspacing="0" bgcolor="' +
    d.content +
    '" style="width:' +
    d.width +
    'px;max-width:100%;background:' +
    d.content +
    ';border-radius:' +
    d.radius +
    'px;">\n' +
    body.join('') +
    '<tr><td style="height:12px;line-height:12px;font-size:1px;">&nbsp;</td></tr>\n</table>\n' +
    (foot.length
      ? '<table role="presentation" class="nl-wrap" width="' +
        d.width +
        '" border="0" cellpadding="0" cellspacing="0" style="width:' +
        d.width +
        'px;max-width:100%;"><tr><td class="nl-pad" style="padding:20px 32px 8px 32px;font-family:' +
        font +
        ';font-size:12px;line-height:19px;color:' +
        muted +
        ';text-align:center;">' +
        foot.join('<br>') +
        '</td></tr></table>\n'
      : '') +
    '<!--[if mso]></td></tr></table><![endif]-->\n</td></tr>\n</table>\n' +
    (links.open ? '<img src="' + escAttr(links.open) + '" width="1" height="1" alt="" style="display:block;width:1px;height:1px;border:0;">\n' : '') +
    '</body>\n</html>\n';

  // Plain-text part.
  const lines = [];
  if (settings.newsletter_name && d.header !== 'none') lines.push(settings.newsletter_name, '');
  for (const b of opts.blocks || []) {
    const t = textBlock(b, ctx);
    if (t && t.trim() !== '') lines.push(t.trim(), '');
  }
  lines.push('--');
  if (settings.footer_note) lines.push(fill(settings.footer_note, ctx, false));
  const whoText = [settings.org_name, settings.org_address].filter((x) => x && String(x).trim() !== '');
  if (whoText.length) lines.push(whoText.join(' - '));
  if (links.web) lines.push('View in browser: ' + links.web);
  if (links.unsubscribe) lines.push('Unsubscribe: ' + links.unsubscribe);
  const text = lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';

  return { html: html, text: text, inline: ctx.inline, bytes: html.length };
}

module.exports = { render: render, fill: fill, unknownTags: unknownTags, FONT_STACK: FONT_STACK, NETWORK_LABEL: NETWORK_LABEL };
