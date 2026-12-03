/**
 * A guest's profile, docked to the end edge: the figures, allergies, tags,
 * visits and spend by month, last visits, favourite items, consent per
 * channel with its history, loyalty, notes, details, feedback and messages.
 * Edit, merge, export and delete sit in the header.
 */
import { useEffect, useState } from 'react';
import { Download, GitMerge, Mail, MoreHorizontal, Pencil, Phone, Plus, Star, Trash2, X } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { Disclosure, Empty, Fact, IconButton, Input, LinkButton, LoadError, Loading, Menu, MenuItem, MenuSep, Money, Panel, Sheet, SheetHeader, StatTile, Tag, Textarea, Toggle, confirmAsk, toast } from '../../components/ui.tsx';
import { Bars, BarList, C, Legend } from '../../components/reports/charts.tsx';
import { AllergyChips, AutoTags, CHANNEL_ICON, CHANNELS, ScoreChip, VipMark, channelLabel, useAllergenNames } from '../../components/guests/parts.tsx';
import type { Channel, GuestProfile } from '../../components/guests/types.ts';
import { GUEST_READS } from '../../components/guests/types.ts';
import { download, op } from '../../lib/api.ts';
import { can, useWho } from '../../lib/auth.tsx';
import { ago, fmtDateTime, fmtDay, fmtMonth, number, relDay, tableName } from '../../lib/format.ts';
import { t, tn } from '../../lib/i18n.ts';
import { changed, useOp } from '../../lib/live.ts';
import { formatMoney } from '../../lib/money.ts';
import { AdjustDialog, EditGuestDialog, MergeDialog } from './GuestDialogs.tsx';

export function GuestSheet({ id, onClose, onOpen }: { id: string; onClose: () => void; onOpen: (id: string) => void }): React.JSX.Element {
  const who = useWho();
  const edit = can(who, 'guests', 'edit') || can(who, 'register', 'edit');
  const full = can(who, 'guests', 'full');
  const p = useOp<GuestProfile>('guests.get', { guest: id }, GUEST_READS, { minGap: 800 });
  const [dialog, setDialog] = useState<'' | 'edit' | 'merge' | 'adjust'>('');
  const g = p.data?.guest ?? null;
  const { names, list } = useAllergenNames(g?.last_outlet || undefined);

  const remove = async (): Promise<void> => {
    if (g === null) return;
    try {
      await op('guests.delete', { guest: g.id }, { pin: { title: t('gu.delete_ask', { name: g.name }) } });
      changed('guests');
      toast.success(t('gu.deleted'));
      onClose();
    } catch {
      /* the toast says why */
    }
  };

  return (
    <Sheet open onClose={onClose} width={640} label={g?.name ?? t('gu.guest')}>
      <SheetHeader
        title={
          <span className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="ro-wrap min-w-0">{g?.name ?? t('gu.guest')}</span>
            {g?.vip === true && <VipMark />}
          </span>
        }
        onClose={onClose}
        actions={
          g !== null && (
            <>
              {edit && <IconButton icon={Pencil} label={t('ui.edit')} onClick={() => setDialog('edit')} />}
              {full && (
                <Menu icon={MoreHorizontal} label={t('ui.more')}>
                  {(close) => (
                    <>
                      {full && (
                        <MenuItem icon={GitMerge} onClick={() => (close(), setDialog('merge'))}>
                          {t('gu.merge')}
                        </MenuItem>
                      )}
                      {full && (
                        <MenuItem icon={Download} onClick={() => (close(), void download('guests.export', { guest: g.id }, 'save', 'guest.json'))}>
                          {t('gu.export_one')}
                        </MenuItem>
                      )}
                      {full && <MenuSep />}
                      {full && (
                        <MenuItem icon={Trash2} danger onClick={() => (close(), void remove())}>
                          {t('gu.delete')}
                        </MenuItem>
                      )}
                    </>
                  )}
                </Menu>
              )}
            </>
          )
        }
      />
      <div className="ro-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-10 pt-4">
        {p.data === null ? (
          p.error !== null ? (
            <LoadError message={p.error} onRetry={p.reload} />
          ) : (
            <Loading />
          )
        ) : (
          <Profile data={p.data} names={names} edit={edit} full={full} onAdjust={() => setDialog('adjust')} />
        )}
      </div>
      {g !== null && dialog === 'edit' && <EditGuestDialog guest={g} allergens={list} onClose={() => setDialog('')} />}
      {g !== null && dialog === 'merge' && <MergeDialog guest={g} onClose={() => setDialog('')} onMerged={(keep) => (setDialog(''), onOpen(keep))} />}
      {g !== null && dialog === 'adjust' && <AdjustDialog guest={g} onClose={() => setDialog('')} />}
    </Sheet>
  );
}

