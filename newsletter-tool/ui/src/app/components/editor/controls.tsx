/** Small controls the editor's panels share: alignment, colour, link, tags, a slider. */
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { AlignCenter, AlignLeft, AlignRight, Check, ChevronDown, RotateCcw, X } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import type { Align } from '../../lib/types.ts';
import { Input, Popover } from '../ui.tsx';
import { cleanLink } from './model.ts';

export function Label({ children, aside }: { children: ReactNode; aside?: ReactNode }): React.JSX.Element {
  return (
    <div className="flex min-h-5 items-center gap-2">
      <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-[var(--nl-ink-2)]">{children}</span>
      {aside}
    </div>
  );
}

export function Group({ title, children, aside }: { title: ReactNode; children: ReactNode; aside?: ReactNode }): React.JSX.Element {
  return (
    <section className="flex flex-col gap-3 border-b border-[var(--nl-hair)] px-4 py-4 last:border-b-0">
      <div className="flex min-h-5 items-center gap-2">
        <h3 className="min-w-0 flex-1 truncate text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[var(--nl-muted)]">{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function Stack({ label, children, aside }: { label: ReactNode; children: ReactNode; aside?: ReactNode }): React.JSX.Element {
  return (
    <div className="flex flex-col gap-1.5">
      <Label aside={aside}>{label}</Label>
      {children}
    </div>
  );
}

export function AlignControl({ value, onChange }: { value: Align; onChange: (a: Align) => void }): React.JSX.Element {
  const opts: { v: Align; icon: typeof AlignLeft; label: string }[] = [
    { v: 'left', icon: AlignLeft, label: 'Left' },
    { v: 'center', icon: AlignCenter, label: 'Centre' },
    { v: 'right', icon: AlignRight, label: 'Right' },
  ];
  return (
    <div role="radiogroup" aria-label="Alignment" className="inline-flex items-center gap-0.5 rounded-[var(--nl-radius-sm)] bg-[var(--nl-card)] p-0.5">
      {opts.map((o) => (
        <button
          key={o.v}
          type="button"
          role="radio"
          aria-checked={value === o.v}
          aria-label={o.label}
          title={o.label}
          onClick={() => onChange(o.v)}
          className={cn('nl-focus flex h-7 w-9 items-center justify-center rounded-[calc(var(--nl-radius-sm)-2px)] transition-colors', value === o.v ? 'bg-[var(--nl-main)] text-[var(--nl-ink)] shadow-[var(--nl-shadow)]' : 'text-[var(--nl-muted)] hover:text-[var(--nl-ink)]')}
        >
          <o.icon size={15} strokeWidth={1.9} aria-hidden />
        </button>
      ))}
    </div>
  );
}

/** "Use the brand": a quiet reset shown when a value is this issue's own. */
export function ResetButton({ onClick, label = 'Use the brand' }: { onClick: () => void; label?: string | undefined }): React.JSX.Element {
  return (
    <button type="button" onClick={onClick} title={label} className="nl-focus inline-flex h-5 shrink-0 items-center gap-1 rounded-[4px] px-1 text-[11.5px] font-medium text-[var(--nl-muted)] hover:bg-[var(--nl-hover)] hover:text-[var(--nl-ink)]">
      <RotateCcw size={11} aria-hidden />
      {label}
    </button>
  );
}

const PRESETS = ['#ffffff', '#f4f4f5', '#eef1ec', '#fdf6ec', '#18181b', '#27272a', '#52525b', '#ff4f18', '#c81e1e', '#b45309', '#15803d', '#2f6b3b', '#0f766e', '#1d4ed8', '#6d28d9', '#be185d'];

function validHex(v: string): string {
  const t = v.trim().replace(/^([0-9a-f]{3}|[0-9a-f]{6})$/i, '#$1');
  if (/^#[0-9a-fA-F]{6}$/.test(t)) return t.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(t)) return `#${t[1]}${t[1]}${t[2]}${t[2]}${t[3]}${t[3]}`.toLowerCase();
  return '';
}

/** A colour: the swatch opens presets, a hex field and the system picker. */
export function ColorControl({ value, onChange, label, onReset, resetLabel }: { value: string; onChange: (hex: string, done: boolean) => void; label: string; onReset?: (() => void) | undefined; resetLabel?: string }): React.JSX.Element {
  const ref = useRef<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return (
    <>
      <button
        ref={ref}
        type="button"
        aria-label={`${label}: ${value}`}
        onClick={() => setOpen((v) => !v)}
        className="nl-focus nl-field flex h-8 w-full items-center gap-2 px-1.5 text-left text-[12.5px]"
      >
        <span className="size-5 shrink-0 rounded-[4px] ring-1 ring-inset ring-black/10" style={{ background: value }} />
        <span className="nl-num min-w-0 flex-1 truncate uppercase text-[var(--nl-ink-2)]">{value}</span>
        <ChevronDown size={13} aria-hidden className="text-[var(--nl-muted)]" />
      </button>
      <Popover anchor={ref} open={open} onClose={() => setOpen(false)} width={232} className="p-2.5">
        <div className="grid grid-cols-8 gap-1.5">
          {PRESETS.map((c) => (
            <button key={c} type="button" aria-label={c} title={c} onClick={() => onChange(c, true)} className={cn('nl-focus relative size-6 rounded-full ring-1 ring-inset ring-black/10 transition-transform hover:scale-110')} style={{ background: c }}>
              {c === value && <Check size={12} strokeWidth={3} aria-hidden className="absolute inset-0 m-auto mix-blend-difference" color="#fff" />}
            </button>
          ))}
        </div>
        <div className="mt-2.5 flex items-center gap-1.5">
          <input type="color" aria-label={`${label}: pick`} value={validHex(value) || '#000000'} onChange={(e) => onChange(e.target.value, false)} className="h-8 w-9 shrink-0 cursor-pointer rounded-[var(--nl-radius-sm)] border border-[var(--nl-line)] bg-transparent p-0.5" />
          <Input
            aria-label={`${label}: hex`}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              const h = validHex(e.target.value);
              if (h !== '') onChange(h, false);
            }}
            className="nl-num uppercase"
          />
        </div>
        {onReset !== undefined && (
          <div className="mt-2 flex justify-end">
            <ResetButton
              label={resetLabel}
              onClick={() => {
                onReset();
                setOpen(false);
              }}
            />
          </div>
        )}
      </Popover>
    </>
  );
}

/** A link field: commits only an address people can click (http(s), mailto, a bare domain, a personal tag). */
export function LinkInput({ value, onChange, placeholder = 'https://…', label }: { value: string; onChange: (v: string) => void; placeholder?: string; label: string }): React.JSX.Element {
  const [text, setText] = useState(value);
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(value);
  }, [value]);
  const bad = text.trim() !== '' && cleanLink(text) === '';
  return (
    <Input
      aria-label={label}
      aria-invalid={bad}
      title={bad ? 'Not a link people can click' : undefined}
      value={text}
      placeholder={placeholder}
      onFocus={() => (focused.current = true)}
      onBlur={() => {
        focused.current = false;
        setText(value);
      }}
      onChange={(e) => {
        setText(e.target.value);
        const v = e.target.value.trim();
        if (v === '') onChange('');
        else if (cleanLink(v) !== '') onChange(cleanLink(v));
      }}
      className={cn(bad && '!border-[var(--nl-red)]')}
    />
  );
}

