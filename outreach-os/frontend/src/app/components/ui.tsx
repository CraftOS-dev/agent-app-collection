/**
 * Outreach OS controls (copied from Venture OS, trimmed): 32px controls with
 * small corners, hairline borders, one black primary button per page, quiet
 * ghost icons, thin mono numerals, a centred dialog and a sheet docked on the
 * right. Menus and popovers are portaled and stay inside the window. Every
 * page builds from these and the charts in charts.tsx; never fork them.
 *
 * Words: no text under any title, label or figure. An explanation goes in a
 * Tip or a Hint.
 */
import { Suspense, createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import { createPortal } from 'react-dom';
import type { LucideIcon } from 'lucide-react';
import { AlertTriangle, ArrowDown, ArrowUp, Check, ChevronDown, ChevronLeft, ChevronRight, ChevronsUpDown, CircleHelp, Loader2, Menu as MenuLines, MoreHorizontal, Search, Sparkle, Upload, X } from 'lucide-react';
import { cn } from '../../kit/index.ts';
import { initials } from '../lib/format.ts';
import { subscribeToasts, toast } from '../lib/toast.ts';
import type { Note } from '../lib/toast.ts';

export { toast };

/* ---------------------------------------------------------------- buttons */

type Variant = 'primary' | 'default' | 'ghost' | 'danger';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant | undefined;
  size?: 'sm' | 'md' | 'lg' | undefined;
  icon?: LucideIcon | undefined;
  iconRight?: LucideIcon | undefined;
  busy?: boolean | undefined;
  /** A key hint shown inside the button ("A"). */
  kbd?: string | undefined;
  ref?: React.Ref<HTMLButtonElement> | undefined;
}

/** One `primary` (black) per page. */
export function Button({ variant = 'default', size = 'md', icon: Icon, iconRight: IconRight, children, className, busy, kbd, ...rest }: ButtonProps): React.JSX.Element {
  return (
    <button
      type="button"
      {...rest}
      disabled={rest.disabled === true || busy === true}
      className={cn(
        'oo-focus oo-tap inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--oo-radius-sm)] font-medium transition-[background-color,color,filter,border-color] duration-150 disabled:cursor-default disabled:opacity-45',
        size === 'sm' ? 'h-7 px-2.5 text-[12px]' : size === 'lg' ? 'h-10 px-4 text-[14px]' : 'h-8 px-3 text-[13px]',
        variant === 'primary' && 'bg-[var(--oo-ink)] text-[var(--oo-on-ink)] hover:brightness-[1.35] dark:hover:brightness-[0.82]',
        variant === 'default' && 'border border-[var(--oo-line)] bg-[var(--oo-raised)] text-[var(--oo-ink)] hover:border-[var(--oo-line-2)] hover:bg-[var(--oo-hover)]',
        variant === 'ghost' && 'text-[var(--oo-ink-2)] hover:bg-[var(--oo-hover)] hover:text-[var(--oo-ink)]',
        variant === 'danger' && 'border border-[var(--oo-line)] bg-[var(--oo-raised)] text-[var(--oo-bad)] hover:border-[var(--oo-bad)] hover:bg-[var(--oo-bad-soft)]',
        className,
      )}
    >
      {busy === true ? <Loader2 size={14} className="animate-spin" aria-hidden /> : Icon !== undefined ? <Icon size={size === 'sm' ? 13 : size === 'lg' ? 16 : 14} strokeWidth={1.9} aria-hidden /> : null}
      {children}
      {IconRight !== undefined && <IconRight size={13} strokeWidth={1.9} aria-hidden className="opacity-70" />}
      {kbd !== undefined && <span aria-hidden className={cn('oo-mono ml-1 hidden rounded-[3px] px-1 text-[10.5px] leading-4 md:inline', variant === 'primary' ? 'bg-[color-mix(in_srgb,var(--oo-on-ink),transparent_80%)]' : 'border border-[var(--oo-line)] text-[var(--oo-muted)]')}>{kbd}</span>}
    </button>
  );
}

export interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  icon: LucideIcon;
  /** Also the tooltip. */
  label: string;
  size?: number | undefined;
  active?: boolean | undefined;
  tone?: 'danger' | undefined;
  /** It sits on a row that itself takes the hover fill: hover one step darker. */
  onRow?: boolean | undefined;
  ref?: React.Ref<HTMLButtonElement> | undefined;
}

export function IconButton({ icon: Icon, label, size = 30, active, className, tone, onRow, ...rest }: IconButtonProps): React.JSX.Element {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      {...rest}
      style={{ width: size, height: size, ...rest.style }}
      className={cn(
        'oo-focus oo-tap-sq inline-flex shrink-0 items-center justify-center rounded-[var(--oo-radius-sm)] transition-colors duration-150 disabled:cursor-default disabled:opacity-40',
        active === true ? 'bg-[var(--oo-active)] text-[var(--oo-ink)] hover:bg-[var(--oo-active-hover)]' : tone === 'danger' ? 'text-[var(--oo-muted)] hover:bg-[var(--oo-bad-soft)] hover:text-[var(--oo-bad)]' : onRow === true ? 'text-[var(--oo-muted)] hover:bg-[var(--oo-active)] hover:text-[var(--oo-ink)]' : 'text-[var(--oo-muted)] hover:bg-[var(--oo-hover)] hover:text-[var(--oo-ink)]',
        className,
      )}
    >
      <Icon size={Math.round(size * 0.53)} strokeWidth={1.8} aria-hidden />
    </button>
  );
}

/** A quiet text action ("Edit", "Remove"), underlined at rest. */
export function LinkButton({ children, onClick, className, tone, disabled }: { children: ReactNode; onClick: () => void; className?: string | undefined; tone?: 'danger' | undefined; disabled?: boolean | undefined }): React.JSX.Element {
  return (
    <button type="button" disabled={disabled} onClick={onClick} className={cn('oo-focus hit oo-link inline-flex items-center gap-1 rounded-[3px] text-[12px] font-medium disabled:opacity-40', tone === 'danger' ? 'text-[var(--oo-bad)]' : 'text-[var(--oo-ink-2)] hover:text-[var(--oo-ink)]', className)}>
      {children}
    </button>
  );
}

export function Kbd({ children }: { children: ReactNode }): React.JSX.Element {
  return <kbd className="oo-mono inline-flex h-[18px] min-w-[18px] items-center justify-center rounded border border-[var(--oo-line)] bg-[var(--oo-raised)] px-1 text-[10.5px] text-[var(--oo-muted)]">{children}</kbd>;
}

export function Spinner({ size = 14, className }: { size?: number | undefined; className?: string | undefined }): React.JSX.Element {
  return <Loader2 size={size} className={cn('animate-spin', className)} aria-hidden />;
}

export function Skeleton({ className }: { className?: string | undefined }): React.JSX.Element {
  return <span aria-hidden className={cn('oo-skel block h-4', className)} />;
}

/* ----------------------------------------------------------------- fields */

export const FIELD =
  'oo-tap w-full rounded-[var(--oo-radius-sm)] border border-[var(--oo-line)] bg-[var(--oo-raised)] text-[var(--oo-ink)] outline-none transition-[border-color,box-shadow] duration-150 focus:border-[var(--oo-ink-2)] focus:shadow-[0_0_0_3px_color-mix(in_srgb,var(--oo-ink),transparent_90%)] disabled:opacity-55 aria-[invalid=true]:border-[var(--oo-bad)]';

export function Input({ className, ...rest }: React.InputHTMLAttributes<HTMLInputElement> & { ref?: React.Ref<HTMLInputElement> | undefined }): React.JSX.Element {
  return <input {...rest} className={cn(FIELD, 'h-8 px-2.5 text-[13px]', className)} />;
}

/** A search field with the lens inside. */
export function SearchInput({ value, onChange, placeholder, className, label, autoFocus }: { value: string; onChange: (v: string) => void; placeholder?: string | undefined; className?: string | undefined; label?: string | undefined; autoFocus?: boolean | undefined }): React.JSX.Element {
  return (
    <span className={cn('relative inline-flex w-full', className)}>
      <Search size={14} aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--oo-muted)]" />
      <input value={value} autoFocus={autoFocus} onChange={(e) => onChange(e.target.value)} placeholder={placeholder ?? 'Search'} aria-label={label ?? placeholder ?? 'Search'} className={cn(FIELD, 'h-8 pl-8 pr-7 text-[13px]')} />
      {value !== '' && (
        <button type="button" aria-label="Clear" onClick={() => onChange('')} className="oo-focus hit absolute right-1.5 top-1/2 flex size-5 -translate-y-1/2 items-center justify-center rounded-[3px] text-[var(--oo-muted)] hover:bg-[var(--oo-hover)] hover:text-[var(--oo-ink)]">
          <X size={12} aria-hidden />
        </button>
      )}
    </span>
  );
}

