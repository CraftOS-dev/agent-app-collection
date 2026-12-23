/**
 * Connect a channel: pick what it is, fill what the provider needs (its ids,
 * its credentials, the commission and the tender its orders are paid with),
 * then copy the webhook address and the secret, shown once.
 */
import { useMemo, useState } from 'react';
import { Check, Copy, Eye, EyeOff, Link2 } from 'lucide-react';
import { Button, ChoiceTiles, Dialog, Disclosure, Field, Input, Notice, PercentInput, Row, Select, Tag, Toggle } from '../../components/ui.tsx';
import { Qr } from '../../components/device/Qr.tsx';
import type { Channel, ChannelList, ProviderInfo, Provider } from '../../components/channels/types.ts';
import { CHANNEL_READS } from '../../components/channels/types.ts';
import { guestLink } from '../../components/channels/TableQr.tsx';
import { providerIcon } from '../../components/channels/util.tsx';
import { copyText, errMessage, op } from '../../lib/api.ts';
import { t } from '../../lib/i18n.ts';
import { changed, useOp } from '../../lib/live.ts';
import { navigate } from '../../lib/router.ts';
import { toast } from '../../lib/toast.ts';

type Choice = 'own_online' | 'own_qr' | Exclude<Provider, 'own'>;
const ORDER: Choice[] = ['own_online', 'own_qr', 'grabfood', 'deliverect', 'otter', 'urbanpiper', 'webhook', 'manual'];

function Secret({ value }: { value: string }): React.JSX.Element {
  const [show, setShow] = useState(false);
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <code className="ro-mono ro-wrap min-w-0 flex-1 rounded-[var(--ro-radius-sm)] border border-[var(--ro-line)] bg-[var(--ro-sunk)] px-2.5 py-1.5 text-[12px]">{show ? value : '•'.repeat(Math.min(32, value.length))}</code>
      <Button size="sm" icon={show ? EyeOff : Eye} onClick={() => setShow((v) => !v)} aria-label={show ? t('ch.hide') : t('ch.show')} />
      <Button size="sm" icon={Copy} onClick={() => void copyText(value).then((ok) => (ok ? toast.success(t('ch.copied')) : toast.error(t('ch.copy_failed'))))}>
        {t('ch.copy')}
      </Button>
    </div>
  );
}

export function CopyRow({ value, mono = true }: { value: string; mono?: boolean | undefined }): React.JSX.Element {
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <code className={(mono ? 'ro-mono ' : '') + 'ro-wrap min-w-0 flex-1 rounded-[var(--ro-radius-sm)] border border-[var(--ro-line)] bg-[var(--ro-sunk)] px-2.5 py-1.5 text-[12px]'}>{value}</code>
      <Button size="sm" icon={Copy} onClick={() => void copyText(value).then((ok) => (ok ? toast.success(t('ch.copied')) : toast.error(t('ch.copy_failed'))))}>
        {t('ch.copy')}
      </Button>
    </div>
  );
}

/** What a connected channel needs next: its webhook address and secret (once), or its ordering page. */
export function Connected({ ch }: { ch: Channel }): React.JSX.Element {
  const hook = ch.hook_url !== '' ? ch.hook_url : window.location.origin + ch.hook_path;
  return (
    <div className="flex flex-col gap-3">
      {ch.public_path !== '' && (
        <>
          <Field label={t('ch.connect.page')}>
            <CopyRow value={guestLink(ch.public_link, ch.public_path)} />
          </Field>
          <Qr value={guestLink(ch.public_link, ch.public_path)} size={140} label={t('ch.connect.page')} />
        </>
      )}
      {ch.hook && (
        <>
          <Field label={t('ch.connect.hook_url')}>
            <CopyRow value={hook} />
          </Field>
          {ch.hook_url === '' && (
            <Notice tone="warn" action={<Button size="sm" onClick={() => navigate('/settings/business')}>{t('ch.connect.set_address')}</Button>}>
              {t('ch.connect.local_only')}
            </Notice>
          )}
          {ch.secret_once !== undefined && (
            <Field label={<span className="inline-flex items-center gap-2">{ch.provider === 'grabfood' ? t('ch.connect.client_secret') : t('ch.connect.secret')}<Tag tone="warn">{t('ch.connect.once')}</Tag></span>}>
              <Secret value={ch.secret_once} />
            </Field>
          )}
          {ch.provider === 'grabfood' && (
            <Field label={t('ch.connect.client_id')}>
              <CopyRow value={ch.id} />
            </Field>
          )}
          {ch.provider === 'urbanpiper' && <Field label={t('ch.connect.header')}><CopyRow value="X-RO-Secret" /></Field>}
          {ch.provider === 'webhook' && <Field label={t('ch.connect.header')}><CopyRow value="X-RO-Signature: sha256=<HMAC-SHA256>" /></Field>}
        </>
      )}
    </div>
  );
}

