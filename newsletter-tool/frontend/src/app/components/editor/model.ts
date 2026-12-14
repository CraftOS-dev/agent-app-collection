/**
 * The editor's model: block types and their defaults, the design with the
 * brand under it, the renderer's sizes (pb_hooks/lib_render.js) so the canvas
 * looks like the sent email, rich text cleaned to what email clients render,
 * and the undo history.
 */
import { useCallback, useRef, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Code, Columns2, Heading, Image, List, Minus, MousePointerClick, MoveVertical, Quote, Share2, Type } from 'lucide-react';
import type { Audience, Block, BlockType, Design, Side } from '../../lib/types.ts';

/* ------------------------------------------------------------ the content */

export type Overrides = Partial<Record<keyof Design, string | number>>;

/** Everything the editor edits, for an issue or a template (unused fields stay as loaded). */
export interface Doc {
  subject: string;
  preheader: string;
  blocks: Block[];
  design: Overrides;
  audience: Audience;
  from_name: string;
  reply_to: string;
  from_email: string;
  web: boolean;
  notes: string;
  name: string;
  about: string;
}

export const EMPTY_DOC: Doc = { subject: '', preheader: '', blocks: [], design: {}, audience: { mode: 'all' }, from_name: '', reply_to: '', from_email: '', web: false, notes: '', name: '', about: '' };

/* ----------------------------------------------------------------- blocks */

export const BLOCKS: { type: BlockType; label: string; icon: LucideIcon }[] = [
  { type: 'heading', label: 'Heading', icon: Heading },
  { type: 'text', label: 'Text', icon: Type },
  { type: 'list', label: 'List', icon: List },
  { type: 'quote', label: 'Quote', icon: Quote },
  { type: 'image', label: 'Image', icon: Image },
  { type: 'button', label: 'Button', icon: MousePointerClick },
  { type: 'columns', label: 'Columns', icon: Columns2 },
  { type: 'social', label: 'Social links', icon: Share2 },
  { type: 'divider', label: 'Divider', icon: Minus },
  { type: 'spacer', label: 'Spacer', icon: MoveVertical },
  { type: 'html', label: 'HTML', icon: Code },
];

export function blockMeta(type: BlockType): { label: string; icon: LucideIcon } {
  return BLOCKS.find((b) => b.type === type) ?? { label: type, icon: Type };
}

/** A block id the server keeps (6-20 letters and digits). */
export function newId(): string {
  const a = new Uint8Array(10);
  crypto.getRandomValues(a);
  return Array.from(a, (x) => 'abcdefghijklmnopqrstuvwxyz0123456789'[x % 36]).join('');
}

export function emptySide(): Side {
  return { asset: '', src: '', alt: '', link: '', heading: '', html: '', button_label: '', button_url: '' };
}

export function makeBlock(type: BlockType): Block {
  const id = newId();
  switch (type) {
    case 'heading':
      return { id, type, text: '', level: 2 };
    case 'text':
      return { id, type, html: '', size: 'normal' };
    case 'list':
      return { id, type, items: [''], ordered: false };
    case 'quote':
      return { id, type, html: '', cite: '' };
    case 'image':
      return { id, type, asset: '', src: '', alt: '', link: '', width: 'full', align: 'center', caption: '' };
    case 'button':
      return { id, type, label: 'Read more', url: '', align: 'center', color: '', text_color: '', full: false };
    case 'columns':
      return { id, type, left: emptySide(), right: emptySide() };
    case 'social':
      return { id, type, links: [], align: 'center' };
    case 'divider':
      return { id, type, style: 'line' };
    case 'spacer':
      return { id, type, height: 24 };
    case 'html':
      return { id, type, html: '' };
  }
}

/** A copy with fresh ids (duplicate). */
export function cloneBlock(b: Block): Block {
  return { ...(JSON.parse(JSON.stringify(b)) as Block), id: newId() };
}

/** Text a block carries, for "is this issue empty" and the checks. */
export function blockText(b: Block): string {
  switch (b.type) {
    case 'heading':
      return b.text;
    case 'text':
    case 'quote':
    case 'html':
      return plainOf(b.html);
    case 'list':
      return b.items.map(plainOf).join(' ');
    case 'button':
      return '';
    case 'columns':
      return [b.left.heading, plainOf(b.left.html), b.right.heading, plainOf(b.right.html)].join(' ');
    default:
      return '';
  }
}

export function isEmptyEmail(blocks: Block[]): boolean {
  return blocks.every((b) => blockText(b).trim() === '' && !(b.type === 'image' && (b.asset !== '' || b.src !== '')));
}

/* ----------------------------------------------------------------- design */

