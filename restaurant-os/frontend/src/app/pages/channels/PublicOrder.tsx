/**
 * The restaurant's own online ordering, without a sign-in:
 *   #/p/order/<slug>          the menu, a cart, then pickup or delivery, a time,
 *                             contact details and the total with every fee, Place order
 *   #/p/order/status/<token>  the order, live as the kitchen makes it
 * Phone first (360 px); prices, times and dates in the outlet's own format.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, CheckCircle2, ChefHat, Clock, HandPlatter, LocateFixed, PackageCheck, ShoppingBag, Store, Truck, XCircle } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { Button, Checkbox, Field, IconButton, Input, Loading, Notice, Segmented, Select, Textarea, confirmAsk } from '../../components/ui.tsx';
import { op } from '../../lib/api.ts';
import { pubError, pubProblem } from '../../lib/publicText.ts';
import type { PageProps } from '../../lib/contract.ts';
import { fmtDay, percentBp, time } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { useOp } from '../../lib/live.ts';
import { navigate } from '../../lib/router.ts';
import { BottomSheet, CartBar, FeeFacts, ItemSheet, MenuList, Missing, PhoneLink, PubFrame, linePrice, modNames, money, useOutletFormat } from './PublicParts.tsx';
import type { CartLine, PubItem, PubMenu, PubOutlet } from './PublicParts.tsx';

interface OrderPage {
  outlet: PubOutlet;
  on: boolean;
  open?: boolean;
  reason?: string;
  until?: string;
  quote_min?: number;
  pickup?: boolean;
  delivery?: boolean;
  zones?: { id: string; name: string; kind: string; fee_minor: number; min_minor: number }[];
  needs_location?: boolean;
  note?: string;
  days?: { day: string; slots: { time: string; at: string; full: boolean }[] }[];
  payment?: { at_pickup: boolean; cash_on_delivery: boolean };
  menu?: PubMenu;
}

interface Quote {
  lines: { line: number; name: string; qty: number; unit_minor: number; mods: { name: string }[]; problems: { code: string; message: string; group?: string }[] }[];
  problems: { line?: number; code: string; message: string; group?: string; reason?: string; min_minor?: number }[];
  totals: { items_minor: number; fee_minor: number; service_minor: number; service_label: string; tax_minor: number; tax_added_minor: number; tax_included_minor: number; taxes: { label: string; rate_bp: number; inclusive: boolean; amount_minor: number }[]; total_minor: number };
  zone: { id: string; name: string; fee_minor: number; min_minor: number } | null;
  currency: string;
  tax_mode: string;
}

const CART_KEY = 'ro.cart.';

function loadCart(slug: string): CartLine[] {
  try {
    const raw = window.localStorage.getItem(CART_KEY + slug);
    const v = raw !== null ? (JSON.parse(raw) as CartLine[]) : [];
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function saveCart(slug: string, cart: CartLine[]): void {
  try {
    window.localStorage.setItem(CART_KEY + slug, JSON.stringify(cart));
  } catch {
    /* the cart lives for this visit only */
  }
}

function OpenLine({ p }: { p: OrderPage }): React.JSX.Element {
  if (p.open === true) return <span className="inline-flex items-center gap-1.5 text-[13px] text-[var(--ro-good)]"><Clock size={13} aria-hidden />{t('ch.pub.ready_in', { n: p.quote_min ?? 0 })}</span>;
  const until = p.until !== undefined && p.until !== '' ? time(p.until) : '';
  return <span className="inline-flex items-center gap-1.5 text-[13px] text-[var(--ro-warn)]"><Clock size={13} aria-hidden />{p.reason === 'hours' ? (until !== '' ? t('ch.pub.opens_at', { time: until }) : t('ch.pub.closed_now')) : p.reason === 'busy' ? (until !== '' ? t('ch.pub.busy_until', { time: until }) : t('ch.pub.busy')) : t('ch.pub.closed_now')}</span>;
}

