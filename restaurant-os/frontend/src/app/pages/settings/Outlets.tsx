/**
 * Settings, Outlets: every outlet of the business (each its own currency,
 * time zone, tax and trading day), and one outlet's page with tabs: details,
 * tax rates, payments (tenders, tips, service charge, rounding), receipt,
 * hours, kitchen thresholds. Common fields first; the rest behind "More
 * options". One Save bar for the whole outlet.
 */
import { useMemo, useState } from 'react';
import { Plus, Store } from 'lucide-react';
import { Button, DataTable, Dialog, Disclosure, Empty, Fact, Field, Input, LoadError, Loading, Notice, Panel, Picker, StatusDot, Tabs, Textarea, Toggle } from '../../components/ui.tsx';
import type { Column } from '../../components/ui.tsx';
import { errMessage, op } from '../../lib/api.ts';
import { can, chooseOutlet, refreshShell, useShell, useWho } from '../../lib/auth.tsx';
import type { PageProps } from '../../lib/contract.ts';
import { t } from '../../lib/i18n.ts';
import { changed, useOp } from '../../lib/live.ts';
import { navigate, setQuery } from '../../lib/router.ts';
import { toast } from '../../lib/toast.ts';
import type { OutletRef } from '../../lib/types.ts';
import { RoundingField, ServiceChargeFields, TaxModeField, TaxTable, TenderList, TipsFields, taxesComplete } from '../setup/OutletForm.tsx';
import type { Rounding, ServiceCharge, TaxRow, Tender, Tips } from '../setup/OutletForm.tsx';
import type { CountryRow } from '../setup/index.tsx';
import { Group, SaveBar, useDraft } from './common.tsx';
import { OutletRules } from '../../components/packs/OutletRules.tsx';
import { OutletFiscal } from '../../components/fiscal/OutletFiscal.tsx';
import { ServiceChargeRules } from '../../components/packs/ForbiddenNotice.tsx';
import { SettingsFrame } from './index.tsx';
import { LanguageSelect } from '../../components/LanguageSelect.tsx';

/** An opening span: dow 0 is Sunday; a close before the open runs past midnight. */
export interface HoursSpan {
  dow: number;
  open: string;
  close: string;
}
/** The days in the week's order (Monday first), as dow numbers with their i18n key. */
export const WEEK: { dow: number; key: string }[] = [
  { dow: 1, key: 'mon' },
  { dow: 2, key: 'tue' },
  { dow: 3, key: 'wed' },
  { dow: 4, key: 'thu' },
  { dow: 5, key: 'fri' },
  { dow: 6, key: 'sat' },
  { dow: 0, key: 'sun' },
];