/** Pick several tags from the list's tags (with how many people have each). */
export function TagPicker({ value, onChange, tags, label, placeholder }: { value: string[]; onChange: (v: string[]) => void; tags: { name: string; count: number }[]; label: string; placeholder: string }): React.JSX.Element {
  const ref = useRef<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const shown = tags.filter((t) => t.name.toLowerCase().includes(q.trim().toLowerCase()));
  const toggle = (t: string): void => onChange(value.includes(t) ? value.filter((x) => x !== t) : [...value, t]);
  return (
    <>
      <div className="nl-field flex min-h-8 flex-wrap items-center gap-1 px-1.5 py-1">
        {value.map((t) => (
          <span key={t} className="inline-flex h-6 items-center gap-1 rounded-full bg-[var(--nl-card)] pl-2 pr-1 text-[12px] ring-1 ring-inset ring-[var(--nl-hair)]">
            {t}
            <button type="button" aria-label={`Remove ${t}`} onClick={() => toggle(t)} className="flex size-4 items-center justify-center rounded-full text-[var(--nl-muted)] hover:bg-[var(--nl-active)] hover:text-[var(--nl-ink)]">
              <X size={11} aria-hidden />
            </button>
          </span>
        ))}
        <button ref={ref} type="button" aria-label={label} onClick={() => setOpen((v) => !v)} className="nl-focus flex h-6 min-w-[60px] flex-1 items-center justify-between gap-1 rounded-[4px] px-1 text-left text-[12.5px] text-[var(--nl-faint)] hover:text-[var(--nl-ink-2)]">
          <span className="truncate">{value.length === 0 ? placeholder : 'Add'}</span>
          <ChevronDown size={13} aria-hidden />
        </button>
      </div>
      <Popover anchor={ref} open={open} onClose={() => setOpen(false)} width={240}>
        <div className="p-1">
          <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a tag" aria-label="Find a tag" className="h-7" />
        </div>
        {shown.length === 0 ? (
          <div className="px-2 py-3 text-center text-[12.5px] text-[var(--nl-muted)]">{tags.length === 0 ? 'No tags yet' : 'No tag matches'}</div>
        ) : (
          shown.map((t) => (
            <button key={t.name} type="button" role="menuitemcheckbox" aria-checked={value.includes(t.name)} onClick={() => toggle(t.name)} className="nl-focus flex h-8 w-full items-center gap-2 rounded-[var(--nl-radius-sm)] px-2 text-left text-[13px] hover:bg-[var(--nl-main-hover)]">
              <span className={cn('flex size-4 shrink-0 items-center justify-center rounded-[4px] border', value.includes(t.name) ? 'border-[var(--nl-ink)] bg-[var(--nl-ink)] text-[var(--nl-page)]' : 'border-[var(--nl-line)]')}>{value.includes(t.name) && <Check size={11} strokeWidth={3} aria-hidden />}</span>
              <span className="min-w-0 flex-1 truncate">{t.name}</span>
              <span className="nl-num shrink-0 text-[11.5px] text-[var(--nl-muted)]">{t.count === 1 ? '1 person' : `${t.count.toLocaleString()} people`}</span>
            </button>
          ))
        )}
      </Popover>
    </>
  );
}

/** A slider with its value and unit. */
export function Slider({ value, min, max, step, onChange, unit, label }: { value: number; min: number; max: number; step: number; onChange: (v: number, done: boolean) => void; unit: string; label: string }): React.JSX.Element {
  return (
    <div className="flex items-center gap-3">
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value), false)}
        onPointerUp={(e) => onChange(Number((e.target as HTMLInputElement).value), true)}
        className="h-1.5 min-w-0 flex-1 accent-[var(--nl-accent)]"
      />
      <span className="nl-num w-[52px] shrink-0 text-right text-[12.5px] text-[var(--nl-ink-2)]">
        {value} {unit}
      </span>
    </div>
  );
}
