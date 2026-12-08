/**
 * The device shell (BUILD_SPEC 11.1): a paired device opens straight into its
 * job, full screen. No sidebar: a slim top bar (the outlet, the device, the
 * person in, Switch, a clock, the device's own settings) and the module's
 * deviceViews[kind] under it, full height.
 *
 * Registers, handhelds and the host stand open on the staff tiles (LockView)
 * until a person switches in with their PIN, and lock again after the
 * device's idle minutes (prefs.auto_lock_min, 5 by default; 0 never).
 * Kitchen, expo, board, display and kiosk screens need no person; someone
 * may still switch in so their actions carry their name.
 *
 * Screens that face guests (the order board and the customer display) show
 * no bar at all: only the job. Staff reach the device's settings through a
 * hidden door: press and hold the top right corner for three seconds, then
 * a manager (a role that may approve) enters their PIN.
 *
 * Inside, controls are 48px, rows 56px and text one step larger (.ro-device);
 * the device's text-size pref raises it again; its theme pref may pin light
 * or dark whatever the host shows.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeftRight, MonitorX, Settings2, ShieldCheck, Unplug, UserRound } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { OpError, op } from '../../lib/api.ts';
import { switchOut, unpair, useModules, useOutlet, useShell } from '../../lib/auth.tsx';
import { clock } from '../../lib/format.ts';
import { languageName, languageOf, t } from '../../lib/i18n.ts';
import { LanguageSelect } from '../LanguageSelect.tsx';
import { changed, useOp } from '../../lib/live.ts';
import { deviceView, placeLabel, KIND_MODULE } from '../../routes.tsx';
import { PERSON_KINDS } from '../../lib/types.ts';
import type { DeviceKind, DevicePrefs, DeviceWho, StaffWho } from '../../lib/types.ts';
import { ShellLive } from '../shell/counts.ts';
import { Avatar, Button, Dialog, Empty, Field, IconButton, LoadError, Loading, Segmented, confirmAsk, toast } from '../ui.tsx';
import { LockView, useNow } from './LockView.tsx';
import type { Tile } from './LockView.tsx';
import { PinPad, usePinPad } from './PinPad.tsx';

/** Screens that face guests: no bar, settings behind the hidden corner and a manager's PIN. */
export const GUEST_KINDS: ReadonlySet<DeviceKind> = new Set<DeviceKind>(['board', 'display']);

/** How long the corner is held before the manager PIN opens. */
const HOLD_MS = 3000;

/** The minutes a person stays in without touching the screen, by default. */
const DEFAULT_LOCK_MIN = 5;

/** The device's own theme pref pins data-theme on <html>, whatever the host sends meanwhile. */
function useDeviceTheme(theme: DevicePrefs['theme']): void {
  useEffect(() => {
    if (theme !== 'light' && theme !== 'dark') return;
    const root = document.documentElement;
    const pin = (): void => {
      if (root.getAttribute('data-theme') !== theme) root.setAttribute('data-theme', theme);
    };
    pin();
    const mo = new MutationObserver(pin);
    mo.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    return () => mo.disconnect();
  }, [theme]);
}

/** Switch the person out after `minutes` without a touch, a key or a scroll. */
function useAutoLock(active: boolean, minutes: number): void {
  useEffect(() => {
    if (!active || minutes <= 0) return;
    let timer = window.setTimeout(() => void switchOut(), minutes * 60000);
    const reset = (): void => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void switchOut(), minutes * 60000);
    };
    const events: (keyof WindowEventMap)[] = ['pointerdown', 'keydown', 'wheel', 'touchstart'];
    for (const e of events) window.addEventListener(e, reset, { passive: true });
    return () => {
      window.clearTimeout(timer);
      for (const e of events) window.removeEventListener(e, reset);
    };
  }, [active, minutes]);
}

