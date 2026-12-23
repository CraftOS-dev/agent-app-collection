/**
 * The one door to the server. Screens call the same operations your AI agent
 * calls through the agent-app CLI (pb/pb_hooks/cat_*.js), so every rule
 * (rights, outlets, manager approvals, PIN, audit) holds for both.
 *
 *   const r = await op<Outlet>('outlets.get', { outlet });
 *   await op('checks.void', { check, line });        // a manager approval is asked for you when needed
 *   const live = useOp<Staff[]>('staff.list', { outlet }, ['staff']);
 *
 * Who is calling rides on every request (and on the realtime connection):
 * a member session as the Authorization header, a paired device as
 * X-RO-Device plus X-RO-Session while a person is switched in (lib/device.ts).
 *
 * Errors arrive as OpError { status, code, message, data }. A failed call
 * shows its message as a toast unless { quiet: true } (forms that show the
 * error themselves). A 401 that means the session is gone reaches
 * onSignedOut (lib/auth.tsx decides what that means for a member or a device).
 *
 * Manager approval at the point of action (BUILD_SPEC 3.3.5): an operation
 * that answers 409 needs_approval is shown to the approval host
 * (components/device/Approval.tsx: approvers, their PIN, a reason code), and
 * repeated with approver, approver_pin and reason. A wrong approver PIN
 * (403 approver_pin_wrong) or a locked approver (409 pin_locked) asks again.
 * Module builders get this for free inside op(); nothing to wire.
 *
 * Approval PIN of members: every `confirm` operation (PIN_OPS in ops.gen.ts)
 * asks for the member's six-digit PIN first; { pin: { title, text } } words
 * the dialog. A screen that already holds the PIN passes it as `pin`.
 *
 * At most six calls are on the wire at once; the rest wait in order (reads
 * first while the line is longer than six). A 429 was never processed, so it
 * is tried again after a short pause with jitter (at most 3 tries); reads
 * also after a dropped connection or a 502/503/504.
 */
import { ClientResponseError } from 'pocketbase';
import { getPbClient } from '../../kit/index.ts';
import { deviceHeaders } from './device.ts';
import { OPS, PIN_OPS } from './ops.gen.ts';
import type { OpName } from './ops.gen.ts';
import { t } from './i18n.ts';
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

/* ---------------------------------------------------------------- headers */

let installed = false;
/** Every request of the SDK (operations, realtime, files) carries the device headers too. */
function installHeaders(): void {
  if (installed) return;
  installed = true;
  const pb = getPbClient().pb;
  pb.beforeSend = (url, options) => {
    const extra = deviceHeaders();
    if (Object.keys(extra).length > 0) options.headers = { ...(options.headers as Record<string, string> | undefined), ...extra };
    return { url, options };
  };
}

/** The headers for a plain fetch() (files, exports): the member session or the device. */
export function authHeaders(): Record<string, string> {
  const token = getPbClient().pb.authStore.token;
  return { ...(token !== '' ? { Authorization: token } : {}), ...deviceHeaders() };
}

/* ---------------------------------------------------------------- session */

const signedOut = new Set<(code: string) => void>();
/** Listeners for "the session is gone" (expired, signed out elsewhere, a removed device). */
export function onSignedOut(fn: (code: string) => void): () => void {
  signedOut.add(fn);
  return () => {
    signedOut.delete(fn);
  };
}

/* ------------------------------------------------- member approval PIN */

export interface PinAsk {
  title?: string | undefined;
  text?: string | undefined;
  /** The server said the last PIN was wrong. */
  wrong?: boolean | undefined;
  /** Remaining tries, when the server tells. */
  left?: number | undefined;
}

let pinAsker: ((ask: PinAsk) => Promise<string | null>) | null = null;
/** The PIN dialog host registers itself here (components/ui.tsx PinHost). */
export function setPinAsker(fn: ((ask: PinAsk) => Promise<string | null>) | null): void {
  pinAsker = fn;
}

