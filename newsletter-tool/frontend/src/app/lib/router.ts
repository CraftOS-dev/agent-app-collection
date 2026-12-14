/**
 * Hash routes:
 *   #/home
 *   #/issues?tab=drafts|scheduled|sent|templates&view=list|calendar
 *   #/issue?id=..            the editor (a draft or scheduled issue)
 *   #/report?id=..           an issue's report (sending, sent)
 *   #/template?id=..         the template editor
 *   #/subscribers?status=..&tag=..&segment=..&q=..&person=..
 *   #/growth
 *   #/settings?tab=sending|sender|brand|public|agent
 */
import { useEffect, useState } from 'react';

export type Page = 'home' | 'issues' | 'issue' | 'report' | 'template' | 'subscribers' | 'growth' | 'settings';

const PAGES: Page[] = ['home', 'issues', 'issue', 'report', 'template', 'subscribers', 'growth', 'settings'];

function read(): { page: Page; query: URLSearchParams } {
  const raw = window.location.hash.replace(/^#\/?/, '');
  const [path = '', qs = ''] = raw.split('?');
  const page = (PAGES as string[]).includes(path) ? (path as Page) : 'home';
  return { page, query: new URLSearchParams(qs) };
}

export function useRoute(): { page: Page; query: URLSearchParams } {
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const on = (): void => setRoute(read());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

export function href(page: Page, query?: Record<string, string | undefined>): string {
  const clean: Record<string, string> = {};
  for (const [k, v] of Object.entries(query ?? {})) if (v !== undefined && v !== '') clean[k] = v;
  const qs = new URLSearchParams(clean).toString();
  return `#/${page}${qs !== '' ? `?${qs}` : ''}`;
}

export function navigate(page: Page, query?: Record<string, string | undefined>): void {
  window.location.hash = href(page, query).slice(1);
}

/** Change the current page's query without a new history entry. */
export function setQuery(page: Page, query: Record<string, string | undefined>): void {
  const next = href(page, query);
  if (window.location.hash !== next) window.history.replaceState(null, '', next);
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}
