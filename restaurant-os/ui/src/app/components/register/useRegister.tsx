/**
 * The register's controller: one read of everything the screen needs
 * (register.state), the open checks, the check on screen, and the writes.
 *
 * Fast on a busy shift: a tapped item shows on the check at once (a pending
 * line priced with the same engine as the server, lib/calc.ts) and taps that
 * follow quickly go to the server together in one checks.add-lines (or
 * checks.open for a new order). Every write sends the check's version; when
 * another screen changed the check first the server answers `stale` and the
 * check is read again (pending lines are sent again once).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { op, errCode, errMessage, toOpError } from '../../lib/api.ts';
import { toast } from '../../lib/toast.ts';
import type { OpName, Params } from '../../lib/api.ts';
import { compute, serviceApplies, taxMode } from '../../lib/calc.ts';
import type { CalcDiscount, CalcInput, Totals } from '../../lib/calc.ts';
import { useOp, useOnChange } from '../../lib/live.ts';
import { getRegisterUi, setRegisterUi, useRegisterUi } from './store.ts';
import type { RegisterUi } from './store.ts';
import type { CheckLine, CheckSummary, CheckView, LineDiscount, MenuItem, RegisterState } from './types.ts';

export interface PendingMod {
  group: string;
  option: string;
  name: string;
  delta_minor: number;
}

export interface Pending {
  key: string;
  item: string;
  name: string;
  qty: number;
  unit_minor: number;
  tax_class: string;
  mods: PendingMod[];
  seat: number;
  course: string;
  note: string;
}

export interface RegisterCtx {
  st: RegisterState;
  open: CheckSummary[];
  check: CheckView | null;
  pending: Pending[];
  totals: Totals;
  ui: RegisterUi;
  currency: string;
  outletParam: Params;
  busy: boolean;
  selected: string;
  select: (id: string) => void;
  device: boolean;
  newOrder: () => void;
  openCheck: (id: string) => Promise<CheckView | null>;
  startCheck: (params: Params) => Promise<CheckView | null>;
  addItem: (item: MenuItem, mods: PendingMod[], qty?: number) => void;
  write: (name: OpName, params: Params) => Promise<CheckView | null>;
  /** Resolves once every tapped item is on the server (nothing pending, nothing in flight). */
  settle: () => Promise<void>;
  setCheck: (v: CheckView | null) => void;
  leave: () => void;
  reload: () => void;
}

const Ctx = createContext<RegisterCtx | null>(null);

export function useRegister(): RegisterCtx {
  const c = useContext(Ctx);
  if (c === null) throw new Error('useRegister outside RegisterProvider');
  return c;
}

let seq = 0;

/** The price of a menu item at the check's consumption mode. */
export function priceOf(item: MenuItem, mode: string): number {
  const p = item.prices ?? {};
  const level = mode === 'takeaway' ? 'takeaway' : mode === 'delivery' ? 'delivery' : mode === 'online' ? 'online' : 'default';
  // The grid is read for eating in: its price_minor holds any price window open now (happy hour).
  const v = level === 'default' ? (item.price_minor ?? p['default'] ?? 0) : (p[level] ?? p['default'] ?? item.price_minor ?? 0);
  return typeof v === 'number' ? v : 0;
}

function calcDiscount(d: LineDiscount | null | undefined): CalcDiscount | null {
  if (d === null || d === undefined) return null;
  if (d.kind === 'pct') return { kind: 'pct', bp: d.bp ?? 0 };
  return { kind: 'amount', minor: d.minor ?? 0 };
}

/** Totals of a check with lines not yet on the server, by the same engine the server uses. */
export function draftTotals(st: RegisterState, check: CheckView | null, pending: Pending[], mode: string): Totals {
  const lines = (check?.lines ?? [])
    .filter((l: CheckLine) => l.state !== 'void')
    .map((l) => ({ key: l.id, qty: l.qty, unit_minor: l.unit_minor, tax_class: l.tax_class, discount: calcDiscount(l.discount), comp: l.comp }))
    .concat(pending.map((p) => ({ key: p.key, qty: p.qty, unit_minor: p.unit_minor, tax_class: p.tax_class, discount: null, comp: false })));
  const sc = st.outlet.service_charge;
  const applies = serviceApplies({ rate_bp: sc.rate_bp ?? 0, applies: sc.applies ?? 'never', party_min: sc.party_min ?? 0, taxable: sc.taxable ?? null, label: sc.label ?? '' }, mode, check?.covers ?? 0, check?.service_charge ?? null);
  const input: CalcInput = {
    tax_mode: st.outlet.tax_mode,
    rates: st.rates[taxMode(mode)],
    lines,
    discounts: (check?.discounts ?? []).map((d) => calcDiscount(d)).filter((d): d is CalcDiscount => d !== null),
    service: applies ? { rate_bp: sc.rate_bp ?? 0, taxable: sc.taxable === true, tax_class: st.service_class, label: sc.label ?? '' } : null,
  };
  return compute(input);
}

