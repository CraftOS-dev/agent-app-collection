/**
 * Where each mode starts when no check is open: the tables, as the live
 * floor (components/floor/FloorLive.tsx in pick mode: areas, status fill,
 * owner badges, timers, covers, totals; tap a free table, give the guests,
 * the check opens; tap a busy one, its check opens), and the bar tabs
 * (named tabs, and a new one).
 */
import { useState } from 'react';
import { Plus, Wine } from 'lucide-react';
import { Button, Empty, Money, toast } from '../ui.tsx';
import { FloorLive } from '../floor/FloorLive.tsx';
import { ago } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { NumberDialog, TextDialog } from './Dialogs.tsx';
import { useRegister } from './useRegister.tsx';

export function TablesHome(): React.JSX.Element {
  const r = useRegister();
  const [free, setFree] = useState<{ id: string; label: string; seats: number } | null>(null);
  const tap = (x: { table: string; label: string; check?: string }): void => {
    if (x.check !== undefined && x.check !== '') {
      void r.openCheck(x.check);
      return;
    }
    // The floor may be a moment behind: a check opened on another screen opens here too.
    const busy = r.open.find((c) => c.table === x.table);
    if (busy !== undefined) {
      void r.openCheck(busy.id);
      return;
    }
    const tb = r.st.tables.find((y) => y.id === x.table);
    if (tb?.status === 'blocked') {
      toast.info(t('register.table_is_blocked', { table: x.label }));
      return;
    }
    setFree({ id: x.table, label: x.label, seats: tb?.seats ?? 2 });
  };
  return (
    <div className="h-full min-h-0">
      <FloorLive outlet={r.st.outlet.id} mode="pick" onTable={tap} fit />
      <NumberDialog
        open={free !== null}
        title={t('register.guests_at', { table: free?.label ?? '' })}
        initial={Math.max(1, Math.min(2, free?.seats ?? 2))}
        quick={[1, 2, 3, 4, 5, 6, 7, 8]}
        min={1}
        max={500}
        ok={t('register.open_table')}
        onClose={() => setFree(null)}
        onDone={(n) => {
          const tb = free;
          setFree(null);
          if (tb !== null) void r.startCheck({ table: tb.id, covers: n });
        }}
      />
    </div>
  );
}

export function TabsHome(): React.JSX.Element {
  const r = useRegister();
  const tabs = r.open.filter((c) => c.mode === 'tab');
  const [asking, setAsking] = useState(false);
  return (
    <div className="ro-scroll flex h-full flex-col gap-3 overflow-y-auto p-3">
      <div className="flex items-center gap-2">
        <span className="ro-label flex-1">{t('register.open_tabs')}</span>
        <Button size="lg" icon={Plus} variant="primary" onClick={() => setAsking(true)}>
          {t('register.new_tab')}
        </Button>
      </div>
      {tabs.length === 0 ? (
        <Empty icon={Wine} title={t('register.no_tabs')} />
      ) : (
        <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))' }}>
          {tabs.map((c) => (
            <button key={c.id} type="button" onClick={() => void r.openCheck(c.id)} className="ro-focus ro-press flex min-h-[76px] min-w-0 flex-col justify-between rounded-[var(--ro-radius)] border border-[var(--ro-line)] bg-[var(--ro-raised)] p-3 text-start transition-colors hover:border-[var(--ro-line-2)] hover:bg-[var(--ro-hover)]">
              <span className="ro-wrap text-[15px] font-semibold leading-5">{c.name !== '' ? c.name : '#' + c.number}</span>
              <span className="flex items-center justify-between gap-2 text-[12px] text-[var(--ro-ink-2)]">
                <span className="truncate">{ago(c.opened_at)}</span>
                <Money minor={c.total_minor} currency={r.currency} className="text-[13px] text-[var(--ro-ink)]" />
              </span>
            </button>
          ))}
        </div>
      )}
      <TextDialog
        open={asking}
        title={t('register.new_tab')}
        label={t('register.tab_name')}
        initial=""
        required
        ok={t('register.open_tab')}
        onClose={() => setAsking(false)}
        onDone={(name) => {
          setAsking(false);
          void r.startCheck({ mode: 'tab', name });
        }}
      />
    </div>
  );
}