function PrefsDialog({ device, onClose }: { device: DeviceWho; onClose: () => void }): React.JSX.Element {
  const [prefs, setPrefs] = useState<DevicePrefs>(device.prefs);
  const [busy, setBusy] = useState(false);
  const person = PERSON_KINDS.has(device.kind);
  const prints = device.kind === 'register' || device.kind === 'handheld';
  const save = async (): Promise<void> => {
    setBusy(true);
    try {
      await op('devices.prefs', { prefs });
      changed('devices');
      onClose();
    } catch {
      /* the toast says why */
    } finally {
      setBusy(false);
    }
  };
  const remove = async (): Promise<void> => {
    if (!(await confirmAsk(t('device.unpair_q'), t('device.unpair'), 'danger'))) return;
    await unpair();
    toast.success(t('device.unpaired'));
  };
  const lock = String(prefs.auto_lock_min ?? (person ? DEFAULT_LOCK_MIN : 0));
  const { outlet } = useOutlet();
  const outletLang = languageOf(outlet.language !== undefined && outlet.language !== '' ? outlet.language : outlet.locale);
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('device.settings')}
      width={460}
      footer={
        <>
          <Button variant="danger" icon={Unplug} onClick={() => void remove()} className="me-auto">
            {t('device.unpair')}
          </Button>
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" busy={busy} onClick={() => void save()}>
            {t('ui.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label={t('device.pref_theme')}>
          <Segmented value={prefs.theme ?? 'host'} onChange={(v) => setPrefs({ ...prefs, theme: v })} label={t('device.pref_theme')} options={[{ value: 'host', label: t('device.theme_host') }, { value: 'light', label: t('device.theme_light') }, { value: 'dark', label: t('device.theme_dark') }]} />
        </Field>
        <Field label={t('device.pref_text')}>
          <Segmented value={prefs.text_size ?? 'normal'} onChange={(v) => setPrefs({ ...prefs, text_size: v })} label={t('device.pref_text')} options={[{ value: 'normal', label: t('device.text_normal') }, { value: 'large', label: t('device.text_large') }, { value: 'larger', label: t('device.text_larger') }]} />
        </Field>
        {prints && (
          <Field label={t('device.pref_receipt')}>
            <Segmented value={String(prefs.receipt_width ?? 80) as '58' | '80'} onChange={(v) => setPrefs({ ...prefs, receipt_width: v === '58' ? 58 : 80 })} label={t('device.pref_receipt')} options={[{ value: '80', label: '80 mm' }, { value: '58', label: '58 mm' }]} />
          </Field>
        )}
        <Field label={t('device.pref_language')}>
          <LanguageSelect value={prefs.language ?? ''} onChange={(v) => setPrefs({ ...prefs, language: v })} label={t('device.pref_language')} auto={t('account.language_auto', { name: languageName(outletLang) })} />
        </Field>
        <Field label={t('device.pref_lock')}>
          <Segmented
            value={lock}
            onChange={(v) => setPrefs({ ...prefs, auto_lock_min: Number(v) })}
            label={t('device.pref_lock')}
            options={[
              { value: '0', label: t('device.lock_never') },
              { value: '2', label: t('device.lock_min', { n: 2 }) },
              { value: '5', label: t('device.lock_min', { n: 5 }) },
              { value: '15', label: t('device.lock_min', { n: 15 }) },
            ]}
          />
        </Field>
      </div>
    </Dialog>
  );
}

function TopBar({ device, onPrefs, onSwitchIn }: { device: DeviceWho; onPrefs: () => void; onSwitchIn: () => void }): React.JSX.Element {
  const shell = useShell();
  const { outlet } = useOutlet();
  const staff = shell.who.staff ?? null;
  const now = useNow();
  return (
    <header data-ro-shell-chrome="" className="flex h-14 shrink-0 items-center gap-2 border-b border-[var(--ro-line)] bg-[var(--ro-side)] pe-2 ps-4">
      <div className="flex min-w-0 flex-1 items-baseline gap-2">
        <span className="truncate text-[14px] font-semibold">{outlet.name}</span>
        <span className="ro-label hidden truncate sm:inline">{device.name}</span>
      </div>
      {staff !== null ? (
        <div className="flex min-w-0 shrink items-center gap-1.5">
          <Avatar name={staff.display_name !== '' ? staff.display_name : staff.name} colour={staff.colour} size={30} />
          <span className="hidden max-w-[160px] truncate text-[14px] font-medium sm:inline">{staff.display_name !== '' ? staff.display_name : staff.name}</span>
          <Button icon={ArrowLeftRight} onClick={() => void switchOut()} className="ro-tap ms-1">
            {t('device.switch')}
          </Button>
        </div>
      ) : (
        !PERSON_KINDS.has(device.kind) && (
          <Button icon={UserRound} variant="ghost" onClick={onSwitchIn} className="ro-tap">
            {t('device.switch_in')}
          </Button>
        )
      )}
      <span className="ro-mono ro-num shrink-0 px-2 text-[15px] font-light">{clock(now)}</span>
      <IconButton icon={Settings2} label={t('device.settings')} onClick={onPrefs} size={40} />
    </header>
  );
}

/**
 * The hidden door of a guest-facing screen: a corner that does nothing to a
 * tap; held for three seconds it opens the manager PIN. A faint ring fills
 * while it is held so staff know it is working.
 */
function HiddenCorner({ onOpen }: { onOpen: () => void }): React.JSX.Element {
  const timer = useRef<number | null>(null);
  const [holding, setHolding] = useState(false);
  const stop = (): void => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    setHolding(false);
  };
  useEffect(() => stop, []);
  return (
    <div
      data-ro-corner=""
      aria-hidden
      className="absolute end-0 top-0 z-40 flex size-20 touch-none select-none items-start justify-end p-2"
      onPointerDown={(e) => {
        e.preventDefault();
        stop();
        setHolding(true);
        timer.current = window.setTimeout(() => {
          timer.current = null;
          setHolding(false);
          onOpen();
        }, HOLD_MS);
      }}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={(e) => e.preventDefault()}
    >
      <svg viewBox="0 0 24 24" className={cn('size-7 -rotate-90 transition-opacity duration-150', holding ? 'opacity-60' : 'opacity-0')}>
        <circle cx="12" cy="12" r="10" fill="none" stroke="var(--ro-line-2)" strokeWidth="2" />
        <circle cx="12" cy="12" r="10" fill="none" stroke="var(--ro-ink-2)" strokeWidth="2" strokeDasharray="62.8" strokeDashoffset={holding ? 0 : 62.8} style={{ transition: holding ? `stroke-dashoffset ${HOLD_MS - 200}ms linear` : 'none' }} />
      </svg>
    </div>
  );
}

