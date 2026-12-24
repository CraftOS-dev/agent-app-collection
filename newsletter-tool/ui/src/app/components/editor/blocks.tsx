/**
 * Each block as the email shows it, edited in place. Sizes, spacing and the
 * button come from the renderer (pb_hooks/lib_render.js), so the canvas is
 * what people receive.
 */
import { useLayoutEffect, useRef } from 'react';
import type { CSSProperties } from 'react';
import { Plus } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import type { Block, Design, Side } from '../../lib/types.ts';
import { Textarea } from '../ui.tsx';
import { useEditor } from './context.tsx';
import { ImageDrop } from './images.tsx';
import { cleanHtml, FONT_STACK, HEAD_PX, mix, NETWORK_LABEL, safeHtml, TEXT_PX } from './model.ts';
import { Editable, focusEnd } from './RichText.tsx';

type B<T extends Block['type']> = Extract<Block, { type: T }>;

/** Rows' padding as the renderer sets it (top, bottom). */
export function rowPadding(b: Block): [number, number] {
  if (b.type === 'button') return [4, 24];
  if (b.type === 'divider') return b.style === 'space' ? [0, 8] : [8, 24];
  if (b.type === 'spacer') return [0, 0];
  return [0, 20];
}

export function linkVars(d: Design): CSSProperties {
  return { ['--lk' as string]: d.link } as CSSProperties;
}
const LINKS = '[&_a]:text-[var(--lk)] [&_a]:underline';

/** The bulletproof button's look. */
export function buttonStyle(d: Design, color: string, text: string, full: boolean): CSSProperties {
  const radius = Math.min(d.radius, 24);
  return {
    display: full ? 'block' : 'inline-block',
    width: full ? '100%' : undefined,
    boxSizing: 'border-box',
    padding: '13px 26px',
    fontFamily: FONT_STACK[d.font],
    fontSize: 16,
    fontWeight: 600,
    lineHeight: '20px',
    color: text || d.button_text,
    background: color || d.button,
    borderRadius: radius,
    textAlign: 'center',
  };
}

function Heading({ b }: { b: B<'heading'> }): React.JSX.Element {
  const { design: d, setBlock, select } = useEditor();
  const px = HEAD_PX[b.level];
  return (
    <Editable
      label={`Heading ${b.level}`}
      singleLine
      value={b.text}
      placeholder="Heading"
      onFocus={() => select(b.id)}
      onChange={(v) => setBlock(b.id, (x) => ({ ...(x as B<'heading'>), text: v }), `${b.id}:text`)}
      style={{ margin: 0, fontFamily: FONT_STACK[d.heading_font], fontSize: px, lineHeight: `${Math.round(px * 1.25)}px`, fontWeight: 700, color: d.heading, textAlign: b.align ?? 'left' }}
    />
  );
}

function Text({ b, index }: { b: B<'text'>; index: number }): React.JSX.Element {
  const { design: d, setBlock, select, openInsert } = useEditor();
  const px = TEXT_PX[b.size];
  const el = useRef<HTMLDivElement | null>(null);
  return (
    <Editable
      label="Text"
      rich
      elRef={(x) => (el.current = x)}
      value={b.html}
      placeholder="Write something, or type / for a block"
      plainColor={d.text}
      onFocus={() => select(b.id)}
      onKeyDown={(e) => {
        if (e.key === '/' && b.html.trim() === '' && el.current !== null) {
          e.preventDefault();
          openInsert(el.current, index, b.id);
        }
      }}
      onChange={(v) => setBlock(b.id, (x) => ({ ...(x as B<'text'>), html: v }), `${b.id}:html`)}
      className={LINKS}
      style={{ ...linkVars(d), margin: 0, fontFamily: FONT_STACK[d.font], fontSize: px, lineHeight: `${Math.round(px * 1.6)}px`, color: d.text, textAlign: b.align ?? 'left' }}
    />
  );
}

