/**
 * Who is using this browser, and the shell they see.
 *
 * Two ways in (BUILD_SPEC 3.3):
 *   - a member (owner, manager) signs in with email and password: the back
 *     office, the sidebar shell. The session token rides as Authorization.
 *   - a paired device (register, handheld, kitchen screen, ...): its job full
 *     screen, with a PIN switch for the person on it (lib/device.ts).
 *
 * After either, app.shell is read once (and again whenever what it shows
 * changes): who is in, the business, the outlets, the shipped modules, the
 * counts. Every screen reads it through useShell(), useWho(), useOutlet().
 *
 *   const who = useWho();
 *   if (can(who, 'menu', 'edit')) ...
 *   const { outlet } = useOutlet();          // the current outlet (id, currency, locale, time zone)
 */
import { useSyncExternalStore } from 'react';
import { getPbClient } from '../../kit/index.ts';
import { onSignedOut, op } from './api.ts';
import { deviceToken, sessionToken, setDeviceToken, setSessionToken } from './device.ts';
import { setOutletFormat } from './format.ts';
import { languageOf, rememberLanguage, setLanguage, startLanguage } from './i18n.ts';
import { forgetAll } from './live.ts';
import { setReportingCurrency } from './money.ts';
import { getUi, setUi } from './store.tsx';
import type { Level, Module, OutletRef, Shell, StaffWho } from './types.ts';

const KEY = 'ro.session';

export type Phase = 'loading' | 'offline' | 'setup' | 'welcome' | 'member' | 'device';

interface State {
  phase: Phase;
  shell: Shell | null;
  /** The business name, for the screens before sign-in. */
  business: string;
  /** Why the person is on the first screen ("Your session ended."). */
  notice: string;
}

let state: State = { phase: 'loading', shell: null, business: '', notice: '' };
const subs = new Set<() => void>();

function set(next: Partial<State>): void {
  state = { ...state, ...next };
  const sh = state.shell;
  const cur = sh?.outlets.find((o) => o.id === sh.outlet) ?? sh?.outlets[0] ?? null;
  // Money shows the outlet's currency with its symbol; days and times follow the outlet's locale and time zone.
  setReportingCurrency(cur?.currency ?? '');
  setOutletFormat(cur?.locale ?? '', cur?.timezone ?? '', sh?.today ?? '');
  const lang = sessionLanguage();
  setLanguage(lang);
  if (state.phase === 'member' || state.phase === 'device') rememberLanguage(lang);
  for (const fn of subs) fn();
}

/**
 * The language the staff screens read: the member's own choice (Your account)
 * or the device's (its settings), else the current outlet's language (Settings,
 * Outlets, Details), else the language of its locale; before anyone is in, the
 * language this browser used last or its own.
 */
export function sessionLanguage(): string {
  const sh = state.shell;
  if (sh === null || (state.phase !== 'member' && state.phase !== 'device')) return startLanguage();
  const cur = sh.outlets.find((o) => o.id === sh.outlet) ?? sh.outlets[0] ?? null;
  const own = state.phase === 'device' ? (sh.who.device?.prefs.language ?? '') : (sh.who.member?.language ?? '');
  if (own !== '') return languageOf(own);
  if (cur !== null && cur.language !== undefined && cur.language !== '') return languageOf(cur.language);
  return languageOf(cur?.locale);
}

function readToken(): string {
  try {
    return window.localStorage.getItem(KEY) ?? '';
  } catch {
    return '';
  }
}

function writeToken(token: string): void {
  try {
    if (token === '') window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, token);
  } catch {
    /* a private window: the session lasts this tab */
  }
  const store = getPbClient().pb.authStore;
  if (token === '') store.clear();
  else store.save(token, null);
}

