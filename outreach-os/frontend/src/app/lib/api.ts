/**
 * The one door to the server (copied from Venture OS, trimmed: one user, no
 * sign-in, no PIN). Screens call the same operations your AI agent calls
 * through the agent-app CLI (pb/pb_hooks/cat_*.js), so every rule holds for
 * both. The UI never writes collections directly.
 *
 *   const r = await op<PersonDetail>('people.get', { person: id });
 *   const live = useOp<HomePayload>('app.home', {}, ['*']);   // lib/live.ts
 *
 * Names are typed through ops.gen.ts (generated from the catalog).
 *
 * Errors arrive as OpError { status, code, message, data }. A failed call
 * shows its message as a toast unless { quiet: true }.
 *
 * At most six calls are on the wire at once; the rest wait in order (reads
 * first while the line is long). A 429 or a dropped read is tried again
 * twice with jitter. Reads asked for together travel as one app.batch
 * request when the catalog has it.
 */
import { ClientResponseError } from 'pocketbase';
import { getPbClient } from '../../kit/index.ts';
import { OPS } from './ops.gen.ts';
import type { OpName } from './ops.gen.ts';
import { toast } from './toast.ts';

export type { OpName };

export class OpError extends Error {
  readonly status: number;
  readonly code: string;
  readonly data: Record<string, unknown>;
  constructor(status: number, code: string, message: string, data: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

export type Params = Record<string, unknown>;

const BUSY = 'The app is busy for a moment. Try again in a few seconds.';

export function toOpError(err: unknown): OpError {
  if (err instanceof OpError) return err;
  if (err instanceof ClientResponseError) {
    const r = (err.response ?? {}) as { message?: string | undefined; error?: string | undefined; code?: string | undefined; data?: Record<string, unknown> | undefined };
    if (err.status === 0) return new OpError(0, err.isAbort ? 'aborted' : 'network', err.isAbort ? 'Cancelled' : 'Cannot reach the app. Check the connection.');
    return new OpError(err.status, r.code ?? String(err.status), r.message ?? r.error ?? err.message, r.data ?? {});
  }
  const e = err as { message?: string | undefined; name?: string | undefined };
  if (e.name === 'AbortError') return new OpError(0, 'aborted', 'Cancelled');
  return new OpError(0, 'error', e.message ?? 'Something went wrong');
}

function path(name: string): string {
  const i = name.indexOf('.');
  return `/api/ops/${name.slice(0, i)}/${name.slice(i + 1)}`;
}

function clean(params: Params): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null) out[k] = v;
  return out;
}

function query(params: Params): Record<string, string> {
  const q: Record<string, string> = {};
  for (const [k, v] of Object.entries(clean(params))) q[k] = typeof v === 'object' ? JSON.stringify(v) : String(v);
  return q;
}

/** Lists and objects travel as JSON strings. */
function body(params: Params): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(clean(params))) out[k] = typeof v === 'object' ? JSON.stringify(v) : v;
  return out;
}

export interface CallOptions {
  /** The screen shows the error itself: no toast. */
  quiet?: boolean | undefined;
  signal?: AbortSignal | undefined;
}

/* ------------------------------------------------------------- the line */

const IN_FLIGHT = 6;
let inFlight = 0;
const line: { read: boolean; go: () => void }[] = [];

function nextInLine(): void {
  while (inFlight < IN_FLIGHT && line.length > 0) {
    let i = 0;
    if (line.length > IN_FLIGHT) {
      const r = line.findIndex((x) => x.read);
      if (r >= 0) i = r;
    }
    const [item] = line.splice(i, 1);
    item?.go();
  }
}

function turn(read: boolean, signal: AbortSignal | null | undefined): Promise<() => void> {
  return new Promise((resolve, reject) => {
    const go = (): void => {
      inFlight++;
      let back = false;
      resolve(() => {
        if (back) return;
        back = true;
        inFlight--;
        nextInLine();
      });
    };
    if (signal?.aborted === true) {
      reject(new OpError(0, 'aborted', 'Cancelled'));
      return;
    }
    if (inFlight < IN_FLIGHT && line.length === 0) {
      go();
      return;
    }
    const item = { read, go };
    line.push(item);
    signal?.addEventListener(
      'abort',
      () => {
        const i = line.indexOf(item);
        if (i >= 0) {
          line.splice(i, 1);
          reject(new OpError(0, 'aborted', 'Cancelled'));
        }
      },
      { once: true },
    );
  });
}

