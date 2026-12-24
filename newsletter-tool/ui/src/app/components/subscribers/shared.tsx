/**
 * Pieces the Subscribers screens share: the status chip, "last activity" in
 * words, a tag field that suggests the tags already in use, the custom
 * fields editor, a CSV download, and small hooks.
 */
import { useEffect, useRef, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { ago, STATUS_WORD } from '../../lib/format.ts';
import type { SubStatus } from '../../lib/types.ts';
import { Chip, IconButton, Popover } from '../ui.tsx';
import type { ChipTone } from '../ui.tsx';

export const STATUS_TONE: Record<string, ChipTone> = {
  subscribed: 'green',
  pending: 'amber',
  unsubscribed: 'neutral',
  bounced: 'red',
  complained: 'red',
};

export function StatusChip({ status, className }: { status: SubStatus | string; className?: string }): React.JSX.Element {
  return (
    <Chip tone={STATUS_TONE[status] ?? 'neutral'} {...(className !== undefined ? { className } : {})}>
      {STATUS_WORD[status] ?? status}
    </Chip>
  );
}

/** "Clicked 3 days ago", "Opened yesterday", "No opens yet", "No emails yet"; "Got 3 emails" while opens are not counted. */
export function lastActivity(r: { last_opened: string; last_clicked: string; emails_sent: number }, counting = true): string {
  const o = r.last_opened ? new Date(r.last_opened).getTime() : 0;
  const c = r.last_clicked ? new Date(r.last_clicked).getTime() : 0;
  if (c > 0 && c >= o) return `Clicked ${ago(r.last_clicked)}`;
  if (o > 0) return `Opened ${ago(r.last_opened)}`;
  if (r.emails_sent === 0) return 'No emails yet';
  return counting ? 'No opens yet' : `Got ${r.emails_sent === 1 ? '1 email' : `${r.emails_sent.toLocaleString()} emails`}`;
}

/** A round badge with the person's first letter. */
export function Avatar({ name, email, size = 28 }: { name: string; email: string; size?: number }): React.JSX.Element {
  const letter = (name || email || '?').trim().slice(0, 1).toUpperCase();
  return (
    <span style={{ width: size, height: size, fontSize: Math.round(size * 0.4) }} className="flex shrink-0 items-center justify-center rounded-full bg-[var(--nl-sunken)] font-semibold text-[var(--nl-ink-2)]">
      {letter}
    </span>
  );
}

/** Save text as a file the browser downloads. */
export function downloadText(fileName: string, text: string, type = 'text/csv;charset=utf-8'): void {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** True below a width (phones), following window resizes. */
export function useNarrow(px = 768): boolean {
  const q = `(max-width: ${px - 1}px)`;
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const on = (): void => setNarrow(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, [q]);
  return narrow;
}

/**
 * Tags typed as text (comma or Enter adds one) with the tags already in use
 * offered underneath as you type.
 */
export function TagField({
  value,
  onChange,
  suggestions,
  placeholder,
  label,
  autoFocus,
  className,
}: {
  value: string[];
  onChange: (v: string[]) => void;
  suggestions: { name: string; count?: number }[];
  placeholder?: string;
  label: string;
  autoFocus?: boolean;
  className?: string;
}): React.JSX.Element {
  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);
  const [hi, setHi] = useState(0);
  const [browse, setBrowse] = useState(false);
  const box = useRef<HTMLDivElement | null>(null);
  const input = useRef<HTMLInputElement | null>(null);
  const low = value.map((v) => v.toLowerCase());
  const t = text.trim().toLowerCase();
  const offers = suggestions.filter((s) => !low.includes(s.name.toLowerCase()) && (t === '' || s.name.toLowerCase().includes(t))).slice(0, 8);
  const add = (raw: string): void => {
    const v = raw.trim().toLowerCase().replace(/,+$/, '');
    if (v !== '' && !low.includes(v)) onChange([...value, v]);
    setText('');
    setHi(0);
    setBrowse(false);
  };
  return (
    <>
      <div ref={box} className={cn('nl-field flex min-h-8 flex-wrap items-center gap-1 px-1.5 py-1', className)} onClick={() => input.current?.focus()}>
        {value.map((tg) => (
          <span key={tg} className="nl-in inline-flex h-6 items-center gap-1 rounded-full bg-[var(--nl-sunken)] pl-2 pr-1 text-[12px] ring-1 ring-inset ring-[var(--nl-hair)]">
            {tg}
            <button
              type="button"
              aria-label={`Remove ${tg}`}
              onClick={(e) => {
                e.stopPropagation();
                onChange(value.filter((x) => x !== tg));
              }}
              className="flex size-4 items-center justify-center rounded-full text-[var(--nl-muted)] hover:bg-[var(--nl-active)] hover:text-[var(--nl-ink)]"
            >
              <X size={11} aria-hidden />
            </button>
          </span>
        ))}
        <input
          ref={input}
          aria-label={label}
          value={text}
          autoFocus={autoFocus}
          placeholder={value.length === 0 ? placeholder : ''}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            setFocused(false);
            setBrowse(false);
            if (text.trim() !== '') add(text);
          }}
          onChange={(e) => {
            setText(e.target.value);
            setHi(0);
            setFocused(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' && offers.length > 0) {
              e.preventDefault();
              if (!browse && t === '') setBrowse(true);
              else setHi((h) => Math.min(offers.length - 1, h + 1));
            } else if (e.key === 'ArrowUp' && offers.length > 0) {
              e.preventDefault();
              setHi((h) => Math.max(0, h - 1));
            } else if (e.key === 'Escape' && browse) {
              e.preventDefault();
              e.stopPropagation();
              setBrowse(false);
            } else if (e.key === 'Enter' || e.key === ',' || e.key === 'Tab') {
              if (e.key === 'Tab' && text.trim() === '') return;
              e.preventDefault();
              const shown = t !== '' || browse;
              const pick = shown && offers[hi] !== undefined && e.key !== ',' && (t === '' || offers[hi]?.name.toLowerCase().includes(t)) ? offers[hi]?.name ?? text : text;
              add(pick);
            } else if (e.key === 'Backspace' && text === '' && value.length > 0) onChange(value.slice(0, -1));
          }}
          className="h-6 min-w-[90px] flex-1 bg-transparent px-1 text-[13px] outline-none placeholder:text-[var(--nl-faint)]"
        />
      </div>
      <Popover anchor={box} open={focused && offers.length > 0 && (t !== '' || browse)} onClose={() => setFocused(false)} width={Math.max(200, Math.min(320, box.current?.offsetWidth ?? 240))}>
        {offers.map((s, i) => (
          <button
            key={s.name}
            type="button"
            role="option"
            aria-selected={i === hi}
            onMouseDown={(e) => {
              e.preventDefault();
              add(s.name);
            }}
            onMouseEnter={() => setHi(i)}
            className={cn('flex h-8 w-full items-center gap-2 rounded-[var(--nl-radius-sm)] px-2 text-left text-[13px]', i === hi ? 'bg-[var(--nl-hover)]' : '')}
          >
            <span className="min-w-0 flex-1 truncate">{s.name}</span>
            {s.count !== undefined && <span className="nl-num shrink-0 text-[12px] text-[var(--nl-muted)]">{s.count === 1 ? '1 person' : `${s.count.toLocaleString()} people`}</span>}
          </button>
        ))}
      </Popover>
    </>
  );
}

