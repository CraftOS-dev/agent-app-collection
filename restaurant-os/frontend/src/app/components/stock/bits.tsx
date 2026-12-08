/**
 * Small pieces the stock screens share: quantities with their unit, percent
 * and change chips, the quadrant tags of menu engineering, your AI agent's
 * mark, a decimal field, and the ingredient combobox of the recipe builder
 * (type to find a stock item, Enter picks, or keep the name for an
 * ingredient not in stock yet).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ArrowDown, ArrowUp, Package, Plus, Sparkle } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { FIELD, Popover, Tag } from '../ui.tsx';
import type { Tone } from '../ui.tsx';
import { has, t } from '../../lib/i18n.ts';
import { latinDigits, outletLocale } from '../../lib/format.ts';
import type { EngClass } from './types.ts';

/* ------------------------------------------------------------- numbers */

/** A quantity, up to 3 decimals, in the outlet's locale. */
export function qty(n: number | null | undefined, digits = 3): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '';
  return n.toLocaleString(outletLocale(), { maximumFractionDigits: digits });
}

/** A unit's name for people ("kg", "case", "each"). */
export function unitName(u: string): string {
  return has('stock.unit.' + u) ? t('stock.unit.' + u) : u;
}

export function qtyUnit(n: number | null | undefined, unit: string, digits = 3): string {
  if (n === null || n === undefined) return '';
  return qty(n, digits) + ' ' + unitName(unit);
}

/** Basis points as a percent with one decimal ("63.6%"). */
export function pct(bp: number | null | undefined, digits = 1): string {
  if (bp === null || bp === undefined || !Number.isFinite(bp)) return '';
  return (bp / 10000).toLocaleString(outletLocale(), { style: 'percent', minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/** A price change chip: up is red (dearer), down is green. */
export function ChangeChip({ bp, className }: { bp: number; className?: string | undefined }): React.JSX.Element {
  const up = bp > 0;
  const Icon = up ? ArrowUp : ArrowDown;
  return (
    <span className={cn('ro-mono ro-num inline-flex h-[18px] shrink-0 items-center gap-0.5 whitespace-nowrap rounded-[3px] px-1 text-[11px] font-medium', up ? 'bg-[var(--ro-bad-soft)] text-[var(--ro-bad)]' : 'bg-[var(--ro-good-soft)] text-[var(--ro-good)]', className)}>
      <Icon size={11} strokeWidth={2.2} aria-hidden />
      {t(up ? 'stock.price_up' : 'stock.price_down', { pct: pct(Math.abs(bp)) })}
    </span>
  );
}

/** Parse a decimal typed in the outlet's way ("1,5" or "1.5"); null when not a number. */
export function decimal(text: string): number | null {
  const s = latinDigits(text).trim().replace(/\s/g, '');
  if (s === '') return null;
  const dec = latinDigits((1.5).toLocaleString(outletLocale())).charAt(1);
  let n = s;
  if (dec === ',') n = n.replace(/\./g, '').replace(',', '.');
  else n = n.replace(/,/g, '');
  if (!/^-?\d*\.?\d+$|^-?\d+\.$/.test(n)) return null;
  const v = Number(n);
  return Number.isFinite(v) ? v : null;
}

/** A decimal field (quantities, costs with more decimals than money). */
export function DecimalInput({ value, onChange, label, className, placeholder, autoFocus, big, onEnter, invalid }: { value: number | null; onChange: (v: number | null) => void; label: string; className?: string | undefined; placeholder?: string | undefined; autoFocus?: boolean | undefined; big?: boolean | undefined; onEnter?: (() => void) | undefined; invalid?: boolean | undefined }): React.JSX.Element {
  const [text, setText] = useState(() => (value === null ? '' : qty(value, 6)));
  const last = useRef(value);
  useEffect(() => {
    if (value !== last.current) {
      last.current = value;
      setText(value === null ? '' : qty(value, 6));
    }
  }, [value]);
  const bad = text.trim() !== '' && decimal(text) === null;
  return (
    <input
      value={text}
      inputMode="decimal"
      aria-label={label}
      aria-invalid={bad || invalid === true}
      placeholder={placeholder}
      autoFocus={autoFocus}
      onFocus={(e) => e.currentTarget.select()}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && onEnter !== undefined) {
          e.preventDefault();
          onEnter();
        }
      }}
      onChange={(e) => {
        setText(e.target.value);
        const v = decimal(e.target.value);
        last.current = v;
        onChange(v);
      }}
      className={cn(FIELD, 'ro-mono ro-num px-2.5 text-end', big === true ? 'h-12 text-[18px]' : 'h-8 text-[13px]', className)}
    />
  );
}

/* ------------------------------------------------------------- the agent */

/** Your AI agent's mark: black and white with Sparkle. */
export function AgentMark({ title }: { title?: string | undefined }): React.JSX.Element {
  return (
    <span title={title ?? t('stock.agent_made')} aria-label={title ?? t('stock.agent_made')} className="inline-flex size-[18px] shrink-0 items-center justify-center rounded-[5px] bg-[var(--ro-agent)] text-[var(--ro-agent-ink)]">
      <Sparkle size={11} strokeWidth={2.2} aria-hidden />
    </span>
  );
}

/* ------------------------------------------------------------ quadrants */

export const CLASS_TONE: Record<EngClass, Tone> = { star: 'good', plowhorse: 'warn', puzzle: 'rh', dog: 'faint' };
export const CLASS_COLOR: Record<EngClass, string> = { star: 'var(--ro-good)', plowhorse: 'var(--ro-warn)', puzzle: 'var(--ro-rh)', dog: 'var(--ro-muted)' };

