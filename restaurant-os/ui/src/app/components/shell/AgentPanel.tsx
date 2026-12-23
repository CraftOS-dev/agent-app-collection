/**
 * Your AI agent at the foot of the sidebar (black and white with a star):
 * whether it is connected and what waits for it (app.shell agent). Opening it
 * shows the "Ask your AI agent" box (one question asks it once) and your
 * latest questions with their state and answers.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, Send } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { op } from '../../lib/api.ts';
import { useShell } from '../../lib/auth.tsx';
import { ago } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { changed, useOp } from '../../lib/live.ts';
import { navigate, useRoute } from '../../lib/router.ts';
import { AgentAskStatus } from '../agent.tsx';
import type { AgentAsk } from '../agent.tsx';
import { AgentMark, Button, Count, Popover, Spinner, Textarea, toast } from '../ui.tsx';

/** A question to your AI agent (questions.list). */
export interface Question {
  id: string;
  question: string;
  status: 'asked' | 'answered' | 'cancelled';
  answer: string;
  answered_at: string;
  ask: AgentAsk | null;
  created: string;
}

/** Send a question to your AI agent from anywhere (the palette and Home use it too). */
export async function askAgent(question: string, context: string): Promise<boolean> {
  const q = question.trim();
  if (q === '') return false;
  try {
    await op('questions.ask', { question: q, context });
    changed('agent_questions');
    toast.success(t('agent.sent'), { label: t('agent.see'), run: () => navigate('/inbox', { view: 'agent' }) });
    return true;
  } catch {
    return false;
  }
}

export function AskBox({ autoFocus, onSent, className }: { autoFocus?: boolean | undefined; onSent?: (() => void) | undefined; className?: string | undefined }): React.JSX.Element {
  const { path } = useRoute();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const send = (): void => {
    if (text.trim() === '' || busy) return;
    setBusy(true);
    void askAgent(text, path)
      .then((ok) => {
        if (ok) {
          setText('');
          onSent?.();
        }
      })
      .finally(() => setBusy(false));
  };
  return (
    <div className={cn('flex items-end gap-1.5 rounded-[var(--ro-radius)] border border-[var(--ro-line)] bg-[var(--ro-raised)] p-1 focus-within:border-[var(--ro-ink-2)]', className)}>
      <Textarea
        value={text}
        autoFocus={autoFocus}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            send();
          }
        }}
        minRows={1}
        maxRows={5}
        placeholder={t('agent.ask_placeholder')}
        aria-label={t('agent.ask')}
        className="border-0 bg-transparent shadow-none focus:shadow-none"
      />
      <Button variant="agent" icon={Send} busy={busy} disabled={text.trim() === ''} onClick={send} aria-label={t('agent.send')} className="h-8 w-8 px-0" />
    </div>
  );
}

export function QuestionRow({ q }: { q: Question }): React.JSX.Element {
  return (
    <li className="border-b border-[var(--ro-hair)] px-2 py-2 last:border-b-0">
      <div className="flex items-center gap-2">
        {q.status === 'answered' ? <span className="text-[12px] text-[var(--ro-muted)]">{t('agent.answered')}</span> : q.status === 'cancelled' ? <span className="text-[12px] text-[var(--ro-muted)]">{t('agent.cancelled')}</span> : <AgentAskStatus ask={q.ask} reads={['agent_questions']} />}
        <span className="flex-1" />
        <span className="ro-label">{ago(q.created)}</span>
      </div>
      <div className="ro-wrap mt-1 text-[13px] leading-[18px]">{q.question}</div>
      {q.answer !== '' && <div className="ro-wrap mt-1 line-clamp-4 text-[13px] leading-[18px] text-[var(--ro-ink-2)]">{q.answer}</div>}
    </li>
  );
}

/** The agent's state in words: connected and waiting, working on asks, or not connected. */
export function useAgentLine(): { line: string; working: boolean | 'waiting' | undefined } {
  const { agent } = useShell();
  if (!agent.connected) return { line: t('agent.not_connected'), working: undefined };
  if (agent.open_asks > 0) return { line: t('agent.working', { n: agent.open_asks }), working: true };
  return { line: t('agent.ready'), working: undefined };
}

function AgentPopover({ onClose }: { onClose: () => void }): React.JSX.Element {
  const jobs = useOp<{ questions: Question[] }>('questions.list', { limit: 6 }, ['agent_questions'], { name: 'shell.questions' });
  const { line } = useAgentLine();
  return (
    <div className="flex w-full flex-col gap-2 p-2">
      <div className="flex items-center gap-2.5 px-1 pt-1">
        <AgentMark size={28} />
        <div className="min-w-0 flex-1 leading-tight">
          <div className="text-[13px] font-semibold">{t('agent.name')}</div>
          <div className="truncate text-[12px] text-[var(--ro-muted)]">{line}</div>
        </div>
      </div>
      <AskBox autoFocus />
      <div className="ro-label px-1 pt-1">{t('agent.latest')}</div>
      {jobs.data === null ? (
        <div className="flex h-16 items-center justify-center text-[var(--ro-muted)]">
          <Spinner />
        </div>
      ) : jobs.data.questions.length === 0 ? (
        <p className="px-1 pb-1 text-[12px] text-[var(--ro-muted)]">{t('agent.no_jobs')}</p>
      ) : (
        <ul className="rounded-[var(--ro-radius-sm)] border border-[var(--ro-hair)] bg-[var(--ro-panel)]">
          {jobs.data.questions.map((q) => (
            <QuestionRow key={q.id} q={q} />
          ))}
        </ul>
      )}
      <button
        type="button"
        onClick={() => {
          onClose();
          navigate('/inbox', { view: 'agent' });
        }}
        className="ro-focus flex h-8 items-center justify-between rounded-[var(--ro-radius-sm)] px-2 text-[13px] font-medium text-[var(--ro-ink-2)] hover:bg-[var(--ro-hover)] hover:text-[var(--ro-ink)]"
      >
        {t('agent.all_jobs')}
        <ArrowRight size={13} aria-hidden className="rtl:-scale-x-100" />
      </button>
    </div>
  );
}

export function AgentCard({ collapsed }: { collapsed: boolean }): React.JSX.Element {
  const { agent } = useShell();
  const ref = useRef<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  // Going to another page closes the panel (it never covers the next page).
  const { path } = useRoute();
  useEffect(() => setOpen(false), [path]);
  const { line, working } = useAgentLine();
  return (
    <>
      <button
        ref={ref}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        title={collapsed ? `${t('agent.name')} · ${line}` : undefined}
        className={cn('ro-focus mb-1 flex w-full items-center gap-2.5 rounded-[var(--ro-radius)] border border-[var(--ro-line)] bg-[var(--ro-panel)] text-start transition-colors hover:bg-[var(--ro-hover)]', collapsed ? 'mx-auto size-10 justify-center border-0 bg-transparent' : 'px-2.5 py-2')}
      >
        <AgentMark size={28} working={working} />
        {!collapsed && (
          <span className="min-w-0 flex-1 leading-tight">
            <span className="block text-[13px] font-semibold">{t('agent.name')}</span>
            <span className="block truncate text-[12px] text-[var(--ro-muted)]">{line}</span>
          </span>
        )}
        {!collapsed && <Count n={agent.open_asks} tone="agent" />}
      </button>
      <Popover anchor={ref} open={open} onClose={close} side={collapsed ? 'right' : 'top'} width={340} label={t('agent.name')}>
        <AgentPopover onClose={close} />
      </Popover>
    </>
  );
}
