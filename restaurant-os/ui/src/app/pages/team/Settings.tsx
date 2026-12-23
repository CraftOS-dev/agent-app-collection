/**
 * Team settings: the labour rules of the outlet (its country's pack, the
 * jurisdiction, what is in force), the labour target, the week start and
 * the time clock's geofence. The owner's own rule values and the rules that
 * block publishing sit under More options; a value equal to the pack's is
 * no override.
 */
import { useEffect, useMemo, useState } from 'react';
import { Crosshair, ShieldCheck, ShieldQuestion } from 'lucide-react';
import { TEAM_READS } from '../../components/team/types.ts';
import type { LabourSettings, Rules, WarnCode } from '../../components/team/types.ts';
import { WARN_ICON, dur, targetText } from '../../components/team/util.tsx';
import { Button, Checkbox, Disclosure, Field, Hint, Input, LoadError, Loading, MoneyInput, Panel, PercentInput, Row, Segmented, Select, Tag, Toggle, toast } from '../../components/ui.tsx';
import { op } from '../../lib/api.ts';
import { weekday } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { act, useOp } from '../../lib/live.ts';

type Num = string;

interface Form {
  region: string;
  week_start: number;
  kind: 'pct' | 'splh';
  pct: number | null;
  splh: number | null;
  band: number | null;
  lat: Num;
  lng: Num;
  radius: Num;
  missed: Num;
  max_week: Num;
  max_day: Num;
  rest: Num;
  ot_day: Num;
  ot_day_x: Num;
  ot_week: Num;
  ot_week_x: Num;
  break_after: Num;
  break_min: Num;
  notice: Num;
  notice_pay: boolean;
  minor_age: Num;
  minor_day: Num;
  minor_week: Num;
  minor_end: string;
  blocking: WarnCode[];
}

const h = (m: number | null | undefined): Num => (m === null || m === undefined ? '' : String(Math.round((m / 60) * 100) / 100));
const toMin = (v: Num): number | null => (v.trim() === '' ? null : Math.round(Number(v) * 60));

function formOf(s: LabourSettings): Form {
  const r = s.rules;
  const od = r.ot.find((o) => o.when === 'daily_over');
  const ow = r.ot.find((o) => o.when === 'weekly_over');
  const b = r.breaks.find((x) => !x.paid);
  return {
    region: s.region,
    week_start: s.week_start,
    kind: s.targets.kind,
    pct: s.targets.kind === 'pct' ? s.targets.value : 2800,
    splh: s.targets.kind === 'splh' ? s.targets.value : null,
    band: s.targets.kind === 'pct' ? s.targets.band : 200,
    lat: s.clock.lat === null ? '' : String(s.clock.lat),
    lng: s.clock.lng === null ? '' : String(s.clock.lng),
    radius: String(s.clock.radius_m),
    missed: String(s.clock.missed_after_min),
    max_week: h(r.max_week_min),
    max_day: h(r.max_day_min),
    rest: h(r.min_rest_min),
    ot_day: h(od?.threshold_min),
    ot_day_x: od !== undefined ? String(od.multiplier) : '1.5',
    ot_week: h(ow?.threshold_min),
    ot_week_x: ow !== undefined ? String(ow.multiplier) : '1.5',
    break_after: h(b?.after_min),
    break_min: b !== undefined ? String(b.break_min) : '',
    notice: r.notice_days === null ? '' : String(r.notice_days),
    notice_pay: r.notice_pay,
    minor_age: r.minor !== null ? String(r.minor.under_age) : '',
    minor_day: h(r.minor?.max_day_min),
    minor_week: h(r.minor?.max_week_min),
    minor_end: r.minor?.latest_end ?? '',
    blocking: s.blocking,
  };
}

