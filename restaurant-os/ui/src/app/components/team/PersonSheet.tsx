/**
 * One person from the schedule: their week (hours, cost, warnings), their
 * availability, their time off this week, and under More options their
 * work terms (birth date for the minor rules, contract hours, overtime
 * exemption) and, with full Team access, their hourly rate.
 */
import { useEffect, useState } from 'react';
import { Button, Checkbox, DayPicker, Disclosure, Field, Input, MoneyInput, Panel, Sheet, SheetHeader, Tag } from '../ui.tsx';
import { PhotoEdit, StaffAvatar } from './StaffPhoto.tsx';
import { op } from '../../lib/api.ts';
import { fmtRange } from '../../lib/format.ts';
import { t, tn } from '../../lib/i18n.ts';
import { act, useOp } from '../../lib/live.ts';
import { AvailabilityEditor, fullWeek } from './Availability.tsx';
import { TEAM_READS } from './types.ts';
import type { AvailabilityRow, Person, WeekData } from './types.ts';
import { WarnList, hrs, money } from './util.tsx';

export function PersonSheet({ person, data, onClose }: { person: Person | null; data: WeekData; onClose: () => void }): React.JSX.Element {
  const live = useOp<AvailabilityRow>('availability.get', { staff: person?.id }, TEAM_READS, { skip: person === null, name: 'team.person' });
  const [weekly, setWeekly] = useState(fullWeek(null));
  const [birth, setBirth] = useState('');
  const [contract, setContract] = useState('');
  const [exempt, setExempt] = useState(false);
  const [rate, setRate] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const a = live.data;
  useEffect(() => {
    if (a === null || person === null || a.staff !== person.id) return;
    setWeekly(fullWeek(a.weekly));
    setBirth(a.terms?.birth_day ?? '');
    setContract(a.terms !== null && a.terms.contract_week_min > 0 ? String(a.terms.contract_week_min / 60) : '');
    setExempt(a.terms?.ot_exempt ?? false);
  }, [a, person]);
  useEffect(() => setRate(person?.rate_minor ?? null), [person]);
  const shifts = person !== null ? data.shifts.filter((s) => s.staff === person.id) : [];
  const warnings = shifts.flatMap((s) => s.warnings).filter((w, i, all) => all.findIndex((x) => x.code === w.code) === i);
  const save = async (): Promise<void> => {
    if (person === null) return;
    setBusy(true);
    const r = await act(
      [],
      async () => {
        await op('availability.save', { staff: person.id, weekly });
        await op('team.terms-save', { staff: person.id, birth_day: birth, contract_week_min: contract === '' ? 0 : Math.round(Number(contract) * 60), ot_exempt: exempt });
        if (data.can.pay && rate !== null && rate !== person.rate_minor) await op('staff.update', { staff: person.id, pay: { type: 'hourly', rate_minor: rate, currency: data.outlet.currency } });
        return true;
      },
      TEAM_READS,
    );
    setBusy(false);
    if (r !== null) onClose();
  };
  return (
    <Sheet open={person !== null} onClose={onClose} label={person?.display_name ?? ''} width={520}>
      {person !== null && (
        <>
          <SheetHeader
            title={
              <span className="flex min-w-0 items-center gap-2">
                <StaffAvatar id={person.id} name={person.display_name} colour={person.colour} photo={person.photo} size={28} />
                <span className="ro-wrap min-w-0">{person.display_name}</span>
                {person.role !== null && <Tag tone="faint">{person.role.name}</Tag>}
              </span>
            }
            onClose={onClose}
          />
          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
            <PhotoEdit staff={person} />
            <Panel index="01" label={t('tm.ps.week', { range: fmtRange(data.days[0] ?? '', data.days[6] ?? '') })}>
              <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
                <span className="inline-flex items-baseline gap-1.5">
                  <span className="ro-mono ro-num text-[15px] font-semibold">{hrs(person.paid_min)}</span>
                  <span className="ro-label">{tn('tm.ps.in_shifts', shifts.length)}</span>
                </span>
                {person.cost_minor !== undefined && (
                  <span className="inline-flex items-baseline gap-1.5">
                    <span className="ro-mono ro-num text-[15px] font-semibold">{money(person.cost_minor, data.outlet.currency)}</span>
                    <span className="ro-label">{t('tm.strip.cost')}</span>
                  </span>
                )}
                {!person.has_rate && data.can.cost && <Tag tone="warn">{t('tm.ps.no_rate')}</Tag>}
              </div>
              {warnings.length > 0 && <WarnList list={warnings} className="mt-3" />}
            </Panel>
            <Panel index="02" label={t('tm.ps.availability')}>
              <AvailabilityEditor value={weekly} onChange={setWeekly} disabled={!data.can.edit} />
            </Panel>
            {person.time_off.length > 0 && (
              <Panel index="03" label={t('tm.ps.time_off')}>
                <ul className="flex flex-col gap-1.5">
                  {person.time_off.map((o) => (
                    <li key={o.id} className="flex items-center gap-2 text-[13px]">
                      <span className="ro-mono ro-num">{fmtRange(o.from, o.to)}</span>
                      <Tag tone={o.status === 'approved' ? 'good' : 'warn'}>{t('tm.off.status.' + o.status)}</Tag>
                    </li>
                  ))}
                </ul>
              </Panel>
            )}
            {data.can.edit && (
              <Disclosure>
                <div className="flex flex-col gap-3">
                  <Field label={t('tm.ps.birth')} help={t('tm.ps.birth_help')}>
                    <DayPicker value={birth} onChange={setBirth} label={t('tm.ps.birth')} clearable />
                  </Field>
                  <Field label={t('tm.ps.contract')} unit={t('tm.ps.hours_week')}>
                    <Input type="number" min={0} max={80} value={contract} onChange={(e) => setContract(e.target.value)} />
                  </Field>
                  <Checkbox checked={exempt} onChange={setExempt} label={t('tm.ps.exempt')} />
                  {data.can.pay && (
                    <Field label={t('tm.ps.rate')} unit={t('tm.ps.per_hour')}>
                      <MoneyInput value={rate} onChange={setRate} currency={data.outlet.currency} label={t('tm.ps.rate')} />
                    </Field>
                  )}
                </div>
              </Disclosure>
            )}
          </div>
          {data.can.edit && (
            <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-[var(--ro-line)] px-4 py-3">
              <Button onClick={onClose}>{t('ui.cancel')}</Button>
              <Button variant="primary" onClick={() => void save()} busy={busy}>
                {t('ui.save')}
              </Button>
            </footer>
          )}
        </>
      )}
    </Sheet>
  );
}
