/**
 * QR at the table (#/p/t/<token>), the hybrid model: the table's menu,
 * items added to the table's check (the kitchen gets them at once or when
 * the server confirms, as the restaurant chose), the bill so far with the
 * service charge and tax shown, and two buttons: call the server, ask for
 * the bill. The server owns the check and takes the payment.
 */
import { useEffect, useState } from 'react';
import { ConciergeBell, Receipt, Send } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { Button, Field, Input, Loading, Notice, Segmented } from '../../components/ui.tsx';
import { op } from '../../lib/api.ts';
import { pubError } from '../../lib/publicText.ts';
import type { PageProps } from '../../lib/contract.ts';
import { t } from '../../lib/i18n.ts';
import { useOp } from '../../lib/live.ts';
import { BottomSheet, CartBar, FeeFacts, ItemSheet, MenuList, Missing, PubFrame, linePrice, modNames, money, useOutletFormat } from './PublicParts.tsx';
import type { CartLine, PubItem, PubMenu, PubOutlet } from './PublicParts.tsx';

interface TablePage {
  outlet: PubOutlet;
  table: string;
  on: boolean;
  open?: boolean;
  reason?: string;
  can_start?: boolean;
  sends_now?: boolean;
  menu?: PubMenu;
  check: {
    number: number;
    lines: { name: string; qty: number; mods: string[]; unit_minor: number; state: string; guest: boolean }[];
    totals: { items_minor: number; service_minor: number; service_label: string; tax_minor: number; tax_added_minor: number; total_minor: number; paid_minor: number; balance_minor: number };
  } | null;
  calls: string[];
}

function lineState(s: string): { word: string; tone: string } {
  if (s === 'held') return { word: t('ch.pub.line.waiting'), tone: 'text-[var(--ro-warn)]' };
  if (s === 'fired') return { word: t('ch.pub.line.kitchen'), tone: 'text-[var(--ro-ink-2)]' };
  if (s === 'ready') return { word: t('ch.pub.line.ready'), tone: 'text-[var(--ro-good)]' };
  return { word: t('ch.pub.line.served'), tone: 'text-[var(--ro-muted)]' };
}

