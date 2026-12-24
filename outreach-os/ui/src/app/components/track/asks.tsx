/**
 * Your AI agent's asks in scope (TRACK T4), followed live: one entry per
 * request from `agent.pending` (Home: every outreach that is not archived;
 * an Outreach page: that outreach), plus an outreach's own ask your AI agent
 * said it cannot do (the record's error). Each is followed with useAsk
 * (probes report their state up), so the track's chip and badges, the
 * station popovers and Home's Waiting for you all show the same truth.
 *
 *   const asks = useTrackAsks(data.agent.pending, outreaches);
 *   asks.probes     render once (they follow the request rows)
 *   asks.list       [{ key, trigger, station, outreach, outreachName, again, ask }]
 *   asks.urgent     the most urgent state in scope and how many share it
 */
import { useCallback, useMemo, useState } from 'react';
import { useEffect } from 'react';
import { useAsk } from '../agent.tsx';
import type { Ask, AskPhase } from '../agent.tsx';
import { ms } from '../../lib/format.ts';
import { op } from '../../lib/api.ts';
import type { AgentAsk, AgentAsks, AgentPending, AskStation, ColumnKey } from '../../lib/types.ts';

export const TASK: Record<string, string> = { prepare_people: 'Prepare people', find_people: 'Find people', redraft_email: 'Ask for changes', handle_replies: 'Draft answers', plan_outreach: 'Plan the outreach', review_results: 'Analyse the results', qualify_people: 'Check fit' };

/** The asks that live on the Plan and analysis tab, not on a track station. */
export function offTrack(station: string): boolean {
  return station === 'plan' || station === 'results';
}

export interface TrackAsk {
  key: string;
  trigger: string;
  station: AskStation;
  outreach: string;
  outreachName: string;
  state: AgentAsk;
  /** Ask again: the same operation as the ask (null: it is answered from its own page). */
  again: (() => Promise<unknown>) | null;
  /** Where its own page is, when Ask again is not here. */
  open: string | null;
  /** Followed live (set once its probe reports). */
  ask: Ask | null;
}

const RANK: Record<AskPhase, number> = { stopped: 6, waiting: 5, working: 4, sent: 3, queued: 2, done: 1, idle: 0 };
const DAY = 24 * 3600 * 1000;

function againOf(trigger: string, outreach: string, people: string[]): (() => Promise<unknown>) | null {
  if (trigger === 'find_people' || trigger === 'prepare_people') return () => op('agent.retry', { trigger, record: outreach });
  if (trigger === 'redraft_email' && people[0] !== undefined) return () => op('agent.retry', { trigger, record: people[0] });
  if (trigger === 'qualify_people') return () => op('people.check-fit', { outreach });
  if (trigger === 'plan_outreach') return () => op('plans.request', { outreach });
  if (trigger === 'review_results') return () => op('results.request', { outreach });
  return null;
}

/** The asks in scope, without their live state. */
export function asksIn(pending: AgentPending[], outreaches: { id: string; name: string; agent: AgentAsks }[]): Omit<TrackAsk, 'ask'>[] {
  const out: Omit<TrackAsk, 'ask'>[] = pending.map((p) => ({
    key: p.trigger + ':' + (p.request !== '' ? p.request : p.outreach + ':' + p.people.join(',')),
    trigger: p.trigger,
    station: p.station,
    outreach: p.outreach,
    outreachName: p.outreach_name,
    state: { request: p.request, at: p.at, done_at: '', error: p.error, pending: p.request !== '', queued: p.queued, sent_at: p.sent_at },
    again: againOf(p.trigger, p.outreach, p.people),
    open: p.trigger === 'handle_replies' ? '/replies' : p.trigger === 'redraft_email' ? '/review' : null,
  }));
  // An outreach's own ask your AI agent said it cannot do (today): Stopped, with its reason.
  for (const o of outreaches)
    for (const t of ['find_people', 'prepare_people'] as const) {
      const e = o.agent[t];
      if (e === undefined || e.error === '' || out.some((a) => a.trigger === t && a.outreach === o.id)) continue;
      if (e.done_at !== '' && Date.now() - ms(e.done_at) > DAY) continue;
      out.push({ key: t + ':cannot:' + o.id, trigger: t, station: t === 'find_people' ? 'added' : 'research', outreach: o.id, outreachName: o.name, state: e, again: againOf(t, o.id, []), open: null });
    }
  return out;
}

function Probe({ k, state, onAsk }: { k: string; state: AgentAsk; onAsk: (key: string, ask: Ask | null) => void }): null {
  const ask = useAsk(state);
  useEffect(() => {
    onAsk(k, ask);
  }, [k, ask.phase, ask.error, ask.request?.status]);
  useEffect(() => () => onAsk(k, null), [k]);
  return null;
}

export interface TrackAsks {
  probes: React.JSX.Element;
  list: TrackAsk[];
  /** The most urgent state in scope and how many asks are in it (idle when none). */
  urgent: { phase: AskPhase; count: number; first: TrackAsk | null };
  /** The most urgent ask per track station (the Plan and analysis asks are not on the track). */
  byStation: Partial<Record<ColumnKey, TrackAsk>>;
}

export function useTrackAsks(pending: AgentPending[], outreaches: { id: string; name: string; agent: AgentAsks }[]): TrackAsks {
  const base = useMemo(() => asksIn(pending, outreaches), [pending, outreaches]);
  const [live, setLive] = useState<Record<string, Ask>>({});
  const onAsk = useCallback((key: string, ask: Ask | null) => {
    setLive((cur) => {
      if (ask === null) {
        if (!(key in cur)) return cur;
        const next = { ...cur };
        delete next[key];
        return next;
      }
      const was = cur[key];
      if (was !== undefined && was.phase === ask.phase && was.error === ask.error && was.request?.status === ask.request?.status) return cur;
      return { ...cur, [key]: ask };
    });
  }, []);
  const list: TrackAsk[] = base.map((a) => ({ ...a, ask: live[a.key] ?? null }));
  let urgent: TrackAsks['urgent'] = { phase: 'idle', count: 0, first: null };
  const byStation: Partial<Record<ColumnKey, TrackAsk>> = {};
  for (const a of list) {
    const ph = a.ask?.phase ?? 'idle';
    if (ph === 'idle' || ph === 'done') continue;
    if (RANK[ph] > RANK[urgent.phase]) urgent = { phase: ph, count: 1, first: a };
    else if (ph === urgent.phase) urgent = { ...urgent, count: urgent.count + 1 };
    if (offTrack(a.station)) continue;
    const k = a.station as ColumnKey;
    const cur = byStation[k];
    if (cur === undefined || RANK[ph] > RANK[cur.ask?.phase ?? 'idle']) byStation[k] = a;
  }
  const probes = (
    <>
      {base.map((a) => (
        <Probe key={a.key} k={a.key} state={a.state} onAsk={onAsk} />
      ))}
    </>
  );
  return { probes, list, urgent, byStation };
}
