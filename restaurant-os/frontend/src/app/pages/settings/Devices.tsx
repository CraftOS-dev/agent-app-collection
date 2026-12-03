/**
 * Settings, Devices: the registers, handhelds, kitchen screens and displays
 * paired with this restaurant, online or not. "Add device" makes a pairing
 * code (6 characters, 15 minutes) shown big with its QR code; the device
 * types it (or scans the code) on its first screen. "Use this browser" turns
 * the browser in front of you into a device at once. A kind whose module has
 * not shipped is greyed out with what it needs.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { PageProps } from '../../lib/contract.ts';
import { Check, MonitorSmartphone, MoreHorizontal, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { Qr } from '../../components/device/Qr.tsx';
import { Button, ChoiceTiles, DataTable, Dialog, Empty, Field, Input, LoadError, Loading, Menu, MenuItem, MenuSep, Notice, Panel, Picker, StatusDot, confirmAsk } from '../../components/ui.tsx';
import type { Column } from '../../components/ui.tsx';
import { errMessage, op } from '../../lib/api.ts';
import { can, paired, useModules, useOutlet, useShell, useWho } from '../../lib/auth.tsx';
import { ago } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { changed, useOp } from '../../lib/live.ts';
import { navigate } from '../../lib/router.ts';
import { toast } from '../../lib/toast.ts';
import { DEVICE_KINDS } from '../../lib/types.ts';
import type { DeviceKind, DevicePrefs } from '../../lib/types.ts';
import { deviceView, KIND_ICON, KIND_MODULE, placeLabel } from '../../routes.tsx';
import { CodeBoxes } from '../pair/index.tsx';
import type { Settings } from './common.tsx';

export interface Device {
  id: string;
  name: string;
  kind: DeviceKind;
  outlet: string;
  station: string;
  prefs: DevicePrefs;
  last_seen: string;
  online: boolean;
  paired_at: string;
}

const READS = ['devices'];

/** The kinds a shipped module serves, and for the others what they need. */
function useKinds(): { kind: DeviceKind; ready: boolean; needs: string }[] {
  const shipped = useModules();
  return DEVICE_KINDS.map((k) => ({ kind: k, ready: deviceView(k, shipped) !== null, needs: placeLabel(KIND_MODULE[k]) }));
}

/** Where a device opens its pairing link: the public address when set, else this app's own address. */
function pairLink(code: string, settings: Settings | null): string {
  const base = settings !== null && settings.public_base_url.trim() !== '' ? settings.public_base_url.trim().replace(/\/+$/, '') + '/' : window.location.href.split('#')[0] ?? '';
  return `${base}#/pair/${code}`;
}

