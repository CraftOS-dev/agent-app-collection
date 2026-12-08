/**
 * Reviews: the review sites of the outlet (the link guests get to leave a
 * review, the page your AI agent reads), the reviews it brought in, and a
 * reply for each: drafted (by your AI agent or a person), approved by a
 * person, then posted by your AI agent.
 */
import { useEffect, useState } from 'react';
import { ExternalLink, Inbox, Link2, Pencil, RefreshCcw, Sparkle, Star, Trash2 } from 'lucide-react';
import { AgentAskStatus } from '../../components/agent.tsx';
import { Button, Dialog, Disclosure, Empty, Field, IconButton, Input, LinkButton, LoadError, Loading, Notice, Panel, Row, Segmented, Select, Tag, Textarea, Toggle, confirmAsk } from '../../components/ui.tsx';
import { Stars, platformName } from '../../components/reach/Stars.tsx';
import type { Review, Source } from '../../components/reach/types.ts';
import { errMessage, op } from '../../lib/api.ts';
import { can, useOutlet, useWho } from '../../lib/auth.tsx';
import { ago, fmtDay } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { changed, useOp } from '../../lib/live.ts';
import { href } from '../../lib/router.ts';
import { toast } from '../../lib/toast.ts';

const READS = ['reviews', 'review_sources', 'asks', 'proposals'];
type Status = 'waiting' | 'approved' | 'posted' | 'all';

interface SourcesAnswer {
  sources: Source[];
  suggested: { platform: string; name: string }[];
  platforms: { platform: string; name: string }[];
}

export function ReviewsTab({ adding }: { adding: number }): React.JSX.Element {
  const who = useWho();
  const { id: outlet } = useOutlet();
  const edit = can(who, 'reach', 'edit');
  const [status, setStatus] = useState<Status>('waiting');
  const list = useOp<{ sources: Source[]; reviews: Review[] }>('reviews.list', { outlet, status }, READS, { keep: true, minGap: 1500, name: 'reviews.list' });
  const src = useOp<SourcesAnswer>('reviews.sources', { outlet }, READS, { name: 'reviews.sources' });
  const [dialog, setDialog] = useState<Source | 'new' | null>(null);
  useEffect(() => {
    if (adding > 0) setDialog('new');
  }, [adding]);
  const d = list.data;
  if (d === null) return list.error !== null ? <LoadError message={list.error} onRetry={list.reload} /> : <Loading />;
  return (
    <div className="flex min-w-0 flex-col gap-4">
      {d.sources.length === 0 ? (
        <Empty icon={Link2} title={t('re.rev.no_sources')} />
      ) : (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {d.sources.map((s) => (
            <SourceCard key={s.id} s={s} edit={edit} onEdit={() => setDialog(s)} />
          ))}
        </div>
      )}
      {d.sources.length > 0 && (
        <Panel
          index="01"
          label={t('re.rev.reviews')}
          aside={
            <Segmented
              value={status}
              onChange={setStatus}
              size="sm"
              label={t('re.rev.show')}
              options={[
                { value: 'waiting', label: t('re.rev.f.waiting') },
                { value: 'approved', label: t('re.rev.f.approved') },
                { value: 'posted', label: t('re.rev.f.posted') },
                { value: 'all', label: t('re.rev.f.all') },
              ]}
            />
          }
          flush
        >
          {d.reviews.length === 0 ? (
            <Empty icon={Star} title={status === 'waiting' ? t('re.rev.none_waiting') : t('re.rev.none')} />
          ) : (
            <ul className="flex flex-col divide-y divide-[var(--ro-hair)]">
              {d.reviews.map((r) => (
                <ReviewItem key={r.id} r={r} edit={edit} />
              ))}
            </ul>
          )}
        </Panel>
      )}
      {dialog !== null && src.data !== null && <SourceDialog source={dialog === 'new' ? null : dialog} sources={src.data} outlet={outlet} onClose={() => setDialog(null)} />}
    </div>
  );
}

