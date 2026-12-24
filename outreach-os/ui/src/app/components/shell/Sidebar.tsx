/**
 * The sidebar (BUILD_SPEC 4): the app's name in plain text next to the
 * lucide Send icon; Home; Outreach as a tree (a chevron opens each outreach
 * with its status dot, the inline "+" starts a new one; never a select);
 * Review and Replies with their counts; Settings at the foot. It folds to an
 * icon rail by its own toggle (remembered in this browser) and by itself in
 * a narrow window.
 */
import type { LucideIcon } from 'lucide-react';
import { ChevronDown, ChevronRight, LayoutDashboard, ListChecks, MessagesSquare, PanelLeftClose, PanelLeftOpen, Plus, Send, Settings, X } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { OUTREACH_STATUS } from '../../lib/stages.ts';
import { navigate, under, useRoute } from '../../lib/router.ts';
import { setUi, useUi } from '../../lib/store.ts';
import { Count, StatusDot } from '../ui.tsx';
import { useShell } from './counts.ts';

function Mark({ n, collapsed }: { n: number; collapsed: boolean }): React.JSX.Element | null {
  if (n <= 0) return null;
  if (collapsed) return <span aria-hidden className="absolute right-2 top-1.5 size-1.5 rounded-full bg-[var(--oo-ink)]" />;
  return <Count n={n} />;
}

function Row({ icon: Icon, label, to, active, collapsed, count, extra }: { icon: LucideIcon; label: string; to: string; active: boolean; collapsed: boolean; count?: React.ReactNode; extra?: React.ReactNode }): React.JSX.Element {
  return (
    <div className="group relative flex shrink-0 items-center">
      <a
        href={'#' + to}
        title={collapsed ? label : undefined}
        aria-current={active ? 'page' : undefined}
        className={cn(
          'oo-focus oo-tap relative flex h-9 w-full items-center gap-2.5 rounded-[var(--oo-radius-sm)] px-2.5 text-[13px] transition-colors duration-150',
          active ? 'bg-[var(--oo-active)] font-semibold text-[var(--oo-ink)] hover:bg-[var(--oo-active-hover)]' : 'text-[var(--oo-ink)] hover:bg-[var(--oo-hover)]',
          collapsed && 'justify-center px-0',
          extra !== undefined && !collapsed && 'pr-16',
        )}
      >
        {active && <span aria-hidden className="absolute left-0 top-2 h-5 w-[2px] rounded-full bg-[var(--oo-ink)]" />}
        <Icon size={16} strokeWidth={1.8} aria-hidden className="shrink-0" />
        {!collapsed && <span className="min-w-0 flex-1 truncate text-left">{label}</span>}
        {count}
      </a>
      {!collapsed && extra}
    </div>
  );
}

function OutreachTree({ collapsed, path }: { collapsed: boolean; path: string }): React.JSX.Element {
  const shell = useShell();
  const { tree } = useUi();
  const list = (shell.outreaches ?? []).filter((o) => o.status !== 'archived');
  const here = path === '/outreach';
  const Chevron = tree ? ChevronDown : ChevronRight;
  const extra = (
    <span className="absolute right-1 flex items-center gap-0.5">
      <button type="button" aria-label="New outreach" title="New outreach" onClick={() => navigate('/new')} className="oo-focus oo-tap-sq hit flex size-7 items-center justify-center rounded-[var(--oo-radius-sm)] text-[var(--oo-muted)] transition-colors duration-150 hover:bg-[var(--oo-active)] hover:text-[var(--oo-ink)]">
        <Plus size={15} aria-hidden />
      </button>
      {list.length > 0 && (
        <button type="button" aria-label={tree ? 'Hide outreaches' : 'Show outreaches'} aria-expanded={tree} onClick={() => setUi({ tree: !tree })} className="oo-focus oo-tap-sq hit flex size-7 items-center justify-center rounded-[var(--oo-radius-sm)] text-[var(--oo-muted)] transition-colors duration-150 hover:bg-[var(--oo-active)] hover:text-[var(--oo-ink)]">
          <Chevron size={14} aria-hidden />
        </button>
      )}
    </span>
  );
  return (
    <>
      <Row icon={Send} label="Outreach" to="/outreach" active={here} collapsed={collapsed} extra={extra} />
      {!collapsed && tree && list.length > 0 && (
        <div role="tree" aria-label="Outreaches" className="flex shrink-0 flex-col gap-0.5 pb-1">
          {list.map((o) => {
            const on = under(path, '/outreach/' + o.id);
            const st = OUTREACH_STATUS[o.status] ?? { label: o.status, tone: 'faint' as const };
            return (
              <a key={o.id} href={'#/outreach/' + o.id} role="treeitem" aria-current={on ? 'page' : undefined} title={`${o.name}, ${st.label}`} className={cn('oo-focus oo-tap relative flex h-8 items-center gap-2 rounded-[var(--oo-radius-sm)] pl-[33px] pr-2 text-[13px] transition-colors duration-150', on ? 'bg-[var(--oo-active)] font-medium text-[var(--oo-ink)] hover:bg-[var(--oo-active-hover)]' : 'text-[var(--oo-ink-2)] hover:bg-[var(--oo-hover)] hover:text-[var(--oo-ink)]')}>
                {on && <span aria-hidden className="absolute left-0 top-1.5 h-5 w-[2px] rounded-full bg-[var(--oo-ink)]" />}
                <StatusDot tone={st.tone} />
                <span className="min-w-0 flex-1 truncate">{o.name}</span>
              </a>
            );
          })}
        </div>
      )}
    </>
  );
}

