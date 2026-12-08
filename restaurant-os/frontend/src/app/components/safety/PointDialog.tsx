/**
 * Add or change a temperature point: a name, its kind (six big choices),
 * the safe limit (filled from the outlet country's rules when a source gives
 * one, empty otherwise: the owner sets theirs), how often a reading is due.
 * The unit and a note sit under "More options".
 */
import { useMemo, useState } from 'react';
import { Archive } from 'lucide-react';
import { errMessage, op } from '../../lib/api.ts';
import { t } from '../../lib/i18n.ts';
import { changed, useOp } from '../../lib/live.ts';
import { useOutlet } from '../../lib/auth.tsx';
import { toast } from '../../lib/toast.ts';
import { Button, ChoiceTiles, Dialog, Disclosure, Field, Input, Notice, Segmented, Select, Textarea, confirmAsk } from '../ui.tsx';
import { POINT_ICON, READS } from './bits.tsx';
import type { Point, PointKind, PointsAnswer, Unit } from './types.ts';

const KINDS: PointKind[] = ['fridge', 'freezer', 'hot_hold', 'cooling', 'delivery', 'other'];
const EVERY = [120, 240, 360, 720, 0];

function numText(v: number | null | undefined): string {
  return v === null || v === undefined ? '' : String(v);
}

function parse(s: string): number | null | 'bad' {
  const x = s.trim().replace(',', '.');
  if (x === '') return null;
  const n = Number(x);
  return Number.isFinite(n) ? n : 'bad';
}

export function PointDialog({ point, onClose }: { point: Point | null; onClose: () => void }): React.JSX.Element {
  const { id: outlet } = useOutlet();
  const meta = useOp<PointsAnswer>('temps.points', { outlet }, READS.temps, { keep: true, name: 'safety.points' });
  const [name, setName] = useState(point?.name ?? '');
  const [kind, setKind] = useState<PointKind | ''>(point?.kind ?? '');
  const [unit, setUnit] = useState<Unit | ''>(point?.unit ?? '');
  const [min, setMin] = useState(numText(point?.min));
  const [max, setMax] = useState(numText(point?.max));
  const [every, setEvery] = useState(String(point?.every_min ?? 240));
  const [note, setNote] = useState(point?.note ?? '');
  const [touched, setTouched] = useState(point !== null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const u: Unit = unit !== '' ? unit : (meta.data?.unit ?? 'c');
  const dflt = kind !== '' && meta.data !== null ? meta.data.defaults[kind][u] : null;
  const pick = (k: PointKind): void => {
    setKind(k);
    if (!touched && meta.data !== null) {
      const d = meta.data.defaults[k][u];
      setMin(numText(d.min));
      setMax(numText(d.max));
    }
    if (point === null) setEvery(k === 'fridge' || k === 'freezer' || k === 'hot_hold' ? '240' : '0');
  };
  const minN = parse(min);
  const maxN = parse(max);
  const hot = kind === 'hot_hold';
  const limitErr = minN === 'bad' || maxN === 'bad' ? t('safety.point.bad_number') : minN !== null && maxN !== null && minN > maxN ? t('safety.point.min_above') : null;
  const noLimit = kind !== '' && minN === null && maxN === null;
  const ok = name.trim() !== '' && kind !== '' && limitErr === null && !noLimit;
  const unknownHint = useMemo(() => (dflt !== null && dflt.min === null && dflt.max === null ? t('safety.point.no_rule') : dflt !== null && !dflt.verified ? t('safety.point.unverified') : undefined), [dflt]);
  const save = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await op('temps.point-save', { point: point?.id, outlet: point === null ? outlet : undefined, name: name.trim(), kind, unit: u, min: minN === null ? '' : minN, max: maxN === null ? '' : maxN, every_min: Number(every), note }, { quiet: true });
      changed(...READS.temps);
      toast.success(point === null ? t('safety.point.added') : t('safety.point.saved'));
      onClose();
    } catch (err) {
      setError(errMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const archive = async (): Promise<void> => {
    if (point === null || !(await confirmAsk(t('safety.point.archive_q', { name: point.name }), t('safety.point.archive')))) return;
    try {
      await op('temps.point-archive', { point: point.id });
      changed(...READS.temps);
      onClose();
    } catch {
      /* the toast says why */
    }
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={point === null ? t('safety.point.new') : point.name}
      width={520}
      footer={
        <>
          {point !== null && (
            <Button variant="danger" icon={Archive} onClick={() => void archive()} className="me-auto">
              {t('safety.point.archive')}
            </Button>
          )}
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" busy={busy} disabled={!ok} onClick={() => void save()}>
            {point === null ? t('safety.point.add') : t('ui.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label={t('safety.point.name')}>
          <Input autoFocus={point === null} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder={t('safety.point.name_ph')} aria-label={t('safety.point.name')} />
        </Field>
        <Field label={t('safety.point.kind')}>
          <ChoiceTiles value={kind} onChange={pick} label={t('safety.point.kind')} options={KINDS.map((k) => ({ value: k, label: t(`safety.kind.${k}`), icon: POINT_ICON[k] }))} />
        </Field>
        {kind !== '' && (
          <div className="grid grid-cols-2 gap-3">
            <Field label={hot ? t('safety.point.min_hot') : t('safety.point.min')} unit={`°${u.toUpperCase()}`} help={!hot ? t('safety.point.min_help') : unknownHint}>
              <Input inputMode="decimal" value={min} onChange={(e) => (setMin(e.target.value), setTouched(true))} aria-label={t('safety.point.min')} className="ro-mono" />
            </Field>
            <Field label={hot ? t('safety.point.max_hot') : t('safety.point.max')} unit={`°${u.toUpperCase()}`} help={hot ? undefined : unknownHint} error={limitErr}>
              <Input inputMode="decimal" value={max} onChange={(e) => (setMax(e.target.value), setTouched(true))} aria-label={t('safety.point.max')} className="ro-mono" />
            </Field>
          </div>
        )}
        {noLimit && <Notice tone="warn">{t('safety.point.need_limit')}</Notice>}
        <Field label={t('safety.point.every')}>
          <Select value={every} onChange={(e) => setEvery(e.target.value)} aria-label={t('safety.point.every')}>
            {(EVERY.includes(Number(every)) ? EVERY : [Number(every), ...EVERY]).map((m) => (
              <option key={m} value={String(m)}>
                {m === 0 ? t('safety.point.every_none') : m % 60 === 0 ? t('safety.point.every_h', { n: m / 60 }) : t('safety.point.every_m', { n: m })}
              </option>
            ))}
          </Select>
        </Field>
        <Disclosure>
          <div className="flex flex-col gap-3">
            <Field label={t('safety.point.unit')}>
              <Segmented value={u} onChange={(v) => setUnit(v)} label={t('safety.point.unit')} options={[{ value: 'c', label: '°C' }, { value: 'f', label: '°F' }]} />
            </Field>
            <Field label={t('safety.point.note')} optional>
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} aria-label={t('safety.point.note')} />
            </Field>
          </div>
        </Disclosure>
        {error !== null && <Notice tone="bad">{error}</Notice>}
      </div>
    </Dialog>
  );
}
