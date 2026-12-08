/**
 * What the register screen is on, kept outside React so it survives a
 * remount (a print view and back, the PIN switch): the mode (counter,
 * tables, tabs), the open check, the seat and course new lines go to, and
 * whether the pay screen or the floor is showing. One per browser tab; a
 * person switching in starts on the mode's home.
 */
import { useSyncExternalStore } from 'react';

export type RegisterMode = 'counter' | 'tables' | 'tabs';
export type Pane = 'menu' | 'pay' | 'floor';

export interface RegisterUi {
  mode: RegisterMode;
  check: string;
  seat: number;
  course: string;
  pane: Pane;
  /** Counter mode: the next new order is eaten in (counter) or taken away. */
  away: boolean;
  /** The person this state belongs to (a switch starts fresh). */
  owner: string;
  /** The pay screen opens on a split: evenly or by item ('' whole). */
  split: '' | 'even' | 'item';
}

let ui: RegisterUi = { mode: 'counter', check: '', seat: 1, course: '', pane: 'menu', away: false, owner: '', split: '' };
const subs = new Set<() => void>();

function readSaved(): Partial<RegisterUi> {
  try {
    const raw = sessionStorage.getItem('ro_register_ui');
    return raw !== null ? (JSON.parse(raw) as Partial<RegisterUi>) : {};
  } catch {
    return {};
  }
}

ui = { ...ui, ...readSaved() };

export function getRegisterUi(): RegisterUi {
  return ui;
}

export function setRegisterUi(patch: Partial<RegisterUi>): void {
  ui = { ...ui, ...patch };
  try {
    sessionStorage.setItem('ro_register_ui', JSON.stringify(ui));
  } catch {
    /* private windows keep it in memory only */
  }
  for (const fn of subs) fn();
}

export function useRegisterUi(): RegisterUi {
  return useSyncExternalStore(
    (fn) => {
      subs.add(fn);
      return () => {
        subs.delete(fn);
      };
    },
    () => ui,
  );
}