/**
 * A manager's PIN before a guest-facing screen's settings open. The PIN is
 * checked by the server (devices.unlock, with the person's lockout after
 * five wrong tries); the person is switched out again at once, so the
 * screen goes on working as itself. Only a role that may approve gets in.
 */
function ManagerGate({ onPass, onClose }: { onPass: () => void; onClose: () => void }): React.JSX.Element {
  const tiles = useOp<Tile[]>('devices.tiles', {}, ['staff', 'roles', 'devices'], { name: 'device.tiles' });
  const list = tiles.data ?? null;
  const [who, setWho] = useState('');
  const pick = who !== '' ? who : list !== null && list.length === 1 ? (list[0]?.id ?? '') : '';
  const pad = usePinPad(
    async (pin) => {
      const r = await op<{ session_token: string; staff: StaffWho }>('devices.unlock', { staff: pick, pin }, { quiet: true });
      await op('devices.lock', {}, { quiet: true }).catch(() => undefined);
      if (r.staff.limits.approve !== true) throw new OpError(403, 'not_manager', t('device.gate_manager_only'));
      onPass();
    },
    { disabled: pick === '' },
  );
  return (
    <Dialog
      open
      onClose={onClose}
      title={
        <span className="flex items-center gap-2">
          <ShieldCheck size={16} aria-hidden className="shrink-0" />
          {t('device.gate_title')}
        </span>
      }
      width={460}
      footer={
        <>
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" busy={pad.busy} disabled={pick === '' || pad.pin.length < 4} onClick={pad.submit}>
            {t('device.gate_open')}
          </Button>
        </>
      }
    >
      {list === null ? (
        tiles.error !== null ? (
          <LoadError message={tiles.error} onRetry={tiles.reload} />
        ) : (
          <Loading />
        )
      ) : (
        <div className="flex flex-col gap-4">
          <div role="radiogroup" aria-label={t('approve.who')} className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {list.map((a) => (
              <button
                key={a.id}
                type="button"
                role="radio"
                aria-checked={a.id === pick}
                onClick={() => {
                  setWho(a.id);
                  pad.clear();
                }}
                className={cn('ro-focus ro-tap flex min-h-[64px] min-w-0 flex-col items-center justify-center gap-1.5 rounded-[var(--ro-radius)] border px-2 py-2 transition-colors', a.id === pick ? 'border-[var(--ro-ink)] bg-[var(--ro-active)]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)] hover:bg-[var(--ro-hover)]')}
              >
                <Avatar name={a.display_name} colour={a.colour} size={30} />
                <span className="ro-wrap max-w-full text-center text-[13px] font-medium leading-4">{a.display_name}</span>
              </button>
            ))}
          </div>
          <div className={cn(pick === '' && 'pointer-events-none opacity-40')} aria-disabled={pick === ''}>
            <PinPad pad={pad} size="md" />
          </div>
        </div>
      )}
    </Dialog>
  );
}

