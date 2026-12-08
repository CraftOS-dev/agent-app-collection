/**
 * The Kitchen place for managers on a laptop or phone:
 *   Overview  every station at a glance (open, late, oldest, average today)
 *   Pass      the same screen a station or the expo shows, live
 *   Settings  when orders are ready, the order board, chime, printed chits
 */
import { useState } from 'react';
import { LayoutGrid, MonitorPlay, Settings2 } from 'lucide-react';
import { Dialog, PageHeader, Tabs } from '../../components/ui.tsx';
import type { TabDef } from '../../components/ui.tsx';
import { ExpoScreen } from '../../components/kitchen/ExpoScreen.tsx';
import { ScreenDialog, StationList } from '../../components/kitchen/ScreenDialog.tsx';
import { StationScreen } from '../../components/kitchen/StationScreen.tsx';
import type { KStation, ScreenLayout, SettingsRead } from '../../components/kitchen/types.ts';
import { can, useOutlet, useWho } from '../../lib/auth.tsx';
import type { PageProps } from '../../lib/contract.ts';
import { t } from '../../lib/i18n.ts';
import { useOp } from '../../lib/live.ts';
import { setQuery } from '../../lib/router.ts';
import { KitchenOverview } from './Overview.tsx';
import { KitchenSettings } from './KitchenSettings.tsx';

type Tab = 'overview' | 'pass' | 'settings';
const COLS_KEY = 'ro.kitchen.cols';

function readCols(): number {
  try {
    const n = Number(window.localStorage.getItem(COLS_KEY) ?? '0');
    return Number.isInteger(n) && n >= 0 && n <= 10 ? n : 0;
  } catch {
    return 0;
  }
}

function Pass({ outlet, station, stations, canEdit }: { outlet: string; station: string; stations: KStation[]; canEdit: boolean }): React.JSX.Element {
  const [cols, setCols] = useState(readCols);
  const [picking, setPicking] = useState(false);
  const [screen, setScreen] = useState(false);
  const pick = (id: string): void => {
    setQuery({ station: id === '*' ? null : id });
    setPicking(false);
  };
  const save = async (l: ScreenLayout): Promise<void> => {
    setCols(l.cols);
    try {
      window.localStorage.setItem(COLS_KEY, String(l.cols));
    } catch {
      /* this visit only */
    }
    setQuery({ station: l.st === '*' || l.st === '' ? null : l.st });
  };
  const all: KStation[] = [...stations, { id: 'expo', name: t('kitchen.expo'), kind: 'expo', print: false, sort: 999 }];
  return (
    <>
      {station === 'expo' ? (
        <ExpoScreen outlet={outlet} device={false} canEdit={canEdit} columns={cols} onScreen={() => setScreen(true)} onPickStation={() => setPicking(true)} />
      ) : (
        <StationScreen outlet={outlet} station={station} device={null} canEdit={canEdit} columns={cols} onPickStation={() => setPicking(true)} onScreen={() => setScreen(true)} />
      )}
      <Dialog open={picking} onClose={() => setPicking(false)} title={t('kitchen.station')} width={440}>
        <StationList stations={all} value={station === '' ? '*' : station} onPick={pick} />
      </Dialog>
      {screen && <ScreenDialog layout={{ st: station === '' ? '*' : station, cols, img: 0 }} stations={all} chits={false} onSave={save} onClose={() => setScreen(false)} />}
    </>
  );
}

export function KitchenPage({ query }: PageProps): React.JSX.Element {
  const who = useWho();
  const { id: outlet } = useOutlet();
  const tabQ = query.get('tab') ?? 'overview';
  const tab: Tab = tabQ === 'pass' || tabQ === 'settings' ? tabQ : 'overview';
  const station = query.get('station') ?? '';
  const st = useOp<SettingsRead>('kitchen.settings', { outlet }, ['stations', 'kitchen_settings'], { keep: true, name: 'kitchen.settings' });
  const tabs: TabDef<Tab>[] = [
    { value: 'overview', label: t('kitchen.tab.overview'), icon: LayoutGrid },
    { value: 'pass', label: t('kitchen.tab.pass'), icon: MonitorPlay },
    { value: 'settings', label: t('kitchen.tab.settings'), icon: Settings2 },
  ];
  return (
    <div className="flex h-full min-h-0 flex-col max-md:pb-[calc(56px+env(safe-area-inset-bottom))]">
      <PageHeader title={t('kitchen.title')} />
      <div className="px-4 md:px-6">
        <Tabs value={tab} onChange={(v) => setQuery({ tab: v === 'overview' ? null : v })} tabs={tabs} label={t('kitchen.title')} />
      </div>
      {tab === 'pass' ? (
        <div className="mx-0 mb-0 mt-3 flex min-h-[520px] flex-1 flex-col overflow-hidden border-y border-[var(--ro-line)] md:mx-6 md:mb-6 md:rounded-[var(--ro-radius)] md:border">
          <Pass outlet={outlet} station={station} stations={st.data?.stations ?? []} canEdit={can(who, 'kitchen', 'edit')} />
        </div>
      ) : (
        <div className="mx-auto w-full max-w-[1440px] px-4 pb-24 pt-4 md:px-6 md:pb-10">
          {tab === 'overview' ? <KitchenOverview outlet={outlet} onOpen={(id) => setQuery({ tab: 'pass', station: id })} /> : <KitchenSettings outlet={outlet} />}
        </div>
      )}
    </div>
  );
}