function Checkout({ slug, p, cart, setCart, onBack }: { slug: string; p: OrderPage; cart: CartLine[]; setCart: (c: CartLine[]) => void; onBack: () => void }): React.JSX.Element {
  const menu = p.menu as PubMenu;
  const cur = p.outlet.currency;
  const [mode, setMode] = useState<'pickup' | 'delivery'>(p.pickup === true ? 'pickup' : 'delivery');
  const [postcode, setPostcode] = useState('');
  const [address, setAddress] = useState('');
  const [loc, setLoc] = useState<{ lat: number; lng: number } | null>(null);
  const [when, setWhen] = useState<'asap' | 'later'>(p.open === true ? 'asap' : 'later');
  const days = (p.days ?? []).filter((d) => d.slots.some((s) => !s.full));
  const [day, setDay] = useState(days[0]?.day ?? '');
  const slots = (days.find((d) => d.day === day)?.slots ?? []).filter((s) => !s.full);
  const [slot, setSlot] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [note, setNote] = useState('');
  const [payment, setPayment] = useState<'at_pickup' | 'cash_on_delivery'>(mode === 'delivery' ? 'cash_on_delivery' : 'at_pickup');
  const [mSms, setMSms] = useState(false);
  const [mEmail, setMEmail] = useState(false);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [qErr, setQErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [touched, setTouched] = useState(false);
  const seq = useRef(0);
  useEffect(() => setPayment(mode === 'delivery' ? 'cash_on_delivery' : 'at_pickup'), [mode]);
  useEffect(() => {
    if (slots.length > 0 && !slots.some((s) => s.at === slot)) setSlot(slots[0]?.at ?? '');
  }, [day, slots, slot]);
  const cartParam = useMemo(() => cart.map((l) => ({ item: l.item, qty: l.qty, mods: l.mods, note: l.note })), [cart]);
  useEffect(() => {
    if (cart.length === 0) return;
    const mine = ++seq.current;
    const timer = window.setTimeout(() => {
      op<Quote>('order.quote', { slug, cart: cartParam, mode, postcode: mode === 'delivery' ? postcode : undefined, lat: loc?.lat, lng: loc?.lng }, { quiet: true })
        .then((q) => {
          if (mine === seq.current) {
            setQuote(q);
            setQErr('');
          }
        })
        .catch((e: unknown) => {
          if (mine === seq.current) setQErr(pubError(e, 'order'));
        });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [slug, cartParam, mode, postcode, loc, cart.length]);
  const payOk = (mode === 'pickup' && p.payment?.at_pickup === true) || (mode === 'delivery' && p.payment?.cash_on_delivery === true) || (p.payment?.at_pickup === true && mode === 'pickup');
  const missing = name.trim() === '' || (phone.trim() === '' && email.trim() === '') || (mode === 'delivery' && address.trim() === '') || (when === 'later' && slot === '');
  const problems = quote?.problems ?? [];
  const place = async (): Promise<void> => {
    setTouched(true);
    if (missing || quote === null || problems.length > 0) return;
    setBusy(true);
    setErr('');
    try {
      const r = await op<{ token: string; path: string }>(
        'order.place',
        { slug, cart: cartParam, mode, slot: when === 'asap' ? 'asap' : slot, name: name.trim(), phone: phone.trim(), email: email.trim(), address: address.trim(), postcode: postcode.trim(), lat: loc?.lat, lng: loc?.lng, payment, note: note.trim(), marketing_sms: mSms, marketing_email: mEmail, expected_total: quote.totals.total_minor },
        { quiet: true },
      );
      setCart([]);
      navigate(r.path.replace(/^#/, ''));
    } catch (e) {
      setErr(pubError(e, 'order'));
    } finally {
      setBusy(false);
    }
  };
  // A problem in the guest's words, naming the dish and the choice.
  const say = (x: { line?: number; code: string; message: string; group?: string; reason?: string; min_minor?: number }): string => {
    const l = x.line !== undefined ? cart[x.line] : undefined;
    const it = l !== undefined ? menu.items.find((i) => i.id === l.item) : undefined;
    return pubProblem(x, { item: it?.name, group: menu.groups.find((g) => g.id === x.group)?.name });
  };
  const modes = [p.pickup === true ? { value: 'pickup' as const, label: t('ch.mode.pickup'), icon: Store } : null, p.delivery === true ? { value: 'delivery' as const, label: t('ch.mode.delivery'), icon: Truck } : null].filter((x): x is { value: 'pickup' | 'delivery'; label: string; icon: typeof Store } => x !== null);
  return (
    <PubFrame outlet={p.outlet} aside={<IconButton icon={ArrowLeft} label={t('ch.pub.back_menu')} onClick={onBack} size={36} />}>
      <h2 className="text-[17px] font-semibold">{t('ch.pub.your_order')}</h2>
      <ul className="flex flex-col divide-y divide-[var(--ro-hair)] rounded-[var(--ro-radius)] border border-[var(--ro-line)]">
        {cart.map((l, i) => {
          const it = menu.items.find((x) => x.id === l.item);
          const pr = (quote?.lines ?? []).find((x) => x.line === i)?.problems ?? [];
          return (
            <li key={l.key} className="flex min-w-0 items-start gap-2 px-3 py-2.5">
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-medium">{it?.name ?? ''}</span>
                {l.mods.length > 0 && <span className="ro-wrap block text-[12px] text-[var(--ro-muted)]">{modNames(l, menu)}</span>}
                {l.note !== '' && <span className="ro-wrap block text-[12px] italic text-[var(--ro-ink-2)]">{l.note}</span>}
                {pr.map((x, j) => (
                  <span key={j} className="ro-wrap block text-[12px] text-[var(--ro-bad)]">{say({ ...x, line: i })}</span>
                ))}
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
              <span className="ro-mono w-[76px] shrink-0 text-end text-[13px]">{money(linePrice(l, menu), cur)}</span>
            </li>
          );
        })}
      </ul>
      {modes.length > 1 && <Segmented<'pickup' | 'delivery'> value={mode} onChange={setMode} label={t('ch.pub.how')} options={modes.map((m) => ({ value: m.value, label: m.label }))} />}
      {mode === 'delivery' && (
        <div className="flex flex-col gap-3">
          <Field label={t('ch.f.address')} error={touched && address.trim() === '' ? t('ch.pub.need_address') : null}>
            <Textarea value={address} onChange={(e) => setAddress(e.target.value)} autoComplete="street-address" aria-label={t('ch.f.address')} minRows={2} />
          </Field>
          <div className="flex items-end gap-2">
            <Field label={t('ch.f.postcode')} className="flex-1">
              <Input value={postcode} onChange={(e) => setPostcode(e.target.value)} autoComplete="postal-code" inputMode="text" aria-label={t('ch.f.postcode')} />
            </Field>
            {p.needs_location === true && (
              <Button icon={LocateFixed} onClick={() => navigator.geolocation?.getCurrentPosition((pos) => setLoc({ lat: pos.coords.latitude, lng: pos.coords.longitude }), () => setQErr(t('ch.pub.no_location')))}>
                {loc !== null ? t('ch.pub.location_shared') : t('ch.pub.share_location')}
              </Button>
            )}
          </div>
          {(p.zones ?? []).length > 0 && (
            <ul className="flex flex-col gap-1 text-[12px] text-[var(--ro-ink-2)]">
              {(p.zones ?? []).map((z) => (
                <li key={z.id}>{z.min_minor > 0 ? t('ch.pub.zone_line', { name: z.name, fee: z.fee_minor > 0 ? money(z.fee_minor, cur) : t('ch.pub.free'), min: money(z.min_minor, cur) }) : t('ch.pub.zone_line_nomin', { name: z.name, fee: z.fee_minor > 0 ? money(z.fee_minor, cur) : t('ch.pub.free') })}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      <div className="flex flex-col gap-2">
        <span className="text-[12px] font-medium text-[var(--ro-ink-2)]">{t('ch.pub.when')}</span>
        <Segmented<'asap' | 'later'>
          value={when}
          onChange={setWhen}
          label={t('ch.pub.when')}
          options={[...(p.open === true ? [{ value: 'asap' as const, label: t('ch.pub.asap', { n: p.quote_min ?? 0 }) }] : []), ...(days.length > 0 ? [{ value: 'later' as const, label: t('ch.pub.later') }] : [])]}
        />
        {when === 'later' && days.length > 0 && (
          <div className="grid grid-cols-2 gap-2">
            <Select value={day} onChange={(e) => setDay(e.target.value)} aria-label={t('ch.pub.day')}>
              {days.map((d, i) => (
                <option key={d.day} value={d.day}>
                  {i === 0 && d.day === days[0]?.day ? t('ch.pub.today') + ', ' + fmtDay(d.day) : fmtDay(d.day, { weekday: true })}
                </option>
              ))}
            </Select>
            <Select value={slot} onChange={(e) => setSlot(e.target.value)} aria-label={t('ch.pub.time')}>
              {slots.map((s) => (
                <option key={s.at} value={s.at}>
                  {time(s.at)}
                </option>
              ))}
            </Select>
          </div>
        )}
      </div>
      <div className="flex flex-col gap-3">
        <Field label={t('ch.f.name')} error={touched && name.trim() === '' ? t('ch.pub.need_name') : null}>
          <Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" aria-label={t('ch.f.name')} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('ch.f.phone')} error={touched && phone.trim() === '' && email.trim() === '' ? t('ch.pub.need_contact') : null}>
            <Input value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" autoComplete="tel" inputMode="tel" aria-label={t('ch.f.phone')} />
          </Field>
          <Field label={t('ch.f.email')} optional>
            <Input value={email} onChange={(e) => setEmail(e.target.value)} type="email" autoComplete="email" inputMode="email" aria-label={t('ch.f.email')} />
          </Field>
        </div>
        <Field label={t('ch.pub.note_kitchen')} optional>
          <Textarea value={note} onChange={(e) => setNote(e.target.value.slice(0, 400))} aria-label={t('ch.pub.note_kitchen')} minRows={1} />
        </Field>
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-[12px] font-medium text-[var(--ro-ink-2)]">{t('ch.pub.pay')}</span>
        <Segmented<'at_pickup' | 'cash_on_delivery'>
          value={payment}
          onChange={setPayment}
          label={t('ch.pub.pay')}
          options={[...(p.payment?.at_pickup === true && mode === 'pickup' ? [{ value: 'at_pickup' as const, label: t('ch.pay.at_pickup') }] : []), ...(p.payment?.cash_on_delivery === true && mode === 'delivery' ? [{ value: 'cash_on_delivery' as const, label: t('ch.pay.cash_on_delivery') }] : [])]}
        />
      </div>
      <div className="flex flex-col gap-2">
        {phone.trim() !== '' && <Checkbox checked={mSms} onChange={setMSms} label={t('ch.pub.offers_sms', { name: p.outlet.name })} />}
        {email.trim() !== '' && <Checkbox checked={mEmail} onChange={setMEmail} label={t('ch.pub.offers_email', { name: p.outlet.name })} />}
      </div>
      <section aria-label={t('ch.pub.total')} className="flex flex-col gap-1.5 rounded-[var(--ro-radius)] border border-[var(--ro-line)] p-3 text-[14px]">
        {quote === null ? (
          <Loading />
        ) : (
          <>
            <div className="flex justify-between">
              <span>{t('ch.pub.items')}</span>
              <span className="ro-mono">{money(quote.totals.items_minor, cur)}</span>
            </div>
            {mode === 'delivery' && (
              <div className="flex justify-between">
                <span>{quote.zone !== null ? t('ch.pub.delivery_fee_zone', { zone: quote.zone.name }) : t('ch.pub.delivery_fee')}</span>
                <span className="ro-mono">{quote.zone !== null ? (quote.totals.fee_minor > 0 ? money(quote.totals.fee_minor, cur) : t('ch.pub.free')) : '-'}</span>
              </div>
            )}
            {quote.totals.service_minor > 0 && (
              <div className="flex justify-between">
                <span>{quote.totals.service_label !== '' ? quote.totals.service_label : t('ch.pub.service')}</span>
                <span className="ro-mono">{money(quote.totals.service_minor, cur)}</span>
              </div>
            )}
            {quote.totals.taxes.map((x, i) => (
              <div key={i} className="flex justify-between text-[13px] text-[var(--ro-ink-2)]">
                <span>{(x.label || t('ch.pub.tax')) + (/\d/.test(x.label) ? '' : ' ' + percentBp(x.rate_bp)) + (x.inclusive ? ' ' + t('ch.pub.included') : '')}</span>
                <span className="ro-mono">{money(x.amount_minor, cur)}</span>
              </div>
            ))}
            <div className="mt-1 flex justify-between border-t border-[var(--ro-hair)] pt-2 text-[16px] font-semibold">
              <span>{t('ch.pub.total')}</span>
              <span className="ro-mono">{money(quote.totals.total_minor, cur)}</span>
            </div>
            <FeeFacts outlet={p.outlet} showService={false} />
          </>
        )}
      </section>
      {(problems.length > 0 || qErr !== '' || err !== '') && (
        <Notice tone="bad">
          {[...problems.map(say), qErr, err].filter((x, i, all) => x !== '' && all.indexOf(x) === i).map((x) => (
            <span key={x} className="ro-wrap block">
              {x}
            </span>
          ))}
        </Notice>
      )}
      <Button variant="primary" size="lg" className="w-full" busy={busy} disabled={quote === null || problems.length > 0 || !payOk} onClick={() => void place()}>
        {quote !== null ? t('ch.pub.place', { total: money(quote.totals.total_minor, cur) }) : t('ch.pub.place_plain')}
      </Button>
    </PubFrame>
  );
}

export function PublicOrderPage({ params }: PageProps): React.JSX.Element {
  const slug = params['slug'] ?? '';
  const page = useOp<OrderPage>('order.page', { slug }, ['channels', 'eighty_six', 'menu_items', 'online_settings'], { minGap: 5000, keep: true });
  const p = page.data;
  useOutletFormat(p?.outlet);
  const [cart, setCartState] = useState<CartLine[]>(() => loadCart(slug));
  const [item, setItem] = useState<PubItem | null>(null);
  const [view, setView] = useState<'menu' | 'checkout'>('menu');
  const setCart = (c: CartLine[]): void => {
    setCartState(c);
    saveCart(slug, c);
  };
  if (p === null) return page.error !== null ? <Missing title={t('ch.pub.no_page')} /> : <Loading className="min-h-[100dvh]" />;
  if (!p.on || p.menu === undefined)
    return (
      <PubFrame outlet={p.outlet}>
        <div className="flex flex-col items-center gap-3 py-12 text-center">
          <ShoppingBag size={28} aria-hidden className="text-[var(--ro-muted)]" />
          <div className="text-[15px] font-semibold">{t('ch.pub.off')}</div>
          <PhoneLink phone={p.outlet.phone} />
        </div>
      </PubFrame>
    );
  const menu = p.menu;
  const known = cart.filter((l) => menu.items.some((it) => it.id === l.item));
  const total = known.reduce((s, l) => s + linePrice(l, menu), 0);
  const count = known.reduce((s, l) => s + l.qty, 0);
  const photoUrl = (id: string): string => '/api/ops/order/photo?slug=' + encodeURIComponent(slug) + '&item=' + encodeURIComponent(id);
  if (view === 'checkout' && known.length > 0) return <Checkout slug={slug} p={p} cart={known} setCart={setCart} onBack={() => setView('menu')} />;
  const canOrder = p.open === true || (p.days ?? []).some((d) => d.slots.some((s) => !s.full));
  return (
    <>
      <PubFrame outlet={p.outlet}>
        <div className="flex flex-col gap-1.5">
          <OpenLine p={p} />
          <FeeFacts outlet={p.outlet} showService={false} />
          {p.note !== undefined && p.note !== '' && <p className="ro-wrap text-[13px] text-[var(--ro-ink-2)]">{p.note}</p>}
        </div>
        <MenuList menu={menu} photoUrl={photoUrl} onPick={setItem} count={(id) => known.filter((l) => l.item === id).reduce((s, l) => s + l.qty, 0)} />
      </PubFrame>
      <CartBar count={count} total={total} currency={p.outlet.currency} label={canOrder ? t('ch.pub.view_order') : t('ch.pub.closed_now')} onClick={() => setView('checkout')} disabled={!canOrder} />
      {item !== null && (
        <ItemSheet
          item={item}
          menu={menu}
          photoUrl={photoUrl}
          onClose={() => setItem(null)}
          onAdd={(l) => {
            const same = known.find((x) => x.key === l.key);
            setCart(same !== undefined ? known.map((x) => (x.key === l.key ? { ...x, qty: Math.min(50, x.qty + l.qty) } : x)) : [...known, l]);
            setItem(null);
          }}
        />
      )}
    </>
  );
}

/* ------------------------------------------------------------ the status page */

interface StatusRead {
  outlet: PubOutlet;
  number: number;
  status: 'new' | 'accepted' | 'rejected' | 'preparing' | 'ready' | 'picked_up' | 'delivered' | 'cancelled';
  mode: string;
  name: string;
  placed_at: string;
  due_at: string;
  ready_at: string;
  asap: boolean;
  payment: string;
  delivery: { address: string; zone_name: string } | null;
  lines: { name: string; qty: number; mods: string[]; unit_minor: number; fee: boolean }[];
  totals: { items_minor: number; service_minor: number; tax_minor: number; tax_added_minor: number; total_minor: number };
  steps: { status: string; at: string }[];
  can_cancel: boolean;
  reason: string;
}

const STEPS = ['new', 'accepted', 'preparing', 'ready', 'done'] as const;
const STEP_ICON = { new: ShoppingBag, accepted: CheckCircle2, preparing: ChefHat, ready: HandPlatter, done: PackageCheck };

export function PublicStatusPage({ params }: PageProps): React.JSX.Element {
  const token = params['token'] ?? '';
  const live = useOp<StatusRead>('order.status', { token }, ['channel_orders', 'kitchen_orders'], { minGap: 2000, keep: true });
  const s = live.data;
  useOutletFormat(s?.outlet);
  const [busy, setBusy] = useState(false);
  // A phone may drop the live connection: look again every 20 seconds while the order is not finished.
  useEffect(() => {
    if (s === null || ['picked_up', 'delivered', 'rejected', 'cancelled'].includes(s.status)) return;
    const timer = window.setInterval(live.reload, 20000);
    return () => window.clearInterval(timer);
  }, [s, live.reload]);
  if (s === null) return live.error !== null ? <Missing title={t('ch.pub.no_order')} /> : <Loading className="min-h-[100dvh]" />;
  const cur = s.outlet.currency;
  const stopped = s.status === 'rejected' || s.status === 'cancelled';
  const at = s.status === 'picked_up' || s.status === 'delivered' ? 4 : Math.max(0, STEPS.indexOf(s.status as (typeof STEPS)[number]));
  const doneWord = s.mode === 'delivery' ? t('ch.pub.step.delivered') : t('ch.pub.step.collected');
  return (
    <PubFrame outlet={s.outlet}>
      <section className="flex flex-col items-center gap-2 rounded-[var(--ro-radius)] border border-[var(--ro-line)] bg-[var(--ro-raised)] px-4 py-6 text-center">
        <span className="ro-label">{t('ch.pub.order_no')}</span>
        <span className="ro-mono text-[44px] font-bold leading-none">{s.number}</span>
        {stopped ? (
          <span className="mt-2 inline-flex items-center gap-1.5 text-[16px] font-semibold text-[var(--ro-bad)]">
            <XCircle size={18} aria-hidden />
            {s.status === 'rejected' ? t('ch.pub.rejected') : t('ch.pub.cancelled')}
          </span>
        ) : (
          <span className={cn('mt-2 text-[17px] font-semibold', s.status === 'ready' && 'text-[var(--ro-good)]')}>{t('ch.pub.st.' + (at === 4 ? 'done' : s.status), { done: doneWord })}</span>
        )}
        {!stopped && s.ready_at !== '' && (s.status === 'accepted' || s.status === 'preparing') && <span className="text-[14px] text-[var(--ro-ink-2)]">{t('ch.pub.ready_about', { time: time(s.ready_at) })}</span>}
        {!s.asap && s.due_at !== '' && !stopped && <span className="text-[13px] text-[var(--ro-ink-2)]">{t('ch.pub.for_time', { day: fmtDay(s.due_at.slice(0, 10)), time: time(s.due_at) })}</span>}
      </section>
      {!stopped && (
        <ol className="grid grid-cols-5 gap-1" aria-label={t('ch.pub.progress')}>
          {STEPS.map((st, i) => {
            const Icon = STEP_ICON[st];
            const on = i <= at;
            return (
              <li key={st} className="flex min-w-0 flex-col items-center gap-1 text-center">
                <span className={cn('flex size-9 items-center justify-center rounded-full border transition-colors', on ? 'border-[var(--ro-ink)] bg-[var(--ro-ink)] text-[var(--ro-on-ink)]' : 'border-[var(--ro-line)] text-[var(--ro-faint)]')}>
                  <Icon size={16} aria-hidden />
                </span>
                <span className={cn('ro-wrap text-[11px] leading-[14px]', on ? 'text-[var(--ro-ink)]' : 'text-[var(--ro-muted)]')}>{st === 'done' ? doneWord : t('ch.pub.step.' + st)}</span>
              </li>
            );
          })}
        </ol>
      )}
      <ul className="flex flex-col divide-y divide-[var(--ro-hair)] rounded-[var(--ro-radius)] border border-[var(--ro-line)] text-[14px]">
        {s.lines.map((l, i) => (
          <li key={i} className="flex min-w-0 items-start gap-2 px-3 py-2">
            <span className="ro-mono w-7 shrink-0 text-[var(--ro-ink-2)]">{l.fee ? '' : l.qty + 'x'}</span>
            <span className="min-w-0 flex-1">
              <span className="block">{l.name}</span>
              {l.mods.length > 0 && <span className="ro-wrap block text-[12px] text-[var(--ro-muted)]">{l.mods.join(', ')}</span>}
            </span>
            <span className="ro-mono shrink-0 text-[13px]">{money(l.unit_minor * l.qty, cur)}</span>
          </li>
        ))}
        <li className="flex justify-between px-3 py-2 font-semibold">
          <span>{t('ch.pub.total')}</span>
          <span className="ro-mono">{money(s.totals.total_minor, cur)}</span>
        </li>
      </ul>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-[var(--ro-ink-2)]">
        <span>{s.payment === 'cash_on_delivery' ? t('ch.pay.cash_on_delivery') : t('ch.pay.at_pickup')}</span>
        {s.delivery !== null && <span className="ro-wrap">{s.delivery.address}</span>}
        <PhoneLink phone={s.outlet.phone} />
      </div>
      {s.can_cancel && (
        <Button
          busy={busy}
          onClick={() => {
            void confirmAsk(t('ch.pub.cancel_ask'), t('ch.pub.cancel'), 'danger').then((ok) => {
              if (!ok) return;
              setBusy(true);
              void op('order.cancel', { token }).then(live.reload).finally(() => setBusy(false));
            });
          }}
        >
          {t('ch.pub.cancel')}
        </Button>
      )}
      {(s.status === 'picked_up' || s.status === 'delivered' || stopped) && (
        <a className="ro-link text-[13px]" href={'#/p/order/' + s.outlet.slug}>
          {t('ch.pub.order_again')}
        </a>
      )}
    </PubFrame>
  );
}
