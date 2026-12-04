/**
 * Small pieces several pages share: the stage chip, the reply label chip,
 * text edited in place (click to edit, Enter or leaving saves, Esc cancels),
 * a person's email body as plain text, and a long body clamped to six lines.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { cn } from '../../kit/index.ts';
import { LABEL_TEXT, STAGE_LABEL, labelTone, stageTone } from '../lib/stages.ts';
import type { ReplyLabel, Stage } from '../lib/types.ts';
import { FIELD, Tag } from './ui.tsx';

export function StageChip({ stage, className }: { stage: Stage; className?: string | undefined }): React.JSX.Element {
  return (
    <Tag tone={stageTone(stage)} className={className}>
      {STAGE_LABEL[stage] ?? stage}
    </Tag>
  );
}

export function LabelChip({ label, className }: { label: ReplyLabel | ''; className?: string | undefined }): React.JSX.Element {
  return (
    <Tag tone={labelTone(label)} className={className}>
      {label === '' ? 'Reading' : LABEL_TEXT[label]}
    </Tag>
  );
}

/**
 * Text edited in place: it reads as text (the hand cursor until focused),
 * a click turns it into a field, Enter (or leaving) saves, Esc cancels.
 * `multiline` grows with its text and saves on leaving or Ctrl Enter.
 */
export function InlineText({ value, onSave, label, placeholder, multiline, className, textClass, editing: editingProp, onEditing, display }: { value: string; onSave: (v: string) => Promise<unknown> | void; label: string; placeholder?: string | undefined; multiline?: boolean | undefined; className?: string | undefined; textClass?: string | undefined; editing?: boolean | undefined; onEditing?: ((v: boolean) => void) | undefined; display?: string | undefined }): React.JSX.Element {
  const [own, setOwn] = useState(false);
  const editing = editingProp ?? own;
  const setEditing = (v: boolean): void => {
    setOwn(v);
    onEditing?.(v);
  };
  const [text, setText] = useState(value);
  const ref = useRef<HTMLTextAreaElement & HTMLInputElement>(null);
  useEffect(() => {
    if (!editing) setText(value);
  }, [value, editing]);
  useEffect(() => {
    if (!editing) return;
    const el = ref.current;
    if (el === null) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, [editing]);
  useEffect(() => {
    const el = ref.current;
    if (!editing || !multiline || el === null) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(420, el.scrollHeight + 2)}px`;
  }, [text, editing, multiline]);
  const save = (): void => {
    setEditing(false);
    const v = multiline === true ? text.replace(/\s+$/, '') : text.trim();
    if (v !== value) void onSave(v);
  };
  if (editing)
    return multiline === true ? (
      <textarea
        ref={ref}
        value={text}
        aria-label={label}
        onChange={(e) => setText(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            setText(value);
            setEditing(false);
          }
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) save();
        }}
        className={cn(FIELD, 'oo-scroll oo-wrap block resize-none px-2.5 py-1.5 text-[13px] leading-5', className)}
      />
    ) : (
      <input
        ref={ref}
        value={text}
        aria-label={label}
        onChange={(e) => setText(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            setText(value);
            setEditing(false);
          }
          if (e.key === 'Enter') save();
        }}
        className={cn(FIELD, 'h-8 px-2 text-[13px]', className)}
      />
    );
  return (
    <span
      role="button"
      tabIndex={0}
      title={`Edit ${label.toLowerCase()}`}
      aria-label={`${label}: ${value || placeholder || ''}. Edit`}
      onClick={() => setEditing(true)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          setEditing(true);
        }
      }}
      className={cn('oo-focus oo-wrap -mx-1 rounded-[4px] px-1 py-0.5 transition-colors duration-150 hover:bg-[var(--oo-hover)]', multiline === true && 'whitespace-pre-wrap', value === '' && 'text-[var(--oo-muted)]', textClass)}
    >
      {value !== '' ? (display ?? value) : (placeholder ?? 'Add')}
    </span>
  );
}

/** An email or reply body as plain text, wrapping long words. */
export function Body({ text, className }: { text: string; className?: string | undefined }): React.JSX.Element {
  return <div className={cn('oo-wrap whitespace-pre-wrap text-[13px] leading-5 text-[var(--oo-ink)]', className)}>{text}</div>;
}

/**
 * A long body (a reply in full) clamped to six lines, with "Show all" when
 * there is more; the whole text stays one click away and never widens its column.
 */
export function Clamped({ text, className, lines = 6 }: { text: string; className?: string | undefined; lines?: number | undefined }): React.JSX.Element {
  const ref = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [over, setOver] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el === null) return;
    const check = (): void => setOver(el.scrollHeight > el.clientHeight + 1);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, [text, open]);
  return (
    <div className={cn('flex min-w-0 flex-col gap-1.5', className)}>
      <div ref={ref} className="oo-wrap whitespace-pre-wrap text-[13px] leading-5 text-[var(--oo-ink)]" style={open ? undefined : { display: '-webkit-box', WebkitLineClamp: lines, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
        {text}
      </div>
      {(over || open) && (
        <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="oo-focus hit inline-flex w-fit items-center gap-1 rounded-[3px] text-[12px] font-medium text-[var(--oo-ink-2)] transition-colors duration-150 hover:text-[var(--oo-ink)]">
          {open ? <ChevronUp size={13} aria-hidden /> : <ChevronDown size={13} aria-hidden />}
          {open ? 'Show less' : 'Show all'}
        </button>
      )}
    </div>
  );
}
