/**
 * One channel order: where it came from, its number, who, what, how long it
 * has waited, its status, what the platform sent that the menu could not
 * take, and the next thing to do with it (accept, send to the kitchen,
 * ready, handed over, void a cancelled check). Used by the Orders list and
 * the incoming sheet.
 */
import { useRef, useState } from 'react';
import { AlertTriangle, Ban, Check, ChefHat, ChevronDown, Clock, HandPlatter, Printer, Truck, X } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { op } from '../../lib/api.ts';
import { time } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { act, changed, patch } from '../../lib/live.ts';
import { navigate } from '../../lib/router.ts';
import { Button, IconButton, MenuItem, Money, Popover } from '../ui.tsx';
import type { ChannelOrder } from './types.ts';
import { CHANNEL_READS } from './types.ts';
import { age, providerIcon, StatusChip } from './util.tsx';

const REASONS = ['busy', 'closed', 'item_unavailable', 'too_far', 'other'] as const;

export function modeWord(o: ChannelOrder): string {
  if (o.kind === 'qr') return o.customer.table ? t('ch.mode.table', { table: o.customer.table }) : t('ch.mode.dine_in');
  if (o.mode === 'delivery') return t('ch.mode.delivery');
  if (o.mode === 'dine_in') return t('ch.mode.dine_in');
  return t('ch.mode.pickup');
}

function RejectButton({ order, size }: { order: ChannelOrder; size?: 'md' | 'lg' | undefined }): React.JSX.Element {
  const ref = useRef<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button ref={ref} icon={X} iconRight={ChevronDown} onClick={() => setOpen((v) => !v)} aria-haspopup="menu" aria-expanded={open} size={size}>
        {t('ch.order.reject')}
      </Button>
      <Popover anchor={ref} open={open} onClose={() => setOpen(false)} width={220} label={t('ch.order.reject')}>
        {REASONS.map((r) => (
          <MenuItem
            key={r}
            onClick={() => {
              setOpen(false);
              void act([patch(order.id, { status: 'rejected' })], () => op('channel-orders.reject', { order: order.id, reason: r }), CHANNEL_READS);
            }}
          >
            {t('ch.reason.' + r)}
          </MenuItem>
        ))}
      </Popover>
    </>
  );
}

/** The next actions of an order, as buttons (Accept is primary only where the caller says so). */
export function OrderActions({ order, primary, prep, big }: { order: ChannelOrder; primary?: boolean | undefined; prep?: number | undefined; big?: boolean | undefined }): React.JSX.Element | null {
  const o = order;
  const size = big === true ? ('lg' as const) : undefined;
  const fire = (): void => {
    if (o.check === null) return;
    void op('checks.fire', { check: o.check.id }).then(() => changed(...CHANNEL_READS));
  };
  if (o.status === 'new' && o.kind === 'qr') {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <Button icon={X} size={size} onClick={() => void act([patch(o.id, { status: 'rejected' })], () => op('channel-orders.reject', { order: o.id, reason: 'other' }), CHANNEL_READS)}>
          {t('ch.order.remove')}
        </Button>
        <Button variant={primary === true ? 'primary' : 'default'} icon={ChefHat} size={size} onClick={() => void act([patch(o.id, { status: 'preparing' })], () => op('channel-orders.accept', { order: o.id }), CHANNEL_READS)}>
          {t('ch.order.send')}
        </Button>
      </div>
    );
  }
  if (o.status === 'new') {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <RejectButton order={o} size={size} />
        <Button variant={primary === true ? 'primary' : 'default'} icon={Check} size={size} onClick={() => void act([patch(o.id, { status: 'accepted' })], () => op('channel-orders.accept', { order: o.id, prep_min: prep }), CHANNEL_READS)}>
          {prep !== undefined ? t('ch.order.accept_min', { n: prep }) : t('ch.order.accept')}
        </Button>
      </div>
    );
  }
  if (o.status === 'accepted' || o.status === 'preparing' || o.status === 'ready') {
    const held = o.check !== null && o.check.status === 'open' && o.check.counts.held > 0 && o.items.some((x) => x.line !== '');
    return (
      <div className="flex flex-wrap items-center gap-2">
        {held && (
          <Button icon={ChefHat} size={size} onClick={fire}>
            {t('ch.order.send')}
          </Button>
        )}
        {o.status !== 'ready' && o.kind !== 'qr' && (
          <Button icon={HandPlatter} size={size} onClick={() => void act([patch(o.id, { status: 'ready' })], () => op('channel-orders.ready', { order: o.id }), CHANNEL_READS)}>
            {t('ch.order.ready')}
          </Button>
        )}
        {o.status === 'ready' && o.kind !== 'qr' && (
          <Button icon={o.mode === 'delivery' && o.provider === 'own' ? Truck : Check} size={size} onClick={() => void act([patch(o.id, { status: o.mode === 'delivery' && o.provider === 'own' ? 'delivered' : 'picked_up' })], () => op('channel-orders.done', { order: o.id, status: o.mode === 'delivery' && o.provider === 'own' ? 'delivered' : 'picked_up' }), CHANNEL_READS)}>
            {o.mode === 'delivery' && o.provider === 'own' ? t('ch.order.delivered') : t('ch.order.handed')}
          </Button>
        )}
      </div>
    );
  }
  if (o.status === 'cancelled' && o.check !== null && o.check.status === 'open') {
    return (
      <Button icon={Ban} size={size} onClick={() => void op('checks.void', { check: o.check?.id ?? '' }).then(() => changed(...CHANNEL_READS))}>
        {t('ch.order.void_check')}
      </Button>
    );
  }
  return null;
}

