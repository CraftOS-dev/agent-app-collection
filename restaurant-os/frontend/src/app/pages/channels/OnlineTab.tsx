/**
 * Online ordering: the outlet's own ordering page. Its link and QR code,
 * pickup and delivery (zones by postcode or by distance, each with its fee
 * and minimum, shown to guests before they order), the times guests may pick,
 * how they pay, and a note on the page. One Save.
 */
import { useEffect, useState } from 'react';
import { Copy, ExternalLink, Globe, LocateFixed, Plus, Save, Trash2 } from 'lucide-react';
import { Qr } from '../../components/device/Qr.tsx';
import { Button, Disclosure, Empty, Field, IconButton, Input, Loading, MoneyInput, Panel, Row, Segmented, Select, Textarea, Toggle } from '../../components/ui.tsx';
import type { OnlinePublic, OnlineSettings, Zone } from '../../components/channels/types.ts';
import { CHANNEL_READS } from '../../components/channels/types.ts';
import { guestLink } from '../../components/channels/TableQr.tsx';
import { ChannelStateDot } from '../../components/channels/util.tsx';
import { can, useWho } from '../../lib/auth.tsx';
import { copyText, errMessage, op } from '../../lib/api.ts';
import { t } from '../../lib/i18n.ts';
import { changed, useOp } from '../../lib/live.ts';
import { toast } from '../../lib/toast.ts';

function ZoneRow({ z, currency, onChange, onRemove }: { z: Zone; currency: string; onChange: (z: Zone) => void; onRemove: () => void }): React.JSX.Element {
  return (
    <div className="grid min-w-0 grid-cols-1 gap-2 rounded-[var(--ro-radius)] border border-[var(--ro-line)] p-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1.4fr)_minmax(0,0.8fr)_minmax(0,0.8fr)_auto] lg:items-end">
      <Field label={t('ch.online.zone_name')}>
        <Input value={z.name} onChange={(e) => onChange({ ...z, name: e.target.value })} aria-label={t('ch.online.zone_name')} />
      </Field>
      <Field label={t('ch.online.zone_by')}>
        <Segmented<Zone['kind']> value={z.kind} onChange={(k) => onChange({ ...z, kind: k })} label={t('ch.online.zone_by')} size="sm" options={[{ value: 'postcodes', label: t('ch.online.by_postcode') }, { value: 'radius', label: t('ch.online.by_distance') }]} />
      </Field>
      {z.kind === 'postcodes' ? (
        <Field label={t('ch.online.postcodes')}>
          <Input value={z.postcodes.join(', ')} onChange={(e) => onChange({ ...z, postcodes: e.target.value.split(/[,\s]+/).filter((x) => x !== '') })} aria-label={t('ch.online.postcodes')} />
        </Field>
      ) : (
        <Field label={t('ch.online.radius')} unit="km">
          <Input value={z.radius_km > 0 ? String(z.radius_km) : ''} inputMode="decimal" onChange={(e) => onChange({ ...z, radius_km: Number(e.target.value.replace(',', '.')) || 0 })} aria-label={t('ch.online.radius')} />
        </Field>
      )}
      <Field label={t('ch.online.fee')}>
        <MoneyInput value={z.fee_minor} onChange={(v) => onChange({ ...z, fee_minor: v ?? 0 })} currency={currency} label={t('ch.online.fee')} />
      </Field>
      <Field label={t('ch.online.minimum')}>
        <MoneyInput value={z.min_minor} onChange={(v) => onChange({ ...z, min_minor: v ?? 0 })} currency={currency} label={t('ch.online.minimum')} />
      </Field>
      <IconButton icon={Trash2} label={t('ch.online.remove_zone')} tone="danger" onClick={onRemove} className="justify-self-end" />
    </div>
  );
}

