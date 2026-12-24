/**
 * Research: the action wherever people wait in Added with nothing working on
 * them. A draft starts (outreach.start); a running outreach asks your AI agent
 * to prepare them (agent.retry prepare_people). After the press, the ask's
 * live state shows where the ask is shown (Sent, Working on it...).
 *
 *   researchTargets(rows, asks)          the outreaches with people waiting, and how many
 *   <ResearchButton target={t} label="Research 10" />
 */
import { useState } from 'react';
import { Search } from 'lucide-react';
import { Button } from '../ui.tsx';
import { op } from '../../lib/api.ts';
import { act, patch } from '../../lib/live.ts';
import type { OutreachStatus } from '../../lib/types.ts';
import type { TrackAsks } from './asks.tsx';

export interface ResearchTarget {
  id: string;
  name: string;
  /** People waiting in Added. */
  n: number;
  draft: boolean;
}

const READS = ['outreaches', 'people'];

/** Your AI agent is already on it (the prepare ask is sent or worked on). */
export function preparing(asks: TrackAsks, outreach: string): boolean {
  return asks.list.some((a) => a.trigger === 'prepare_people' && a.outreach === outreach && (a.ask?.phase === 'queued' || a.ask?.phase === 'sent' || a.ask?.phase === 'working'));
}

/** A target when people wait in Added, the outreach is a draft or running, and nothing works on them. */
export function targetOf(o: { id: string; name: string; status: OutreachStatus }, queued: number, asks: TrackAsks): ResearchTarget | null {
  if (queued <= 0) return null;
  if (o.status !== 'draft' && o.status !== 'running') return null;
  if (o.status === 'running' && preparing(asks, o.id)) return null;
  return { id: o.id, name: o.name, n: queued, draft: o.status === 'draft' };
}

export function researchTargets(rows: { id: string; name: string; status: OutreachStatus; by_column: Partial<Record<string, number>> }[], asks: TrackAsks): ResearchTarget[] {
  return rows.flatMap((o) => {
    const t = targetOf(o, o.by_column['added'] ?? 0, asks);
    return t === null ? [] : [t];
  });
}

/** Start the draft, or ask your AI agent to prepare the people waiting. */
export function research(t: ResearchTarget): Promise<unknown> {
  return t.draft ? act([patch(t.id, { status: 'running' })], () => op('outreach.start', { outreach: t.id }), READS) : act([], () => op('agent.retry', { trigger: 'prepare_people', record: t.id }), READS);
}

export function ResearchButton({ target, label, variant = 'primary', size = 'sm', className }: { target: ResearchTarget; label: string; variant?: 'primary' | 'default' | undefined; size?: 'sm' | 'md' | undefined; className?: string | undefined }): React.JSX.Element {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      size={size}
      variant={variant}
      icon={Search}
      busy={busy}
      className={className}
      data-oo-research={target.id}
      onClick={(e) => {
        e.stopPropagation();
        setBusy(true);
        void research(target).finally(() => setBusy(false));
      }}
    >
      {label}
    </Button>
  );
}
