/**
 * The sidebar, as in 1.0: the newsletter's name on top, the five sections,
 * and at the foot what the app runs on (how it sends, writing help, the
 * agent). Collapses to icons on narrow screens; a drawer on phones.
 */
import { Sparkle, ChevronsLeft, ChevronsRight, House, Mail, Menu, Newspaper, PenLine, Settings, Sprout, Users } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '../../kit/index.ts';
import { useApp } from '../lib/context.tsx';
import { href } from '../lib/router.ts';
import type { Page } from '../lib/router.ts';
import { count } from '../lib/format.ts';

const NAV: { page: Page; label: string; icon: LucideIcon; also?: Page[] }[] = [
  { page: 'home', label: 'Home', icon: House },
  { page: 'issues', label: 'Issues', icon: Newspaper, also: ['issue', 'report', 'template'] },
  { page: 'subscribers', label: 'Subscribers', icon: Users },
  { page: 'growth', label: 'Growth', icon: Sprout },
  { page: 'settings', label: 'Settings', icon: Settings },
];

function Dot({ tone }: { tone: 'green' | 'red' | 'gray' | 'amber' }): React.JSX.Element {
  return <span aria-hidden className={cn('size-2 shrink-0 rounded-full', tone === 'green' && 'bg-[var(--nl-green)]', tone === 'red' && 'bg-[var(--nl-red)]', tone === 'amber' && 'bg-[var(--nl-amber)]', tone === 'gray' && 'bg-[var(--nl-faint)]')} />;
}

