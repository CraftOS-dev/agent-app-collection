/**
 * The back office frame around every page of a member session: the sidebar
 * (folded to a rail only when the viewer folds it; remembered per browser),
 * the page, and under 768px a bottom bar (Home, the floor or the register,
 * Inbox, Reports, More) plus a drawer with everything else.
 */
import { useEffect, useMemo, useState } from 'react';
import { Lock, Menu as MenuLines, SearchX } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { allowed, useModules, useShell, useWho } from '../../lib/auth.tsx';
import type { RouteDef } from '../../lib/contract.ts';
import { t } from '../../lib/i18n.ts';
import { matchPath, navigate, under, useRoute } from '../../lib/router.ts';
import { setUi, useUi } from '../../lib/store.tsx';
import { allRoutes, phoneBar } from '../../routes.tsx';
import { Button, Empty, HeaderToolsProvider, MenuProvider, PageBody, PageHeader } from '../ui.tsx';
import { ShellCountsProvider, ShellLive, useShellCounts } from './counts.ts';
import { HeaderTools } from './HeaderTools.tsx';
import { SearchPalette } from './SearchPalette.tsx';
import { Sidebar } from './Sidebar.tsx';

export interface Resolved {
  route: RouteDef;
  params: Record<string, string>;
}

/** The route for a path: exact paths first, then patterns with ':' segments. */
export function resolve(path: string, routes: RouteDef[]): Resolved | null {
  for (const r of routes) if (r.path === path) return { route: r, params: {} };
  for (const r of routes) {
    if (!r.path.includes(':')) continue;
    const params = matchPath(r.path, path);
    if (params !== null) return { route: r, params };
  }
  return null;
}

export function NotFound(): React.JSX.Element {
  return (
    <>
      <PageHeader title={t('shell.not_found')} />
      <PageBody>
        <Empty icon={SearchX} title={t('shell.not_found')} action={<Button onClick={() => navigate('/home')}>{t('shell.go_home')}</Button>} />
      </PageBody>
    </>
  );
}

export function NotAllowed(): React.JSX.Element {
  return (
    <>
      <PageHeader title={t('shell.not_allowed')} />
      <PageBody>
        <Empty icon={Lock} title={t('shell.not_allowed')} action={<Button onClick={() => navigate('/home')}>{t('shell.go_home')}</Button>} />
      </PageBody>
    </>
  );
}

function BottomBar({ onMore }: { onMore: () => void }): React.JSX.Element {
  const shell = useShell();
  const shipped = useModules();
  const counts = useShellCounts();
  const { path } = useRoute();
  const items = phoneBar(shipped, shell.business.service_style);
  return (
    <nav data-ro-shell-chrome="" aria-label={t('shell.quick')} className="fixed inset-x-0 bottom-0 z-30 flex border-t border-[var(--ro-line)] bg-[var(--ro-side)] pb-[env(safe-area-inset-bottom)] md:hidden">
      {items.map((it) => {
        const Icon = it.to === 'more' ? MenuLines : it.icon;
        const on = it.to !== 'more' && under(path, it.to);
        const badge = it.key === 'inbox' && counts.inbox > 0;
        const cls = cn('ro-focus relative flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-[12px] font-medium transition-colors', on ? 'text-[var(--ro-ink)]' : 'text-[var(--ro-muted)] hover:text-[var(--ro-ink)]');
        const inner = (
          <>
            {on && <span aria-hidden className="absolute top-0 h-[2px] w-8 rounded-full bg-[var(--ro-ink)]" />}
            <span className="relative">
              <Icon size={19} strokeWidth={1.8} aria-hidden />
              {badge && <span aria-hidden className="absolute -end-1 -top-0.5 size-2 rounded-full bg-[var(--ro-ink)] ring-2 ring-[var(--ro-side)]" />}
            </span>
            <span className="max-w-full truncate px-1">{it.label}</span>
          </>
        );
        if (it.to === 'more')
          return (
            <button key="more" type="button" onClick={onMore} className={cls}>
              {inner}
            </button>
          );
        return (
          <a key={it.key} href={'#' + it.to} aria-current={on ? 'page' : undefined} className={cls}>
            {inner}
          </a>
        );
      })}
    </nav>
  );
}

function FrameBody(): React.JSX.Element {
  const who = useWho();
  const route = useRoute();
  const { rail } = useUi();
  const [drawer, setDrawer] = useState(false);
  const routes = useMemo(() => allRoutes(), []);
  const found = useMemo(() => resolve(route.path, routes), [route.path, routes]);
  const where = route.path + '|' + route.query.toString();
  useEffect(() => setDrawer(false), [where]);
  useEffect(() => {
    const app = t('app.name');
    document.title = found !== null ? `${found.route.title} · ${app}` : app;
  }, [found]);
  useEffect(() => {
    if (route.path === '/') navigate('/home');
  }, [route.path]);

  const ok = found !== null && allowed(who, found.route.perm);
  const Page = found?.route.page;
  const body = route.path === '/' ? null : found === null ? <NotFound /> : !ok || Page === undefined ? <NotAllowed /> : <Page params={found.params} query={route.query} />;
  return (
    <MenuProvider value={() => setDrawer(true)}>
      <HeaderToolsProvider value={<HeaderTools />}>
        <div className="flex h-[100dvh] w-full overflow-hidden bg-[var(--ro-page)] text-[13px] text-[var(--ro-ink)]" style={{ fontFamily: 'var(--ro-font)' }}>
          <div data-ro-shell-chrome="" className="hidden h-full md:flex">
            <Sidebar collapsed={rail} onCollapse={(v) => setUi({ rail: v })} />
          </div>
          <main key={(found?.route.path ?? 'none') + JSON.stringify(found?.params ?? {})} id="ro-main" className="ro-fade ro-scroll min-w-0 flex-1 overflow-y-auto overflow-x-hidden">
            {body}
          </main>
          <BottomBar onMore={() => setDrawer(true)} />
          {drawer && (
            <div className="ro-scrim fixed inset-0 z-[66] md:hidden" onPointerDown={(e) => e.target === e.currentTarget && setDrawer(false)}>
              <div role="dialog" aria-modal="true" aria-label={t('shell.menu')} className="ro-drawer h-full w-[min(300px,88vw)] border-e border-[var(--ro-line)] shadow-[var(--ro-shadow-lg)]">
                <Sidebar collapsed={false} onCollapse={() => setDrawer(false)} drawer onCloseDrawer={() => setDrawer(false)} />
              </div>
            </div>
          )}
          <SearchPalette />
        </div>
      </HeaderToolsProvider>
    </MenuProvider>
  );
}

/** The back office (a member session). */
export function Frame(): React.JSX.Element {
  return (
    <ShellCountsProvider>
      <ShellLive />
      <FrameBody />
    </ShellCountsProvider>
  );
}