export function Sidebar({ collapsed, drawer, onCloseDrawer, auto }: { collapsed: boolean; drawer?: boolean | undefined; onCloseDrawer?: (() => void) | undefined; auto?: boolean | undefined }): React.JSX.Element {
  const shell = useShell();
  const { path } = useRoute();
  return (
    <nav
      aria-label="Main"
      onClick={drawer === true ? (e) => (e.target as HTMLElement).closest('a') !== null && onCloseDrawer?.() : undefined}
      className={cn('flex h-full shrink-0 flex-col bg-[var(--oo-side)] transition-[width] duration-200', drawer === true ? 'w-full' : cn('border-r border-[var(--oo-line)]', collapsed ? 'w-[60px]' : 'w-[232px]'))}
    >
      <div className={cn('flex h-14 shrink-0 items-center gap-2 px-3.5', collapsed && 'justify-center px-0')}>
        {!collapsed && (
          <>
            <Send size={17} strokeWidth={1.9} aria-hidden className="shrink-0 text-[var(--oo-ink)]" />
            <span className="min-w-0 flex-1 truncate text-[15px] font-semibold tracking-[-0.01em]">Outreach OS</span>
          </>
        )}
        {drawer === true ? (
          <button type="button" aria-label="Close menu" onClick={onCloseDrawer} className="oo-focus oo-tap-sq flex size-9 items-center justify-center rounded-[var(--oo-radius-sm)] text-[var(--oo-muted)] transition-colors duration-150 hover:bg-[var(--oo-hover)] hover:text-[var(--oo-ink)]">
            <X size={18} aria-hidden />
          </button>
        ) : auto !== true ? (
          <button type="button" aria-label={collapsed ? 'Expand sidebar' : 'Fold sidebar'} title={collapsed ? 'Expand sidebar' : 'Fold sidebar'} onClick={() => setUi({ rail: !collapsed })} className="oo-focus oo-tap-sq flex size-7 items-center justify-center rounded-[var(--oo-radius-sm)] text-[var(--oo-muted)] transition-colors duration-150 hover:bg-[var(--oo-hover)] hover:text-[var(--oo-ink)]">
            {collapsed ? <PanelLeftOpen size={16} aria-hidden /> : <PanelLeftClose size={16} aria-hidden />}
          </button>
        ) : (
          <Send size={17} strokeWidth={1.9} aria-label="Outreach OS" className="shrink-0 text-[var(--oo-ink)]" />
        )}
      </div>
      <div className="oo-scroll flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto overflow-x-hidden px-2 pb-2">
        <Row icon={LayoutDashboard} label="Home" to="/" active={path === '/'} collapsed={collapsed} />
        <OutreachTree collapsed={collapsed} path={path} />
        <Row icon={ListChecks} label="Review" to="/review" active={under(path, '/review')} collapsed={collapsed} count={<Mark n={shell.review} collapsed={collapsed} />} />
        <Row icon={MessagesSquare} label="Replies" to="/replies" active={under(path, '/replies')} collapsed={collapsed} count={<Mark n={shell.needsYou} collapsed={collapsed} />} />
      </div>
      <div className="shrink-0 border-t border-[var(--oo-hair)] px-2 py-2">
        <Row icon={Settings} label="Settings" to="/settings" active={under(path, '/settings')} collapsed={collapsed} />
      </div>
    </nav>
  );
}
