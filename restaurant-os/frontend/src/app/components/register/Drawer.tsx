/**
 * The cash drawer of this register: open it with a float counted by
 * denomination, cash in and out, safe drops, no sale, the X report (people
 * who see cash), and the blind close (count the drawer; the expected cash
 * and the difference show only to people who see cash).
 */
import { useEffect, useState } from 'react';
import { ArrowDownToLine, ArrowUpFromLine, FileText, Landmark, Lock, LockOpen, Minus, PackageOpen, Plus } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { Button, Dialog, Empty, Fact, Field, Input, Loading, Money, MoneyInput, Notice, Sheet, SheetHeader, toast } from '../ui.tsx';
import { op } from '../../lib/api.ts';
import { fmtDateTime } from '../../lib/format.ts';
import { useOp } from '../../lib/live.ts';
import { formatMoney } from '../../lib/money.ts';
import { navigate } from '../../lib/router.ts';
import { t } from '../../lib/i18n.ts';
import type { Params } from '../../lib/api.ts';
import type { Denomination, Shift } from './types.ts';

interface Current {
  shift: Shift | null;
  currency: string;
  denominations: Denomination[];
  blind: boolean;
  sees_cash: boolean;
  /** A cashier (role limit drawer_x) reads the X report of this drawer, without the cash while drawers close blind. */
  own_x: boolean;
  last: Shift | null;
}

/** A count by denomination (notes and coins of the currency), or one amount when the currency has no list. */
export function CountGrid({ denominations, currency, count, onCount, amount, onAmount }: { denominations: Denomination[]; currency: string; count: Record<string, number>; onCount: (c: Record<string, number>) => void; amount: number | null; onAmount: (v: number | null) => void }): React.JSX.Element {
  if (denominations.length === 0)
    return (
      <Field label={t('register.amount')}>
        <MoneyInput value={amount} onChange={onAmount} currency={currency} label={t('register.amount')} />
      </Field>
    );
  const total = denominations.reduce((s, d) => s + d.value_minor * (count[String(d.value_minor)] ?? 0), 0);
  const set = (v: number, n: number): void => onCount({ ...count, [String(v)]: Math.max(0, Math.min(99999, n)) });
  return (
    <div className="flex flex-col gap-2">
      <div className="text-[12px] text-[var(--ro-muted)]">{t('register.count_hint')}</div>
      <div className="grid gap-1.5 sm:grid-cols-2">
        {denominations.map((d) => {
          const n = count[String(d.value_minor)] ?? 0;
          return (
            <div key={d.value_minor} className="ro-row flex min-h-11 items-center gap-1.5 rounded-[var(--ro-radius-sm)] border border-[var(--ro-hair)] px-2">
              <span className={cn('ro-mono min-w-0 flex-1 truncate text-[14px]', d.kind === 'coin' && 'text-[var(--ro-ink-2)]')}>{formatMoney(d.value_minor, currency)}</span>
              <Button size="sm" variant="ghost" icon={Minus} aria-label={t('register.less')} onClick={() => set(d.value_minor, n - 1)} />
              <Input value={n === 0 ? '' : String(n)} inputMode="numeric" aria-label={formatMoney(d.value_minor, currency)} onChange={(e) => set(d.value_minor, Number(e.target.value.replace(/\D/g, '') || '0'))} className="ro-mono w-14 text-center" placeholder="0" />
              <Button size="sm" variant="ghost" icon={Plus} aria-label={t('register.more_qty')} onClick={() => set(d.value_minor, n + 1)} />
            </div>
          );
        })}
      </div>
      <div className="flex items-center justify-between border-t border-[var(--ro-hair)] pt-2">
        <span className="ro-label">{t('register.counted_total')}</span>
        <Money minor={total} currency={currency} className="text-[18px]" />
      </div>
    </div>
  );
}

