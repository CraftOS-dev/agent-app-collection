/**
 * First run (no members yet), the first impression: four short steps with
 * smart defaults, done in a couple of minutes.
 *   1. The business: its name and how it serves (counter, tables, or both;
 *      three big choices). The style decides the first screen.
 *   2. The country, from a searchable list: it fills the currency, time zone,
 *      locale, tax mode and rates, tenders, tips, service charge and cash
 *      rounding (setup.country), shown as a compact summary. "More options"
 *      opens every value to edit; a rate the country data does not know is
 *      left empty for the owner, never guessed.
 *   3. The owner: name, email, password, and the six-digit approval PIN.
 *   4. The recovery code, shown once. Then straight to Home.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Armchair, ArrowLeft, ArrowRight, Check, Globe, LayoutGrid, Store } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { Button, ChoiceTiles, Disclosure, Fact, Field, Hint, Input, Notice, PinBoxes, SearchInput, Select, Spinner, Stepper, Tag } from '../../components/ui.tsx';
import { errMessage, op } from '../../lib/api.ts';
import { signedIn } from '../../lib/auth.tsx';
import { t } from '../../lib/i18n.ts';
import { navigate } from '../../lib/router.ts';
import type { RouteDef } from '../../lib/contract.ts';
import type { ServiceStyle, TaxMode } from '../../lib/types.ts';
import { RecoveryCode } from '../auth/RecoveryCode.tsx';
import { Welcome, WelcomeTitle } from '../auth/Welcome.tsx';
import { RoundingField, ServiceChargeFields, TaxModeField, TaxTable, TenderList, TipsFields, taxSummary, taxesComplete } from './OutletForm.tsx';
import type { MoneySetup, TaxRow, Tender, TenderKind } from './OutletForm.tsx';

export const routes: RouteDef[] = [];

/** A country in the setup list (setup.countries). */
export interface CountryRow {
  code: string;
  name: string;
  currency: string;
  verified: boolean;
}

/** The restaurant block of a country file (BUILD_SPEC 5); unknown values are null. */
export interface RestaurantDefaults {
  verified: boolean;
  tax_mode: TaxMode | null;
  tax: { class: string; name: string; label: string; rate_bp: number | null; mode: TaxRow['mode']; stack_order: number; effective_from?: string | null; effective_to?: string | null }[];
  rounding: { cash_step_minor: number | null; mode: string | null } | null;
  service_charge: { common: boolean; rate_bp: number | null; label: string | null; taxable: boolean | null } | null;
  tips: { common: boolean; presets_pct: number[]; basis: 'pre_tax' | 'post_tax' | null } | null;
  tenders: { code: string; name: string; kind: TenderKind }[];
  /** A region's own tax rows replace `tax` (Canadian provinces). */
  regional_tax?: Record<string, RestaurantDefaults['tax']> | null | undefined;
  /** What the owner should know about the rates (from the research). */
  notes?: string[] | null | undefined;
}

/** One country's defaults (setup.country). */
export interface CountryDefaults {
  code: string;
  name: string;
  currency: string;
  currency_exponent: number;
  timezones: string[];
  default_timezone: string;
  locales: string[];
  default_locale: string;
  regions: { code: string; name: string }[];
  restaurant: RestaurantDefaults | null;
}

/** What the country brings (and the region, when it has its own rows), as an editable outlet setup. */
export function moneyFromCountry(c: CountryDefaults, region = ''): MoneySetup {
  const r = c.restaurant;
  const rows = region !== '' && r?.regional_tax?.[region] !== undefined ? (r.regional_tax[region] ?? []) : (r?.tax ?? []);
  return {
    tax_mode: r?.tax_mode ?? 'exclusive',
    taxes: rows.map((x, i) => ({ class: x.class, name: x.name, label: x.label !== '' ? x.label : x.name, rate_bp: x.rate_bp, mode: x.mode, stack_order: x.stack_order ?? i + 1, effective_from: x.effective_from ?? null, effective_to: x.effective_to ?? null })),
    tenders: (r?.tenders ?? [{ code: 'cash', name: t('tender.cash'), kind: 'cash' as const }, { code: 'card', name: t('tender.card'), kind: 'card' as const }]).map((x) => ({ ...x, active: true })),
    service_charge: { rate_bp: r?.service_charge?.rate_bp ?? null, applies: 'never', taxable: r?.service_charge?.taxable ?? false, label: r?.service_charge?.label ?? t('sc.default_label'), party_min: 6 },
    tips: { enabled: r?.tips?.common === true, presets_pct: r?.tips?.presets_pct ?? [10, 15, 20], basis: r?.tips?.basis ?? 'pre_tax' },
    rounding: { cash_step_minor: r?.rounding?.cash_step_minor ?? 0, mode: r?.rounding?.mode ?? 'nearest' },
  };
}