function Profile({ data, names, edit, full, onAdjust }: { data: GuestProfile; names: Record<string, string>; edit: boolean; full: boolean; onAdjust: () => void }): React.JSX.Element {
  const g = data.guest;
  const cur = g.currency;
  const avg = g.visits > 0 ? Math.round(g.spend_minor / g.visits) : 0;
  const months = data.months;
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="grid grid-cols-2 gap-2">
        <StatTile label={t('gu.visits')} value={number(g.visits)} />
        <StatTile label={t('gu.spend')} value={cur !== '' ? formatMoney(g.spend_minor, cur, { display: 'none' }) : '0'} sub={cur} />
        <StatTile label={t('gu.average')} value={cur !== '' ? formatMoney(avg, cur, { display: 'none' }) : '0'} sub={cur} />
        <StatTile label={t('gu.last_visit')} value={g.last_visit !== '' ? fmtDay(g.last_visit) : t('gu.never')} />
      </div>
      {(g.allergies.codes.length > 0 || g.allergies.note !== '' || g.diets.length > 0) && (
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <AllergyChips codes={g.allergies.codes} note={g.allergies.note} names={names} />
          {g.diets.map((d) => (
            <Tag key={d}>{t('gu.diet.' + d)}</Tag>
          ))}
        </div>
      )}
      <TagsRow guestId={g.id} tags={g.tags} auto={g.auto_tags} edit={edit} />
      <Panel
        index="01"
        label={t('gu.p.visits')}
        aside={
          g.visits === 0 ? undefined : (
            <Legend
              items={[
                { label: t('gu.legend_spend', { cur }), color: C.rh },
                { label: t('gu.legend_visits'), color: C.ink2, line: true },
              ]}
            />
          )
        }
      >
        {g.visits === 0 ? (
          <div className="py-4 text-center text-[13px] text-[var(--ro-muted)]">{t('gu.no_visits')}</div>
        ) : (
          <>
            <Bars
              labels={months.map((m) => fmtMonth(m.month).split(' ')[0] ?? m.month)}
              series={[{ key: 'spend', label: t('gu.spend'), color: C.rh, values: months.map((m) => m.spend_minor) }]}
              line={{ key: 'visits', label: t('gu.visits'), values: months.map((m) => m.visits), axis: 'right', color: C.ink2, format: (v) => number(v) }}
              format={(v) => formatMoney(v, cur)}
              tickFormat={(v) => formatMoney(v, cur, { display: 'none' })}
              height={170}
              label={t('gu.p.visits')}
              tipTitle={(i) => fmtMonth(months[i]?.month ?? '')}
            />
            <ul className="mt-3 flex flex-col divide-y divide-[var(--ro-hair)]">
              {data.visits.slice(0, 6).map((v) => (
                <li key={v.id} className="grid min-w-0 grid-cols-[64px_minmax(0,1fr)_auto] items-baseline gap-x-3 py-2 text-[13px]">
                  <span className="ro-mono ro-num text-[12px] text-[var(--ro-ink-2)]">{fmtDay(v.day)}</span>
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="ro-wrap">{v.items.slice(0, 3).map((i) => (i.qty > 1 ? i.qty + ' x ' : '') + i.name).join(', ')}</span>
                    <span className="ro-wrap text-[12px] text-[var(--ro-muted)]">{[v.outlet_name, tableName(v.table_label), v.covers > 1 ? t('gu.covers', { n: v.covers }) : ''].filter((x) => x !== '').join(' · ')}</span>
                  </span>
                  <Money minor={v.spend_minor} currency={v.currency} className="ro-mono text-[13px]" />
                </li>
              ))}
            </ul>
          </>
        )}
      </Panel>
      {data.favourites.length > 0 && (
        <Panel index="02" label={t('gu.p.favourites')}>
          <BarList rows={data.favourites.map((f) => ({ key: f.item || f.name, label: f.name, value: f.visits, sub: t('gu.times', { n: f.qty }) }))} format={(v) => t('gu.visits_n', { n: v })} label={t('gu.p.favourites')} />
        </Panel>
      )}
      <ConsentPanel data={data} edit={edit} />
      <LoyaltyBlock data={data} full={full} onAdjust={onAdjust} />
      <NotesPanel guestId={g.id} notes={g.notes} edit={edit} />
      <Panel index="06" label={t('gu.p.details')} bodyClass="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Fact label={t('gu.phone')} mono>
          {g.phone !== '' ? (
            <a className="ro-link inline-flex items-center gap-1" href={'tel:' + g.phone}>
              <Phone size={12} aria-hidden />
              {g.phone}
            </a>
          ) : (
            '-'
          )}
        </Fact>
        <Fact label={t('gu.email')}>
          {g.email !== '' ? (
            <a className="ro-link ro-wrap inline-flex items-center gap-1" href={'mailto:' + g.email}>
              <Mail size={12} aria-hidden />
              {g.email}
            </a>
          ) : (
            '-'
          )}
        </Fact>
        <Fact label={t('gu.birthday')}>{g.birthday !== '' ? occasionText(g.birthday) : '-'}</Fact>
        <Fact label={t('gu.anniversary')}>{g.anniversary !== '' ? occasionText(g.anniversary) : '-'}</Fact>
        <Fact label={t('gu.first_visit')}>{g.first_visit !== '' ? fmtDay(g.first_visit, { year: 'always' }) : '-'}</Fact>
        <Fact label={t('gu.source')}>{g.source !== '' ? t('gu.src.' + g.source) : '-'}</Fact>
        {g.no_shows > 0 && <Fact label={t('gu.no_shows')}>{g.no_shows}</Fact>}
        {g.aliases.length > 0 && <Fact label={t('gu.aliases')}>{g.aliases.join(', ')}</Fact>}
      </Panel>
      {data.feedback.length > 0 && (
        <Panel index="07" label={t('gu.p.feedback')}>
          <ul className="flex flex-col divide-y divide-[var(--ro-hair)]">
            {data.feedback.map((f) => (
              <li key={f.id} className="flex min-w-0 items-start gap-2 py-2 text-[13px]">
                <ScoreChip score={f.score} />
                <span className="ro-wrap min-w-0 flex-1">{f.comment !== '' ? f.comment : <span className="text-[var(--ro-muted)]">{t('gu.no_comment')}</span>}</span>
                <span className="ro-mono shrink-0 text-[12px] text-[var(--ro-muted)]">{fmtDay(f.day)}</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {data.messages.length > 0 && (
        <Panel index="08" label={t('gu.p.messages')}>
          <ul className="flex flex-col divide-y divide-[var(--ro-hair)]">
            {data.messages.map((m) => {
              const Icon = CHANNEL_ICON[m.channel];
              return (
                <li key={m.id} className="flex min-w-0 items-start gap-2 py-2 text-[13px]">
                  <Icon size={14} aria-label={channelLabel(m.channel)} className="mt-0.5 shrink-0 text-[var(--ro-muted)]" />
                  <span className="ro-wrap min-w-0 flex-1">{m.body !== '' ? m.body : '-'}</span>
                  <span className="flex shrink-0 flex-col items-end gap-0.5">
                    <Tag tone={m.status === 'sent' ? 'good' : m.status === 'queued' ? 'neutral' : 'bad'}>{t('re.msg.' + m.status)}</Tag>
                    <span className="text-[11px] text-[var(--ro-muted)]">{ago(m.created)}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </Panel>
      )}
    </div>
  );
}

function occasionText(v: string): string {
  const md = v.length === 10 ? v.slice(5) : v;
  const d = fmtDay('2000-' + md, { year: 'never' });
  return v.length === 10 ? d + ' ' + v.slice(0, 4) : d;
}

function TagsRow({ guestId, tags, auto, edit }: { guestId: string; tags: string[]; auto: string[]; edit: boolean }): React.JSX.Element | null {
  const [text, setText] = useState('');
  const [adding, setAdding] = useState(false);
  const add = async (): Promise<void> => {
    const v = text.trim().toLowerCase();
    if (v === '') return;
    try {
      await op('guests.tag', { guest: guestId, add: [v] });
      changed('guests');
      setText('');
      setAdding(false);
    } catch {
      /* the toast says why */
    }
  };
  if (tags.length === 0 && auto.filter((x) => x !== 'allergy').length === 0 && !edit) return null;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
      {tags.map((x) => (
        <span key={x} className="ro-label inline-flex h-6 items-center gap-1 rounded-[3px] border border-[var(--ro-line)] bg-[var(--ro-raised)] ps-2 pe-1 !text-[var(--ro-ink-2)]">
          {x}
          {edit && (
            <button type="button" aria-label={t('gu.remove_tag', { tag: x })} onClick={() => void op('guests.tag', { guest: guestId, remove: [x] }).then(() => changed('guests'))} className="ro-focus inline-flex size-4 items-center justify-center rounded-[2px] text-[var(--ro-muted)] hover:bg-[var(--ro-hover)] hover:text-[var(--ro-ink)]">
              <X size={11} aria-hidden />
            </button>
          )}
        </span>
      ))}
      <AutoTags tags={auto} />
      {edit &&
        (adding ? (
          <Input
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void add();
              if (e.key === 'Escape') setAdding(false);
            }}
            onBlur={() => (text.trim() !== '' ? void add() : setAdding(false))}
            aria-label={t('gu.add_tag')}
            className="h-6 w-[140px] text-[12px]"
          />
        ) : (
          <LinkButton onClick={() => setAdding(true)}>
            <Plus size={12} aria-hidden />
            {t('gu.add_tag')}
          </LinkButton>
        ))}
    </div>
  );
}

function ConsentPanel({ data, edit }: { data: GuestProfile; edit: boolean }): React.JSX.Element {
  const g = data.guest;
  const [busy, setBusy] = useState('');
  const set = async (c: Channel, purpose: 'marketing' | 'feedback', on: boolean): Promise<void> => {
    const question = t('gu.consent.q.' + purpose, { channel: channelLabel(c).toLowerCase() });
    if (on && !(await confirmAsk(t('gu.consent.confirm', { name: g.first_name, question }), t('gu.consent.record'), 'primary'))) return;
    setBusy(c + purpose);
    try {
      await op(on ? 'consent.grant' : 'consent.revoke', { guest: g.id, channel: c, purpose, ...(on ? { wording: question } : {}) });
      changed('guests', 'guest_consents');
    } catch {
      /* the toast says why */
    } finally {
      setBusy('');
    }
  };
  return (
    <Panel index="03" label={t('gu.p.consent')}>
      <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-4 gap-y-1">
        <span />
        <span className="ro-label text-center">{t('gu.consent.marketing')}</span>
        <span className="ro-label text-center">{t('gu.consent.feedback')}</span>
        {CHANNELS.map((c) => {
          const Icon = CHANNEL_ICON[c];
          const has = c === 'email' ? g.email !== '' : g.phone !== '';
          return (
            <div key={c} className="contents">
              <span className="flex min-h-10 min-w-0 items-center gap-2 text-[13px]">
                <Icon size={15} aria-hidden className="shrink-0 text-[var(--ro-muted)]" />
                <span className="truncate">{channelLabel(c)}</span>
                {!has && <span className="text-[12px] text-[var(--ro-muted)]">{t(c === 'email' ? 'gu.no_email' : 'gu.no_phone')}</span>}
              </span>
              {(['marketing', 'feedback'] as const).map((purpose) => {
                const on = data.consent.current[c][purpose] === 'granted';
                return (
                  <span key={purpose} className="flex justify-center">
                    <Toggle checked={on} disabled={!edit || busy !== '' || (!on && !has)} onChange={(v) => void set(c, purpose, v)} label={channelLabel(c) + ' ' + t('gu.consent.' + purpose)} />
                  </span>
                );
              })}
            </div>
          );
        })}
      </div>
      {data.consent.history.length > 0 && (
        <Disclosure label={t('gu.consent.history')} className="mt-2">
          <ul className="flex flex-col divide-y divide-[var(--ro-hair)]">
            {data.consent.history.map((h) => (
              <li key={h.id} className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 py-1.5 text-[12px]">
                <Tag tone={h.status === 'granted' ? 'good' : 'bad'}>{t('gu.consent.' + h.status)}</Tag>
                <span className="font-medium">{channelLabel(h.channel)}</span>
                <span className="text-[var(--ro-ink-2)]">{t('gu.consent.' + h.purpose)}</span>
                <span className="ro-wrap min-w-0 flex-1 text-[var(--ro-muted)]">{[h.source, h.by_name].filter((x) => x !== '').join(' · ')}</span>
                <span className="ro-mono text-[var(--ro-muted)]">{fmtDateTime(h.at)}</span>
                {h.wording !== '' && <span className="ro-wrap basis-full text-[var(--ro-muted)]">{h.wording}</span>}
              </li>
            ))}
          </ul>
        </Disclosure>
      )}
    </Panel>
  );
}

function LoyaltyBlock({ data, full, onAdjust }: { data: GuestProfile; full: boolean; onAdjust: () => void }): React.JSX.Element | null {
  const l = data.loyalty;
  if (l.program === null && data.moves.length === 0 && l.offers.length === 0) return null;
  return (
    <Panel index="04" label={t('gu.p.loyalty')} aside={full ? <LinkButton onClick={onAdjust}>{t('gu.adjust')}</LinkButton> : undefined}>
      <div className="flex min-w-0 flex-wrap items-end gap-x-6 gap-y-2">
        <div>
          <div className="ro-label">{t('gu.points')}</div>
          <div className="ro-mono ro-num text-[26px] font-light leading-8">{number(l.points)}</div>
        </div>
        {l.tier !== '' && (
          <div>
            <div className="ro-label">{t('gu.tier')}</div>
            <div className="mt-1 text-[14px] font-semibold">{l.tier}</div>
          </div>
        )}
        {l.next_tier !== null && <div className="pb-1 text-[12px] text-[var(--ro-muted)]">{t('gu.to_next', { n: l.next_tier.points_needed, tier: l.next_tier.name })}</div>}
      </div>
      {(l.rewards.some((r) => r.can === true) || l.offers.length > 0) && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {l.rewards
            .filter((r) => r.can === true)
            .map((r) => (
              <Tag key={r.code} tone="good">
                <Star size={10} aria-hidden className="me-1" />
                {r.name}
              </Tag>
            ))}
          {l.offers.map((o) => (
            <Tag key={o.code} tone="rh" title={t('gu.offer_until', { day: fmtDay(o.expires) })}>
              {o.name}
            </Tag>
          ))}
        </div>
      )}
      {data.moves.length > 0 && (
        <ul className="mt-3 flex flex-col divide-y divide-[var(--ro-hair)]">
          {data.moves.slice(0, 8).map((m) => (
            <li key={m.id} className="flex min-w-0 items-baseline gap-3 py-1.5 text-[12px]">
              <span className={cn('ro-num w-20 shrink-0 text-end font-medium', m.points > 0 ? 'text-[var(--ro-good)]' : m.points < 0 ? 'text-[var(--ro-bad)]' : 'text-[var(--ro-muted)]')}>{(m.points > 0 ? '+' : '') + tn('gu.points_n', m.points)}</span>
              <span className="ro-wrap min-w-0 flex-1">{m.reason !== '' ? m.reason : t('gu.move.' + m.kind)}</span>
              {m.value_minor > 0 && <Money minor={m.value_minor} currency={m.currency} className="ro-mono text-[var(--ro-muted)]" />}
              <span className="shrink-0 text-[var(--ro-muted)]">{relDay(m.at.slice(0, 10))}</span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function NotesPanel({ guestId, notes, edit }: { guestId: string; notes: string; edit: boolean }): React.JSX.Element {
  const [text, setText] = useState(notes);
  useEffect(() => setText(notes), [notes]);
  const save = async (): Promise<void> => {
    if (text === notes) return;
    try {
      await op('guests.note', { guest: guestId, text });
      changed('guests');
      toast.success(t('ui.saved'));
    } catch {
      /* the toast says why */
    }
  };
  return (
    <Panel index="05" label={t('gu.p.notes')}>
      {edit ? <Textarea value={text} onChange={(e) => setText(e.target.value)} onBlur={() => void save()} minRows={3} aria-label={t('gu.p.notes')} /> : notes !== '' ? <p className="ro-wrap whitespace-pre-line text-[13px]">{notes}</p> : <Empty icon={Pencil} title={t('gu.no_notes')} className="py-4" />}
    </Panel>
  );
}
