/**
 * The tools at the end of every page header: search (Ctrl K) and the
 * notifications bell.
 */
import { useCallback, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Bell, BellOff, Search } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { op } from '../../lib/api.ts';
import { ago, fmtDay, fmtRange, outletLocale } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { kindLabel } from '../../lib/kinds.ts';
import { act, patch, useOp } from '../../lib/live.ts';
import { Button, Empty, IconButton, Kbd, Money, Popover, Spinner } from '../ui.tsx';
import type { ItemFact } from '../ui.tsx';
import { openSearch } from './SearchPalette.tsx';

export interface Notification {
  id: string;
  kind: string;
  title: string;
  body: string;
  /** Structured facts; the body (plain text for email and the CLI) shows only when there are none. */
  facts?: ItemFact[] | undefined;
  link: string;
  read: boolean;
  created: string;
}

/** A notification's one fact line: at most three short facts, formatted. */
function metaParts(n: Notification): ReactNode[] {
  const parts: ReactNode[] = [];
  for (const f of n.facts ?? []) {
    if (parts.length >= 3) break;
    const label = f.label ?? '';
    if (f.type === 'day') {
      if (String(f.value ?? '') === '') continue;
      parts.push(
        <>
          {label !== '' ? label + ' ' : ''}
          <span className="ro-mono">{fmtDay(String(f.value ?? ''))}</span>
        </>,
      );
    } else if (f.type === 'range') parts.push(<span className="ro-mono">{fmtRange(f.from ?? '', f.to ?? '')}</span>);
    else if (f.type === 'money') parts.push(<Money minor={typeof f.amount_minor === 'number' ? f.amount_minor : null} currency={f.currency ?? ''} />);
    else if (f.type === 'state') {
      const v = String(f.value ?? '').replace(/[_-]+/g, ' ');
      if (v !== '') parts.push(v.charAt(0).toUpperCase() + v.slice(1));
    } else if (f.type === 'number') {
      const x = Number(f.value);
      const text = Number.isFinite(x) ? x.toLocaleString(outletLocale(), { maximumFractionDigits: 2 }) : String(f.value ?? '');
      parts.push(f.unit !== undefined && f.unit !== '' ? `${text} ${f.unit}` : label !== '' ? `${label} ${text}` : text);
    } else if (f.key === 'kind') {
      if (String(f.value ?? '') !== '') parts.push(kindLabel(String(f.value)));
    } else {
      const v = String(f.value ?? '').trim();
      if (v !== '' && v.length <= 40) parts.push(v);
    }
  }
  return parts;
}

function NotificationRow({ n, onOpen }: { n: Notification; onOpen: (n: Notification) => void }): React.JSX.Element {
  const parts = metaParts(n);
  return (
    <li>
      <button type="button" onClick={() => onOpen(n)} className="ro-focus grid w-full grid-cols-[6px_minmax(0,1fr)_auto] items-start gap-x-2.5 px-3 py-2.5 text-start transition-colors hover:bg-[var(--ro-hover)]">
        <span aria-hidden className={cn('mt-[6px] size-1.5 rounded-full', n.read ? 'bg-transparent' : 'bg-[var(--ro-rh)]')} />
        <span className="min-w-0">
          <span title={n.title} className={cn('block truncate text-[13px] leading-[18px]', n.read ? 'text-[var(--ro-ink-2)]' : 'font-medium text-[var(--ro-ink)]')}>
            {n.title}
          </span>
          {parts.length > 0 ? (
            <span className="mt-0.5 block truncate text-[12px] leading-4 text-[var(--ro-muted)]">
              {parts.map((p, i) => (
                <span key={i}>
                  {i > 0 && <span aria-hidden className="mx-1.5 text-[var(--ro-faint)]">{'·'}</span>}
                  {p}
                </span>
              ))}
            </span>
          ) : (
            n.body !== '' && <span className="mt-0.5 block truncate text-[12px] leading-4 text-[var(--ro-muted)]">{n.body}</span>
          )}
        </span>
        <span className="ro-label whitespace-nowrap leading-[18px]">{ago(n.created)}</span>
      </button>
    </li>
  );
}