/** Minutes and seconds left of a pairing code. */
function useLeft(expires: string): string {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const ms = Date.parse(expires.replace(' ', 'T')) - now;
  if (!Number.isFinite(ms) || ms <= 0) return '';
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function PairingCode({ name, code, expires, onClose, onNew }: { name: string; code: string; expires: string; onClose: () => void; onNew: () => void }): React.JSX.Element {
  const settings = useOp<Settings>('settings.get', {}, ['settings'], { name: 'settings.get' });
  const left = useLeft(expires);
  const link = pairLink(code, settings.data);
  return (
    <Dialog
      open
      onClose={onClose}
      title={name}
      width={620}
      footer={
        <>
          {left === '' && (
            <Button icon={RefreshCw} onClick={onNew} className="me-auto">
              {t('devices.new_code')}
            </Button>
          )}
          <Button variant="primary" icon={Check} onClick={onClose}>
            {t('ui.done')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col items-center gap-5 py-2 sm:flex-row sm:items-center sm:justify-center sm:gap-8">
        <div className="flex flex-col items-center gap-3">
          <span className="ro-label">{t('devices.code')}</span>
          <CodeBoxes value={code} label={t('devices.code')} readOnly size="lg" />
          <span className={left === '' ? 'text-[12px] font-medium text-[var(--ro-bad)]' : 'ro-label'}>{left === '' ? t('devices.code_expired') : t('devices.code_left', { left })}</span>
        </div>
        <Qr value={link} size={152} label={t('devices.qr')} className={left === '' ? 'opacity-30' : ''} />
      </div>
    </Dialog>
  );
}

function KindField({ kind, onChange }: { kind: DeviceKind | ''; onChange: (k: DeviceKind) => void }): React.JSX.Element {
  const kinds = useKinds();
  return (
    <Field label={t('devices.kind')}>
      <ChoiceTiles<DeviceKind> value={kind} onChange={onChange} columns={4} label={t('devices.kind')} options={kinds.map((k) => ({ value: k.kind, label: t(`kind.${k.kind}`), icon: KIND_ICON[k.kind], disabled: !k.ready, note: k.ready ? undefined : t('devices.needs', { place: k.needs }) }))} />
    </Field>
  );
}

function OutletField({ value, onChange }: { value: string; onChange: (v: string) => void }): React.JSX.Element | null {
  const shell = useShell();
  if (shell.outlets.length < 2) return null;
  return (
    <Field label={t('devices.outlet')}>
      <Picker value={value} onChange={onChange} items={shell.outlets.map((o) => ({ value: o.id, label: o.name }))} label={t('devices.outlet')} />
    </Field>
  );
}

/** Add a device (a pairing code to type on it) or turn this browser into one (here). */
function AddDialog({ here, onClose, onCode }: { here: boolean; onClose: () => void; onCode: (device: string, name: string, code: string, expires: string) => void }): React.JSX.Element {
  const { id: current } = useOutlet();
  const kinds = useKinds();
  const [name, setName] = useState('');
  const [kind, setKind] = useState<DeviceKind | ''>(kinds.find((k) => k.ready)?.kind ?? '');
  const [outlet, setOutlet] = useState(current);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ok = name.trim() !== '' && kind !== '' && kinds.some((k) => k.kind === kind && k.ready);
  const save = async (): Promise<void> => {
    if (kind === '') return;
    setBusy(true);
    setError(null);
    try {
      if (here) {
        const r = await op<{ device_token: string }>('devices.pair-here', { outlet, name: name.trim(), kind }, { quiet: true });
        onClose();
        navigate('/');
        await paired(r.device_token);
        toast.success(t('devices.this_is_one'));
        return;
      }
      const r = await op<{ device: Device; code: string; expires: string }>('devices.add', { outlet, name: name.trim(), kind }, { quiet: true });
      changed(...READS);
      onClose();
      onCode(r.device.id, r.device.name, r.code, r.expires);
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
      title={here ? t('devices.use_here') : t('devices.add')}
      width={560}
      footer={
        <>
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" icon={here ? MonitorSmartphone : Plus} busy={busy} disabled={!ok} onClick={() => void save()}>
            {here ? t('devices.use_here') : t('devices.add')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label={t('devices.name')}>
          <Input value={name} onChange={(e) => setName(e.target.value)} autoFocus placeholder={kind !== '' ? t(`kind.${kind}`) : undefined} aria-label={t('devices.name')} />
        </Field>
        <KindField kind={kind} onChange={setKind} />
        <OutletField value={outlet} onChange={setOutlet} />
        {error !== null && <Notice tone="bad">{error}</Notice>}
      </div>
    </Dialog>
  );
}

function EditDialog({ device, onClose }: { device: Device; onClose: () => void }): React.JSX.Element {
  const [name, setName] = useState(device.name);
  const [kind, setKind] = useState<DeviceKind | ''>(device.kind);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await op('devices.update', { device: device.id, name: name.trim(), kind }, { quiet: true });
      changed(...READS);
      onClose();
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
      title={device.name}
      width={560}
      footer={
        <>
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" busy={busy} disabled={name.trim() === '' || kind === ''} onClick={() => void save()}>
            {t('ui.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label={t('devices.name')}>
          <Input value={name} onChange={(e) => setName(e.target.value)} autoFocus aria-label={t('devices.name')} />
        </Field>
        <KindField kind={kind} onChange={setKind} />
        {error !== null && <Notice tone="bad">{error}</Notice>}
      </div>
    </Dialog>
  );
}

export function DevicesSection({ params }: PageProps): React.JSX.Element {
  const who = useWho();
  const shell = useShell();
  const edit = can(who, 'admin', 'edit');
  const live = useOp<Device[]>('devices.list', {}, READS, { name: 'settings.devices' });
  const [adding, setAdding] = useState<'code' | 'here' | null>(null);
  const [code, setCode] = useState<{ device?: string | undefined; name: string; code: string; expires: string } | null>(null);
  const [editing, setEditing] = useState<Device | null>(null);
  // A link to '#/settings/devices/<id>' opens that device once the list is in.
  const openId = params['id'] ?? '';
  const opened = useRef('');
  useEffect(() => {
    if (openId === '' || opened.current === openId || live.data === null || !edit) return;
    const d = live.data.find((x) => x.id === openId);
    if (d !== undefined) {
      opened.current = openId;
      setEditing(d);
    }
  }, [openId, live.data, edit]);
  const outletName = useMemo(() => new Map(shell.outlets.map((o) => [o.id, o.name])), [shell.outlets]);
  const newCode = async (d: { id: string; name: string }): Promise<void> => {
    try {
      const r = await op<{ code: string; expires: string }>('devices.code', { device: d.id });
      setCode({ device: d.id, name: d.name, code: r.code, expires: r.expires });
    } catch {
      /* the toast says why */
    }
  };
  const remove = async (d: Device): Promise<void> => {
    if (!(await confirmAsk(t('devices.remove_q', { name: d.name }), t('devices.remove')))) return;
    try {
      await op('devices.remove', { device: d.id });
      changed(...READS);
    } catch {
      /* the toast says why */
    }
  };
  const columns: Column<Device>[] = useMemo(
    () => [
      {
        key: 'name',
        label: t('devices.name'),
        width: 'minmax(160px,2fr)',
        phone: 'title',
        sort: (d) => d.name,
        render: (d) => {
          const Icon = KIND_ICON[d.kind];
          return (
            <span className="flex min-w-0 items-center gap-2.5">
              <Icon size={15} aria-hidden className="shrink-0 text-[var(--ro-muted)]" />
              <span className="ro-wrap min-w-0 font-medium">{d.name}</span>
            </span>
          );
        },
      },
      { key: 'kind', label: t('devices.kind'), width: 'minmax(110px,1fr)', sort: (d) => d.kind, render: (d) => t(`kind.${d.kind}`) },
      ...(shell.outlets.length > 1 ? [{ key: 'outlet', label: t('devices.outlet'), width: 'minmax(120px,1fr)', hideBelow: 'lg' as const, render: (d: Device) => outletName.get(d.outlet) ?? '' }] : []),
      { key: 'seen', label: t('devices.last_seen'), width: '120px', hideBelow: 'xl', sort: (d) => d.last_seen, render: (d) => (d.last_seen !== '' ? ago(d.last_seen) : t('devices.never')) },
      { key: 'online', label: t('devices.status'), width: '100px', phone: 'end', sort: (d) => (d.online ? 1 : 0), render: (d) => <StatusDot tone={d.online ? 'good' : 'faint'} label={d.online ? t('devices.online') : t('devices.offline')} /> },
      ...(edit
        ? [
            {
              key: 'menu',
              label: '',
              width: '64px',
              align: 'right' as const,
              phone: 'hide' as const,
              render: (d: Device) => (
                <span onClick={(e) => e.stopPropagation()}>
                  <Menu icon={MoreHorizontal} label={t('ui.more')}>
                    {(close) => (
                      <>
                        <MenuItem icon={RefreshCw} onClick={() => (close(), void newCode(d))}>
                          {t('devices.new_code')}
                        </MenuItem>
                        <MenuItem icon={Pencil} onClick={() => (close(), setEditing(d))}>
                          {t('ui.edit')}
                        </MenuItem>
                        <MenuSep />
                        <MenuItem icon={Trash2} danger onClick={() => (close(), void remove(d))}>
                          {t('devices.remove')}
                        </MenuItem>
                      </>
                    )}
                  </Menu>
                </span>
              ),
            },
          ]
        : []),
    ],
    [shell.outlets, outletName, edit],
  );
  return (
    <>
      <Panel
        index="01"
        label={t('settings.devices')}
        flush
        aside={
          edit ? (
            <>
              <Button size="sm" icon={MonitorSmartphone} onClick={() => setAdding('here')}>
                {t('devices.use_here')}
              </Button>
              <Button size="sm" variant="primary" icon={Plus} onClick={() => setAdding('code')}>
                {t('devices.add')}
              </Button>
            </>
          ) : undefined
        }
      >
        {live.data === null ? (
          live.error !== null ? <LoadError message={live.error} onRetry={live.reload} /> : <Loading />
        ) : (
          <DataTable
            columns={columns}
            rows={live.data}
            rowKey={(d) => d.id}
            onRowClick={edit ? (d) => setEditing(d) : undefined}
            label={t('settings.devices')}
            empty={<Empty icon={MonitorSmartphone} title={t('devices.none')} action={edit ? <Button icon={Plus} onClick={() => setAdding('code')}>{t('devices.add')}</Button> : undefined} />}
          />
        )}
      </Panel>
      {adding !== null && <AddDialog here={adding === 'here'} onClose={() => setAdding(null)} onCode={(device, name, c, expires) => setCode({ device, name, code: c, expires })} />}
      {code !== null && <PairingCode name={code.name} code={code.code} expires={code.expires} onClose={() => setCode(null)} onNew={() => code.device !== undefined && void newCode({ id: code.device, name: code.name })} />}
      {editing !== null && <EditDialog device={editing} onClose={() => setEditing(null)} />}
    </>
  );
}