export function Sidebar({ page, collapsed, onCollapse, onNewIssue, drawer }: { page: Page; collapsed: boolean; onCollapse: (v: boolean) => void; onNewIssue: () => void; drawer?: boolean }): React.JSX.Element {
  const { status, setMenu } = useApp();
  const name = status?.newsletter || 'Newsletter';
  const ch = status?.channel;
  const sendTone: 'green' | 'red' | 'gray' | 'amber' = ch === undefined || !ch.set_up ? 'gray' : ch.error ? 'red' : ch.verified ? 'green' : 'amber';
  // A short name fits the rail: 'Other SMTP server' reads as plain SMTP.
  const chName = ch?.preset === 'custom' ? 'SMTP' : ch?.name ?? '';
  const sendText = ch === undefined || !ch.set_up ? 'Sending not set up' : ch.error ? `${chName}: needs attention` : ch.verified ? (ch.kind === 'agent' ? 'Sends with your agent' : `Sends with ${chName}`) : ch.kind === 'agent' ? 'Waiting for your agent' : `${chName}: send a test`;
  const waiting = status !== null && status.jobs_open > 0 ? count(status.jobs_open, 'job') : '';
  const agentText = status === null ? 'Agent' : status.agent_seen === '' ? 'Agent not connected' : waiting !== '' ? `Agent: ${waiting} open` : status.agent_recent ? 'Agent connected' : 'Agent away';
  const close = (): void => setMenu(false);
  return (
    <nav aria-label="Sections" className={cn('flex h-full shrink-0 flex-col border-r border-[var(--nl-hair)] bg-[var(--nl-side)] transition-[width] duration-200', collapsed ? 'w-[60px]' : 'w-[232px]', drawer === true && 'w-[260px] shadow-[var(--nl-shadow-lg)]')}>
      <div className={cn('flex h-[60px] shrink-0 items-center gap-2.5 px-3', collapsed && 'justify-center px-0')}>
        <span className="flex size-8 shrink-0 items-center justify-center rounded-[var(--nl-radius-sm)] border border-[var(--nl-line)] bg-[var(--nl-page)] text-[var(--nl-ink)]">
          <Mail size={16} strokeWidth={1.9} aria-hidden />
        </span>
        {!collapsed && <span className="min-w-0 flex-1 truncate text-[15px] font-semibold tracking-[-0.01em]">{name}</span>}
        {!collapsed && drawer !== true && (
          <button type="button" aria-label="Collapse the sidebar" title="Collapse the sidebar" onClick={() => onCollapse(true)} className="nl-focus flex size-7 items-center justify-center rounded-[var(--nl-radius-sm)] text-[var(--nl-muted)] hover:bg-[var(--nl-hover)] hover:text-[var(--nl-ink)] max-lg:hidden">
            <ChevronsLeft size={16} aria-hidden />
          </button>
        )}
      </div>
      <div className={cn('px-3 pb-2', collapsed && 'px-2.5')}>
        <button
          type="button"
          onClick={() => {
            close();
            onNewIssue();
          }}
          title="New issue"
          aria-label="New issue"
          className={cn('nl-focus flex h-9 w-full cursor-pointer items-center gap-2 rounded-[var(--nl-radius-sm)] border border-[var(--nl-line)] bg-[var(--nl-panel)] px-3 text-[13px] font-semibold text-[var(--nl-ink)] transition hover:bg-[var(--nl-hover)]', collapsed && 'justify-center px-0')}
        >
          <PenLine size={15} strokeWidth={2} aria-hidden />
          {!collapsed && 'New issue'}
        </button>
      </div>
      <ul className={cn('flex flex-col gap-0.5 px-2 pt-1', collapsed && 'items-center')}>
        {NAV.map((n) => {
          const active = n.page === page || (n.also ?? []).includes(page);
          const badge = n.page === 'issues' && status !== null && status.sending > 0 ? 'sending' : '';
          return (
            <li key={n.page} className={collapsed ? '' : 'w-full'}>
              <a
                href={href(n.page)}
                onClick={close}
                title={collapsed ? n.label : undefined}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'nl-focus relative flex h-9 items-center gap-2.5 rounded-[var(--nl-radius-sm)] px-2.5 text-[13.5px] transition-colors',
                  collapsed && 'w-10 justify-center px-0',
                  active ? 'bg-[var(--nl-active)] font-semibold text-[var(--nl-ink)]' : 'text-[var(--nl-ink-2)] hover:bg-[var(--nl-hover)] hover:text-[var(--nl-ink)]',
                )}
              >
                <n.icon size={17} strokeWidth={active ? 2.1 : 1.8} aria-hidden className="shrink-0" />
                {!collapsed && <span className="min-w-0 flex-1 truncate">{n.label}</span>}
                {badge !== '' && (collapsed ? <span aria-label="Sending now" className="nl-pulse absolute right-1.5 top-1.5 size-2 rounded-full bg-[var(--nl-accent)]" /> : <span className="flex items-center gap-1 text-[11.5px] font-medium text-[var(--nl-accent-text)]"><span aria-hidden className="nl-pulse size-1.5 rounded-full bg-[var(--nl-accent)]" />Sending</span>)}
              </a>
            </li>
          );
        })}
      </ul>
      <div className="flex-1" />
      <div className={cn('flex flex-col gap-0.5 border-t border-[var(--nl-hair)] px-2 py-2.5', collapsed && 'items-center')}>
        <a href={href('settings', { tab: 'sending' })} onClick={close} title={sendText} className={cn('nl-focus flex h-8 items-center gap-2.5 rounded-[var(--nl-radius-sm)] px-2.5 text-[12.5px] text-[var(--nl-ink-2)] hover:bg-[var(--nl-hover)]', collapsed && 'w-10 justify-center px-0')}>
          <Mail size={14} strokeWidth={1.8} aria-hidden className="shrink-0 text-[var(--nl-muted)]" />
          {!collapsed && <span className="min-w-0 flex-1 truncate">{sendText}</span>}
          <Dot tone={sendTone} />
        </a>
        <a href={href('settings', { tab: 'agent' })} onClick={close} title={`${agentText}${waiting !== '' && status?.agent_seen === '' ? ` · ${waiting} waiting` : ''}${status?.ai ? ' · writing help on' : ''}`} className={cn('nl-focus flex h-8 items-center gap-2.5 rounded-[var(--nl-radius-sm)] px-2.5 text-[12.5px] text-[var(--nl-ink-2)] hover:bg-[var(--nl-hover)]', collapsed && 'w-10 justify-center px-0')}>
          <Sparkle size={14} strokeWidth={1.8} aria-hidden className="shrink-0 text-[var(--nl-muted)]" />
          {!collapsed && <span className="min-w-0 flex-1 truncate">{agentText}</span>}
          <Dot tone={status?.agent_recent ? 'green' : 'gray'} />
        </a>
        {collapsed && drawer !== true && (
          <button type="button" aria-label="Expand the sidebar" title="Expand the sidebar" onClick={() => onCollapse(false)} className="nl-focus mt-1 flex size-8 items-center justify-center rounded-[var(--nl-radius-sm)] text-[var(--nl-muted)] hover:bg-[var(--nl-hover)] hover:text-[var(--nl-ink)] max-lg:hidden">
            <ChevronsRight size={16} aria-hidden />
          </button>
        )}
      </div>
    </nav>
  );
}

/** On a phone: the button that opens the sidebar drawer. */
export function MenuButton(): React.JSX.Element {
  const { setMenu } = useApp();
  return (
    <button type="button" aria-label="Open the menu" onClick={() => setMenu(true)} className="nl-focus -ml-1 flex size-9 shrink-0 items-center justify-center rounded-[var(--nl-radius-sm)] text-[var(--nl-ink)] hover:bg-[var(--nl-hover)] md:hidden">
      <Menu size={19} strokeWidth={1.9} aria-hidden />
    </button>
  );
}
