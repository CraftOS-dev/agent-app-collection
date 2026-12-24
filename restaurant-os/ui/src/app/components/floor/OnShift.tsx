/**
 * Who is working now, at the foot of the floor's rail, under the guests'
 * figures (or a strip under the floor on a narrow screen). With Team view: everyone on the clock (clock.board), the
 * manager on duty first, then who serves (with the tables each holds now),
 * then the rest (kitchen, cashier, host), each in their badge colour with
 * their role and since when (a break tagged), then who is late for a shift
 * and who starts within two hours. Without Team view: the people serving
 * tables now, read from the floor itself (no team read is made). A person is
 * a toggle: their tables light up on the floor and the rest dim.
 */
import { AlarmClock, Clock3, Coffee, ShieldCheck, Utensils } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { allowed, useWho } from '../../lib/auth.tsx';
import { time } from '../../lib/format.ts';
import { t, tn } from '../../lib/i18n.ts';
import { useOp } from '../../lib/live.ts';
import { StaffAvatar } from '../team/StaffPhoto.tsx';
import type { LiveFloor, LiveLayer } from './types.ts';

interface OnRow {
  id: string;
  name: string;
  display_name: string;
  colour: number;
  photo?: string | undefined;
  role: { code: string; name: string };
  since: string;
  state: 'in' | 'break';
}
interface ShiftRow {
  staff: string;
  display_name: string;
  colour: number;
  photo?: string | undefined;
  start: string;
  end: string;
  shift: string;
  late_min?: number | undefined;
}
interface ClockBoard {
  day: string;
  on: OnRow[];
  late: ShiftRow[];
  soon: ShiftRow[];
}

export interface Person {
  id: string;
  name: string;
  colour: number;
  photo: string;
  role: string;
  roleCode: string;
  since: string;
  onBreak: boolean;
  tables: number;
}

export interface OnShift {
  people: Person[];
  late: ShiftRow[];
  soon: ShiftRow[];
}

/** The staff member a table belongs to: its check's server, else its section's. */
export function tableOwner(l: LiveLayer): string {
  return l.check?.staff || l.owner || '';
}

const ORDER: Record<string, number> = { manager: 0, owner: 0, server: 1, bartender: 2, host: 3, cashier: 4, expo: 5, cook: 6 };

export function useOnShift(outlet: string, floor: LiveFloor | null): OnShift {
  const who = useWho();
  const team = allowed(who, 'team:view');
  const live = useOp<ClockBoard>('clock.board', { outlet }, ['punches', 'shifts', 'staff'], { skip: !team, keep: true, minGap: 5000, name: 'clock.board' });
  const held = new Map<string, number>();
  for (const l of floor?.items ?? []) if (l.check) held.set(l.check.staff, (held.get(l.check.staff) ?? 0) + 1);
  if (team && live.data !== null) {
    const people = live.data.on.map((p) => ({ id: p.id, name: p.display_name || p.name, colour: p.colour, photo: p.photo ?? '', role: p.role.name, roleCode: p.role.code, since: p.since, onBreak: p.state === 'break', tables: held.get(p.id) ?? 0 }));
    people.sort((a, b) => (ORDER[a.roleCode] ?? 9) - (ORDER[b.roleCode] ?? 9) || b.tables - a.tables || a.name.localeCompare(b.name));
    return { people, late: live.data.late, soon: live.data.soon };
  }
  // Without Team view: who serves tables now, from the floor.
  const people: Person[] = [];
  for (const [id, n] of held) {
    const s = floor?.staff[id];
    if (s === undefined || id === '') continue;
    people.push({ id, name: s.display_name, colour: s.colour, photo: s.photo ?? '', role: '', roleCode: '', since: '', onBreak: false, tables: n });
  }
  people.sort((a, b) => b.tables - a.tables || a.name.localeCompare(b.name));
  return { people, late: [], soon: [] };
}

function Tables({ n }: { n: number }): React.JSX.Element | null {
  if (n === 0) return null;
  return (
    <span className="ro-num inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--ro-line)] bg-[var(--ro-raised)] px-1.5 text-[11px] leading-[18px]">
      <Utensils size={11} aria-hidden />
      {tn('service.tables_n', n)}
    </span>
  );
}

