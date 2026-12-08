/**
 * The Guests place: every guest with a search, segments with their counts
 * and staff tags; a row opens the profile sheet. One primary action: New guest.
 */
import { useEffect, useMemo, useState } from 'react';
import { Download, UserPlus, Users } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { Button, DataTable, Empty, LoadError, Loading, Money, PageBody, PageHeader, Picker, SearchInput } from '../../components/ui.tsx';
import type { Column } from '../../components/ui.tsx';
import { AllergyChips, AutoTags, ConsentIcons, StaffTags, VipMark, useAllergenNames } from '../../components/guests/parts.tsx';
import type { GuestList, GuestRow } from '../../components/guests/types.ts';
import { GUEST_READS } from '../../components/guests/types.ts';
import { download } from '../../lib/api.ts';
import { can, useOutlet, useWho } from '../../lib/auth.tsx';
import type { PageProps } from '../../lib/contract.ts';
import { relDay } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { useOp } from '../../lib/live.ts';
import { navigate, setQuery } from '../../lib/router.ts';
import { GuestSheet } from './GuestSheet.tsx';
import { NewGuestDialog } from './GuestDialogs.tsx';

const SEGMENTS = ['all', 'regulars', 'first_timers', 'lapsed', 'vip', 'birthdays', 'unhappy', 'allergy'] as const;
type Segment = (typeof SEGMENTS)[number];