function Quote({ b, selected }: { b: B<'quote'>; selected: boolean }): React.JSX.Element {
  const { design: d, setBlock, select } = useEditor();
  return (
    <div style={{ ...linkVars(d), margin: 0, padding: '4px 12px', textAlign: 'center', fontFamily: FONT_STACK[d.font], fontSize: 19, lineHeight: '29px', fontStyle: 'italic', color: d.heading }}>
      <div aria-hidden style={{ fontFamily: 'Georgia,serif', fontSize: 44, lineHeight: '30px', fontStyle: 'normal', color: d.link }}>
        &ldquo;
      </div>
      <Editable label="Quote" rich value={b.html} placeholder="Quote" plainColor={d.heading} className={LINKS} onFocus={() => select(b.id)} onChange={(v) => setBlock(b.id, (x) => ({ ...(x as B<'quote'>), html: v }), `${b.id}:html`)} />
      {(selected || b.cite !== '') && (
        <Editable
          label="Who said it"
          singleLine
          value={b.cite}
          placeholder="Who said it"
          onFocus={() => select(b.id)}
          onChange={(v) => setBlock(b.id, (x) => ({ ...(x as B<'quote'>), cite: v }), `${b.id}:cite`)}
          style={{ fontSize: 14, lineHeight: '20px', fontStyle: 'normal', color: d.text, paddingTop: 6 }}
        />
      )}
    </div>
  );
}

function ListBlock({ b }: { b: B<'list'> }): React.JSX.Element {
  const { design: d, setBlock, select } = useEditor();
  const items = useRef<(HTMLDivElement | null)[]>([]);
  const focusAt = useRef<{ i: number; end: boolean } | null>(null);
  useLayoutEffect(() => {
    const f = focusAt.current;
    if (f === null) return;
    focusAt.current = null;
    const el = items.current[f.i];
    if (el === null || el === undefined) return;
    if (f.end) focusEnd(el);
    else {
      el.focus();
      const r = document.createRange();
      r.selectNodeContents(el);
      r.collapse(true);
      window.getSelection()?.removeAllRanges();
      window.getSelection()?.addRange(r);
    }
  });
  const set = (next: string[]): void => setBlock(b.id, (x) => ({ ...(x as B<'list'>), items: next }), `${b.id}:items`);
  const list = b.items.length > 0 ? b.items : [''];
  const Tag = b.ordered ? 'ol' : 'ul';
  return (
    <Tag style={{ ...linkVars(d), margin: 0, padding: '0 0 0 24px', fontFamily: FONT_STACK[d.font], fontSize: 16, lineHeight: '26px', color: d.text, listStyleType: b.ordered ? 'decimal' : 'disc' }}>
      {list.map((item, i) => (
        <li key={i} style={{ margin: '0 0 8px 0' }}>
          <Editable
            label={`List item ${i + 1}`}
            rich
            value={item}
            placeholder="List item"
            plainColor={d.text}
            className={LINKS}
            elRef={(el) => (items.current[i] = el)}
            onFocus={() => select(b.id)}
            onChange={(v) => set(list.map((x, k) => (k === i ? v : x)))}
            onKeyDown={(e) => {
              const el = items.current[i];
              if (el === null || el === undefined) return;
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                // Split at the caret: the rest moves to a new item.
                const sel = window.getSelection();
                let rest = '';
                let keep = item;
                if (sel !== null && sel.rangeCount > 0 && el.contains(sel.anchorNode)) {
                  const r = sel.getRangeAt(0).cloneRange();
                  r.deleteContents();
                  const tail = document.createRange();
                  tail.selectNodeContents(el);
                  tail.setStart(r.startContainer, r.startOffset);
                  const box = document.createElement('div');
                  box.appendChild(tail.extractContents());
                  rest = cleanHtml(box, d.text);
                  keep = cleanHtml(el, d.text);
                }
                focusAt.current = { i: i + 1, end: false };
                set([...list.slice(0, i), keep, rest, ...list.slice(i + 1)]);
              } else if (e.key === 'Backspace' && (el.textContent ?? '') === '' && list.length > 1) {
                e.preventDefault();
                focusAt.current = { i: Math.max(0, i - 1), end: true };
                set(list.filter((_, k) => k !== i));
              }
            }}
          />
        </li>
      ))}
    </Tag>
  );
}

