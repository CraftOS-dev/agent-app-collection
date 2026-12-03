/**
 * Rule packs: every pack version with its level, status, version, the day
 * it starts, its vectors, unknowns and sources. Reached from Settings,
 * Outlets, Rules. Filters by status and country; a row opens the pack.
 */
import { useMemo } from 'react';
import { Scale } from 'lucide-react';
import { DataTable, Empty, LoadError, Loading, PageBody, PageHeader, Panel, Segmented, Select, Tag } from '../../components/ui.tsx';
import type { Column } from '../../components/ui.tsx';
import { PACK_READS, StatusTag, VectorTally, day } from '../../components/packs/parts.tsx';
import type { PackRow } from '../../components/packs/types.ts';
import type { PageProps } from '../../lib/contract.ts';
import { t, tn } from '../../lib/i18n.ts';
import { useOp } from '../../lib/live.ts';
import { setQuery } from '../../lib/router.ts';

interface ListAnswer {
  packs: PackRow[];
  counts: { active: number; draft: number; retired: number };
  countries: { code: string; name: string; packs: number }[];
}

type Filter = 'all' | 'active' | 'draft' | 'retired';

export function PacksPage({ query }: PageProps): React.JSX.Element {
  const live = useOp<ListAnswer>('packs.list', {}, PACK_READS, { name: 'packs.list' });
  const status = (['active', 'draft', 'retired'].indexOf(query.get('status') ?? '') >= 0 ? query.get('status') : 'all') as Filter;
  const country = query.get('country') ?? '';
  const columns: Column<PackRow>[] = useMemo(
    () => [
      {
        key: 'name',
        label: t('packs.col.pack'),
        width: 'minmax(200px,2fr)',
        phone: 'title',
        sort: (p) => p.country + p.code,
        render: (p) => <span className="ro-wrap min-w-0 font-medium">{p.name}</span>,
      },
      { key: 'level', label: t('packs.col.level'), width: '96px', hideBelow: 'lg', render: (p) => t(`packs.level.${p.level}`) },
      { key: 'version', label: t('packs.col.version'), width: '96px', mono: true, render: (p) => p.version },
      { key: 'status', label: t('packs.col.status'), width: '96px', phone: 'end', sort: (p) => p.status, render: (p) => <StatusTag status={p.status} /> },
      { key: 'from', label: t('packs.col.from'), width: '120px', hideBelow: 'xl', mono: true, sort: (p) => p.effective_from, render: (p) => day(p.effective_from) },
      { key: 'vectors', label: t('packs.col.vectors'), width: '160px', render: (p) => <VectorTally v={p.vectors} /> },
      { key: 'unknowns', label: t('packs.col.unknowns'), width: '140px', render: (p) => (p.unknowns > 0 ? <Tag tone="warn">{tn('packs.unknown_values', p.unknowns)}</Tag> : null) },
      { key: 'sources', label: t('packs.col.sources'), width: '104px', hideBelow: 'xl', align: 'right', render: (p) => tn('packs.sources_n', p.sources) },
    ],
    [],
  );
  const d = live.data;
  const rows = d === null ? [] : d.packs.filter((p) => (status === 'all' || p.status === status) && (country === '' || p.country === country));
  return (
    <>
      <PageHeader title={t('packs.title')} back="#/settings/outlets" />
      <PageBody>
        <div className="flex flex-col gap-3">
          {d !== null && (
            <div className="flex flex-wrap items-center gap-2">
              <Segmented<Filter>
                value={status}
                onChange={(v) => setQuery({ status: v === 'all' ? undefined : v })}
                label={t('packs.col.status')}
                options={[
                  { value: 'all', label: t('packs.f.all', { n: d.packs.length }) },
                  { value: 'active', label: t('packs.f.active', { n: d.counts.active }) },
                  { value: 'draft', label: t('packs.f.draft', { n: d.counts.draft }) },
                  { value: 'retired', label: t('packs.f.retired', { n: d.counts.retired }) },
                ]}
              />
              <Select value={country} onChange={(e) => setQuery({ country: e.target.value === '' ? undefined : e.target.value })} aria-label={t('packs.country')} className="w-auto min-w-[180px]">
                <option value="">{t('packs.all_countries')}</option>
                {d.countries.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </div>
          )}
          <Panel index="01" label={t('packs.title')} flush>
            {d === null ? (
              live.error !== null ? <LoadError message={live.error} onRetry={live.reload} /> : <Loading />
            ) : (
              <DataTable columns={columns} rows={rows} rowKey={(p) => p.id} rowHref={(p) => `#/packs/${p.id}`} label={t('packs.title')} empty={<Empty icon={Scale} title={t('packs.none')} />} />
            )}
          </Panel>
        </div>
      </PageBody>
    </>
  );
}