type NotificationList = { notifications: Notification[]; unread: number };

function NotificationPanel({ live, onClose }: { live: { data: NotificationList | null }; onClose: () => void }): React.JSX.Element {
  const list = live.data?.notifications ?? null;
  const unread = list?.filter((n) => !n.read).length ?? 0;
  const open = (n: Notification): void => {
    if (!n.read) void act([patch(n.id, { read: true })], () => op('notifications.read', { notification: n.id }, { quiet: true }), ['notifications']);
    if (n.link !== '') {
      onClose();
      window.location.hash = n.link.startsWith('#') ? n.link.slice(1) : n.link;
    }
  };
  return (
    <div className="flex flex-col">
      <div className="flex h-10 items-center gap-2 border-b border-[var(--ro-hair)] pe-1.5 ps-3">
        <span className="ro-label flex-1">{t('notify.title')}</span>
        {unread > 0 && (
          <Button size="sm" variant="ghost" onClick={() => void act(list?.filter((n) => !n.read).map((n) => patch(n.id, { read: true })) ?? [], () => op('notifications.read-all', {}, { quiet: true }), ['notifications'])}>
            {t('notify.mark_all')}
          </Button>
        )}
      </div>
      {list === null ? (
        <div className="flex h-24 items-center justify-center text-[var(--ro-muted)]">
          <Spinner />
        </div>
      ) : list.length === 0 ? (
        <Empty icon={BellOff} title={t('notify.none')} className="py-8" />
      ) : (
        <ul className="ro-scroll max-h-[380px] divide-y divide-[var(--ro-hair)] overflow-y-auto">
          {list.map((n) => (
            <NotificationRow key={n.id} n={n} onOpen={open} />
          ))}
        </ul>
      )}
    </div>
  );
}

function BellButton(): React.JSX.Element {
  const live = useOp<NotificationList>('notifications.list', { limit: 30 }, ['notifications'], { name: 'shell.notifications' });
  const unread = live.data?.unread ?? live.data?.notifications.filter((n) => !n.read).length ?? 0;
  const ref = useRef<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return (
    <span className="relative inline-flex">
      <IconButton ref={ref} icon={Bell} label={unread > 0 ? t('notify.title_n', { n: unread }) : t('notify.title')} active={open} onClick={() => setOpen((v) => !v)} />
      {unread > 0 && <span aria-hidden className="pointer-events-none absolute end-1 top-1 size-2 rounded-full bg-[var(--ro-rh)] ring-2 ring-[var(--ro-page)]" />}
      <Popover anchor={ref} open={open} onClose={close} align="end" width={360} label={t('notify.title')} className="p-0">
        <NotificationPanel live={live} onClose={close} />
      </Popover>
    </span>
  );
}

export function HeaderTools(): React.JSX.Element {
  return (
    <>
      <button type="button" onClick={openSearch} aria-label={t('search.open')} title={t('search.open')} className="ro-focus hidden h-8 items-center gap-2 rounded-[var(--ro-radius-sm)] border border-[var(--ro-line)] bg-[var(--ro-raised)] pe-1.5 ps-2.5 text-[12px] text-[var(--ro-muted)] transition-colors hover:border-[var(--ro-line-2)] hover:bg-[var(--ro-hover)] hover:text-[var(--ro-ink)] xl:inline-flex">
        <Search size={13} aria-hidden />
        <span className="w-28 text-start">{t('search.short')}</span>
        <Kbd>Ctrl K</Kbd>
      </button>
      <IconButton icon={Search} label={t('search.open')} onClick={openSearch} className="xl:hidden" />
      <BellButton />
    </>
  );
}
