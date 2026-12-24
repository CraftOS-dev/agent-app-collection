/**
 * Settings, Data: the audit log (who did what, when: a member, a staff
 * member on a device, a device, your AI agent, the app itself; with the
 * manager who approved and the reason; your AI agent's direct changes can be
 * put back from here) and the export of one table as CSV.
 */
import { useMemo, useState } from 'react';
import { Download, ScrollText } from 'lucide-react';
import { Button, DataTable, DateRange, Empty, LinkButton, LoadError, Loading, Panel, Segmented, Select, Tag, confirmAsk } from '../../components/ui.tsx';
import type { Column, Tone } from '../../components/ui.tsx';
import { download, op } from '../../lib/api.ts';
import { can, useWho } from '../../lib/auth.tsx';
import { fmtDateTime, humanize } from '../../lib/format.ts';
import { has, t } from '../../lib/i18n.ts';
import { changed, useOp } from '../../lib/live.ts';

export type ActorKind = 'member' | 'staff' | 'agent' | 'device' | 'system';

/** One audit row (audit.list entries). */
export interface AuditRow {
  id: string;
  at: string;
  actor_kind: ActorKind;
  who: string;
  op: string;
  summary: string;
  approver_name: string;
  reason: string;
  revertible: boolean;
}

const ACTOR_TONE: Record<ActorKind, Tone> = { member: 'neutral', staff: 'neutral', agent: 'agent', device: 'faint', system: 'faint' };

const PAGE = 50;

/** The tables data.export writes as CSV. */
const EXPORTS = ['audit', 'staff', 'members', 'outlets', 'tax_rates', 'devices'] as const;
type ExportWhat = (typeof EXPORTS)[number];

function opLabel(name: string): string {
  return has(`op.${name}`) ? t(`op.${name}`) : humanize(name.replace('.', ' '));
}

export function DataSection(): React.JSX.Element {
  const who = useWho();
  const full = can(who, 'admin', 'full');
  const [actor, setActor] = useState<'' | ActorKind>('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [pages, setPages] = useState(1);
  const [what, setWhat] = useState<ExportWhat>('audit');
  const [busy, setBusy] = useState(false);
  const live = useOp<{ entries: AuditRow[]; total: number }>('audit.list', { actor: actor === '' ? undefined : actor, from: from === '' ? undefined : from, to: to === '' ? undefined : to, limit: PAGE * pages }, ['audit'], { name: 'settings.audit', keep: true });
  const rows = live.data?.entries ?? null;
  const total = live.data?.total ?? 0;
  const revert = async (r: AuditRow): Promise<void> => {
    if (!(await confirmAsk(t('audit.revert_q'), t('audit.revert'), 'primary'))) return;
    try {
      await op('audit.revert', { entry: r.id });
      changed('audit');
    } catch {
      /* the toast says why */
    }
  };
  const columns: Column<AuditRow>[] = useMemo(
    () => [
      { key: 'when', label: t('audit.when'), width: '150px', mono: true, phone: 'end', sort: (r) => r.at, render: (r) => fmtDateTime(r.at) },
      {
        key: 'who',
        label: t('audit.who'),
        width: 'minmax(130px,1fr)',
        render: (r) => (
          <span className="flex min-w-0 items-center gap-1.5">
            <Tag tone={ACTOR_TONE[r.actor_kind] ?? 'faint'}>{t(`audit.actor.${r.actor_kind}`)}</Tag>
            <span className="truncate">{r.who}</span>
          </span>
        ),
      },
      { key: 'what', label: t('audit.what'), width: 'minmax(180px,2fr)', phone: 'title', render: (r) => <span className="ro-wrap">{r.summary !== '' ? r.summary : opLabel(r.op)}</span> },
      { key: 'approved', label: t('audit.approved'), width: 'minmax(140px,1fr)', hideBelow: 'xl', render: (r) => (r.approver_name !== '' ? `${r.approver_name}${r.reason !== '' ? ' · ' + r.reason : ''}` : '') },
      ...((rows ?? []).some((r) => r.revertible) ? [{ key: 'revert', label: '', width: '96px', align: 'right' as const, phone: 'hide' as const, render: (r: AuditRow) => (r.revertible ? <LinkButton onClick={() => void revert(r)}>{t('audit.revert')}</LinkButton> : '') }] : []),
    ],
    // revert reads nothing that changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows],
  );
  const exportOne = async (): Promise<void> => {
    setBusy(true);
    try {
      await download('data.export', { what }, 'save', `${what}.csv`);
    } catch {
      /* the toast says why */
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-3">
      <Panel
        index="01"
        label={t('audit.title')}
        flush
        aside={
          <>
            <Segmented size="sm" value={actor} onChange={(v) => (setActor(v), setPages(1))} label={t('audit.who')} options={[{ value: '', label: t('audit.all') }, { value: 'member', label: t('audit.actor.member') }, { value: 'staff', label: t('audit.actor.staff') }, { value: 'agent', label: t('audit.actor.agent') }]} />
            <DateRange from={from} to={to} onChange={(a, b) => (setFrom(a), setTo(b), setPages(1))} label={t('audit.days')} className="w-[200px]" />
          </>
        }
      >
        {rows === null ? (
          live.error !== null ? <LoadError message={live.error} onRetry={live.reload} /> : <Loading />
        ) : (
          <DataTable columns={columns} rows={rows} rowKey={(r) => r.id} label={t('audit.title')} empty={<Empty icon={ScrollText} title={t('audit.none')} />} hasMore={rows.length < total} onMore={() => setPages((p) => p + 1)} loadingMore={live.loading} />
        )}
      </Panel>
      {full && (
        <Panel index="02" label={t('data.export')}>
          <div className="flex flex-wrap items-center gap-2">
            <Select value={what} onChange={(e) => setWhat(e.target.value as ExportWhat)} aria-label={t('data.export')} className="w-auto min-w-[200px] flex-1 sm:flex-none">
              {EXPORTS.map((w) => (
                <option key={w} value={w}>
                  {t(`data.what.${w}`)}
                </option>
              ))}
            </Select>
            <Button icon={Download} busy={busy} onClick={() => void exportOne()}>
              {t('data.download')}
            </Button>
          </div>
        </Panel>
      )}
    </div>
  );
}