export const DESIGN_DEFAULT: Design = {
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

export const DESIGN_KEYS = Object.keys(DESIGN_DEFAULT) as (keyof Design)[];
export const COLOR_KEYS = ['background', 'content', 'text', 'heading', 'link', 'button', 'button_text'] as const;
export type ColorKey = (typeof COLOR_KEYS)[number];
export const FONTS = ['sans', 'serif', 'mono', 'rounded'] as const;

function hex(v: unknown): string {
  const t = String(v ?? '').trim();
  if (/^#[0-9a-fA-F]{6}$/.test(t)) return t.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(t)) return `#${t[1]}${t[1]}${t[2]}${t[2]}${t[3]}${t[3]}`.toLowerCase();
  return '';
}

function clampInt(v: unknown, lo: number, hi: number, dflt: number): number {
  const n = parseInt(String(v), 10);
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : dflt;
}

/** The design as the server makes it (lib_blocks.design): the brand with the overrides on top. */
export function designOf(brand: Partial<Design> | null | undefined, overrides: Overrides): Design {
  const d = { ...(brand ?? {}), ...overrides } as Record<string, unknown>;
  const out = { ...DESIGN_DEFAULT };
  for (const k of COLOR_KEYS) out[k] = hex(d[k]) || DESIGN_DEFAULT[k];
  const font = String(d.font ?? '');
  out.font = (FONTS as readonly string[]).includes(font) ? (font as Design['font']) : 'sans';
  const hf = String(d.heading_font ?? '');
  out.heading_font = (FONTS as readonly string[]).includes(hf) ? (hf as Design['font']) : out.font;
  out.width = clampInt(d.width, 480, 720, 600);
  out.radius = d.radius === undefined || d.radius === '' ? 8 : clampInt(d.radius, 0, 24, 8);
  out.logo = String(d.logo ?? '').slice(0, 20);
  out.logo_width = clampInt(d.logo_width, 40, 300, 120);
  const h = String(d.header ?? '');
  out.header = ['none', 'logo', 'name', 'logo_name'].includes(h) ? (h as Design['header']) : 'none';
  return out;
}

/* ---------------------------------------- the renderer's numbers (lib_render) */

export const FONT_STACK: Record<Design['font'], string> = {
  sans: "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif",
  serif: "Georgia,'Times New Roman',Times,serif",
  mono: "'SFMono-Regular',Menlo,Consolas,'Liberation Mono',monospace",
  rounded: "'Trebuchet MS','Segoe UI',Helvetica,Arial,sans-serif",
};
export const FONT_WORD: Record<Design['font'], string> = { sans: 'Sans serif', serif: 'Serif', mono: 'Monospace', rounded: 'Rounded' };
export const TEXT_PX = { small: 14, normal: 16, large: 18 } as const;
export const HEAD_PX = { 1: 28, 2: 22, 3: 18 } as const;
export const NETWORKS = ['website', 'x', 'linkedin', 'instagram', 'facebook', 'youtube', 'tiktok', 'github', 'bluesky', 'threads', 'mastodon', 'email'] as const;
export const NETWORK_LABEL: Record<string, string> = { website: 'Website', x: 'X', linkedin: 'LinkedIn', instagram: 'Instagram', facebook: 'Facebook', youtube: 'YouTube', tiktok: 'TikTok', github: 'GitHub', bluesky: 'Bluesky', threads: 'Threads', mastodon: 'Mastodon', email: 'Email' };

/** A colour between two #rrggbb colours (t of the way from b to a), as the renderer mixes them. */
export function mix(a: string, b: string, t: number): string {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return `#${pa.map((x, i) => Math.round((pb[i] ?? 0) + (x - (pb[i] ?? 0)) * t).toString(16).padStart(2, '0')).join('')}`;
}

/* ------------------------------------------------------------- rich text */

export function escText(t: string): string {
  return t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** A link people may click: http(s) or mailto (a bare domain gets https://). '' when not one. */
export function cleanLink(v: string): string {
  const t = v.trim();
  if (t === '') return '';
  if (/^https?:\/\/[^\s<>"]+$/i.test(t)) return t;
  if (/^mailto:[^\s<>"]+$/i.test(t)) return t;
  if (/^\{[a-z_|. -]+\}$/i.test(t)) return t;
  if (/^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/i.test(t)) return `mailto:${t}`;
  if (/^[a-z0-9.-]+\.[a-z]{2,}(\/[^\s<>"]*)?$/i.test(t)) return `https://${t}`;
  return '';
}

function rgbToHex(v: string): string {
  const m = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(v);
  if (m === null) return hex(v);
  return `#${[m[1], m[2], m[3]].map((x) => Number(x).toString(16).padStart(2, '0')).join('')}`;
}

/**
 * A contentEditable's markup reduced to what the server keeps (lib_blocks
 * cleanInline): b i u s, a href, br, span color as #hex. Divs and paragraphs
 * the browser makes become line breaks. `plainColor`: spans in this colour
 * are the text's own colour and are dropped.
 */
/* ---------------------------------------------------------- personal tags */

const TAG_LABEL: Record<string, string> = { first_name: 'First name', last_name: 'Last name', name: 'Full name', email: 'Email address', newsletter: 'Newsletter name' };
const ONE_TAG = /^\{([a-z][a-z0-9_]*)(?:\|([^{}]*))?\}$/i;
const ANY_TAG = /\{[a-z][a-z0-9_]*(?:\|[^{}<>]*)?\}/gi;

export function isTag(s: string): boolean {
  return ONE_TAG.test(s);
}

export function hasTag(s: string): boolean {
  return new RegExp(ANY_TAG.source, 'i').test(s);
}

const attr = (s: string): string => escText(s).replace(/"/g, '&quot;');

/** A tag as the editor shows it: a small chip with the field's name (the fallback in its tooltip). */
export function chipHtml(tag: string): string {
  const m = ONE_TAG.exec(tag);
  if (m === null) return escText(tag);
  const key = m[1] ?? '';
  const fb = m[2] ?? '';
  const label = TAG_LABEL[key.toLowerCase()] ?? key.replace(/_/g, ' ');
  const title = fb !== '' ? `${label}, or “${fb}” when empty` : label;
  return `<span class="nl-tagchip" contenteditable="false" data-tag="${attr(tag)}" title="${attr(title)}">${escText(label)}</span>`;
}

/** Tags in (escaped) HTML text become chips; markup and attributes are left alone. */
export function withChips(html: string): string {
  const unesc = (t: string): string => t.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  return html
    .split(/(<[^>]*>)/)
    .map((part) => (part.startsWith('<') ? part : part.replace(ANY_TAG, (t) => chipHtml(unesc(t)))))
    .join('');
}

/** The plain text of an editable, chips read back as their tags. */
export function editableText(root: Node): string {
  let out = '';
  const walk = (node: Node): void => {
    node.childNodes.forEach((n, i) => {
      if (n.nodeType === Node.TEXT_NODE) {
        out += n.textContent ?? '';
        return;
      }
      if (n.nodeType !== Node.ELEMENT_NODE) return;
      const el = n as HTMLElement;
      const dt = el.getAttribute('data-tag');
      if (dt !== null) {
        out += dt;
        return;
      }
      const tag = el.tagName.toLowerCase();
      if (tag === 'br') {
        out += '\n';
        return;
      }
      if ((tag === 'div' || tag === 'p') && i > 0 && !out.endsWith('\n')) out += '\n';
      walk(el);
    });
  };
  walk(root);
  return out;
}

export function cleanHtml(root: Node, plainColor = ''): string {
  const out: string[] = [];
  const walk = (node: Node): void => {
    node.childNodes.forEach((n, i) => {
      if (n.nodeType === Node.TEXT_NODE) {
        out.push(escText((n.textContent ?? '').replace(/ /g, ' ')));
        return;
      }
      if (n.nodeType !== Node.ELEMENT_NODE) return;
      const el = n as HTMLElement;
      const dt = el.getAttribute('data-tag');
      if (dt !== null) {
        out.push(escText(dt));
        return;
      }
      const tag = el.tagName.toLowerCase();
      if (tag === 'br') {
        out.push('<br>');
        return;
      }
      if (tag === 'div' || tag === 'p' || tag === 'li' || /^h[1-6]$/.test(tag)) {
        // A new line starts before a block that follows something.
        if (out.length > 0 && out[out.length - 1] !== '<br>' && i > 0) out.push('<br>');
        walk(el);
        return;
      }
      const wrap: string[] = [];
      const style = el.getAttribute('style') ?? '';
      if (tag === 'b' || tag === 'strong' || /font-weight\s*:\s*(bold|[6-9]00)/i.test(style)) wrap.push('b');
      if (tag === 'i' || tag === 'em' || /font-style\s*:\s*italic/i.test(style)) wrap.push('i');
      if (tag === 'u' || /text-decoration[^;]*underline/i.test(style)) wrap.push('u');
      if (tag === 's' || tag === 'strike' || tag === 'del' || /text-decoration[^;]*line-through/i.test(style)) wrap.push('s');
      let color = '';
      const cm = /(?:^|;)\s*color\s*:\s*([^;]+)/i.exec(style);
      if (cm?.[1] !== undefined) color = rgbToHex(cm[1]);
      if (tag === 'font' && el.getAttribute('color')) color = rgbToHex(el.getAttribute('color') ?? '');
      if (color !== '' && color === plainColor) color = '';
      let href = '';
      if (tag === 'a') href = cleanLink(el.getAttribute('href') ?? '');
      if (href !== '') out.push(`<a href="${escText(href).replace(/"/g, '&quot;')}">`);
      if (color !== '') out.push(`<span style="color:${color}">`);
      for (const w of wrap) out.push(`<${w}>`);
      walk(el);
      for (const w of [...wrap].reverse()) out.push(`</${w}>`);
      if (color !== '') out.push('</span>');
      if (href !== '') out.push('</a>');
    });
  };
  walk(root);
  return out
    .join('')
    .replace(/<(b|i|u|s)><\/\1>/g, '')
    .replace(/(<br>\s*){3,}/g, '<br><br>')
    .replace(/^(\s*<br>)+|(<br>\s*)+$/g, '')
    .replace(/^\s+$/, '');
}

export function htmlFromText(text: string): string {
  return escText(text).replace(/\r?\n/g, '<br>');
}

export function plainOf(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

/** Raw HTML for showing on the canvas: no scripts, frames, handlers or javascript: links. */
export function safeHtml(html: string): string {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  doc.querySelectorAll('script,iframe,object,embed,link,meta,style,base,form').forEach((n) => n.remove());
  doc.querySelectorAll('*').forEach((el) => {
    for (const a of Array.from(el.attributes)) {
      if (/^on/i.test(a.name) || (/^(href|src|action|xlink:href)$/i.test(a.name) && /^\s*(javascript|data):/i.test(a.value))) el.removeAttribute(a.name);
    }
  });
  return doc.body.innerHTML;
}

/* ----------------------------------------------------------------- history */

export interface HistoryApi<T> {
  present: T;
  canUndo: boolean;
  canRedo: boolean;
  /** Counts the person's own changes (autosave watches it). */
  version: number;
  change: (fn: (d: T) => T, key?: string) => void;
  /** A change from elsewhere (the agent, a reload): a step that is not saved back. */
  replace: (next: T, asStep: boolean) => void;
  /** Adjust what is shown without a step or a save (the server's cleaned blocks). */
  patch: (fn: (d: T) => T) => void;
  undo: () => void;
  redo: () => void;
  /** The next change starts a new undo step. */
  breakStep: () => void;
}

/**
 * Undo and redo over the whole content. Typing with the same key merges into
 * one step until a pause of a second.
 */
export function useHistory<T>(initial: T): HistoryApi<T> {
  const [s, setS] = useState<{ past: T[]; present: T; future: T[]; version: number }>({ past: [], present: initial, future: [], version: 0 });
  const last = useRef<{ key: string | null; at: number }>({ key: null, at: 0 });
  const change = useCallback((fn: (d: T) => T, key?: string) => {
    const now = Date.now();
    const merge = key !== undefined && key === last.current.key && now - last.current.at < 1000;
    last.current = { key: key ?? null, at: now };
    setS((st) => {
      const next = fn(st.present);
      if (next === st.present) return st;
      return merge ? { ...st, present: next, future: [], version: st.version + 1 } : { past: [...st.past.slice(-149), st.present], present: next, future: [], version: st.version + 1 };
    });
  }, []);
  const replace = useCallback((next: T, asStep: boolean) => {
    last.current = { key: null, at: 0 };
    setS((st) => (asStep ? { ...st, past: [...st.past.slice(-149), st.present], present: next, future: [] } : { past: [], present: next, future: [], version: st.version }));
  }, []);
  const patch = useCallback((fn: (d: T) => T) => setS((st) => ({ ...st, present: fn(st.present) })), []);
  const undo = useCallback(() => {
    last.current = { key: null, at: 0 };
    setS((st) => {
      const prev = st.past[st.past.length - 1];
      if (prev === undefined) return st;
      return { past: st.past.slice(0, -1), present: prev, future: [st.present, ...st.future], version: st.version + 1 };
    });
  }, []);
  const redo = useCallback(() => {
    last.current = { key: null, at: 0 };
    setS((st) => {
      const next = st.future[0];
      if (next === undefined) return st;
      return { past: [...st.past, st.present], present: next, future: st.future.slice(1), version: st.version + 1 };
    });
  }, []);
  const breakStep = useCallback(() => {
    last.current = { key: null, at: 0 };
  }, []);
  return { present: s.present, canUndo: s.past.length > 0, canRedo: s.future.length > 0, version: s.version, change, replace, patch, undo, redo, breakStep };
}
