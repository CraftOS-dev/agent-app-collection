/**
 * Home's one read (home.today), shared by every Home widget: one request per
 * outlet however many widgets show it, reloaded when sales, checks, days,
 * tickets or proposals change (at most every 3 s from other people's
 * changes) and once a minute so "now" moves on.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { errMessage, op } from '../../lib/api.ts';
import { useOutlet, useWho } from '../../lib/auth.tsx';
import { listen } from '../../lib/live.ts';
import type { HomeToday } from '../reports/types.ts';

export const HOME_READS = ['sales', 'refunds', 'checks', 'days', 'kitchen_tickets', 'proposals', 'exceptions', 'outlets', 'asks'];

interface State {
  key: string;
  data: HomeToday | null;
  error: string | null;
}

let state: State = { key: '', data: null, error: null };
const subs = new Set<() => void>();
const memory = new Map<string, HomeToday>();
let seq = 0;
let lastRun = 0;
let pending: ReturnType<typeof setTimeout> | null = null;
let off: (() => void) | null = null;
let minute: ReturnType<typeof setInterval> | null = null;

function emit(): void {
  for (const fn of subs) fn();
}

/** The view key: who is reading and which outlet (another person never sees the last one's figures). */
function outletOf(key: string): string {
  return key.slice(key.indexOf('|') + 1);
}

function load(key: string): void {
  const mine = ++seq;
  lastRun = Date.now();
  op<HomeToday>('home.today', { outlet: outletOf(key) }, { quiet: true })
    .then((d) => {
      if (mine !== seq) return;
      memory.set(key, d);
      state = { key, data: d, error: null };
      emit();
    })
    .catch((err: unknown) => {
      if (mine !== seq) return;
      state = { key, data: state.key === key ? state.data : null, error: errMessage(err) };
      emit();
    });
}

function schedule(now: boolean): void {
  if (state.key === '') return;
  if (pending !== null) clearTimeout(pending);
  if (now) {
    pending = null;
    load(state.key);
    return;
  }
  pending = setTimeout(
    () => {
      pending = null;
      load(state.key);
    },
    Math.max(200, lastRun + 3000 - Date.now()),
  );
}

function subscribe(fn: () => void): () => void {
  subs.add(fn);
  if (subs.size === 1) {
    off = listen(HOME_READS, schedule);
    minute = setInterval(() => schedule(false), 60000);
    // Back on Home after a while: read again (the remembered figures show meanwhile).
    if (state.key !== '' && Date.now() - lastRun > 2000) schedule(true);
  }
  return () => {
    subs.delete(fn);
    if (subs.size === 0) {
      off?.();
      off = null;
      if (minute !== null) clearInterval(minute);
      minute = null;
    }
  };
}

function ensure(key: string): void {
  if (state.key === key) return;
  state = { key, data: memory.get(key) ?? null, error: null };
  emit();
  load(key);
}

/** Home's data for the current outlet (null while the first answer loads). */
export function useHome(): { data: HomeToday | null; error: string | null; reload: () => void } {
  const { id } = useOutlet();
  const who = useWho();
  const key = (who.member?.id ?? who.device?.id ?? '') + '|' + id;
  const snap = useSyncExternalStore(subscribe, () => state);
  useEffect(() => ensure(key), [key]);
  const mine = snap.key === key;
  return { data: mine ? snap.data : null, error: mine ? snap.error : null, reload: () => load(key) };
}

/** Ask Home to read again now (after this tab changed something it shows). */
export function reloadHome(): void {
  schedule(true);
}
