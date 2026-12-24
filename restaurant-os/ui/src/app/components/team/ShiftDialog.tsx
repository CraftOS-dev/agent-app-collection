/**
 * Add or change a shift: the person (or an open shift), the day, the start
 * and the end; the break, role, station and note under More options. The
 * break follows the rules until someone sets it. An existing shift shows
 * its warnings and can be removed.
 */
import { useEffect, useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Button, DayPicker, Dialog, Disclosure, Field, Input, Picker, Select, Textarea } from '../ui.tsx';
import type { PickItem } from '../ui.tsx';
import { op } from '../../lib/api.ts';
import { fmtDay } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { act, drop, patch } from '../../lib/live.ts';
import { TEAM_READS } from './types.ts';
import type { Shift, WeekData } from './types.ts';
import { dur, span, WarnList } from './util.tsx';

export interface ShiftDraft {
  shift?: Shift | undefined;
  staff: string;
  day: string;
  start: string;
  end: string;
}

export function ShiftDialog({ draft, data, onClose }: { draft: ShiftDraft | null; data: WeekData; onClose: () => void }): React.JSX.Element {
  const editing = draft?.shift !== undefined;
  const [staff, setStaff] = useState('');
  const [day, setDay] = useState('');
  const [start, setStart] = useState('09:00');
  const [end, setEnd] = useState('17:00');
  const [brk, setBrk] = useState('');
  const [role, setRole] = useState('');
  const [station, setStation] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (draft === null) return;
    setStaff(draft.staff);
    setDay(draft.day);
    setStart(draft.start);
    setEnd(draft.end);
    setBrk(draft.shift !== undefined ? String(draft.shift.break_min) : '');
    setRole(draft.shift?.role ?? '');
    setStation(draft.shift?.station ?? '');
    setNote(draft.shift?.note ?? '');
    setErr(null);
  }, [draft]);
  const people: PickItem[] = useMemo(() => [{ value: '', label: t('tm.open_shift') }, ...data.people.filter((p) => !p.away).map((p) => ({ value: p.id, label: p.display_name, sub: p.role?.name ?? '', colour: p.colour, person: true }))], [data.people]);
  const length = start !== '' && end !== '' && start !== end ? span(start, end) : 0;
  const valid = day !== '' && /^\d{2}:\d{2}$/.test(start) && /^\d{2}:\d{2}$/.test(end) && length > 0 && length <= 16 * 60;
  const save = async (): Promise<void> => {
    if (!valid) {
      setErr(t('tm.shift_invalid'));
      return;
    }
    setBusy(true);
    setErr(null);
    const params: Record<string, string | number> = { staff, day, start, end };
    if (brk !== '') params['break_min'] = Number(brk);
    if (role !== '') params['role'] = role;
    params['station'] = station;
    params['note'] = note;
    const id = draft?.shift?.id;
    const r = id !== undefined ? await act([patch(id, { staff, day, start, end })], () => op('roster.update', { shift: id, ...params }), TEAM_READS) : await act([], () => op('roster.add', { outlet: data.outlet.id, ...params }), TEAM_READS);
    setBusy(false);
    if (r !== null) onClose();
  };
  const remove = async (): Promise<void> => {
    const id = draft?.shift?.id;
    if (id === undefined) return;
    setBusy(true);
    const r = await act([drop(id)], () => op('roster.remove', { shift: id }), TEAM_READS);
    setBusy(false);
    if (r !== null) onClose();
  };
  return (
    <Dialog
      open={draft !== null}
      onClose={onClose}
      title={editing ? t('tm.shift_edit') : t('tm.shift_add')}
      width={460}
      footer={
        <>
          {editing && data.can.edit && (
            <Button variant="danger" icon={Trash2} onClick={() => void remove()} disabled={busy} className="me-auto">
              {t('tm.remove')}
            </Button>
          )}
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" onClick={() => void save()} busy={busy} disabled={!data.can.edit}>
            {editing ? t('ui.save') : t('tm.shift_add_btn')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label={t('tm.person')}>
          <Picker value={staff} onChange={(v) => setStaff(v)} items={people} label={t('tm.person')} />
        </Field>
        <Field label={t('tm.day')}>
          <DayPicker value={day} onChange={setDay} label={t('tm.day')} weekStart={data.week_start} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('tm.start')}>
            <Input type="time" value={start} onChange={(e) => setStart(e.target.value)} aria-label={t('tm.start')} data-field="start" />
          </Field>
          <Field label={t('tm.end')} unit={length > 0 ? dur(length) : undefined}>
            <Input type="time" value={end} onChange={(e) => setEnd(e.target.value)} aria-label={t('tm.end')} data-field="end" />
          </Field>
        </div>
        {draft?.shift !== undefined && draft.shift.warnings.length > 0 && <WarnList list={draft.shift.warnings} className="rounded-[var(--ro-radius-sm)] border border-[var(--ro-line)] bg-[var(--ro-sunk)] p-2.5" />}
        <Disclosure summary={brk !== '' ? t('tm.break_n', { n: brk }) : undefined}>
          <div className="flex flex-col gap-3">
            <Field label={t('tm.break')} unit={t('tm.minutes')} help={t('tm.break_help')}>
              <Input type="number" min={0} max={240} value={brk} placeholder={t('tm.break_rules')} onChange={(e) => setBrk(e.target.value)} />
            </Field>
            <Field label={t('tm.role')}>
              <Select value={role} onChange={(e) => setRole(e.target.value)} aria-label={t('tm.role')}>
                <option value="">{t('tm.role_person')}</option>
                {data.roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('tm.station')} optional>
              <Input value={station} maxLength={60} onChange={(e) => setStation(e.target.value)} />
            </Field>
            <Field label={t('tm.note')} optional>
              <Textarea value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} />
            </Field>
          </div>
        </Disclosure>
        {err !== null && (
          <span className="text-[12px] text-[var(--ro-bad)]" role="alert">
            {err}
          </span>
        )}
        {day !== '' && <span className="sr-only">{fmtDay(day, { weekday: true })}</span>}
      </div>
    </Dialog>
  );
}
