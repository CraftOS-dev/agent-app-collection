/**
 * The email canvas: the inbox line (from, subject, preview text) above the
 * email as it will arrive, header and footer from the brand, and the blocks
 * edited in place. A block shows its tools when selected; the handle drags
 * it (the others make room); "+" between blocks or "/" in an empty line
 * inserts; tiles from the left rail and image files can be dropped in.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Braces, Copy, GripVertical, Lightbulb, Plus, SlidersHorizontal, Trash2, WandSparkles } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import type { Block, BlockType } from '../../lib/types.ts';
import { Popover } from '../ui.tsx';
import { BlockBody, rowPadding } from './blocks.tsx';
import { useEditor } from './context.tsx';
import { uploadImage } from './images.tsx';
import { BLOCKS, FONT_STACK, makeBlock, mix } from './model.ts';
import { Editable, focusEnd, insertInBlock, insertInEditable, rememberCaret, SelectionBar, TagMenu } from './RichText.tsx';

const TEXTY: BlockType[] = ['heading', 'text', 'quote', 'list', 'button'];

/* ------------------------------------------------------------ insert menu */

export function InsertMenu({ onPick }: { onPick: (t: BlockType) => void }): React.JSX.Element {
  return (
    <div className="grid w-[264px] grid-cols-2 gap-0.5" role="menu">
      {BLOCKS.map((b) => (
        <button key={b.type} type="button" role="menuitem" onClick={() => onPick(b.type)} className="nl-focus flex h-8 items-center gap-2 rounded-[var(--nl-radius-sm)] px-2 text-left text-[13px] hover:bg-[var(--nl-main-hover)]">
          <b.icon size={14} strokeWidth={1.8} aria-hidden className="shrink-0 text-[var(--nl-muted)]" />
          <span className="truncate">{b.label}</span>
        </button>
      ))}
    </div>
  );
}

function InsertLine({ at, onOpen, hidden }: { at: number; onOpen: (el: HTMLElement, at: number) => void; hidden: boolean }): React.JSX.Element {
  const ref = useRef<HTMLButtonElement | null>(null);
  return (
    <div className="relative h-0" aria-hidden={hidden}>
      <div className={cn('group/ins absolute inset-x-0 -top-[17px] z-[5] flex h-[16px] items-center justify-center', hidden && 'hidden')}>
        <span className="absolute inset-x-8 top-1/2 h-px bg-[var(--nl-accent)] opacity-0 transition-opacity group-hover/ins:opacity-60" />
        <button
          ref={ref}
          type="button"
          aria-label="Insert a block here"
          title="Insert a block here"
          onClick={() => ref.current !== null && onOpen(ref.current, at)}
          className="nl-focus relative flex size-5 items-center justify-center rounded-full bg-[var(--nl-accent)] text-[var(--nl-accent-ink)] opacity-0 shadow-[var(--nl-shadow)] transition-opacity focus-visible:opacity-100 group-hover/ins:opacity-100"
        >
          <Plus size={13} strokeWidth={2.4} aria-hidden />
        </button>
      </div>
    </div>
  );
}

/* --------------------------------------------------------------- the rows */

function Tool({ icon: Icon, label, onClick, disabled, grip, onPointerDown }: { icon: typeof Plus; label: string; onClick?: () => void; disabled?: boolean; grip?: boolean; onPointerDown?: (e: React.PointerEvent<HTMLButtonElement>) => void }): React.JSX.Element {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      onPointerDown={onPointerDown}
      onMouseDown={(e) => e.preventDefault()}
      className={cn('nl-focus flex size-[26px] items-center justify-center rounded-[5px] text-[var(--nl-ink-2)] transition-colors hover:bg-[var(--nl-main-hover)] hover:text-[var(--nl-ink)] disabled:opacity-35', grip === true && 'cursor-grab touch-none active:cursor-grabbing')}
    >
      <Icon size={14} strokeWidth={1.9} aria-hidden />
    </button>
  );
}

interface DragState {
  id: string;
  from: number;
  over: number;
  dy: number;
  h: number;
}

/* ------------------------------------------------------------- the canvas */