export function RegisterProvider({ st, outlet, device, children, reloadState }: { st: RegisterState; outlet: string; device: boolean; children: ReactNode; reloadState: () => void }): React.JSX.Element {
  const ui = useRegisterUi();
  const outletParam = useMemo<Params>(() => (device ? {} : { outlet }), [device, outlet]);
  const openList = useOp<{ checks: CheckSummary[] }>('checks.list', { ...outletParam, status: 'open' }, ['checks'], { minGap: 800, keep: true });
  const [check, setCheckState] = useState<CheckView | null>(null);
  const [pending, setPending] = useState<Pending[]>([]);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState('');
  const checkRef = useRef<CheckView | null>(null);
  const pendingRef = useRef<Pending[]>([]);
  const flushing = useRef(false);
  const again = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const writing = useRef(0);

  const setCheck = useCallback((v: CheckView | null) => {
    checkRef.current = v;
    setCheckState(v);
    if (v !== null && v.id !== getRegisterUi().check) setRegisterUi({ check: v.id });
  }, []);

  // The check on screen: read when it changes, and again when anyone changes checks.
  const load = useCallback(async (id: string): Promise<CheckView | null> => {
    if (id === '') {
      checkRef.current = null;
      setCheckState(null);
      return null;
    }
    try {
      const v = await op<CheckView>('checks.get', { check: id }, { quiet: true });
      if (getRegisterUi().check !== id) return v;
      setCheck(v);
      return v;
    } catch {
      setRegisterUi({ check: '' });
      checkRef.current = null;
      setCheckState(null);
      return null;
    }
  }, [setCheck]);

  useEffect(() => {
    if (ui.check !== (checkRef.current?.id ?? '')) void load(ui.check);
  }, [ui.check, load]);

  useOnChange(['checks', 'check_lines', 'payments'], () => {
    const id = getRegisterUi().check;
    if (id !== '' && writing.current === 0 && !flushing.current) void load(id);
  });

  const write = useCallback(async (name: OpName, params: Params): Promise<CheckView | null> => {
    const c = checkRef.current;
    writing.current++;
    setBusy(true);
    try {
      const v = await op<CheckView>(name, c !== null ? { check: c.id, expected_version: c.version, ...params } : params);
      if (v && typeof v === 'object' && 'lines' in v && v.id === (checkRef.current?.id ?? v.id)) setCheck(v);
      return v;
    } catch (e) {
      if (errCode(e) === 'stale' && c !== null) await load(c.id);
      return null;
    } finally {
      writing.current--;
      setBusy(false);
    }
  }, [load, setCheck]);

  const flush = useCallback(async (): Promise<void> => {
    if (flushing.current) {
      again.current = true;
      return;
    }
    const batch = pendingRef.current;
    if (batch.length === 0) return;
    flushing.current = true;
    const keys = new Set(batch.map((b) => b.key));
    const lines = batch.map((b) => ({ item: b.item, qty: b.qty, mods: b.mods.map((m) => ({ group: m.group, option: m.option })), seat: b.seat, ...(b.course !== '' ? { course: b.course } : {}), ...(b.note !== '' ? { note: b.note } : {}) }));
    const drop = (): void => {
      pendingRef.current = pendingRef.current.filter((p) => !keys.has(p.key));
      setPending(pendingRef.current);
    };
    try {
      const c = checkRef.current;
      let v: CheckView;
      if (c === null) {
        const u = getRegisterUi();
        const mode = u.mode === 'tabs' ? 'tab' : u.away ? 'takeaway' : 'counter';
        v = await op<CheckView>('checks.open', { ...outletParam, mode, lines });
      } else {
        try {
          v = await op<CheckView>('checks.add-lines', { check: c.id, lines, expected_version: c.version }, { quiet: true });
        } catch (e) {
          if (errCode(e) !== 'stale') throw e;
          const fresh = await op<CheckView>('checks.get', { check: c.id });
          v = await op<CheckView>('checks.add-lines', { check: c.id, lines, expected_version: fresh.version });
        }
      }
      drop();
      setCheck(v);
    } catch {
      drop();
      const id = checkRef.current?.id ?? '';
      if (id !== '') void load(id);
    } finally {
      flushing.current = false;
      if (again.current || pendingRef.current.length > 0) {
        again.current = false;
        void flush();
      }
    }
  }, [outletParam, load, setCheck]);

  // Send and Pay act on the check as the server has it: first every tapped item goes out (a few
  // seconds at most), so a quick Send never meets an older version of the check.
  const settle = useCallback(async (): Promise<void> => {
    for (let i = 0; i < 100 && (pendingRef.current.length > 0 || flushing.current); i++) {
      if (timer.current !== null && !flushing.current) {
        clearTimeout(timer.current);
        timer.current = null;
        void flush();
      }
      await new Promise((res) => setTimeout(res, 50));
    }
  }, [flush]);

  const addItem = useCallback((item: MenuItem, mods: PendingMod[], qty = 1) => {
    const u = getRegisterUi();
    const c = checkRef.current;
    const mode = c?.mode ?? (u.mode === 'tabs' ? 'tab' : u.away ? 'takeaway' : 'counter');
    const unit = priceOf(item, mode) + mods.reduce((s, m) => s + m.delta_minor, 0);
    const seat = c !== null && c.table !== '' ? u.seat : 0;
    const sig = (x: { item: string; seat: number; course: string; mods: PendingMod[] }): string => [x.item, x.seat, x.course, x.mods.map((m) => m.option).join(',')].join('|');
    const last = pendingRef.current[pendingRef.current.length - 1];
    if (last !== undefined && last.note === '' && sig(last) === sig({ item: item.id, seat, course: u.course, mods })) {
      // The same item tapped again before it went out: one line, one more.
      pendingRef.current = [...pendingRef.current.slice(0, -1), { ...last, qty: last.qty + qty }];
    } else {
      const p: Pending = { key: 'p' + ++seq, item: item.id, name: item.name, qty, unit_minor: unit, tax_class: item.tax_class ?? '', mods, seat, course: u.course, note: '' };
      pendingRef.current = [...pendingRef.current, p];
    }
    setPending(pendingRef.current);
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 160);
  }, [flush]);

  const openCheck = useCallback(async (id: string): Promise<CheckView | null> => {
    setSelected('');
    setRegisterUi({ check: id, pane: 'menu', seat: 1, course: '' });
    return load(id);
  }, [load]);

  const startCheck = useCallback(async (params: Params): Promise<CheckView | null> => {
    setBusy(true);
    try {
      const v = await op<CheckView>('checks.open', { ...outletParam, ...params }, { quiet: true });
      setSelected('');
      setRegisterUi({ check: v.id, pane: 'menu', seat: 1, course: '' });
      setCheck(v);
      return v;
    } catch (e) {
      // Someone sat the table a moment ago on another screen: open their check.
      const busy = errCode(e) === 'table_busy' ? toOpError(e).data['check'] : undefined;
      if (typeof busy === 'string' && busy !== '') {
        setSelected('');
        setRegisterUi({ check: busy, pane: 'menu', seat: 1, course: '' });
        return load(busy);
      }
      if (errCode(e) !== 'aborted') toast.error(errMessage(e));
      return null;
    } finally {
      setBusy(false);
    }
  }, [outletParam, setCheck, load]);

  const leave = useCallback(() => {
    pendingRef.current = [];
    setPending([]);
    setSelected('');
    checkRef.current = null;
    setCheckState(null);
    const u = getRegisterUi();
    setRegisterUi({ check: '', pane: u.mode === 'tables' ? 'floor' : 'menu', seat: 1, course: '' });
  }, []);

  const newOrder = useCallback(() => {
    leave();
    setRegisterUi({ pane: 'menu' });
  }, [leave]);

  const mode = check?.mode ?? (ui.mode === 'tabs' ? 'tab' : ui.away ? 'takeaway' : 'counter');
  const totals = useMemo(() => (pending.length === 0 && check !== null ? check.totals : draftTotals(st, check, pending, mode)), [st, check, pending, mode]);

  // The customer display follows this register: tell it what is on screen.
  const focusKey = device ? `${check?.id ?? ''}|${ui.pane}|${check?.version ?? 0}|${check?.status ?? ''}` : '';
  useEffect(() => {
    if (!device || (st.me.device_kind !== 'register' && st.me.device_kind !== 'handheld')) return;
    const t0 = setTimeout(() => {
      const c = checkRef.current;
      if (c !== null && c.status === 'paid') return;
      const phase = c === null ? 'idle' : getRegisterUi().pane === 'pay' ? 'pay' : 'order';
      void op('register.focus', { check: c?.id ?? '', phase }, { quiet: true }).catch(() => undefined);
    }, 250);
    return () => clearTimeout(t0);
  }, [focusKey, device, st.me.device_kind]);

  const value: RegisterCtx = {
    st,
    open: openList.data?.checks ?? st.checks,
    check,
    pending,
    totals,
    ui,
    currency: st.outlet.currency,
    outletParam,
    busy,
    selected,
    select: setSelected,
    device,
    newOrder,
    openCheck,
    startCheck,
    addItem,
    write,
    settle,
    setCheck,
    leave,
    reload: () => {
      reloadState();
      openList.reload();
      if (checkRef.current !== null) void load(checkRef.current.id);
    },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