export function GuestsPage({ params, query }: PageProps): React.JSX.Element {
  const who = useWho();
  const { id: outlet } = useOutlet();
  const edit = can(who, 'guests', 'edit') || can(who, 'register', 'edit');
  const full = can(who, 'guests', 'full');
  const [q, setQ] = useState(query.get('q') ?? '');
  const [debounced, setDebounced] = useState(q);
  useEffect(() => {
    const h = setTimeout(() => setDebounced(q.trim()), 250);
    return () => clearTimeout(h);
  }, [q]);
  const segQ = query.get('segment') ?? 'all';
  const segment: Segment = (SEGMENTS as readonly string[]).includes(segQ) ? (segQ as Segment) : 'all';
  const tag = query.get('tag') ?? '';
  const [limit, setLimit] = useState(60);
  const list = useOp<GuestList>('guests.list', { q: debounced, segment, tag, limit }, GUEST_READS, { keep: true, minGap: 1500, name: 'guests.list' });
  const { names } = useAllergenNames(outlet);
  const [adding, setAdding] = useState(false);
  const open = params['id'] ?? query.get('guest') ?? '';
  const openGuest = (id: string): void => {
    if (params['id'] !== undefined) navigate('/guests/' + id);
    else setQuery({ guest: id });
  };
  const close = (): void => {
    if (params['id'] !== undefined) navigate('/guests', { segment: segment === 'all' ? undefined : segment, tag: tag || undefined });
    else setQuery({ guest: null });
  };

  const cols: Column<GuestRow>[] = useMemo(
    () => [
      {
        key: 'name',
        label: t('gu.col.guest'),
        width: 'minmax(180px,2fr)',
        phone: 'title',
        render: (g) => (
          <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <span className="ro-wrap min-w-0 font-medium">{g.name}</span>
            {g.vip && <VipMark />}
            <AllergyChips codes={g.allergies.codes} names={names} size="sm" />
          </span>
        ),
      },
      { key: 'contact', label: t('gu.col.contact'), width: 'minmax(150px,1.3fr)', mono: true, hideBelow: 'lg', render: (g) => <span className="ro-wrap min-w-0 text-[var(--ro-ink-2)]">{g.phone !== '' ? g.phone : g.email}</span> },
      { key: 'visits', label: t('gu.col.visits'), width: '80px', align: 'right', mono: true, phone: 'hide', sort: (g) => g.visits, render: (g) => g.visits },
      { key: 'spend', label: t('gu.col.spend'), width: '120px', align: 'right', mono: true, phone: 'end', sort: (g) => g.spend_minor, render: (g) => (g.currency !== '' ? <Money minor={g.spend_minor} currency={g.currency} /> : '') },
      { key: 'last', label: t('gu.col.last'), width: '110px', sort: (g) => g.last_visit, render: (g) => (g.last_visit !== '' ? relDay(g.last_visit) : t('gu.never')) },
      {
        key: 'tags',
        label: t('gu.col.tags'),
        width: 'minmax(160px,1.6fr)',
        hideBelow: 'xl',
        render: (g) => (
          <span className="flex min-w-0 flex-wrap gap-1">
            <StaffTags tags={g.tags.slice(0, 3)} />
            <AutoTags tags={g.auto_tags.slice(0, 2)} />
          </span>
        ),
      },
      { key: 'consent', label: t('gu.col.offers'), width: '84px', hideBelow: 'lg', render: (g) => <ConsentIcons consent={g.consent} /> },
    ],
    [names],
  );

  const data = list.data;
  const counts = data?.segments ?? {};
  return (
    <>
      <PageHeader title={t('gu.title')}>
        {full && (
          <Button icon={Download} onClick={() => void download('guests.export', {}, 'save', 'guests.csv')}>
            {t('gu.export')}
          </Button>
        )}
        {edit && (
          <Button variant="primary" icon={UserPlus} onClick={() => setAdding(true)}>
            {t('gu.new')}
          </Button>
        )}
      </PageHeader>
      <PageBody>
        <div className="mb-3 flex min-w-0 flex-col gap-2 md:flex-row md:items-center">
          <SearchInput value={q} onChange={setQ} label={t('gu.search')} placeholder={t('gu.search')} className="md:max-w-[360px]" />
          {(data?.tags.length ?? 0) > 0 && (
            <Picker
              value={tag}
              onChange={(v) => setQuery({ tag: v || null })}
              items={(data?.tags ?? []).map((x) => ({ value: x.tag, label: x.tag, sub: String(x.count) }))}
              label={t('gu.tag')}
              placeholder={t('gu.any_tag')}
              clearable
              className="md:max-w-[220px]"
            />
          )}
        </div>
        <div role="tablist" aria-label={t('gu.segments')} className="ro-strip -mx-1 mb-3 flex min-w-0 gap-1 overflow-x-auto px-1 pb-1">
          {SEGMENTS.map((s) => {
            const on = s === segment;
            return (
              <button
                key={s}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => setQuery({ segment: s === 'all' ? null : s })}
                className={cn('ro-focus ro-tap inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition-colors', on ? 'border-[var(--ro-ink)] bg-[var(--ro-ink)] text-[var(--ro-on-ink)]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)] text-[var(--ro-ink-2)] hover:border-[var(--ro-line-2)] hover:bg-[var(--ro-hover)]')}
              >
                {t('gu.seg.' + s)}
                <span className={cn('ro-mono ro-num text-[11px]', on ? 'opacity-80' : 'text-[var(--ro-muted)]')}>{counts[s] ?? 0}</span>
              </button>
            );
          })}
        </div>
        {data === null ? (
          list.error !== null ? (
            <LoadError message={list.error} onRetry={list.reload} />
          ) : (
            <Loading />
          )
        ) : data.guests.length === 0 && debounced === '' && segment === 'all' && tag === '' ? (
          <Empty
            icon={Users}
            title={t('gu.empty')}
            action={
              edit ? (
                <Button variant="primary" icon={UserPlus} onClick={() => setAdding(true)}>
                  {t('gu.new')}
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="ro-panel">
            <DataTable
              columns={cols}
              rows={data.guests}
              rowKey={(g) => g.id}
              onRowClick={(g) => openGuest(g.id)}
              label={t('gu.title')}
              empty={<Empty icon={Users} title={t('gu.no_match')} />}
              hasMore={data.guests.length >= limit && data.total > data.guests.length}
              onMore={() => setLimit((n) => n + 60)}
            />
          </div>
        )}
      </PageBody>
      {open !== '' && <GuestSheet key={open} id={open} onClose={close} onOpen={openGuest} />}
      {adding && <NewGuestDialog onClose={() => setAdding(false)} onCreated={(id) => openGuest(id)} />}
    </>
  );
}
