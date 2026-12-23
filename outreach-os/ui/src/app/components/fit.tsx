/**
 * The screen in the UI (QUALIFY.md Q4): the score chip coloured by band, the
 * verdict, the four checks with their reasons (on hover in rows, with links in
 * the person sheet and on Review cards), Keep anyway and Drop, and Check fit
 * for people never screened. Decided from the qualify record's fields only.
 */
import { useRef, useState } from 'react';
import { Check, ExternalLink, Filter, X } from 'lucide-react';
import { cn } from '../../kit/index.ts';
import { op } from '../lib/api.ts';
import { num } from '../lib/format.ts';
import { act, patch } from '../lib/live.ts';
import type { Band, CheckKey, PersonRow, Qualify } from '../lib/types.ts';
import { Bubble, Button, confirmAsk, toast } from './ui.tsx';

export const CHECKS: CheckKey[] = ['uses_it', 'reachable', 'no_conflict', 'email_ok'];

export const CHECK_LABEL: Record<CheckKey, string> = {
  uses_it: 'Would use it',
  reachable: 'Reachable',
  no_conflict: 'No conflict',
  email_ok: 'Email published',
};

export const BAND_LABEL: Record<Band, string> = { high: 'High', medium: 'Medium', low: 'Low' };

/** A band's colour: high green, medium blue, low amber. */
export const BAND_COLOR: Record<Band, string> = { high: 'var(--oo-good)', medium: 'var(--oo-a)', low: 'var(--oo-warn)' };
const BAND_CHIP: Record<Band, string> = {
  high: 'bg-[var(--oo-good-soft)] text-[var(--oo-good)]',
  medium: 'bg-[var(--oo-a-soft)] text-[var(--oo-a)]',
  low: 'bg-[var(--oo-warn-soft)] text-[var(--oo-warn)]',
};

const READS = ['people', 'outreaches', 'emails'];

/** The checks that failed, in words ("No conflict, Reachable"). */
export function failedText(q: Qualify): string {
  const c = checksOf(q);
  return CHECKS.filter((k) => c[k] !== undefined && c[k]?.pass === false)
    .map((k) => CHECK_LABEL[k])
    .join(', ');
}

/** The record's checks; one the app ruled out by your lists (no agent run) failed No conflict, with the list's reason. */
export function checksOf(q: Qualify): Qualify['checks'] {
  if (q.code && q.checks.no_conflict === undefined) return { ...q.checks, no_conflict: { pass: false, reason: q.reason } };
  return q.checks;
}

/** The band of a record (the server's, or from the score when it gave none). */
export function bandOf(q: Qualify): Band | null {
  if (q.band !== '') return q.band;
  if (q.score === null) return null;
  return q.score >= 75 ? 'high' : q.score >= 60 ? 'medium' : 'low';
}

/** The score as a chip: mono, coloured by band; never screened: "Not checked". */
export function ScoreChip({ q, checking = false, className }: { q: Qualify | null | undefined; checking?: boolean | undefined; className?: string | undefined }): React.JSX.Element {
  if (q === null || q === undefined)
    return <span className={cn('inline-flex h-[22px] shrink-0 items-center whitespace-nowrap rounded-[4px] border border-dashed border-[var(--oo-line-2)] px-1.5 text-[12px] text-[var(--oo-muted)]', className)}>{checking ? 'Checking' : 'Not checked'}</span>;
  const b = bandOf(q);
  // Ruled out by your lists before any agent run: no score, the chip says so.
  if (q.score === null) return <span className={cn('inline-flex h-[22px] shrink-0 items-center whitespace-nowrap rounded-[4px] bg-[var(--oo-bad-soft)] px-1.5 text-[12px] font-medium text-[var(--oo-bad)]', className)}>{q.code ? 'Listed' : 'No score'}</span>;
  return <span className={cn('oo-mono oo-num inline-flex h-[22px] min-w-[30px] shrink-0 items-center justify-center rounded-[4px] px-1.5 text-[12px] font-medium', b !== null ? BAND_CHIP[b] : 'bg-[var(--oo-sunk)] text-[var(--oo-ink-2)]', className)}>{num(q.score)}</span>;
}

