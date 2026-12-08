/**
 * Home, BRIEFING (the kernel's briefing slot): your AI agent's latest
 * briefing of the outlet (three to five sentences, the day it covers), its
 * open proposals as suggested actions, and "Write briefing" (days.ask-
 * briefing) for the day it would brief next when none exists or the person
 * wants a fresh one. The ask is followed honestly (waiting, sent, working,
 * Retry after a day). Your AI agent is black and white with Sparkle.
 */
import { useState } from 'react';
import { ArrowRight, RefreshCw, Sparkle } from 'lucide-react';
import { AgentAskStatus, askToast } from '../agent.tsx';
import type { AskAnswer } from '../agent.tsx';
import { AgentMark, Button, IconButton, LoadError, Panel, Skeleton, StatusDot } from '../ui.tsx';
import { errMessage, op } from '../../lib/api.ts';
import { allowed, useShell, useWho } from '../../lib/auth.tsx';
import type { HomeWidgetProps } from '../../lib/contract.ts';
import { fmtDay } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { changed } from '../../lib/live.ts';
import { toast } from '../../lib/toast.ts';
import { reloadHome, useHome } from './data.ts';

export function BriefingWidget({ index }: HomeWidgetProps): React.JSX.Element {
  const shell = useShell();
  const who = useWho();
  const { data, error, reload } = useHome();
  const [busy, setBusy] = useState(false);
  const canAsk = allowed(who, 'reports:view|money:view') && who.kind === 'member';
  const b = data?.briefing ?? null;
  const ask = b?.ask ?? null;
  const open = ask !== null && ask.open;
  const fresh = b !== null && b.latest !== null && b.latest.day === b.target.day;
  const write = (): void => {
    if (data === null || b === null) return;
    setBusy(true);
    void op<{ asked: boolean; already: boolean; agent_ask?: AskAnswer }>('days.ask-briefing', { outlet: data.outlet.id, ...(b.target.id !== '' ? { day: b.target.id } : {}) })
      .then((r) => {
        if (r.already || r.agent_ask?.state === 'queued') askToast(r, '', t('hw.already_asked'));
        changed('days', 'asks');
        reloadHome();
      })
      .catch((err: unknown) => toast.error(errMessage(err)))
      .finally(() => setBusy(false));
  };
  return (
    <Panel
      index={index}
      label={t('hw.briefing')}
      className="h-full"
      bodyClass="flex flex-col gap-3"
      aside={b !== null && b.latest !== null ? <span className="ro-label ro-num">{fmtDay(b.latest.day, { weekday: true })}</span> : undefined}
    >
      <div className="flex items-center gap-2.5">
        <AgentMark size={28} working={open ? true : undefined} />
        <div className="min-w-0 flex-1 leading-tight">
          <div className="text-[13px] font-semibold">{t('agent.name')}</div>
          <StatusDot tone={shell.agent.connected ? 'neutral' : 'faint'} label={shell.agent.connected ? (shell.agent.open_asks > 0 ? t('agent.working', { n: shell.agent.open_asks }) : t('agent.ready')) : t('agent.not_connected')} />
        </div>
        {canAsk && fresh && !open && <IconButton icon={RefreshCw} label={t('hw.write_again')} onClick={write} disabled={busy} />}
      </div>
      {data === null ? (
        error !== null ? (
          <LoadError message={error} onRetry={reload} />
        ) : (
          <div className="flex flex-col gap-2" aria-hidden>
            <Skeleton className="h-3.5 w-full" />
            <Skeleton className="h-3.5 w-11/12" />
            <Skeleton className="h-3.5 w-3/4" />
          </div>
        )
      ) : (
        <>
          {b !== null && b.latest !== null && <blockquote className="ro-wrap text-[13px] leading-5 text-[var(--ro-ink-2)]">{b.latest.text}</blockquote>}
          {b !== null && b.actions.length > 0 && (
            <ul className="flex flex-col">
              {b.actions.map((a) => (
                <li key={a.id}>
                  <a href={a.to} className="ro-focus group flex min-h-9 items-center gap-2.5 rounded-[3px] px-1.5 py-1 text-[13px] transition-colors hover:bg-[var(--ro-hover)]">
                    <Sparkle size={13} aria-hidden className="shrink-0 text-[var(--ro-ink)]" />
                    <span className="ro-wrap min-w-0 flex-1">{a.title}</span>
                    <ArrowRight size={13} aria-hidden className="shrink-0 text-[var(--ro-muted)] transition-colors group-hover:text-[var(--ro-ink)] rtl:-scale-x-100" />
                  </a>
                </li>
              ))}
            </ul>
          )}
          {ask !== null && <AgentAskStatus ask={ask} reads={['days']} collection="days" canRetry={canAsk} />}
          {canAsk && !fresh && !open && b !== null && (
            <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
              <Button icon={Sparkle} onClick={write} busy={busy}>
                {t('hw.write_briefing')}
              </Button>
              <span className="ro-label ro-num">{fmtDay(b.target.day, { weekday: true })}</span>
            </div>
          )}
        </>
      )}
    </Panel>
  );
}