async function inTurn<T>(read: boolean, signal: AbortSignal | null | undefined, run: () => Promise<T>): Promise<T> {
  const back = await turn(read, signal);
  try {
    return await run();
  } finally {
    back();
  }
}

const TRIES = 3;

function retryable(err: OpError, read: boolean): boolean {
  if (err.status === 429) return true;
  return read && (err.code === 'network' || err.status === 502 || err.status === 503 || err.status === 504);
}

function backoff(n: number): number {
  const base = 250 * 2 ** (n - 1);
  return base + Math.random() * base;
}

function pause(ms: number, signal: AbortSignal | null | undefined): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted === true) {
      reject(new OpError(0, 'aborted', 'Cancelled'));
      return;
    }
    const stop = (): void => {
      clearTimeout(timer);
      reject(new OpError(0, 'aborted', 'Cancelled'));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', stop);
      resolve();
    }, ms);
    signal?.addEventListener('abort', stop, { once: true });
  });
}

function calm(err: OpError): OpError {
  return err.status === 429 ? new OpError(429, 'busy', BUSY, err.data) : err;
}

/* -------------------------------------------------------------- the batch */

const BATCH_MAX = 12;
const GATHER_MS = 8;
const PARAMS_MAX = 1500;
const BATCH_OP = 'app.batch';
const solo = new Set<string>();

interface Waiter {
  resolve: (data: unknown) => void;
  reject: (err: OpError) => void;
  signal: AbortSignal | undefined;
  done: boolean;
}

interface Gathered {
  name: OpName;
  params: Params;
  q: Record<string, string>;
  waiters: Waiter[];
}

interface BatchResult {
  op: string;
  status: number;
  data?: unknown;
  message?: string | undefined;
  code?: string | undefined;
}

let gathering = new Map<string, Gathered>();
let gatherTimer: ReturnType<typeof setTimeout> | null = null;

function spec(name: string): { method: string; effect: string } {
  return (OPS as Record<string, { method: string; effect: string }>)[name] ?? { method: 'POST', effect: 'write' };
}

function batchable(name: OpName, q: Record<string, string>): boolean {
  if (name === BATCH_OP || solo.has(name) || !isOp(BATCH_OP)) return false;
  const s = spec(name);
  if (s.method !== 'GET' || s.effect !== 'read') return false;
  return JSON.stringify(q).length <= PARAMS_MAX;
}

function give(g: Gathered, data: unknown): void {
  let first = true;
  for (const w of g.waiters) {
    if (w.done) continue;
    w.done = true;
    w.resolve(first ? data : structuredClone(data));
    first = false;
  }
}

function failAll(g: Gathered, err: OpError): void {
  for (const w of g.waiters) {
    if (w.done) continue;
    w.done = true;
    w.reject(err);
  }
}

function controllerFor(list: Gathered[]): AbortController {
  const c = new AbortController();
  const all = list.flatMap((g) => g.waiters);
  const check = (): void => {
    if (all.every((w) => w.done)) c.abort();
  };
  for (const w of all) w.signal?.addEventListener('abort', check, { once: true });
  return c;
}

async function sendGathered(list: Gathered[]): Promise<void> {
  const ctl = controllerFor(list);
  const first = list[0];
  if (first === undefined) return;
  if (list.length === 1) {
    try {
      give(first, await inTurn(true, ctl.signal, () => raw<unknown>(first.name, first.params, ctl.signal)));
    } catch (e) {
      failAll(first, toOpError(e));
    }
    return;
  }
  let results: BatchResult[];
  try {
    const calls = JSON.stringify(list.map((g) => ({ op: g.name, params: g.q })));
    const out = await inTurn(true, ctl.signal, () => getPbClient().pb.send<{ results?: BatchResult[] }>(path(BATCH_OP), { method: 'GET', query: { calls }, requestKey: null, signal: ctl.signal }));
    results = out.results ?? [];
  } catch (e) {
    const err = toOpError(e);
    for (const g of list) failAll(g, err);
    return;
  }
  list.forEach((g, i) => {
    const r = results[i];
    if (r === undefined) failAll(g, new OpError(0, 'error', 'Something went wrong'));
    else if (r.status >= 200 && r.status < 300) give(g, r.data);
    else if (r.code === 'not_batchable') {
      solo.add(g.name);
      void sendGathered([g]);
    } else failAll(g, new OpError(r.status, r.code ?? String(r.status), r.message ?? 'Something went wrong', (r.data ?? {}) as Record<string, unknown>));
  });
}

