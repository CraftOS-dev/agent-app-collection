/**
 * The pay screen: the amount this payment covers in big figures (the
 * balance or the next even share, or what was typed on the keypad), tips
 * from the outlet's presets, the outlet's tenders as large buttons (a tap
 * takes the payment), cash handed over (exact and round amounts) beside the
 * keypad, split evenly or by item, the payments taken so far (one can be
 * taken off with a manager), then the receipt: print, email, QR code or
 * none. Everything that takes the payment fits on a 1024 x 768 tablet and a
 * 390 x 844 handheld without scrolling; choosing a split shows only the
 * split until it is made.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Banknote, Check, CreditCard, Mail, Minus, Plus, Printer, QrCode, Receipt, Smartphone, Wallet, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { Button, Checkbox, Dialog, IconButton, Loading, Money, Segmented, Tag, toast } from '../ui.tsx';
import { Keypad, NO_ENTRY, pressEntry } from '../device/Keypad.tsx';
import type { AmountEntry } from '../device/Keypad.tsx';
import { LoyaltyPanel } from '../guests/LoyaltyPanel.tsx';
import { Qr } from '../device/Qr.tsx';
import { op } from '../../lib/api.ts';
import { allocate, cashDue, tipFor } from '../../lib/calc.ts';
import { exponent, formatMoney } from '../../lib/money.ts';
import { navigate } from '../../lib/router.ts';
import { t, tn } from '../../lib/i18n.ts';
import { TextDialog } from './Dialogs.tsx';
import { checkTitle } from './CheckPanel.tsx';
import { setRegisterUi } from './store.ts';
import { useRegister } from './useRegister.tsx';
import type { CheckView, PayAnswer, SaleView, Tender } from './types.ts';

const TENDER_ICON: Record<string, LucideIcon> = { cash: Banknote, card: CreditCard, wallet: Wallet, qr: QrCode, voucher: Receipt, account: Receipt, other: Smartphone };

/** Round amounts a guest is likely to hand over for `due`. */
function quickCash(due: number, currency: string): number[] {
  const e = exponent(currency);
  const base = 10 ** e;
  const steps = (e === 0 ? [100, 500, 1000, 5000, 10000] : [1, 5, 10, 20, 50, 100]).map((x) => (e === 0 ? x : x * base));
  const out: number[] = [];
  for (const s of steps) {
    const v = Math.ceil(due / s) * s;
    if (v > due && !out.includes(v)) out.push(v);
    if (out.length >= 3) break;
  }
  return out;
}

export function receiptUrl(base: string, token: string): string {
  const root = base !== '' ? base.replace(/\/+$/, '') + '/' : window.location.origin + window.location.pathname;
  return `${root}#/register/receipt/${token}`;
}

/** After the check closed: the change, then the receipt the guest wants. */
function Done({ sale, change, onNext }: { sale: SaleView; change: number; onNext: () => void }): React.JSX.Element {
  const r = useRegister();
  const [qr, setQr] = useState(false);
  const [email, setEmail] = useState(false);
  const after = r.st.settings.after_pay;
  useEffect(() => {
    if (after === 'print') navigate(`/print/register/receipt/${sale.id}`, { auto: 1 });
  }, [after, sale.id]);
  return (
    <div className="flex h-full min-h-0 flex-col items-center justify-center gap-6 p-6 text-center">
      <span className="flex size-12 items-center justify-center rounded-full bg-[var(--ro-good-soft)] text-[var(--ro-good)]">
        <Check size={22} aria-hidden />
      </span>
      {change > 0 ? (
        <div>
          <div className="ro-label">{t('register.change_due')}</div>
          <Money minor={change} currency={sale.currency} className="text-[56px] font-light leading-tight" />
        </div>
      ) : (
        <div className="ro-label">{t('register.paid_in_full')}</div>
      )}
      <div className="ro-mono text-[13px] text-[var(--ro-muted)]">{sale.receipt_no}</div>
      <div className="grid w-full max-w-md grid-cols-2 gap-2">
        <Button size="lg" icon={Printer} onClick={() => navigate(`/print/register/receipt/${sale.id}`, { auto: 1 })}>
          {t('register.print_receipt')}
        </Button>
        <Button size="lg" icon={QrCode} onClick={() => setQr(true)}>
          {t('register.qr_receipt')}
        </Button>
        {r.st.can_email && (
          <Button size="lg" icon={Mail} onClick={() => setEmail(true)}>
            {t('register.email_receipt')}
          </Button>
        )}
        <Button size="lg" variant="primary" onClick={onNext} className={r.st.can_email ? '' : 'col-span-2'}>
          {r.ui.mode === 'tables' ? t('register.back_to_floor') : t('register.new_order')}
        </Button>
      </div>
      <Dialog open={qr} onClose={() => setQr(false)} title={t('register.qr_receipt')} width={360} footer={<Button variant="primary" onClick={() => setQr(false)}>{t('ui.done')}</Button>}>
        <div className="flex justify-center py-2">
          <Qr value={receiptUrl(r.st.public_base_url, sale.token)} size={220} label={t('register.qr_receipt')} />
        </div>
      </Dialog>
      <TextDialog
        open={email}
        title={t('register.email_receipt')}
        label={t('register.email')}
        initial={sale.receipt_email}
        ok={t('register.send_email')}
        required
        onClose={() => setEmail(false)}
        onDone={(v) => {
          setEmail(false);
          void op('sales.email', { sale: sale.id, email: v }).then(() => toast.success(t('register.email_sent')));
        }}
      />
    </div>
  );
}