/** Kept or Dropped (with who decided when it was not your AI agent). */
export function VerdictText({ q }: { q: Qualify }): React.JSX.Element {
  const drop = q.verdict === 'drop';
  return <span className={cn('whitespace-nowrap text-[12px]', drop ? 'text-[var(--oo-bad)]' : 'text-[var(--oo-ink-2)]')}>{drop ? 'Dropped' : 'Kept'}</span>;
}

/** The four checks, one line each: pass or fail, the check, its reason (and its page). */
export function FitChecks({ q, links = false, dark = false }: { q: Qualify; links?: boolean | undefined; dark?: boolean | undefined }): React.JSX.Element {
  return (
    <ul aria-label="Fit checks" className="flex min-w-0 flex-col gap-1.5">
      {CHECKS.map((k) => {
        const c = checksOf(q)[k];
        if (c === undefined) return null;
        const url = c.url ?? '';
        return (
          <li key={k} data-oo-check={k} data-oo-pass={c.pass ? 'yes' : 'no'} className="grid min-w-0 grid-cols-[14px_minmax(0,1fr)] gap-x-2 text-[12px] leading-[17px]">
            {c.pass ? <Check size={14} strokeWidth={2.4} aria-label="Pass" className={cn('mt-px', dark ? 'text-[var(--oo-on-ink)]' : 'text-[var(--oo-good)]')} /> : <X size={14} strokeWidth={2.4} aria-label="Fail" className={cn('mt-px', dark ? 'text-[var(--oo-on-ink)]' : 'text-[var(--oo-bad)]')} />}
            <span className="min-w-0">
              <span className={cn('font-medium', dark ? '' : c.pass ? 'text-[var(--oo-ink)]' : 'text-[var(--oo-bad)]')}>{CHECK_LABEL[k]}</span>
              {c.reason !== '' && <span className={cn('oo-wrap ml-1.5', dark ? '' : 'text-[var(--oo-ink-2)]')}>{c.reason}</span>}
              {links && url !== '' && (
                <a href={url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="oo-focus oo-link hit relative ml-1.5 inline-flex items-center gap-0.5 whitespace-nowrap rounded-[2px] text-[var(--oo-ink-2)] hover:text-[var(--oo-ink)]">
                  {url.replace(/^https?:\/\/(www\.)?/, '').split('/')[0]}
                  <ExternalLink size={11} aria-hidden />
                </a>
              )}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** A row's fit: the score chip and the verdict; hover or focus shows the four checks. */
export function FitCell({ r }: { r: PersonRow }): React.JSX.Element {
  const ref = useRef<HTMLSpanElement | null>(null);
  const [open, setOpen] = useState(false);
  const q = r.qualify ?? null;
  if (q === null) return <ScoreChip q={null} checking={r.stage === 'qualifying'} />;
  return (
    <>
      <span
        ref={ref}
        tabIndex={0}
        data-oo-fit={q.verdict}
        aria-label={`${q.score !== null ? `Score ${q.score}, ` : ''}${q.verdict === 'drop' ? 'dropped' : 'kept'}`}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        className="oo-focus -mx-1 inline-flex min-w-0 cursor-help items-center gap-1.5 rounded-[4px] px-1 py-0.5 transition-colors duration-150 hover:bg-[var(--oo-active)]"
      >
        <ScoreChip q={q} />
        {q.score !== null && <VerdictText q={q} />}
      </span>
      <Bubble anchor={ref} open={open}>
        <span className="flex min-w-[220px] flex-col gap-1.5">
          {q.score !== null && <span className="oo-mono oo-num text-[12px]">{`${num(q.score)}${bandOf(q) !== null ? ', ' + BAND_LABEL[bandOf(q) as Band] : ''}`}</span>}
          <FitChecks q={q} dark />
        </span>
      </Bubble>
    </>
  );
}

/** Ask your AI agent to screen people never checked (qualify_people, 10 at a time). */
export function checkFit(people: string[]): Promise<unknown> {
  return act(
    people.map((id) => patch(id, { stage: 'qualifying' })),
    () => op<{ asked: number }>('people.check-fit', { people: JSON.stringify(people) }).then((r) => toast.success(`Asked your AI agent to check ${num(r.asked)} ${r.asked === 1 ? 'person' : 'people'}.`)),
    READS,
  );
}

/** Keep anyway (a Not a fit person goes back in line, by you) and Drop (anyone not contacted yet). */
export function FitActions({ p, size = 'sm' }: { p: PersonRow; size?: 'sm' | 'md' | undefined }): React.JSX.Element | null {
  const [busy, setBusy] = useState<'keep' | 'drop' | 'check' | null>(null);
  const contacted = p.stage !== 'queued' && p.stage !== 'qualifying' && p.stage !== 'qualified' && p.stage !== 'not_a_fit' && p.stage !== 'researching' && p.stage !== 'drafting' && p.stage !== 'review';
  const run = (k: 'keep' | 'drop' | 'check', fn: () => Promise<unknown>): void => {
    setBusy(k);
    void fn().finally(() => setBusy(null));
  };
  const q = p.qualify ?? null;
  const out = p.stage === 'not_a_fit';
  return (
    <span className="flex flex-wrap items-center gap-2">
      {q === null && !contacted && p.stage !== 'qualifying' && (
        <Button size={size} icon={Filter} busy={busy === 'check'} onClick={() => run('check', () => checkFit([p.id]))}>
          Check fit
        </Button>
      )}
      {out && (
        <Button size={size} variant="primary" icon={Check} busy={busy === 'keep'} onClick={() => run('keep', () => act([patch(p.id, { stage: 'qualified' })], () => op('people.keep', { person: p.id }), READS))}>
          Keep anyway
        </Button>
      )}
      {!out && !contacted && (
        <Button
          size={size}
          variant="ghost"
          icon={X}
          busy={busy === 'drop'}
          onClick={() =>
            run('drop', async () => {
              if (!(await confirmAsk(`Drop ${p.name || p.email}?`, 'Drop', 'danger'))) return;
              await act([patch(p.id, { stage: 'not_a_fit' })], () => op('people.drop', { person: p.id }), READS);
            })
          }
        >
          Drop
        </Button>
      )}
    </span>
  );
}

/** The person sheet's Fit section: score, band, verdict, the four checks with reasons and links, Keep anyway and Drop. */
export function FitSection({ p }: { p: PersonRow }): React.JSX.Element {
  const q = p.qualify ?? null;
  return (
    <section aria-label="Fit" data-oo-fit-section={q === null ? 'none' : q.verdict} className={cn('flex min-w-0 flex-col gap-2.5 rounded-[var(--oo-radius)] border p-3', q !== null && q.verdict === 'drop' ? 'border-[var(--oo-bad)]' : 'border-[var(--oo-line)]')}>
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="text-[13px] font-semibold">Fit</span>
        {q === null ? (
          <ScoreChip q={null} checking={p.stage === 'qualifying'} />
        ) : (
          <>
            {q.score !== null && (
              <span className="oo-mono oo-num text-[22px] font-light leading-7" style={{ color: bandOf(q) !== null ? BAND_COLOR[bandOf(q) as Band] : 'var(--oo-ink)' }}>
                {num(q.score)}
              </span>
            )}
            {bandOf(q) !== null && <span className="text-[12px] text-[var(--oo-ink-2)]">{BAND_LABEL[bandOf(q) as Band]}</span>}
            <span className={cn('inline-flex h-[22px] items-center rounded-[4px] px-1.5 text-[12px] font-medium', q.verdict === 'drop' ? 'bg-[var(--oo-bad-soft)] text-[var(--oo-bad)]' : 'bg-[var(--oo-good-soft)] text-[var(--oo-good)]')}>{q.verdict === 'drop' ? 'Not a fit' : 'Kept'}</span>
            {q.kept_by !== '' ? <span className="text-[12px] text-[var(--oo-muted)]">Kept by you</span> : q.code ? <span className="text-[12px] text-[var(--oo-muted)]">On your lists</span> : q.by === 'you' ? <span className="text-[12px] text-[var(--oo-muted)]">By you</span> : null}
          </>
        )}
        <span className="ml-auto">
          <FitActions p={p} />
        </span>
      </div>
      {q !== null && q.verdict === 'drop' && q.reason !== '' && !q.code && <div className="oo-wrap text-[12px] text-[var(--oo-bad)]">{q.reason}</div>}
      {q !== null && <FitChecks q={q} links />}
    </section>
  );
}
