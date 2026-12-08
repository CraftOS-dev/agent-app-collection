/**
 * Following what your AI agent was asked (pb_hooks/lib_agent.js). A record
 * carries its ask: the request id, when it was asked and the person's note.
 * The kit's useAgentRequest follows the request itself, so every ask is
 * shown honestly: waiting to be sent (a cooldown), sent, working, done,
 * not picked up in a day (Retry) or not done (Retry). Retry asks once more
 * for that request (agent.retry); nothing is ever asked again on its own.
 */
import { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { cn, useAgentRequest } from '../../kit/index.ts';
import { op } from '../lib/api.ts';
import { ago } from '../lib/format.ts';
import { t } from '../lib/i18n.ts';
import { changed } from '../lib/live.ts';
import type { Collection } from '../lib/live.ts';
import { toast } from '../lib/toast.ts';
import { LinkButton, StatusDot } from './ui.tsx';
import type { Tone } from './ui.tsx';

/** An ask as the server shows it on a record (lib_agent.view). */
export interface AgentAsk {
  job: string;
  record: string;
  request: string;
  asked_at: string;
  by_name: string;
  note: string;
  source: string;
  ended_at: string;
  outcome: string;
  result: string;
  waiting: boolean;
  /** A waiting ask (held back by the cooldown): when it goes to your AI agent. */
  starts_at?: string | undefined;
  open: boolean;
  unanswered: boolean;
  can_retry?: boolean | undefined;
}

export type AskState = 'waiting' | 'sent' | 'working' | 'done' | 'unanswered' | 'failed' | 'closed';

/** What a person's click on "ask your AI agent" did (the op's agent_ask): asked, queued (and when), or already on it. */
export interface AskAnswer {
  state: 'asked' | 'queued' | 'already';
  message: string;
  starts_at?: string | undefined;
  starts_in_s?: number | undefined;
}

/** "in about 40 seconds" or "in about 3 minutes", by the key's two forms (…_s, …_m). */
function soon(key: string, seconds: number): string {
  const s = Math.max(1, Math.round(seconds));
  return s < 120 ? t(key + '_s', { n: s }) : t(key + '_m', { n: Math.ceil(s / 60) });
}

/**
 * The toast after a person asked your AI agent: queued with when it starts, already on it,
 * or the screen's own words for a fresh ask.
 */
export function askToast(r: { agent_ask?: AskAnswer | undefined; already?: boolean | undefined } | null | undefined, asked: string, already: string): void {
  const a = r?.agent_ask;
  if (a?.state === 'queued') toast.info(soon('agent.ask.queued', a.starts_in_s ?? (a.starts_at ? (Date.parse(a.starts_at) - Date.now()) / 1000 : 60)));
  else if (a?.state === 'already' || r?.already === true) toast.info(already);
  else toast.success(asked);
}

const TONE: Record<AskState, Tone> = { waiting: 'faint', sent: 'warn', working: 'good', done: 'neutral', unanswered: 'bad', failed: 'bad', closed: 'faint' };

/** The state of an ask: the record's own knowledge first, then the request row. */
export function useAskState(ask: AgentAsk | null | undefined): { state: AskState | null; error: string; result: string } {
  const id = ask !== null && ask !== undefined && ask.request !== '' ? ask.request : null;
  const { request } = useAgentRequest(id);
  if (ask === null || ask === undefined) return { state: null, error: '', result: '' };
  if (ask.ended_at !== '') {
    if (ask.outcome === 'closed' || ask.outcome === 'cancelled') return { state: 'closed', error: '', result: ask.result };
    return { state: 'done', error: '', result: ask.result !== '' ? ask.result : (request?.result ?? '') };
  }
  if (ask.request === '') return { state: 'waiting', error: '', result: '' };
  if (request === null) return { state: ask.unanswered ? 'unanswered' : 'sent', error: '', result: '' };
  if (request.status === 'claimed') return { state: 'working', error: '', result: '' };
  if (request.status === 'done') return { state: 'done', error: '', result: request.result };
  if (request.status === 'rejected') return { state: 'failed', error: request.error, result: '' };
  return { state: ask.unanswered ? 'unanswered' : 'sent', error: '', result: '' };
}

/** Ask again about this record, once (people only): agent.retry with the record's collection, id and job. */
export async function retryAsk(ask: AgentAsk, collection: string, reads: Collection[]): Promise<boolean> {
  try {
    await op('agent.retry', { collection, record: ask.record, job: ask.job });
    changed(...reads);
    toast.success(t('agent.asked_again'));
    return true;
  } catch {
    return false;
  }
}

/**
 * One line that follows an ask: what it is doing, since when, and Retry when
 * it was not picked up in a day or not done. `collection`: where the record
 * lives (default the first of `reads`); `reads`: the collections the page
 * reloads after a Retry. `canRetry`: the viewer may ask again.
 */
export function AgentAskStatus({ ask, reads, collection, canRetry = true, className }: { ask: AgentAsk | null | undefined; reads: Collection[]; collection?: string | undefined; canRetry?: boolean | undefined; className?: string | undefined }): React.JSX.Element | null {
  const { state, error, result } = useAskState(ask);
  const [busy, setBusy] = useState(false);
  if (state === null || state === 'closed' || ask === null || ask === undefined) return null;
  const when = state === 'done' && ask.ended_at !== '' ? ask.ended_at : ask.asked_at;
  // A queued ask says when it goes out, not since when it waits.
  const startsIn = state === 'waiting' && ask.starts_at ? (Date.parse(ask.starts_at) - Date.now()) / 1000 : 0;
  const retry = canRetry && (state === 'unanswered' || state === 'failed');
  return (
    <span className={cn('inline-flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[12px]', className)} title={state === 'done' && result !== '' ? result : undefined}>
      <StatusDot tone={TONE[state]} pulse={state === 'working'} label={startsIn > 0 ? soon('agent.ask.starts', startsIn) : t('agent.ask.' + state)} />
      {when !== '' && startsIn <= 0 && <span className="text-[var(--ro-muted)]">{ago(when)}</span>}
      {state === 'failed' && error !== '' && <span className="ro-wrap min-w-0 text-[var(--ro-bad)]">{error}</span>}
      {retry && (
        <LinkButton
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void retryAsk(ask, collection ?? reads[0] ?? '', reads).finally(() => setBusy(false));
          }}
          className="inline-flex items-center gap-1"
        >
          <RotateCcw size={12} aria-hidden />
          {t('agent.retry')}
        </LinkButton>
      )}
    </span>
  );
}
