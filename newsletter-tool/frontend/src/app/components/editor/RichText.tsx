/**
 * Text written in place. An Editable is a contentEditable that reports its
 * text (plain) or inline markup (rich, cleaned to what email clients show).
 * Selecting rich text shows a small bar: bold, italic, underline, strike,
 * link, colour, a personal tag, and (with a model connected) a rewrite.
 * Paste always arrives as plain text with its line breaks.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { Baseline, Bold, Braces, Check, Italic, Link2, Strikethrough, Underline, Unlink, WandSparkles } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { api, errMessage } from '../../lib/api.ts';
import { Button, Input, Spinner } from '../ui.tsx';
import { useEditor } from './context.tsx';
import { chipHtml, cleanHtml, cleanLink, escText, hasTag, isTag, editableText, withChips } from './model.ts';

/* -------------------------------------------------------------- editable */

function caretToEnd(el: HTMLElement): void {
  const sel = window.getSelection();
  if (sel === null) return;
  const r = document.createRange();
  r.selectNodeContents(el);
  r.collapse(false);
  sel.removeAllRanges();
  sel.addRange(r);
}

export function focusEnd(el: HTMLElement | null): void {
  if (el === null) return;
  el.focus();
  caretToEnd(el);
}

export interface EditableProps {
  value: string;
  onChange: (v: string) => void;
  rich?: boolean;
  /** Enter does nothing (headings, button labels). */
  singleLine?: boolean;
  placeholder?: string;
  className?: string;
  style?: CSSProperties;
  label: string;
  onKeyDown?: (e: React.KeyboardEvent<HTMLDivElement>) => void;
  onFocus?: () => void;
  /** The text's own colour: colour spans in it are dropped. */
  plainColor?: string;
  elRef?: (el: HTMLDivElement | null) => void;
  tag?: 'div' | 'span';
}

/** Put a value in an editable: personal tags as chips. */
function show(el: HTMLElement, value: string, rich: boolean): void {
  if (rich) {
    el.innerHTML = withChips(value);
    // Hovering a link shows where it goes (titles are not kept when saved).
    el.querySelectorAll('a').forEach((a) => (a.title = a.getAttribute('href') ?? ''));
  }
  else if (hasTag(value)) el.innerHTML = withChips(escText(value));
  else el.textContent = value;
}

/** Type at the caret: a personal tag goes in as a chip. */
export function insertAtCaret(t: string): void {
  if (isTag(t)) document.execCommand('insertHTML', false, chipHtml(t));
  else document.execCommand('insertText', false, t);
}

