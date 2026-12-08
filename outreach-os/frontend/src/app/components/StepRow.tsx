/**
 * The step status row (BUILD_SPEC 4.1 block 4): one compact card per
 * pipeline step in the flow's order. The figure is the people in that step
 * now (the flow's number); the one live line names its own unit (people,
 * answers, emails, follow-ups, replies) and every time carries its day.
 * A step with nobody in it and nothing happening is left out (never a row
 * of zero cards); the row is left out when no step is busy. Research, Draft and reading
 * replies breathe while your AI agent works. Review and Replied carry their
 * one button.
 */
import { cn } from '../../kit/index.ts';
import { num, plural, when } from '../lib/format.ts';
import { navigate } from '../lib/router.ts';
import { COLUMN_COLOR } from '../lib/stages.ts';
import type { ColumnKey, FlowColumn, MailState, Steps } from '../lib/types.ts';
import { Button } from './ui.tsx';

interface Line {
  text: string;
  working?: boolean | undefined;
  idle?: boolean | undefined;
  warn?: boolean | undefined;
  action?: { label: string; to: string; query?: Record<string, string> | undefined } | undefined;
}

const IDLE: Line = { text: 'Idle', idle: true };

function waitingWords(people: number, answers: number): string {
  if (people > 0 && answers > 0) return `${plural(people, 'person', 'people')} and ${plural(answers, 'answer')} waiting`;
  if (people > 0) return `${plural(people, 'person', 'people')} waiting`;
  return `${plural(answers, 'answer')} waiting`;
}

function lineFor(key: ColumnKey, s: Steps, outreach: string | null, mail: MailState | null, demo: boolean): Line | null {
  switch (key) {
    case 'added':
    case 'qualify':
      return null;
    case 'research':
      if (s.research.working > 0) return { text: `Researching ${num(s.research.working)}` + (s.research.queued > 0 ? `, ${num(s.research.queued)} next` : ''), working: true };
      if (s.research.queued > 0) return { text: `${num(s.research.queued)} next` };
      return IDLE;
    case 'draft':
      if (s.draft.working > 0) return { text: `Writing ${num(s.draft.working)}`, working: true };
      return IDLE;
    case 'review':
      if (s.review.people + s.review.answers > 0) return { text: waitingWords(s.review.people, s.review.answers), action: { label: 'Review', to: '/review', query: outreach !== null ? { outreach } : undefined } };
      return IDLE;
    case 'sent': {
      const q = s.sent.queued;
      const next = s.sent.next_at;
      const today = `${num(s.sent.today)} of ${num(s.sent.limit)} sent today`;
      if (q > 0 && ((mail !== null && !mail.connected && !demo) || s.sent.hold === 'mail')) return { text: `${plural(q, 'email')} queued, connect Gmail`, warn: true };
      if (q > 0 && s.sent.hold === 'zone') return { text: `${plural(q, 'email')} queued, set the time zone`, warn: true };
      if (q > 0 && next === null) return { text: `${plural(q, 'email')} queued` };
      if (q > 0 && next !== null && s.sent.hold === 'limit') return { text: `Daily limit reached, sending resumes ${when(next)}` };
      if (q > 0 && next !== null && !s.sent.window_open) return { text: `${plural(q, 'email')} queued, sending resumes ${when(next)}` };
      if (q > 0 && next !== null) return { text: `${today}, next ${when(next)}` };
      if (s.sent.today > 0) return { text: today };
      return IDLE;
    }
    case 'followup': {
      const due = s.followup.next_due_at;
      if (s.followup.waiting > 0) return { text: plural(s.followup.waiting, 'follow-up') + (due !== null && due !== '' ? `, first due ${when(due)}` : ' waiting') };
      return IDLE;
    }
    case 'replied':
      if (s.replied.needs_you > 0) return { text: `${plural(s.replied.needs_you, 'reply', 'replies')} ${s.replied.needs_you === 1 ? 'needs' : 'need'} you`, action: { label: 'Open', to: '/replies' } };
      if (s.replied.reading > 0) return { text: `Your AI agent is reading ${plural(s.replied.reading, 'reply', 'replies')}`, working: true };
      if (s.replied.new_today > 0) return { text: `${plural(s.replied.new_today, 'reply', 'replies')} today` };
      return IDLE;
    case 'interested':
      if (s.interested.week > 0) return { text: `${num(s.interested.week)} this week` + (s.interested.meetings > 0 ? `, ${plural(s.interested.meetings, 'meeting')}` : '') };
      if (s.interested.meetings > 0) return { text: plural(s.interested.meetings, 'meeting') };
      return IDLE;
  }
}

export function StepRow({ columns, steps, outreach = null, mail = null, demo = false, className }: { columns: FlowColumn[]; steps: Steps; outreach?: string | null | undefined; mail?: MailState | null | undefined; demo?: boolean | undefined; className?: string | undefined }): React.JSX.Element | null {
  const cards = columns.flatMap((c) => {
    const l = lineFor(c.key, steps, outreach, mail, demo);
    return l === null || (l.idle === true && c.now === 0) ? [] : [{ c, l }];
  });
  if (cards.length === 0) return null;
  return (
    <div role="list" aria-label="Steps" className={cn('grid min-w-0 grid-cols-2 gap-2 @2xl:grid-cols-4 @5xl:grid-cols-7', className)}>
      {cards.map(({ c, l }) => (
        <div key={c.key} role="listitem" className="oo-panel oo-in flex min-h-[84px] min-w-0 flex-col gap-1.5 px-3 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <span aria-hidden className="h-3 w-[3px] shrink-0 rounded-full" style={{ background: COLUMN_COLOR[c.key] }} />
            <span className="min-w-0 flex-1 truncate text-[12px] text-[var(--oo-ink-2)]">{c.label}</span>
            <span className={cn('oo-mono oo-num text-[15px] leading-5', c.now === 0 ? 'text-[var(--oo-muted)]' : 'text-[var(--oo-ink)]')} title={`${plural(c.now, 'person', 'people')} here now`}>
              {num(c.now)}
            </span>
          </div>
          <span className={cn('oo-wrap flex min-w-0 items-start gap-1.5 text-[12px] leading-4', l.action === undefined && 'mt-auto', l.idle === true ? 'text-[var(--oo-muted)]' : l.warn === true ? 'text-[var(--oo-warn)]' : 'text-[var(--oo-ink)]')}>
            {l.working === true && <span aria-hidden className="oo-pulse mt-[5px] size-1.5 shrink-0 rounded-full bg-[var(--oo-good)]" />}
            <span className="min-w-0">{l.text}</span>
          </span>
          {l.action !== undefined && (
            <Button size="sm" className="mt-auto w-full" onClick={() => navigate(l.action?.to ?? '/', l.action?.query)}>
              {l.action.label}
            </Button>
          )}
        </div>
      ))}
    </div>
  );
}
