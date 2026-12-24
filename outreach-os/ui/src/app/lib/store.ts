/**
 * Per-viewer conveniences kept in this browser: the sidebar rail and which
 * outreach trees are open. Never data that must persist: that goes through
 * operations.
 *
 *   const { rail } = useUi();
 *   setUi({ rail: true });
 */
import { useSyncExternalStore } from 'react';

export interface Ui {
  /** The sidebar is folded to its icon rail by the viewer. */
  rail: boolean;
  /** The Outreach tree in the sidebar is open. */
  tree: boolean;
}

const KEY = 'oo.ui';

function load(): Ui {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw !== null) {
      const v = JSON.parse(raw) as Partial<Ui>;
      return { rail: v.rail === true, tree: v.tree !== false };
    }
  } catch {
    /* a convenience */
  }
  return { rail: false, tree: true };
}

let ui: Ui = load();
const subs = new Set<() => void>();

export function setUi(patch: Partial<Ui>): void {
  ui = { ...ui, ...patch };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(ui));
  } catch {
    /* a convenience */
  }
  for (const fn of subs) fn();
}

export function useUi(): Ui {
  return useSyncExternalStore(
    (fn) => {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    () => ui,
  );
}

/** A remembered small value per key (a tab, a filter), read and written safely. */
export function remember<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem('oo.v.' + key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

export function keep(key: string, value: unknown): void {
  try {
    window.localStorage.setItem('oo.v.' + key, JSON.stringify(value));
  } catch {
    /* a convenience */
  }
}
