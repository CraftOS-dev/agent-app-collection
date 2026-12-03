/**
 * The small numbers the shell shows: what waits in the Inbox (proposals from
 * your AI agent, asks needing a person, alerts; from app.shell) and the
 * items of the modules' Inbox sections.
 *
 * Read ONCE for the whole shell: <ShellCountsProvider> sits at the frame's
 * root and runs the useItems() hook of every module Inbox section the viewer
 * may see (its `perm`), one small probe component each, a single time per
 * refresh; a section the viewer may not see never runs its hook, so its
 * operation is never asked (no 403 for a server, a cook or a host). Every
 * consumer (sidebar, Home's Needs you, Inbox page) reads the same answer with
 * useShellCounts().
 *
 * <ShellLive/> keeps app.shell itself current: any change the realtime topic
 * names reads the shell again (at most once a second).
 */
import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { allowed, refreshShell, useShell } from '../../lib/auth.tsx';
import type { InboxItem, InboxSection } from '../../lib/contract.ts';
import { ANY, listen } from '../../lib/live.ts';
import { inboxSections } from '../../routes.tsx';

export interface ShellCounts {
  /** Everything waiting: the server's inbox count plus the module sections' items. */
  inbox: number;
  proposals: number;
  asks: number;
  alerts: number;
  /** Items in the modules' Inbox sections the viewer may see. */
  sections: number;
  /** Each module section's items by section key (null while loading or not allowed). */
  items: Record<string, InboxItem[] | null>;
}

let SECTIONS: InboxSection[] | null = null;
/** The modules' Inbox sections, read once (lazily: routes.tsx imports pages that import this file). */
export function sections(): InboxSection[] {
  if (SECTIONS === null) SECTIONS = inboxSections();
  return SECTIONS;
}

const Counts = createContext<ShellCounts | null>(null);

function sameItems(a: InboxItem[] | null | undefined, b: InboxItem[] | null): boolean {
  if (a === undefined) return false;
  if (a === null || b === null) return a === b;
  return a.length === b.length && a.every((x, i) => x.id === b[i]?.id && x.title === b[i]?.title && x.link === b[i]?.link && x.sub === b[i]?.sub);
}

/** One module section's hook, mounted only while the viewer may see the section; it reports its items up. */
function SectionProbe({ section, report }: { section: InboxSection; report: (key: string, items: InboxItem[] | null) => void }): null {
  const items = section.useItems();
  useEffect(() => report(section.key, items), [report, section.key, items]);
  return null;
}

/** Mounted once at the shell root (Frame). */
export function ShellCountsProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const shell = useShell();
  const who = shell.who;
  const shipped = shell.modules;
  const list = sections();
  const [found, setFound] = useState<Record<string, InboxItem[] | null>>({});
  const report = useCallback((key: string, items: InboxItem[] | null) => setFound((prev) => (sameItems(prev[key], items) ? prev : { ...prev, [key]: items })), []);
  const visible = list.filter((s) => allowed(who, s.perm));
  const c = shell.counts;
  const value = useMemo<ShellCounts>(() => {
    const items: Record<string, InboxItem[] | null> = {};
    let n = 0;
    for (const s of list) {
      const ok = allowed(who, s.perm);
      const got = found[s.key] ?? null;
      items[s.key] = ok ? got : null;
      if (ok) n += got?.length ?? 0;
    }
    return { inbox: c.inbox + n, proposals: c.proposals, asks: c.asks_open, alerts: c.alerts, sections: n, items };
  }, [c, who, shipped, found, list]);
  return createElement(Counts.Provider, { value }, ...visible.map((s) => createElement(SectionProbe, { key: s.key, section: s, report })), children);
}

/** The shell's numbers (inside the frame; read from the one provider). */
export function useShellCounts(): ShellCounts {
  const v = useContext(Counts);
  if (v === null) throw new Error('useShellCounts is used outside <ShellCountsProvider>');
  return v;
}

/** Keeps app.shell current while a frame is on screen: any change reads it again, at most once per `gap` ms (a second; devices wait longer). */
export function ShellLive({ gap = 1000 }: { gap?: number | undefined }): null {
  const last = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    const off = listen([ANY], () => {
      if (timer.current !== null) return;
      const wait = Math.max(150, last.current + gap - Date.now());
      timer.current = setTimeout(() => {
        timer.current = null;
        last.current = Date.now();
        void refreshShell();
      }, wait);
    });
    return () => {
      off();
      if (timer.current !== null) clearTimeout(timer.current);
      timer.current = null;
    };
  }, [gap]);
  return null;
}
