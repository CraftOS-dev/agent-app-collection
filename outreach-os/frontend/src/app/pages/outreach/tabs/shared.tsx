/**
 * Pieces the outreach page's tabs share (OUTREACH_PAGE.md): the words for
 * the enums, a list input (type and press Enter, a chip each), the reads
 * each tab follows, and the suggestion card (Apply, Dismiss) used by
 * Overview and Plan and analysis.
 */
import { useState } from 'react';
import { Check, X } from 'lucide-react';
import { cn } from '../../../../kit/index.ts';
import { Button } from '../../../components/ui.tsx';
import { op } from '../../../lib/api.ts';
import { fmtDay, num } from '../../../lib/format.ts';
import { act, reshape } from '../../../lib/live.ts';
import type { Seniority, Signal, Suggestion } from '../../../lib/types.ts';

export interface SuggestionsView {
  suggestions: Suggestion[];
}

export const SENIORITY: { value: Seniority; label: string }[] = [
  { value: 'owner', label: 'Owner' },
  { value: 'c_level', label: 'C-level' },
  { value: 'vp', label: 'VP' },
  { value: 'director', label: 'Director' },
  { value: 'manager', label: 'Manager' },
  { value: 'staff', label: 'Staff' },
];

export const SIGNALS: { value: Signal; label: string }[] = [
  { value: 'hiring', label: 'Hiring' },
  { value: 'funding', label: 'Funding' },
  { value: 'new_office', label: 'New office' },
  { value: 'product_launch', label: 'Product launch' },
  { value: 'leadership_change', label: 'Leadership change' },
  { value: 'tech_change', label: 'Tech change' },
  { value: 'none', label: 'None' },
];

/** Everything a tab reads: a change to any of them reloads it. */
export const PAGE_READS = ['outreaches', 'people', 'emails', 'replies', 'groups', 'plans', 'suggestions', 'settings'];

/** A list as chips: type and press Enter (or a comma) to add one; x removes it. */
export function ListInput({ value, onChange, label, placeholder, className }: { value: string[]; onChange: (v: string[]) => void; label: string; placeholder?: string | undefined; className?: string | undefined }): React.JSX.Element {
  const [text, setText] = useState('');
  const add = (): void => {
    const t = text.trim();
    if (t === '' || value.includes(t)) {
      setText('');
      return;
    }
    onChange([...value, t]);
    setText('');
  };
  return (
    <div className={cn('flex min-h-8 min-w-0 flex-wrap items-center gap-1 rounded-[var(--oo-radius-sm)] border border-[var(--oo-line)] bg-[var(--oo-raised)] px-1.5 py-1 focus-within:border-[var(--oo-ink-2)]', className)}>
      {value.map((v) => (
        <span key={v} className="inline-flex h-6 min-w-0 max-w-full items-center gap-1 rounded-[4px] bg-[var(--oo-sunk)] pl-2 pr-1 text-[12px] text-[var(--oo-ink)]">
          <span className="truncate">{v}</span>
          <button type="button" aria-label={`Remove ${v}`} onClick={() => onChange(value.filter((x) => x !== v))} className="oo-focus hit relative flex size-4 items-center justify-center rounded-[3px] text-[var(--oo-muted)] transition-colors duration-150 hover:bg-[var(--oo-active)] hover:text-[var(--oo-ink)]">
            <X size={11} aria-hidden />
          </button>
        </span>
      ))}
      <input
        value={text}
        aria-label={label}
        placeholder={value.length === 0 ? placeholder : undefined}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ',') {
            e.preventDefault();
            add();
          } else if (e.key === 'Backspace' && text === '' && value.length > 0) onChange(value.slice(0, -1));
        }}
        onBlur={add}
        className="h-6 min-w-[80px] flex-1 bg-transparent px-1 text-[13px] text-[var(--oo-ink)] outline-none placeholder:text-[var(--oo-muted)]"
      />
    </div>
  );
}

/** A group's colour (groups.color names it) as a theme token; no colour: the muted ink. */
export function groupColor(c: string): string {
  return c === '' ? 'var(--oo-muted)' : `var(--oo-g-${c})`;
}

/** One suggestion: its reason with the figures it rests on, what Apply does, Apply and Dismiss; decided ones struck through. */
export function SuggestionCard({ s, view, inert }: { s: Suggestion; view: string; inert?: (() => void) | null | undefined }): React.JSX.Element {
  const [busy, setBusy] = useState<'apply' | 'dismiss' | null>(null);
  const decide = (kind: 'apply' | 'dismiss'): void => {
    if (inert != null) return inert();
    setBusy(kind);
    const status = kind === 'apply' ? 'applied' : 'dismissed';
    void act(
      [reshape(view, (d) => ({ ...(d as SuggestionsView), suggestions: (d as SuggestionsView).suggestions.map((x) => (x.id === s.id ? { ...x, status, decided_by: 'you', decided_at: new Date().toISOString() } : x)) }))],
      () => op(kind === 'apply' ? 'suggestions.apply' : 'suggestions.dismiss', { suggestion: s.id }),
      PAGE_READS,
    ).finally(() => setBusy(null));
  };
  const done = s.status !== 'open';
  return (
    <article data-oo-suggestion={s.status} className={cn('flex min-w-0 flex-col gap-2 rounded-[var(--oo-radius)] border px-3.5 py-3 transition-colors duration-200', done ? 'border-[var(--oo-hair)] bg-[var(--oo-sunk)]' : 'border-[var(--oo-line)] bg-[var(--oo-raised)]')}>
      <div className={cn('oo-wrap text-[13px] leading-[18px]', done ? 'text-[var(--oo-muted)] line-through decoration-[var(--oo-line-2)]' : 'text-[var(--oo-ink)]')}>{s.reason}</div>
      {Object.keys(s.figures).length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {Object.entries(s.figures).map(([k, v]) => (
            <span key={k} className="oo-mono oo-num inline-flex h-[22px] items-center gap-1 rounded-[4px] border border-[var(--oo-line)] px-1.5 text-[12px] text-[var(--oo-ink-2)]">
              <span className="text-[var(--oo-muted)]">{k.replace(/_/g, ' ')}</span>
              {typeof v === 'number' ? num(v, v % 1 === 0 ? 0 : 1) : v}
            </span>
          ))}
        </div>
      )}
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <span className="flex min-w-0 flex-1 items-start gap-1.5 text-[12px] leading-4">
          {s.status === 'applied' && <Check size={13} strokeWidth={2.2} aria-hidden className="mt-px shrink-0 text-[var(--oo-good)]" />}
          <span className="oo-wrap min-w-0 font-medium text-[var(--oo-ink-2)]">{s.status === 'applied' && s.result !== '' ? s.result : s.action_text}</span>
        </span>
        {done ? (
          <span className="oo-mono oo-num text-[12px] text-[var(--oo-muted)]">{`${s.status === 'applied' ? 'Applied' : 'Dismissed'}${s.decided_by === 'you' ? ' by you' : s.decided_by === 'agent' ? ' by your AI agent' : ''}${s.decided_at !== '' ? ', ' + fmtDay(s.decided_at) : ''}`}</span>
        ) : (
          <span className="flex items-center gap-1.5">
            <Button size="sm" variant="primary" busy={busy === 'apply'} onClick={() => decide('apply')}>
              Apply
            </Button>
            <Button size="sm" variant="ghost" busy={busy === 'dismiss'} onClick={() => decide('dismiss')}>
              Dismiss
            </Button>
          </span>
        )}
      </div>
    </article>
  );
}