/** A textarea that grows with its text. */
export function Textarea({ className, minRows = 2, maxRows = 14, value, ...rest }: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { minRows?: number | undefined; maxRows?: number | undefined; value: string; ref?: React.Ref<HTMLTextAreaElement> | undefined }): React.JSX.Element {
  const inner = useRef<HTMLTextAreaElement | null>(null);
  useLayoutEffect(() => {
    const el = inner.current;
    if (el === null) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(maxRows * 20 + 14, Math.max(el.scrollHeight + 2, minRows * 20 + 14))}px`;
  }, [value, minRows, maxRows]);
  const { ref, ...others } = rest as { ref?: React.Ref<HTMLTextAreaElement> } & typeof rest;
  return (
    <textarea
      {...others}
      value={value}
      ref={(el) => {
        inner.current = el;
        if (typeof ref === 'function') ref(el);
        else if (ref && typeof ref === 'object') (ref as React.RefObject<HTMLTextAreaElement | null>).current = el;
      }}
      rows={minRows}
      className={cn(FIELD, 'oo-scroll oo-wrap block resize-none px-2.5 py-1.5 text-[13px] leading-5', className)}
    />
  );
}

/** A native select for forms (never in a sidebar; prefer Segmented or ChipPicker for a few choices). */
export function Select({ className, children, ...rest }: React.SelectHTMLAttributes<HTMLSelectElement>): React.JSX.Element {
  return (
    <span className={cn('relative inline-flex w-full', className)}>
      <select {...rest} className={cn(FIELD, 'h-8 appearance-none pl-2.5 pr-8 text-[13px]')}>
        {children}
      </select>
      <ChevronDown size={14} aria-hidden className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--oo-muted)]" />
    </span>
  );
}

export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean | undefined }): React.JSX.Element {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="oo-focus oo-tap-sq inline-flex shrink-0 items-center justify-center rounded-full transition-shadow duration-150 hover:shadow-[0_0_0_3px_var(--oo-active)] disabled:opacity-40 disabled:hover:shadow-none"
    >
      <span aria-hidden className={cn('relative inline-flex h-[18px] w-8 items-center rounded-full transition-[background-color] duration-150', checked ? 'bg-[var(--oo-ink)]' : 'bg-[var(--oo-line-2)]')}>
        <span className={cn('absolute size-3.5 rounded-full bg-[var(--oo-raised)] shadow-sm transition-transform duration-200', checked ? 'translate-x-[16px]' : 'translate-x-[2px]')} />
      </span>
    </button>
  );
}

export function Checkbox({ checked, onChange, label, disabled, indeterminate, hideLabel }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean | undefined; indeterminate?: boolean | undefined; hideLabel?: boolean | undefined }): React.JSX.Element {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={indeterminate === true ? 'mixed' : checked}
      aria-label={hideLabel === true ? label : undefined}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!checked);
      }}
      className={cn('oo-focus oo-tap group inline-flex shrink-0 items-center gap-2 rounded-[3px] text-[13px] disabled:opacity-40', hideLabel === true && 'justify-center')}
    >
      <span className={cn('flex size-4 items-center justify-center rounded-[4px] border transition-colors duration-150', checked || indeterminate === true ? 'border-[var(--oo-ink)] bg-[var(--oo-ink)] text-[var(--oo-on-ink)]' : 'border-[var(--oo-line-2)] bg-[var(--oo-raised)] group-hover:border-[var(--oo-ink-2)]')}>
        {indeterminate === true ? <span className="h-[1.5px] w-2 bg-current" /> : checked ? <Check size={11} strokeWidth={3} aria-hidden /> : null}
      </span>
      {hideLabel !== true && <span>{label}</span>}
    </button>
  );
}

export interface SegOption<T extends string> {
  value: T;
  label: ReactNode;
  title?: string | undefined;
  icon?: LucideIcon | undefined;
  count?: number | undefined;
}

/** A segmented choice; the selected segment slides. */
export function Segmented<T extends string>({ value, onChange, options, label, size = 'md', className }: { value: T; onChange: (v: T) => void; options: SegOption<T>[]; label: string; size?: 'sm' | 'md' | undefined; className?: string | undefined }): React.JSX.Element {
  const ref = useRef<HTMLDivElement | null>(null);
  const [pill, setPill] = useState<{ left: number; width: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current?.querySelector<HTMLElement>('[aria-checked="true"]');
    if (el !== null && el !== undefined) setPill({ left: el.offsetLeft, width: el.offsetWidth });
    else setPill(null);
  }, [value, options.length]);
  return (
    <div ref={ref} role="radiogroup" aria-label={label} className={cn('oo-strip relative inline-flex max-w-full shrink-0 items-center self-start rounded-[var(--oo-radius-sm)] border border-[var(--oo-line)] bg-[var(--oo-sunk)] p-0.5', className)}>
      {pill !== null && <span aria-hidden className="absolute bottom-0.5 top-0.5 rounded-[calc(var(--oo-radius-sm)-2px)] bg-[var(--oo-raised)] shadow-[var(--oo-shadow)] transition-[left,width] duration-200 ease-out" style={{ left: pill.left, width: pill.width }} />}
      {options.map((o) => {
        const Icon = o.icon;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={value === o.value}
            title={o.title}
            onClick={() => onChange(o.value)}
            className={cn('oo-focus oo-tap-sq relative z-[1] inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-[calc(var(--oo-radius-sm)-2px)] font-medium transition-colors duration-150', size === 'sm' ? 'h-6 px-2 text-[12px]' : 'h-7 px-2.5 text-[13px]', value === o.value ? 'text-[var(--oo-ink)]' : 'text-[var(--oo-muted)] hover:bg-[var(--oo-hover)] hover:text-[var(--oo-ink)]')}
          >
            {Icon !== undefined && <Icon size={13} strokeWidth={1.9} aria-hidden />}
            {o.label}
            {o.count !== undefined && o.count > 0 && <span className="oo-mono oo-num text-[12px] text-[var(--oo-muted)]">{o.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

export interface TabItem<T extends string> {
  value: T;
  label: ReactNode;
  count?: number | undefined;
  icon?: LucideIcon | undefined;
}

/** Underlined tabs (at most 6 on a record page); the ink bar slides under the chosen one. */
export function Tabs<T extends string>({ value, onChange, tabs, label, className }: { value: T; onChange: (v: T) => void; tabs: TabItem<T>[]; label: string; className?: string | undefined }): React.JSX.Element {
  const ref = useRef<HTMLDivElement | null>(null);
  const [bar, setBar] = useState<{ left: number; width: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (el !== null && el !== undefined) setBar({ left: el.offsetLeft, width: el.offsetWidth });
    else setBar(null);
  }, [value, tabs.length]);
  return (
    <div ref={ref} role="tablist" aria-label={label} className={cn('oo-strip relative flex shrink-0 items-end gap-5 pb-px shadow-[inset_0_-1px_0_var(--oo-line)]', className)}>
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const on = tab.value === value;
        return (
          <button key={tab.value} type="button" role="tab" aria-selected={on} onClick={() => onChange(tab.value)} className={cn('oo-focus oo-tap-sq relative inline-flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-t-[3px] px-0.5 text-[13px] font-medium transition-colors duration-150', on ? 'text-[var(--oo-ink)]' : 'text-[var(--oo-muted)] hover:text-[var(--oo-ink)]')}>
            {Icon !== undefined && <Icon size={14} strokeWidth={1.8} aria-hidden />}
            {tab.label}
            {tab.count !== undefined && tab.count > 0 && <Count n={tab.count} />}
          </button>
        );
      })}
      {bar !== null && <span aria-hidden className="absolute bottom-0 h-[2px] rounded-full bg-[var(--oo-ink)] transition-[left,width] duration-200 ease-out" style={{ left: bar.left, width: bar.width }} />}
    </div>
  );
}

/**
 * A labelled form row: the label (1 to 3 words) and the control. No help
 * text under it (U1): an explanation goes in `tip` (a ? beside the label).
 * It is a group, not a <label>; every control carries its own aria-label.
 */
export function Field({ label, error, children, className, tip }: { label: ReactNode; error?: string | null | undefined; children: ReactNode; className?: string | undefined; tip?: string | undefined }): React.JSX.Element {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className={cn('flex min-w-0 flex-col gap-1.5', className)}>
      <span id={id} className="flex min-w-0 items-center gap-1.5 text-[12px] font-medium text-[var(--oo-ink-2)]">
        {label}
        {tip !== undefined && <Hint text={tip} />}
      </span>
      {children}
      {error !== undefined && error !== null && error !== '' && (
        <span className="text-[12px] leading-4 text-[var(--oo-bad)]" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

/** A label on the left, a control on the right (settings rows). */
export function Row({ label, children, className, tip }: { label: ReactNode; children: ReactNode; className?: string | undefined; tip?: string | undefined }): React.JSX.Element {
  return (
    <div className={cn('flex min-h-11 items-center justify-between gap-4 py-2', className)}>
      <div className="flex min-w-0 items-center gap-1.5 text-[13px] text-[var(--oo-ink)]">
        <span className="oo-wrap min-w-0">{label}</span>
        {tip !== undefined && <Hint text={tip} />}
      </div>
      <div className="flex shrink-0 items-center gap-2">{children}</div>
    </div>
  );
}

/* ---------------------------------------------------------------- panels */

/**
 * A hairline panel with at most one short title saying plainly what is in it
 * (or none when the content is self-evident), an optional `tip` (the detail,
 * on a small ? beside the title) and an optional aside (one or two small
 * actions). 16px padding; it settles 6px once when the page opens.
 */
export function Panel({ label, aside, children, className, bodyClass, flush, bare, tip, divided }: { label?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string | undefined; bodyClass?: string | undefined; flush?: boolean | undefined; bare?: boolean | undefined; tip?: string | undefined; divided?: boolean | undefined }): React.JSX.Element {
  const head = label !== undefined || (aside !== undefined && aside !== null);
  // `divided` (Fix 4): a full-width hairline under the title row, the body starts 12px below it.
  const line = divided === true && head && bare !== true;
  return (
    <section className={cn('oo-in flex min-w-0 flex-col', bare === true ? '' : 'oo-panel', className)}>
      {head && (
        <header className={cn('flex min-h-10 shrink-0 flex-wrap items-center gap-x-2 gap-y-1.5 pt-3', bare === true ? 'px-0' : 'px-4', line && 'border-b border-[var(--oo-line)] pb-2.5')}>
          {label !== undefined && (
            <h2 className="oo-wrap flex min-w-0 flex-1 items-center gap-1.5 text-[13px] font-semibold leading-5 text-[var(--oo-ink)]">
              <span className="min-w-0">{label}</span>
              {tip !== undefined && <Hint text={tip} />}
            </h2>
          )}
          {aside !== undefined && aside !== null && <div className="ml-auto flex min-w-0 max-w-full flex-wrap items-center justify-end gap-1.5">{aside}</div>}
        </header>
      )}
      <div className={cn('min-h-0 flex-1', flush === true ? '' : bare === true ? (head ? 'pt-3' : '') : head ? (line ? 'px-4 pb-4 pt-3' : 'px-4 pb-4 pt-2') : 'p-4', bodyClass)}>{children}</div>
    </section>
  );
}

/** Empty: one icon, at most four words, one button (U2). */
export function Empty({ icon: Icon, title, action, className }: { icon: LucideIcon; title: string; action?: ReactNode; className?: string | undefined }): React.JSX.Element {
  return (
    <div className={cn('flex flex-col items-center justify-center gap-3 px-6 py-10 text-center', className)}>
      <span className="flex size-10 items-center justify-center rounded-full border border-[var(--oo-line)] bg-[var(--oo-raised)] text-[var(--oo-muted)]">
        <Icon size={18} strokeWidth={1.8} aria-hidden />
      </span>
      <div className="text-[14px] font-medium text-[var(--oo-ink-2)]">{title}</div>
      {action !== undefined && <div className="flex flex-wrap items-center justify-center gap-2">{action}</div>}
    </div>
  );
}

/** A view that could not load: one short line and the action that fixes it. */
export function LoadError({ message, onRetry, className }: { message: string; onRetry?: (() => void) | undefined; className?: string | undefined }): React.JSX.Element {
  return (
    <div role="alert" className={cn('flex flex-col items-center justify-center gap-3 px-6 py-10 text-center', className)}>
      <AlertTriangle size={18} aria-hidden className="text-[var(--oo-bad)]" />
      <div className="oo-wrap max-w-sm text-[13px] text-[var(--oo-ink-2)]">{message}</div>
      {onRetry !== undefined && <Button onClick={onRetry}>Try again</Button>}
    </div>
  );
}

export function Count({ n, tone = 'neutral' }: { n: number; tone?: 'neutral' | 'agent' | 'bad' | undefined }): React.JSX.Element | null {
  if (n <= 0) return null;
  return <span className={cn('oo-num oo-mono inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[10.5px] font-semibold', tone === 'agent' ? 'bg-[var(--oo-agent)] text-[var(--oo-agent-ink)]' : tone === 'bad' ? 'bg-[var(--oo-bad)] text-[var(--oo-page)]' : 'bg-[var(--oo-active)] text-[var(--oo-ink-2)]')}>{n > 99 ? '99+' : n}</span>;
}

export type Tone = 'neutral' | 'a' | 'b' | 'bad' | 'warn' | 'good' | 'agent' | 'faint';

const DOT: Record<Tone, string> = {
  neutral: 'bg-[var(--oo-ink-2)]',
  a: 'bg-[var(--oo-a)]',
  b: 'bg-[var(--oo-b)]',
  bad: 'bg-[var(--oo-bad)]',
  warn: 'bg-[var(--oo-warn)]',
  good: 'bg-[var(--oo-good)]',
  agent: 'bg-[var(--oo-agent)]',
  faint: 'bg-[var(--oo-line-2)]',
};

export const TEXT: Record<Tone, string> = {
  neutral: 'text-[var(--oo-ink-2)]',
  a: 'text-[var(--oo-a)]',
  b: 'text-[var(--oo-b)]',
  bad: 'text-[var(--oo-bad)]',
  warn: 'text-[var(--oo-warn)]',
  good: 'text-[var(--oo-good)]',
  agent: 'text-[var(--oo-ink)]',
  faint: 'text-[var(--oo-muted)]',
};

/** A status as a dot and a word ("Paid", "Overdue"). `pulse` is the one breathing dot. */
export function StatusDot({ tone, label, pulse, className, title }: { tone: Tone; label?: ReactNode; pulse?: boolean | undefined; className?: string | undefined; title?: string | undefined }): React.JSX.Element {
  return (
    <span title={title} className={cn('inline-flex min-w-0 items-center gap-1.5 text-[12px]', TEXT[tone], className)}>
      <span aria-hidden className={cn('size-1.5 shrink-0 rounded-full', DOT[tone], pulse === true && 'oo-pulse')} />
      {label !== undefined && <span className="truncate">{label}</span>}
    </span>
  );
}

const TAG: Record<Tone, string> = {
  neutral: 'border-[var(--oo-line)] bg-[var(--oo-raised)] text-[var(--oo-ink-2)]',
  faint: 'border-[var(--oo-line)] bg-transparent text-[var(--oo-muted)]',
  agent: 'border-[var(--oo-ink)] bg-transparent text-[var(--oo-ink)]',
  a: 'border-transparent bg-[var(--oo-a-soft)] text-[var(--oo-a)]',
  b: 'border-transparent bg-[var(--oo-b-soft)] text-[var(--oo-b)]',
  bad: 'border-transparent bg-[var(--oo-bad-soft)] text-[var(--oo-bad)]',
  warn: 'border-transparent bg-[var(--oo-warn-soft)] text-[var(--oo-warn)]',
  good: 'border-transparent bg-[var(--oo-good-soft)] text-[var(--oo-good)]',
};

/** A small chip ("Seed", "Overdue"). Tones carry meaning only; `agent` is an ink outline with the Sparkle, never solid. */
export function Tag({ children, tone = 'neutral', className, title, icon }: { children: ReactNode; tone?: Tone | undefined; className?: string | undefined; title?: string | undefined; icon?: LucideIcon | undefined }): React.JSX.Element {
  const Icon = icon ?? (tone === 'agent' ? Sparkle : undefined);
  return (
    <span title={title} className={cn('inline-flex h-[22px] shrink-0 items-center gap-1 whitespace-nowrap rounded-[4px] border px-1.5 text-[12px] font-medium', TAG[tone], className)}>
      {Icon !== undefined && <Icon size={12} strokeWidth={2} aria-hidden />}
      {children}
    </span>
  );
}

/** An inline note in a form or panel: what blocks or warns, one short line. */
export function Notice({ tone = 'neutral', children, action, className }: { tone?: 'neutral' | 'bad' | 'warn' | 'good' | 'agent' | undefined; children: ReactNode; action?: ReactNode; className?: string | undefined }): React.JSX.Element {
  return (
    <div role={tone === 'bad' ? 'alert' : undefined} className={cn('oo-wrap flex items-center gap-2 rounded-[var(--oo-radius-sm)] border-l-2 px-3 py-2 text-[13px] leading-[18px]', tone === 'bad' ? 'border-[var(--oo-bad)] bg-[var(--oo-bad-soft)]' : tone === 'warn' ? 'border-[var(--oo-warn)] bg-[var(--oo-warn-soft)]' : tone === 'good' ? 'border-[var(--oo-good)] bg-[var(--oo-good-soft)]' : tone === 'agent' ? 'border-[var(--oo-agent)] bg-[var(--oo-agent-soft)]' : 'border-[var(--oo-line-2)] bg-[var(--oo-sunk)]', 'text-[var(--oo-ink)]', className)}>
      <div className="min-w-0 flex-1">{children}</div>
      {action}
    </div>
  );
}
/* --------------------------------------------------------------- tooltips */

/** A dark bubble above an element (Tip, Hint and charts use it). */
export function Bubble({ anchor, open, children }: { anchor: RefObject<HTMLElement | null>; open: boolean; children: ReactNode }): React.JSX.Element | null {
  const panel = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    if (!open) {
      setPos(null);
      return;
    }
    const a = anchor.current;
    const p = panel.current;
    if (a === null || p === null) return;
    const r = a.getBoundingClientRect();
    let left = r.left + r.width / 2 - p.offsetWidth / 2;
    left = Math.min(Math.max(8, left), window.innerWidth - p.offsetWidth - 8);
    let top = r.top - p.offsetHeight - 6;
    if (top < 8) top = r.bottom + 6;
    setPos({ left, top });
  }, [open, anchor]);
  if (!open) return null;
  return createPortal(
    <div ref={panel} role="tooltip" style={{ position: 'fixed', left: pos?.left ?? -9999, top: pos?.top ?? -9999, zIndex: 90 }} className="oo-wrap pointer-events-none max-w-[280px] rounded-[4px] bg-[var(--oo-ink)] px-2.5 py-1.5 text-[12px] leading-[17px] text-[var(--oo-on-ink)] shadow-[var(--oo-shadow-lg)]">
      {children}
    </div>,
    document.body,
  );
}

/** Wrap a label in a tooltip: the explanation lives here, never under the label (U1). */
export function Tip({ text, children, className }: { text: ReactNode; children: ReactNode; className?: string | undefined }): React.JSX.Element {
  const ref = useRef<HTMLSpanElement | null>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <span ref={ref} tabIndex={0} onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} className={cn('oo-focus cursor-help rounded-[2px] decoration-[var(--oo-line-2)] decoration-dotted underline-offset-4 hover:underline', className)}>
        {children}
      </span>
      <Bubble anchor={ref} open={open}>
        {text}
      </Bubble>
    </>
  );
}

/** A small "?" with a definition (hover, focus or tap). */
export function Hint({ text, className }: { text: string; className?: string | undefined }): React.JSX.Element {
  const ref = useRef<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        ref={ref}
        type="button"
        aria-label={text}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className={cn('oo-focus hit inline-flex size-4 shrink-0 items-center justify-center rounded-full text-[var(--oo-muted)] transition-colors duration-150 hover:text-[var(--oo-ink)]', className)}
      >
        <CircleHelp size={13} strokeWidth={1.8} aria-hidden />
      </button>
      <Bubble anchor={ref} open={open}>
        {text}
      </Bubble>
    </>
  );
}

/* --------------------------------------------------------------- overlays */

/** A floating panel anchored to an element; closes on outside click or Esc. */
export function Popover({ anchor, open, onClose, children, className, align = 'start', side = 'bottom', width, label }: { anchor: RefObject<HTMLElement | null>; open: boolean; onClose: () => void; children: ReactNode; className?: string | undefined; align?: 'start' | 'end' | undefined; side?: 'bottom' | 'top' | 'right' | undefined; width?: number | undefined; label?: string | undefined }): React.JSX.Element | null {
  const panel = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const place = useCallback(() => {
    const a = anchor.current;
    const p = panel.current;
    if (a === null || p === null) return;
    const r = a.getBoundingClientRect();
    const w = p.offsetWidth;
    const h = p.offsetHeight;
    let left = side === 'right' ? r.right + 6 : align === 'end' ? r.right - w : r.left;
    let top = side === 'right' ? r.top : side === 'top' ? r.top - h - 6 : r.bottom + 6;
    if (top + h > window.innerHeight - 8) top = Math.max(8, side === 'right' ? window.innerHeight - h - 8 : r.top - h - 6);
    if (top < 8) top = Math.min(window.innerHeight - h - 8, r.bottom + 6);
    left = Math.min(Math.max(8, left), window.innerWidth - w - 8);
    setPos({ left, top });
  }, [anchor, align, side]);
  useLayoutEffect(() => {
    if (!open) {
      setPos(null);
      return;
    }
    place();
  }, [open, place]);
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent): void => {
      const tg = e.target as Node;
      if (panel.current?.contains(tg) || anchor.current?.contains(tg)) return;
      const inner = (tg as HTMLElement).closest?.('[data-oo-popover]');
      if (inner !== null && inner !== undefined && inner !== panel.current) return;
      onClose();
    };
    const key = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    const ro = new ResizeObserver(place);
    if (panel.current !== null) ro.observe(panel.current);
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('keydown', key, true);
    window.addEventListener('resize', place);
    return () => {
      ro.disconnect();
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('resize', place);
    };
  }, [open, onClose, anchor, place]);
  if (!open) return null;
  return createPortal(
    <div
      ref={panel}
      data-oo-popover=""
      role="dialog"
      aria-label={label}
      style={{ position: 'fixed', left: pos?.left ?? -9999, top: pos?.top ?? -9999, width: width !== undefined ? `min(${width}px, calc(100vw - 16px))` : undefined, zIndex: 80 }}
      className={cn('oo-fade oo-scroll max-h-[min(460px,80vh)] overflow-y-auto rounded-[var(--oo-radius)] border border-[var(--oo-line)] bg-[var(--oo-raised)] p-1 text-[var(--oo-ink)] shadow-[var(--oo-shadow-lg)]', className)}
    >
      {children}
    </div>,
    document.body,
  );
}

export function MenuItem({ icon: Icon, children, onClick, danger, selected, hint, disabled }: { icon?: LucideIcon | undefined; children: ReactNode; onClick: () => void; danger?: boolean | undefined; selected?: boolean | undefined; hint?: ReactNode; disabled?: boolean | undefined }): React.JSX.Element {
  return (
    <button type="button" role="menuitem" disabled={disabled} onClick={onClick} className={cn('oo-focus oo-tap flex min-h-8 w-full items-center gap-2 rounded-[var(--oo-radius-sm)] px-2 py-1 text-left text-[13px] transition-colors duration-150 disabled:opacity-40', danger === true ? 'text-[var(--oo-bad)] hover:bg-[var(--oo-bad-soft)]' : 'text-[var(--oo-ink)] hover:bg-[var(--oo-hover)]')}>
      {Icon !== undefined && <Icon size={14} strokeWidth={1.8} aria-hidden className={danger === true ? '' : 'text-[var(--oo-muted)]'} />}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {hint !== undefined && <span className="oo-mono shrink-0 text-[12px] text-[var(--oo-muted)]">{hint}</span>}
      {selected === true && <Check size={14} aria-hidden className="shrink-0 text-[var(--oo-ink)]" />}
    </button>
  );
}

export function MenuSep(): React.JSX.Element {
  return <div className="my-1 h-px bg-[var(--oo-hair)]" />;
}

export function MenuLabel({ children }: { children: ReactNode }): React.JSX.Element {
  return <div className="oo-label px-2 pb-1 pt-2">{children}</div>;
}

/** An icon button that opens a menu ("More"). */
export function Menu({ icon = MoreHorizontal, label, children, align = 'end', width = 220, trigger, onRow, buttonIcon, busy }: { icon?: LucideIcon | undefined; label: string; children: (close: () => void) => ReactNode; align?: 'start' | 'end' | undefined; width?: number | undefined; trigger?: 'icon' | 'button' | undefined; onRow?: boolean | undefined; buttonIcon?: LucideIcon | undefined; busy?: boolean | undefined }): React.JSX.Element {
  const ref = useRef<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      {trigger === 'button' ? (
        <Button ref={ref} icon={buttonIcon} busy={busy} iconRight={ChevronDown} onClick={() => setOpen((v) => !v)} aria-haspopup="menu" aria-expanded={open}>
          {label}
        </Button>
      ) : (
        <IconButton ref={ref} icon={icon} label={label} active={open} onRow={onRow} onClick={() => setOpen((v) => !v)} aria-haspopup="menu" aria-expanded={open} />
      )}
      <Popover anchor={ref} open={open} onClose={close} align={align} width={width} label={label}>
        <div role="menu">{children(close)}</div>
      </Popover>
    </>
  );
}

function useEscape(open: boolean, onClose: () => void): void {
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && document.querySelector('[data-oo-popover]') === null) {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [open, onClose]);
}

/** A centred dialog: a title, the body, a footer (Cancel and the one main action). */
export function Dialog({ open, onClose, title, children, footer, width = 480 }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; width?: number | undefined }): React.JSX.Element | null {
  useEscape(open, onClose);
  if (!open) return null;
  return createPortal(
    <div className="oo-scrim fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto px-3 pb-10 pt-[8vh] sm:px-4" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined} className="oo-fade w-full rounded-[calc(var(--oo-radius)*1.5)] border border-[var(--oo-line)] bg-[var(--oo-raised)] text-[var(--oo-ink)] shadow-[var(--oo-shadow-lg)]" style={{ maxWidth: width }}>
        <div className="flex items-center gap-2 px-5 pb-1 pt-4">
          <h2 className="oo-wrap min-w-0 flex-1 text-[15px] font-semibold leading-6">{title}</h2>
          <IconButton icon={X} label="Close" onClick={onClose} size={28} />
        </div>
        <div className="px-5 pb-5 pt-2">{children}</div>
        {footer !== undefined && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--oo-hair)] px-5 py-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

/** A panel docked to the right edge (a record, a brief, the agent panel). */
export function Sheet({ open, onClose, children, width = 480, label }: { open: boolean; onClose: () => void; children: ReactNode; width?: number | undefined; label: string }): React.JSX.Element | null {
  useEscape(open, onClose);
  if (!open) return null;
  return createPortal(
    <div className="oo-fade fixed inset-0 z-[60]" onPointerDown={(e) => e.target === e.currentTarget && onClose()} style={{ background: 'color-mix(in srgb, var(--oo-overlay), transparent 45%)' }}>
      <aside role="dialog" aria-modal="true" aria-label={label} className="absolute bottom-0 right-0 top-0 flex w-full flex-col border-l border-[var(--oo-line)] bg-[var(--oo-page)] text-[var(--oo-ink)] shadow-[var(--oo-shadow-lg)]" style={{ maxWidth: width }}>
        {children}
      </aside>
    </div>,
    document.body,
  );
}

/** The head of a Sheet: the title and close (and up to two actions). */
export function SheetHeader({ title, onClose, actions }: { title: ReactNode; onClose: () => void; actions?: ReactNode }): React.JSX.Element {
  return (
    <header className="flex min-h-14 shrink-0 items-center gap-2 border-b border-[var(--oo-line)] px-4 py-2">
      <h2 className="oo-wrap min-w-0 flex-1 text-[15px] font-semibold leading-5">{title}</h2>
      {actions}
      <IconButton icon={X} label="Close" onClick={onClose} />
    </header>
  );
}

/* ---------------------------------------------------------------- confirm */

interface ConfirmState {
  text?: ReactNode;
  title: string;
  ok: string;
  tone: 'danger' | 'primary';
  resolve: (v: boolean) => void;
}

function ConfirmDialog({ state, close }: { state: ConfirmState; close: (v: boolean) => void }): React.JSX.Element {
  return (
    <Dialog
      open
      onClose={() => close(false)}
      title={state.title}
      width={400}
      footer={
        <>
          <Button onClick={() => close(false)}>Cancel</Button>
          <Button variant="primary" className={state.tone === 'danger' ? '!bg-[var(--oo-bad)] !text-[var(--oo-page)]' : ''} onClick={() => close(true)} autoFocus>
            {state.ok}
          </Button>
        </>
      }
    >
      {state.text !== undefined && <div className="oo-wrap text-[13px] leading-5 text-[var(--oo-ink-2)]">{state.text}</div>}
    </Dialog>
  );
}

let confirmHost: ((s: Omit<ConfirmState, 'resolve'>) => Promise<boolean>) | null = null;

/** Ask before what cannot be undone: `if (await confirmAsk('Delete this outreach?', 'Delete')) ...` */
export function confirmAsk(title: string, ok = 'Remove', tone: 'danger' | 'primary' = 'danger', text?: ReactNode): Promise<boolean> {
  if (confirmHost === null) return Promise.resolve(window.confirm(title));
  return confirmHost({ text, title, ok, tone });
}

export function ConfirmHost(): React.JSX.Element | null {
  const [state, setState] = useState<ConfirmState | null>(null);
  useEffect(() => {
    confirmHost = (s) => new Promise<boolean>((resolve) => setState({ ...s, resolve }));
    return () => {
      confirmHost = null;
    };
  }, []);
  // A question belongs to the page it was asked on: leaving that page answers it No (an "Approve all"
  // asked on Review must never be confirmed from Replies).
  useEffect(() => {
    if (state === null) return;
    const pathOf = (): string => window.location.hash.split('?')[0] ?? '';
    const asked = pathOf();
    const onRoute = (): void => {
      if (pathOf() === asked) return;
      state.resolve(false);
      setState(null);
    };
    window.addEventListener('hashchange', onRoute);
    return () => window.removeEventListener('hashchange', onRoute);
  }, [state]);
  if (state === null) return null;
  return (
    <ConfirmDialog
      state={state}
      close={(v) => {
        state.resolve(v);
        setState(null);
      }}
    />
  );
}

/* ----------------------------------------------------------------- toasts */

/** The toast host (undo and errors only). */
export function Toasts(): React.JSX.Element {
  const [list, setList] = useState<Note[]>([]);
  useEffect(() => subscribeToasts(setList), []);
  return createPortal(
    <div className="pointer-events-none fixed bottom-[calc(76px+env(safe-area-inset-bottom))] left-1/2 z-[95] grid w-max max-w-[calc(100vw-24px)] -translate-x-1/2 gap-2 md:bottom-6" role="status" aria-live="polite">
      {list.map((n) => (
        <div key={n.id} className={cn('oo-fade oo-wrap pointer-events-auto flex items-center gap-3 rounded-[var(--oo-radius)] px-3.5 py-2.5 text-[13px] font-medium shadow-[var(--oo-shadow-lg)]', n.kind === 'error' ? 'bg-[var(--oo-bad)] text-[var(--oo-page)]' : 'bg-[var(--oo-ink)] text-[var(--oo-on-ink)]')}>
          {n.kind === 'error' && <AlertTriangle size={14} aria-hidden className="shrink-0" />}
          <span className="min-w-0">{n.text}</span>
          {n.action !== undefined && (
            <button
              type="button"
              onClick={() => {
                n.action?.run();
                toast.dismiss(n.id);
              }}
              className="oo-focus shrink-0 rounded-[3px] px-1 font-semibold underline underline-offset-4 transition-opacity duration-150 hover:opacity-80"
            >
              {n.action.label}
            </button>
          )}
          <button type="button" aria-label="Close" onClick={() => toast.dismiss(n.id)} className="oo-focus hit -mr-1 flex size-5 shrink-0 items-center justify-center rounded-[3px] opacity-70 transition-opacity duration-150 hover:opacity-100">
            <X size={12} aria-hidden />
          </button>
        </div>
      ))}
    </div>,
    document.body,
  );
}
/* ----------------------------------------------------------------- people */

/** A letter avatar: round for people, rounded square for companies and funds. Never a drawn logo. */
export function Avatar({ name, size = 28, square, agent }: { name: string; size?: number | undefined; square?: boolean | undefined; agent?: boolean | undefined }): React.JSX.Element {
  return (
    <span aria-hidden className={cn('oo-mono flex shrink-0 select-none items-center justify-center font-medium', square === true ? 'rounded-[6px]' : 'rounded-full', agent === true ? 'bg-[var(--oo-agent)] text-[var(--oo-agent-ink)]' : 'border border-[var(--oo-line)] bg-[var(--oo-sunk)] text-[var(--oo-ink-2)]')} style={{ width: size, height: size, fontSize: size <= 22 ? 10.5 : size <= 34 ? 12 : size <= 46 ? 14 : size <= 64 ? 15 : 26 }}>
      {initials(name)}
    </span>
  );
}

/** A person or company: the letter avatar and the name (one line). */
export function PersonChip({ name, size = 24, href: link, onClick, className, square }: { name: string; size?: number | undefined; href?: string | undefined; onClick?: (() => void) | undefined; className?: string | undefined; square?: boolean | undefined }): React.JSX.Element {
  const inner = (
    <>
      <Avatar name={name} size={size} square={square} />
      <span className={cn('oo-wrap min-w-0 text-[13px] font-medium', link !== undefined && 'oo-link')}>{name}</span>
    </>
  );
  const cls = cn('inline-flex min-w-0 items-center gap-2 text-left', className);
  // A chip that opens something: a hover fill of its own and a 40px touch area (hit).
  const act = 'oo-focus hit -mx-1 rounded-[var(--oo-radius-sm)] px-1 transition-colors duration-150 hover:bg-[var(--oo-active)]';
  if (link !== undefined)
    return (
      <a href={link} onClick={(e) => e.stopPropagation()} className={cn(cls, act)}>
        {inner}
      </a>
    );
  if (onClick !== undefined)
    return (
      <button type="button" onClick={onClick} className={cn(cls, act)}>
        {inner}
      </button>
    );
  return <span className={cls}>{inner}</span>;
}

export interface PickItem {
  value: string;
  label: string;
  sub?: string | undefined;
  icon?: LucideIcon | undefined;
  /** Show a letter avatar (people round, companies square). */
  avatar?: 'person' | 'company' | undefined;
}

/** Choose one of many (a person, a company): a field-styled button opening a searchable list. */
export function Picker({ value, onChange, items, label, placeholder, className, onSearch, clearable, invalid, disabled }: { value: string; onChange: (v: string, item: PickItem | null) => void; items: PickItem[]; label: string; placeholder?: string | undefined; className?: string | undefined; onSearch?: ((q: string) => void) | undefined; clearable?: boolean | undefined; invalid?: boolean | undefined; disabled?: boolean | undefined }): React.JSX.Element {
  const ref = useRef<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [at, setAt] = useState(0);
  const cur = items.find((i) => i.value === value) ?? null;
  const shown = useMemo(() => {
    if (onSearch !== undefined || q.trim() === '') return items;
    const n = q.trim().toLowerCase();
    return items.filter((i) => `${i.label} ${i.sub ?? ''}`.toLowerCase().includes(n));
  }, [items, q, onSearch]);
  useEffect(() => {
    if (!open) setQ('');
    setAt(0);
  }, [open]);
  const choose = (i: PickItem | null): void => {
    onChange(i?.value ?? '', i);
    setOpen(false);
  };
  return (
    <>
      <button ref={ref} type="button" disabled={disabled} aria-label={cur !== null ? `${label}: ${cur.label}` : label} aria-invalid={invalid === true} onClick={() => setOpen((v) => !v)} className={cn(FIELD, 'flex h-8 items-center gap-2 px-2.5 text-left text-[13px] hover:border-[var(--oo-line-2)]', className)}>
        {cur?.avatar !== undefined && <Avatar name={cur.label} size={18} square={cur.avatar === 'company'} />}
        <span className={cn('min-w-0 flex-1 truncate', cur === null && 'text-[var(--oo-muted)]')}>{cur?.label ?? placeholder ?? 'Choose'}</span>
        <ChevronsUpDown size={13} aria-hidden className="shrink-0 text-[var(--oo-muted)]" />
      </button>
      <Popover anchor={ref} open={open} onClose={() => setOpen(false)} width={Math.max(260, ref.current?.offsetWidth ?? 0)} label={label} className="flex flex-col p-0">
        <div className="border-b border-[var(--oo-hair)] p-1.5">
          <SearchInput
            value={q}
            autoFocus
            onChange={(v) => {
              setQ(v);
              setAt(0);
              onSearch?.(v);
            }}
            label={label}
          />
        </div>
        <div
          role="listbox"
          aria-label={label}
          tabIndex={-1}
          className="oo-scroll max-h-[280px] overflow-y-auto p-1"
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') setAt((i) => Math.min(shown.length - 1, i + 1));
            else if (e.key === 'ArrowUp') setAt((i) => Math.max(0, i - 1));
            else if (e.key === 'Enter') choose(shown[at] ?? null);
          }}
        >
          {clearable === true && value !== '' && (
            <button type="button" role="option" aria-selected={false} onClick={() => choose(null)} className="oo-focus flex h-8 w-full items-center gap-2 rounded-[var(--oo-radius-sm)] px-2 text-left text-[13px] text-[var(--oo-muted)] hover:bg-[var(--oo-hover)]">
              None
            </button>
          )}
          {shown.length === 0 && <div className="px-2 py-4 text-center text-[12px] text-[var(--oo-muted)]">Nothing found</div>}
          {shown.slice(0, 200).map((i, idx) => {
            const Icon = i.icon;
            return (
              <button key={i.value} type="button" role="option" aria-selected={i.value === value} onMouseEnter={() => setAt(idx)} onClick={() => choose(i)} className={cn('oo-focus flex min-h-8 w-full items-center gap-2 rounded-[var(--oo-radius-sm)] px-2 py-1 text-left text-[13px]', idx === at ? 'bg-[var(--oo-hover)]' : '')}>
                {i.avatar !== undefined ? <Avatar name={i.label} size={20} square={i.avatar === 'company'} /> : Icon !== undefined ? <Icon size={14} aria-hidden className="text-[var(--oo-muted)]" /> : null}
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{i.label}</span>
                  {i.sub !== undefined && i.sub !== '' && <span className="block truncate text-[12px] text-[var(--oo-muted)]">{i.sub}</span>}
                </span>
                {i.value === value && <Check size={14} aria-hidden />}
              </button>
            );
          })}
        </div>
      </Popover>
    </>
  );
}

/* --------------------------------------------------------------- readouts */

export interface Figure {
  label: string;
  value: ReactNode;
  /** The label's tooltip (what the figure means). */
  tip?: string | undefined;
  tone?: Tone | undefined;
}

/** A value that is not known reads "Unknown", never zero (SPEC 8). */
export function Unknown(): React.JSX.Element {
  return <span className="font-sans text-[15px] text-[var(--oo-muted)]">Unknown</span>;
}

/** One big readout: a 12px label above, the 26px mono figure, nothing below. */
export function StatTile({ label, value, tip, tone, className, onClick, bare }: Figure & { className?: string | undefined; onClick?: (() => void) | undefined; bare?: boolean | undefined }): React.JSX.Element {
  const body = (
    <>
      <div className="flex min-w-0 items-center gap-1 text-[12px] text-[var(--oo-muted)]">{tip !== undefined ? <Tip text={tip}>{label}</Tip> : <span className="truncate">{label}</span>}</div>
      <div className={cn('mt-1 truncate text-[26px] leading-8', typeof value === 'string' && !/\d/.test(value) ? 'font-normal tracking-[-0.01em]' : 'oo-mono oo-num font-light tracking-tight', tone !== undefined && TEXT[tone])}>{value === null || value === undefined || value === '' ? <Unknown /> : value}</div>
    </>
  );
  const frame = bare === true ? 'min-w-0' : 'oo-panel oo-in min-w-0 px-5 py-4';
  if (onClick !== undefined)
    return (
      <button type="button" onClick={onClick} className={cn(frame, 'oo-focus text-left transition-colors duration-150 hover:bg-[var(--oo-hover)]', className)}>
        {body}
      </button>
    );
  return <div className={cn(frame, className)}>{body}</div>;
}

/**
 * A strip of big mono figures, each with a 12px label above (Raise, Valuation...). No panel by default. Only the
 * known figures show (an unknown one, null or '', is left out, never a row of "Unknown"); nothing when none is known.
 */
export function FigureStrip({ items, className, panel }: { items: Figure[]; className?: string | undefined; panel?: boolean | undefined }): React.JSX.Element | null {
  const known = items.filter((it) => it.value !== null && it.value !== undefined && it.value !== '');
  if (known.length === 0) return null;
  return (
    <div className={cn('grid min-w-0 grid-cols-2 gap-x-8 gap-y-4 sm:flex sm:flex-wrap sm:gap-x-12', panel === true && 'oo-panel oo-in px-4 py-4', className)}>
      {known.map((it) => (
        <StatTile key={it.label} {...it} bare />
      ))}
    </div>
  );
}

/** A read-only fact: a small label over its value (record headers, cards). */
export function Fact({ label, children, mono, className, tip }: { label: string; children: ReactNode; mono?: boolean | undefined; className?: string | undefined; tip?: string | undefined }): React.JSX.Element {
  return (
    <div className={cn('min-w-0', className)}>
      <div className="truncate text-[12px] text-[var(--oo-muted)]">{tip !== undefined ? <Tip text={tip}>{label}</Tip> : label}</div>
      <div className={cn('oo-wrap mt-0.5 text-[13px] text-[var(--oo-ink)]', mono === true && 'oo-mono oo-num')}>{children}</div>
    </div>
  );
}
/** Your AI agent: a small black square with the Sparkle (white on dark in dark mode). */
export function AgentMark({ size = 28, working }: { size?: number | undefined; working?: boolean | 'waiting' | undefined }): React.JSX.Element {
  return (
    <span className="relative inline-flex shrink-0" role="img" aria-label="Your AI agent">
      <span className="flex items-center justify-center bg-[var(--oo-agent)] text-[var(--oo-agent-ink)]" style={{ width: size, height: size, borderRadius: Math.min(8, size * 0.28) }}>
        <Sparkle size={Math.round(size * 0.56)} strokeWidth={2} aria-hidden />
      </span>
      {working !== undefined && working !== false && <span aria-hidden className={cn('absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full ring-2 ring-[var(--oo-side)]', working === true ? 'oo-pulse bg-[var(--oo-good)]' : 'bg-[var(--oo-line-2)]')} />}
    </span>
  );
}

/** "Prepared by your AI agent": a small Sparkle in an ink outline beside agent content (never solid). */
export function AgentTag({ className }: { className?: string | undefined }): React.JSX.Element {
  return (
    <span title="Prepared by your AI agent" aria-label="Prepared by your AI agent" role="img" className={cn('inline-flex size-4 shrink-0 items-center justify-center rounded-[4px] border border-[var(--oo-ink)] text-[var(--oo-ink)]', className)}>
      <Sparkle size={10} strokeWidth={2.2} aria-hidden />
    </span>
  );
}
export interface ChipOption<T extends string> {
  value: T;
  label: string;
}

interface ChipPickerBase<T extends string> {
  options: ChipOption<T>[];
  label: string;
  /** Keys 1 to 9 pick (toggle with `multiple`). */
  keys?: boolean | undefined;
  className?: string | undefined;
}

/**
 * Chips for a few choices (pass reasons, vote, alert level, criteria):
 *   one:  <ChipPicker label="Reason" options={...} value={reason} onChange={setReason} />
 *   many: <ChipPicker multiple label="Sections" options={...} value={picked} onChange={setPicked} />
 * Keys 1 to 9 pick (or toggle) when `keys`. The same family as Segmented:
 * chips sit sunk, a chosen one is raised with an ink outline and a check,
 * never solid black (the page's primary button is its one black element).
 */
export function ChipPicker<T extends string>(props: (ChipPickerBase<T> & { multiple?: false | undefined; value: T | ''; onChange: (v: T) => void }) | (ChipPickerBase<T> & { multiple: true; value: T[]; onChange: (v: T[]) => void })): React.JSX.Element {
  const { options, label, keys, className } = props;
  const isOn = (v: T): boolean => (props.multiple === true ? props.value.includes(v) : props.value === v);
  const pick = (v: T): void => {
    if (props.multiple === true) props.onChange(props.value.includes(v) ? props.value.filter((x) => x !== v) : [...props.value, v]);
    else props.onChange(v);
  };
  const pickRef = useRef(pick);
  pickRef.current = pick;
  useEffect(() => {
    if (keys !== true) return;
    const k = (e: KeyboardEvent): void => {
      const tg = e.target as HTMLElement;
      if (tg.closest('input, textarea, [contenteditable="true"]') !== null) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const n = Number(e.key);
      if (Number.isInteger(n) && n >= 1 && n <= options.length) {
        e.preventDefault();
        const o = options[n - 1];
        if (o !== undefined) pickRef.current(o.value);
      }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [keys, options]);
  const many = props.multiple === true;
  return (
    <div role={many ? 'group' : 'radiogroup'} aria-label={label} className={cn('flex flex-wrap gap-1.5', className)}>
      {options.map((o, i) => {
        const on = isOn(o.value);
        return (
          <button
            key={o.value}
            type="button"
            role={many ? 'checkbox' : 'radio'}
            aria-checked={on}
            onClick={() => pick(o.value)}
            className={cn('oo-focus oo-tap inline-flex h-8 items-center gap-1.5 rounded-[var(--oo-radius-sm)] border px-3 text-[13px] font-medium transition-[background-color,border-color,color] duration-150', on ? 'border-[var(--oo-ink)] bg-[var(--oo-raised)] text-[var(--oo-ink)] shadow-[var(--oo-shadow)] hover:bg-[var(--oo-hover)]' : 'border-[var(--oo-line)] bg-[var(--oo-sunk)] text-[var(--oo-ink-2)] hover:border-[var(--oo-line-2)] hover:bg-[var(--oo-hover)] hover:text-[var(--oo-ink)]')}
          >
            {keys === true && i < 9 && <span aria-hidden className="oo-mono hidden text-[10.5px] text-[var(--oo-muted)] md:inline">{i + 1}</span>}
            {on && <Check size={13} strokeWidth={2.2} aria-hidden />}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
/* --------------------------------------------------------------- the page */

/** The shell's tools at the right of the page header (search, Next, notifications) and the phone menu. */
const ToolsCtx = createContext<{ tools: ReactNode; openMenu: (() => void) | null }>({ tools: null, openMenu: null });
export const HeaderToolsProvider = ToolsCtx.Provider;

function actionCount(children: ReactNode): number {
  let n = 0;
  const walk = (c: ReactNode): void => {
    if (c === null || c === undefined || c === false || c === true || c === '') return;
    if (Array.isArray(c)) {
      for (const x of c) walk(x);
      return;
    }
    const el = c as { type?: unknown; props?: { children?: ReactNode } };
    if (el.type === Symbol.for('react.fragment')) {
      walk(el.props?.children);
      return;
    }
    n++;
  };
  walk(children);
  return n;
}

/**
 * The top bar of every page (SPEC 3): the title (15px semibold, nothing
 * under or beside it), the page's actions on the right (one black primary),
 * then the shell's search, Next count and notifications. On a phone, more
 * than one action folds behind "More".
 */
export function PageHeader({ title, children, back, backOnPhone }: { title: ReactNode; children?: ReactNode; back?: string | undefined; backOnPhone?: boolean | undefined }): React.JSX.Element {
  const { tools, openMenu } = useContext(ToolsCtx);
  const n = actionCount(children);
  return (
    <header data-oo-chrome="" className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 border-b border-[var(--oo-hair)] bg-[var(--oo-page)] px-3 md:px-6">
      {openMenu !== null && <IconButton icon={MenuLines} label="Menu" onClick={openMenu} className="-ml-1 md:hidden" size={34} />}
      {back !== undefined && (
        <a href={back} aria-label="Back" title="Back" className={cn(backOnPhone === true && 'md:hidden', 'oo-focus oo-tap-sq -ml-1 flex size-8 shrink-0 items-center justify-center rounded-[var(--oo-radius-sm)] text-[var(--oo-ink-2)] transition-colors duration-150 hover:bg-[var(--oo-hover)] hover:text-[var(--oo-ink)]')}>
          <ChevronLeft size={18} aria-hidden />
        </a>
      )}
      <h1 className="oo-wrap min-w-0 flex-1 truncate text-[15px] font-semibold leading-5 tracking-[-0.01em]">{title}</h1>
      {n > 0 && <HeaderActions many={n > 1}>{children}</HeaderActions>}
      {tools !== null && <div className="flex shrink-0 items-center gap-0.5 border-l border-[var(--oo-hair)] pl-2">{tools}</div>}
    </header>
  );
}

function HeaderActions({ children, many }: { children: ReactNode; many: boolean }): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent): void => {
      const tg = e.target as HTMLElement;
      if (box.current?.contains(tg) || tg.closest?.('[data-oo-popover]') !== null) return;
      setOpen(false);
    };
    window.addEventListener('pointerdown', down, true);
    return () => window.removeEventListener('pointerdown', down, true);
  }, [open]);
  if (!many) return <div className="flex shrink-0 items-center gap-2">{children}</div>;
  return (
    <div ref={box} className="relative flex min-w-0 shrink-0 items-center">
      <IconButton icon={MoreHorizontal} label="More" active={open} onClick={() => setOpen((v) => !v)} aria-expanded={open} className="md:hidden" />
      <div
        onClickCapture={(e) => {
          const tg = e.target as HTMLElement;
          if (tg.closest('button, a') !== null && tg.closest('[aria-haspopup]') === null) window.setTimeout(() => setOpen(false), 0);
        }}
        className={cn('md:flex md:items-center md:gap-2', open ? 'max-md:absolute max-md:right-0 max-md:top-full max-md:z-40 max-md:mt-1.5 max-md:flex max-md:w-max max-md:min-w-[200px] max-md:flex-col max-md:items-stretch max-md:gap-1.5 max-md:rounded-[var(--oo-radius)] max-md:border max-md:border-[var(--oo-line)] max-md:bg-[var(--oo-raised)] max-md:p-1.5 max-md:shadow-[var(--oo-shadow-lg)]' : 'max-md:hidden')}
      >
        {children}
      </div>
    </div>
  );
}

/**
 * The page body with the standard gutters: 12px between blocks (--oo-gap; a module's own gap-5 and gap-6
 * grids inside follow it, theme.css), 16px on top, 20px at the sides and bottom (16px sides and room for the
 * bottom bar on phones).
 */
export function PageBody({ children, className, wide }: { children: ReactNode; className?: string | undefined; wide?: boolean | undefined }): React.JSX.Element {
  return <div data-oo-body="" className={cn('mx-auto flex w-full flex-col gap-3 px-4 pb-24 pt-4 md:px-5 md:pb-5', wide === true ? '' : 'max-w-[1440px]', className)}>{children}</div>;
}

/* ------------------------------------------------------------------ table */

export interface Column<R> {
  key: string;
  label: ReactNode;
  /** CSS grid track: 'minmax(180px,2fr)' or '120px'. Default 'minmax(0,1fr)'. */
  width?: string | undefined;
  align?: 'left' | 'right' | 'center' | undefined;
  /** Mono tabular figures (right-align numbers). */
  mono?: boolean | undefined;
  sort?: ((r: R) => string | number) | undefined;
  render: (r: R) => ReactNode;
  /** On phones: 'title', 'sub' (default), 'end' or 'hide'. */
  phone?: 'title' | 'sub' | 'end' | 'hide' | undefined;
}

export interface DataTableProps<R> {
  columns: Column<R>[];
  rows: R[];
  rowKey: (r: R) => string;
  onRowClick?: ((r: R) => void) | undefined;
  rowHref?: ((r: R) => string) | undefined;
  selectable?: boolean | undefined;
  selected?: Set<string> | undefined;
  onSelect?: ((next: Set<string>) => void) | undefined;
  selectionBar?: ((ids: string[], clear: () => void) => ReactNode) | undefined;
  empty?: ReactNode;
  onMore?: (() => void) | undefined;
  hasMore?: boolean | undefined;
  loadingMore?: boolean | undefined;
  initialSort?: { key: string; dir: 'asc' | 'desc' } | undefined;
  stickyTop?: number | undefined;
  label: string;
  className?: string | undefined;
  /** Rows leaving fold away (their keys). */
  leaving?: Set<string> | undefined;
  foot?: ReactNode;
}

function blank(v: ReactNode): boolean {
  return v === null || v === undefined || v === false || v === true || v === '' || (Array.isArray(v) && v.every(blank));
}

/** The narrowest a track can be: '120px' or the px floor of 'minmax(120px,1fr)' (0 for anything else). */
function trackMin(w: string): number {
  const m = /^(?:minmax\()?(\d+(?:\.\d+)?)px/.exec(w.trim());
  return m === null ? 0 : Number(m[1]);
}

/** Tells the header and the sticky column that the table is scrolled sideways (their edge shows). */
function markScrolled(el: HTMLElement | null, on: boolean): void {
  if (el !== null) el.dataset['scrolled'] = on ? 'yes' : 'no';
}

/**
 * A table: 36px rows carrying data, a sticky header, sortable columns,
 * selection with a bar, scroll pagination (never "Show more"). Below 768px
 * (of the page, a container query) it becomes stacked rows.
 *
 * When its columns need more width than the panel has, the rows scroll
 * sideways inside the panel (never the page, never clipped): the header
 * follows them, and the selection box and the first column stay put.
 */
export function DataTable<R>({ columns, rows, rowKey, onRowClick, rowHref, selectable, selected, onSelect, selectionBar, empty, onMore, hasMore, loadingMore, initialSort, stickyTop = 56, label, className, leaving, foot }: DataTableProps<R>): React.JSX.Element {
  const [sort, setSort] = useState<{ key: string; dir: 'asc' | 'desc' } | null>(initialSort ?? null);
  const sentinel = useRef<HTMLDivElement | null>(null);
  const head = useRef<HTMLDivElement | null>(null);
  const body = useRef<HTMLDivElement | null>(null);
  const cols = columns;
  const sorted = useMemo(() => {
    if (sort === null) return rows;
    const col = columns.find((c) => c.key === sort.key);
    if (col?.sort === undefined) return rows;
    const f = col.sort;
    return [...rows].sort((a, b) => {
      const x = f(a);
      const y = f(b);
      const r = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true, sensitivity: 'base' });
      return sort.dir === 'asc' ? r : -r;
    });
  }, [rows, sort, columns]);
  useEffect(() => {
    const el = sentinel.current;
    if (el === null || onMore === undefined || hasMore !== true) return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting) && loadingMore !== true) onMore();
    }, { rootMargin: '400px' });
    io.observe(el);
    return () => io.disconnect();
  }, [onMore, hasMore, loadingMore, rows.length]);

  const sel = selected ?? new Set<string>();
  const ids = sorted.map(rowKey);
  const allOn = ids.length > 0 && ids.every((id) => sel.has(id));
  const someOn = ids.some((id) => sel.has(id));
  const toggle = (id: string): void => {
    const next = new Set(sel);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onSelect?.(next);
  };
  const opens = onRowClick !== undefined || rowHref !== undefined;
  const tracks = (selectable === true ? '36px ' : '') + cols.map((c) => c.width ?? 'minmax(0,1fr)').join(' ') + (opens ? ' 16px' : '');
  // The width the columns need at their narrowest (the row's 8px padding each side included).
  const minWidth = (selectable === true ? 36 : 0) + cols.reduce((n, c) => n + trackMin(c.width ?? ''), 0) + (opens ? 16 : 0) + 16;
  const firstKey = cols[0]?.key;
  const stickLeft = selectable === true ? 36 : 0;
  const onSideways = (): void => {
    const b = body.current;
    if (b === null) return;
    if (head.current !== null) head.current.scrollLeft = b.scrollLeft;
    markScrolled(b, b.scrollLeft > 0);
    markScrolled(head.current, b.scrollLeft > 0);
  };
  const titleCol = columns.find((c) => c.phone === 'title') ?? columns[0];
  const endCol = columns.find((c) => c.phone === 'end');
  const subCols = cols.filter((c) => c !== titleCol && c !== endCol && c.phone !== 'hide');

  if (rows.length === 0 && empty !== undefined) return <div className={className}>{empty}</div>;

  return (
    <div className={cn('min-w-0', className)} role="table" aria-label={label}>
      <div className="hidden @3xl:block">
        <div ref={head} className="sticky z-10 overflow-hidden border-b border-[var(--oo-line)] bg-[var(--oo-panel)]" style={{ top: stickyTop }}>
        <div role="row" className="grid h-8 items-center px-2" style={{ gridTemplateColumns: tracks, minWidth }}>
          {selectable === true && (
            <span className="oo-stick sticky left-0 z-[1] flex h-full items-center justify-center" role="columnheader">
              <Checkbox checked={allOn} indeterminate={!allOn && someOn} onChange={(v) => onSelect?.(v ? new Set([...sel, ...ids]) : new Set([...sel].filter((x) => !ids.includes(x))))} label="Select all" hideLabel />
            </span>
          )}
          {cols.map((c) => {
            const on = sort?.key === c.key;
            const content = (
              <>
                <span className="truncate">{c.label}</span>
                {on && (sort?.dir === 'asc' ? <ArrowUp size={11} aria-hidden /> : <ArrowDown size={11} aria-hidden />)}
              </>
            );
            return (
              <span key={c.key} role="columnheader" aria-sort={on ? (sort?.dir === 'asc' ? 'ascending' : 'descending') : undefined} className={cn('flex min-w-0 items-center px-2 text-[12px] font-medium text-[var(--oo-muted)]', c.align === 'right' || c.mono === true ? 'justify-end text-right' : c.align === 'center' ? 'justify-center' : '', c.key === firstKey && 'oo-stick oo-stick-edge sticky z-[1] h-full')} style={c.key === firstKey ? { left: stickLeft } : undefined}>
                {c.sort !== undefined ? (
                  <button type="button" onClick={() => setSort(on ? { key: c.key, dir: sort?.dir === 'asc' ? 'desc' : 'asc' } : { key: c.key, dir: c.mono === true ? 'desc' : 'asc' })} className={cn('oo-focus -mx-1 inline-flex min-w-0 items-center gap-1 rounded-[3px] px-1 py-0.5 transition-colors duration-150 hover:bg-[var(--oo-hover)] hover:text-[var(--oo-ink)]', on && 'text-[var(--oo-ink)]')}>
                    {content}
                  </button>
                ) : (
                  content
                )}
              </span>
            );
          })}
          {opens ? <span aria-hidden /> : null}
        </div>
        </div>
        <div ref={body} className="overflow-x-auto overscroll-x-contain" onScroll={onSideways}>
        <div style={{ minWidth }}>
        {sorted.map((r) => {
          const id = rowKey(r);
          const on = sel.has(id);
          const stick = on ? 'oo-stick-on' : 'oo-stick';
          const cells = (
            <>
              {selectable === true && (
                <span className={cn(stick, 'sticky left-0 z-[1] flex h-full items-center justify-center')} role="cell">
                  <Checkbox checked={on} onChange={() => toggle(id)} label="Select" hideLabel />
                </span>
              )}
              {cols.map((c) => (
                <span key={c.key} role="cell" className={cn('flex min-w-0 items-center px-2 text-[13px]', c.align === 'right' || c.mono === true ? 'justify-end text-right' : c.align === 'center' ? 'justify-center' : '', c.mono === true && 'oo-mono oo-num', c.key === firstKey && cn(stick, 'oo-stick-edge sticky z-[1] h-full'))} style={c.key === firstKey ? { left: stickLeft } : undefined}>
                  <span className="min-w-0 truncate">{c.render(r)}</span>
                </span>
              ))}
              {opens && <span aria-hidden />}
            </>
          );
          const cls = cn('oo-tap group grid h-9 items-center border-b border-[var(--oo-hair)] px-2 transition-colors duration-150 last:border-b-0', opens && 'oo-row-opens cursor-pointer hover:bg-[var(--oo-hover)]', on && 'bg-[var(--oo-active)] hover:bg-[var(--oo-active-hover)]');
          const row =
            rowHref !== undefined ? (
              <a role="row" href={rowHref(r)} className={cn(cls, 'oo-focus')} style={{ gridTemplateColumns: tracks }}>
                {cells}
              </a>
            ) : (
              <div role="row" tabIndex={opens ? 0 : undefined} onClick={() => onRowClick?.(r)} onKeyDown={(e) => e.key === 'Enter' && onRowClick?.(r)} className={cn(cls, opens && 'oo-focus')} style={{ gridTemplateColumns: tracks }}>
                {cells}
              </div>
            );
          return (
            <div key={id} className="oo-fold" data-gone={leaving?.has(id) === true}>
              <div>{row}</div>
            </div>
          );
        })}
        </div>
        </div>
        {foot !== undefined && <div className="border-t border-[var(--oo-line)] bg-[var(--oo-sunk)] px-2">{foot}</div>}
      </div>
      <PhoneList label={label}>
        {sorted.map((r) => {
          const id = rowKey(r);
          const subs = subCols.map((c) => ({ c, v: c.render(r) })).filter((x) => !blank(x.v));
          return (
            <PhoneRow key={id} href={rowHref?.(r)} onClick={onRowClick !== undefined ? () => onRowClick(r) : undefined} on={sel.has(id)} end={endCol !== undefined ? <span className={cn('text-[13px]', endCol.mono === true && 'oo-mono oo-num')}>{endCol.render(r)}</span> : undefined}>
              <div className="oo-wrap text-[14px] font-medium">{titleCol?.render(r)}</div>
              {subs.length > 0 && (
                <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12px] text-[var(--oo-muted)]">
                  {subs.map(({ c, v }) => (
                    <span key={c.key} className={cn('min-w-0 max-w-full truncate', c.mono === true && 'oo-mono oo-num')}>
                      {v}
                    </span>
                  ))}
                </div>
              )}
            </PhoneRow>
          );
        })}
      </PhoneList>
      {hasMore === true && (
        <div ref={sentinel} className="flex h-12 items-center justify-center text-[var(--oo-muted)]">
          {loadingMore === true && <Spinner />}
        </div>
      )}
      {selectable === true && sel.size > 0 && selectionBar !== undefined && (
        <div className="oo-fade fixed bottom-[calc(72px+env(safe-area-inset-bottom))] left-1/2 z-40 flex max-w-[calc(100vw-24px)] -translate-x-1/2 items-center gap-2 rounded-[var(--oo-radius)] border border-[var(--oo-line)] bg-[var(--oo-raised)] py-1.5 pl-3 pr-1.5 shadow-[var(--oo-shadow-lg)] md:bottom-6">
          <span className="oo-mono oo-num shrink-0 whitespace-nowrap text-[12px]">{sel.size}</span>
          <span className="h-5 w-px bg-[var(--oo-hair)]" />
          {selectionBar([...sel], () => onSelect?.(new Set()))}
          <IconButton icon={X} label="Clear selection" onClick={() => onSelect?.(new Set())} size={28} />
        </div>
      )}
    </div>
  );
}
/** Stacked rows for phones (Store OS PhoneList): shown below 768px only. */
export function PhoneList({ children, label }: { children: ReactNode; label?: string | undefined }): React.JSX.Element {
  return (
    <ul aria-label={label} className="@3xl:hidden">
      {children}
    </ul>
  );
}

export function PhoneRow({ children, onClick, href: link, on, lead, end }: { children: ReactNode; onClick?: (() => void) | undefined; href?: string | undefined; on?: boolean | undefined; lead?: ReactNode; end?: ReactNode }): React.JSX.Element {
  const cls = cn('flex min-h-14 items-center gap-3 border-b border-[var(--oo-hair)] px-4 py-2.5 transition-colors duration-150', (onClick !== undefined || link !== undefined) && 'cursor-pointer hover:bg-[var(--oo-hover)]', on === true && 'bg-[var(--oo-active)]');
  const inner = (
    <>
      {lead}
      <div className="min-w-0 flex-1">{children}</div>
      {end}
    </>
  );
  return (
    <li>
      {link !== undefined ? (
        <a href={link} className={cn(cls, 'oo-focus')}>
          {inner}
        </a>
      ) : (
        <div onClick={onClick} className={cls}>
          {inner}
        </div>
      )}
    </li>
  );
}

/* ------------------------------------------------------------------ files */

/** A drop zone with a button (one short label). */
export function FileDrop({ onFiles, accept, label, multiple, className, children }: { onFiles: (files: File[]) => void; accept?: string | undefined; label: string; multiple?: boolean | undefined; className?: string | undefined; children?: ReactNode }): React.JSX.Element {
  const ref = useRef<HTMLInputElement | null>(null);
  const [over, setOver] = useState(false);
  return (
    <div
      data-oo-drop=""
      onDragOver={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setOver(false);
        const files = Array.from(e.dataTransfer.files);
        if (files.length > 0) onFiles(multiple === true ? files : files.slice(0, 1));
      }}
      className={cn('flex flex-col items-center justify-center gap-3 rounded-[var(--oo-radius)] border border-dashed px-4 py-6 text-center transition-colors duration-150', over ? 'border-[var(--oo-ink-2)] bg-[var(--oo-hover)]' : 'border-[var(--oo-line-2)]', className)}
    >
      {children}
      <Button icon={Upload} onClick={() => ref.current?.click()}>
        {label}
      </Button>
      <input
        ref={ref}
        type="file"
        accept={accept}
        multiple={multiple}
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = '';
          if (files.length > 0) onFiles(files);
        }}
      />
    </div>
  );
}

/**
 * A titled block inside a card, panel or sheet: its title row (the short mono label at the top left, an optional
 * `aside` at the right of the same row: one small action, a count or the source, e.g. "Source: email"; an optional
 * `tip` on a ? beside the title), then its content. Put consecutive sections in <Sections> and each one is separated
 * from the next by a full-width hairline divider (Fix 4, the owner's divider rule).
 */
export function Section({ title, aside, children, className, tip }: { title?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string | undefined; tip?: string | undefined }): React.JSX.Element {
  const head = (title !== undefined && title !== null && title !== '') || (aside !== undefined && aside !== null && aside !== false);
  return (
    <section className={cn('min-w-0', className)} data-oo-section="">
      {head && (
        <div className="mb-2 flex min-h-7 min-w-0 items-center gap-2">
          <h3 className="oo-label flex min-w-0 flex-1 items-center gap-1.5">
            <span className="min-w-0 truncate">{title}</span>
            {tip !== undefined && <Hint text={tip} />}
          </h3>
          {aside !== undefined && aside !== null && aside !== false && <div className="ml-auto flex min-w-0 shrink-0 items-center justify-end gap-1.5 text-[12px] leading-4 text-[var(--oo-muted)]">{aside}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

/**
 * Sections stacked in a card (Fix 4): each child (a <Section>, or any block) is separated from the next by a
 * full-width hairline divider, so a person sees at once which content belongs to which section.
 *
 *   pad="card"   the card's own body: each section keeps 16px top and bottom and the card's side padding (20px,
 *                24px from md), and the dividers run edge to edge (put it directly in a card with no padding);
 *   pad="flush"  inside a body that already has side padding: 16px above and below, the dividers span the content;
 *   pad="tight"  a dense stack (a column of figures): 10px above and below, no side padding.
 */
export function Sections({ children, className, pad = 'card', label }: { children: ReactNode; className?: string | undefined; pad?: 'card' | 'flush' | 'tight' | undefined; label?: string | undefined }): React.JSX.Element {
  return (
    <div className={cn('oo-sections flex min-w-0 flex-col', className)} data-pad={pad} aria-label={label} role={label !== undefined ? 'group' : undefined}>
      {children}
    </div>
  );
}

/** A heading inside a page (a Settings section, a tab): the title (15px) and its actions on the right, nothing under it. */
export function SubHeader({ title, children, className }: { title: ReactNode; children?: ReactNode; className?: string | undefined }): React.JSX.Element {
  return (
    <div className={cn('flex min-h-9 flex-wrap items-center gap-2', className)}>
      <h2 className="oo-wrap min-w-0 flex-1 text-[15px] font-semibold leading-5">{title}</h2>
      {children !== undefined && <div className="flex shrink-0 flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

/** The fields beyond the first three, behind "More" (U6). */
export function More({ children, label = 'More', defaultOpen, className }: { children: ReactNode; label?: string | undefined; defaultOpen?: boolean | undefined; className?: string | undefined }): React.JSX.Element {
  const [open, setOpen] = useState(defaultOpen === true);
  return (
    <div className={cn('flex min-w-0 flex-col gap-4', className)}>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="oo-focus oo-tap -ml-1 inline-flex h-7 items-center gap-1 self-start rounded-[var(--oo-radius-sm)] px-1 text-[12px] font-medium text-[var(--oo-ink-2)] transition-colors duration-150 hover:bg-[var(--oo-hover)] hover:text-[var(--oo-ink)]">
        {open ? <ChevronDown size={13} aria-hidden /> : <ChevronRight size={13} aria-hidden />}
        {label}
      </button>
      {open && children}
    </div>
  );
}
/** Around a part whose code loads on demand (a lazyPage tab or panel): a quiet placeholder while it comes. */
export function LazyBoundary({ children, className }: { children: ReactNode; className?: string | undefined }): React.JSX.Element {
  return <Suspense fallback={<Skeleton className={cn('h-24 w-full', className)} />}>{children}</Suspense>;
}