export function Editable({ value, onChange, rich, singleLine, placeholder, className, style, label, onKeyDown, onFocus, plainColor, elRef, tag = 'div' }: EditableProps): React.JSX.Element {
  const ref = useRef<HTMLElement | null>(null);
  const shown = useRef<string | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el === null || value === shown.current) return;
    shown.current = value;
    show(el, value, rich === true);
    if (document.activeElement === el) caretToEnd(el);
  }, [value, rich]);
  const emit = (): void => {
    const el = ref.current;
    if (el === null) return;
    let v: string;
    if (rich === true) {
      v = cleanHtml(el, plainColor ?? '');
      if (v === '' && el.innerHTML !== '') el.innerHTML = '';
    } else {
      v = editableText(el).replace(/\u00a0/g, ' ');
      if (singleLine === true) v = v.replace(/\n+/g, ' ');
      if (v === '' && el.innerHTML !== '') el.innerHTML = '';
    }
    shown.current = v;
    onChange(v);
  };
  const Tag = tag;
  return (
    <Tag
      ref={(el: HTMLElement | null) => {
        ref.current = el;
        elRef?.(el as HTMLDivElement | null);
      }}
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      aria-label={label}
      aria-multiline={singleLine !== true}
      data-rich={rich === true ? '' : undefined}
      data-editable=""
      data-ph={placeholder}
      spellCheck
      onInput={emit}
      onClick={(e: React.MouseEvent) => {
        // A click on a link selects it, so the bar shows its address to change or remove.
        if (rich !== true) return;
        const a = (e.target as HTMLElement).closest('a');
        const sel = window.getSelection();
        if (a === null || sel === null || !sel.isCollapsed || ref.current === null || !ref.current.contains(a)) return;
        const r = document.createRange();
        r.selectNodeContents(a);
        sel.removeAllRanges();
        sel.addRange(r);
      }}
      onFocus={onFocus}
      onBlur={() => {
        const el = ref.current;
        if (el !== null && rich !== true && editableText(el) !== value) show(el, value, false);
      }}
      onKeyDown={(e: React.KeyboardEvent<HTMLDivElement>) => {
        onKeyDown?.(e);
        if (e.defaultPrevented) return;
        if (e.key === 'Enter') {
          e.preventDefault();
          if (singleLine !== true) document.execCommand('insertLineBreak');
        }
      }}
      onPaste={(e: React.ClipboardEvent) => {
        e.preventDefault();
        const text = e.clipboardData.getData('text/plain');
        if (text === '') return;
        if (rich === true) document.execCommand('insertHTML', false, escText(text.replace(/\r\n?/g, '\n')).replace(/\n/g, '<br>'));
        else document.execCommand('insertText', false, singleLine === true ? text.replace(/\s*\n\s*/g, ' ') : text);
      }}
      onDrop={(e: React.DragEvent) => {
        // Only plain text may be dropped in; files and blocks are handled by the canvas.
        if (e.dataTransfer.types.includes('Files') || e.dataTransfer.types.includes('application/x-nl-block')) e.preventDefault();
      }}
      style={style}
      className={cn('min-w-[1ch] whitespace-pre-wrap break-words outline-none empty:before:pointer-events-none empty:before:opacity-35 empty:before:content-[attr(data-ph)]', className)}
    />
  );
}

/* ---------------------------------------------------------- personal tags */

export const TAGS: { key: string; label: string; fallback: string }[] = [
  { key: 'first_name', label: 'First name', fallback: 'there' },
  { key: 'last_name', label: 'Last name', fallback: '' },
  { key: 'name', label: 'Full name', fallback: '' },
  { key: 'email', label: 'Email address', fallback: '' },
  { key: 'newsletter', label: 'Newsletter name', fallback: '' },
];

