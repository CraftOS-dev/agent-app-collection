/**
 * Newsletter Tool: one person's email newsletter. Subscribers, issues
 * written in blocks, templates, real sending, reports; an AI agent works on
 * the same things through the CLI and shows up live.
 *
 * Layout (1.0's): a sidebar (the five sections, how the app sends, writing
 * help, the agent) beside the page. The editor takes the whole page.
 */
import { useEffect, useState } from 'react';
import { cn } from '../kit/index.ts';
import { NewIssue } from './components/NewIssue.tsx';
import { Sidebar } from './components/Sidebar.tsx';
import { api } from './lib/api.ts';
import { AppProvider, useApp } from './lib/context.tsx';
import { startLive } from './lib/live.ts';
import { useRoute } from './lib/router.ts';
import { EditorPage } from './pages/Editor.tsx';
import { GrowthPage } from './pages/Growth.tsx';
import { HomePage } from './pages/Home.tsx';
import { IssuesPage } from './pages/Issues.tsx';
import { ReportPage } from './pages/Report.tsx';
import { SettingsPage } from './pages/Settings.tsx';
import { SubscribersPage } from './pages/Subscribers.tsx';
import './theme.css';

const COLLAPSE = 'nl.sidebar';

export function App(): React.JSX.Element {
  useEffect(() => startLive(), []);
  return (
    <AppProvider>
      <Layout />
    </AppProvider>
  );
}

function Layout(): React.JSX.Element {
  const app = useApp();
  const { page, query } = useRoute();
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(COLLAPSE) === '1';
    } catch {
      return false;
    }
  });
  const [newIssue, setNewIssue] = useState(false);
  const collapse = (v: boolean): void => {
    setCollapsed(v);
    try {
      localStorage.setItem(COLLAPSE, v ? '1' : '0');
    } catch {
      /* private mode */
    }
  };
  // Tell the agent where the person is (app.context).
  const id = query.get('id') ?? '';
  const person = query.get('person') ?? '';
  useEffect(() => {
    const t = setTimeout(() => void api.reportView({ view: page, issue: page === 'issue' || page === 'report' ? id : undefined, subscriber: person || undefined }).catch(() => undefined), 400);
    return () => clearTimeout(t);
  }, [page, id, person]);

  const fullBleed = page === 'issue' || page === 'template';
  let body: React.JSX.Element;
  switch (page) {
    case 'issues':
      body = <IssuesPage onNew={() => setNewIssue(true)} />;
      break;
    case 'issue':
      body = <EditorPage kind="issue" id={id} />;
      break;
    case 'template':
      body = <EditorPage kind="template" id={id} />;
      break;
    case 'report':
      body = <ReportPage id={id} />;
      break;
    case 'subscribers':
      body = <SubscribersPage />;
      break;
    case 'growth':
      body = <GrowthPage />;
      break;
    case 'settings':
      body = <SettingsPage />;
      break;
    default:
      body = <HomePage onNew={() => setNewIssue(true)} />;
  }

  return (
    <div className="flex h-[100dvh] w-full overflow-hidden bg-[var(--nl-page)] text-[var(--nl-ink)]">
      <div className={cn('max-md:hidden', fullBleed && 'max-lg:hidden')}>
        <Sidebar page={page} collapsed={collapsed || fullBleed} onCollapse={collapse} onNewIssue={() => setNewIssue(true)} />
      </div>
      {app.menu && (
        <div className="fixed inset-0 z-[65] md:hidden" style={{ background: 'var(--nl-overlay)' }} onPointerDown={(e) => e.target === e.currentTarget && app.setMenu(false)}>
          <div className="nl-drawer h-full w-fit">
            <Sidebar page={page} collapsed={false} onCollapse={() => undefined} onNewIssue={() => setNewIssue(true)} drawer />
          </div>
        </div>
      )}
      <main className="nl-scroll flex min-w-0 flex-1 flex-col overflow-y-auto">{body}</main>
      <NewIssue open={newIssue} onClose={() => setNewIssue(false)} />
    </div>
  );
}