/** The rules a form describes (only the parts the form shows; the rest of the pack's rules stay). */
function rulesOf(f: Form, base: Rules): Partial<Rules> {
  const ot: Rules['ot'] = [];
  const keepDaily = base.ot.filter((o) => o.when === 'daily_over');
  const keepWeekly = base.ot.filter((o) => o.when === 'weekly_over');
  const d = toMin(f.ot_day);
  const w = toMin(f.ot_week);
  if (d !== null) ot.push({ when: 'daily_over', threshold_min: d, multiplier: Number(f.ot_day_x) || 1.5 }, ...keepDaily.slice(1));
  if (w !== null) ot.push({ when: 'weekly_over', threshold_min: w, multiplier: Number(f.ot_week_x) || 1.5 }, ...keepWeekly.slice(1));
  const ba = toMin(f.break_after);
  const firstUnpaid = base.breaks.findIndex((x) => !x.paid);
  const breaks = base.breaks.slice();
  const was = firstUnpaid >= 0 ? base.breaks[firstUnpaid] : undefined;
  if (ba !== null && f.break_min !== '' && was !== undefined && was.after_min === ba && was.break_min === Number(f.break_min)) {
    /* unchanged: keep the pack's row as it is */
  } else if (ba !== null && f.break_min !== '') {
    const row = { after_min: ba, break_min: Number(f.break_min), paid: false, premium_hours: firstUnpaid >= 0 ? (base.breaks[firstUnpaid]?.premium_hours ?? null) : null };
    if (firstUnpaid >= 0) breaks[firstUnpaid] = row;
    else breaks.unshift(row);
  } else if (firstUnpaid >= 0) breaks.splice(firstUnpaid, 1);
  return {
    max_week_min: toMin(f.max_week),
    max_day_min: toMin(f.max_day),
    min_rest_min: toMin(f.rest),
    ot,
    breaks,
    notice_days: f.notice.trim() === '' ? null : Number(f.notice),
    notice_pay: f.notice_pay,
    minor: f.minor_age.trim() === '' ? null : { under_age: Number(f.minor_age), max_day_min: toMin(f.minor_day), max_week_min: toMin(f.minor_week), latest_end: f.minor_end !== '' ? f.minor_end : null },
  };
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

function RuleLine({ label, value, origin }: { label: string; value: string; origin?: string | undefined }): React.JSX.Element {
  return (
    <div className="flex min-w-0 items-baseline justify-between gap-3 py-1.5 text-[13px]">
      <span className="ro-wrap min-w-0 text-[var(--ro-ink-2)]">{label}</span>
      <span className="flex shrink-0 items-baseline gap-2">
        {origin === 'owner' && <Tag tone="rh">{t('tm.set.yours')}</Tag>}
        <span className="ro-mono ro-num">{value === '' ? t('tm.set.none') : value}</span>
      </span>
    </div>
  );
}

export function TeamSettings({ outlet }: { outlet: string }): React.JSX.Element {
  const live = useOp<LabourSettings>('labour.settings', { outlet }, TEAM_READS, { name: 'team.labour.settings' });
  const s = live.data;
  const [f, setF] = useState<Form | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (s !== null) setF(formOf(s));
  }, [s]);
  const r = s?.rules;
  const lines = useMemo(() => {
    if (r === undefined || s === null) return [];
    const out: { label: string; value: string; origin?: string | undefined }[] = [];
    for (const o of r.ot) out.push({ label: o.when === 'daily_over' ? t('tm.set.ot_day') : t('tm.set.ot_week'), value: t('tm.set.after_x', { h: dur(o.threshold_min), x: String(o.multiplier) }), origin: s.origin['ot'] });
    if (r.ot.length === 0) out.push({ label: t('tm.set.overtime'), value: '' });
    out.push({ label: t('tm.set.max_week'), value: r.max_week_min !== null ? dur(r.max_week_min) : '', origin: s.origin['max_week_min'] });
    out.push({ label: t('tm.set.rest'), value: r.min_rest_min !== null ? dur(r.min_rest_min) : '', origin: s.origin['min_rest_min'] });
    for (const b of r.breaks) out.push({ label: b.paid ? t('tm.set.rest_break') : t('tm.set.meal_break'), value: t('tm.set.break_after', { m: dur(b.break_min), h: dur(b.after_min) }) + (b.premium_hours ? ' · ' + t('tm.set.premium', { h: b.premium_hours }) : ''), origin: s.origin['breaks'] });
    if (r.breaks.length === 0) out.push({ label: t('tm.set.meal_break'), value: '' });
    out.push({ label: t('tm.set.notice'), value: r.notice_days !== null ? t('tm.set.days', { n: r.notice_days }) + (r.notice_pay ? ' · ' + t('tm.set.notice_pay') : '') : '', origin: s.origin['notice_days'] });
    out.push({ label: t('tm.set.minors'), value: r.minor !== null ? t('tm.set.minor_rule', { age: r.minor.under_age }) : '', origin: s.origin['minor'] });
    if (r.holiday !== null) out.push({ label: t('tm.set.holiday'), value: r.holiday.ot_multiplier !== null ?t('tm.set.holiday_x', { x: String(r.holiday.multiplier), o: String(r.holiday.ot_multiplier) }) : t('tm.set.holiday_pay', { x: String(r.holiday.multiplier) }), origin: s.origin['holiday'] });
    return out;
  }, [r, s]);
  if (s === null || f === null) return live.error !== null ? <LoadError message={live.error} onRetry={live.reload} /> : <Loading />;
  const set = (patch: Partial<Form>): void => setF({ ...f, ...patch });
  const locate = (): void => {
    if (!('geolocation' in navigator)) return;
    navigator.geolocation.getCurrentPosition(
      (p) => set({ lat: p.coords.latitude.toFixed(6), lng: p.coords.longitude.toFixed(6) }),
      () => toast.error(t('tm.set.no_location')),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };
  const save = async (): Promise<void> => {
    setBusy(true);
    const want = rulesOf(f, s.rules);
    const overrides: Record<string, unknown> = {};
    const reset: string[] = [];
    for (const [k, v] of Object.entries(want)) {
      if (same(v, (s.pack.rules as unknown as Record<string, unknown>)[k])) reset.push(k);
      else overrides[k] = v;
    }
    const targets = f.kind === 'pct' ? { kind: 'pct', value: f.pct ?? 2800, band: f.band ?? 200 } : { kind: 'splh', value: f.splh ?? 0 };
    const clock: Record<string, unknown> = { radius_m: Number(f.radius) || 46, missed_after_min: Number(f.missed) || 60 };
    if (f.lat.trim() !== '' && f.lng.trim() !== '') {
      clock['lat'] = Number(f.lat);
      clock['lng'] = Number(f.lng);
    } else {
      clock['lat'] = null;
      clock['lng'] = null;
    }
    const res = await act([], () => op('labour.save', { outlet, region: f.region, week_start: f.week_start, targets, clock, rules: overrides, reset, blocking: f.blocking }), TEAM_READS);
    setBusy(false);
    if (res !== null) toast.success(t('tm.set.saved'));
  };
  const edit = s.can.edit;
  return (
    <div className="flex flex-col gap-3">
      <Panel
        index="01"
        label={t('tm.set.rules')}
        aside={
          s.pack.known ? (
            <Tag tone={s.pack.verified ? 'good' : 'warn'} title={s.pack.basis}>
              {s.pack.verified ? <ShieldCheck size={12} aria-hidden className="me-1 inline" /> : <ShieldQuestion size={12} aria-hidden className="me-1 inline" />}
              {s.pack.verified ? t('tm.set.verified') : t('tm.set.unverified')}
            </Tag>
          ) : undefined
        }
      >
        <div className="flex flex-col gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2 text-[13px] font-medium">
            <span className="ro-wrap">{s.pack.known ? s.pack.name : t('tm.set.no_pack')}</span>
            {s.pack.basis !== '' && <Hint text={s.pack.basis + (s.pack.sources.length > 0 ? ' ' + s.pack.sources.map((x) => x.title).join('; ') : '')} />}
          </div>
          {s.regions.length > 0 && (
            <Field label={t('tm.set.region')} help={t('tm.set.region_help')}>
              <Select value={f.region} onChange={(e) => set({ region: e.target.value })} disabled={!edit} aria-label={t('tm.set.region')}>
                <option value="">{t('tm.set.region_none')}</option>
                {s.regions.map((x) => (
                  <option key={x.code} value={x.code}>
                    {x.name}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <div className="divide-y divide-[var(--ro-hair)]" data-rules="">
            {lines.map((l) => (
              <RuleLine key={l.label + l.value} label={l.label} value={l.value} origin={l.origin} />
            ))}
          </div>
        </div>
      </Panel>

      <Panel index="02" label={t('tm.set.target')} aside={<span className="ro-label">{targetText(s.targets, s.currency)}</span>}>
        <div className="flex flex-col gap-3">
          <Segmented<'pct' | 'splh'> value={f.kind} onChange={(v) => set({ kind: v })} label={t('tm.target_kind')} options={[{ value: 'pct', label: t('tm.strip.pct') }, { value: 'splh', label: t('tm.strip.splh') }]} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {f.kind === 'pct' ? (
              <>
                <Field label={t('tm.target_pct')} help={t('tm.target_pct_help')}>
                  <PercentInput value={f.pct} onChange={(v) => set({ pct: v })} label={t('tm.target_pct')} />
                </Field>
                <Field label={t('tm.set.band')} help={t('tm.set.band_help')}>
                  <PercentInput value={f.band} onChange={(v) => set({ band: v })} label={t('tm.set.band')} />
                </Field>
              </>
            ) : (
              <Field label={t('tm.target_splh')} help={t('tm.target_splh_help')}>
                <MoneyInput value={f.splh} onChange={(v) => set({ splh: v })} currency={s.currency} label={t('tm.target_splh')} />
              </Field>
            )}
          </div>
          <Row label={t('tm.set.week_start')}>
            <Select value={String(f.week_start)} onChange={(e) => set({ week_start: Number(e.target.value) })} aria-label={t('tm.set.week_start')} className="w-[150px]">
              {[1, 0, 6].map((d) => (
                <option key={d} value={d}>
                  {weekday(['2026-11-22', '2026-11-16', '', '', '', '', '2026-11-21'][d] ?? '2026-11-16', 'long')}
                </option>
              ))}
            </Select>
          </Row>
        </div>
      </Panel>

      <Panel index="03" label={t('tm.set.clock')}>
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-[1fr_1fr_auto]">
            <Field label={t('tm.set.lat')}>
              <Input inputMode="decimal" value={f.lat} onChange={(e) => set({ lat: e.target.value })} />
            </Field>
            <Field label={t('tm.set.lng')}>
              <Input inputMode="decimal" value={f.lng} onChange={(e) => set({ lng: e.target.value })} />
            </Field>
            <div className="col-span-2 flex items-end sm:col-span-1">
              <Button icon={Crosshair} onClick={locate}>
                {t('tm.set.here')}
              </Button>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('tm.set.radius')} unit="m" help={t('tm.set.radius_help')}>
              <Input type="number" min={10} max={5000} value={f.radius} onChange={(e) => set({ radius: e.target.value })} />
            </Field>
            <Field label={t('tm.set.missed')} unit={t('tm.minutes')} help={t('tm.set.missed_help')}>
              <Input type="number" min={5} max={720} value={f.missed} onChange={(e) => set({ missed: e.target.value })} />
            </Field>
          </div>
        </div>
      </Panel>

      <Disclosure>
        <div className="flex flex-col gap-3">
          <Panel index="04" label={t('tm.set.your_rules')}>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Field label={t('tm.set.max_week')} unit="h">
                <Input inputMode="decimal" value={f.max_week} onChange={(e) => set({ max_week: e.target.value })} />
              </Field>
              <Field label={t('tm.set.max_day')} unit="h">
                <Input inputMode="decimal" value={f.max_day} onChange={(e) => set({ max_day: e.target.value })} />
              </Field>
              <Field label={t('tm.set.rest')} unit="h" help={t('tm.set.rest_help')}>
                <Input inputMode="decimal" value={f.rest} onChange={(e) => set({ rest: e.target.value })} />
              </Field>
              <Field label={t('tm.set.ot_day')} unit="h">
                <Input inputMode="decimal" value={f.ot_day} onChange={(e) => set({ ot_day: e.target.value })} />
              </Field>
              <Field label={t('tm.set.rate_x')} unit={t('tm.set.times_pay')}>
                <Input inputMode="decimal" value={f.ot_day_x} onChange={(e) => set({ ot_day_x: e.target.value })} />
              </Field>
              <span className="hidden sm:block" />
              <Field label={t('tm.set.ot_week')} unit="h">
                <Input inputMode="decimal" value={f.ot_week} onChange={(e) => set({ ot_week: e.target.value })} />
              </Field>
              <Field label={t('tm.set.rate_x')} unit={t('tm.set.times_pay')}>
                <Input inputMode="decimal" value={f.ot_week_x} onChange={(e) => set({ ot_week_x: e.target.value })} />
              </Field>
              <span className="hidden sm:block" />
              <Field label={t('tm.set.break_after_h')} unit="h">
                <Input inputMode="decimal" value={f.break_after} onChange={(e) => set({ break_after: e.target.value })} />
              </Field>
              <Field label={t('tm.set.break_len')} unit={t('tm.minutes')}>
                <Input inputMode="numeric" value={f.break_min} onChange={(e) => set({ break_min: e.target.value })} />
              </Field>
              <span className="hidden sm:block" />
              <Field label={t('tm.set.notice')} unit={t('tm.set.days_unit')} help={t('tm.set.notice_help')}>
                <Input inputMode="numeric" value={f.notice} onChange={(e) => set({ notice: e.target.value })} />
              </Field>
              <div className="col-span-2 flex items-end pb-1.5">
                <span className="inline-flex items-center gap-2 text-[13px]">
                  <Toggle checked={f.notice_pay} onChange={(v) => set({ notice_pay: v })} label={t('tm.set.notice_pay')} />
                  {t('tm.set.notice_pay')}
                </span>
              </div>
              <Field label={t('tm.set.minor_age')} help={t('tm.set.minor_help')}>
                <Input inputMode="numeric" value={f.minor_age} onChange={(e) => set({ minor_age: e.target.value })} />
              </Field>
              <Field label={t('tm.set.minor_day')} unit="h">
                <Input inputMode="decimal" value={f.minor_day} onChange={(e) => set({ minor_day: e.target.value })} />
              </Field>
              <Field label={t('tm.set.minor_week')} unit="h">
                <Input inputMode="decimal" value={f.minor_week} onChange={(e) => set({ minor_week: e.target.value })} />
              </Field>
              <Field label={t('tm.set.minor_end')}>
                <Input type="time" value={f.minor_end} onChange={(e) => set({ minor_end: e.target.value })} />
              </Field>
            </div>
          </Panel>
          <Panel index="05" label={t('tm.set.blocking')}>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {s.codes.map((c) => {
                const Icon = WARN_ICON[c];
                return (
                  <span key={c} className="flex items-center gap-2">
                    <Checkbox checked={f.blocking.includes(c)} onChange={(v) => set({ blocking: v ? [...f.blocking, c] : f.blocking.filter((x) => x !== c) })} label={t('tm.code.' + c)} />
                    <Icon size={13} aria-hidden className="text-[var(--ro-muted)]" />
                  </span>
                );
              })}
            </div>
          </Panel>
        </div>
      </Disclosure>

      {edit && (
        <div className="flex justify-end">
          <Button variant="primary" onClick={() => void save()} busy={busy} data-save-labour="">
            {t('ui.save')}
          </Button>
        </div>
      )}
    </div>
  );
}