/** Pick a personal tag; the fallback shows when a subscriber has no value. */
export function TagMenu({ onPick }: { onPick: (tag: string) => void }): React.JSX.Element {
  const { fields } = useEditor();
  const [fallback, setFallback] = useState('there');
  const items = [...TAGS, ...fields.filter((f) => !TAGS.some((t) => t.key === f)).map((f) => ({ key: f, label: f.replace(/_/g, ' '), fallback: '' }))];
  return (
    <div className="flex w-[232px] flex-col">
      <label className="flex flex-col gap-1 px-2 pb-2 pt-1.5">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--nl-muted)]">When empty, show</span>
        <Input value={fallback} onChange={(e) => setFallback(e.target.value)} placeholder="Nothing" aria-label="When empty, show" className="h-7" />
      </label>
      <div className="h-px bg-[var(--nl-hair)]" />
      <div className="nl-scroll max-h-[220px] overflow-y-auto py-1">
        {items.map((t) => (
          <button
            key={t.key}
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onPick(`{${t.key}${fallback.trim() !== '' ? `|${fallback.trim().replace(/[{}|]/g, '')}` : ''}}`)}
            className="nl-focus flex h-8 w-full items-center justify-between gap-2 rounded-[var(--nl-radius-sm)] px-2 text-left text-[13px] hover:bg-[var(--nl-main-hover)]"
          >
            <span className="truncate first-letter:uppercase">{t.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Put text into an input at its caret (subject and preview text). */
export function insertIntoInput(el: HTMLInputElement | null, text: string, value: string, set: (v: string) => void): void {
  const start = el?.selectionStart ?? value.length;
  const end = el?.selectionEnd ?? value.length;
  const next = value.slice(0, start) + text + value.slice(end);
  set(next);
  requestAnimationFrame(() => {
    if (el === null) return;
    el.focus();
    el.setSelectionRange(start + text.length, start + text.length);
  });
}

/* ------------------------------------------------------- the selection bar */

let savedRange: Range | null = null;
let savedHost: HTMLElement | null = null;

/** Remember where the caret is in an editable (the toolbar's tag button inserts there). */
export function rememberCaret(): void {
  const sel = window.getSelection();
  if (sel === null || sel.rangeCount === 0) return;
  const node = sel.anchorNode;
  const host = (node instanceof Element ? node : node?.parentElement)?.closest<HTMLElement>('[data-editable]');
  if (host === null || host === undefined) return;
  savedRange = sel.getRangeAt(0).cloneRange();
  savedHost = host;
}

/** Put a personal tag (or text) into one editable: where its caret was, else at the end, with a space before it. */
export function insertInEditable(el: HTMLElement, text: string): void {
  if (!(savedHost === el && restore())) focusEnd(el);
  const sel = window.getSelection();
  if (sel !== null && sel.rangeCount > 0) {
    const r = sel.getRangeAt(0).cloneRange();
    r.setStart(el, 0);
    const before = r.toString();
    if (before !== '' && !/\s$/.test(before)) document.execCommand('insertText', false, ' ');
  }
  insertAtCaret(text);
}

function restore(): boolean {
  if (savedRange === null || savedHost === null || !savedHost.isConnected) return false;
  savedHost.focus();
  const sel = window.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(savedRange);
  return true;
}

/** Insert text at the remembered caret inside the given block (or at the end of its first editable). */
export function insertInBlock(blockId: string, text: string): void {
  const row = document.querySelector<HTMLElement>(`[data-block-id="${blockId}"]`);
  if (row === null) return;
  if (!(savedHost !== null && row.contains(savedHost) && restore())) {
    const first = row.querySelector<HTMLElement>('[data-editable]');
    if (first === null) return;
    focusEnd(first);
  }
  insertAtCaret(text);
}

const SWATCHES = ['#c81e1e', '#c2410c', '#b45309', '#15803d', '#0f766e', '#1d4ed8', '#6d28d9', '#be185d', '#52525b'];

type Mode = 'buttons' | 'link' | 'color' | 'tag' | 'rewrite';

const HOWS: { how: string; label: string }[] = [
  { how: 'shorter', label: 'Shorter' },
  { how: 'clearer', label: 'Clearer' },
  { how: 'friendlier', label: 'Friendlier' },
  { how: 'fix', label: 'Fix spelling' },
];

function BarButton({ icon: Icon, label, active, onClick }: { icon: typeof Bold; label: string; active?: boolean; onClick: () => void }): React.JSX.Element {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cn('nl-focus flex size-7 items-center justify-center rounded-[5px] transition-colors', active === true ? 'bg-[var(--nl-active)] text-[var(--nl-ink)]' : 'text-[var(--nl-ink-2)] hover:bg-[var(--nl-main-hover)] hover:text-[var(--nl-ink)]')}
    >
      <Icon size={15} strokeWidth={2} aria-hidden />
    </button>
  );
}

/** The floating bar over selected rich text (one per editor). */
export function SelectionBar(): React.JSX.Element | null {
  const { ai, design, breakStep } = useEditor();
  const [pos, setPos] = useState<{ left: number; top: number; below: boolean } | null>(null);
  const [mode, setMode] = useState<Mode>('buttons');
  const [state, setState] = useState({ bold: false, italic: false, underline: false, strike: false, link: '' });
  const [url, setUrl] = useState('');
  const [rewrite, setRewrite] = useState<{ busy: boolean; options: string[]; error: string }>({ busy: false, options: [], error: '' });
  const bar = useRef<HTMLDivElement | null>(null);
  const modeRef = useRef(mode);
  modeRef.current = mode;

  const close = useCallback(() => {
    setPos(null);
    setMode('buttons');
    setRewrite({ busy: false, options: [], error: '' });
  }, []);

  useEffect(() => {
    const on = (): void => {
      if (modeRef.current !== 'buttons') return;
      const sel = window.getSelection();
      if (sel === null || sel.rangeCount === 0 || sel.isCollapsed) {
        setPos(null);
        return;
      }
      const node = sel.anchorNode;
      const host = (node instanceof Element ? node : node?.parentElement)?.closest<HTMLElement>('[data-rich]');
      if (host === null || host === undefined || !host.contains(sel.focusNode)) {
        setPos(null);
        return;
      }
      const r = sel.getRangeAt(0).getBoundingClientRect();
      if (r.width === 0 && r.height === 0) return;
      const w = bar.current?.offsetWidth ?? 300;
      const below = r.top < 120;
      setPos({ left: Math.min(Math.max(8, r.left + r.width / 2 - w / 2), window.innerWidth - w - 8), top: below ? r.bottom + 8 : r.top - 44, below });
      let link = '';
      const a = (node instanceof Element ? node : node?.parentElement)?.closest('a');
      if (a !== null && a !== undefined && host.contains(a)) link = a.getAttribute('href') ?? '';
      setState({ bold: document.queryCommandState('bold'), italic: document.queryCommandState('italic'), underline: document.queryCommandState('underline'), strike: document.queryCommandState('strikeThrough'), link });
    };
    document.addEventListener('selectionchange', on);
    const down = (e: PointerEvent): void => {
      if (modeRef.current === 'buttons') return;
      if (bar.current?.contains(e.target as Node)) return;
      close();
    };
    const key = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && modeRef.current !== 'buttons') {
        e.stopPropagation();
        restore();
        setMode('buttons');
      }
    };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('keydown', key, true);
    const scroll = (): void => {
      if (modeRef.current === 'buttons') setPos(null);
    };
    window.addEventListener('scroll', scroll, true);
    return () => {
      document.removeEventListener('selectionchange', on);
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('scroll', scroll, true);
    };
  }, [close]);

  useEffect(() => {
    if (pos === null) delete document.body.dataset.nlSel;
    else document.body.dataset.nlSel = '';
    return () => {
      delete document.body.dataset.nlSel;
    };
  }, [pos]);

  if (pos === null) return null;

  const exec = (cmd: string, arg?: string): void => {
    if (modeRef.current !== 'buttons') restore();
    document.execCommand(cmd, false, arg);
    setMode('buttons');
  };
  const enter = (m: Mode): void => {
    rememberCaret();
    if (m === 'link') setUrl(state.link);
    setMode(m);
  };
  const applyLink = (): void => {
    const u = cleanLink(url);
    if (u === '' || !/^(https?:|mailto:)/i.test(u)) return;
    restore();
    document.execCommand('createLink', false, u);
    setMode('buttons');
  };
  const color = (c: string): void => {
    restore();
    document.execCommand('styleWithCSS', false, 'true');
    document.execCommand('foreColor', false, c);
    document.execCommand('styleWithCSS', false, 'false');
    setMode('buttons');
  };
  const ask = (how: string): void => {
    const text = savedRange?.toString() ?? '';
    if (text.trim() === '') return;
    setRewrite({ busy: true, options: [], error: '' });
    api
      .aiRewrite(text, how)
      .then((r) => setRewrite({ busy: false, options: r.options, error: r.options.length === 0 ? 'The model gave no options. Try again.' : '' }))
      .catch((err: unknown) => setRewrite({ busy: false, options: [], error: errMessage(err) }));
  };
  const pickRewrite = (t: string): void => {
    restore();
    breakStep();
    document.execCommand('insertText', false, t);
    breakStep();
    close();
  };

  return createPortal(
    <div
      ref={bar}
      data-nl-popover=""
      onMouseDown={(e) => {
        if (!(e.target instanceof HTMLInputElement)) e.preventDefault();
      }}
      style={{ position: 'fixed', left: pos.left, top: pos.top, zIndex: 85 }}
      className="nl-in rounded-[var(--nl-radius)] border border-[var(--nl-line)] bg-[var(--nl-main)] p-1 font-[Inter_Variable,sans-serif] text-[var(--nl-ink)] shadow-[var(--nl-shadow-lg)]"
    >
      {mode === 'buttons' && (
        <div className="flex items-center gap-0.5">
          <BarButton icon={Bold} label="Bold" active={state.bold} onClick={() => exec('bold')} />
          <BarButton icon={Italic} label="Italic" active={state.italic} onClick={() => exec('italic')} />
          <BarButton icon={Underline} label="Underline" active={state.underline} onClick={() => exec('underline')} />
          <BarButton icon={Strikethrough} label="Strikethrough" active={state.strike} onClick={() => exec('strikeThrough')} />
          <span className="mx-0.5 h-4 w-px bg-[var(--nl-hair)]" />
          <BarButton icon={Link2} label={state.link !== '' ? 'Edit link' : 'Link'} active={state.link !== ''} onClick={() => enter('link')} />
          <BarButton icon={Baseline} label="Colour" onClick={() => enter('color')} />
          <BarButton icon={Braces} label="Personal tag" onClick={() => enter('tag')} />
          {ai && (
            <>
              <span className="mx-0.5 h-4 w-px bg-[var(--nl-hair)]" />
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => enter('rewrite')}
                className="nl-focus flex h-7 items-center gap-1.5 rounded-[5px] px-2 text-[12.5px] font-medium text-[var(--nl-ink-2)] hover:bg-[var(--nl-main-hover)] hover:text-[var(--nl-ink)]"
              >
                <WandSparkles size={14} aria-hidden />
                Rewrite
              </button>
            </>
          )}
        </div>
      )}
      {mode === 'link' && (
        <form
          className="flex w-[320px] items-center gap-1 p-0.5"
          onSubmit={(e) => {
            e.preventDefault();
            applyLink();
          }}
        >
          <Input autoFocus value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://… or mailto:…" aria-label="Link address" className="h-7" />
          <Button type="submit" size="sm" variant="primary" icon={Check} disabled={!/^(https?:|mailto:)/i.test(cleanLink(url))} aria-label="Apply link" />
          {state.link !== '' && <BarButton icon={Unlink} label="Remove link" onClick={() => exec('unlink')} />}
        </form>
      )}
      {mode === 'color' && (
        <div className="flex items-center gap-1 p-0.5">
          <button
            type="button"
            title="The text's own colour"
            aria-label="The text's own colour"
            onClick={() => color(design.text)}
            className="nl-focus flex h-6 items-center rounded-[5px] border border-[var(--nl-line)] px-1.5 text-[11.5px] font-medium hover:bg-[var(--nl-main-hover)]"
          >
            Default
          </button>
          {[design.link, design.heading, ...SWATCHES.filter((c) => c !== design.link)].slice(0, 9).map((c) => (
            <button key={c} type="button" title={c} aria-label={`Colour ${c}`} onClick={() => color(c)} className="nl-focus size-6 rounded-full ring-1 ring-inset ring-black/10 transition-transform hover:scale-110" style={{ background: c }} />
          ))}
        </div>
      )}
      {mode === 'tag' && (
        <TagMenu
          onPick={(t) => {
            restore();
            insertAtCaret(t);
            close();
          }}
        />
      )}
      {mode === 'rewrite' && (
        <div className="flex w-[340px] flex-col gap-1 p-1">
          <div className="flex flex-wrap gap-1">
            {HOWS.map((h) => (
              <Button key={h.how} size="sm" variant="pill" disabled={rewrite.busy} onClick={() => ask(h.how)}>
                {h.label}
              </Button>
            ))}
          </div>
          {rewrite.busy && (
            <div className="flex items-center gap-2 px-1 py-2 text-[12.5px] text-[var(--nl-muted)]">
              <Spinner /> Writing three options
            </div>
          )}
          {rewrite.error !== '' && <div className="px-1 py-1.5 text-[12.5px] text-[var(--nl-red)]">{rewrite.error}</div>}
          {rewrite.options.map((o, i) => (
            <button key={i} type="button" onClick={() => pickRewrite(o)} className="nl-focus rounded-[var(--nl-radius-sm)] border border-[var(--nl-hair)] px-2.5 py-2 text-left text-[13px] leading-5 hover:border-[var(--nl-ink-2)] hover:bg-[var(--nl-main-hover)]">
              {o}
            </button>
          ))}
        </div>
      )}
    </div>,
    document.body,
  );
}