function ImageBlock({ b, selected, inner }: { b: B<'image'>; selected: boolean; inner: number }): React.JSX.Element {
  const { design: d, setBlock, assetUrl, addAsset, select } = useEditor();
  const src = b.asset !== '' ? assetUrl(b.asset) : b.src;
  const w = b.width === 'half' ? Math.round(inner / 2) : b.width === 'wide' ? Math.round(inner * 0.8) : inner;
  if (b.asset === '' && b.src === '') {
    return (
      <div style={{ color: d.text }}>
        <ImageDrop
          onUploaded={addAsset}
          onAsset={(a) => setBlock(b.id, (x) => ({ ...(x as B<'image'>), asset: a.id, src: '', alt: (x as B<'image'>).alt || a.alt }))}
          onLink={(url) => setBlock(b.id, (x) => ({ ...(x as B<'image'>), asset: '', src: url }))}
        />
      </div>
    );
  }
  const justify = b.align === 'left' ? 'flex-start' : b.align === 'right' ? 'flex-end' : 'center';
  return (
    <div style={{ display: 'flex', justifyContent: justify }}>
      <div style={{ width: w, maxWidth: '100%' }}>
        {src !== '' ? (
          <img src={src} alt={b.alt} draggable={false} style={{ display: 'block', width: '100%', height: 'auto', borderRadius: Math.min(d.radius, 12) }} />
        ) : (
          <div className="flex aspect-[16/9] items-center justify-center text-[12px]" style={{ background: mix(d.text, d.content, 0.06), color: d.text, borderRadius: Math.min(d.radius, 12) }}>
            {b.alt || 'Image'}
          </div>
        )}
        {(selected || b.caption !== '') && (
          <Editable
            label="Caption"
            singleLine
            value={b.caption}
            placeholder="Caption"
            onFocus={() => select(b.id)}
            onChange={(v) => setBlock(b.id, (x) => ({ ...(x as B<'image'>), caption: v }), `${b.id}:caption`)}
            style={{ fontFamily: FONT_STACK[d.font], fontSize: 13, lineHeight: '18px', color: d.text, opacity: 0.75, paddingTop: 8, textAlign: b.align }}
          />
        )}
      </div>
    </div>
  );
}

function ButtonBlock({ b }: { b: B<'button'> }): React.JSX.Element {
  const { design: d, setBlock, select } = useEditor();
  return (
    <div style={{ textAlign: b.full ? undefined : b.align }}>
      <span style={buttonStyle(d, b.color, b.text_color, b.full)}>
        <Editable label="Button label" tag="span" singleLine value={b.label} placeholder="Button" onFocus={() => select(b.id)} onChange={(v) => setBlock(b.id, (x) => ({ ...(x as B<'button'>), label: v }), `${b.id}:label`)} className="inline-block" />
      </span>
    </div>
  );
}

function SideCell({ b, which, selected, half }: { b: B<'columns'>; which: 'left' | 'right'; selected: boolean; half: number }): React.JSX.Element {
  const { design: d, setBlock, assetUrl, addAsset, select } = useEditor();
  const c = b[which];
  const set = (patch: Partial<Side>, key: string): void => setBlock(b.id, (x) => ({ ...(x as B<'columns'>), [which]: { ...(x as B<'columns'>)[which], ...patch } }), `${b.id}:${which}:${key}`);
  const src = c.asset !== '' ? assetUrl(c.asset) : c.src;
  const hasImage = c.asset !== '' || c.src !== '';
  return (
    <div style={{ ...linkVars(d), width: half, maxWidth: '100%', verticalAlign: 'top', fontFamily: FONT_STACK[d.font] }} className="min-w-0 flex-1">
      {hasImage ? (
        <img src={src} alt={c.alt} draggable={false} style={{ display: 'block', width: '100%', height: 'auto', borderRadius: Math.min(d.radius, 12) }} />
      ) : (
        selected && (
          <div style={{ color: d.text }}>
            <ImageDrop compact onUploaded={addAsset} onAsset={(a) => set({ asset: a.id, src: '', alt: c.alt || a.alt }, 'img')} onLink={(url) => set({ asset: '', src: url }, 'img')} />
          </div>
        )
      )}
      {(selected || c.heading !== '') && (
        <Editable
          label={`${which === 'left' ? 'Left' : 'Right'} heading`}
          singleLine
          value={c.heading}
          placeholder="Heading"
          onFocus={() => select(b.id)}
          onChange={(v) => set({ heading: v }, 'heading')}
          style={{ fontSize: 18, lineHeight: '24px', fontWeight: 700, color: d.heading, paddingTop: hasImage || selected ? 12 : 0 }}
        />
      )}
      {(selected || c.html !== '') && (
        <Editable
          label={`${which === 'left' ? 'Left' : 'Right'} text`}
          rich
          value={c.html}
          placeholder="Text"
          plainColor={d.text}
          className={LINKS}
          onFocus={() => select(b.id)}
          onChange={(v) => set({ html: v }, 'html')}
          style={{ fontSize: 15, lineHeight: '24px', color: d.text, paddingTop: 6 }}
        />
      )}
      {(selected || (c.button_label !== '' && c.button_url !== '')) && (
        <div style={{ paddingTop: 12 }}>
          <span style={{ ...buttonStyle(d, '', '', false), opacity: c.button_label === '' ? 0.55 : 1 }}>
            <Editable label={`${which === 'left' ? 'Left' : 'Right'} button`} tag="span" singleLine value={c.button_label} placeholder="Button" onFocus={() => select(b.id)} onChange={(v) => set({ button_label: v }, 'button')} className="inline-block" />
          </span>
        </div>
      )}
    </div>
  );
}

