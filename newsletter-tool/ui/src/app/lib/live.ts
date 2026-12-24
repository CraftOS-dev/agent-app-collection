/**
 * Live views over operations. Every app collection is private; one `live`
 * row (no data, just who changed something and when) changes on every
 * write, and every open view reloads what it shows (debounced). A change this
 * tab made itself (its X-NL-Client id) does not reload views that asked to
 * ignore their own echo (the editor, which already has its own copy).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { getPbClient } from '../../kit/index.ts';
import { CLIENT_ID } from './api.ts';

export interface LiveEvent {
  by: string;
  client: string;
  mine: boolean;
}

const listeners = new Set<(ev: LiveEvent) => void>();
let started = false;

export function startLive(): void {
  if (started) return;
  started = true;
  let connects = 0;
  void getPbClient()
    .call(
      (pb) =>
        pb.realtime.subscribe('PB_CONNECT', () => {
          connects += 1;
          if (connects > 1) {
            void checkForNewVersion();
            // A reconnect may have missed changes: tell every view.
            for (const fn of listeners) fn({ by: 'app', client: '', mine: false });
          }
        }),
      { silent: true },
    )
    .catch(() => undefined);
  void getPbClient()
    .call(
      (pb) =>
        pb.collection('live').subscribe('*', (e) => {
          const r = e.record as unknown as { by?: string; client?: string };
          const ev = { by: String(r.by ?? ''), client: String(r.client ?? ''), mine: r.client === CLIENT_ID };
          for (const fn of listeners) fn(ev);
        }),
      { silent: true },
    )
    .catch(() => undefined);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      void checkForNewVersion();
      for (const fn of listeners) fn({ by: 'app', client: '', mine: false });
    }
  });
}

export function listen(fn: (ev: LiveEvent) => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

function scriptOf(doc: Document): string | null {
  return doc.querySelector('script[type="module"][src]')?.getAttribute('src') ?? null;
}

let reloading = false;

/** An open page keeps the code it loaded: reload when the server serves a newer build (not while a dialog is open). */
async function checkForNewVersion(): Promise<void> {
  if (reloading) return;
  const mine = scriptOf(document);
  if (mine === null) return;
  let served: string | null = null;
  try {
    const res = await fetch(window.location.pathname, { cache: 'no-store' });
    if (!res.ok) return;
    served = scriptOf(new DOMParser().parseFromString(await res.text(), 'text/html'));
  } catch {
    return;
  }
  if (served === null || served === mine) return;
  reloading = true;
  const reloadWhenIdle = (): void => {
    if (document.querySelector('[role="dialog"]') !== null || document.querySelector('[data-nl-editing]') !== null) {
      setTimeout(reloadWhenIdle, 2000);
      return;
    }
    window.location.reload();
  };
  reloadWhenIdle();
}

export interface Live<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
  reload: () => void;
  setData: (d: T) => void;
}

/**
 * Load once, then reload on every live change (debounced, at most once per
 * minGap: the app shares its request budget with the agent).
 * ignoreOwn: skip changes this tab made (views that keep their own copy).
 */
export function useLive<T>(load: () => Promise<T>, deps: unknown[], opts?: { ignoreOwn?: boolean; delay?: number; minGap?: number; onOther?: (ev: LiveEvent) => void }): Live<T> {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seq = useRef(0);
  const lastRun = useRef(0);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const loader = useCallback(load, deps);
  const run = useCallback(() => {
    lastRun.current = Date.now();
    const mine = ++seq.current;
    loader()
      .then((d) => {
        if (mine !== seq.current) return;
        setData(d);
        setError(null);
      })
      .catch((err: unknown) => {
        if (mine !== seq.current) return;
        const e = err as { message?: string; status?: number };
        // Retry once a little later when the shared request budget ran out.
        if (e.status === 429) setTimeout(() => run(), 2500);
        setError(e.message ?? 'Could not load');
      })
      .finally(() => {
        if (mine === seq.current) setLoading(false);
      });
  }, [loader]);

  useEffect(() => {
    setLoading(true);
    run();
  }, [run]);

  const delay = opts?.delay ?? 200;
  const minGap = opts?.minGap ?? 800;
  const ignoreOwn = opts?.ignoreOwn === true;
  const onOther = useRef(opts?.onOther);
  onOther.current = opts?.onOther;
  useEffect(() => {
    const schedule = (ev: LiveEvent): void => {
      if (ignoreOwn && ev.mine) return;
      if (onOther.current !== undefined && !ev.mine) {
        onOther.current(ev);
        return;
      }
      if (timer.current !== null) clearTimeout(timer.current);
      const wait = Math.max(delay, lastRun.current + minGap - Date.now());
      timer.current = setTimeout(run, wait);
    };
    const off = listen(schedule);
    return () => {
      if (timer.current !== null) clearTimeout(timer.current);
      off();
    };
  }, [run, delay, minGap, ignoreOwn]);

  return { data, loading, error, reload: run, setData };
}
