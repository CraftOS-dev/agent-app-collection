/**
 * The small numbers the shell shows, read once for the whole frame: the
 * Review and Replies badges and the mail state (app.status), and the
 * outreaches for the sidebar tree (outreach.list). Every consumer reads the
 * same answer with useShell().
 */
import { createContext, createElement, useContext, useEffect, useMemo, useRef } from 'react';
import type { ReactNode } from 'react';
import { op } from '../../lib/api.ts';
import { browserZone, setZone } from '../../lib/format.ts';
import { useOp } from '../../lib/live.ts';
import type { AppStatus, OutreachStatus } from '../../lib/types.ts';

export interface TreeOutreach {
  id: string;
  name: string;
  status: OutreachStatus;
}

export interface Shell {
  status: AppStatus | null;
  review: number;
  needsYou: number;
  outreaches: TreeOutreach[] | null;
}

const Ctx = createContext<Shell | null>(null);

export function ShellProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const status = useOp<AppStatus>('app.status', {}, ['*'], { name: 'shell.status', keep: true });
  const list = useOp<{ outreaches: TreeOutreach[] }>('outreach.list', {}, ['outreaches'], { name: 'shell.outreaches', keep: true });
  // The user's zone: from settings; the browser's sent once when none is set yet.
  const asked = useRef(false);
  const zone = status.data?.timezone;
  useEffect(() => {
    if (zone === undefined) return;
    if (zone !== '') {
      setZone(zone);
      return;
    }
    if (asked.current) return;
    asked.current = true;
    const z = browserZone();
    if (z !== '') void op('setup.init', { timezone: z }, { quiet: true }).catch(() => undefined);
  }, [zone]);
  const value = useMemo<Shell>(
    () => ({
      status: status.data,
      review: (status.data?.counts.review ?? 0) + (status.data?.counts.answers_to_review ?? 0),
      needsYou: status.data?.counts.replies_need_you ?? 0,
      outreaches: list.data?.outreaches ?? null,
    }),
    [status.data, list.data],
  );
  return createElement(Ctx.Provider, { value }, children);
}

export function useShell(): Shell {
  const c = useContext(Ctx);
  if (c === null) throw new Error('useShell is used outside <ShellProvider>');
  return c;
}
