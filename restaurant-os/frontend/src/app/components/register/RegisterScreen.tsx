/**
 * The register: one screen with three modes (counter, tables, tabs). On a
 * tablet the check sits beside the menu; on a phone-sized handheld the check
 * stacks above the menu. The strip on top switches the mode, shows the
 * outlet's channels and rings Incoming (only when it has channels), opens
 * the checks and today's receipts, the 86 board and the cash drawer.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Armchair, Ban, Landmark, ListChecks, ShoppingBag, Wine } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { Button, LoadError, Loading, Segmented, StatusDot, Tag } from '../ui.tsx';
import { useOp } from '../../lib/live.ts';
import { t, tn } from '../../lib/i18n.ts';
import { CheckPanel } from './CheckPanel.tsx';
import { NumberDialog } from './Dialogs.tsx';
import { ChecksSheet } from './ChecksSheet.tsx';
import { EightySixPanel } from '../menu/EightySixBoard.tsx';
import { ServiceChannels } from '../channels/ServiceBar.tsx';
import { FiscalBlocked } from '../fiscal/FiscalBlocked.tsx';
import { DrawerSheet } from './Drawer.tsx';
import { TablesHome, TabsHome } from './Homes.tsx';
import { MenuPanel } from './MenuPanel.tsx';
import { PayPanel } from './PayPanel.tsx';
import { getRegisterUi, setRegisterUi } from './store.ts';
import type { RegisterMode } from './store.ts';
import { RegisterProvider, useRegister } from './useRegister.tsx';
import type { RegisterState } from './types.ts';

const STATE_READS = ['menu_items', 'menu_categories', 'modifier_groups', 'modifier_options', 'eighty_six', 'discount_presets', 'register_settings', 'cash_shifts', 'floor_items', 'areas', 'tax_rates', 'outlets', 'days', 'staff'];

function useWidth(): [React.RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement | null>(null);
  const [w, setW] = useState(1024);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el === null) return;
    setW(el.clientWidth);
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

function Strip({ narrow }: { narrow: boolean }): React.JSX.Element {
  const r = useRegister();
  const [checks, setChecks] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [six, setSix] = useState(false);
  const mode = r.ui.mode;
  const setMode = (m: RegisterMode): void => {
    r.leave();
    setRegisterUi({ mode: m, pane: m === 'tables' ? 'floor' : 'menu' });
  };
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-[var(--ro-line)] bg-[var(--ro-panel)] px-3 py-2">
      <Segmented
        value={mode}
        onChange={setMode}
        label={t('register.mode')}
        options={[
          { value: 'counter', label: narrow ? '' : t('register.mode_counter'), icon: ShoppingBag, title: t('register.mode_counter') },
          { value: 'tables', label: narrow ? '' : t('register.mode_tables'), icon: Armchair, title: t('register.mode_tables') },
          { value: 'tabs', label: narrow ? '' : t('register.mode_tabs'), icon: Wine, title: t('register.mode_tabs') },
        ]}
      />
      {r.st.me.training && <Tag tone="warn">{t('register.training')}</Tag>}
      <ServiceChannels outlet={r.st.outlet.id} currency={r.st.outlet.currency} fill />
      <Button icon={ListChecks} onClick={() => setChecks(true)} aria-label={t('register.checks')}>
        {narrow ? '' : t('register.checks')}
        {r.open.length > 0 && <span className="ro-num rounded-full bg-[var(--ro-active)] px-1.5 text-[11px] font-semibold leading-[18px] text-[var(--ro-ink-2)]">{tn('register.open_n', r.open.length)}</span>}
      </Button>
      <Button icon={Ban} onClick={() => setSix(true)} aria-label={t('register.eighty_six_board')}>
        {!narrow && t('register.eighty_six_board')}
      </Button>
      <Button icon={Landmark} onClick={() => setDrawer(true)} aria-label={t('register.drawer')}>
        {!narrow && t('register.drawer')}
        <StatusDot tone={r.st.shift !== null ? 'good' : 'faint'} />
      </Button>
      <ChecksSheet open={checks} onClose={() => setChecks(false)} />
      <EightySixPanel open={six} onClose={() => setSix(false)} outlet={r.device ? undefined : r.st.outlet.id} />
      <DrawerSheet
        open={drawer}
        onClose={() => {
          setDrawer(false);
          r.reload();
        }}
        outletParam={r.outletParam}
      />
    </div>
  );
}

function Body(): React.JSX.Element {
  const r = useRegister();
  const [ref, width] = useWidth();
  const wide = width >= 860;
  const { ui, check } = r;
  const home = check === null && r.pending.length === 0 && ui.mode !== 'counter';
  let body: React.JSX.Element;
  if (home) body = <div className="min-h-0 flex-1">{ui.mode === 'tables' ? <TablesHome /> : <TabsHome />}</div>;
  else if (wide)
    body = (
      <div className="grid min-h-0 flex-1" style={{ gridTemplateColumns: `minmax(320px, ${width >= 1200 ? 420 : 380}px) minmax(0, 1fr)` }}>
        <div className="min-h-0 border-e border-[var(--ro-line)] bg-[var(--ro-panel)]">
          <CheckPanel actions={!(ui.pane === 'pay' && check !== null)} />
        </div>
        <div className="min-h-0 bg-[var(--ro-page)]">{ui.pane === 'pay' && check !== null ? <PayPanel /> : <MenuPanel />}</div>
      </div>
    );
  else if (ui.pane === 'pay' && check !== null)
    body = (
      <div className="min-h-0 flex-1">
        <PayPanel />
      </div>
    );
  else
    body = (
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex h-[56%] min-h-0 shrink-0 flex-col border-b border-[var(--ro-line)] bg-[var(--ro-panel)]">
          <CheckPanel compact />
        </div>
        <div className="min-h-0 flex-1">
          <MenuPanel />
        </div>
      </div>
    );
  return (
    <div ref={ref} className="flex min-h-0 flex-1 flex-col">
      <Strip narrow={width < 520} />
      {body}
    </div>
  );
}

/** The register screen for a device view or the back-office page. */
export function RegisterScreen({ outlet, device, owner, startMode, link }: { outlet: string; device: boolean; owner: string; startMode: RegisterMode; link?: { check?: string | undefined; table?: string | undefined } | undefined }): React.JSX.Element {
  const st = useOp<RegisterState>('register.state', device ? {} : { outlet }, STATE_READS, { minGap: 1500, name: 'register.state' });
  // A different person (or outlet) starts on the mode's home.
  useEffect(() => {
    const u = getRegisterUi();
    const key = owner + '|' + outlet;
    if (u.owner !== key) setRegisterUi({ owner: key, mode: startMode, check: '', pane: startMode === 'tables' ? 'floor' : 'menu', seat: 1, course: '', split: '' });
  }, [owner, outlet, startMode]);
  if (st.data === null) return st.error !== null ? <LoadError message={st.error} onRetry={st.reload} /> : <Loading className="h-full" />;
  // The outlet's law asks for fiscal signing and nothing meets it: no sale until a person connects one or records a till alongside.
  if (st.data.fiscal?.blocked === true) return <FiscalBlocked outlet={st.data.outlet.id} fiscal={st.data.fiscal} onDone={st.reload} />;
  return (
    <RegisterProvider st={st.data} outlet={outlet} device={device} reloadState={st.reload}>
      <Links link={link} />
      <Body />
    </RegisterProvider>
  );
}