export function useSession(): State {
  return useSyncExternalStore(
    (fn) => {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    () => state,
  );
}

/* ------------------------------------------------------------------ shell */

/** Read app.shell for the chosen outlet (the back office's outlet switch, or the device's own). */
async function readShell(): Promise<Shell> {
  const outlet = state.phase === 'device' || deviceToken() !== '' ? undefined : getUi().outlet;
  return op<Shell>('app.shell', { outlet: outlet === '' ? undefined : outlet }, { quiet: true });
}

/** Read the shell again (after a change the realtime topic does not name, such as the outlet switch). */
export async function refreshShell(): Promise<void> {
  try {
    const shell = await readShell();
    set({ shell });
  } catch {
    /* the next call says what is wrong */
  }
}

/** The realtime refresh hands the newest shell here (components/shell/ShellLive.tsx). */
export function putShell(shell: Shell): void {
  if (state.phase !== 'member' && state.phase !== 'device') return;
  set({ shell });
}

/** Work on another outlet (the sidebar's switch). */
export function chooseOutlet(id: string): void {
  setUi({ outlet: id });
  forgetAll();
  void refreshShell();
}

/* ------------------------------------------------------------------- boot */

let renewTimer: ReturnType<typeof setInterval> | null = null;

function startRenewing(): void {
  if (renewTimer !== null) return;
  // A fresh token every 12 hours of use keeps the session alive.
  renewTimer = setInterval(() => {
    if (state.phase !== 'member') return;
    void op<{ token: string }>('auth.refresh', {}, { quiet: true })
      .then((r) => writeToken(r.token))
      .catch(() => undefined);
  }, 12 * 3600 * 1000);
}

let checking = false;

/**
 * A 401 somewhere: find out what it means with one quiet call instead of
 * trusting the code. A member whose session is gone goes to the first
 * screen; a device whose person timed out goes back to its tiles; a device
 * that was removed forgets its pairing.
 */
async function recheck(): Promise<void> {
  if (checking) return;
  checking = true;
  try {
    if (state.phase === 'member') {
      try {
        await op('auth.me', {}, { quiet: true });
      } catch (e) {
        if ((e as { status?: number }).status === 401) {
          writeToken('');
          forgetAll();
          set({ phase: 'welcome', shell: null, notice: 'session_ended' });
        }
      }
    } else if (state.phase === 'device') {
      try {
        const shell = await readShell();
        if ((shell.who.staff ?? null) === null && sessionToken() !== '') setSessionToken('');
        set({ shell });
      } catch (e) {
        if ((e as { status?: number }).status !== 401) return;
        if (sessionToken() !== '') {
          // The person's session ended: back to the tiles, the device stays paired.
          setSessionToken('');
          try {
            set({ shell: await readShell() });
            return;
          } catch {
            /* the device itself is gone */
          }
        }
        setDeviceToken('');
        forgetAll();
        set({ phase: 'welcome', shell: null, notice: 'device_removed' });
      }
    }
  } finally {
    checking = false;
  }
}

let booted = false;

/** First load: is the business set up; is this a paired device or a signed-in member? */
export async function boot(): Promise<void> {
  if (!booted) {
    booted = true;
    onSignedOut(() => void recheck());
  }
  try {
    const s = await op<{ setup_needed: boolean; business_name: string }>('app.status', {}, { quiet: true });
    set({ business: s.business_name });
    if (s.setup_needed) {
      writeToken('');
      setDeviceToken('');
      set({ phase: 'setup', shell: null });
      return;
    }
  } catch (e) {
    if ((e as { code?: string }).code === 'network' || (e as { status?: number }).status === 0) {
      set({ phase: 'offline' });
      return;
    }
  }
  if (deviceToken() !== '') {
    try {
      set({ phase: 'device', shell: await readShell(), notice: '' });
      return;
    } catch (e) {
      if ((e as { status?: number }).status === 401) {
        // A stale person session first; then the device itself.
        if (sessionToken() !== '') {
          setSessionToken('');
          try {
            set({ phase: 'device', shell: await readShell(), notice: '' });
            return;
          } catch {
            /* the device is gone */
          }
        }
        setDeviceToken('');
        set({ phase: 'welcome', shell: null, notice: 'device_removed' });
        return;
      }
      set({ phase: 'offline' });
      return;
    }
  }
  const token = readToken();
  if (token === '') {
    set({ phase: 'welcome', shell: null });
    return;
  }
  writeToken(token);
  try {
    const r = await op<{ token: string }>('auth.refresh', {}, { quiet: true });
    writeToken(r.token);
    set({ phase: 'member', shell: await readShell(), notice: '' });
    startRenewing();
  } catch {
    writeToken('');
    set({ phase: 'welcome', shell: null, notice: '' });
  }
}

/** After sign-in, setup, an accepted invite or a sign-up that joined at once. */
export async function signedIn(token: string): Promise<void> {
  forgetAll();
  writeToken(token);
  setDeviceToken('');
  try {
    set({ phase: 'member', shell: await readShell(), notice: '' });
    startRenewing();
  } catch {
    writeToken('');
    set({ phase: 'welcome', shell: null });
  }
}

/** This browser became a paired device (devices.pair or devices.pair-here). */
export async function paired(token: string): Promise<void> {
  forgetAll();
  writeToken('');
  setDeviceToken(token);
  try {
    set({ phase: 'device', shell: await readShell(), notice: '' });
  } catch {
    setDeviceToken('');
    set({ phase: 'welcome', shell: null, notice: 'device_removed' });
  }
}

/** A person switched in on this device with their PIN. */
export async function switchedIn(session: string): Promise<void> {
  setSessionToken(session);
  forgetAll();
  await refreshShell();
}

/** The person on this device steps away (Switch, auto-lock): the device shows its tiles again. */
export async function switchOut(): Promise<void> {
  if (sessionToken() === '') return;
  try {
    await op('devices.lock', {}, { quiet: true });
  } catch {
    /* locked on screen either way */
  }
  setSessionToken('');
  forgetAll();
  await refreshShell();
}

/** This device stops being one (it forgets its pairing; the token stops working on the server). */
export async function unpair(): Promise<void> {
  try {
    await op('devices.unpair', {}, { quiet: true });
  } catch {
    /* forgotten here either way */
  }
  setDeviceToken('');
  forgetAll();
  set({ phase: 'welcome', shell: null, notice: '' });
}

/** A new session token for the same member (after a password change). */
export function replaceToken(token: string): void {
  writeToken(token);
}

export async function signOut(): Promise<void> {
  try {
    await op('auth.logout', {}, { quiet: true });
  } catch {
    /* signing out never fails on screen */
  }
  writeToken('');
  forgetAll();
  set({ phase: 'welcome', shell: null, notice: '' });
}

/* ----------------------------------------------------------------- reading */

export function useShell(): Shell {
  const s = useSession();
  if (s.shell === null) throw new Error('useShell outside a signed-in screen');
  return s.shell;
}

export type Who = Shell['who'];

export function useWho(): Who {
  return useShell().who;
}

/** The current outlet: its id and what the shell knows of it. */
export function useOutlet(): { id: string; outlet: OutletRef } {
  const sh = useShell();
  const outlet = sh.outlets.find((o) => o.id === sh.outlet) ?? sh.outlets[0];
  if (outlet === undefined) throw new Error('useOutlet: the business has no outlet');
  return { id: outlet.id, outlet };
}

/** The shipped modules (a module is in navigation only when shipped). */
export function useModules(): ReadonlySet<string> {
  const sh = useShell();
  return new Set(sh.modules);
}

/** The person switched in on this device, or null. */
export function useStaff(): StaffWho | null {
  return useShell().who.staff ?? null;
}

export function currentShell(): Shell | null {
  return state.shell;
}

/* ----------------------------------------------------------------- rights */

const RANK: Record<Level, number> = { none: 0, view: 1, edit: 2, full: 3 };

/** The owner role reaches everything. */
export function isOwner(who: Who): boolean {
  if (who.kind === 'member') return who.member?.owner === true || who.member?.role?.code === 'owner';
  return who.staff?.role?.code === 'owner';
}

function levels(who: Who): Partial<Record<Module, Level>> {
  if (who.kind === 'member') return who.member?.levels ?? {};
  return who.staff?.levels ?? {};
}

/** The role of whoever is in reaches `need` in `module`. */
export function can(who: Who, module: Module, need: Level = 'view'): boolean {
  if (isOwner(who)) return true;
  return RANK[levels(who)[module] ?? 'none'] >= RANK[need];
}

/**
 * A permission written as in the catalog ('menu:edit', 'admin', 'owner',
 * 'signed', 'device', alternatives with '|'), checked against who is in.
 * The screen hides what a role cannot use; the server refuses it anyway.
 */
export function allowed(who: Who, perm: string | undefined): boolean {
  if (perm === undefined || perm === '' || perm === 'signed' || perm === 'public') return true;
  return perm.split('|').some((p) => {
    if (p === 'device') return who.kind === 'device';
    if (p === 'member') return who.kind === 'member';
    if (p === 'admin') return can(who, 'admin', 'edit');
    if (p === 'owner') return isOwner(who);
    const [mod, lvl] = p.split(':');
    return can(who, (mod ?? '') as Module, (lvl ?? 'view') as Level);
  });
}

/** `can` for the person in now (a hook). */
export function useCan(module: Module, need: Level = 'view'): boolean {
  return can(useWho(), module, need);
}
