/**
 * Settings, Business: the name and how the restaurant serves; under "More
 * options" the reporting currency, the default language and the public
 * address guests reach (empty: the local network only).
 */
import { useState } from 'react';
import { Armchair, LayoutGrid, Store } from 'lucide-react';
import { ChoiceTiles, Disclosure, Field, Input, LoadError, Loading, Panel } from '../../components/ui.tsx';
import { op } from '../../lib/api.ts';
import { can, refreshShell, useWho } from '../../lib/auth.tsx';
import { t } from '../../lib/i18n.ts';
import { changed, useOp } from '../../lib/live.ts';
import { toast } from '../../lib/toast.ts';
import type { ServiceStyle } from '../../lib/types.ts';
import { SaveBar, useDraft } from './common.tsx';
import type { Settings } from './common.tsx';

export function BusinessSection(): React.JSX.Element {
  const who = useWho();
  const live = useOp<Settings>('settings.get', {}, ['settings'], { name: 'settings.get' });
  const { draft, set, dirty, reset } = useDraft(live.data);
  const [busy, setBusy] = useState(false);
  const edit = can(who, 'admin', 'full');
  if (draft === null) return live.error !== null ? <LoadError message={live.error} onRetry={live.reload} /> : <Loading />;
  const save = async (): Promise<void> => {
    setBusy(true);
    try {
      await op('settings.update', { business_name: draft.business_name.trim(), service_style: draft.service_style, reporting_currency: draft.reporting_currency.trim().toUpperCase(), default_locale: draft.default_locale.trim(), public_base_url: draft.public_base_url.trim() });
      changed('settings');
      void refreshShell();
      reset();
      toast.success(t('ui.saved'));
    } catch {
      /* the toast says why */
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-3">
      <Panel index="01" label={t('settings.business')} bodyClass="flex flex-col gap-4">
        <Field label={t('setup.business_name')}>
          <Input value={draft.business_name} disabled={!edit} onChange={(e) => set({ ...draft, business_name: e.target.value })} aria-label={t('setup.business_name')} className="sm:max-w-[420px]" />
        </Field>
        <Field label={t('setup.style')}>
          <ChoiceTiles<ServiceStyle>
            value={draft.service_style}
            onChange={(v) => edit && set({ ...draft, service_style: v })}
            label={t('setup.style')}
            className="sm:max-w-[520px]"
            options={[
              { value: 'counter', label: t('style.counter'), icon: Store, disabled: !edit },
              { value: 'tables', label: t('style.tables'), icon: Armchair, disabled: !edit },
              { value: 'both', label: t('style.both'), icon: LayoutGrid, disabled: !edit },
            ]}
          />
        </Field>
        <Disclosure summary={[draft.reporting_currency, draft.default_locale].filter((x) => x !== '').join(' · ')} className="border-t border-[var(--ro-hair)] pt-2">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label={t('business.reporting_currency')} help={t('business.reporting_currency_help')}>
              <Input value={draft.reporting_currency} disabled={!edit} maxLength={3} onChange={(e) => set({ ...draft, reporting_currency: e.target.value.toUpperCase() })} className="ro-mono sm:max-w-[120px]" aria-label={t('business.reporting_currency')} />
            </Field>
            <Field label={t('business.locale')}>
              <Input value={draft.default_locale} disabled={!edit} onChange={(e) => set({ ...draft, default_locale: e.target.value })} className="ro-mono sm:max-w-[160px]" aria-label={t('business.locale')} />
            </Field>
            <Field label={t('business.public_url')} help={t('business.public_url_help')} className="sm:col-span-2">
              <Input value={draft.public_base_url} disabled={!edit} onChange={(e) => set({ ...draft, public_base_url: e.target.value })} placeholder="https://" className="ro-mono" aria-label={t('business.public_url')} />
            </Field>
          </div>
        </Disclosure>
      </Panel>
      <SaveBar dirty={dirty} busy={busy} onSave={() => void save()} onDiscard={reset} disabled={draft.business_name.trim() === ''} />
    </div>
  );
}