export function ConnectDialog({ data, onClose }: { data: ChannelList; onClose: () => void }): React.JSX.Element {
  const provs = useOp<{ providers: ProviderInfo[] }>('channels.providers', {}, [], { name: 'channels.providers' });
  const have = (p: Provider, k: string): boolean => data.channels.some((c) => c.provider === p && c.kind === k);
  const [choice, setChoice] = useState<Choice | ''>('');
  const [name, setName] = useState('');
  const [ext, setExt] = useState<Record<string, string>>({});
  const [creds, setCreds] = useState<Record<string, string>>({});
  const [secret, setSecret] = useState('');
  const [commission, setCommission] = useState<number | null>(null);
  const [tender, setTender] = useState('');
  const [autoAccept, setAutoAccept] = useState<boolean | null>(null);
  const [autoFire, setAutoFire] = useState(true);
  const [prep, setPrep] = useState('20');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [made, setMade] = useState<Channel | null>(null);

  const provider: Provider | '' = choice === '' ? '' : choice === 'own_online' || choice === 'own_qr' ? 'own' : choice;
  const info = useMemo(() => (provs.data?.providers ?? []).find((p) => p.provider === provider) ?? null, [provs.data, provider]);
  const delivery = provider !== '' && provider !== 'own';
  // Other channels' own platform tenders are theirs; a new channel gets its own unless the person picks a tender.
  const tenders = data.tenders.filter((x) => x.kind !== 'platform');
  const defTender = tenders.find((x) => x.code === provider)?.code ?? '';

  const options = ORDER.filter((c) => !(c === 'own_online' && have('own', 'online')) && !(c === 'own_qr' && have('own', 'qr'))).map((c) => {
    const p: Provider = c === 'own_online' || c === 'own_qr' ? 'own' : c;
    return { value: c, label: t('ch.choice.' + c), icon: providerIcon(p, c === 'own_qr' ? 'qr' : c === 'own_online' ? 'online' : 'delivery') };
  });

  const submit = async (): Promise<void> => {
    if (provider === '') return;
    setBusy(true);
    setError('');
    try {
      const params: Record<string, unknown> = { outlet: data.outlet.id, provider, kind: choice === 'own_qr' ? 'qr' : choice === 'own_online' ? 'online' : provider === 'webhook' ? 'online' : 'delivery' };
      if (name.trim() !== '') params['name'] = name.trim();
      const e: Record<string, string> = {};
      for (const f of info?.fields ?? []) if (f.where === 'external' && (ext[f.key] ?? '') !== '') e[f.key] = ext[f.key] ?? '';
      if (Object.keys(e).length > 0) params['settings'] = e;
      const c: Record<string, string> = {};
      for (const f of info?.fields ?? []) if (f.where === 'credentials' && (creds[f.key] ?? '') !== '') c[f.key] = creds[f.key] ?? '';
      if (Object.keys(c).length > 0) params['credentials'] = c;
      if (secret !== '') params['secret'] = secret;
      if (delivery) {
        if (commission !== null) params['commission_bp'] = commission;
        if ((tender || defTender) !== '') params['tender'] = tender || defTender;
      }
      if (autoAccept !== null) params['auto_accept'] = autoAccept;
      if (provider !== 'own' || choice === 'own_qr') params['auto_fire'] = autoFire;
      params['prep_min'] = Number(prep) || 20;
      const ch = await op<Channel>('channels.connect', params, { quiet: true });
      changed(...CHANNEL_READS);
      if (ch.hook || ch.public_path !== '') setMade(ch);
      else {
        toast.success(t('ch.connect.done', { name: ch.name }));
        onClose();
      }
    } catch (err) {
      setError(errMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (made !== null) {
    return (
      <Dialog
        open
        onClose={onClose}
        title={t('ch.connect.connected', { name: made.name })}
        width={560}
        footer={
          <Button variant="primary" icon={Check} onClick={onClose}>
            {t('ch.done')}
          </Button>
        }
      >
        <Connected ch={made} />
      </Dialog>
    );
  }

  const missing = (info?.fields ?? []).some((f) => f.required === true && ((f.where === 'external' ? ext[f.key] : creds[f.key]) ?? '') === '') || (info?.secret === 'theirs' && secret === '');
  return (
    <Dialog
      open
      onClose={onClose}
      title={choice === '' ? t('ch.connect.title') : t('ch.choice.' + choice)}
      width={560}
      footer={
        <>
          {choice !== '' && (
            <Button className="me-auto" onClick={() => setChoice('')}>
              {t('ch.back')}
            </Button>
          )}
          <Button onClick={onClose}>{t('ch.cancel')}</Button>
          <Button variant="primary" icon={Link2} busy={busy} disabled={choice === '' || missing} onClick={() => void submit()}>
            {t('ch.connect.go')}
          </Button>
        </>
      }
    >
      {choice === '' ? (
        <ChoiceTiles<Choice> value="" onChange={(v) => setChoice(v)} options={options} label={t('ch.connect.title')} columns={2} />
      ) : (
        <div className="flex flex-col gap-3">
          <Field label={t('ch.f.name')}>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={choice === 'own_qr' ? t('ch.dflt.qr') : choice === 'own_online' ? t('ch.dflt.online') : (info?.label ?? '')} aria-label={t('ch.f.name')} />
          </Field>
          {(info?.fields ?? []).map((f) => (
            <Field key={f.key} label={f.label} optional={f.required !== true}>
              {f.options !== undefined ? (
                <Select value={ext[f.key] ?? f.dflt ?? ''} onChange={(e) => setExt({ ...ext, [f.key]: e.target.value })} aria-label={f.label}>
                  {f.options.map((o) => (
                    <option key={o} value={o}>
                      {t('ch.opt.' + o)}
                    </option>
                  ))}
                </Select>
              ) : (
                <Input
                  value={(f.where === 'external' ? ext[f.key] : creds[f.key]) ?? ''}
                  type={f.secret === true ? 'password' : 'text'}
                  autoComplete="off"
                  inputMode={f.url === true ? 'url' : undefined}
                  placeholder={f.url === true ? (f.dflt ?? 'https://') : undefined}
                  onChange={(e) => (f.where === 'external' ? setExt({ ...ext, [f.key]: e.target.value }) : setCreds({ ...creds, [f.key]: e.target.value }))}
                  aria-label={f.label}
                />
              )}
            </Field>
          ))}
          {info?.secret === 'theirs' && (
            <Field label={info.secret_label !== '' ? info.secret_label : t('ch.connect.their_secret')}>
              <Input value={secret} type="password" autoComplete="off" onChange={(e) => setSecret(e.target.value)} aria-label={t('ch.connect.their_secret')} />
            </Field>
          )}
          {delivery && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t('ch.f.commission')}>
                <PercentInput value={commission} onChange={setCommission} label={t('ch.f.commission')} />
              </Field>
              <Field label={t('ch.f.tender')} help={t('ch.f.tender_help')}>
                <Select value={tender || defTender} onChange={(e) => setTender(e.target.value)} aria-label={t('ch.f.tender')}>
                  <option value="">{t('ch.f.own_tender', { name: name.trim() !== '' ? name.trim() : (info?.label ?? '') })}</option>
                  {tenders.map((x) => (
                    <option key={x.code} value={x.code}>
                      {x.name}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
          )}
          <Row label={t('ch.f.auto_accept')}>
            <Toggle checked={autoAccept ?? (provider === 'own' || provider === 'manual')} onChange={setAutoAccept} label={t('ch.f.auto_accept')} />
          </Row>
          <Disclosure>
            <div className="flex flex-col gap-3 pt-1">
              <Field label={t('ch.f.prep')} unit={t('ch.unit.min')}>
                <Input value={prep} inputMode="numeric" onChange={(e) => setPrep(e.target.value.replace(/[^0-9]/g, ''))} aria-label={t('ch.f.prep')} />
              </Field>
              {(provider !== 'own' || choice === 'own_qr') && (
                <Row label={choice === 'own_qr' ? t('ch.f.qr_fire') : t('ch.f.auto_fire')}>
                  <Toggle checked={autoFire} onChange={setAutoFire} label={choice === 'own_qr' ? t('ch.f.qr_fire') : t('ch.f.auto_fire')} />
                </Row>
              )}
            </div>
          </Disclosure>
          {error !== '' && (
            <p role="alert" className="ro-wrap text-[12px] text-[var(--ro-bad)]">
              {error}
            </p>
          )}
        </div>
      )}
    </Dialog>
  );
}
