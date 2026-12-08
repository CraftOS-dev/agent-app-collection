/**
 * A paired device's lock view: the people of this outlet whose role may use
 * this kind of device, as big touch tiles (initials in their colour); a tap
 * opens the PIN pad; the right PIN switches them in (devices.unlock). Five
 * wrong PINs lock that person for a few minutes: the pad says until when.
 */
import { useEffect, useState } from 'react';
import { ArrowLeft, Lock } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { op } from '../../lib/api.ts';
import { switchedIn } from '../../lib/auth.tsx';
import { clock, fmtDay, today } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { useOp } from '../../lib/live.ts';
import type { DeviceWho, OutletRef, RoleRef, StaffWho } from '../../lib/types.ts';
import { Avatar, Empty, IconButton, LoadError, Loading } from '../ui.tsx';
import { PinPad, usePinPad } from './PinPad.tsx';

/** One person who may switch in on this device (devices.tiles). */
export interface Tile {
  id: string;
  display_name: string;
  /** One of the 12 staff colours (1 to 12). */
  colour: number;
  role: RoleRef | null;
}

export function roleName(r: RoleRef | null | undefined): string {
  return r === null || r === undefined ? '' : r.name;
}

/** A clock that keeps time (a quarter-minute tick). */
export function useNow(every = 15000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), every);
    return () => window.clearInterval(id);
  }, [every]);
  return now;
}

function PinEntry({ person, onBack, single }: { person: Tile; onBack: () => void; single: boolean }): React.JSX.Element {
  const pad = usePinPad(async (pin) => {
    const r = await op<{ session_token: string; staff: StaffWho }>('devices.unlock', { staff: person.id, pin }, { quiet: true });
    await switchedIn(r.session_token);
  });
  return (
    <div className="ro-fade mx-auto flex w-full max-w-[360px] flex-col items-center gap-5">
      <div className="flex w-full items-center gap-3">
        {!single && <IconButton icon={ArrowLeft} label={t('device.back_to_tiles')} onClick={onBack} size={48} />}
        <div className="flex min-w-0 flex-1 items-center gap-3 rounded-[var(--ro-radius)] border border-[var(--ro-line)] bg-[var(--ro-panel)] py-2 pe-4 ps-2">
          <Avatar name={person.display_name} colour={person.colour} size={40} />
          <div className="min-w-0">
            <p className="ro-wrap text-[15px] font-semibold leading-5">{person.display_name}</p>
            <p className="truncate text-[12px] text-[var(--ro-muted)]">{roleName(person.role)}</p>
          </div>
        </div>
      </div>
      <PinPad pad={pad} />
    </div>
  );
}

export function LockView({ device }: { device: DeviceWho; outlet: OutletRef }): React.JSX.Element {
  const tiles = useOp<Tile[]>('devices.tiles', {}, ['staff', 'roles', 'devices'], { name: 'device.tiles' });
  const [picked, setPicked] = useState<Tile | null>(null);
  const now = useNow();
  const list = tiles.data ?? null;
  const single = list !== null && list.length === 1;
  useEffect(() => {
    if (list !== null && list.length === 1 && picked === null && list[0] !== undefined) setPicked(list[0]);
  }, [list, picked]);
  return (
    <div className="flex min-h-full flex-col items-center justify-center gap-6 px-4 py-6 md:py-10">
      <div className="flex flex-col items-center" aria-label={device.name}>
        <span className="ro-mono ro-num text-[26px] font-light leading-8 tracking-tight">{clock(now)}</span>
        <span className="ro-label mt-1 flex items-center gap-1.5">
          <Lock size={11} aria-hidden />
          {fmtDay(today(), { weekday: true, year: 'never' })}
        </span>
      </div>
      <div className="flex w-full min-w-0 justify-center">
        {list === null ? (
          tiles.error !== null ? <LoadError message={tiles.error} onRetry={tiles.reload} /> : <Loading />
        ) : picked !== null ? (
          <PinEntry key={picked.id} person={picked} single={single} onBack={() => setPicked(null)} />
        ) : list.length === 0 ? (
          <Empty icon={Lock} title={t('device.no_people')} />
        ) : (
          <div className="ro-fade w-full max-w-[720px]">
            <h1 className="mb-4 text-center text-[15px] font-semibold leading-6">{t('device.who')}</h1>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {list.map((p) => (
                <li key={p.id} className="min-w-0">
                  <button
                    type="button"
                    onClick={() => setPicked(p)}
                    className={cn('ro-focus ro-press flex min-h-[132px] w-full flex-col items-center justify-center gap-2.5 rounded-[var(--ro-radius)] border border-[var(--ro-line)] bg-[var(--ro-panel)] px-3 py-4 transition-colors hover:border-[var(--ro-line-2)] hover:bg-[var(--ro-hover)]')}
                  >
                    <Avatar name={p.display_name} colour={p.colour} size={56} />
                    <span className="ro-wrap max-w-full text-center text-[15px] font-semibold leading-5">{p.display_name}</span>
                    <span className="max-w-full truncate text-[12px] text-[var(--ro-muted)]">{roleName(p.role)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
