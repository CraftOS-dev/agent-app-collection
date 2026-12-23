/**
 * The Safety place opens on Today (what the kitchen must check now) with the
 * inspector's records one tap away. A business that has not set food
 * safety up yet sees three one-tap starts instead (managers): the starter
 * checklists, a first fridge, the certificates.
 */
import { useState } from 'react';
import { ClipboardList, FileBadge, ListChecks, Refrigerator, ShieldCheck, Thermometer } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { errMessage, op } from '../../lib/api.ts';
import { can, useOutlet, useWho } from '../../lib/auth.tsx';
import { t } from '../../lib/i18n.ts';
import { changed } from '../../lib/live.ts';
import { navigate } from '../../lib/router.ts';
import { toast } from '../../lib/toast.ts';
import { Button, Dialog, Empty, PageBody, PageHeader, Panel } from '../../components/ui.tsx';
import { POINT_ICON, READS, StateChip, fmtTemp, limitText, pointLook, useSafetyToday } from '../../components/safety/bits.tsx';
import { PointDialog } from '../../components/safety/PointDialog.tsx';
import { ReadingDialog } from '../../components/safety/TempEntry.tsx';
import { TodayView, logReading } from '../../components/safety/TodayView.tsx';
import { RunView } from '../../components/safety/RunView.tsx';
import type { PageProps } from '../../lib/contract.ts';
import type { PointNow, Run, Starter } from '../../components/safety/types.ts';

/** First open: the starter checklists, a first fridge, certificates (managers). */
function SetupPanel(): React.JSX.Element {
  const who = useWho();
  const { id: outlet } = useOutlet();
  const [busy, setBusy] = useState(false);
  const [point, setPoint] = useState(false);
  if (!can(who, 'safety', 'full')) return <Empty icon={ShieldCheck} title={t('safety.today.nothing')} />;
  const starters = async (): Promise<void> => {
    setBusy(true);
    try {
      const s = await op<{ starters: Starter[] }>('checklists.starters', { outlet });
      for (const x of s.starters.filter((y) => y.key !== 'deep_clean')) await op('checklists.save', { outlet, name: x.name, kind: x.kind, due: x.due, days: x.days, items: x.items, status: 'active' }, { quiet: true });
      changed(...READS.lists);
      toast.success(t('safety.setup.starters_done'));
    } catch (err) {
      toast.error(errMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const tiles = [
    { key: 'lists', icon: ListChecks, label: t('safety.setup.starters'), run: () => void starters() },
    { key: 'fridge', icon: Refrigerator, label: t('safety.setup.fridge'), run: () => setPoint(true) },
    { key: 'certs', icon: FileBadge, label: t('safety.setup.certs'), run: () => navigate('/safety/certificates') },
  ];
  return (
    <Panel index="01" label={t('safety.setup.title')}>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {tiles.map((x) => {
          const Icon = x.icon;
          return (
            <button key={x.key} type="button" disabled={busy} onClick={x.run} className="ro-focus flex min-h-[96px] flex-col items-center justify-center gap-2 rounded-[var(--ro-radius)] border border-[var(--ro-line)] bg-[var(--ro-raised)] px-3 py-4 text-center text-[14px] font-medium transition-colors hover:border-[var(--ro-line-2)] hover:bg-[var(--ro-hover)] disabled:opacity-60">
              <Icon size={22} strokeWidth={1.7} aria-hidden />
              <span className="ro-wrap">{x.label}</span>
            </button>
          );
        })}
      </div>
      {point && <PointDialog point={null} onClose={() => setPoint(false)} />}
    </Panel>
  );
}

/** Pick a point, then take its reading (the page's one primary action). */
export function LogPicker({ points, onClose }: { points: PointNow[]; onClose: () => void }): React.JSX.Element {
  const [pick, setPick] = useState<PointNow | null>(null);
  if (pick !== null) return <ReadingDialog band={pick} save={(v, code, action) => logReading(pick.id, v, code, action)} onClose={onClose} />;
  return (
    <Dialog open onClose={onClose} title={t('safety.today.log')} width={520}>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {points.map((p) => {
          const Icon = POINT_ICON[p.kind];
          const outNow = p.last !== null && !p.last.ok;
          return (
            <button key={p.id} type="button" onClick={() => setPick(p)} className={cn('ro-focus flex min-h-16 items-center gap-3 rounded-[var(--ro-radius)] border border-[var(--ro-line)] bg-[var(--ro-raised)] px-3 py-2 text-start transition-colors hover:bg-[var(--ro-hover)]', p.state === 'late' && 'border-[var(--ro-bad)]')}>
              <Icon size={18} aria-hidden className="shrink-0 text-[var(--ro-ink-2)]" />
              <span className="min-w-0 flex-1">
                <span className="ro-wrap block text-[14px] font-semibold">{p.name}</span>
                <span className="block text-[12px] text-[var(--ro-muted)]">{p.last !== null ? fmtTemp(p.last.value, p.unit) : limitText(p)}</span>
              </span>
              <StateChip look={pointLook(p.state, outNow)} />
            </button>
          );
        })}
      </div>
    </Dialog>
  );
}

export function TodayPage(): React.JSX.Element {
  const who = useWho();
  const live = useSafetyToday();
  const [log, setLog] = useState(false);
  const points = live.data?.points ?? [];
  return (
    <>
      <PageHeader title={t('safety.title')}>
        <Button icon={ClipboardList} onClick={() => navigate('/safety/records')}>
          {t('safety.nav.records')}
        </Button>
        {can(who, 'safety', 'edit') && points.length > 0 && (
          <Button variant="primary" icon={Thermometer} onClick={() => setLog(true)}>
            {t('safety.today.log')}
          </Button>
        )}
      </PageHeader>
      <PageBody>
        <TodayView onOpenRun={(id) => navigate(`/safety/run/${id}`)} setup={<SetupPanel />} />
      </PageBody>
      {log && <LogPicker points={points} onClose={() => setLog(false)} />}
    </>
  );
}

export function RunPage({ params }: PageProps): React.JSX.Element {
  const id = params['id'] ?? '';
  const [title, setTitle] = useState('');
  return (
    <>
      <PageHeader title={title !== '' ? title : t('safety.run.title')} back="/safety" />
      <PageBody className="max-w-[920px]">
        <RunView runId={id} onRun={(r: Run) => setTitle(r.name)} />
      </PageBody>
    </>
  );
}