/** Ask for the member's PIN once (a batch of confirm operations passes it as the `pin` param). Null when cancelled. */
export function askPin(ask: PinAsk = {}): Promise<string | null> {
  if (pinAsker === null) return Promise.resolve(null);
  return pinAsker(ask);
}

function wantsPin(err: OpError): boolean {
  return err.code === 'wrong_pin' || (err.code === 'missing_param' && err.data['param'] === 'pin');
}

const pinNotSet = new Set<() => void>();
/** Listeners for "set your approval PIN first" (the shell offers the way there). */
export function onPinNotSet(fn: () => void): () => void {
  pinNotSet.add(fn);
  return () => {
    pinNotSet.delete(fn);
  };
}

/* ------------------------------------------------- manager approvals */

export interface Approver {
  id: string;
  display_name: string;
  colour?: string | undefined;
}

export interface ReasonCode {
  code: string;
  label: string;
}

/** What the approval host shows: the rule, who may approve, the reason codes. */
export interface ApprovalAsk {
  op: OpName;
  rule: string;
  reasons: ReasonCode[];
  approvers: Approver[];
  /** The last try failed: the approver chosen and the server's words (a wrong PIN, a lockout). */
  failed?: { approver: string; reason: string; message: string; locked_until?: string | undefined } | undefined;
}

export interface ApprovalGrant {
  approver: string;
  approver_pin: string;
  reason: string;
}

let approvalAsker: ((ask: ApprovalAsk) => Promise<ApprovalGrant | null>) | null = null;
let approvalSettled: (() => void) | null = null;
/**
 * The approval host registers itself here (components/device/Approval.tsx
 * ApprovalHost, mounted once in App). `settled` is called once the repeated
 * call has its answer (the host keeps its pad open until then, so a wrong
 * PIN shows in place).
 */
export function setApprovalAsker(fn: ((ask: ApprovalAsk) => Promise<ApprovalGrant | null>) | null, settled: (() => void) | null = null): void {
  approvalAsker = fn;
  approvalSettled = fn === null ? null : settled;
}

function asList<T>(v: unknown): T[] {
  return Array.isArray(v) ? (v as T[]) : [];
}

function approvalAskOf(name: OpName, err: OpError): ApprovalAsk {
  const d = err.data;
  return {
    op: name,
    rule: typeof d['rule'] === 'string' ? d['rule'] : '',
    reasons: asList<ReasonCode | string>(d['reasons']).map((r) => (typeof r === 'string' ? { code: r, label: r } : r)),
    approvers: asList<Approver>(d['approvers']),
  };
}

/* ------------------------------------------------------------------ calls */

function toOpError(err: unknown): OpError {
  if (err instanceof OpError) return err;
  if (err instanceof ClientResponseError) {
    const r = (err.response ?? {}) as { message?: string | undefined; error?: string | undefined; code?: string | undefined; data?: Record<string, unknown> | undefined };
    if (err.status === 0) return new OpError(0, err.isAbort ? 'aborted' : 'network', err.isAbort ? t('app.cancelled') : t('app.unreachable'));
    return new OpError(err.status, r.code ?? String(err.status), r.message ?? r.error ?? err.message, r.data ?? {});
  }
  const e = err as { message?: string | undefined; name?: string | undefined };
  if (e.name === 'AbortError') return new OpError(0, 'aborted', t('app.cancelled'));
  return new OpError(0, 'error', e.message ?? t('app.failed'));
}

function path(name: OpName): string {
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

/** Lists and objects travel as JSON strings (BUILD_SPEC 3.1). */
function body(params: Params): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(clean(params))) out[k] = typeof v === 'object' ? JSON.stringify(v) : v;
  return out;
}