function countParams(denoms: Denomination[], count: Record<string, number>, amount: number | null, key: string): Params {
  if (denoms.length === 0) return { [key + '_minor']: amount ?? 0 };
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(count)) if (v > 0) out[k] = v;
  return { [key]: out };
}

type MoveKind = 'in' | 'out' | 'drop';

export function DrawerSheet({ open, onClose, outletParam }: { open: boolean; onClose: () => void; outletParam: Params }): React.JSX.Element | null {
  const cur = useOp<Current>('shifts.current', outletParam, ['cash_shifts', 'cash_moves', 'payments'], { skip: !open });
  const [count, setCount] = useState<Record<string, number>>({});
  const [amount, setAmount] = useState<number | null>(null);
  const [closing, setClosing] = useState(false);
  const [move, setMove] = useState<MoveKind | null>(null);
  const [moveAmt, setMoveAmt] = useState<number | null>(null);
  const [moveNote, setMoveNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [closed, setClosed] = useState<Shift | null>(null);
  useEffect(() => {
    if (open) {
      setCount({});
      setAmount(null);
      setClosing(false);
      setClosed(null);
    }
  }, [open]);
  if (!open) return null;
  const c = cur.data;
  const currency = c?.currency ?? '';
  const denoms = c?.denominations ?? [];
  const shift = c?.shift ?? null;

  const openDrawer = async (): Promise<void> => {
    setBusy(true);
    try {
      await op('shifts.open', { ...outletParam, ...countParams(denoms, count, amount, 'float') });
      toast.success(t('register.drawer_opened'));
      setCount({});
      cur.reload();
    } catch {
      /* the toast says why */
    } finally {
      setBusy(false);
    }
  };
  const closeDrawer = async (): Promise<void> => {
    if (shift === null) return;
    setBusy(true);
    try {
      const s = await op<Shift>('shifts.close', { shift: shift.id, ...countParams(denoms, count, amount, 'counted') });
      setClosed(s);
      setClosing(false);
      cur.reload();
    } catch {
      /* the toast says why */
    } finally {
      setBusy(false);
    }
  };
  const doMove = async (): Promise<void> => {
    if (shift === null || move === null || moveAmt === null) return;
    setBusy(true);
    try {
      await op('shifts.move', { shift: shift.id, kind: move, amount_minor: moveAmt, ...(moveNote !== '' ? { note: moveNote } : {}) });
      toast.success(t('register.cash_moved'));
      setMove(null);
      setMoveAmt(null);
      setMoveNote('');
      cur.reload();
    } catch {
      /* the toast says why */
    } finally {
      setBusy(false);
    }
  };
  const noSale = async (): Promise<void> => {
    if (shift === null) return;
    try {
      await op('shifts.no-sale', { shift: shift.id });
      toast.success(t('register.drawer_open_no_sale'));
    } catch {
      /* the toast says why */
    }
  };

  return (
    <Sheet open onClose={onClose} label={t('register.drawer')} width={560}>
      <SheetHeader title={t('register.drawer')} onClose={onClose} />
      <div className="ro-scroll min-h-0 flex-1 overflow-y-auto p-4">
        {cur.loading || c === null ? (
          <Loading />
        ) : closed !== null ? (
          <div className="flex flex-col gap-3">
            <Notice tone="good">{t('register.drawer_closed_z', { n: closed.z_number })}</Notice>
            {closed.expected_minor !== undefined && (
              <div className="grid grid-cols-3 gap-2">
                <Fact label={t('register.expected')} mono>
                  <Money minor={closed.expected_minor} currency={currency} />
                </Fact>
                <Fact label={t('register.counted')} mono>
                  <Money minor={closed.counted_minor ?? 0} currency={currency} />
                </Fact>
                <Fact label={t('register.difference')} mono>
                  <Money minor={closed.diff_minor ?? 0} currency={currency} tone="auto" />
                </Fact>
              </div>
            )}
            {c.sees_cash && (
              <Button icon={FileText} onClick={() => navigate(`/print/register/shift/${closed.id}`)}>
                {t('register.print_z')}
              </Button>
            )}
          </div>
        ) : shift === null ? (
          <div className="flex flex-col gap-4">
            <Empty icon={Landmark} title={t('register.drawer_closed')} />
            <span className="ro-label">{t('register.count_float')}</span>
            <CountGrid denominations={denoms} currency={currency} count={count} onCount={setCount} amount={amount} onAmount={setAmount} />
            <Button size="lg" variant="primary" icon={LockOpen} busy={busy} onClick={() => void openDrawer()}>
              {t('register.open_drawer')}
            </Button>
          </div>
        ) : closing ? (
          <div className="flex flex-col gap-4">
            <span className="ro-label">{t('register.count_drawer')}</span>
            <CountGrid denominations={denoms} currency={currency} count={count} onCount={setCount} amount={amount} onAmount={setAmount} />
            <div className="flex justify-end gap-2">
              <Button onClick={() => setClosing(false)}>{t('ui.cancel')}</Button>
              <Button variant="primary" icon={Lock} busy={busy} onClick={() => void closeDrawer()}>
                {t('register.close_drawer')}
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-3">
              <Fact label={t('register.opened')}>{fmtDateTime(shift.opened_at)}</Fact>
              <Fact label={t('register.by')}>{shift.opened_by_name}</Fact>
              <Fact label={t('register.float')} mono>
                <Money minor={shift.float_minor} currency={currency} />
              </Fact>
              {shift.expected_minor !== undefined && c.sees_cash && (
                <Fact label={t('register.expected_now')} mono>
                  <Money minor={shift.report?.expected_minor ?? shift.expected_minor} currency={currency} />
                </Fact>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Button size="lg" icon={ArrowDownToLine} onClick={() => setMove('in')}>
                {t('register.cash_in')}
              </Button>
              <Button size="lg" icon={ArrowUpFromLine} onClick={() => setMove('out')}>
                {t('register.cash_out')}
              </Button>
              <Button size="lg" icon={Landmark} onClick={() => setMove('drop')}>
                {t('register.safe_drop')}
              </Button>
              <Button size="lg" icon={PackageOpen} onClick={() => void noSale()}>
                {t('register.no_sale')}
              </Button>
              {/* Managers read any shift; a cashier (role limit drawer_x) the X report of the drawer they run (blind: without the cash) */}
              {(c.sees_cash || c.own_x) && (
                <Button size="lg" icon={FileText} onClick={() => navigate(c.sees_cash ? `/print/register/shift/${shift.id}` : '/print/register/x')}>
                  {t('register.x_report')}
                </Button>
              )}
              <Button size="lg" variant="primary" icon={Lock} onClick={() => setClosing(true)} className={c.sees_cash || c.own_x ? '' : 'col-span-2'}>
                {t('register.close_drawer')}
              </Button>
            </div>
          </div>
        )}
      </div>
      <Dialog
        open={move !== null}
        onClose={() => setMove(null)}
        title={move === 'in' ? t('register.cash_in') : move === 'out' ? t('register.cash_out') : t('register.safe_drop')}
        width={400}
        footer={
          <>
            <Button onClick={() => setMove(null)}>{t('ui.cancel')}</Button>
            <Button variant="primary" disabled={moveAmt === null || moveAmt <= 0} busy={busy} onClick={() => void doMove()}>
              {t('ui.save')}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <Field label={t('register.amount')}>
            <MoneyInput value={moveAmt} onChange={setMoveAmt} currency={currency} label={t('register.amount')} autoFocus />
          </Field>
          <Field label={t('register.note')} optional>
            <Input value={moveNote} onChange={(e) => setMoveNote(e.target.value)} maxLength={300} aria-label={t('register.note')} />
          </Field>
        </div>
      </Dialog>
    </Sheet>
  );
}
