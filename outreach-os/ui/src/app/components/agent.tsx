/**
 * Asking your AI agent from a record (copied from Venture OS, reworked): one
 * trigger per task, its params naming the record. The record keeps the
 * request id (its `agent` field, per trigger) and every place that shows an
 * ask follows that request row live with the kit's useAgentRequest, in one
 * compact state:
 *
 *   Queued           the app holds it (one request per trigger, the platform's pace): quiet, never Ask again
 *   Sent             sent, not picked up yet (under a minute)
 *   Working on it    claimed (the breathing dot); no Ask again meanwhile
 *   Done             landed (the record's done_at wins over the request row)
 *   Stopped          your AI agent said it cannot (the record's error) or rejected the row, and
 *                    nothing landed: the error as given, with Ask again
 *   Not started yet  still not picked up a minute after it was sent, with Ask again
 *
 * Ask again is the same operation as the original ask.
 *
 *   <AskStatus state={outreach.agent?.find_people} onAgain={() => op('agent.retry', ...)} reads={['outreaches']} />
 *   <AskAgent label="Draft answer" state={reply.agent?.handle_replies} onAsk={() => op('replies.draft', ...)} />
 */
import { useEffect, useState } from 'react';
import { RotateCcw, Sparkle } from 'lucide-react';
import { cn, useAgentRequest } from '../../kit/index.ts';
import type { AgentRequestRecord } from '../../kit/index.ts';
import { ms } from '../lib/format.ts';
import { act } from '../lib/live.ts';
import type { Collection } from '../lib/live.ts';
import type { AgentAsk } from '../lib/types.ts';
import { Button } from './ui.tsx';

export type AskPhase = 'idle' | 'queued' | 'sent' | 'working' | 'done' | 'stopped' | 'waiting';

/** A request nobody picked up this long after it was sent is "Not started yet" (and may be asked again). */
export const WAIT_MS = 60 * 1000;

export interface Ask {
  phase: AskPhase;
  request: AgentRequestRecord | null;
  /** Stopped: the error as the row or the record gives it. */
  error: string;
}

/** Follow a record's ask live: the request row's status, and the clock for "Not started yet" (from sent_at). */
export function useAsk(state: AgentAsk | null | undefined): Ask {
  const { request } = useAgentRequest(state && state.request !== '' ? state.request : null);
  const [, setTick] = useState(0);
  let phase: AskPhase = 'sent';
  let error = '';
  // The clock starts when the request went out, never when the app queued it.
  const at = state?.sent_at ?? '';
  const age = at !== '' ? Date.now() - ms(at) : 0;
  if (!state || (state.request === '' && !state.queued && state.error === '' && state.done_at === '')) phase = 'idle';
  // The app's own record wins over the request row: your AI agent's "cannot" (an error on the record) is
  // Stopped; landed work (done_at, no error) is Done whatever the row says.
  else if (state.error !== '') {
    phase = 'stopped';
    error = state.error;
  } else if (state.done_at !== '') phase = 'done';
  else if (request?.status === 'rejected') {
    phase = 'stopped';
    error = request.error;
  } else if (request?.status === 'done') phase = 'done';
  else if (request?.status === 'claimed') phase = 'working';
  else if (at === '') phase = 'queued';
  else if (age >= WAIT_MS) phase = 'waiting';
  // Sent turns into Not started yet when its minute is up.
  const due = phase === 'sent' ? WAIT_MS - age + 50 : -1;
  useEffect(() => {
    if (due < 0) return;
    const t = window.setTimeout(() => setTick((n) => n + 1), Math.max(250, due));
    return () => window.clearTimeout(t);
  }, [due < 0, at]);
  return { phase, request, error: error !== '' ? error : 'Your AI agent stopped' };
}