export interface CallOptions {
  /** The screen shows the error itself: no toast. */
  quiet?: boolean | undefined;
  signal?: AbortSignal | undefined;
  /** Ask for the member's approval PIN first (every `confirm` op). */
  pin?: PinAsk | true | undefined;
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
      reject(new OpError(0, 'aborted', t('app.cancelled')));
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
          reject(new OpError(0, 'aborted', t('app.cancelled')));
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

/* ------------------------------------------------------------- busy server */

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
      reject(new OpError(0, 'aborted', t('app.cancelled')));
      return;
    }
    const stop = (): void => {
      clearTimeout(timer);
      reject(new OpError(0, 'aborted', t('app.cancelled')));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', stop);
      resolve();
    }, ms);
    signal?.addEventListener('abort', stop, { once: true });
  });
}

function calm(err: OpError): OpError {
  return err.status === 429 ? new OpError(429, 'busy', t('app.busy'), err.data) : err;
}

/** fetch() for protected files with the same busy-server tries, carrying the session or the device. */
export async function fetchRetry(url: string, init: RequestInit = {}): Promise<Response> {
  const read = (init.method ?? 'GET') === 'GET';
  const withAuth: RequestInit = { ...init, headers: { ...authHeaders(), ...(init.headers as Record<string, string> | undefined) } };
  for (let n = 1; ; n++) {
    let res: Response;
    try {
      res = await inTurn(read, init.signal, () => fetch(url, withAuth));
    } catch (e) {
      if ((e as { code?: string }).code === 'aborted') throw e;
      if (!read || n >= TRIES || (e as { name?: string }).name === 'AbortError') throw e;
      await pause(backoff(n), init.signal);
      continue;
    }
    const again = res.status === 429 || (read && (res.status === 502 || res.status === 503 || res.status === 504));
    if (!again || n >= TRIES) return res;
    await pause(backoff(n), init.signal);
  }
}

async function raw<T>(name: OpName, params: Params, signal: AbortSignal | undefined): Promise<T> {
  installHeaders();
  const pb = getPbClient().pb;
  const options: Record<string, unknown> = { requestKey: null };
  if (signal !== undefined) options['signal'] = signal;
  if (OPS[name].method === 'GET') return pb.send<T>(path(name), { ...options, method: 'GET', query: query(params) });
  return pb.send<T>(path(name), { ...options, method: 'POST', body: body(params) });
}

function fail(err: OpError, opts: CallOptions): OpError {
  const out = calm(err);
  if (out.code === 'pin_not_set') for (const fn of pinNotSet) fn();
  if (out.status === 401) for (const fn of signedOut) fn(out.code);
  if (opts.quiet !== true && out.code !== 'aborted') toast.error(out.message);
  return out;
}