function flushGathered(): void {
  if (gatherTimer !== null) clearTimeout(gatherTimer);
  gatherTimer = null;
  const list = [...gathering.values()].filter((g) => g.waiters.some((w) => !w.done));
  gathering = new Map();
  for (let i = 0; i < list.length; i += BATCH_MAX) void sendGathered(list.slice(i, i + BATCH_MAX));
}

function gathered<T>(name: OpName, params: Params, q: Record<string, string>, signal: AbortSignal | undefined): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (signal?.aborted === true) {
      reject(new OpError(0, 'aborted', 'Cancelled'));
      return;
    }
    const key = name + ' ' + JSON.stringify(q);
    let g = gathering.get(key);
    if (g === undefined) {
      g = { name, params, q, waiters: [] };
      gathering.set(key, g);
    }
    const w: Waiter = { resolve: resolve as (data: unknown) => void, reject, signal, done: false };
    g.waiters.push(w);
    signal?.addEventListener(
      'abort',
      () => {
        if (w.done) return;
        w.done = true;
        reject(new OpError(0, 'aborted', 'Cancelled'));
      },
      { once: true },
    );
    if (gathering.size >= BATCH_MAX) flushGathered();
    else if (gatherTimer === null) gatherTimer = setTimeout(flushGathered, GATHER_MS);
  });
}

async function raw<T>(name: OpName, params: Params, signal: AbortSignal | undefined): Promise<T> {
  const pb = getPbClient().pb;
  const options: Record<string, unknown> = { requestKey: null };
  if (signal !== undefined) options['signal'] = signal;
  if (spec(name).method === 'GET') return pb.send<T>(path(name), { ...options, method: 'GET', query: query(params) });
  return pb.send<T>(path(name), { ...options, method: 'POST', body: body(params) });
}

/** Run one operation. GET operations send their params as a query; others as JSON. */
export async function op<T>(name: OpName, params: Params = {}, opts: CallOptions = {}): Promise<T> {
  const read = spec(name).method === 'GET';
  let tries = 1;
  for (;;) {
    try {
      const q = read ? query(params) : {};
      if (read && batchable(name, q)) return await gathered<T>(name, params, q, opts.signal);
      return await inTurn(read, opts.signal, () => raw<T>(name, params, opts.signal));
    } catch (e0) {
      const err = toOpError(e0);
      if (retryable(err, read) && tries < TRIES) {
        await pause(backoff(tries++), opts.signal);
        continue;
      }
      const out = calm(err);
      if (opts.quiet !== true && out.code !== 'aborted') toast.error(out.message);
      throw out;
    }
  }
}

/** True when `name` is an operation of this app's catalog. */
export function isOp(name: string): name is OpName {
  return Object.prototype.hasOwnProperty.call(OPS, name);
}

/** A multipart call (the CSV import). Files go under their field name; params as form fields. */
export async function opForm<T>(name: OpName, params: Params, files: Record<string, File | File[] | null | undefined>, opts: CallOptions = {}): Promise<T> {
  const fd = new FormData();
  for (const [k, v] of Object.entries(clean(params))) fd.append(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
  for (const [k, v] of Object.entries(files)) {
    if (v === null || v === undefined) continue;
    for (const f of Array.isArray(v) ? v : [v]) fd.append(k, f, f.name);
  }
  const options: Record<string, unknown> = { method: 'POST', body: fd, requestKey: null };
  if (opts.signal !== undefined) options['signal'] = opts.signal;
  for (let n = 1; ; n++) {
    try {
      return await inTurn(false, opts.signal, () => getPbClient().pb.send<T>(path(name), options));
    } catch (e0) {
      const err = toOpError(e0);
      if (retryable(err, false) && n < TRIES) {
        await pause(backoff(n), opts.signal);
        continue;
      }
      const out = calm(err);
      if (opts.quiet !== true && out.code !== 'aborted') toast.error(out.message);
      throw out;
    }
  }
}

/** The message to show for any caught error. */
export function errMessage(err: unknown): string {
  return toOpError(err).message;
}