export function OnlineTab({ outlet }: { outlet: string }): React.JSX.Element {
  const who = useWho();
  const edit = can(who, 'channels', 'edit');
  const full = can(who, 'channels', 'full');
  const live = useOp<OnlineSettings>('online.settings', { outlet }, CHANNEL_READS, { keep: true });
  const s = live.data;
  const [pub, setPub] = useState<OnlinePublic | null>(null);
  const [pay, setPay] = useState<{ at_pickup: boolean; cash_on_delivery: boolean } | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (s !== null && !dirty) {
      setPub(s.public);
      setPay(s.payment);
    }
  }, [s, dirty]);
  if (s === null || pub === null || pay === null) return <Loading />;
  if (s.channel === null) {
    return (
      <Empty
        icon={Globe}
        title={t('ch.online.off')}
        action={
          full ? (
            <Button variant="primary" icon={Globe} onClick={() => void op('channels.connect', { outlet, provider: 'own', kind: 'online', name: t('ch.dflt.online') }).then(() => changed(...CHANNEL_READS))}>
              {t('ch.online.turn_on')}
            </Button>
          ) : undefined
        }
      />
    );
  }
  const cur = s.outlet.currency;
  const set = (p: Partial<OnlinePublic>): void => {
    setPub({ ...pub, ...p });
    setDirty(true);
  };
  const link = guestLink(s.link, s.path);
  const save = async (): Promise<void> => {
    setBusy(true);
    setError('');
    try {
      await op('online.save', { outlet, public: pub, payment: pay }, { quiet: true });
      setDirty(false);
      changed(...CHANNEL_READS);
      toast.success(t('ch.saved'));
    } catch (err) {
      setError(errMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const locate = (): void => {
    navigator.geolocation?.getCurrentPosition(
      (pos) => set({ origin: { lat: Math.round(pos.coords.latitude * 1e6) / 1e6, lng: Math.round(pos.coords.longitude * 1e6) / 1e6 } }),
      () => toast.error(t('ch.online.no_location')),
    );
  };
  return (
    <div className="flex flex-col gap-4">
      <Panel index="01" label={t('ch.online.page')}>
        <div className="flex min-w-0 flex-wrap items-start gap-4">
          <Qr value={link} size={120} label={t('ch.online.page')} />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <ChannelStateDot c={s.channel} />
            <code className="ro-mono ro-wrap rounded-[var(--ro-radius-sm)] border border-[var(--ro-line)] bg-[var(--ro-sunk)] px-2.5 py-1.5 text-[12px]">{link}</code>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" icon={Copy} onClick={() => void copyText(link).then((ok) => (ok ? toast.success(t('ch.copied')) : toast.error(t('ch.copy_failed'))))}>
                {t('ch.copy_link')}
              </Button>
              <Button size="sm" icon={ExternalLink} onClick={() => window.open(link, '_blank', 'noopener')}>
                {t('ch.online.open')}
              </Button>
              <a className="ro-link self-center text-[12px]" href={'#/channels/c/' + s.channel.id}>
                {t('ch.online.channel_settings')}
              </a>
            </div>
          </div>
        </div>
      </Panel>
      <Panel index="02" label={t('ch.online.how')}>
        <div className="flex flex-col">
          <Row label={t('ch.online.pickup')}>
            <Toggle checked={pub.pickup} onChange={(v) => set({ pickup: v })} label={t('ch.online.pickup')} disabled={!edit} />
          </Row>
          <Row label={t('ch.online.delivery')}>
            <Toggle checked={pub.delivery} onChange={(v) => set({ delivery: v, zones: v && pub.zones.length === 0 ? [{ id: 'z1', name: t('ch.online.zone_n', { n: 1 }), kind: 'postcodes', postcodes: [], radius_km: 0, fee_minor: 0, min_minor: 0 }] : pub.zones })} label={t('ch.online.delivery')} disabled={!edit} />
          </Row>
          {pub.delivery && (
            <div className="flex flex-col gap-2 pb-2">
              {pub.zones.map((z, i) => (
                <ZoneRow key={z.id + i} z={z} currency={cur} onChange={(nz) => set({ zones: pub.zones.map((x, j) => (j === i ? nz : x)) })} onRemove={() => set({ zones: pub.zones.filter((_, j) => j !== i) })} />
              ))}
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" icon={Plus} onClick={() => set({ zones: [...pub.zones, { id: 'z' + (pub.zones.length + 1) + Date.now().toString(36).slice(-3), name: t('ch.online.zone_n', { n: pub.zones.length + 1 }), kind: 'postcodes', postcodes: [], radius_km: 0, fee_minor: 0, min_minor: 0 }] })}>
                  {t('ch.online.add_zone')}
                </Button>
                {pub.zones.some((z) => z.kind === 'radius') && (
                  <Button size="sm" icon={LocateFixed} onClick={locate}>
                    {pub.origin !== null ? t('ch.online.location_set') : t('ch.online.use_location')}
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>
      </Panel>
      <Panel index="03" label={t('ch.online.times')}>
        <div className="flex flex-col">
          <Row label={t('ch.online.scheduled')}>
            <Toggle checked={pub.scheduled} onChange={(v) => set({ scheduled: v })} label={t('ch.online.scheduled')} disabled={!edit} />
          </Row>
          {pub.scheduled && (
            <div className="grid gap-3 pb-2 sm:grid-cols-3">
              <Field label={t('ch.online.slot')}>
                <Select value={String(pub.slot_min)} onChange={(e) => set({ slot_min: Number(e.target.value) })} aria-label={t('ch.online.slot')}>
                  {[5, 10, 15, 20, 30, 60].map((n) => (
                    <option key={n} value={n}>
                      {t('ch.min', { n })}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label={t('ch.online.days_ahead')}>
                <Select value={String(pub.days_ahead)} onChange={(e) => set({ days_ahead: Number(e.target.value) })} aria-label={t('ch.online.days_ahead')}>
                  {[0, 1, 2, 3, 4, 5, 6, 7].map((n) => (
                    <option key={n} value={n}>
                      {n === 0 ? t('ch.online.today_only') : t('ch.online.days', { n })}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label={t('ch.online.slot_max')} help={t('ch.online.slot_max_help')}>
                <Input value={pub.slot_max > 0 ? String(pub.slot_max) : ''} inputMode="numeric" placeholder={t('ch.online.no_cap')} onChange={(e) => set({ slot_max: Number(e.target.value.replace(/[^0-9]/g, '')) || 0 })} aria-label={t('ch.online.slot_max')} />
              </Field>
            </div>
          )}
        </div>
      </Panel>
      <Panel index="04" label={t('ch.online.payment')}>
        <div className="flex flex-col">
          <Row label={t('ch.pay.at_pickup')}>
            <Toggle
              checked={pay.at_pickup}
              onChange={(v) => {
                setPay({ ...pay, at_pickup: v });
                setDirty(true);
              }}
              label={t('ch.pay.at_pickup')}
              disabled={!edit}
            />
          </Row>
          <Row label={t('ch.pay.cash_on_delivery')}>
            <Toggle
              checked={pay.cash_on_delivery}
              onChange={(v) => {
                setPay({ ...pay, cash_on_delivery: v });
                setDirty(true);
              }}
              label={t('ch.pay.cash_on_delivery')}
              disabled={!edit}
            />
          </Row>
          <Disclosure>
            <div className="flex flex-col gap-3">
              <Field label={t('ch.online.note')} optional>
                <Textarea value={pub.note} onChange={(e) => set({ note: e.target.value })} aria-label={t('ch.online.note')} />
              </Field>
              <Field label={t('ch.online.fee_tax')}>
                <Select value={pub.fee_tax_class} onChange={(e) => set({ fee_tax_class: e.target.value })} aria-label={t('ch.online.fee_tax')}>
                  <option value="">{t('ch.online.no_tax')}</option>
                  {s.tax_classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
          </Disclosure>
        </div>
      </Panel>
      {edit && (dirty || error !== '') && (
        <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center justify-end gap-3 border-t border-[var(--ro-line)] bg-[var(--ro-page)] px-4 py-3 md:-mx-6 md:px-6">
          {error !== '' && (
            <p role="alert" className="ro-wrap min-w-0 flex-1 rounded-[var(--ro-radius-sm)] bg-[var(--ro-bad-soft)] px-3 py-2 text-[12px] text-[var(--ro-bad)]">
              {error}
            </p>
          )}
          <Button variant="primary" icon={Save} busy={busy} disabled={!dirty} onClick={() => void save()}>
            {t('ch.save')}
          </Button>
        </div>
      )}
    </div>
  );
}