/** Run one operation. GET operations send their params as a query; others as JSON. */
export async function op<T>(name: OpName, params: Params = {}, opts: CallOptions = {}): Promise<T> {
  const needsPin = PIN_OPS.has(name) && params['pin'] === undefined;
  const read = OPS[name].method === 'GET';
  let words: PinAsk = opts.pin !== undefined && opts.pin !== true ? opts.pin : {};
  let askNow = opts.pin !== undefined || needsPin;
  let pin: string | undefined;
  let approval: ApprovalAsk | null = null;
  let grant: ApprovalGrant | null = null;
  let askApproval = false;
  let tries = 0;
  let busyTries = 1;
  for (;;) {
    if (askNow) {
      if (pinAsker === null) throw new OpError(0, 'pin_unavailable', t('pin.unavailable'));
      const got = await pinAsker(words);
      if (got === null) throw new OpError(0, 'aborted', t('app.cancelled'));
      pin = got;
      askNow = false;
    }
    if (askApproval && approval !== null) {
      if (approvalAsker === null) throw fail(new OpError(409, 'needs_approval', t('approve.unavailable')), opts);
      grant = await approvalAsker(approval);
      if (grant === null) throw new OpError(0, 'aborted', t('app.cancelled'));
      askApproval = false;
    }
    const send: Params = { ...params, ...(pin !== undefined ? { pin } : {}), ...(grant !== null ? { approver: grant.approver, approver_pin: grant.approver_pin, reason: grant.reason } : {}) };
    try {
      const answer = await inTurn(read, opts.signal, () => raw<T>(name, send, opts.signal));
      if (grant !== null) approvalSettled?.();
      return answer;
    } catch (e0) {
      const err = toOpError(e0);
      if (++tries > 10) {
        if (grant !== null) approvalSettled?.();
        throw fail(err, opts);
      }
      if (wantsPin(err) && pinAsker !== null) {
        const left = typeof err.data['left'] === 'number' ? (err.data['left'] as number) : undefined;
        words = { ...words, wrong: err.code === 'wrong_pin', left };
        askNow = true;
        continue;
      }
      if (err.code === 'needs_approval' && approvalAsker !== null) {
        // Asked again after an approval was given: that approver may not approve this much; say so in place.
        const tried = grant as ApprovalGrant | null;
        approval = tried !== null ? { ...approvalAskOf(name, err), failed: { approver: '', reason: tried.reason, message: err.message } } : approvalAskOf(name, err);
        grant = null;
        askApproval = true;
        continue;
      }
      const used = grant as ApprovalGrant | null;
      const asked = approval as ApprovalAsk | null;
      if (used !== null && asked !== null && (err.code === 'approver_pin_wrong' || err.code === 'pin_locked' || err.code === 'self_approval')) {
        const until = typeof err.data['until'] === 'string' ? (err.data['until'] as string) : undefined;
        approval = { ...asked, failed: { approver: used.approver, reason: used.reason, message: err.message, locked_until: err.code === 'pin_locked' ? until : undefined } };
        grant = null;
        askApproval = true;
        continue;
      }
      if (retryable(err, read) && busyTries < TRIES) {
        await pause(backoff(busyTries++), opts.signal);
        continue;
      }
      if (grant !== null) approvalSettled?.();
      throw fail(err, opts);
    }
  }
}

/** A multipart call (uploads). Files go under their field name; params as form fields. */
export async function opForm<T>(name: OpName, params: Params, files: Record<string, File | File[] | null | undefined>, opts: CallOptions = {}): Promise<T> {
  installHeaders();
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
      throw fail(err, opts);
    }
  }
}

/** A protected file (an export, a document) fetched with the session and saved or opened. */
export async function download(name: OpName, params: Params, mode: 'save' | 'open', fallbackName = 'download'): Promise<void> {
  const pb = getPbClient().pb;
  const url = new URL(pb.buildURL(path(name)));
  for (const [k, v] of Object.entries(query(params))) url.searchParams.set(k, v);
  const res = await fetchRetry(url.toString());
  if (!res.ok) {
    let msg = res.status === 429 ? t('app.busy') : t('app.file_failed');
    try {
      const j = (await res.json()) as { message?: string | undefined };
      msg = j.message ?? msg;
    } catch {
      /* not JSON */
    }
    toast.error(msg);
    throw new OpError(res.status, 'download_failed', msg);
  }
  const blob = await res.blob();
  const cd = res.headers.get('Content-Disposition') ?? '';
  const m = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(cd);
  const file = m?.[1] !== undefined ? decodeURIComponent(m[1]) : fallbackName;
  const link = URL.createObjectURL(blob);
  if (mode === 'open') {
    window.open(link, '_blank', 'noopener');
    setTimeout(() => URL.revokeObjectURL(link), 60000);
    return;
  }
  saveBlob(blob, file);
  setTimeout(() => URL.revokeObjectURL(link), 10000);
}

export function saveBlob(blob: Blob, fileName: string): void {
  const link = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = link;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(link), 10000);
}

/** Save text (a CSV an operation returned) as a file. */
export function saveText(text: string, fileName: string, mime = 'text/csv'): void {
  saveBlob(new Blob([text], { type: `${mime};charset=utf-8` }), fileName);
}

/** Copy text; true when it worked (clipboard access can be refused inside frames). */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    ta.remove();
    return ok;
  }
}

/** The message to show for any caught error. */
export function errMessage(err: unknown): string {
  return toOpError(err).message;
}

/** The machine code of a caught error. */
export function errCode(err: unknown): string {
  return toOpError(err).code;
}

export { toOpError };