export function ClassTag({ cls }: { cls: EngClass | null }): React.JSX.Element {
  if (cls === null) return <Tag tone="faint">{t('stock.eng.unknown')}</Tag>;
  return <Tag tone={CLASS_TONE[cls]}>{t('stock.eng.' + cls)}</Tag>;
}

/* ------------------------------------------------------------ status tags */

const PO_TONE: Record<string, Tone> = { draft: 'faint', proposed: 'agent', approved: 'rh', sent: 'lh', partial: 'warn', received: 'good', closed: 'neutral', cancelled: 'faint' };
export function PoStatus({ status }: { status: string }): React.JSX.Element {
  return <Tag tone={PO_TONE[status] ?? 'neutral'}>{t('stock.po.' + status)}</Tag>;
}

const INV_TONE: Record<string, Tone> = { waiting: 'faint', read: 'warn', matched: 'rh', disputed: 'bad', posted: 'good', failed: 'bad' };
export function InvoiceStatus({ status }: { status: string }): React.JSX.Element {
  return <Tag tone={INV_TONE[status] ?? 'neutral'}>{t('stock.inv.' + status)}</Tag>;
}

/* --------------------------------------------------- ingredient combobox */

export interface Pickable {
  id: string;
  name: string;
  sub: string;
  kind: 'stock' | 'recipe';
}

/**
 * Type to find an ingredient: the list narrows as you type, arrows move,
 * Enter picks the highlighted one, or keeps what you typed as an ingredient
 * not in stock yet (costing flags it). `onAdd` offers to add it to stock.
 */
export function IngredientInput({ items, onPick, onName, onAdd, placeholder, autoFocus, label }: { items: Pickable[]; onPick: (p: Pickable) => void; onName: (name: string) => void; onAdd?: ((name: string) => void) | undefined; placeholder?: string | undefined; autoFocus?: boolean | undefined; label: string }): React.JSX.Element {
  const ref = useRef<HTMLInputElement | null>(null);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const shown = useMemo(() => {
    const n = q.trim().toLowerCase();
    if (n === '') return items.slice(0, 50);
    const starts = items.filter((i) => i.name.toLowerCase().startsWith(n));
    const inside = items.filter((i) => !i.name.toLowerCase().startsWith(n) && (i.name + ' ' + i.sub).toLowerCase().includes(n));
    return starts.concat(inside).slice(0, 50);
  }, [items, q]);
  const exact = shown.some((i) => i.name.toLowerCase() === q.trim().toLowerCase());
  const extra = q.trim() !== '' && !exact;
  const total = shown.length + (extra ? (onAdd !== undefined ? 2 : 1) : 0);
  const pick = (idx: number): void => {
    if (idx < shown.length) {
      const p = shown[idx];
      if (p !== undefined) onPick(p);
    } else if (idx === shown.length) onName(q.trim());
    else if (onAdd !== undefined) onAdd(q.trim());
    setQ('');
    setOpen(false);
    setAt(0);
  };
  return (
    <>
      <input
        ref={ref}
        value={q}
        aria-label={label}
        role="combobox"
        aria-expanded={open}
        autoFocus={autoFocus}
        placeholder={placeholder}
        onClick={() => setOpen(true)}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
          setAt(0);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            if (!open) setOpen(true);
            else setAt((i) => Math.min(total - 1, i + 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setAt((i) => Math.max(0, i - 1));
          } else if (e.key === 'Enter') {
            e.preventDefault();
            if (total > 0) pick(at);
          } else if (e.key === 'Escape') setOpen(false);
        }}
        className={cn(FIELD, 'h-9 px-2.5 text-[13px]')}
      />
      <Popover anchor={ref} open={open && total > 0} onClose={() => setOpen(false)} width={Math.max(280, ref.current?.offsetWidth ?? 0)} label={label} className="p-1">
        <div role="listbox" aria-label={label} className="ro-scroll max-h-[260px] overflow-y-auto">
          {shown.map((p, idx) => (
            <Opt key={p.kind + p.id} on={idx === at} onHover={() => setAt(idx)} onPick={() => pick(idx)}>
              <Package size={13} aria-hidden className="shrink-0 text-[var(--ro-muted)]" />
              <span className="ro-wrap min-w-0 flex-1">{p.name}</span>
              <span className="ro-mono shrink-0 text-[11px] text-[var(--ro-muted)]">{p.sub}</span>
            </Opt>
          ))}
          {extra && (
            <Opt on={at === shown.length} onHover={() => setAt(shown.length)} onPick={() => pick(shown.length)}>
              <span className="ro-wrap min-w-0 flex-1">{t('stock.rec.use_name', { name: q.trim() })}</span>
            </Opt>
          )}
          {extra && onAdd !== undefined && (
            <Opt on={at === shown.length + 1} onHover={() => setAt(shown.length + 1)} onPick={() => pick(shown.length + 1)}>
              <Plus size={13} aria-hidden className="shrink-0" />
              <span className="ro-wrap min-w-0 flex-1">{t('stock.rec.add_to_stock', { name: q.trim() })}</span>
            </Opt>
          )}
        </div>
      </Popover>
    </>
  );
}

function Opt({ on, onHover, onPick, children }: { on: boolean; onHover: () => void; onPick: () => void; children: ReactNode }): React.JSX.Element {
  return (
    <button type="button" role="option" aria-selected={on} onMouseEnter={onHover} onMouseDown={(e) => e.preventDefault()} onClick={onPick} className={cn('ro-focus flex min-h-8 w-full items-center gap-2 rounded-[var(--ro-radius-sm)] px-2 py-1 text-start text-[13px]', on ? 'bg-[var(--ro-hover)]' : '')}>
      {children}
    </button>
  );
}