function Columns({ b, selected, inner, narrow }: { b: B<'columns'>; selected: boolean; inner: number; narrow: boolean }): React.JSX.Element {
  const half = Math.floor((inner - 24) / 2);
  return (
    <div className={cn('flex', narrow ? 'flex-col gap-4' : 'gap-6')}>
      <SideCell b={b} which="left" selected={selected} half={narrow ? inner : half} />
      <SideCell b={b} which="right" selected={selected} half={narrow ? inner : half} />
    </div>
  );
}

function Social({ b }: { b: B<'social'> }): React.JSX.Element {
  const { design: d, select, openSettings } = useEditor();
  if (b.links.length === 0) {
    return (
      <div style={{ textAlign: b.align }}>
        <button
          type="button"
          onClick={() => {
            select(b.id);
            openSettings();
          }}
          className="nl-focus inline-flex items-center gap-1.5 rounded-[6px] border border-dashed px-3 py-1.5 font-[Inter_Variable,sans-serif] text-[12.5px] font-medium"
          style={{ color: d.text, borderColor: mix(d.text, d.content, 0.3) }}
        >
          <Plus size={13} aria-hidden /> Add links
        </button>
      </div>
    );
  }
  return (
    <div style={{ textAlign: b.align, fontFamily: FONT_STACK[d.font] }}>
      {b.links.map((l, i) => (
        <span key={i}>
          {i > 0 && <span style={{ color: mix(d.text, d.content, 0.4), padding: '0 10px' }}>&middot;</span>}
          <span title={l.url} style={{ fontSize: 14, lineHeight: '20px', color: d.link, fontWeight: 600 }}>
            {NETWORK_LABEL[l.network] ?? 'Link'}
          </span>
        </span>
      ))}
    </div>
  );
}

function Divider({ b }: { b: B<'divider'> }): React.JSX.Element {
  const { design: d } = useEditor();
  if (b.style === 'space') return <div style={{ height: 16 }} />;
  return <div style={{ height: 1, borderTop: `1px ${b.style === 'dots' ? 'dotted' : 'solid'} ${mix(d.text, d.content, 0.18)}` }} />;
}

function Spacer({ b, selected }: { b: B<'spacer'>; selected: boolean }): React.JSX.Element {
  return (
    <div
      style={{ height: b.height }}
      className={cn('transition-colors', selected ? 'bg-[repeating-linear-gradient(135deg,color-mix(in_srgb,var(--nl-accent),transparent_85%)_0_6px,transparent_6px_12px)]' : 'group-hover/blk:bg-[repeating-linear-gradient(135deg,rgb(0_0_0/0.05)_0_6px,transparent_6px_12px)]')}
    />
  );
}

function Html({ b, selected }: { b: B<'html'>; selected: boolean }): React.JSX.Element {
  const { setBlock, design: d } = useEditor();
  if (selected)
    return (
      <Textarea
        aria-label="HTML"
        value={b.html}
        minRows={4}
        spellCheck={false}
        placeholder="<p>Your HTML</p>"
        onChange={(e) => setBlock(b.id, (x) => ({ ...(x as B<'html'>), html: e.target.value }), `${b.id}:html`)}
        className="font-mono !text-[12.5px]"
      />
    );
  if (b.html.trim() === '') return <div className="py-2 font-mono text-[12.5px] opacity-40" style={{ color: d.text }}>HTML</div>;
  return <div style={{ fontFamily: FONT_STACK[d.font], color: d.text }} dangerouslySetInnerHTML={{ __html: safeHtml(b.html) }} />;
}

export function BlockBody({ b, index, selected, inner, narrow }: { b: Block; index: number; selected: boolean; inner: number; narrow: boolean }): React.JSX.Element {
  switch (b.type) {
    case 'heading':
      return <Heading b={b} />;
    case 'text':
      return <Text b={b} index={index} />;
    case 'quote':
      return <Quote b={b} selected={selected} />;
    case 'list':
      return <ListBlock b={b} />;
    case 'image':
      return <ImageBlock b={b} selected={selected} inner={inner} />;
    case 'button':
      return <ButtonBlock b={b} />;
    case 'columns':
      return <Columns b={b} selected={selected} inner={inner} narrow={narrow} />;
    case 'social':
      return <Social b={b} />;
    case 'divider':
      return <Divider b={b} />;
    case 'spacer':
      return <Spacer b={b} selected={selected} />;
    case 'html':
      return <Html b={b} selected={selected} />;
  }
}
