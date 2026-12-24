/**
 * The frame around every page: the sidebar (full, or an icon rail by the
 * person's click or in a narrow window), the page, and on phones and in the
 * narrow chat panel a bottom bar (Home, Review, Replies, Outreach) with the
 * whole sidebar in a drawer behind the header's menu button. The page
 * scrolls inside #oo-main, a size container (the page lays itself out by its
 * own width).
 */
import { Suspense, useEffect, useMemo, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { LayoutDashboard, ListChecks, MessagesSquare, SearchX, Send } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { lazyPage, prefetchPages } from '../../lib/lazy.ts';
import { matchPath, navigate, under, useRoute } from '../../lib/router.ts';
import { useUi } from '../../lib/store.ts';
import { HomePage } from '../../pages/home/HomePage.tsx';
import { Button, Count, Empty, HeaderToolsProvider, PageBody, PageHeader } from '../ui.tsx';
import { ShellProvider, useShell } from './counts.ts';
import { Sidebar } from './Sidebar.tsx';

const OutreachPage = lazyPage(() => import('../../pages/outreach/OutreachPage.tsx'), 'OutreachPage');
const NewOutreachPage = lazyPage(() => import('../../pages/outreach/NewOutreach.tsx'), 'NewOutreachPage');
const ReviewPage = lazyPage(() => import('../../pages/review/ReviewPage.tsx'), 'ReviewPage');
const RepliesPage = lazyPage(() => import('../../pages/replies/RepliesPage.tsx'), 'RepliesPage');
const SettingsPage = lazyPage(() => import('../../pages/settings/SettingsPage.tsx'), 'SettingsPage');

export interface PageProps {
  params: Record<string, string>;
  query: URLSearchParams;
}

interface RouteDef {
  path: string;
  title: string;
  page: React.ComponentType<PageProps>;
}

const ROUTES: RouteDef[] = [
  { path: '/', title: 'Home', page: HomePage },
  { path: '/new', title: 'New outreach', page: NewOutreachPage },
  { path: '/outreach', title: 'Outreach', page: OutreachPage },
  { path: '/outreach/:id', title: 'Outreach', page: OutreachPage },
  { path: '/review', title: 'Review', page: ReviewPage },
  { path: '/replies', title: 'Replies', page: RepliesPage },
  { path: '/settings', title: 'Settings', page: SettingsPage },
];

function resolve(path: string): { route: RouteDef; params: Record<string, string> } | null {
  for (const r of ROUTES) if (r.path === path) return { route: r, params: {} };
  for (const r of ROUTES) {
    if (!r.path.includes(':')) continue;
    const params = matchPath(r.path, path);
    if (params !== null) return { route: r, params };
  }
  return null;
}

function useMedia(q: string): boolean {
  const [on, setOn] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const fn = (): void => setOn(m.matches);
    m.addEventListener('change', fn);
    return () => m.removeEventListener('change', fn);
  }, [q]);
  return on;
}

function NotFound(): React.JSX.Element {
  return (
    <>
      <PageHeader title="Not found" />
      <PageBody>
        <Empty icon={SearchX} title="Page not found" action={<Button onClick={() => navigate('/')}>Home</Button>} />
      </PageBody>
    </>
  );
}

function BottomBar(): React.JSX.Element {
  const { path } = useRoute();
  const shell = useShell();
  const items: { label: string; icon: LucideIcon; to: string; n: number }[] = [
    { label: 'Home', icon: LayoutDashboard, to: '/', n: 0 },
    { label: 'Review', icon: ListChecks, to: '/review', n: shell.review },
    { label: 'Replies', icon: MessagesSquare, to: '/replies', n: shell.needsYou },
    { label: 'Outreach', icon: Send, to: '/outreach', n: 0 },
  ];
  return (
    <nav aria-label="Quick" className="fixed inset-x-0 bottom-0 z-30 flex border-t border-[var(--oo-line)] bg-[var(--oo-side)] pb-[env(safe-area-inset-bottom)] md:hidden">
      {items.map((it) => {
        const on = it.to === '/' ? path === '/' : under(path, it.to);
        const Icon = it.icon;
        return (
          <a key={it.to} href={'#' + it.to} aria-current={on ? 'page' : undefined} className={cn('oo-focus relative flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-[12px] font-medium transition-colors duration-150', on ? 'text-[var(--oo-ink)]' : 'text-[var(--oo-muted)] hover:bg-[var(--oo-hover)] hover:text-[var(--oo-ink)]')}>
            {on && <span aria-hidden className="absolute top-0 h-[2px] w-8 rounded-full bg-[var(--oo-ink)]" />}
            <span className="relative">
              <Icon size={19} strokeWidth={1.8} aria-hidden />
              {it.n > 0 && (
                <span className="absolute -right-3.5 -top-1.5">
                  <Count n={it.n} tone="agent" />
                </span>
              )}
            </span>
            <span className="max-w-full truncate px-1">{it.label}</span>
          </a>
        );
      })}
    </nav>
  );
}

function Inner(): React.JSX.Element {
  const route = useRoute();
  const { rail } = useUi();
  const narrow = useMedia('(max-width: 1099.98px)');
  const [drawer, setDrawer] = useState(false);
  const found = useMemo(() => resolve(route.path), [route.path]);
  const where = route.path + '|' + route.query.toString();
  useEffect(() => setDrawer(false), [where]);
  useEffect(() => prefetchPages(), []);
  useEffect(() => {
    document.title = found !== null && found.route.title !== 'Home' ? `${found.route.title} · Outreach OS` : 'Outreach OS';
  }, [found]);
  const Page = found?.route.page;
  return (
    <HeaderToolsProvider value={{ tools: null, openMenu: () => setDrawer(true) }}>
      <div data-oo-frame="" className="fixed inset-0 flex overflow-hidden bg-[var(--oo-page)] text-[13px] text-[var(--oo-ink)]" style={{ fontFamily: 'var(--oo-font)' }}>
        <div className="hidden h-full shrink-0 md:flex">
          <Sidebar collapsed={rail || narrow} auto={narrow} />
        </div>
        <Suspense fallback={<div id="oo-main" className="relative min-w-0 flex-1" />}>
          <main key={(found?.route.path ?? 'none') + JSON.stringify(found?.params ?? {})} id="oo-main" className="oo-scroll relative min-w-0 flex-1 overflow-y-auto overflow-x-hidden">
            {found === null || Page === undefined ? <NotFound /> : <Page params={found.params} query={route.query} />}
          </main>
        </Suspense>
        <BottomBar />
        {drawer && (
          <div className="oo-scrim fixed inset-0 z-[66] md:hidden" onPointerDown={(e) => e.target === e.currentTarget && setDrawer(false)}>
            <div role="dialog" aria-modal="true" aria-label="Menu" className="h-full w-[min(300px,88vw)] border-r border-[var(--oo-line)] shadow-[var(--oo-shadow-lg)]">
              <Sidebar collapsed={false} drawer onCloseDrawer={() => setDrawer(false)} />
            </div>
          </div>
        )}
      </div>
    </HeaderToolsProvider>
  );
}

export function Frame(): React.JSX.Element {
  return (
    <ShellProvider>
      <Inner />
    </ShellProvider>
  );
}
