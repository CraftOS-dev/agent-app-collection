/**
 * Per-viewer conveniences, kept in this browser: the sidebar rail and the
 * outlet the back office works on ('' = the member's last, chosen by the
 * server). Never state that must be shared or kept: that goes through an
 * operation.
 *
 *   const { outlet } = useUi();
 *   setUi({ rail: true });
 */
import { useSyncExternalStore } from 'react';

export interface Ui {
  rail: boolean;
  /** The chosen outlet id ('' = let the server choose). */
  outlet: string;
}

const KEY = 'ro.ui';

function load(): Ui {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw !== null) {
      const v = JSON.parse(raw) as Partial<Ui>;
      return { rail: v.rail === true, outlet: typeof v.outlet === 'string' ? v.outlet : '' };
    }
  } catch {
    /* a convenience */
  }
  return { rail: false, outlet: '' };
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

export function getUi(): Ui {
  return ui;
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