export function OrderCard({ order, currency, onOpen, actions = true, className }: { order: ChannelOrder; currency: string; onOpen?: (() => void) | undefined; actions?: boolean | undefined; className?: string | undefined }): React.JSX.Element {
  const o = order;
  const Icon = providerIcon(o.provider, o.kind);
  const late = o.status === 'new' && o.age_sec > 300;
  return (
    <article className={cn('ro-panel flex min-w-0 flex-col gap-2.5 p-3.5', o.status === 'new' && 'border-[var(--ro-warn)]', className)}>
      <header className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        <Icon size={15} aria-hidden className="shrink-0 text-[var(--ro-muted)]" />
        <button type="button" onClick={onOpen} disabled={onOpen === undefined} className="ro-focus min-w-0 cursor-pointer truncate text-start text-[14px] font-semibold hover:underline disabled:cursor-default disabled:no-underline">
          {o.channel_name}
          {o.number > 0 && <span className="ms-1.5 font-normal text-[var(--ro-ink-2)]">{t('money.check_n', { n: o.number })}</span>}
        </button>
        {o.display_id !== '' && o.kind !== 'qr' && <span className="truncate text-[12px] text-[var(--ro-muted)]">{t('ch.card.their_id', { id: o.display_id })}</span>}
        <span className="ms-auto flex shrink-0 items-center gap-2">
          <span className={cn('ro-mono inline-flex items-center gap-1 text-[12px]', late ? 'text-[var(--ro-bad)]' : 'text-[var(--ro-muted)]')}>
            <Clock size={12} aria-hidden />
            {age(o.age_sec)}
          </span>
          <StatusChip status={o.status} kind={o.kind} />
        </span>
      </header>
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 text-[13px]">
        <span className="font-medium">{modeWord(o)}</span>
        {o.customer.name !== undefined && o.customer.name !== '' && <span className="ro-wrap min-w-0 text-[var(--ro-ink-2)]">{o.customer.name}</span>}
        {!o.asap && o.due_at !== '' && <span className="ro-mono text-[12px] text-[var(--ro-warn)]">{t('ch.order.for', { time: time(o.due_at) })}</span>}
        {o.ready_at !== '' && o.status !== 'new' && (o.status === 'accepted' || o.status === 'preparing') && <span className="ro-mono text-[12px] text-[var(--ro-muted)]">{t('ch.order.ready_at', { time: time(o.ready_at) })}</span>}
      </div>
      <ul className="flex min-w-0 flex-col gap-1">
        {o.items.map((it, i) => (
          <li key={i} className={cn('min-w-0 text-[13px]', it.problem !== '' && 'text-[var(--ro-bad)]')}>
            <span className="ro-mono me-1.5 text-[var(--ro-ink-2)]">{it.qty}x</span>
            <span className="ro-wrap">{it.name}</span>
            {it.mods.length > 0 && <span className="ro-wrap ms-1.5 text-[12px] text-[var(--ro-muted)]">{it.mods.map((m) => (m.qty > 1 ? m.qty + ' x ' : '') + m.name).join(', ')}</span>}
            {it.note !== '' && <span className="ro-wrap block ps-6 text-[12px] italic text-[var(--ro-ink-2)]">{it.note}</span>}
          </li>
        ))}
      </ul>
      {o.note !== '' && <p className="ro-wrap text-[12px] italic text-[var(--ro-ink-2)]">{o.note}</p>}
      {o.errors.length > 0 && (
        <ul className="flex flex-col gap-1 rounded-[var(--ro-radius-sm)] bg-[var(--ro-bad-soft)] px-2.5 py-2">
          {o.errors.map((e, i) => (
            <li key={i} className="ro-wrap flex items-start gap-1.5 text-[12px] text-[var(--ro-bad)]">
              <AlertTriangle size={13} aria-hidden className="mt-0.5 shrink-0" />
              {e.message}
            </li>
          ))}
        </ul>
      )}
      {o.reject_reason !== '' && (o.status === 'rejected' || o.status === 'cancelled') && <p className="ro-wrap text-[12px] text-[var(--ro-muted)]">{o.reject_reason}</p>}
      <footer className="flex min-w-0 flex-wrap items-center gap-2 border-t border-[var(--ro-hair)] pt-2.5">
        <Money minor={o.check !== null ? o.check.total_minor : o.total_minor} currency={currency} className="text-[14px] font-semibold" />
        {o.payment === 'cash_on_delivery' && <span className="text-[12px] text-[var(--ro-muted)]">{t('ch.pay.cash_on_delivery')}</span>}
        {o.payment === 'at_pickup' && <span className="text-[12px] text-[var(--ro-muted)]">{t('ch.pay.at_pickup')}</span>}
        {o.payment === 'platform' && <span className="text-[12px] text-[var(--ro-muted)]">{t('ch.pay.platform')}</span>}
        <span className="ms-auto flex flex-wrap items-center gap-2">
          {o.check !== null && <IconButton icon={Printer} label={t('ch.order.print')} onClick={() => navigate('/print/channels/order/' + o.id)} />}
          {actions && <OrderActions order={o} />}
        </span>
      </footer>
    </article>
  );
}
