/**
 * What the guests' own pages share: the page frame with the restaurant's
 * name, the menu (categories as a sticky row, items with price, allergens,
 * diets, sold out), the item sheet (choices, quantity, a note), the cart,
 * and money in the outlet's currency and locale. Phone first (360 px).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MapPin, Minus, Phone, Plus, UtensilsCrossed, X } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { Button, Empty, IconButton, Textarea } from '../../components/ui.tsx';
import { t } from '../../lib/i18n.ts';
import { usePublicOutlet } from '../../lib/publicText.ts';
import { percentBp } from '../../lib/format.ts';
import { formatMoney } from '../../lib/money.ts';

export interface PubOutlet {
  name: string;
  address: string;
  city: string;
  phone: string;
  currency: string;
  locale: string;
  timezone: string;
  slug: string;
  tax_mode: 'inclusive' | 'exclusive';
  service_charge: { rate_bp: number; label: string; applies: 'always' | 'party'; party_min: number } | null;
}

export interface PubItem {
  id: string;
  category: string;
  name: string;
  description: string;
  price_minor: number;
  allergens: { code: string; name: string }[];
  diets: string[];
  groups: string[];
  required: boolean;
  photo: boolean;
  eighty_six: boolean;
}

export interface PubGroup {
  id: string;
  name: string;
  min: number;
  max: number;
  free: number;
  options: { id: string; name: string; delta_minor: number; eighty_six: boolean; allergens: { code: string; name: string }[] }[];
}

export interface PubMenu {
  currency: string;
  price_level: string;
  categories: { id: string; name: string; icon: string; sort: number; open: boolean }[];
  items: PubItem[];
  groups: PubGroup[];
}

export interface CartLine {
  key: string;
  item: string;
  qty: number;
  mods: { group: string; option: string; qty: number }[];
  note: string;
}

/** The outlet's way of writing and its language, during render (before anything is formatted). */
export function useOutletFormat(o: PubOutlet | undefined): void {
  usePublicOutlet(o);
}

export function money(minor: number, currency: string): string {
  return formatMoney(minor, currency, { display: 'symbol' });
}

/** The page frame: the restaurant's name and address on top, the content in one column. */
export function PubFrame({ outlet, children, aside }: { outlet?: PubOutlet | undefined; children: React.ReactNode; aside?: React.ReactNode }): React.JSX.Element {
  return (
    <div className="flex min-h-[100dvh] justify-center px-4 pb-28 pt-5 sm:pt-8">
      <div className="flex w-full min-w-0 max-w-[560px] flex-col gap-4">
        <header className="flex min-w-0 items-start gap-2.5">
          <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-[var(--ro-ink)] text-[var(--ro-on-ink)]">
            <UtensilsCrossed size={15} aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="ro-wrap text-[18px] font-semibold leading-6">{outlet?.name ?? ''}</h1>
            {outlet !== undefined && (outlet.address !== '' || outlet.city !== '') && (
              <div className="ro-wrap mt-0.5 flex items-start gap-1 text-[12px] text-[var(--ro-ink-2)]">
                <MapPin size={12} aria-hidden className="mt-0.5 shrink-0" />
                <bdi>{[outlet.address, outlet.city].filter((x) => x !== '').join(', ')}</bdi>
              </div>
            )}
          </div>
          {aside}
        </header>
        {children}
      </div>
    </div>
  );
}

export function PhoneLink({ phone }: { phone: string }): React.JSX.Element | null {
  if (phone === '') return null;
  return (
    <a className="ro-link inline-flex items-center gap-1.5 text-[13px]" href={`tel:${phone}`}>
      <Phone size={13} aria-hidden />
      {phone}
    </a>
  );
}

export function Missing({ title }: { title: string }): React.JSX.Element {
  return (
    <div className="flex min-h-[100dvh] items-center justify-center px-4">
      <Empty icon={UtensilsCrossed} title={title} />
    </div>
  );
}

/** The fee facts a guest sees before ordering: tax in the prices or added, the service charge. */
export function FeeFacts({ outlet, showService }: { outlet: PubOutlet; showService: boolean }): React.JSX.Element {
  const sc = outlet.service_charge;
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1 text-[12px] text-[var(--ro-ink-2)]">
      <span>{outlet.tax_mode === 'inclusive' ? t('ch.pub.tax_included') : t('ch.pub.tax_added')}</span>
      {showService && sc !== null && <span>{sc.applies === 'party' ? t('ch.pub.service_party', { label: sc.label || t('ch.pub.service'), pct: percentBp(sc.rate_bp), n: sc.party_min }) : t('ch.pub.service_always', { label: sc.label || t('ch.pub.service'), pct: percentBp(sc.rate_bp) })}</span>}
      <span>{t('ch.pub.no_other_fees')}</span>
    </div>
  );
}

