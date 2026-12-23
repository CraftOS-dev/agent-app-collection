/**
 * The kitchen's device views (BUILD_SPEC 3.3.3, 11.2): a kitchen screen
 * (one station, chosen on the screen itself the first time and changeable
 * from its settings, kept in the device's prefs), the expo and the order
 * board. They need nobody switched in; a person who switches in acts with
 * their own role.
 */
import { useState } from 'react';
import { ChefHat } from 'lucide-react';
import { Dialog, Loading } from '../../components/ui.tsx';
import { ExpoScreen } from '../../components/kitchen/ExpoScreen.tsx';
import { OrderBoard } from '../../components/kitchen/OrderBoard.tsx';
import { ScreenDialog, StationList } from '../../components/kitchen/ScreenDialog.tsx';
import { StationScreen } from '../../components/kitchen/StationScreen.tsx';
import { readLayout, writeLayout } from '../../components/kitchen/types.ts';
import type { KStation, ScreenLayout } from '../../components/kitchen/types.ts';
import { op } from '../../lib/api.ts';
import { can, refreshShell, useWho } from '../../lib/auth.tsx';
import type { DeviceViewProps } from '../../lib/contract.ts';
import { t } from '../../lib/i18n.ts';
import { changed, useOp } from '../../lib/live.ts';

/** Nobody in: the screen acts as itself (kitchen and expo screens may work the tickets); a person in: their role. */
function useCanWork(): boolean {
  const who = useWho();
  if (who.staff === null || who.staff === undefined) return who.device?.kind === 'kitchen' || who.device?.kind === 'expo';
  return can(who, 'kitchen', 'edit');
}

async function saveLayout(l: ScreenLayout): Promise<void> {
  await op('devices.prefs', { prefs: { layout: writeLayout(l) } });
  changed('devices');
  await refreshShell();
}

function useStations(): KStation[] | null {
  const live = useOp<{ stations: KStation[] }>('stations.list', {}, ['stations'], { keep: true, name: 'stations.list' });
  return live.data === null ? null : live.data.stations.filter((s) => s.kind !== 'expo');
}

/** First open: which station this screen shows. */
function ChooseStation({ stations, onPick }: { stations: KStation[]; onPick: (id: string) => void }): React.JSX.Element {
  return (
    <div className="flex h-full items-start justify-center overflow-y-auto p-4 sm:items-center">
      <div className="w-full max-w-[520px]">
        <h1 className="mb-4 flex items-center gap-2 text-[20px] font-semibold">
          <ChefHat size={22} strokeWidth={1.9} aria-hidden />
          {t('kitchen.choose_station')}
        </h1>
        <StationList stations={stations} value="" onPick={onPick} />
      </div>
    </div>
  );
}

export function KitchenDevice({ device, outlet }: DeviceViewProps): React.JSX.Element {
  const layout = readLayout(device.prefs.layout);
  const chosen = layout.st !== '' ? layout.st : device.station;
  const stations = useStations();
  const canWork = useCanWork();
  const [picking, setPicking] = useState(false);
  const [screen, setScreen] = useState(false);
  if (stations === null) return <Loading className="h-full" />;
  const valid = chosen === '*' || stations.some((s) => s.id === chosen);
  const pick = (id: string): void => {
    setPicking(false);
    void saveLayout({ ...layout, st: id });
  };
  if (!valid) return <ChooseStation stations={stations} onPick={pick} />;
  const station = chosen === '*' ? '' : chosen;
  const prints = stations.some((s) => s.print && (station === '' || s.id === station));
  return (
    <>
      <StationScreen outlet={outlet.id} station={station} device={device} canEdit={canWork} columns={layout.cols} imageChits={layout.img === 1} onPickStation={() => setPicking(true)} onScreen={() => setScreen(true)} />
      <Dialog open={picking} onClose={() => setPicking(false)} title={t('kitchen.station')} width={440}>
        <StationList stations={stations} value={chosen} onPick={pick} />
      </Dialog>
      {screen && <ScreenDialog layout={{ ...layout, st: chosen }} stations={stations} chits={prints} onSave={saveLayout} onClose={() => setScreen(false)} />}
    </>
  );
}

export function ExpoDevice({ device, outlet }: DeviceViewProps): React.JSX.Element {
  const layout = readLayout(device.prefs.layout);
  const canWork = useCanWork();
  const [screen, setScreen] = useState(false);
  return (
    <>
      <ExpoScreen outlet={outlet.id} device canEdit={canWork} columns={layout.cols} onScreen={() => setScreen(true)} />
      {screen && <ScreenDialog layout={layout} stations={[]} chits={false} station={false} onSave={saveLayout} onClose={() => setScreen(false)} />}
    </>
  );
}

export function BoardDevice({ outlet }: DeviceViewProps): React.JSX.Element {
  return <OrderBoard outlet={outlet.id} />;
}

