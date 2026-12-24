/**
 * The track in small (REDESIGN R3, R4), line art like the hero:
 *
 *   <MiniTrack counts={o.by_column} scheduled={o.scheduled} />   an outreach card: eight tiny
 *       stations on a hairline, a filled dot sized by the people there (a hollow ring when none)
 *   <PersonTrack column="sent" closed={false} working={false} />  a person's row: eight dots filled
 *       up to their stage, the current one pulsing while your AI agent works on them, red when the
 *       email bounced, grey once closed
 */
import { cn } from '../../../kit/index.ts';
import { num } from '../../lib/format.ts';
import { COLUMNS, COLUMN_LABEL } from '../../lib/stages.ts';
import type { ColumnKey } from '../../lib/types.ts';

export function MiniTrack({ counts, scheduled = 0, className }: { counts: Partial<Record<ColumnKey, number>>; scheduled?: number | undefined; className?: string | undefined }): React.JSX.Element {
  const keys = COLUMNS;
  const max = Math.max(1, ...keys.map((k) => counts[k] ?? 0));
  const words = keys.map((k) => `${COLUMN_LABEL[k]} ${num(counts[k] ?? 0)}`).join(', ');
  return (
    <span role="img" aria-label={words + (scheduled > 0 ? `, ${num(scheduled)} scheduled` : '')} className={cn('relative block h-[18px] w-full', className)}>
      <span aria-hidden className="absolute inset-x-[5px] top-1/2 h-px bg-[var(--oo-ink)] opacity-35" />
      {keys.map((k, i) => {
        const n = counts[k] ?? 0;
        const d = n > 0 ? Math.round(5 + 9 * Math.sqrt(n / max)) : 7;
        return (
          <span
            key={k}
            aria-hidden
            title={`${COLUMN_LABEL[k]}: ${num(n)}`}
            className={cn('absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full', n > 0 ? 'bg-[var(--oo-ink)]' : 'border border-[var(--oo-line-2)] bg-[var(--oo-raised)]')}
            style={{ left: `calc(5px + (100% - 10px) * ${i / (keys.length - 1)})`, width: d, height: d }}
          />
        );
      })}
    </span>
  );
}

/** A person's progress: eight dots (Review left out when the outreach does not use it). */
export function PersonTrack({ column, closed, bounced, working, waiting = false, label, keys = COLUMNS, className }: { column: ColumnKey | null; closed: boolean; bounced: boolean; working: boolean; waiting?: boolean | undefined; label?: string | undefined; keys?: ColumnKey[] | undefined; className?: string | undefined }): React.JSX.Element {
  const at = column === null ? -1 : keys.indexOf(column);
  return (
    <span role="img" aria-label={label ?? (column === null ? 'Closed' : `At ${COLUMN_LABEL[column]}`)} title={label} className={cn('flex items-center', className)}>
      {keys.map((k, i) => {
        const done = i <= at;
        const now = i === at;
        const tone = bounced && now ? 'bg-[var(--oo-bad)] border-[var(--oo-bad)]' : closed ? (done ? 'bg-[var(--oo-line-2)] border-[var(--oo-line-2)]' : 'border-[var(--oo-line)]') : now && waiting ? 'border-[var(--oo-ink)] bg-[var(--oo-raised)]' : done ? 'bg-[var(--oo-ink)] border-[var(--oo-ink)]' : 'border-[var(--oo-line-2)]';
        return (
          <span key={k} className="flex items-center">
            {i > 0 && <span aria-hidden className={cn('h-px w-[7px]', i <= at && !closed ? 'bg-[var(--oo-ink)]' : 'bg-[var(--oo-line)]')} />}
            <span aria-hidden className={cn('size-[7px] shrink-0 rounded-full border', tone, now && working && !closed && 'oo-pulse')} />
          </span>
        );
      })}
    </span>
  );
}