function guessCountry(list: CountryRow[]): string {
  const region = (navigator.language ?? '').split('-')[1]?.toUpperCase() ?? '';
  return list.find((c) => c.code === region)?.code ?? '';
}

type Step = 'business' | 'country' | 'you' | 'code';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function SetupPage(): React.JSX.Element {
  const [step, setStep] = useState<Step>('business');
  const [business, setBusiness] = useState('');
  const [style, setStyle] = useState<ServiceStyle | ''>('');
  const [countries, setCountries] = useState<CountryRow[] | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [country, setCountry] = useState('');
  const [q, setQ] = useState('');
  const [defaults, setDefaults] = useState<CountryDefaults | null>(null);
  const [loadingCountry, setLoadingCountry] = useState(false);
  const [outletName, setOutletName] = useState('');
  const [city, setCity] = useState('');
  const [region, setRegion] = useState('');
  const [zone, setZone] = useState('');
  const [locale, setLocale] = useState('');
  const [money, setMoney] = useState<MoneySetup | null>(null);
  const [more, setMore] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ token: string; code: string; pin: string } | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    op<CountryRow[]>('setup.countries', {}, { quiet: true })
      .then((r) => {
        setCountries(r);
        setCountry(guessCountry(r));
      })
      .catch((e: unknown) => setLoadErr(errMessage(e)));
  }, []);

  // The country's defaults fill the outlet (and replace what the last country filled).
  useEffect(() => {
    if (country === '') {
      setDefaults(null);
      return;
    }
    let live = true;
    setLoadingCountry(true);
    op<CountryDefaults>('setup.country', { code: country }, { quiet: true })
      .then((c) => {
        if (!live) return;
        setDefaults(c);
        const here = Intl.DateTimeFormat().resolvedOptions().timeZone;
        setZone(c.timezones.includes(here) ? here : c.default_timezone);
        const lang = navigator.language;
        setLocale(c.locales.includes(lang) ? lang : c.default_locale);
        setRegion('');
        setMoney(moneyFromCountry(c));
      })
      .catch((e: unknown) => live && setLoadErr(errMessage(e)))
      .finally(() => live && setLoadingCountry(false));
    return () => {
      live = false;
    };
  }, [country]);

  const listRef = useRef<HTMLDivElement | null>(null);
  // The guessed country is in view when the step opens.
  useEffect(() => {
    const list = listRef.current;
    const el = list?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (step === 'country' && list !== null && list !== undefined && el !== null && el !== undefined) {
      const row = Math.max(1, el.offsetHeight);
      const first = list.firstElementChild instanceof HTMLElement ? list.firstElementChild.offsetTop : 0;
      list.scrollTop = Math.max(0, el.offsetTop - first - Math.floor(list.clientHeight / row / 2) * row);
    }
  }, [step, countries]);

  const shown = useMemo(() => {
    const n = q.trim().toLowerCase();
    return (countries ?? []).filter((x) => n === '' || x.name.toLowerCase().includes(n) || x.code.toLowerCase() === n || x.currency.toLowerCase() === n);
  }, [countries, q]);

  const okBusiness = business.trim() !== '' && style !== '';
  const okCountry = defaults !== null && money !== null && taxesComplete(money.taxes) && (money.service_charge.applies === 'never' || money.service_charge.rate_bp !== null) && !loadingCountry;
  const pinWeak = pin.length === 6 && pin.split('').every((d) => d === pin.charAt(0));
  const okYou = name.trim() !== '' && EMAIL.test(email.trim()) && password.length >= 8 && pin.length === 6 && !pinWeak && pin2 === pin;

  const finish = async (): Promise<void> => {
    if (defaults === null || money === null || style === '') return;
    setBusy(true);
    setError(null);
    try {
      const outlet = {
        name: outletName.trim() !== '' ? outletName.trim() : business.trim(),
        country: defaults.code,
        city: city.trim() === '' ? undefined : city.trim(),
        region: region === '' ? undefined : region,
        currency: defaults.currency,
        timezone: zone,
        locale,
        tax_mode: money.tax_mode,
        taxes: money.taxes,
        tenders: money.tenders.filter((x) => x.name.trim() !== ''),
        service_charge: money.service_charge,
        tips: money.tips,
        rounding: money.rounding,
      };
      const r = await op<{ token: string; recovery_code: string; staff?: { pin_once?: string } | null }>('setup.complete', { business_name: business.trim(), service_style: style, outlet, owner: { name: name.trim(), email: email.trim(), password }, pin }, { quiet: true });
      setDone({ token: r.token, code: r.recovery_code, pin: r.staff?.pin_once ?? '' });
      setStep('code');
    } catch (e) {
      setError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const steps = [
    { key: 'business', label: t('setup.step_business') },
    { key: 'country', label: t('setup.step_country') },
    { key: 'you', label: t('setup.step_you') },
    { key: 'code', label: t('setup.step_code') },
  ];

  const tenderNames = (money?.tenders ?? []).filter((x) => x.active && x.name !== '').map((x) => x.name);

  return (
    <Welcome wide>
      <Stepper steps={steps} current={step} onStep={done === null ? (k) => setStep(k as Step) : undefined} className="-mx-2 mb-6" />
      {step === 'business' ? (
        <form
          className="flex flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            if (okBusiness) setStep('country');
          }}
        >
          <WelcomeTitle>{t('setup.business_title')}</WelcomeTitle>
          <Field label={t('setup.business_name')}>
            <Input value={business} onChange={(e) => setBusiness(e.target.value)} autoFocus aria-label={t('setup.business_name')} className="h-10 text-[15px]" />
          </Field>
          <Field label={t('setup.style')}>
            <ChoiceTiles<ServiceStyle>
              value={style}
              onChange={setStyle}
              label={t('setup.style')}
              options={[
                { value: 'counter', label: t('style.counter'), icon: Store },
                { value: 'tables', label: t('style.tables'), icon: Armchair },
                { value: 'both', label: t('style.both'), icon: LayoutGrid },
              ]}
            />
          </Field>
          <div className="flex justify-end pt-1">
            <Button type="submit" variant="primary" iconRight={ArrowRight} disabled={!okBusiness}>
              {t('ui.continue')}
            </Button>
          </div>
        </form>
      ) : step === 'country' ? (
        <div className="flex flex-col gap-4">
          <WelcomeTitle>{t('setup.country_title')}</WelcomeTitle>
          {countries === null && loadErr === null ? (
            <div className="flex h-40 items-center justify-center text-[var(--ro-muted)]">
              <Spinner size={18} />
            </div>
          ) : loadErr !== null ? (
            <Notice tone="bad">{loadErr}</Notice>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
              <div className="flex min-w-0 flex-col gap-2">
                <SearchInput value={q} onChange={setQ} placeholder={t('setup.find_country')} />
                <div ref={listRef} role="listbox" aria-label={t('setup.step_country')} className="ro-scroll relative h-[248px] snap-y overflow-y-auto rounded-[var(--ro-radius-sm)] border border-[var(--ro-line)] bg-[var(--ro-raised)] p-1 md:h-[300px] [&>button]:snap-start">
                  {shown.map((x) => (
                    <button
                      key={x.code}
                      type="button"
                      role="option"
                      aria-selected={x.code === country}
                      onClick={() => setCountry(x.code)}
                      className={cn('ro-focus ro-tap flex h-8 w-full items-center gap-2 rounded-[var(--ro-radius-sm)] px-2 text-start text-[13px] transition-colors', x.code === country ? 'bg-[var(--ro-active)] font-medium' : 'hover:bg-[var(--ro-hover)]')}
                    >
                      <span className="ro-mono w-6 shrink-0 text-[12px] text-[var(--ro-muted)]">{x.code}</span>
                      <span className="min-w-0 flex-1 truncate">{x.name}</span>
                      <span className="ro-mono shrink-0 text-[12px] text-[var(--ro-muted)]">{x.currency}</span>
                      {x.code === country && <Check size={13} aria-hidden />}
                    </button>
                  ))}
                  {shown.length === 0 && <p className="px-2 py-6 text-center text-[12px] text-[var(--ro-muted)]">{t('ui.nothing_found')}</p>}
                </div>
              </div>
              <div className="flex min-w-0 flex-col gap-3 rounded-[var(--ro-radius-sm)] border border-[var(--ro-line)] bg-[var(--ro-sunk)] p-3.5">
                {country === '' ? (
                  <div className="flex h-full min-h-[160px] flex-col items-center justify-center gap-2 text-[var(--ro-muted)]">
                    <Globe size={18} aria-hidden />
                    <span className="text-[13px]">{t('setup.pick_country')}</span>
                  </div>
                ) : defaults === null || money === null ? (
                  <div className="flex h-full min-h-[160px] items-center justify-center text-[var(--ro-muted)]">
                    <Spinner />
                  </div>
                ) : (
                  <>
                    <div className="flex items-center gap-2">
                      <span className="ro-label min-w-0 flex-1 truncate">{defaults.name}</span>
                      {defaults.restaurant?.verified !== true && <Tag tone="warn">{t('setup.check_rates')}</Tag>}
                    </div>
                    <div className="grid grid-cols-2 gap-x-3 gap-y-3">
                      <Fact label={t('setup.currency')} mono>
                        {defaults.currency}
                      </Fact>
                      <Fact label={t('setup.timezone')}>{zone.replace(/_/g, ' ')}</Fact>
                      <Fact
                        label={
                          <span className="inline-flex items-center gap-1">
                            {t('setup.tax')}
                            {(defaults.restaurant?.notes ?? []).length > 0 && <Hint text={(defaults.restaurant?.notes ?? []).join(' ')} />}
                          </span>
                        }
                        className="col-span-2"
                      >
                        {taxSummary(money)}
                      </Fact>
                      {Object.keys(defaults.restaurant?.regional_tax ?? {}).length > 0 && (
                        <Field label={t('setup.region')} className="col-span-2">
                          <Select
                            value={region}
                            onChange={(e) => {
                              setRegion(e.target.value);
                              setMoney({ ...money, taxes: moneyFromCountry(defaults, e.target.value).taxes });
                            }}
                            aria-label={t('setup.region')}
                          >
                            <option value="">{t('setup.region_pick')}</option>
                            {(defaults.regions ?? [])
                              .filter((x) => defaults.restaurant?.regional_tax?.[x.code] !== undefined)
                              .map((x) => (
                                <option key={x.code} value={x.code}>
                                  {x.name}
                                </option>
                              ))}
                          </Select>
                        </Field>
                      )}
                      <Fact label={t('setup.tenders')} className="col-span-2">
                        {tenderNames.length === 0 ? t('ui.none') : tenderNames.join(', ')}
                      </Fact>
                      <Fact label={t('setup.tips')}>{money.tips.enabled ? money.tips.presets_pct.map((p) => `${p}%`).join(', ') : t('ui.off')}</Fact>
                      <Fact label={t('setup.service_charge')}>{money.service_charge.applies === 'never' || money.service_charge.rate_bp === null ? t('ui.off') : `${money.service_charge.rate_bp / 100}%`}</Fact>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
          {defaults !== null && money !== null && (
            <Disclosure open={more || !taxesComplete(money.taxes)} onToggle={setMore} className="border-t border-[var(--ro-hair)] pt-2">
              <div className="flex flex-col gap-5 pb-1">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Field label={t('setup.outlet_name')}>
                    <Input value={outletName} onChange={(e) => setOutletName(e.target.value)} placeholder={business.trim()} aria-label={t('setup.outlet_name')} />
                  </Field>
                  <Field label={t('setup.city')} optional>
                    <Input value={city} onChange={(e) => setCity(e.target.value)} aria-label={t('setup.city')} />
                  </Field>
                  <Field label={t('setup.timezone')}>
                    <Select value={zone} onChange={(e) => setZone(e.target.value)} aria-label={t('setup.timezone')}>
                      {defaults.timezones.map((z) => (
                        <option key={z} value={z}>
                          {z.replace(/_/g, ' ')}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label={t('setup.locale')}>
                    <Select value={locale} onChange={(e) => setLocale(e.target.value)} aria-label={t('setup.locale')}>
                      {defaults.locales.map((l) => (
                        <option key={l} value={l}>
                          {l}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>
                <section className="flex flex-col gap-3">
                  <div className="ro-label border-b border-[var(--ro-hair)] pb-1.5">{t('setup.tax')}</div>
                  <TaxModeField value={money.tax_mode} onChange={(v) => setMoney({ ...money, tax_mode: v })} />
                  <TaxTable rows={money.taxes} onChange={(rows) => setMoney({ ...money, taxes: rows })} />
                </section>
                <section className="flex flex-col gap-3">
                  <div className="ro-label border-b border-[var(--ro-hair)] pb-1.5">{t('setup.tenders')}</div>
                  <TenderList tenders={money.tenders} onChange={(x: Tender[]) => setMoney({ ...money, tenders: x })} />
                </section>
                <section className="flex flex-col gap-3">
                  <div className="ro-label border-b border-[var(--ro-hair)] pb-1.5">{t('setup.tips')}</div>
                  <TipsFields tips={money.tips} onChange={(x) => setMoney({ ...money, tips: x })} />
                </section>
                <section className="flex flex-col gap-3">
                  <div className="ro-label border-b border-[var(--ro-hair)] pb-1.5">{t('setup.service_charge')}</div>
                  <ServiceChargeFields sc={money.service_charge} onChange={(x) => setMoney({ ...money, service_charge: x })} />
                </section>
                <section className="flex flex-col gap-3">
                  <div className="ro-label border-b border-[var(--ro-hair)] pb-1.5">{t('setup.rounding')}</div>
                  <RoundingField rounding={money.rounding} currency={defaults.currency} onChange={(x) => setMoney({ ...money, rounding: x })} />
                </section>
              </div>
            </Disclosure>
          )}
          <div className="flex justify-between gap-2 pt-1">
            <Button variant="ghost" icon={ArrowLeft} onClick={() => setStep('business')}>
              {t('ui.back')}
            </Button>
            <Button variant="primary" iconRight={ArrowRight} disabled={!okCountry} onClick={() => setStep('you')}>
              {t('ui.continue')}
            </Button>
          </div>
        </div>
      ) : step === 'you' ? (
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (okYou && !busy) void finish();
          }}
        >
          <WelcomeTitle>{t('setup.you_title')}</WelcomeTitle>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label={t('auth.name')}>
              <Input value={name} onChange={(e) => setName(e.target.value)} autoFocus autoComplete="name" aria-label={t('auth.name')} />
            </Field>
            <Field label={t('auth.email')} error={email !== '' && !EMAIL.test(email.trim()) ? t('auth.email_bad') : null}>
              <Input value={email} onChange={(e) => setEmail(e.target.value)} type="email" autoComplete="email" aria-label={t('auth.email')} />
            </Field>
            <Field label={t('auth.password')} unit={t('auth.password_min')} error={password !== '' && password.length < 8 ? t('auth.password_short') : null} className="sm:col-span-2">
              <Input value={password} onChange={(e) => setPassword(e.target.value)} type="password" autoComplete="new-password" aria-label={t('auth.password')} />
            </Field>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label={t('setup.pin')} help={t('setup.pin_help')} error={pinWeak ? t('setup.pin_weak') : null}>
              <PinBoxes value={pin} onChange={setPin} label={t('setup.pin')} invalid={pinWeak} align="start" />
            </Field>
            <Field label={t('setup.pin_again')} error={pin2.length === 6 && pin2 !== pin ? t('setup.pin_mismatch') : null}>
              <PinBoxes value={pin2} onChange={setPin2} label={t('setup.pin_again')} invalid={pin2.length === 6 && pin2 !== pin} align="start" />
            </Field>
          </div>
          {error !== null && <Notice tone="bad">{error}</Notice>}
          <div className="flex justify-between gap-2 pt-1">
            <Button variant="ghost" icon={ArrowLeft} onClick={() => setStep('country')}>
              {t('ui.back')}
            </Button>
            <Button type="submit" variant="primary" icon={Check} busy={busy} disabled={!okYou}>
              {t('setup.create')}
            </Button>
          </div>
        </form>
      ) : done !== null ? (
        <div className="flex flex-col gap-4">
          <WelcomeTitle>{t('recovery.title')}</WelcomeTitle>
          <RecoveryCode code={done.code} business={business.trim()} saved={saved} onSaved={setSaved} />
          {done.pin !== '' && (
            <div className="flex items-center justify-between gap-3 rounded-[var(--ro-radius-sm)] border border-[var(--ro-line)] p-3">
              <span className="flex items-center gap-1.5 text-[13px] font-medium">
                {t('setup.device_pin')}
                <Hint text={t('setup.device_pin_help')} />
              </span>
              <span className="ro-mono ro-num select-all text-[26px] font-light tracking-[0.3em]" dir="ltr">
                {done.pin}
              </span>
            </div>
          )}
          <div className="flex justify-end pt-1">
            <Button
              variant="primary"
              iconRight={ArrowRight}
              disabled={!saved}
              onClick={() => {
                navigate('/home');
                void signedIn(done.token);
              }}
            >
              {t('setup.open_app')}
            </Button>
          </div>
        </div>
      ) : null}
    </Welcome>
  );
}