function Bill({ p }: { p: TablePage }): React.JSX.Element {
  const c = p.check;
  const cur = p.outlet.currency;
  if (c === null) return <p className="py-8 text-center text-[14px] text-[var(--ro-muted)]">{t('ch.pub.bill_empty')}</p>;
  return (
    <section className="flex flex-col gap-3">
      <ul className="flex flex-col divide-y divide-[var(--ro-hair)] rounded-[var(--ro-radius)] border border-[var(--ro-line)] text-[14px]">
        {c.lines.map((l, i) => {
          const st = lineState(l.state);
          return (
            <li key={i} className="flex min-w-0 items-start gap-2 px-3 py-2">
              <span className="ro-mono w-7 shrink-0 text-[var(--ro-ink-2)]">{l.qty}x</span>
              <span className="min-w-0 flex-1">
                <span className="block">{l.name}</span>
                {l.mods.length > 0 && <span className="ro-wrap block text-[12px] text-[var(--ro-muted)]">{l.mods.join(', ')}</span>}
                <span className={cn('block text-[12px]', st.tone)}>{st.word}</span>
              </span>
              <span className="ro-mono shrink-0 text-[13px]">{money(l.unit_minor * l.qty, cur)}</span>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-col gap-1.5 rounded-[var(--ro-radius)] border border-[var(--ro-line)] p-3 text-[14px]">
        <div className="flex justify-between">
          <span>{t('ch.pub.items')}</span>
          <span className="ro-mono">{money(c.totals.items_minor, cur)}</span>
        </div>
        {c.totals.service_minor > 0 && (
          <div className="flex justify-between">
            <span>{c.totals.service_label !== '' ? c.totals.service_label : t('ch.pub.service')}</span>
            <span className="ro-mono">{money(c.totals.service_minor, cur)}</span>
          </div>
        )}
        {c.totals.tax_minor > 0 && (
          <div className="flex justify-between text-[13px] text-[var(--ro-ink-2)]">
            <span>{c.totals.tax_added_minor > 0 ? t('ch.pub.tax') : t('ch.pub.tax_in')}</span>
            <span className="ro-mono">{money(c.totals.tax_minor, cur)}</span>
          </div>
        )}
        <div className="mt-1 flex justify-between border-t border-[var(--ro-hair)] pt-2 text-[16px] font-semibold">
          <span>{t('ch.pub.total')}</span>
          <span className="ro-mono">{money(c.totals.total_minor, cur)}</span>
        </div>
        {c.totals.paid_minor > 0 && (
          <div className="flex justify-between text-[13px]">
            <span>{t('ch.pub.left_to_pay')}</span>
            <span className="ro-mono">{money(c.totals.balance_minor, cur)}</span>
          </div>
        )}
      </div>
    </section>
  );
}

export function PublicTablePage({ params }: PageProps): React.JSX.Element {
  const token = params['token'] ?? '';
  const live = useOp<TablePage>('table.page', { token }, ['checks', 'check_lines', 'qr_calls', 'channels', 'eighty_six', 'table_qr'], { minGap: 2500, keep: true });
  const p = live.data;
  useOutletFormat(p?.outlet);
  const [view, setView] = useState<'menu' | 'bill'>('menu');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [item, setItem] = useState<PubItem | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [sent, setSent] = useState('');
  const [calling, setCalling] = useState('');
  useEffect(() => {
    const timer = window.setInterval(live.reload, 30000);
    return () => window.clearInterval(timer);
  }, [live.reload]);
  if (p === null) return live.error !== null ? <Missing title={t('ch.pub.no_table')} /> : <Loading className="min-h-[100dvh]" />;
  const cur = p.outlet.currency;
  const call = (kind: 'server' | 'bill'): void => {
    setCalling(kind);
    void op('table.call', { token, kind }, { quiet: true })
      .then(live.reload)
      .catch((e: unknown) => setErr(pubError(e, 'table')))
      .finally(() => setCalling(''));
  };
  const called = (kind: string): boolean => p.calls.includes(kind);
  const actions = (
    <div className="grid grid-cols-2 gap-2">
      <Button size="lg" icon={ConciergeBell} busy={calling === 'server'} disabled={called('server')} onClick={() => call('server')}>
        {called('server') ? t('ch.pub.server_called') : t('ch.pub.call_server')}
      </Button>
      <Button size="lg" icon={Receipt} busy={calling === 'bill'} disabled={called('bill')} onClick={() => call('bill')}>
        {called('bill') ? t('ch.pub.bill_asked') : t('ch.pub.ask_bill')}
      </Button>
    </div>
  );
  if (!p.on || p.menu === undefined) {
    return (
      <PubFrame outlet={p.outlet} aside={<span className="ro-mono shrink-0 text-[15px] font-semibold">{p.table}</span>}>
        {actions}
        <Bill p={p} />
      </PubFrame>
    );
  }
  const menu = p.menu;
  const total = cart.reduce((s, l) => s + linePrice(l, menu), 0);
  const count = cart.reduce((s, l) => s + l.qty, 0);
  const photoUrl = (id: string): string => '/api/ops/order/photo?table=' + encodeURIComponent(token) + '&item=' + encodeURIComponent(id);
  const send = async (): Promise<void> => {
    setBusy(true);
    setErr('');
    try {
      await op('table.add', { token, lines: cart.map((l) => ({ item: l.item, qty: l.qty, mods: l.mods, note: l.note })), name: name.trim() || undefined }, { quiet: true });
      setCart([]);
      setConfirm(false);
      setSent(p.sends_now === true ? t('ch.pub.sent_kitchen') : t('ch.pub.sent_server'));
      setView('bill');
      live.reload();
    } catch (e) {
      setErr(pubError(e, 'table'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <PubFrame outlet={p.outlet} aside={<span className="ro-mono shrink-0 rounded-[var(--ro-radius-sm)] border border-[var(--ro-line)] px-2 py-1 text-[15px] font-semibold">{p.table}</span>}>
        <FeeFacts outlet={p.outlet} showService />
        {actions}
        <Segmented<'menu' | 'bill'> value={view} onChange={setView} label={t('ch.pub.title_table')} options={[{ value: 'menu', label: t('ch.pub.menu') }, { value: 'bill', label: p.check !== null ? t('ch.pub.bill_n', { total: money(p.check.totals.total_minor, cur) }) : t('ch.pub.bill') }]} />
        {sent !== '' && view === 'bill' && <Notice tone="good">{sent}</Notice>}
        {err !== '' && <Notice tone="bad">{err}</Notice>}
        {p.open !== true && view === 'menu' && <Notice tone="warn">{p.reason === 'hours' ? t('ch.pub.kitchen_closed') : t('ch.pub.kitchen_paused')}</Notice>}
        {p.can_start === false && p.check === null && view === 'menu' && <Notice tone="warn">{t('ch.pub.server_first')}</Notice>}
        {view === 'menu' ? <MenuList menu={menu} photoUrl={photoUrl} onPick={setItem} count={(id) => cart.filter((l) => l.item === id).reduce((s, l) => s + l.qty, 0)} /> : <Bill p={p} />}
      </PubFrame>
      {view === 'menu' && <CartBar count={count} total={total} currency={cur} label={t('ch.pub.review')} onClick={() => setConfirm(true)} disabled={p.open !== true || (p.can_start === false && p.check === null)} />}
      {item !== null && (
        <ItemSheet
          item={item}
          menu={menu}
          photoUrl={photoUrl}
          onClose={() => setItem(null)}
          onAdd={(l) => {
            const same = cart.find((x) => x.key === l.key);
            setCart(same !== undefined ? cart.map((x) => (x.key === l.key ? { ...x, qty: Math.min(50, x.qty + l.qty) } : x)) : [...cart, l]);
            setItem(null);
          }}
        />
      )}
      <BottomSheet
        open={confirm}
        onClose={() => setConfirm(false)}
        title={t('ch.pub.send_title', { table: p.table })}
        footer={
          <Button variant="primary" size="lg" icon={Send} className="w-full" busy={busy} disabled={cart.length === 0} onClick={() => void send()}>
            {t('ch.pub.send', { total: money(total, cur) })}
          </Button>
        }
      >
        <div className="flex flex-col gap-3">
          <ul className="flex flex-col divide-y divide-[var(--ro-hair)] rounded-[var(--ro-radius)] border border-[var(--ro-line)]">
            {cart.map((l) => {
              const it = menu.items.find((x) => x.id === l.item);
              return (
                <li key={l.key} className="flex min-w-0 items-start gap-2 px-3 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14px] font-medium">{it?.name ?? ''}</span>
                    {l.mods.length > 0 && <span className="ro-wrap block text-[12px] text-[var(--ro-muted)]">{modNames(l, menu)}</span>}
                  </span>
                  <span className="flex shrink-0 items-center gap-1">
                    <Button size="sm" aria-label={t('ch.less')} onClick={() => setCart(l.qty <= 1 ? cart.filter((x) => x.key !== l.key) : cart.map((x) => (x.key === l.key ? { ...x, qty: x.qty - 1 } : x)))}>
                      -
                    </Button>
                    <span className="ro-mono w-6 text-center text-[14px]">{l.qty}</span>
                    <Button size="sm" aria-label={t('ch.more')} onClick={() => setCart(cart.map((x) => (x.key === l.key ? { ...x, qty: Math.min(50, x.qty + 1) } : x)))}>
                      +
                    </Button>
                  </span>
                  <span className="ro-mono w-[72px] shrink-0 text-end text-[13px]">{money(linePrice(l, menu), cur)}</span>
                </li>
              );
            })}
          </ul>
          <Field label={t('ch.pub.your_name')} optional>
            <Input value={name} onChange={(e) => setName(e.target.value.slice(0, 60))} autoComplete="given-name" aria-label={t('ch.pub.your_name')} />
          </Field>
          <span className="text-[12px] text-[var(--ro-ink-2)]">{p.sends_now === true ? t('ch.pub.goes_kitchen') : t('ch.pub.goes_server')}</span>
        </div>
      </BottomSheet>
    </>
  );
}
