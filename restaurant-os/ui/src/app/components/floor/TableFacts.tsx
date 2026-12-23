/**
 * A table in words, one icon per fact, so nobody has to decode a floor
 * readout: how many guests and since when, how many courses went to the
 * kitchen, the dishes waiting on the pass, the running total and the server
 * (a free table: its seats; a dirty or blocked one: since when and why).
 * The floor's hover card and the table rail both show it (the floor itself
 * draws only the name, guests and minutes); OrderLines is what is on the
 * table, dish by dish (the rail).
 */
import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Armchair, Ban, BellRing, CalendarClock, Check, ChefHat, Clock3, Flame, PauseCircle, SprayCan, UserRound, Users, Wallet } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { ms, time } from '../../lib/format.ts';
import { t, tn } from '../../lib/i18n.ts';
import { formatMoney } from '../../lib/money.ts';
import type { CheckLine } from '../register/types.ts';
import { StaffAvatar } from '../team/StaffPhoto.tsx';
import { elapsed } from './status.ts';
import type { LiveLayer, StaffBadge, TableState } from './types.ts';

function Fact({ icon: Icon, children, tone }: { icon: LucideIcon; children: ReactNode; tone?: 'good' | 'muted' | undefined }): React.JSX.Element {
  return (
    <li className={cn('flex min-h-7 items-center gap-2.5 text-[13px] leading-5', tone === 'good' && 'font-medium text-[var(--ro-good)]', tone === 'muted' && 'text-[var(--ro-muted)]')}>
      <Icon size={15} strokeWidth={1.9} aria-hidden className={cn('shrink-0', tone === undefined && 'text-[var(--ro-ink-2)]')} />
      <span className="ro-wrap min-w-0 flex-1">{children}</span>
    </li>
  );
}

export function TableFacts({ l, staff, now, currency, owner, className }: { l: LiveLayer; staff: Record<string, StaffBadge>; now: number; currency: string; owner?: string | undefined; className?: string | undefined }): React.JSX.Element {
  const state: TableState = l.state ?? 'free';
  const check = l.check ?? null;
  const ownerId = check !== null && check.staff !== '' ? check.staff : (owner ?? l.owner ?? '');
  const who = ownerId !== '' ? staff[ownerId] : undefined;
  return (
    <ul className={cn('flex flex-col', className)}>
      {check !== null ? (
        <>
          <Fact icon={Users}>{tn('service.guests_n', l.covers ?? check.covers)}</Fact>
          <Fact icon={Clock3}>{t('service.seated_ago', { time: elapsed(ms(check.opened_at), now), clock: time(check.opened_at) })}</Fact>
          {check.courses_total > 0 ? (
            <Fact icon={ChefHat}>{t('service.courses_sent', { fired: check.courses_fired, total: check.courses_total })}</Fact>
          ) : (
            <Fact icon={ChefHat} tone="muted">
              {check.lines > 0 ? t('service.nothing_sent') : t('service.nothing_ordered')}
            </Fact>
          )}
          {check.ready > 0 && (
            <Fact icon={BellRing} tone="good">
              {tn('service.ready_dishes', check.ready)}
            </Fact>
          )}
          <Fact icon={Wallet}>
            <span className="ro-mono ro-num">{formatMoney(check.total_minor, currency)}</span>
          </Fact>
        </>
      ) : state === 'dirty' ? (
        <Fact icon={SprayCan}>{l.status_at ? t('service.needs_cleaning_for', { time: elapsed(ms(l.status_at), now) }) : t('service.needs_cleaning')}</Fact>
      ) : state === 'blocked' ? (
        <Fact icon={Ban}>{l.status_note !== undefined && l.status_note !== '' ? l.status_note : stateWord(state)}</Fact>
      ) : state === 'reserved' ? (
        <Fact icon={CalendarClock}>{t('service.reserved_soon')}</Fact>
      ) : null}
      {check === null && <Fact icon={Armchair}>{tn('service.seats_n', l.seats)}</Fact>}
      {who !== undefined ? (
        <li className="flex min-h-7 items-center gap-2.5 text-[13px]">
          <StaffAvatar id={who.id} name={who.display_name} colour={who.colour} photo={who.photo} size={18} />
          <span className="min-w-0 truncate">{who.display_name}</span>
        </li>
      ) : (
        check !== null && <Fact icon={UserRound} tone="muted">{t('service.no_server')}</Fact>
      )}
    </ul>
  );
}

function stateWord(s: TableState): string {
  return t(`service.state.${s}`);
}

const LINE_LOOK: Record<'held' | 'fired' | 'ready' | 'served', { icon: LucideIcon; tone: string }> = {
  held: { icon: PauseCircle, tone: 'text-[var(--ro-muted)]' },
  fired: { icon: Flame, tone: 'text-[var(--ro-warn)]' },
  ready: { icon: BellRing, tone: 'text-[var(--ro-good)]' },
  served: { icon: Check, tone: 'text-[var(--ro-muted)]' },
};
const SHOW_LINES = 8;

/** What is on a table's check (checks.get, voids left out), each dish with where it is: not sent, cooking, ready on the pass, served. */
export function OrderLines({ lines }: { lines: CheckLine[] }): React.JSX.Element | null {
  if (lines.length === 0) return null;
  const shown = lines.slice(0, SHOW_LINES);
  return (
    <div>
      <div className="ro-label pb-1">{tn('service.on_table_n', lines.length)}</div>
      <ul className="flex flex-col">
        {shown.map((x) => {
          const look = LINE_LOOK[x.state as keyof typeof LINE_LOOK] ?? LINE_LOOK.held;
          const Icon = look.icon;
          return (
            <li key={x.id} className="flex min-h-7 items-center gap-2 border-t border-[var(--ro-hair)] text-[13px] first:border-t-0">
              <span className="ro-mono ro-num w-6 shrink-0 text-[12px] text-[var(--ro-muted)]">{x.qty > 1 ? `${x.qty}×` : ''}</span>
              <span className={cn('min-w-0 flex-1 truncate', x.state === 'served' && 'text-[var(--ro-ink-2)]')}>{x.name}</span>
              <span className={cn('inline-flex shrink-0 items-center gap-1 text-[12px]', look.tone)} title={t(`service.line.${x.state}`)}>
                <Icon size={13} strokeWidth={2} aria-hidden />
                {t(`service.line.${x.state}`)}
              </span>
            </li>
          );
        })}
      </ul>
      {lines.length > SHOW_LINES && <div className="pt-1 text-[12px] text-[var(--ro-muted)]">{t('service.more_lines', { n: lines.length - SHOW_LINES })}</div>}
    </div>
  );
}
