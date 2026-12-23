/**
 * The Exclusions card (QUALIFY.md Q3), above the target groups: the score a
 * person needs to be kept, the competitors (yours and the ones your AI agent
 * identified), who is never contacted, and the large companies whose staff
 * are dropped before any agent run. Every control saves at once.
 */
import { useEffect, useRef, useState } from 'react';
import { Sparkle, User, X } from 'lucide-react';
import { cn } from '../../../../kit/index.ts';
import { Field, Skeleton, Toggle } from '../../../components/ui.tsx';
import { op } from '../../../lib/api.ts';
import { num } from '../../../lib/format.ts';
import { act, reshape, useOp } from '../../../lib/live.ts';
import type { Outreach, Targeting } from '../../../lib/types.ts';
import { ListInput, PAGE_READS } from './shared.tsx';

const VIEW = 'outreach.targeting';
const EXCLUDE: { key: keyof Targeting['exclude']; label: string }[] = [
  { key: 'competitors', label: 'Competitors' },
  { key: 'big_tech', label: 'Large AI labs and big tech staff' },
  { key: 'public_figures', label: 'Public figures' },
  { key: 'investors', label: 'Investors' },
  { key: 'press', label: 'Press and analysts' },
];

type Change = Partial<Targeting>;

function save(o: Outreach, change: Change): Promise<unknown> {
  const params: Record<string, string | number> = { outreach: o.id };
  for (const [k, v] of Object.entries(change)) params[k] = typeof v === 'number' ? v : k === 'competitors' ? JSON.stringify((v as Targeting['competitors']).map((c) => c.value)) : JSON.stringify(v);
  return act([reshape(VIEW, (d) => ({ targeting: { ...(d as { targeting: Targeting }).targeting, ...change } }))], () => op('targeting.update', params), PAGE_READS);
}

/** Keep people scoring N+: a slider from 40 to 90 in steps of 5, saved when it is let go. */
function Threshold({ value, onSave }: { value: number; onSave: (v: number) => void }): React.JSX.Element {
  const [v, setV] = useState(value);
  const timer = useRef<number | null>(null);
  useEffect(() => setV(value), [value]);
  const set = (n: number): void => {
    setV(n);
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => n !== value && onSave(n), 450);
  };
  const pct = ((v - 40) / 50) * 100;
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor="oo-threshold" className="text-[13px] text-[var(--oo-ink)]">
          {'Keep people scoring '}
          <span className="oo-mono oo-num font-medium">{`${num(v)}+`}</span>
        </label>
        <span className="oo-mono oo-num text-[12px] text-[var(--oo-muted)]">40 to 90</span>
      </div>
      <div className="relative h-6">
        <span aria-hidden className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-[var(--oo-sunk)]" />
        <span aria-hidden className="absolute left-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-[var(--oo-line-2)]" style={{ width: `${pct}%` }} />
        <span aria-hidden className="absolute right-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-[var(--oo-good)]" style={{ width: `${100 - pct}%` }} />
        <input
          id="oo-threshold"
          type="range"
          min={40}
          max={90}
          step={5}
          value={v}
          aria-valuetext={`Keep people scoring ${v} or more`}
          onChange={(e) => set(Number(e.target.value))}
          className="oo-range absolute inset-0 w-full cursor-pointer"
        />
      </div>
    </div>
  );
}

/** A competitor chip: who added it (you, or your AI agent with its sparkle), and remove. */
function Competitor({ c, onRemove }: { c: Targeting['competitors'][number]; onRemove: () => void }): React.JSX.Element {
  const Icon = c.by === 'agent' ? Sparkle : User;
  return (
    <span data-oo-competitor={c.by} title={c.by === 'agent' ? 'Added by your AI agent' : 'Added by you'} className={cn('inline-flex h-7 min-w-0 max-w-full items-center gap-1.5 rounded-[4px] border pl-2 pr-1 text-[12px]', c.by === 'agent' ? 'border-[var(--oo-ink)] text-[var(--oo-ink)]' : 'border-[var(--oo-line)] text-[var(--oo-ink)]')}>
      <Icon size={12} strokeWidth={2} aria-label={c.by === 'agent' ? 'Added by your AI agent' : 'Added by you'} className="shrink-0 text-[var(--oo-ink-2)]" />
      <span className="truncate">{c.value}</span>
      <button type="button" aria-label={`Remove ${c.value}`} onClick={onRemove} className="oo-focus hit relative flex size-5 items-center justify-center rounded-[3px] text-[var(--oo-muted)] transition-colors duration-150 hover:bg-[var(--oo-active)] hover:text-[var(--oo-ink)]">
        <X size={12} aria-hidden />
      </button>
    </span>
  );
}

export function Exclusions({ o }: { o: Outreach }): React.JSX.Element {
  const live = useOp<{ targeting: Targeting }>('targeting.get', { outreach: o.id }, ['outreaches'], { name: VIEW, keep: true });
  const [text, setText] = useState('');
  const t = live.data?.targeting ?? null;
  if (t === null) return <Skeleton className="h-48 w-full" />;
  const set = (c: Change): void => void save(o, c);
  const addCompetitor = (): void => {
    const name = text.trim();
    setText('');
    if (name === '' || t.competitors.some((c) => c.value.toLowerCase() === name.toLowerCase())) return;
    set({ competitors: [...t.competitors, { value: name, kind: 'name', by: 'you', at: new Date().toISOString() }] });
  };
  return (
    <section aria-label="Exclusions" data-oo-exclusions="" className="oo-panel oo-in grid min-w-0 grid-cols-1 gap-x-6 gap-y-4 p-4 @4xl:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-4">
        <h2 className="text-[13px] font-semibold">Exclusions</h2>
        <Threshold value={t.threshold} onSave={(v) => set({ threshold: v })} />
        <ul aria-label="Never contact" className="flex flex-col divide-y divide-[var(--oo-hair)]">
          {EXCLUDE.map((x) => (
            <li key={x.key} className="flex min-h-10 items-center justify-between gap-3 py-1">
              <span className="text-[13px]">{x.label}</span>
              <Toggle checked={t.exclude[x.key]} label={x.label} onChange={(v) => set({ exclude: { ...t.exclude, [x.key]: v } })} />
            </li>
          ))}
        </ul>
      </div>
      <div className="flex min-w-0 flex-col gap-4">
        <Field label={`Competitors ${t.competitors.length > 0 ? num(t.competitors.length) : ''}`.trim()}>
          <div className="flex min-w-0 flex-wrap gap-1.5">
            {t.competitors.map((c) => (
              <Competitor key={c.value} c={c} onRemove={() => set({ competitors: t.competitors.filter((x) => x.value !== c.value) })} />
            ))}
            <input
              value={text}
              aria-label="Add a competitor"
              placeholder="Add a competitor"
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ',') {
                  e.preventDefault();
                  addCompetitor();
                }
              }}
              onBlur={addCompetitor}
              className="oo-tap h-7 min-w-[200px] flex-1 rounded-[4px] border border-dashed border-[var(--oo-line-2)] bg-transparent px-2 text-[13px] text-[var(--oo-ink)] outline-none placeholder:text-[var(--oo-muted)] focus:border-[var(--oo-ink-2)]"
            />
          </div>
        </Field>
        <Field label={`Large companies ${num(t.large_companies.length)}`}>
          <ListInput value={t.large_companies} label="Large companies" placeholder="example.com" onChange={(v) => set({ large_companies: v })} />
        </Field>
      </div>
    </section>
  );
}