function Line({ tone, pulse = false, children }: { tone: 'agent' | 'good' | 'bad' | 'warn' | 'quiet'; pulse?: boolean | undefined; children: React.ReactNode }): React.JSX.Element {
  const dot = tone === 'good' ? 'bg-[var(--oo-good)]' : tone === 'bad' ? 'bg-[var(--oo-bad)]' : tone === 'warn' ? 'bg-[var(--oo-warn)]' : tone === 'quiet' ? 'bg-[var(--oo-line-2)]' : 'bg-[var(--oo-ink)]';
  const text = tone === 'bad' ? 'text-[var(--oo-bad)]' : tone === 'warn' ? 'text-[var(--oo-warn)]' : tone === 'quiet' ? 'text-[var(--oo-muted)]' : 'text-[var(--oo-ink-2)]';
  return (
    <span role="status" className={cn('flex min-w-0 items-start gap-1.5 text-[12px] leading-4', text)}>
      <span aria-hidden className={cn('mt-[5px] size-1.5 shrink-0 rounded-full', dot, pulse && 'oo-pulse')} />
      <span className="oo-wrap min-w-0">{children}</span>
    </span>
  );
}

function AgainButton({ onAgain, reads, size = 'sm' }: { onAgain: () => Promise<unknown>; reads: Collection[]; size?: 'sm' | 'md' | undefined }): React.JSX.Element {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      size={size}
      icon={RotateCcw}
      busy={busy}
      onClick={() => {
        setBusy(true);
        void act([], onAgain, reads).finally(() => setBusy(false));
      }}
    >
      Ask again
    </Button>
  );
}

/** One ask's live state, compact; Ask again when it stopped or has not started. */
export function AskState({ ask, onAgain, reads = [], className }: { ask: Ask; onAgain?: (() => Promise<unknown>) | undefined; reads?: Collection[] | undefined; className?: string | undefined }): React.JSX.Element | null {
  const box = cn('flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1', className);
  switch (ask.phase) {
    case 'idle':
      return null;
    case 'queued':
      return (
        <span data-oo-ask="queued" className={box}>
          <Line tone="quiet">Queued</Line>
        </span>
      );
    case 'sent':
      return (
        <span data-oo-ask="sent" className={box}>
          <Line tone="agent">Sent</Line>
        </span>
      );
    case 'working':
      return (
        <span data-oo-ask="working" className={box}>
          <Line tone="good" pulse>
            Working on it
          </Line>
        </span>
      );
    case 'done':
      return (
        <span data-oo-ask="done" className={box}>
          <Line tone="good">Done</Line>
        </span>
      );
    case 'stopped':
      return (
        <span data-oo-ask="stopped" className={box}>
          <Line tone="bad">{ask.error}</Line>
          {onAgain !== undefined && <AgainButton onAgain={onAgain} reads={reads} />}
        </span>
      );
    case 'waiting':
      return (
        <span data-oo-ask="waiting" className={box}>
          <Line tone="warn">Not started yet</Line>
          {onAgain !== undefined && <AgainButton onAgain={onAgain} reads={reads} />}
        </span>
      );
  }
}

/** A record's ask, followed live (for lists, cards and lines). */
export function AskStatus({ state, onAgain, reads = [], className }: { state: AgentAsk | null | undefined; onAgain?: (() => Promise<unknown>) | undefined; reads?: Collection[] | undefined; className?: string | undefined }): React.JSX.Element | null {
  const ask = useAsk(state);
  return <AskState ask={ask} onAgain={onAgain} reads={reads} className={className} />;
}

/**
 * The ask button with its live state: the button while nothing waits (or
 * after Done), the state while it is sent or worked on, Ask again (the same
 * operation) once it stopped or has not started.
 */
export function AskAgent({ label, state, onAsk, reads = [], size = 'sm', variant = 'default', disabled = false, className }: { label: string; state: AgentAsk | null | undefined; onAsk: () => Promise<unknown>; reads?: Collection[] | undefined; size?: 'sm' | 'md' | undefined; variant?: 'primary' | 'default' | 'ghost' | undefined; disabled?: boolean | undefined; className?: string | undefined }): React.JSX.Element {
  const ask = useAsk(state);
  const [busy, setBusy] = useState(false);
  if (ask.phase === 'queued' || ask.phase === 'sent' || ask.phase === 'working' || ask.phase === 'stopped' || ask.phase === 'waiting') return <AskState ask={ask} onAgain={onAsk} reads={reads} className={className} />;
  return (
    <span className={cn('inline-flex min-w-0 flex-wrap items-center gap-2', className)}>
      <Button
        size={size}
        variant={variant}
        icon={Sparkle}
        busy={busy}
        disabled={disabled}
        onClick={() => {
          setBusy(true);
          void act([], onAsk, reads).finally(() => setBusy(false));
        }}
      >
        {label}
      </Button>
    </span>
  );
}