export function Canvas({ onIdeas, onDraft, subjectRef }: { onIdeas?: ((anchor: HTMLElement) => void) | undefined; onDraft?: (() => void) | undefined; subjectRef: React.RefObject<HTMLElement | null> }): React.JSX.Element {
  const ed = useEditor();
  const { doc, design: d, settings, selected, select, kind } = ed;
  const scroller = useRef<HTMLDivElement | null>(null);
  const list = useRef<HTMLDivElement | null>(null);
  const card = useRef<HTMLDivElement | null>(null);
  const [cardW, setCardW] = useState(d.width);
  const narrow = cardW < 560;
  const padX = narrow ? 20 : 32;
  const inner = Math.min(d.width, cardW) - padX * 2;

  useLayoutEffect(() => {
    const el = card.current;
    if (el === null) return;
    const ro = new ResizeObserver(() => setCardW(el.clientWidth));
    ro.observe(el);
    setCardW(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  /* insert menu */
  const insertAnchor = useRef<HTMLElement | null>(null);
  const [insertAt, setInsertAt] = useState<{ at: number; replace?: string | undefined } | null>(null);
  const openInsertHere = useCallback((el: HTMLElement, at: number, replace?: string) => {
    insertAnchor.current = el;
    setInsertAt({ at, replace });
  }, []);
  useEffect(() => {
    insertListener.current = openInsertHere;
  }, [openInsertHere]);

  /* motion: rows slide to their new places when the order changes */
  const before = useRef<Map<string, number> | null>(null);
  const settle = useRef<{ id: string; top: number } | null>(null);
  const rows = (): HTMLElement[] => Array.from(list.current?.querySelectorAll<HTMLElement>(':scope > [data-block-id]') ?? []);
  const capture = (): void => {
    const m = new Map<string, number>();
    for (const r of rows()) m.set(r.dataset.blockId ?? '', r.getBoundingClientRect().top);
    before.current = m;
  };
  useLayoutEffect(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
    if (settle.current !== null) {
      const s = settle.current;
      settle.current = null;
      const el = list.current?.querySelector<HTMLElement>(`[data-block-id="${s.id}"]`);
      if (el && !reduce) {
        const dy = s.top - el.getBoundingClientRect().top;
        el.animate([{ transform: `translateY(${dy}px)`, boxShadow: 'var(--nl-shadow-lg)' }, { transform: 'none', boxShadow: 'none' }], { duration: 200, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
      }
    }
    if (before.current === null) return;
    const m = before.current;
    before.current = null;
    if (reduce) return;
    for (const r of rows()) {
      const old = m.get(r.dataset.blockId ?? '');
      const now = r.getBoundingClientRect().top;
      if (old === undefined) r.animate([{ opacity: 0, transform: 'scale(0.98)' }, { opacity: 1, transform: 'none' }], { duration: 180, easing: 'ease-out' });
      else if (Math.abs(old - now) > 1) r.animate([{ transform: `translateY(${old - now}px)` }, { transform: 'none' }], { duration: 200, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
    }
  });
  flipCapture.current = capture;

  /* dragging a block by its handle */
  const [drag, setDrag] = useState<DragState | null>(null);
  const startDrag = (e: React.PointerEvent<HTMLButtonElement>, id: string): void => {
    if (e.button !== 0) return;
    e.preventDefault();
    const all = rows();
    const from = all.findIndex((r) => r.dataset.blockId === id);
    const el = all[from];
    if (el === undefined || scroller.current === null) return;
    const sc = scroller.current;
    const tops = all.map((r) => r.offsetTop);
    const hs = all.map((r) => r.offsetHeight);
    const h = hs[from] ?? 0;
    const startY = e.clientY + sc.scrollTop;
    let lastY = e.clientY;
    let state: DragState = { id, from, over: from, dy: 0, h };
    setDrag(state);
    select(id);
    const update = (): void => {
      const dy = lastY + sc.scrollTop - startY;
      const center = (tops[from] ?? 0) + h / 2 + dy;
      let over = 0;
      all.forEach((_, i) => {
        if (i === from) return;
        if ((tops[i] ?? 0) + (hs[i] ?? 0) / 2 < center) over += 1;
      });
      state = { ...state, dy, over };
      setDrag(state);
    };
    let raf = 0;
    const tick = (): void => {
      const r = sc.getBoundingClientRect();
      const edge = 56;
      let v = 0;
      if (lastY < r.top + edge) v = -Math.ceil((r.top + edge - lastY) / 6);
      else if (lastY > r.bottom - edge) v = Math.ceil((lastY - (r.bottom - edge)) / 6);
      if (v !== 0) {
        sc.scrollTop += v;
        update();
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const move = (ev: PointerEvent): void => {
      lastY = ev.clientY;
      update();
    };
    const up = (): void => {
      cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      setDrag(null);
      // A move animates through the editor's capture; a drop in place settles back.
      if (state.over !== state.from) ed.move(id, state.over);
      else settle.current = { id, top: el.getBoundingClientRect().top };
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };
  const shiftOf = (i: number): number => {
    if (drag === null || i === drag.from) return 0;
    if (drag.from < i && i <= drag.over) return -drag.h;
    if (drag.over <= i && i < drag.from) return drag.h;
    return 0;
  };

  /* dropping tiles and image files */
  const [dropAt, setDropAt] = useState<number | null>(null);
  const dropIndex = (clientY: number): number => {
    let at = 0;
    for (const r of rows()) {
      const b = r.getBoundingClientRect();
      if (b.top + b.height / 2 < clientY) at += 1;
    }
    return at;
  };
  const dropLineTop = (): number | null => {
    if (dropAt === null) return null;
    const all = rows();
    if (all.length === 0) return 0;
    const r = all[dropAt];
    if (r !== undefined) return r.offsetTop;
    const last = all[all.length - 1];
    return last !== undefined ? last.offsetTop + last.offsetHeight : 0;
  };
  const onDragOver = (e: React.DragEvent): void => {
    const types = Array.from(e.dataTransfer.types);
    if (!types.includes('application/x-nl-block') && !types.includes('Files')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    setDropAt(dropIndex(e.clientY));
  };
  const onDrop = (e: React.DragEvent): void => {
    const at = dropIndex(e.clientY);
    setDropAt(null);
    const type = e.dataTransfer.getData('application/x-nl-block');
    if (type !== '') {
      e.preventDefault();
      ed.insert(type as BlockType, at);
      return;
    }
    const file = Array.from(e.dataTransfer.files).find((f) => f.type.startsWith('image/'));
    if (file === undefined) return;
    e.preventDefault();
    const id = ed.insert('image', at);
    void uploadImage(file, () => undefined).then((a) => {
      if (a === null) return;
      ed.addAsset(a);
      ed.setBlock(id, (x) => (x.type === 'image' ? { ...x, asset: a.id, src: '' } : x));
    });
  };

  /* the header from the brand */
  const logo = d.logo !== '' ? ed.assetUrl(d.logo) : '';
  const showLogo = (d.header === 'logo' || d.header === 'logo_name') && logo !== '';
  const showName = (d.header === 'name' || d.header === 'logo_name') && (settings?.newsletter_name ?? '') !== '';
  const muted = mix(d.text, d.background, 0.62);
  const footerNote = (settings?.footer_note ?? '').replace(/\{newsletter(\|[^}]*)?\}/g, settings?.newsletter_name ?? '');
  const who = [settings?.org_name, settings?.org_address].filter((x) => x !== undefined && x.trim() !== '');
  const lineTop = dropLineTop();

  return (
    <div
      ref={scroller}
      className="nl-scroll relative min-h-0 flex-1 overflow-y-auto bg-[var(--nl-canvas)]"
      onPointerDown={(e) => {
        const t = e.target as HTMLElement;
        if (t.closest('[data-block-id],[data-keep-selection],[data-nl-popover]') === null) select(null);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropAt(null);
      }}
    >
      <div className="mx-auto flex flex-col gap-4 px-6 pb-24 pt-6 max-sm:px-2.5 max-sm:pt-3" style={{ maxWidth: d.width + 96 }}>
        <InboxLine onIdeas={onIdeas} subjectRef={subjectRef} />
        <div className="rounded-[var(--nl-radius)] px-3 py-6 shadow-[var(--nl-shadow)] max-sm:px-0 max-sm:py-3" style={{ background: d.background }}>
          <div ref={card} className="relative mx-auto" style={{ width: d.width, maxWidth: '100%', background: d.content, borderRadius: d.radius }}>
            {d.header !== 'none' && (showLogo || showName) && (
              <button type="button" data-keep-selection="" title="Header: change it in Design" onClick={ed.openDesign} className="block w-full text-center outline-none" style={{ padding: `28px ${padX}px 8px` }}>
                {showLogo && <img src={logo} alt={settings?.newsletter_name ?? 'Logo'} style={{ display: 'inline-block', width: d.logo_width, maxWidth: '100%', height: 'auto' }} />}
                {showName && <div style={{ fontFamily: FONT_STACK[d.heading_font], fontSize: 20, lineHeight: '26px', fontWeight: 700, color: d.heading, paddingTop: showLogo ? 10 : 0 }}>{settings?.newsletter_name}</div>}
              </button>
            )}
            <div style={{ height: 28 }} />
            {doc.blocks.length === 0 ? (
              <div data-keep-selection="" className="flex flex-col items-center gap-2 px-6 pb-10 pt-4 font-[Inter_Variable,sans-serif]" style={{ color: d.text }}>
                <EmptyActions onDraft={onDraft} />
              </div>
            ) : (
              <div ref={list} className="relative" onDragOver={onDragOver} onDrop={onDrop}>
                <InsertLine at={0} onOpen={openInsertHere} hidden={drag !== null} />
                {doc.blocks.map((b, i) => {
                  const [pt, pb] = rowPadding(b);
                  const isSel = selected === b.id;
                  const dragging = drag?.id === b.id;
                  return (
                    <Row key={b.id} b={b} index={i} selected={isSel} dragging={dragging} shift={dragging ? (drag?.dy ?? 0) : shiftOf(i)} animate={drag !== null && !dragging} pt={pt} pb={pb} padX={padX} inner={inner} narrow={narrow} onGrip={(e) => startDrag(e, b.id)} onInsert={openInsertHere} last={i === doc.blocks.length - 1} />
                  );
                })}
                {lineTop !== null && <div aria-hidden className="pointer-events-none absolute inset-x-6 z-20 h-0.5 -translate-y-1/2 rounded-full bg-[var(--nl-accent)]" style={{ top: lineTop }} />}
              </div>
            )}
            {onDraft !== undefined && doc.blocks.length > 0 && <DraftHint onDraft={onDraft} />}
            <div style={{ height: 12 }} />
          </div>
          <div className="mx-auto text-center" style={{ maxWidth: d.width, padding: `20px ${padX}px 8px`, fontFamily: FONT_STACK[d.font], fontSize: 12, lineHeight: '19px', color: muted }}>
            {footerNote !== '' && <div>{footerNote}</div>}
            {who.length > 0 && <div>{who.join(' · ')}</div>}
            <div>
              {doc.web && settings?.public_ok === true && settings.public_temporary !== true && (
                <>
                  <span style={{ textDecoration: 'underline' }}>View in browser</span>
                  &nbsp;&nbsp;·&nbsp;&nbsp;
                </>
              )}
              <span style={{ textDecoration: 'underline' }}>Unsubscribe</span>
            </div>
          </div>
        </div>
      </div>
      <SelectionBar />
      <style>{'body[data-nl-sel] [data-block-tools]{opacity:0!important;pointer-events:none!important}'}</style>
      <Popover anchor={insertAnchor} open={insertAt !== null} onClose={() => setInsertAt(null)} width={272}>
        <InsertMenu
          onPick={(t) => {
            const at = insertAt;
            setInsertAt(null);
            if (at !== null) ed.insert(t, at.at, at.replace);
          }}
        />
      </Popover>
    </div>
  );
}

/** Set by the canvas so the editor can animate order changes it makes itself. */
export const flipCapture: { current: (() => void) | null } = { current: null };
const insertListener: { current: ((el: HTMLElement, at: number, replace?: string) => void) | null } = { current: null };
export function openInsertMenu(el: HTMLElement, at: number, replace?: string): void {
  insertListener.current?.(el, at, replace);
}

function Row({ b, index, selected, dragging, shift, animate, pt, pb, padX, inner, narrow, onGrip, onInsert, last }: { b: Block; index: number; selected: boolean; dragging: boolean; shift: number; animate: boolean; pt: number; pb: number; padX: number; inner: number; narrow: boolean; onGrip: (e: React.PointerEvent<HTMLButtonElement>) => void; onInsert: (el: HTMLElement, at: number) => void; last: boolean }): React.JSX.Element {
  const ed = useEditor();
  const tagBtn = useRef<HTMLButtonElement | null>(null);
  const [tags, setTags] = useState(false);
  const n = ed.doc.blocks.length;
  return (
    <>
      <div
        data-block-id={b.id}
        onPointerDown={() => {
          if (ed.selected !== b.id) ed.select(b.id);
        }}
        className={cn('group/blk relative', dragging && 'z-30')}
        style={{ padding: `${pt}px ${padX}px ${pb}px`, transform: shift !== 0 ? `translateY(${shift}px)` : undefined, transition: animate ? 'transform 160ms cubic-bezier(0.2,0.8,0.2,1)' : undefined }}
      >
        <div
          aria-hidden
          className={cn(
            'pointer-events-none absolute rounded-[4px] transition-[box-shadow,background-color]',
            selected ? 'shadow-[inset_0_0_0_1.5px_var(--nl-accent)]' : 'group-hover/blk:shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--nl-accent),transparent_45%)]',
            dragging && 'bg-[color-mix(in_srgb,var(--nl-page),transparent_10%)] shadow-[var(--nl-shadow-lg),inset_0_0_0_1.5px_var(--nl-accent)]',
          )}
          style={{ top: pt - 6, bottom: pb - 6, left: padX - 10, right: padX - 10 }}
        />
        <div className="relative">
          <BlockBody b={b} index={index} selected={selected} inner={inner} narrow={narrow} />
        </div>
        <div
          data-keep-selection=""
          data-block-tools=""
          className={cn(
            'absolute z-20 flex items-center gap-0.5 rounded-[var(--nl-radius-sm)] border border-[var(--nl-line)] bg-[var(--nl-main)] p-0.5 font-[Inter_Variable,sans-serif] shadow-[var(--nl-shadow)] transition-opacity',
            selected || dragging ? 'opacity-100' : 'pointer-events-none opacity-0 group-hover/blk:pointer-events-auto group-hover/blk:opacity-100',
          )}
          style={{ top: Math.max(-30, pt - 6 - 30), right: padX - 10 }}
        >
          <Tool icon={GripVertical} label="Drag to move" grip onPointerDown={onGrip} />
          {TEXTY.includes(b.type) && (
            <>
              <button
                ref={tagBtn}
                type="button"
                aria-label="Personal tag"
                title="Personal tag"
                onMouseDown={(e) => {
                  e.preventDefault();
                  rememberCaret();
                }}
                onClick={() => setTags((v) => !v)}
                className="nl-focus flex size-[26px] items-center justify-center rounded-[5px] text-[var(--nl-ink-2)] hover:bg-[var(--nl-main-hover)] hover:text-[var(--nl-ink)]"
              >
                <Braces size={14} strokeWidth={1.9} aria-hidden />
              </button>
              <Popover anchor={tagBtn} open={tags} onClose={() => setTags(false)} align="end">
                <TagMenu
                  onPick={(t) => {
                    setTags(false);
                    insertInBlock(b.id, t);
                  }}
                />
              </Popover>
            </>
          )}
          <Tool icon={ArrowUp} label="Move up" disabled={index === 0} onClick={() => ed.move(b.id, index - 1)} />
          <Tool icon={ArrowDown} label="Move down" disabled={index === n - 1} onClick={() => ed.move(b.id, index + 1)} />
          <Tool icon={Copy} label="Duplicate" onClick={() => ed.duplicate(b.id)} />
          <span className="lg:hidden">
            <Tool icon={SlidersHorizontal} label="Settings" onClick={ed.openSettings} />
          </span>
          <Tool icon={Trash2} label="Delete" onClick={() => ed.remove(b.id)} />
        </div>
      </div>
      <InsertLine at={index + 1} onOpen={onInsert} hidden={dragging || last} />
      {last && <InsertLineEnd at={index + 1} onOpen={onInsert} />}
    </>
  );
}

/** After the last block: a quiet "Add a block". */
function InsertLineEnd({ at, onOpen }: { at: number; onOpen: (el: HTMLElement, at: number) => void }): React.JSX.Element {
  const ref = useRef<HTMLButtonElement | null>(null);
  const { design: d } = useEditor();
  return (
    <div className="flex justify-center pb-1">
      <button
        ref={ref}
        type="button"
        onClick={() => ref.current !== null && onOpen(ref.current, at)}
        className="nl-focus inline-flex h-7 items-center gap-1.5 rounded-full px-3 font-[Inter_Variable,sans-serif] text-[12px] font-medium opacity-45 transition-opacity hover:opacity-90"
        style={{ color: d.text }}
      >
        <Plus size={13} aria-hidden /> Add a block
      </button>
    </div>
  );
}

function EmptyActions({ onDraft }: { onDraft?: (() => void) | undefined }): React.JSX.Element {
  const ref = useRef<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  const ed = useEditor();
  return (
    <>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <button ref={ref} type="button" onClick={() => setOpen(true)} className="nl-focus inline-flex h-8 items-center gap-1.5 rounded-[var(--nl-radius-sm)] border border-dashed px-3 text-[13px] font-medium" style={{ borderColor: mix(ed.design.text, ed.design.content, 0.35) }}>
          <Plus size={14} aria-hidden /> Add a block
        </button>
        {onDraft !== undefined && (
          <button type="button" onClick={onDraft} className="nl-focus inline-flex h-8 items-center gap-1.5 rounded-[var(--nl-radius-sm)] border border-dashed px-3 text-[13px] font-medium" style={{ borderColor: mix(ed.design.text, ed.design.content, 0.35) }}>
            <WandSparkles size={14} aria-hidden /> Draft with AI
          </button>
        )}
      </div>
      <Popover anchor={ref} open={open} onClose={() => setOpen(false)} width={272}>
        <InsertMenu
          onPick={(t) => {
            setOpen(false);
            ed.insert(makeBlock(t), 0);
          }}
        />
      </Popover>
    </>
  );
}

/** An issue with nothing written yet offers a first draft. */
function DraftHint({ onDraft }: { onDraft: () => void }): React.JSX.Element | null {
  const ed = useEditor();
  const empty = ed.doc.blocks.every((b) => (b.type === 'text' ? b.html.trim() === '' : b.type === 'heading' ? b.text.trim() === '' : false));
  if (!empty) return null;
  return (
    <div data-keep-selection="" className="flex justify-center px-6 pt-2 font-[Inter_Variable,sans-serif]">
      <button type="button" onClick={onDraft} className="nl-focus inline-flex h-8 items-center gap-1.5 rounded-[var(--nl-radius-sm)] border border-dashed px-3 text-[13px] font-medium" style={{ color: ed.design.text, borderColor: mix(ed.design.text, ed.design.content, 0.35) }}>
        <WandSparkles size={14} aria-hidden /> Draft with AI
      </button>
    </div>
  );
}

/* ---------------------------------------------------------- the inbox line */

function InboxLine({ onIdeas, subjectRef }: { onIdeas?: ((anchor: HTMLElement) => void) | undefined; subjectRef: React.RefObject<HTMLElement | null> }): React.JSX.Element {
  const ed = useEditor();
  const { doc, settings, kind } = ed;
  const ideas = useRef<HTMLButtonElement | null>(null);
  const subjTag = useRef<HTMLButtonElement | null>(null);
  const preTag = useRef<HTMLButtonElement | null>(null);
  const preRef = useRef<HTMLElement | null>(null);
  const [tagFor, setTagFor] = useState<'subject' | 'preheader' | null>(null);
  const fromName = doc.from_name || settings?.sender_name || settings?.newsletter_name || '';
  const fromEmail = settings?.sender_email ?? '';
  const subjectLen = doc.subject.length;
  const preLen = doc.preheader.length;
  const setSubject = (v: string): void => ed.change((x) => ({ ...x, subject: v }), 'subject');
  const setPre = (v: string): void => ed.change((x) => ({ ...x, preheader: v }), 'preheader');
  const field = 'min-h-8 w-full min-w-0 flex-1 py-[7px] text-[13.5px] leading-[18px]';
  return (
    <div data-keep-selection="" className="nl-panel flex flex-col px-4 py-1.5 max-sm:px-3" onPointerDown={() => ed.select(null)}>
      {kind !== 'template' && (
        <div className="flex h-8 items-center gap-3 border-b border-[var(--nl-hair)]">
          <span className="w-[88px] shrink-0 text-[12px] text-[var(--nl-muted)] max-sm:w-[72px]">From</span>
          {fromName === '' && fromEmail === '' ? (
            <a href="#/settings?tab=sender" className="min-w-0 flex-1 truncate text-[13px] font-medium text-[var(--nl-ink-2)] underline underline-offset-2 hover:text-[var(--nl-ink)]">
              Set the sender
            </a>
          ) : (
            <span className="min-w-0 flex-1 truncate text-[13px]">
              <span className="font-medium">{fromName}</span>
              {fromEmail !== '' && <span className="text-[var(--nl-muted)]"> &lt;{doc.from_email || fromEmail}&gt;</span>}
            </span>
          )}
        </div>
      )}
      <div className="flex items-center gap-3 border-b border-[var(--nl-hair)]">
        <span onClick={() => focusEnd(subjectRef.current)} className="w-[88px] shrink-0 cursor-text text-[12px] text-[var(--nl-muted)] max-sm:w-[72px]">
          Subject
        </span>
        <Editable
          singleLine
          label="Subject"
          value={doc.subject}
          onChange={setSubject}
          placeholder="What is this issue about?"
          elRef={(el) => {
            subjectRef.current = el;
          }}
          className={cn(field, 'font-semibold')}
        />
        {subjectLen > 50 && <span className={cn('nl-num shrink-0 text-[11.5px]', subjectLen > 80 ? 'text-[var(--nl-amber)]' : 'text-[var(--nl-muted)]')}>{subjectLen} characters</span>}
        <button ref={subjTag} type="button" aria-label="Personal tag in the subject" title="Personal tag" onMouseDown={rememberCaret} onClick={() => setTagFor(tagFor === 'subject' ? null : 'subject')} className="nl-focus flex size-7 shrink-0 items-center justify-center rounded-[5px] text-[var(--nl-muted)] hover:bg-[var(--nl-hover)] hover:text-[var(--nl-ink)]">
          <Braces size={14} aria-hidden />
        </button>
        {onIdeas !== undefined && (
          <button ref={ideas} type="button" aria-label="Ideas" title="Subject line ideas" onClick={() => ideas.current !== null && onIdeas(ideas.current)} className="nl-focus flex h-7 shrink-0 items-center gap-1 rounded-[5px] px-2 text-[12px] font-medium text-[var(--nl-ink-2)] hover:bg-[var(--nl-hover)] hover:text-[var(--nl-ink)]">
            <Lightbulb size={14} aria-hidden />
            <span className="max-sm:hidden">Ideas</span>
          </button>
        )}
      </div>
      <div className="flex items-center gap-3">
        <span onClick={() => focusEnd(preRef.current)} className="w-[88px] shrink-0 cursor-text text-[12px] text-[var(--nl-muted)] max-sm:w-[72px]">
          Preview text
        </span>
        <Editable
          singleLine
          label="Preview text"
          value={doc.preheader}
          onChange={setPre}
          elRef={(el) => {
            preRef.current = el;
          }}
          className={field}
        />
        {preLen > 90 && <span className={cn('nl-num shrink-0 text-[11.5px]', preLen > 140 ? 'text-[var(--nl-amber)]' : 'text-[var(--nl-muted)]')}>{preLen} characters</span>}
        <button ref={preTag} type="button" aria-label="Personal tag in the preview text" title="Personal tag" onMouseDown={rememberCaret} onClick={() => setTagFor(tagFor === 'preheader' ? null : 'preheader')} className="nl-focus flex size-7 shrink-0 items-center justify-center rounded-[5px] text-[var(--nl-muted)] hover:bg-[var(--nl-hover)] hover:text-[var(--nl-ink)]">
          <Braces size={14} aria-hidden />
        </button>
      </div>
      <Popover anchor={tagFor === 'preheader' ? preTag : subjTag} open={tagFor !== null} onClose={() => setTagFor(null)} align="end">
        <TagMenu
          onPick={(t) => {
            const which = tagFor;
            setTagFor(null);
            const el = which === 'subject' ? subjectRef.current : preRef.current;
            if (el !== null) insertInEditable(el, t);
          }}
        />
      </Popover>
    </div>
  );
}
