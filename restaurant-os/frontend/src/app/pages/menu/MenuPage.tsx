/**
 * The Menu place: one read (menu.state) for the outlet, five tabs.
 *   Items      categories on the start side (drag to reorder) and their items
 *              (dense list or tiles); an item opens in the editor sheet
 *   Modifiers  the library of choice groups and their options
 *   Hours      menus with their days, times and channels; price windows
 *   Routing    stations, the station and course of each category, courses
 *   86         the 86 board
 * One primary action per tab; import and export sit beside it.
 */
import { useState } from 'react';
import { Ban, BookOpen, Clock3, Download, Layers, ListPlus, Plus, Route as RouteIcon, Upload } from 'lucide-react';
import { Button, LoadError, Loading, PageBody, PageHeader, Tabs } from '../../components/ui.tsx';
import type { TabDef } from '../../components/ui.tsx';
import { download } from '../../lib/api.ts';
import { can, useOutlet, useWho } from '../../lib/auth.tsx';
import type { PageProps } from '../../lib/contract.ts';
import { t, tn } from '../../lib/i18n.ts';
import { useOp } from '../../lib/live.ts';
import { navigate, setQuery } from '../../lib/router.ts';
import { EightySixBoard } from '../../components/menu/EightySixBoard.tsx';
import { MENU_READS } from './types.ts';
import type { MenuState } from './types.ts';
import { ItemsTab } from './ItemsTab.tsx';
import { ItemSheet } from './ItemSheet.tsx';
import { ModifiersTab } from './ModifiersTab.tsx';
import { HoursTab } from './HoursTab.tsx';
import { RoutingTab } from './RoutingTab.tsx';
import { ImportDialog } from './ImportDialog.tsx';

type Tab = 'items' | 'modifiers' | 'hours' | 'routing' | '86';
const TABS: Tab[] = ['items', 'modifiers', 'hours', 'routing', '86'];

export function MenuPage({ params, query }: PageProps): React.JSX.Element {
  const who = useWho();
  const { id: outlet } = useOutlet();
  const edit = can(who, 'menu', 'edit');
  const state = useOp<MenuState>('menu.state', { outlet }, MENU_READS, { keep: true, name: 'menu.state', minGap: 800 });
  const tabQ = query.get('tab') ?? 'items';
  const tab: Tab = (TABS as string[]).includes(tabQ) ? (tabQ as Tab) : 'items';
  const itemId = params['id'] ?? query.get('item') ?? '';
  const category = query.get('category') ?? '';
  const [importing, setImporting] = useState(false);
  // Each tab's "new" asks the tab to open its dialog (a counter so a second click opens it again).
  const [adding, setAdding] = useState<{ tab: Tab; n: number }>({ tab: 'items', n: 0 });

  const openItem = (id: string): void => {
    if (params['id'] !== undefined) navigate('/menu', { item: id, category: category || undefined });
    else setQuery({ item: id });
  };
  const closeItem = (): void => {
    if (params['id'] !== undefined) navigate('/menu', { category: category || undefined });
    else setQuery({ item: null });
  };

  const data = state.data;
  const tabs: TabDef<Tab>[] = [
    { value: 'items', label: t('menu.tab.items'), icon: BookOpen },
    { value: 'modifiers', label: t('menu.tab.modifiers'), icon: Layers },
    { value: 'hours', label: t('menu.tab.hours'), icon: Clock3 },
    { value: 'routing', label: t('menu.tab.routing'), icon: RouteIcon },
    { value: '86', label: t('menu.tab.86'), icon: Ban, count: data?.eighty_six.length ?? 0, countText: tn('menu.86.n_items', data?.eighty_six.length ?? 0) },
  ];
  const primary =
    !edit || tab === '86' ? null : tab === 'items' ? (
      <Button variant="primary" icon={Plus} onClick={() => openItem('new')}>
        {t('menu.new_item')}
      </Button>
    ) : (
      <Button variant="primary" icon={tab === 'modifiers' ? ListPlus : Plus} onClick={() => setAdding({ tab, n: adding.n + 1 })}>
        {tab === 'modifiers' ? t('menu.new_group') : tab === 'hours' ? t('menu.new_menu') : t('menu.new_station')}
      </Button>
    );

  return (
    <>
      <PageHeader title={t('menu.title')}>
        {tab === 'items' && (
          <>
            {edit && (
              <Button icon={Upload} onClick={() => setImporting(true)}>
                {t('menu.import')}
              </Button>
            )}
            <Button icon={Download} onClick={() => void download('menu.export', { outlet }, 'save', 'menu.csv')}>
              {t('menu.export')}
            </Button>
          </>
        )}
        {primary}
      </PageHeader>
      <PageBody>
        <Tabs value={tab} onChange={(v) => setQuery({ tab: v === 'items' ? null : v, item: null })} tabs={tabs} label={t('menu.title')} className="mb-4" />
        {data === null ? (
          state.error !== null ? (
            <LoadError message={state.error} onRetry={state.reload} />
          ) : (
            <Loading />
          )
        ) : tab === 'items' ? (
          <ItemsTab state={data} category={category} edit={edit} onOpen={openItem} onImport={() => setImporting(true)} />
        ) : tab === 'modifiers' ? (
          <ModifiersTab state={data} edit={edit} adding={adding.tab === 'modifiers' ? adding.n : 0} />
        ) : tab === 'hours' ? (
          <HoursTab state={data} edit={edit} adding={adding.tab === 'hours' ? adding.n : 0} />
        ) : tab === 'routing' ? (
          <RoutingTab state={data} edit={edit} adding={adding.tab === 'routing' ? adding.n : 0} />
        ) : (
          <EightySixBoard outlet={outlet} canEdit={can(who, 'menu', 'edit') || can(who, 'kitchen', 'edit') || can(who, 'service', 'edit') || can(who, 'register', 'edit')} />
        )}
      </PageBody>
      {data !== null && itemId !== '' && <ItemSheet key={itemId} id={itemId} state={data} edit={edit} category={category} onClose={closeItem} onOpen={openItem} />}
      {importing && data !== null && <ImportDialog state={data} onClose={() => setImporting(false)} />}
    </>
  );
}