export function PayPanel(): React.JSX.Element {
  const r = useRegister();
  const { st, check, currency } = r;
  const [amount, setAmount] = useState(0);
  const [typed, setTypedState] = useState(false);
  // What is being typed (refs, so keys pressed quickly in a row build on each other).
  const entry = useRef<AmountEntry>(NO_ENTRY);
  const typedRef = useRef(false);
  const setTyped = (v: boolean): void => {
    typedRef.current = v;
    if (!v) entry.current = NO_ENTRY;
    setTypedState(v);
  };
  const [tipPct, setTipPct] = useState<number | null>(null);
  const [tip, setTip] = useState(0);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ sale: SaleView; change: number } | null>(null);
  const [parts, setParts] = useState(2);
  const [itemSplit, setItemSplit] = useState<Set<string>>(new Set());
  const split = r.ui.split;
  const money = check?.money;
  const balance = money?.balance ?? 0;
  const tips = st.outlet.tips;
  const rounding = st.outlet.rounding;
  const evenParts = check?.split.even ?? 0;
  const okPays = (check?.payments ?? []).filter((p) => p.status === 'ok');

  // The amount this payment covers: the balance, or the next even share.
  const share = useMemo(() => {
    if (check === null) return 0;
    if (evenParts > 1) {
      const left = Math.max(1, evenParts - okPays.length);
      return allocate(balance, new Array(left).fill(1) as number[])[0] ?? balance;
    }
    return balance;
  }, [check, evenParts, okPays.length, balance]);

  useEffect(() => {
    if (!typed) setAmount(share);
  }, [share, typed]);

  useEffect(() => {
    if (check !== null && tipPct !== null) setTip(tipFor(check.totals, tipPct, tips.basis ?? 'pre_tax'));
  }, [tipPct, check, tips.basis]);

  // Back from the receipt's print view (or another screen) on a check already paid: its receipt choices again, never "Close the check".
  useEffect(() => {
    if (done !== null || check === null || check.status !== 'paid' || check.sale === '') return;
    let gone = false;
    void op<SaleView>('sales.get', { sale: check.sale }, { quiet: true })
      .then((sale) => {
        if (!gone) setDone({ sale, change: 0 });
      })
      .catch(() => undefined);
    return () => {
      gone = true;
    };
  }, [check, done]);

  if (done !== null)
    return (
      <Done
        sale={done.sale}
        change={done.change}
        onNext={() => {
          setDone(null);
          setRegisterUi({ split: '' });
          r.leave();
        }}
      />
    );
  if (check === null)
    return (
      <div className="flex h-full items-center justify-center p-6">
        <Button icon={ArrowLeft} onClick={() => setRegisterUi({ pane: 'menu' })}>
          {t('register.back_to_check')}
        </Button>
      </div>
    );
  if (check.status === 'paid') return <Loading className="h-full" />;

  const pay = async (tender: Tender, tendered?: number): Promise<void> => {
    if (busy) return;
    setBusy(true);
    const isCash = tender.kind === 'cash';
    const payment = isCash ? { tender: tender.code, tendered_minor: tendered ?? amount, tip_minor: tip } : { tender: tender.code, amount_minor: Math.min(amount, balance), tip_minor: tip };
    try {
      const a = await op<PayAnswer>('checks.pay', { check: check.id, payments: [payment], key: `${check.id}-${check.version}-${okPays.length}`, expected_total: check.totals.total_minor, expected_version: check.version });
      r.setCheck(a.check);
      setTyped(false);
      setTipPct(null);
      setTip(0);
      if (a.closed && a.sale !== null) {
        setDone({ sale: a.sale, change: a.change_minor });
        if ((a.sent ?? []).length > 0) toast.success(tn('register.sent_n', a.sent.length));
        if (r.device) void op('register.focus', { check: check.id, phase: 'done', data: { change_minor: a.change_minor } }, { quiet: true }).catch(() => undefined);
        r.reload();
      } else if (a.change_minor > 0) toast.info(t('register.change_n', { amount: formatMoney(a.change_minor, currency) }));
    } catch {
      r.reload();
    } finally {
      setBusy(false);
    }
  };

  const settleZero = async (): Promise<void> => {
    setBusy(true);
    try {
      const a = await op<PayAnswer>('checks.pay', { check: check.id, expected_version: check.version });
      r.setCheck(a.check);
      if (a.closed && a.sale !== null) setDone({ sale: a.sale, change: 0 });
    } catch {
      r.reload();
    } finally {
      setBusy(false);
    }
  };

  const takeOff = async (payment: string): Promise<void> => {
    const v = await r.write('checks.void-payment', { payment });
    if (v !== null) toast.success(t('register.payment_off'));
  };

  const cash = st.outlet.tenders.find((x) => x.kind === 'cash');
  const cashOwed = cashDue(Math.min(amount, balance), rounding.cash_step_minor ?? 0, rounding.mode ?? 'nearest');
  const settlesInCash = amount >= balance;
  const quick = cash !== undefined ? quickCash(settlesInCash ? cashOwed.rounded : amount, currency) : [];

  const doItemSplit = async (): Promise<void> => {
    if (itemSplit.size === 0) return;
    const v = await r.write('checks.split', { by: 'item', lines: [...itemSplit] });
    if (v !== null) {
      const made = (v as CheckView & { checks?: CheckView[] }).checks?.[0];
      setItemSplit(new Set());
      setRegisterUi({ split: '' });
      if (made !== undefined) {
        r.setCheck(made);
        toast.success(t('register.paying_split', { n: made.number }));
      }
    }
  };

  return (
    <section className="flex h-full min-h-0 flex-col" aria-label={t('register.pay')}>
      <header className="flex min-h-14 shrink-0 items-center gap-2 border-b border-[var(--ro-line)] px-3 py-2">
        <IconButton icon={ArrowLeft} label={t('register.back_to_check')} onClick={() => setRegisterUi({ pane: 'menu', split: '' })} />
        <h2 className="ro-wrap min-w-0 flex-1 text-[15px] font-semibold">
          {t('register.pay')} · {checkTitle(check)}
        </h2>
        {check.training && <Tag tone="warn">{t('register.training')}</Tag>}
        <Segmented
          size="sm"
          label={t('register.split')}
          value={split === '' && evenParts > 1 ? 'even' : split === '' ? 'whole' : split}
          onChange={(v) => {
            if (v === 'whole' && evenParts > 1) void r.write('checks.split', { by: 'even', parts: 1 });
            setRegisterUi({ split: v === 'whole' ? '' : v });
          }}
          options={[
            { value: 'whole', label: t('register.split_whole') },
            { value: 'even', label: t('register.split_even_short') },
            { value: 'item', label: t('register.split_item_short') },
          ]}
        />
      </header>
      <div className="ro-scroll min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-[720px] flex-col gap-3 p-3 sm:p-4">
          {/* What this payment covers: the balance (or the next even share), or the amount typed on the keypad */}
          <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1">
            <div className="min-w-0">
              <div className="ro-label">{typed && amount !== (evenParts > 1 ? share : balance) ? t('register.amount') : evenParts > 1 ? t('register.part_of', { k: Math.min(evenParts, okPays.length + 1), n: evenParts }) : money !== undefined && money.paid > 0 ? t('register.balance') : t('register.total')}</div>
              <Money minor={split === '' ? amount : balance} currency={currency} className="text-[40px] font-light leading-none tracking-tight sm:text-[48px]" />
            </div>
            {(money !== undefined && money.paid > 0) || (typed && amount !== balance) ? (
              <div className="text-end text-[13px] leading-5 text-[var(--ro-ink-2)]">
                {typed && amount !== balance && (
                  <div>
                    {t('register.balance')} <Money minor={balance} currency={currency} />
                  </div>
                )}
                {money !== undefined && money.paid > 0 && (
                  <div>
                    {t('register.paid')} <Money minor={money.paid} currency={currency} />
                  </div>
                )}
              </div>
            ) : null}
          </div>

          {split === 'even' && (
            <div className="flex flex-wrap items-center gap-2 rounded-[var(--ro-radius)] border border-[var(--ro-line)] bg-[var(--ro-raised)] p-2">
              <span className="ro-label flex-1 ps-1">{t('register.split_between')}</span>
              <IconButton icon={Minus} label={t('register.less')} onClick={() => setParts((n) => Math.max(2, n - 1))} />
              <span className="ro-num min-w-8 text-center text-[15px]">{tn('register.payers_n', parts)}</span>
              <IconButton icon={Plus} label={t('register.more_qty')} onClick={() => setParts((n) => Math.min(20, n + 1))} />
              <Button
                variant="primary"
                onClick={() =>
                  void r.write('checks.split', { by: 'even', parts }).then((v) => {
                    if (v !== null) setRegisterUi({ split: '' });
                  })
                }
              >
                {t('register.split_into', { n: parts })}
              </Button>
            </div>
          )}

          {split === 'item' && (
            <div className="flex flex-col rounded-[var(--ro-radius)] border border-[var(--ro-line)] bg-[var(--ro-raised)]">
              <span className="ro-label px-3 pb-1 pt-2">{t('register.pick_items_to_split')}</span>
              <div className="ro-scroll flex max-h-[min(46vh,360px)] flex-col overflow-y-auto px-2">
                {check.lines
                  .filter((l) => l.state !== 'void')
                  .map((l) => (
                    <div key={l.id} className="flex min-h-12 items-center gap-2 px-1">
                      <Checkbox
                        checked={itemSplit.has(l.id)}
                        label={`${l.qty} x ${l.name}`}
                        onChange={(on) => {
                          const next = new Set(itemSplit);
                          if (on) next.add(l.id);
                          else next.delete(l.id);
                          setItemSplit(next);
                        }}
                      />
                      <Money minor={l.totals?.net ?? l.unit_minor * l.qty} currency={currency} className="ms-auto text-[13px]" />
                    </div>
                  ))}
              </div>
              <div className="flex justify-end border-t border-[var(--ro-hair)] p-2">
                <Button variant="primary" disabled={itemSplit.size === 0 || itemSplit.size >= check.lines.filter((l) => l.state !== 'void').length} onClick={() => void doItemSplit()}>
                  {t('register.split_off_pay')}
                </Button>
              </div>
            </div>
          )}

          {split !== '' ? null : balance <= 0 ? (
            <Button size="lg" variant="primary" busy={busy} onClick={() => void settleZero()}>
              {t('register.close_check_zero')}
            </Button>
          ) : (
            <>
              {/* The guest's loyalty: points, tier, a reward redeemed onto this check as a discount */}
              {check.guest !== '' && <LoyaltyPanel<CheckView> guest={check.guest} check={check.id} version={check.version} onRedeemed={(c) => r.setCheck(c)} />}
              {tips.enabled === true && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="ro-label me-1">{t('register.tip')}</span>
                  {[null, ...(tips.presets_pct ?? [])].map((p) => (
                    <button
                      key={String(p)}
                      type="button"
                      aria-pressed={tipPct === p && (p !== null || tip === 0)}
                      onClick={() => {
                        setTipPct(p);
                        if (p === null) setTip(0);
                      }}
                      className={cn('ro-focus ro-tap h-10 rounded-full border px-3 text-[13px] font-medium transition-colors', tipPct === p && (p !== null || tip === 0) ? 'border-[var(--ro-ink)] bg-[var(--ro-ink)] text-[var(--ro-on-ink)]' : 'border-[var(--ro-line)] hover:bg-[var(--ro-hover)]')}
                    >
                      {p === null ? t('register.no_tip') : `${p}%`}
                    </button>
                  ))}
                  {tip > 0 && <Money minor={tip} currency={currency} className="ms-auto text-[14px]" />}
                </div>
              )}
              {/* The tenders: a tap takes the payment */}
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {st.outlet.tenders.filter((tn) => tn.kind !== 'platform').map((tn) => {
                  const Icon = TENDER_ICON[tn.kind] ?? Receipt;
                  return (
                    <button
                      key={tn.code}
                      type="button"
                      disabled={busy || amount <= 0}
                      onClick={() => void pay(tn)}
                      className="ro-focus ro-press flex min-h-14 min-w-0 items-center gap-1.5 rounded-[var(--ro-radius)] border border-[var(--ro-line)] bg-[var(--ro-raised)] px-2 py-1.5 text-start sm:gap-2 sm:px-2.5 transition-colors hover:border-[var(--ro-line-2)] hover:bg-[var(--ro-hover)] disabled:cursor-default disabled:opacity-45"
                    >
                      <Icon size={16} strokeWidth={1.7} aria-hidden className="shrink-0 text-[var(--ro-muted)]" />
                      <span className="ro-wrap min-w-0 text-[13px] font-semibold leading-4 sm:text-[14px]">{tn.name}</span>
                    </button>
                  );
                })}
              </div>
              {/* Cash handed over (exact and round amounts) beside the keypad for a typed amount */}
              <div className="grid grid-cols-[minmax(0,1fr)_172px] items-start gap-3 sm:grid-cols-[minmax(0,1fr)_236px]">
                <div className="flex min-w-0 flex-col gap-1.5">
                  {cash !== undefined && (
                    <>
                      <Button size="lg" disabled={busy} onClick={() => void pay(cash, settlesInCash ? cashOwed.rounded + tip : amount + tip)} className="justify-start" data-cash="exact" aria-label={`${t('register.exact')} · ${formatMoney(settlesInCash ? cashOwed.rounded : amount, currency)}`}>
                        <Banknote size={16} strokeWidth={1.8} aria-hidden className="shrink-0" />
                        <span className="truncate">{formatMoney(settlesInCash ? cashOwed.rounded : amount, currency)}</span>
                      </Button>
                      {quick.map((v) => (
                        <Button key={v} size="lg" disabled={busy} onClick={() => void pay(cash, v)} className="ro-mono justify-start" data-cash="quick">
                          <Banknote size={16} strokeWidth={1.8} aria-hidden className="shrink-0 text-[var(--ro-muted)]" />
                          <span className="truncate">{formatMoney(v, currency)}</span>
                        </Button>
                      ))}
                    </>
                  )}
                </div>
                <Keypad
                  onKey={(k) => {
                    entry.current = pressEntry(typedRef.current ? entry.current : NO_ENTRY, k, exponent(currency));
                    setAmount(entry.current.minor);
                    setTyped(true);
                  }}
                  extra="00"
                  size="md"
                  className="gap-1.5 [&>button]:h-12"
                />
              </div>
            </>
          )}

          {/* Payments taken */}
          {(check.payments ?? []).length > 0 && (
            <div className="flex flex-col gap-1 border-t border-[var(--ro-hair)] pt-3">
              <span className="ro-label">{t('register.payments')}</span>
              {check.payments.map((p) => (
                <div key={p.id} className={cn('flex min-h-10 items-center gap-2 text-[14px]', p.status === 'void' && 'text-[var(--ro-muted)] line-through')}>
                  <span className="min-w-0 flex-1 truncate">{p.tender_name}</span>
                  {p.tip_minor > 0 && (
                    <span className="text-[12px] text-[var(--ro-muted)]">
                      {t('register.tip')} <Money minor={p.tip_minor} currency={currency} />
                    </span>
                  )}
                  {p.change_minor > 0 && (
                    <span className="text-[12px] text-[var(--ro-muted)]">
                      {t('register.change')} <Money minor={p.change_minor} currency={currency} />
                    </span>
                  )}
                  <Money minor={p.amount_minor} currency={currency} />
                  {p.status === 'ok' && <IconButton icon={X} label={t('register.take_payment_off')} onClick={() => void takeOff(p.id)} />}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