/** The rail's list: one row a person, a toggle that lights up their tables. */
export function OnShiftList({ shift, focus, onFocus, touch }: { shift: OnShift; focus: string | null; onFocus: (id: string | null) => void; touch?: boolean | undefined }): React.JSX.Element | null {
  const { people, late, soon } = shift;
  if (people.length === 0 && late.length === 0 && soon.length === 0) return null;
  return (
    <div>
      <div className="mb-1 flex items-center gap-2">
        <span className="ro-label flex-1">{tn('service.on_shift_n', people.length)}</span>
        {focus !== null && (
          <button type="button" onClick={() => onFocus(null)} className="ro-focus ro-label ro-link cursor-pointer rounded-[3px] hover:!text-[var(--ro-ink)]">
            {t('service.show_everyone')}
          </button>
        )}
      </div>
      <ul className="flex flex-col gap-0.5">
        {people.map((p) => {
          const on = focus === p.id;
          const manager = p.roleCode === 'manager' || p.roleCode === 'owner';
          return (
            <li key={p.id}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => onFocus(on ? null : p.id)}
                className={cn('ro-focus flex w-full cursor-pointer items-center gap-2.5 rounded-[var(--ro-radius-sm)] px-1.5 text-start transition-colors hover:bg-[var(--ro-hover)]', touch === true ? 'min-h-12' : 'min-h-11', on && 'bg-[var(--ro-sunk)] shadow-[inset_0_0_0_1.5px_var(--ro-rh)]')}
              >
                <StaffAvatar id={p.id} name={p.name} colour={p.colour} photo={p.photo} size={26} />
                <span className="min-w-0 flex-1 leading-tight">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-[13px] font-medium">{p.name}</span>
                    {manager && <ShieldCheck size={13} aria-label={t('service.manager_on_duty')} className="shrink-0 text-[var(--ro-ink-2)]" />}
                  </span>
                  <span className="block truncate text-[12px] text-[var(--ro-muted)]">
                    {manager ? t('service.manager_on_duty') : p.role}
                    {p.since !== '' && ` · ${t('service.since_time', { time: time(p.since) })}`}
                  </span>
                </span>
                {p.onBreak ? (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--ro-warn-soft)] px-1.5 text-[11px] font-medium leading-[18px] text-[var(--ro-warn)]">
                    <Coffee size={11} aria-hidden />
                    {t('service.on_break')}
                  </span>
                ) : (
                  <Tables n={p.tables} />
                )}
              </button>
            </li>
          );
        })}
        {late.map((p) => (
          <li key={'late-' + p.shift} className="flex min-h-10 items-center gap-2.5 px-1.5">
            <StaffAvatar id={p.staff} name={p.display_name} colour={p.colour} photo={p.photo} size={26} />
            <span className="min-w-0 flex-1 truncate text-[13px]">{p.display_name}</span>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--ro-bad-soft)] px-1.5 text-[11px] font-medium leading-[18px] text-[var(--ro-bad)]">
              <AlarmClock size={11} aria-hidden />
              {t('service.late_min', { m: p.late_min ?? 0 })}
            </span>
          </li>
        ))}
      </ul>
      {soon.length > 0 && (
        <>
          <div className="ro-label mb-1 mt-3">{t('service.coming_up')}</div>
          <ul className="flex flex-col">
            {soon.map((p) => (
              <li key={'soon-' + p.shift} className="flex min-h-9 items-center gap-2.5 px-1.5 text-[var(--ro-muted)]">
                <span className="opacity-60">
                  <StaffAvatar id={p.staff} name={p.display_name} colour={p.colour} photo={p.photo} size={22} />
                </span>
                <span className="min-w-0 flex-1 truncate text-[13px]">{p.display_name}</span>
                <span className="ro-mono ro-num inline-flex shrink-0 items-center gap-1 text-[12px]">
                  <Clock3 size={12} aria-hidden />
                  {time(p.start)}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

/** The same people in one row above the floor (a screen too narrow for the rail): a chip each, a toggle. */
export function OnShiftStrip({ shift, focus, onFocus, touch }: { shift: OnShift; focus: string | null; onFocus: (id: string | null) => void; touch?: boolean | undefined }): React.JSX.Element | null {
  if (shift.people.length === 0) return null;
  return (
    <div className="ro-scroll flex shrink-0 items-center gap-1.5 overflow-x-auto border-t border-[var(--ro-line)] px-4 py-1.5 md:px-6" role="group" aria-label={tn('service.on_shift_n', shift.people.length)}>
      <span className="ro-label shrink-0 pe-1">{tn('service.on_shift_n', shift.people.length)}</span>
      {shift.people.map((p) => {
        const on = focus === p.id;
        return (
          <button
            key={p.id}
            type="button"
            aria-pressed={on}
            onClick={() => onFocus(on ? null : p.id)}
            className={cn('ro-focus inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border bg-[var(--ro-raised)] py-0.5 pe-2 ps-0.5 text-[12px] transition-colors hover:bg-[var(--ro-hover)]', touch === true && 'min-h-10', on ? 'border-[var(--ro-rh)] shadow-[0_0_0_1px_var(--ro-rh)]' : 'border-[var(--ro-line)]')}
          >
            <StaffAvatar id={p.id} name={p.name} colour={p.colour} photo={p.photo} size={22} />
            <span className="font-medium">{p.name}</span>
            {p.onBreak ? <Coffee size={12} aria-label={t('service.on_break')} className="text-[var(--ro-warn)]" /> : p.tables > 0 && <span className="ro-num text-[var(--ro-muted)]">{tn('service.tables_n', p.tables)}</span>}
          </button>
        );
      })}
    </div>
  );
}