/** outlets.get */
export interface Outlet extends OutletRef {
  region: string;
  city: string;
  address: string;
  phone: string;
  email: string;
  tax_id_label: string;
  tax_id: string;
  service_charge: ServiceCharge;
  rounding: Rounding;
  tenders: Tender[];
  tips: Tips;
  receipt: { header: string[]; footer: string[]; legends: string[]; show_tax_breakdown: boolean };
  kitchen: { amber_min: number; red_min: number };
  trading_cutoff: string;
  /** Opening hours; a day with no span is closed. */
  hours: HoursSpan[];
  public_slug: string;
  active: boolean;
  /** The languages of the outlet's country (country data), for the language choice. */
  languages?: string[] | undefined;
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

function lines(v: string): string[] {
  return v
    .split('\n')
    .map((x) => x.trimEnd())
    .filter((x, i, a) => x !== '' || i < a.length - 1);
}

function AddOutletDialog({ onClose }: { onClose: () => void }): React.JSX.Element {
  const countries = useOp<CountryRow[]>('countries.list', {}, [], { name: 'countries.list' });
  const [name, setName] = useState('');
  const [country, setCountry] = useState('');
  const [city, setCity] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ok = name.trim() !== '' && country !== '';
  const save = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const o = await op<{ id: string }>('outlets.add', { name: name.trim(), country, city: city.trim() === '' ? undefined : city.trim() }, { quiet: true });
      changed('outlets');
      void refreshShell();
      onClose();
      navigate(`/settings/outlets/${o.id}`);
    } catch (e) {
      setError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('outlets.add')}
      width={460}
      footer={
        <>
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" icon={Plus} busy={busy} disabled={!ok} onClick={() => void save()}>
            {t('outlets.add')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label={t('outlets.name')}>
          <Input value={name} onChange={(e) => setName(e.target.value)} autoFocus aria-label={t('outlets.name')} />
        </Field>
        <Field label={t('outlets.country')}>
          <Picker value={country} onChange={setCountry} items={(countries.data ?? []).map((c) => ({ value: c.code, label: c.name, sub: c.currency }))} label={t('outlets.country')} />
        </Field>
        <Field label={t('setup.city')} optional>
          <Input value={city} onChange={(e) => setCity(e.target.value)} aria-label={t('setup.city')} />
        </Field>
        {error !== null && <Notice tone="bad">{error}</Notice>}
      </div>
    </Dialog>
  );
}

export function OutletsSection(): React.JSX.Element {
  const who = useWho();
  const live = useOp<Outlet[]>('outlets.list', {}, ['outlets'], { name: 'settings.outlets' });
  const [adding, setAdding] = useState(false);
  const full = can(who, 'admin', 'full');
  const columns: Column<Outlet>[] = useMemo(
    () => [
      { key: 'name', label: t('outlets.name'), width: 'minmax(180px,2fr)', phone: 'title', sort: (o) => o.name, render: (o) => <span className="ro-wrap font-medium">{o.name}</span> },
      { key: 'country', label: t('outlets.country'), width: '90px', mono: true, render: (o) => o.country },
      { key: 'currency', label: t('setup.currency'), width: '90px', mono: true, render: (o) => o.currency },
      { key: 'zone', label: t('setup.timezone'), width: 'minmax(140px,1fr)', hideBelow: 'xl', render: (o) => o.timezone.replace(/_/g, ' ') },
      { key: 'active', label: t('outlets.status'), width: '110px', phone: 'end', render: (o) => <StatusDot tone={o.active === false ? 'faint' : 'good'} label={o.active === false ? t('outlets.closed') : t('outlets.open')} /> },
    ],
    [],
  );
  return (
    <>
      <Panel
        index="01"
        label={t('settings.outlets')}
        flush
        aside={
          full ? (
            <Button size="sm" variant="primary" icon={Plus} onClick={() => setAdding(true)}>
              {t('outlets.add')}
            </Button>
          ) : undefined
        }
      >
        {live.data === null ? (
          live.error !== null ? <LoadError message={live.error} onRetry={live.reload} /> : <Loading />
        ) : (
          <DataTable columns={columns} rows={live.data} rowKey={(o) => o.id} rowHref={(o) => `#/settings/outlets/${o.id}`} label={t('settings.outlets')} empty={<Empty icon={Store} title={t('outlets.none')} />} />
        )}
      </Panel>
      {adding && <AddOutletDialog onClose={() => setAdding(false)} />}
    </>
  );
}

type Tab = 'details' | 'tax' | 'payments' | 'receipt' | 'hours' | 'kitchen' | 'rules' | 'fiscal';

function HoursEditor({ hours, onChange, disabled }: { hours: HoursSpan[]; onChange: (h: HoursSpan[]) => void; disabled: boolean }): React.JSX.Element {
  const setFirst = (dow: number, patch: Partial<HoursSpan>): void => {
    let done = false;
    onChange(hours.map((h) => (h.dow === dow && !done ? ((done = true), { ...h, ...patch }) : h)));
  };
  return (
    <div className="flex flex-col divide-y divide-[var(--ro-hair)]">
      {WEEK.map((d) => {
        const spans = hours.filter((h) => h.dow === d.dow);
        const first = spans[0];
        const bad = first !== undefined && (!HHMM.test(first.open) || !HHMM.test(first.close));
        return (
          <div key={d.dow} className="grid grid-cols-[72px_auto_minmax(0,1fr)] items-center gap-3 py-2">
            <span className="text-[13px] font-medium">{t(`week.${d.key}`)}</span>
            <Toggle checked={first !== undefined} disabled={disabled} onChange={(v) => onChange(v ? [...hours, { dow: d.dow, open: '11:00', close: '22:00' }] : hours.filter((h) => h.dow !== d.dow))} label={t(`week.${d.key}`)} />
            {first !== undefined ? (
              <span className="flex flex-wrap items-center gap-2">
                <Input value={first.open} disabled={disabled} onChange={(e) => setFirst(d.dow, { open: e.target.value })} aria-label={t('hours.open')} aria-invalid={!HHMM.test(first.open)} className="ro-mono w-[84px] text-center" inputMode="numeric" />
                <span className="text-[12px] text-[var(--ro-muted)]">{t('hours.to')}</span>
                <Input value={first.close} disabled={disabled} onChange={(e) => setFirst(d.dow, { close: e.target.value })} aria-label={t('hours.close')} aria-invalid={!HHMM.test(first.close)} className="ro-mono w-[84px] text-center" inputMode="numeric" />
                {spans.length > 1 && <span className="ro-label">+{spans.length - 1}</span>}
                {bad && <span className="text-[12px] text-[var(--ro-bad)]">{t('hours.format')}</span>}
              </span>
            ) : (
              <span className="text-[13px] text-[var(--ro-muted)]">{t('hours.closed')}</span>
            )}
          </div>
        );
      })}
    </div>
  );
}

interface OutletDraft {
  outlet: Outlet;
  taxes: TaxRow[];
}

export function OutletPage({ params, query }: PageProps): React.JSX.Element {
  const id = params['id'] ?? '';
  const who = useWho();
  const shell = useShell();
  const full = can(who, 'admin', 'full');
  const outlet = useOp<Outlet>('outlets.get', { outlet: id }, ['outlets'], { name: 'settings.outlet' });
  const taxes = useOp<(TaxRow & { class_code: string; in_force?: boolean | undefined })[]>('tax.list', { outlet: id }, ['tax_rates', 'outlets'], { name: 'settings.outlet.tax' });
  const classes = useOp<{ id: string; code: string; name: string }[]>('tax.classes', {}, ['tax_classes'], { name: 'settings.tax_classes' });
  const saved = useMemo<OutletDraft | null>(
    () =>
      outlet.data !== null && taxes.data !== null
        ? {
            outlet: { ...outlet.data, hours: Array.isArray(outlet.data.hours) ? outlet.data.hours : [] },
            // Rows travel with their class code; the id keeps a row in place when it is saved again.
            taxes: taxes.data.map((r) => ({ id: r.id, class: r.class_code !== '' ? r.class_code : r.class, name: r.name, label: r.label, rate_bp: r.rate_bp, mode: r.mode, stack_order: r.stack_order, compound: r.compound, effective_from: r.effective_from, effective_to: r.effective_to })),
          }
        : null,
    [outlet.data, taxes.data],
  );
  const { draft, set, dirty, reset } = useDraft(saved);
  const [busy, setBusy] = useState(false);
  const tabs: { value: Tab; label: string }[] = [
    { value: 'details', label: t('outlets.tab.details') },
    { value: 'tax', label: t('outlets.tab.tax') },
    { value: 'payments', label: t('outlets.tab.payments') },
    { value: 'receipt', label: t('outlets.tab.receipt') },
    { value: 'hours', label: t('outlets.tab.hours') },
    { value: 'kitchen', label: t('outlets.tab.kitchen') },
    { value: 'rules', label: t('packs.tab') },
    { value: 'fiscal', label: t('fiscal.tab') },
  ];
  const tab = (tabs.find((x) => x.value === query.get('tab'))?.value ?? 'details') as Tab;
  const title = outlet.data?.name ?? t('settings.outlets');
  if (draft === null)
    return (
      <SettingsFrame current="outlets" title={title} back="#/settings/outlets">
        {outlet.error !== null || taxes.error !== null ? <LoadError message={outlet.error ?? taxes.error ?? ''} onRetry={() => (outlet.reload(), taxes.reload())} /> : <Loading />}
      </SettingsFrame>
    );
  const o = draft.outlet;
  const setO = (patch: Partial<Outlet>): void => set({ ...draft, outlet: { ...o, ...patch } });
  const hoursOk = o.hours.every((s) => HHMM.test(s.open) && HHMM.test(s.close));
  const valid = o.name.trim() !== '' && taxesComplete(draft.taxes) && hoursOk && (o.service_charge.applies === 'never' || o.service_charge.rate_bp !== null) && HHMM.test(o.trading_cutoff);
  const save = async (): Promise<void> => {
    if (saved === null) return;
    setBusy(true);
    try {
      await op('outlets.update', {
        outlet: id,
        name: o.name.trim(),
        code: o.code,
        region: o.region,
        city: o.city,
        address: o.address,
        phone: o.phone,
        email: o.email,
        timezone: o.timezone,
        locale: o.locale,
        language: o.language,
        tax_mode: o.tax_mode,
        tax_id_label: o.tax_id_label,
        tax_id: o.tax_id,
        service_charge: o.service_charge,
        rounding: o.rounding,
        tenders: o.tenders.filter((x) => x.name.trim() !== ''),
        tips: o.tips,
        receipt: o.receipt,
        kitchen: o.kitchen,
        trading_cutoff: o.trading_cutoff,
        hours: o.hours,
        public_slug: o.public_slug,
      });
      if (JSON.stringify(draft.taxes) !== JSON.stringify(saved.taxes)) await op('tax.save', { outlet: id, rates: draft.taxes });
      changed('outlets', 'tax_rates');
      void refreshShell();
      reset();
      toast.success(t('ui.saved'));
    } catch {
      /* the toast says why */
    } finally {
      setBusy(false);
    }
  };
  const ro = !full;
  return (
    <SettingsFrame current="outlets" title={title} back="#/settings/outlets">
      <div className="flex flex-col gap-3">
        <Tabs value={tab} onChange={(v) => setQuery({ tab: v === 'details' ? undefined : v })} tabs={tabs} label={title} />
        {tab === 'details' && (
          <Panel index="01" label={t('outlets.tab.details')} bodyClass="flex flex-col gap-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label={t('outlets.name')}>
                <Input value={o.name} disabled={ro} onChange={(e) => setO({ name: e.target.value })} aria-label={t('outlets.name')} aria-invalid={o.name.trim() === ''} />
              </Field>
              <Field label={t('outlets.phone')} optional>
                <Input value={o.phone} disabled={ro} onChange={(e) => setO({ phone: e.target.value })} inputMode="tel" aria-label={t('outlets.phone')} />
              </Field>
              <Field label={t('outlets.address')} optional className="sm:col-span-2">
                <Textarea value={o.address} disabled={ro} onChange={(e) => setO({ address: e.target.value })} minRows={2} aria-label={t('outlets.address')} />
              </Field>
              <Field label={t('setup.city')} optional>
                <Input value={o.city} disabled={ro} onChange={(e) => setO({ city: e.target.value })} aria-label={t('setup.city')} />
              </Field>
              <Field label={t('outlets.email')} optional>
                <Input value={o.email} disabled={ro} onChange={(e) => setO({ email: e.target.value })} type="email" aria-label={t('outlets.email')} />
              </Field>
              <Field label={t('outlets.language')} help={t('outlets.language_help')}>
                <LanguageSelect value={o.language ?? 'en'} onChange={(v) => !ro && setO({ language: v })} only={o.languages} label={t('outlets.language')} />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Fact label={t('outlets.country')} mono>
                {o.country}
              </Fact>
              <Fact label={t('setup.currency')} mono>
                {o.currency}
              </Fact>
              <Fact label={t('setup.timezone')}>{o.timezone.replace(/_/g, ' ')}</Fact>
              <Fact label={t('setup.locale')} mono>
                {o.locale}
              </Fact>
            </div>
            <Disclosure className="border-t border-[var(--ro-hair)] pt-2">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label={t('outlets.code')}>
                  <Input value={o.code} disabled={ro} onChange={(e) => setO({ code: e.target.value.toUpperCase() })} className="ro-mono" aria-label={t('outlets.code')} />
                </Field>
                <Field label={t('outlets.region')} optional>
                  <Input value={o.region} disabled={ro} onChange={(e) => setO({ region: e.target.value })} aria-label={t('outlets.region')} />
                </Field>
                <Field label={t('setup.timezone')}>
                  <Input value={o.timezone} disabled={ro} onChange={(e) => setO({ timezone: e.target.value })} className="ro-mono" aria-label={t('setup.timezone')} />
                </Field>
                <Field label={t('setup.locale')}>
                  <Input value={o.locale} disabled={ro} onChange={(e) => setO({ locale: e.target.value })} className="ro-mono" aria-label={t('setup.locale')} />
                </Field>
                <Field label={t('outlets.cutoff')} help={t('outlets.cutoff_help')} error={HHMM.test(o.trading_cutoff) ? null : t('hours.format')}>
                  <Input value={o.trading_cutoff} disabled={ro} onChange={(e) => setO({ trading_cutoff: e.target.value })} className="ro-mono w-[96px]" aria-label={t('outlets.cutoff')} />
                </Field>
                <Field label={t('outlets.slug')} help={t('outlets.slug_help')}>
                  <Input value={o.public_slug} disabled={ro} onChange={(e) => setO({ public_slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') })} className="ro-mono" aria-label={t('outlets.slug')} />
                </Field>
              </div>
            </Disclosure>
          </Panel>
        )}
        {tab === 'tax' && (
          <Panel index="02" label={t('outlets.tab.tax')} bodyClass="flex flex-col gap-4">
            <TaxModeField value={o.tax_mode} onChange={(v) => !ro && setO({ tax_mode: v })} />
            <TaxTable rows={draft.taxes} classes={(classes.data ?? []).map((c) => ({ code: c.code, name: c.name }))} onChange={(rows) => !ro && set({ ...draft, taxes: rows })} />
            <Disclosure className="border-t border-[var(--ro-hair)] pt-2">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label={t('outlets.tax_id_label')}>
                  <Input value={o.tax_id_label} disabled={ro} onChange={(e) => setO({ tax_id_label: e.target.value })} aria-label={t('outlets.tax_id_label')} />
                </Field>
                <Field label={t('outlets.tax_id')}>
                  <Input value={o.tax_id} disabled={ro} onChange={(e) => setO({ tax_id: e.target.value })} className="ro-mono" aria-label={t('outlets.tax_id')} />
                </Field>
              </div>
            </Disclosure>
          </Panel>
        )}
        {tab === 'payments' && (
          <Panel index="03" label={t('outlets.tab.payments')} bodyClass="flex flex-col gap-5">
            <Group label={t('outlets.tenders')}>
              <TenderList tenders={o.tenders} onChange={(x) => !ro && setO({ tenders: x })} />
            </Group>
            <Group label={t('setup.tips')}>
              <TipsFields tips={o.tips} onChange={(x) => !ro && setO({ tips: x })} />
            </Group>
            <Group label={t('setup.service_charge')}>
              <ServiceChargeFields sc={o.service_charge} onChange={(x) => !ro && setO({ service_charge: x })} />
              <ServiceChargeRules outlet={id} applies={o.service_charge.applies} />
            </Group>
            <Disclosure className="border-t border-[var(--ro-hair)] pt-2">
              <RoundingField rounding={o.rounding} currency={o.currency} onChange={(x) => !ro && setO({ rounding: x })} />
            </Disclosure>
          </Panel>
        )}
        {tab === 'receipt' && (
          <Panel index="04" label={t('outlets.tab.receipt')} bodyClass="flex flex-col gap-4">
            <Field label={t('receipt.header')}>
              <Textarea value={o.receipt.header.join('\n')} disabled={ro} onChange={(e) => setO({ receipt: { ...o.receipt, header: lines(e.target.value) } })} minRows={3} aria-label={t('receipt.header')} />
            </Field>
            <Field label={t('receipt.footer')}>
              <Textarea value={o.receipt.footer.join('\n')} disabled={ro} onChange={(e) => setO({ receipt: { ...o.receipt, footer: lines(e.target.value) } })} minRows={2} aria-label={t('receipt.footer')} />
            </Field>
            <div className="flex items-center justify-between gap-3">
              <span className="text-[13px]">{t('receipt.tax_breakdown')}</span>
              <Toggle checked={o.receipt.show_tax_breakdown} disabled={ro} onChange={(v) => setO({ receipt: { ...o.receipt, show_tax_breakdown: v } })} label={t('receipt.tax_breakdown')} />
            </div>
            <Disclosure className="border-t border-[var(--ro-hair)] pt-2">
              <Field label={t('receipt.legends')} help={t('receipt.legends_help')}>
                <Textarea value={o.receipt.legends.join('\n')} disabled={ro} onChange={(e) => setO({ receipt: { ...o.receipt, legends: lines(e.target.value) } })} minRows={2} aria-label={t('receipt.legends')} />
              </Field>
            </Disclosure>
          </Panel>
        )}
        {tab === 'hours' && (
          <Panel index="05" label={t('outlets.tab.hours')}>
            <HoursEditor hours={o.hours} onChange={(h) => setO({ hours: h })} disabled={ro} />
          </Panel>
        )}
        {tab === 'kitchen' && (
          <Panel index="06" label={t('outlets.tab.kitchen')} bodyClass="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label={t('kitchenset.amber')} unit={t('kitchenset.min')} help={t('kitchenset.amber_help')}>
              <Input value={String(o.kitchen.amber_min)} disabled={ro} onChange={(e) => setO({ kitchen: { ...o.kitchen, amber_min: Number(e.target.value.replace(/\D/g, '')) || 0 } })} inputMode="numeric" className="ro-mono w-[96px]" aria-label={t('kitchenset.amber')} />
            </Field>
            <Field label={t('kitchenset.red')} unit={t('kitchenset.min')} error={o.kitchen.red_min <= o.kitchen.amber_min ? t('kitchenset.red_after') : null}>
              <Input value={String(o.kitchen.red_min)} disabled={ro} onChange={(e) => setO({ kitchen: { ...o.kitchen, red_min: Number(e.target.value.replace(/\D/g, '')) || 0 } })} inputMode="numeric" className="ro-mono w-[96px]" aria-label={t('kitchenset.red')} />
            </Field>
          </Panel>
        )}
        {tab === 'rules' && <OutletRules outlet={id} />}
        {tab === 'fiscal' && <OutletFiscal outlet={id} />}
        {shell.outlets.length > 1 && shell.outlet !== id && (
          <div className="flex justify-end">
            <Button variant="ghost" size="sm" onClick={() => chooseOutlet(id)}>
              {t('outlets.work_here')}
            </Button>
          </div>
        )}
        <SaveBar dirty={dirty} busy={busy} onSave={() => void save()} onDiscard={reset} disabled={!valid || o.kitchen.red_min <= o.kitchen.amber_min} />
      </div>
    </SettingsFrame>
  );
}