interface FieldRow {
  k: string;
  v: string;
  key: number;
}

let rowKey = 0;

function rowsOf(value: Record<string, string>): FieldRow[] {
  return Object.entries(value).map(([k, v]) => ({ k, v, key: ++rowKey }));
}

function objOf(rows: FieldRow[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const r of rows) if (r.k.trim() !== '') out[r.k.trim()] = r.v;
  return out;
}

/**
 * Custom fields as name / value rows. `commit` is called with all of them
 * when a row is left (or on every change when `live` is set, for forms).
 */
export function FieldsEditor({ value, onCommit, live, names = [] }: { value: Record<string, string>; onCommit: (v: Record<string, string>) => void; live?: boolean; names?: string[] }): React.JSX.Element {
  const [rows, setRows] = useState<FieldRow[]>(() => rowsOf(value));
  const editing = useRef(false);
  const sig = JSON.stringify(value);
  useEffect(() => {
    if (!editing.current) setRows(rowsOf(JSON.parse(sig) as Record<string, string>));
  }, [sig]);
  const listId = useRef(`nl-fields-${++rowKey}`).current;
  const change = (next: FieldRow[]): void => {
    setRows(next);
    if (live === true) onCommit(objOf(next));
  };
  const commit = (next = rows): void => {
    editing.current = false;
    const a = objOf(next);
    if (JSON.stringify(a) !== JSON.stringify(objOf(rowsOf(value)))) onCommit(a);
  };
  return (
    <div className="flex flex-col gap-1.5">
      {rows.map((r, i) => (
        <div key={r.key} className="nl-in flex items-center gap-1.5">
          <input
            aria-label="Field name"
            value={r.k}
            list={listId}
            placeholder="Field, e.g. company"
            onFocus={() => (editing.current = true)}
            onBlur={() => commit()}
            onChange={(e) => change(rows.map((x, j) => (j === i ? { ...x, k: e.target.value } : x)))}
            className="nl-field h-8 w-[42%] min-w-0 px-2.5 text-[13px]"
          />
          <input
            aria-label={`Value of ${r.k || 'the field'}`}
            value={r.v}
            placeholder="Value"
            onFocus={() => (editing.current = true)}
            onBlur={() => commit()}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            onChange={(e) => change(rows.map((x, j) => (j === i ? { ...x, v: e.target.value } : x)))}
            className="nl-field h-8 min-w-0 flex-1 px-2.5 text-[13px]"
          />
          <IconButton
            icon={X}
            label={`Remove ${r.k || 'this field'}`}
            onClick={() => {
              const next = rows.filter((_x, j) => j !== i);
              setRows(next);
              if (live === true) onCommit(objOf(next));
              else commit(next);
            }}
          />
        </div>
      ))}
      <datalist id={listId}>
        {names.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>
      <button
        type="button"
        onClick={() => {
          editing.current = true;
          setRows([...rows, { k: '', v: '', key: ++rowKey }]);
        }}
        className="nl-focus inline-flex h-7 w-fit items-center gap-1.5 rounded-[var(--nl-radius-sm)] px-1.5 text-[12.5px] font-medium text-[var(--nl-ink-2)] hover:bg-[var(--nl-hover)] hover:text-[var(--nl-ink)]"
      >
        <Plus size={13} aria-hidden />
        Add field
      </button>
    </div>
  );
}