function Allergens({ list }: { list: { code: string; name: string }[] }): React.JSX.Element | null {
  if (list.length === 0) return null;
  return (
    <span className="flex flex-wrap gap-1">
      {list.map((a) => (
        <span key={a.code} className="inline-flex h-[18px] items-center rounded-[3px] border border-[var(--ro-line)] px-1.5 text-[11px] text-[var(--ro-ink-2)]">
          {a.name}
        </span>
      ))}
    </span>
  );
}

function Photo({ src, alt, className }: { src: string; alt: string; className?: string | undefined }): React.JSX.Element {
  const [ok, setOk] = useState(true);
  if (!ok) return <span className={cn('shrink-0 rounded-[var(--ro-radius-sm)] bg-[var(--ro-sunk)]', className)} />;
  return <img src={src} alt={alt} loading="lazy" decoding="async" onError={() => setOk(false)} className={cn('shrink-0 rounded-[var(--ro-radius-sm)] object-cover', className)} />;
}

/** The menu: a sticky row of categories, then the items of each. */
export function MenuList({ menu, photoUrl, onPick, count }: { menu: PubMenu; photoUrl: (id: string) => string; onPick: (it: PubItem) => void; count: (id: string) => number }): React.JSX.Element {
  const cats = useMemo(() => menu.categories.filter((c) => menu.items.some((it) => it.category === c.id)), [menu]);
  const [active, setActive] = useState(cats[0]?.id ?? '');
  const refs = useRef<Record<string, HTMLElement | null>>({});
  const go = (id: string): void => {
    setActive(id);
    const el = refs.current[id];
    if (el !== null && el !== undefined) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 64, behavior: 'smooth' });
  };
  if (menu.items.length === 0) return <Empty icon={UtensilsCrossed} title={t('ch.pub.nothing')} />;
  return (
    <div className="flex flex-col gap-4">
      <nav aria-label={t('ch.pub.categories')} className="sticky top-0 z-10 -mx-4 border-b border-[var(--ro-hair)] bg-[var(--ro-page)] px-4 py-2">
        <div className="ro-strip flex gap-1.5 overflow-x-auto [scrollbar-width:none]">
          {cats.map((c) => (
            <button key={c.id} type="button" onClick={() => go(c.id)} aria-pressed={active === c.id} className={cn('ro-focus h-9 shrink-0 cursor-pointer rounded-full border px-3.5 text-[13px] font-medium transition-colors', active === c.id ? 'border-[var(--ro-ink)] bg-[var(--ro-ink)] text-[var(--ro-on-ink)]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)] hover:bg-[var(--ro-hover)]')}>
              {c.name}
            </button>
          ))}
        </div>
      </nav>
      {cats.map((c) => (
        <section
          key={c.id}
          ref={(el) => {
            refs.current[c.id] = el;
          }}
          aria-label={c.name}
          className="flex flex-col"
        >
          <h2 className="ro-label pb-1.5">{c.name}</h2>
          <ul className="flex flex-col divide-y divide-[var(--ro-hair)]">
            {menu.items
              .filter((it) => it.category === c.id)
              .map((it) => {
                const n = count(it.id);
                return (
                  <li key={it.id}>
                    <button type="button" disabled={it.eighty_six} onClick={() => onPick(it)} className="ro-focus flex w-full min-w-0 cursor-pointer items-start gap-3 py-3 text-start transition-colors hover:bg-[var(--ro-hover)] disabled:cursor-default disabled:opacity-50 disabled:hover:bg-transparent">
                      <span className="flex min-w-0 flex-1 flex-col gap-1">
                        <span className="flex min-w-0 items-baseline gap-2">
                          {n > 0 && <span className="ro-mono shrink-0 rounded-[3px] bg-[var(--ro-ink)] px-1 text-[11px] font-semibold text-[var(--ro-on-ink)]">{n}</span>}
                          <span className="ro-wrap min-w-0 text-[15px] font-medium leading-5">{it.name}</span>
                        </span>
                        {it.description !== '' && <span className="ro-wrap line-clamp-2 text-[13px] leading-[18px] text-[var(--ro-ink-2)]">{it.description}</span>}
                        <Allergens list={it.allergens} />
                        <span className="flex items-center gap-2">
                          <span className="ro-mono text-[14px] font-semibold">{money(it.price_minor, menu.currency)}</span>
                          {it.eighty_six && <span className="text-[12px] font-medium text-[var(--ro-bad)]">{t('ch.sold_out')}</span>}
                          {it.diets.length > 0 && <span className="text-[11px] text-[var(--ro-muted)]">{it.diets.map((d) => t('ch.diet.' + d)).join(' . ')}</span>}
                        </span>
                      </span>
                      {it.photo && <Photo src={photoUrl(it.id)} alt={it.name} className="size-[72px]" />}
                    </button>
                  </li>
                );
              })}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** A sheet from the bottom on a phone, a dialog on a wide screen. */
export function BottomSheet({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; footer?: React.ReactNode }): React.JSX.Element | null {
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', key);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', key);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className="ro-scrim fixed inset-0 z-[70] flex items-end justify-center sm:items-center sm:p-4" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title} className="ro-dialog flex max-h-[92dvh] w-full max-w-[520px] flex-col rounded-t-[14px] border border-[var(--ro-line)] bg-[var(--ro-raised)] text-[var(--ro-ink)] shadow-[var(--ro-shadow-lg)] sm:rounded-[12px]">
        <div className="flex items-start gap-2 px-4 pb-1 pt-4">
          <h2 className="ro-wrap min-w-0 flex-1 text-[17px] font-semibold leading-6">{title}</h2>
          <IconButton icon={X} label={t('ch.close')} onClick={onClose} size={32} />
        </div>
        <div className="ro-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-4">{children}</div>
        {footer !== undefined && <div className="border-t border-[var(--ro-hair)] px-4 py-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

/** One item: its choices (required groups first), quantity and a note; Add with the price. */
export function ItemSheet({ item, menu, photoUrl, onAdd, onClose }: { item: PubItem; menu: PubMenu; photoUrl: (id: string) => string; onAdd: (l: CartLine) => void; onClose: () => void }): React.JSX.Element {
  const groups = item.groups.map((g) => menu.groups.find((x) => x.id === g)).filter((g): g is PubGroup => g !== undefined);
  const [picked, setPicked] = useState<Record<string, string[]>>(() => {
    const o: Record<string, string[]> = {};
    for (const g of groups) o[g.id] = [];
    return o;
  });
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState('');
  const toggle = (g: PubGroup, opt: string): void => {
    const cur = picked[g.id] ?? [];
    if (g.max === 1) setPicked({ ...picked, [g.id]: cur[0] === opt ? (g.min > 0 ? cur : []) : [opt] });
    else if (cur.includes(opt)) setPicked({ ...picked, [g.id]: cur.filter((x) => x !== opt) });
    else if (g.max === 0 || cur.length < g.max) setPicked({ ...picked, [g.id]: [...cur, opt] });
  };
  const missing = groups.filter((g) => (picked[g.id] ?? []).length < g.min);
  const unit =
    item.price_minor +
    groups.reduce((s, g) => {
      const chosen = (picked[g.id] ?? []).map((id) => g.options.find((o) => o.id === id)).filter((o) => o !== undefined);
      return s + chosen.slice(g.free).reduce((a, o) => a + (o?.delta_minor ?? 0), 0);
    }, 0);
  const add = (): void => {
    const mods: CartLine['mods'] = [];
    for (const g of groups) for (const o of picked[g.id] ?? []) mods.push({ group: g.id, option: o, qty: 1 });
    onAdd({ key: item.id + ':' + mods.map((m) => m.option).join(',') + ':' + note.trim(), item: item.id, qty, mods, note: note.trim() });
  };
  return (
    <BottomSheet
      open
      onClose={onClose}
      title={item.name}
      footer={
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1">
            <IconButton icon={Minus} label={t('ch.less')} size={40} disabled={qty <= 1} onClick={() => setQty(qty - 1)} className="border border-[var(--ro-line)]" />
            <span className="ro-mono w-8 text-center text-[16px] font-semibold">{qty}</span>
            <IconButton icon={Plus} label={t('ch.more')} size={40} disabled={qty >= 50} onClick={() => setQty(qty + 1)} className="border border-[var(--ro-line)]" />
          </div>
          <Button variant="primary" size="lg" className="flex-1" disabled={missing.length > 0} onClick={add}>
            {missing.length > 0 ? t('ch.pub.choose', { name: missing[0]?.name ?? '' }) : t('ch.pub.add', { price: money(unit * qty, menu.currency) })}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        {item.photo && <Photo src={photoUrl(item.id)} alt={item.name} className="h-44 w-full" />}
        {item.description !== '' && <p className="ro-wrap text-[14px] leading-5 text-[var(--ro-ink-2)]">{item.description}</p>}
        {item.allergens.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <span className="ro-label">{t('ch.pub.allergens')}</span>
            <Allergens list={item.allergens} />
          </div>
        )}
        {groups.map((g) => (
          <fieldset key={g.id} className="flex flex-col gap-1.5">
            <legend className="flex w-full items-center gap-2 pb-1.5">
              <span className="text-[14px] font-semibold">{g.name}</span>
              <span className={cn('text-[12px]', (picked[g.id] ?? []).length < g.min ? 'font-medium text-[var(--ro-warn)]' : 'text-[var(--ro-muted)]')}>{g.min > 0 ? (g.max === 1 ? t('ch.pub.pick_one') : t('ch.pub.pick_min', { n: g.min })) : g.max > 0 ? t('ch.pub.up_to', { n: g.max }) : t('ch.pub.optional')}</span>
            </legend>
            {g.options.map((o) => {
              const on = (picked[g.id] ?? []).includes(o.id);
              return (
                <button key={o.id} type="button" role={g.max === 1 ? 'radio' : 'checkbox'} aria-checked={on} disabled={o.eighty_six} onClick={() => toggle(g, o.id)} className={cn('ro-focus flex min-h-12 w-full min-w-0 cursor-pointer items-center gap-3 rounded-[var(--ro-radius)] border px-3 text-start transition-colors disabled:cursor-default disabled:opacity-45', on ? 'border-[var(--ro-ink)] bg-[var(--ro-active)]' : 'border-[var(--ro-line)] hover:bg-[var(--ro-hover)]')}>
                  <span aria-hidden className={cn('flex size-5 shrink-0 items-center justify-center border-2', g.max === 1 ? 'rounded-full' : 'rounded-[4px]', on ? 'border-[var(--ro-ink)] bg-[var(--ro-ink)]' : 'border-[var(--ro-line-2)]')}>
                    {on && <span className={cn('bg-[var(--ro-on-ink)]', g.max === 1 ? 'size-2 rounded-full' : 'size-2 rounded-[1px]')} />}
                  </span>
                  <span className="ro-wrap min-w-0 flex-1 text-[14px]">
                    {o.name}
                    {o.eighty_six && <span className="ms-2 text-[12px] text-[var(--ro-bad)]">{t('ch.sold_out')}</span>}
                    {o.allergens.length > 0 && <span className="block text-[11px] text-[var(--ro-muted)]">{o.allergens.map((a) => a.name).join(', ')}</span>}
                  </span>
                  {o.delta_minor !== 0 && <span className="ro-mono shrink-0 text-[13px] text-[var(--ro-ink-2)]">+{money(o.delta_minor, menu.currency)}</span>}
                </button>
              );
            })}
          </fieldset>
        ))}
        <label className="flex flex-col gap-1.5">
          <span className="text-[12px] font-medium text-[var(--ro-ink-2)]">{t('ch.pub.note')}</span>
          <Textarea value={note} onChange={(e) => setNote(e.target.value.slice(0, 200))} aria-label={t('ch.pub.note')} minRows={1} />
        </label>
      </div>
    </BottomSheet>
  );
}

/** The price of a cart line from the menu (the server prices it again). */
export function linePrice(l: CartLine, menu: PubMenu): number {
  const it = menu.items.find((x) => x.id === l.item);
  if (it === undefined) return 0;
  const byGroup: Record<string, number> = {};
  let extra = 0;
  for (const m of l.mods) {
    const g = menu.groups.find((x) => x.id === m.group);
    const o = g?.options.find((x) => x.id === m.option);
    const n = byGroup[m.group] ?? 0;
    byGroup[m.group] = n + 1;
    if (g !== undefined && n >= g.free) extra += o?.delta_minor ?? 0;
  }
  return (it.price_minor + extra) * l.qty;
}

export function modNames(l: CartLine, menu: PubMenu): string {
  return l.mods
    .map((m) => menu.groups.find((g) => g.id === m.group)?.options.find((o) => o.id === m.option)?.name ?? '')
    .filter((x) => x !== '')
    .join(', ');
}

/** The cart bar at the foot of the screen. */
export function CartBar({ count, total, currency, label, onClick, disabled }: { count: number; total: number; currency: string; label: string; onClick: () => void; disabled?: boolean | undefined }): React.JSX.Element | null {
  if (count === 0) return null;
  return (
    <div className="fixed inset-x-0 bottom-0 z-20 border-t border-[var(--ro-line)] bg-[var(--ro-page)] px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3">
      <div className="mx-auto flex max-w-[560px]">
        <Button variant="primary" size="lg" className="w-full justify-between" onClick={onClick} disabled={disabled}>
          <span className="ro-mono rounded-[4px] bg-[color-mix(in_srgb,var(--ro-on-ink),transparent_80%)] px-1.5 text-[13px]">{count}</span>
          <span>{label}</span>
          <span className="ro-mono">{money(total, currency)}</span>
        </Button>
      </div>
    </div>
  );
}