function SourceCard({ s, edit, onEdit }: { s: Source; edit: boolean; onEdit: () => void }): React.JSX.Element {
  const [busy, setBusy] = useState(false);
  const sync = async (): Promise<void> => {
    setBusy(true);
    try {
      await op('reviews.sync', { source: s.id });
      changed('review_sources', 'asks');
      toast.success(t('re.asked'));
    } catch {
      /* the toast says why */
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="ro-panel flex min-w-0 flex-col gap-2 px-3.5 py-3">
      <div className="flex min-w-0 items-center gap-2">
        <span className="ro-wrap min-w-0 flex-1 text-[14px] font-semibold">{s.name !== '' ? s.name : platformName(s.platform)}</span>
        {!s.active && <Tag tone="faint">{t('re.rev.hidden')}</Tag>}
        {edit && <IconButton icon={Pencil} label={t('ui.edit')} onClick={onEdit} />}
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[var(--ro-ink-2)]">
        {s.count > 0 && (
          <span className="inline-flex items-center gap-1.5">
            <Stars rating={s.avg} size={12} />
            <span className="ro-mono ro-num">{s.avg.toFixed(1)}</span>
          </span>
        )}
        <span>{t('re.rev.count', { n: s.count })}</span>
        {s.waiting > 0 && <Tag tone="warn">{t('re.rev.waiting_n', { n: s.waiting })}</Tag>}
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {s.ask !== null && s.ask.open ? (
          <AgentAskStatus ask={s.ask} reads={['review_sources']} collection="review_sources" />
        ) : (
          edit && (
            <Button size="sm" icon={RefreshCcw} busy={busy} onClick={() => void sync()} disabled={s.listing_url === '' && s.public_url === ''}>
              {t('re.rev.sync')}
            </Button>
          )
        )}
        <span className="ms-auto text-[12px] text-[var(--ro-muted)]">{s.last_synced !== '' ? t('re.rev.read', { when: ago(s.last_synced) }) : t('re.rev.never_read')}</span>
      </div>
      {s.public_url === '' && <Notice tone="warn">{t('re.rev.no_public')}</Notice>}
    </section>
  );
}

function ReviewItem({ r, edit }: { r: Review; edit: boolean }): React.JSX.Element {
  const [text, setText] = useState(r.reply_draft);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setText(r.reply_draft), [r.reply_draft]);
  const dirty = text !== r.reply_draft;
  const act = async (name: 'reviews.reply-draft' | 'reviews.approve-reply' | 'reviews.ask-draft' | 'reviews.reply-posted', params: Record<string, unknown>, ok: string): Promise<void> => {
    setBusy(name);
    setError(null);
    try {
      await op(name, { review: r.id, ...params }, { quiet: true });
      changed('reviews', 'asks');
      toast.success(ok);
    } catch (err) {
      setError(errMessage(err));
    } finally {
      setBusy('');
    }
  };
  return (
    <li className="flex min-w-0 flex-col gap-2 px-3.5 py-3">
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        <Stars rating={r.rating} />
        <span className="ro-wrap min-w-0 text-[13px] font-semibold">{r.author !== '' ? r.author : t('re.rev.anonymous')}</span>
        <Tag>{r.source_name !== '' ? r.source_name : platformName(r.platform)}</Tag>
        <span className="ms-auto text-[12px] text-[var(--ro-muted)]">{fmtDay(r.posted_at)}</span>
        {r.url !== '' && (
          <a href={r.url} target="_blank" rel="noreferrer" aria-label={t('re.rev.open')} title={t('re.rev.open')} className="ro-focus inline-flex size-6 items-center justify-center rounded-[var(--ro-radius-sm)] text-[var(--ro-muted)] hover:bg-[var(--ro-hover)] hover:text-[var(--ro-ink)]">
            <ExternalLink size={13} aria-hidden />
          </a>
        )}
      </div>
      {r.text !== '' && <p className="ro-wrap whitespace-pre-line text-[13px] leading-5">{r.text}</p>}
      <div className="rounded-[var(--ro-radius)] border border-[var(--ro-hair)] bg-[var(--ro-sunk)] p-2.5">
        {r.reply_status === 'posted' ? (
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <span className="ro-label">{t('re.rev.your_reply')}</span>
              <Tag tone="good">{t('re.rev.st.posted')}</Tag>
              {r.reply_url !== '' && (
                <a className="ro-link ms-auto text-[12px]" href={r.reply_url} target="_blank" rel="noreferrer">
                  {t('re.rev.open')}
                </a>
              )}
            </div>
            <p className="ro-wrap whitespace-pre-line text-[13px]">{r.reply_text}</p>
          </div>
        ) : r.reply_status === 'approved' ? (
          <div className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="ro-label">{t('re.rev.your_reply')}</span>
              <Tag tone="rh">{t('re.rev.st.approved')}</Tag>
              <AgentAskStatus ask={r.ask_post} reads={['reviews']} collection="reviews" />
            </div>
            <p className="ro-wrap whitespace-pre-line text-[13px]">{r.reply_text}</p>
            {r.reply_note !== '' && <Notice tone="warn">{r.reply_note}</Notice>}
            {edit && (
              <LinkButton className="self-end" onClick={() => void act('reviews.reply-posted', {}, t('re.rev.marked_posted'))}>
                {t('re.rev.i_posted')}
              </LinkButton>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="ro-label">{t('re.rev.reply')}</span>
              {r.ask_draft !== null && <AgentAskStatus ask={r.ask_draft} reads={['reviews']} collection="reviews" />}
              {r.proposal !== '' && (
                <a className="ro-link ms-auto inline-flex items-center gap-1 text-[12px]" href={href('/inbox/proposals/' + r.proposal)}>
                  <Inbox size={12} aria-hidden />
                  {t('re.rev.in_inbox')}
                </a>
              )}
            </div>
            <Textarea value={text} onChange={(e) => setText(e.target.value)} disabled={!edit} minRows={2} aria-label={t('re.rev.reply')} />
            {error !== null && <Notice tone="bad">{error}</Notice>}
            {edit && (
              <div className="flex flex-wrap items-center justify-end gap-2">
                {(r.ask_draft === null || !r.ask_draft.open) && (
                  <Button size="sm" variant="ghost" icon={Sparkle} busy={busy === 'reviews.ask-draft'} onClick={() => void act('reviews.ask-draft', {}, t('re.asked'))}>
                    {t('re.rev.draft_agent')}
                  </Button>
                )}
                {dirty && (
                  <Button size="sm" busy={busy === 'reviews.reply-draft'} disabled={text.trim() === ''} onClick={() => void act('reviews.reply-draft', { text }, t('ui.saved'))}>
                    {t('re.save_draft')}
                  </Button>
                )}
                <Button size="sm" busy={busy === 'reviews.approve-reply'} disabled={text.trim() === ''} onClick={() => void act('reviews.approve-reply', { text }, t('re.rev.approved'))}>
                  {t('re.rev.approve')}
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </li>
  );
}

function SourceDialog({ source, sources, outlet, onClose }: { source: Source | null; sources: SourcesAnswer; outlet: string; onClose: () => void }): React.JSX.Element {
  const first = sources.suggested.find((x) => !sources.sources.some((s) => s.platform === x.platform))?.platform ?? 'google';
  const [platform, setPlatform] = useState(source?.platform ?? first);
  const [name, setName] = useState(source?.name ?? '');
  const [pub, setPub] = useState(source?.public_url ?? '');
  const [listing, setListing] = useState(source?.listing_url ?? '');
  const [active, setActive] = useState(source?.active ?? true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const order = sources.suggested.map((x) => x.platform).concat(sources.platforms.map((x) => x.platform).filter((p) => !sources.suggested.some((x) => x.platform === p)));
  const save = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await op('reviews.source-save', { ...(source !== null ? { source: source.id } : { outlet }), platform, name: name.trim() !== '' ? name : platformName(platform, sources.platforms.find((x) => x.platform === platform)?.name), public_url: pub.trim(), listing_url: listing.trim(), active }, { quiet: true });
      changed('review_sources');
      toast.success(t('ui.saved'));
      onClose();
    } catch (err) {
      setError(errMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const remove = async (): Promise<void> => {
    if (source === null || !(await confirmAsk(t('re.rev.remove_ask', { name: source.name })))) return;
    try {
      await op('reviews.source-remove', { source: source.id });
      changed('review_sources', 'reviews');
      onClose();
    } catch {
      /* the toast says why */
    }
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={source !== null ? source.name : t('re.rev.add_link')}
      width={520}
      footer={
        <>
          {source !== null && (
            <Button variant="danger" icon={Trash2} onClick={() => void remove()} className="me-auto">
              {t('ui.remove')}
            </Button>
          )}
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" busy={busy} disabled={pub.trim() === '' && listing.trim() === ''} onClick={() => void save()}>
            {t('ui.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label={t('re.rev.platform')}>
          <Select value={platform} onChange={(e) => setPlatform(e.target.value)} aria-label={t('re.rev.platform')}>
            {order.map((p) => (
              <option key={p} value={p}>
                {platformName(p, sources.platforms.find((x) => x.platform === p)?.name)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('re.rev.public_url')} help={t('re.rev.public_url_hint')}>
          <Input value={pub} onChange={(e) => setPub(e.target.value)} inputMode="url" aria-label={t('re.rev.public_url')} placeholder="https://" />
        </Field>
        <Field label={t('re.rev.listing_url')} help={t('re.rev.listing_url_hint')}>
          <Input value={listing} onChange={(e) => setListing(e.target.value)} inputMode="url" aria-label={t('re.rev.listing_url')} placeholder="https://" />
        </Field>
        <Disclosure>
          <div className="flex flex-col gap-3">
            <Field label={t('re.rev.name')}>
              <Input value={name} onChange={(e) => setName(e.target.value)} aria-label={t('re.rev.name')} placeholder={platformName(platform)} />
            </Field>
            <Row label={t('re.rev.show_guests')}><Toggle checked={active} onChange={setActive} label={t('re.rev.show_guests')} /></Row>
          </div>
        </Disclosure>
        {error !== null && <Notice tone="bad">{error}</Notice>}
      </div>
    </Dialog>
  );
}