/** Deep links: #/register?check=<id> opens it; #/register?table=<id> opens the table's check, or asks the guests and starts one. */
function Links({ link }: { link?: { check?: string | undefined; table?: string | undefined } | undefined }): React.JSX.Element | null {
  const r = useRegister();
  const done = useRef('');
  const [ask, setAsk] = useState<{ id: string; label: string; seats: number } | null>(null);
  useEffect(() => {
    const key = (link?.check ?? '') + '|' + (link?.table ?? '');
    if (key === '|' || done.current === key) return;
    done.current = key;
    if (link?.check !== undefined && link.check !== '') {
      setRegisterUi({ mode: 'tables' });
      void r.openCheck(link.check);
      return;
    }
    const table = link?.table ?? '';
    if (table === '') return;
    setRegisterUi({ mode: 'tables' });
    const busy = r.open.find((c) => c.table === table);
    if (busy !== undefined) void r.openCheck(busy.id);
    else {
      const tb = r.st.tables.find((x) => x.id === table);
      setAsk({ id: table, label: tb?.label ?? '', seats: tb?.seats ?? 2 });
    }
  }, [link, r]);
  return (
    <NumberDialog
      open={ask !== null}
      title={t('register.guests_at', { table: ask?.label ?? '' })}
      initial={Math.min(2, ask?.seats ?? 2)}
      quick={[1, 2, 3, 4, 5, 6, 7, 8]}
      min={1}
      max={500}
      ok={t('register.open_table')}
      onClose={() => setAsk(null)}
      onDone={(n) => {
        const tb = ask;
        setAsk(null);
        if (tb !== null) void r.startCheck({ table: tb.id, covers: n });
      }}
    />
  );
}