/** The job of this device, or the reason it has none yet. */
function Job({ device }: { device: DeviceWho }): React.JSX.Element {
  const shell = useShell();
  const shipped = useModules();
  const { outlet } = useOutlet();
  const View = deviceView(device.kind, shipped);
  if (View === null)
    return (
      <div className="flex h-full items-center justify-center p-6">
        <Empty icon={MonitorX} title={t('device.needs', { place: placeLabel(KIND_MODULE[device.kind]) })} action={<Button icon={Unplug} onClick={() => void unpair()}>{t('device.unpair')}</Button>} />
      </div>
    );
  return <View device={device} outlet={outlet} staff={shell.who.staff ?? null} />;
}

export function DeviceFrame(): React.JSX.Element {
  const shell = useShell();
  const device = shell.who.device;
  const staff = shell.who.staff ?? null;
  const { outlet } = useOutlet();
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [gate, setGate] = useState(false);
  const [switching, setSwitching] = useState(false);
  const needsPerson = device !== undefined && PERSON_KINDS.has(device.kind);
  const guestFacing = device !== undefined && GUEST_KINDS.has(device.kind);
  const prefs = device?.prefs ?? {};
  useDeviceTheme(prefs.theme);
  useAutoLock(staff !== null, prefs.auto_lock_min ?? (needsPerson ? DEFAULT_LOCK_MIN : 0));
  const closeSwitch = useCallback(() => setSwitching(false), []);
  // A person who switched in on a kitchen screen closes the tiles.
  const was = useRef(staff?.id ?? '');
  useEffect(() => {
    if ((staff?.id ?? '') !== was.current && staff !== null) setSwitching(false);
    was.current = staff?.id ?? '';
  }, [staff]);
  useEffect(() => {
    document.title = device !== undefined ? `${device.name} · ${t('app.name')}` : t('app.name');
  }, [device]);
  if (device === undefined) return <div className="h-[100dvh] bg-[var(--ro-page)]" />;
  const locked = (needsPerson && staff === null) || switching;
  return (
    <div className={cn('ro-device flex h-[100dvh] w-full flex-col overflow-hidden bg-[var(--ro-page)] text-[var(--ro-ink)]', prefs.text_size === 'large' && 'ro-text-large', prefs.text_size === 'larger' && 'ro-text-larger')} style={{ fontFamily: 'var(--ro-font)' }}>
      <ShellLive gap={5000} />
      {!guestFacing && <TopBar device={device} onPrefs={() => setPrefsOpen(true)} onSwitchIn={() => setSwitching(true)} />}
      <main id="ro-main" className="ro-scroll relative min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
        {guestFacing && !locked && <HiddenCorner onOpen={() => setGate(true)} />}
        {locked ? (
          <>
            {switching && !needsPerson && (
              <div className="absolute end-4 top-4 z-10">
                <Button onClick={closeSwitch}>{t('ui.cancel')}</Button>
              </div>
            )}
            <LockView device={device} outlet={outlet} />
          </>
        ) : (
          <Job device={device} />
        )}
      </main>
      {gate && (
        <ManagerGate
          onClose={() => setGate(false)}
          onPass={() => {
            setGate(false);
            setPrefsOpen(true);
          }}
        />
      )}
      {prefsOpen && <PrefsDialog device={device} onClose={() => setPrefsOpen(false)} />}
    </div>
  );
}
