/**
 * What your AI agent changed (AUTOPILOT.md A3): every change the autopilot
 * applied to the outreach's groups, exclusions, brief or settings, newest
 * first, with Undo; an undone change stays listed, struck through.
 */
import { useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { ArrowRight, Ban, FileText, Settings2, Sparkle, Undo2, User, Users } from 'lucide-react';
import { cn } from '../../../../kit/index.ts';
import { Button } from '../../../components/ui.tsx';
import { op } from '../../../lib/api.ts';
import { ago, num } from '../../../lib/format.ts';
import { setQuery } from '../../../lib/router.ts';
import { act, reshape, useOp } from '../../../lib/live.ts';
import type { Change, ChangesList, Outreach } from '../../../lib/types.ts';
import { PAGE_READS } from './shared.tsx';

const VIEW = 'changes.list';
const AREA_ICON: Record<string, LucideIcon> = { groups: Users, exclusions: Ban, brief: FileText, settings: Settings2 };

function Row({ c }: { c: Change }): React.JSX.Element {
  const [busy, setBusy] = useState(false);
  const Icon = AREA_ICON[c.area] ?? FileText;
  const undone = c.undone_at !== '';
  const undo = (): void => {
    setBusy(true);
    void act([reshape(VIEW, (d) => ({ ...(d as ChangesList), changes: (d as ChangesList).changes.map((x) => (x.id === c.id ? { ...x, undone_at: new Date().toISOString(), can_undo: false } : x)) }))], () => op('changes.undo', { change: c.id }), PAGE_READS).finally(() => setBusy(false));
  };
  return (
    <li data-oo-change={c.id} data-oo-undone={undone ? 'yes' : 'no'} className="flex min-h-11 min-w-0 items-center gap-3 border-b border-[var(--oo-hair)] py-1.5 last:border-b-0">
      <span aria-hidden className="relative flex size-6 shrink-0 items-center justify-center rounded-[6px] border border-[var(--oo-line)] bg-[var(--oo-sunk)] text-[var(--oo-ink-2)]">
        <Icon size={13} strokeWidth={1.9} />
        <span className="absolute -bottom-1 -right-1 flex size-3.5 items-center justify-center rounded-full border border-[var(--oo-line)] bg-[var(--oo-raised)]">{c.by === 'agent' ? <Sparkle size={8} /> : <User size={8} />}</span>
      </span>
      <span className={cn('oo-wrap min-w-0 flex-1 text-[13px] leading-[18px]', undone ? 'text-[var(--oo-muted)] line-through decoration-[var(--oo-line-2)]' : 'text-[var(--oo-ink)]')}>{c.summary}</span>
      <span className="oo-mono oo-num shrink-0 text-[12px] text-[var(--oo-muted)]">{undone ? 'Undone' : ago(c.at)}</span>
      {!undone && c.can_undo && (
        <Button size="sm" variant="ghost" icon={Undo2} busy={busy} onClick={undo}>
          Undo
        </Button>
      )}
    </li>
  );
}

/** The change log of an outreach: all of it, or its latest few (with All, to the Plan and analysis tab). */
export function ChangeLog({ o, limit = 50, className }: { o: Outreach; limit?: number | undefined; className?: string | undefined }): React.JSX.Element | null {
  const live = useOp<ChangesList>('changes.list', { outreach: o.id, limit: 50 }, ['changes', 'outreaches', 'groups'], { name: VIEW, keep: true });
  const list = live.data?.changes ?? [];
  if (list.length === 0) return null;
  const total = live.data?.total ?? list.length;
  return (
    <section aria-label="What your AI agent changed" data-oo-change-log="" className={cn('oo-panel flex min-w-0 flex-col px-4 pb-1 pt-3', className)}>
      <h2 className="flex min-h-7 items-center gap-2 pb-1 text-[13px] font-semibold">
        What your AI agent changed
        <span className="oo-mono oo-num text-[12px] font-normal text-[var(--oo-muted)]">{num(total)}</span>
        {total > limit && (
          <Button size="sm" variant="ghost" iconRight={ArrowRight} className="ml-auto" onClick={() => setQuery({ tab: 'plan' })}>
            All
          </Button>
        )}
      </h2>
      <ul className="flex min-w-0 flex-col">
        {list.slice(0, limit).map((c) => (
          <Row key={c.id} c={c} />
        ))}
      </ul>
    </section>
  );
}
