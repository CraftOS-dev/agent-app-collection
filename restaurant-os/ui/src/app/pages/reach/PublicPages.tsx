/**
 * The pages guests open without signing in:
 *   #/p/feedback/<token>     a score in one tap (an optional comment), and the
 *                            outlet's public review links on the same screen
 *                            before and after, whatever the score
 *   #/p/unsubscribe/<token>  no more offers
 *   #/p/catering/<slug>      a catering or event request
 * Phone first (360 px), light and dark.
 */
import { useState } from 'react';
import { Check, ExternalLink, MailX, Star, UtensilsCrossed } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { Button, Empty, Field, Input, Loading, MoneyInput, Notice, Textarea, majorParam } from '../../components/ui.tsx';
import { channelLabel } from '../../components/guests/parts.tsx';
import type { Channel } from '../../components/guests/types.ts';
import { platformName } from '../../components/reach/Stars.tsx';
import { op } from '../../lib/api.ts';
import { pubError, usePublicOutlet } from '../../lib/publicText.ts';
import type { PageProps } from '../../lib/contract.ts';
import { t } from '../../lib/i18n.ts';
import { useOp } from '../../lib/live.ts';

interface FeedbackPublic {
  business: string;
  outlet: string;
  city: string;
  day: string;
  score: number;
  comment: string;
  answered: boolean;
  editable: boolean;
  links: { platform: string; name: string; url: string }[];
  locale: string;
  timezone: string;
  currency: string;
}

function Shell({ children }: { children: React.ReactNode }): React.JSX.Element {
  return <div className="mx-auto flex min-h-[100dvh] w-full max-w-[460px] flex-col gap-3 px-4 py-6 sm:py-10">{children}</div>;
}

function Brand({ business, outlet }: { business: string; outlet: string }): React.JSX.Element {
  return (
    <div className="flex items-center gap-2 px-1">
      <UtensilsCrossed size={16} aria-hidden className="shrink-0" />
      <span className="ro-wrap min-w-0 text-[14px] font-semibold">{business !== '' ? business : outlet}</span>
      {business !== '' && outlet !== '' && outlet !== business && <span className="ro-wrap min-w-0 text-[13px] text-[var(--ro-muted)]">{outlet}</span>}
    </div>
  );
}

/** The public review links: the same block for every guest and every score. */
export function PublicLinks({ links, className }: { links: { platform: string; name: string; url: string }[]; className?: string | undefined }): React.JSX.Element | null {
  if (links.length === 0) return null;
  return (
    <section className={cn('ro-panel flex flex-col gap-2 px-4 py-4', className)} aria-label={t('re.pub.public_review')}>
      <h2 className="text-[14px] font-semibold">{t('re.pub.public_review')}</h2>
      <div className="flex flex-col gap-2">
        {links.map((l) => (
          <a key={l.url} href={l.url} target="_blank" rel="noreferrer" className="ro-focus ro-tap flex h-11 items-center gap-2 rounded-[var(--ro-radius-sm)] border border-[var(--ro-line)] bg-[var(--ro-raised)] px-3 text-[14px] font-medium transition-colors hover:border-[var(--ro-line-2)] hover:bg-[var(--ro-hover)]">
            <span className="min-w-0 flex-1 truncate">{l.name !== '' ? l.name : platformName(l.platform)}</span>
            <ExternalLink size={14} aria-hidden className="shrink-0 text-[var(--ro-muted)]" />
          </a>
        ))}
      </div>
    </section>
  );
}

export function FeedbackPage({ params }: PageProps): React.JSX.Element {
  const token = params['token'] ?? '';
  const r = useOp<FeedbackPublic>('feedback.public', { token }, [], { call: { quiet: true } });
  const [score, setScore] = useState(0);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const d = r.data;
  usePublicOutlet(d);
  if (d === null)
    return r.error !== null ? (
      <Shell>
        <Empty icon={Star} title={t('re.pub.unknown')} className="my-auto" />
      </Shell>
    ) : (
      <Loading className="min-h-[100dvh]" />
    );
  const given = score > 0 ? score : d.score;
  const send = async (s: number, withComment: boolean): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await op('feedback.answer', { token, score: s, ...(withComment ? { comment } : {}) }, { quiet: true });
      if (withComment) setDone(true);
    } catch (err) {
      setError(pubError(err, 'feedback'));
    } finally {
      setBusy(false);
    }
  };
  const tap = (s: number): void => {
    if (!d.editable && d.answered) return;
    setScore(s);
    void send(s, false);
  };
  const thanks = done || (d.answered && !d.editable);
  return (
    <Shell>
      <Brand business={d.business} outlet={d.outlet} />
      <section className="ro-panel flex flex-col gap-4 px-4 py-5">
        <h1 className="flex items-center gap-2 text-[18px] font-semibold leading-6">
          {thanks && <Check size={18} aria-hidden className="text-[var(--ro-good)]" />}
          {thanks ? t('re.pub.thanks') : t('re.pub.how')}
        </h1>
        <div role="radiogroup" aria-label={t('re.pub.how')} className="flex justify-between gap-1">
          {[1, 2, 3, 4, 5].map((s) => {
            const on = given >= s;
            return (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={given === s}
                aria-label={t('re.pub.score', { n: s })}
                disabled={thanks}
                onClick={() => tap(s)}
                className={cn('ro-focus ro-tap-sq flex size-14 shrink-0 flex-col items-center justify-center rounded-[var(--ro-radius)] border transition-colors disabled:cursor-default', on ? 'border-[var(--ro-ink)] bg-[var(--ro-ink)] text-[var(--ro-on-ink)]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)] text-[var(--ro-ink-2)] hover:border-[var(--ro-line-2)] hover:bg-[var(--ro-hover)]')}
              >
                <Star size={24} strokeWidth={1.7} aria-hidden fill={on ? 'currentColor' : 'none'} />
                <span className="ro-mono text-[11px]">{s}</span>
              </button>
            );
          })}
        </div>
        {given > 0 && !thanks && (
          <>
            <Field label={t('re.pub.comment')} optional>
              <Textarea value={comment} onChange={(e) => setComment(e.target.value)} minRows={3} aria-label={t('re.pub.comment')} />
            </Field>
            <Button variant="primary" size="lg" busy={busy} onClick={() => void send(given, true)}>
              {t('re.pub.send')}
            </Button>
          </>
        )}
        {error !== null && <Notice tone="bad">{error}</Notice>}
      </section>
      <PublicLinks links={d.links} />
    </Shell>
  );
}

interface UnsubPublic {
  business: string;
  first_name: string;
  channels: { channel: Channel; marketing: boolean }[];
  locale: string;
  timezone: string;
}

export function UnsubscribePage({ params }: PageProps): React.JSX.Element {
  const token = params['token'] ?? '';
  const r = useOp<UnsubPublic>('reach.unsubscribe-page', { token }, [], { call: { quiet: true } });
  const [after, setAfter] = useState<UnsubPublic | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const d = after ?? r.data;
  usePublicOutlet(d);
  if (d === null)
    return r.error !== null ? (
      <Shell>
        <Empty icon={MailX} title={t('re.pub.unknown')} className="my-auto" />
      </Shell>
    ) : (
      <Loading className="min-h-[100dvh]" />
    );
  const anyOn = d.channels.some((c) => c.marketing);
  const go = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      setAfter(await op<UnsubPublic>('reach.unsubscribe', { token, channel: 'all' }, { quiet: true }));
    } catch (err) {
      setError(pubError(err, 'unsubscribe'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Shell>
      <Brand business={d.business} outlet="" />
      <section className="ro-panel flex flex-col gap-4 px-4 py-5">
        <h1 className="text-[18px] font-semibold leading-6">{anyOn ? t('re.pub.unsub_q', { business: d.business }) : t('re.pub.unsub_done')}</h1>
        <ul className="flex flex-col divide-y divide-[var(--ro-hair)] rounded-[var(--ro-radius)] border border-[var(--ro-line)]">
          {d.channels.map((c) => (
            <li key={c.channel} className="flex items-center justify-between px-3 py-2.5 text-[14px]">
              <span>{channelLabel(c.channel)}</span>
              <span className={cn('text-[13px]', c.marketing ? 'text-[var(--ro-ink)]' : 'text-[var(--ro-muted)]')}>{c.marketing ? t('re.pub.offers_on') : t('re.pub.offers_off')}</span>
            </li>
          ))}
        </ul>
        {anyOn && (
          <Button variant="primary" size="lg" busy={busy} onClick={() => void go()}>
            {t('re.pub.unsub_all')}
          </Button>
        )}
        {error !== null && <Notice tone="bad">{error}</Notice>}
      </section>
    </Shell>
  );
}

interface CateringPublic {
  business: string;
  outlet: string;
  city: string;
  currency: string;
  locale: string;
  timezone: string;
}

export function CateringFormPage({ params }: PageProps): React.JSX.Element {
  const slug = params['slug'] ?? '';
  const r = useOp<CateringPublic>('catering.page', { outlet: slug }, [], { call: { quiet: true } });
  const [f, setF] = useState({ name: '', phone: '', email: '', day: '', guests: '', note: '' });
  const [budget, setBudget] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const d = r.data;
  usePublicOutlet(d);
  if (d === null)
    return r.error !== null ? (
      <Shell>
        <Empty icon={UtensilsCrossed} title={t('re.pub.unknown')} className="my-auto" />
      </Shell>
    ) : (
      <Loading className="min-h-[100dvh]" />
    );
  const send = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await op('catering.submit', { outlet: slug, name: f.name, phone: f.phone, email: f.email, day: f.day, guests: f.guests !== '' ? Number(f.guests) : undefined, budget: majorParam(budget, d.currency), note: f.note }, { quiet: true });
      setSent(true);
    } catch (err) {
      setError(pubError(err, 'catering'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Shell>
      <Brand business={d.business} outlet={d.outlet} />
      <section className="ro-panel flex flex-col gap-3 px-4 py-5">
        <h1 className="flex items-center gap-2 text-[18px] font-semibold leading-6">
          {sent && <Check size={18} aria-hidden className="text-[var(--ro-good)]" />}
          {sent ? t('re.pub.request_sent') : t('re.pub.catering')}
        </h1>
        {sent ? null : (
          <>
            <Field label={t('re.pub.your_name')}>
              <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoComplete="name" aria-label={t('re.pub.your_name')} className="h-10" />
            </Field>
            <Field label={t('gu.phone')}>
              <Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} inputMode="tel" autoComplete="tel" aria-label={t('gu.phone')} className="h-10" />
            </Field>
            <Field label={t('gu.email')}>
              <Input value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} inputMode="email" autoComplete="email" aria-label={t('gu.email')} className="h-10" />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t('re.cat.col.day')}>
                <Input type="date" value={f.day} onChange={(e) => setF({ ...f, day: e.target.value })} aria-label={t('re.cat.col.day')} className="h-10" />
              </Field>
              <Field label={t('re.cat.col.guests')}>
                <Input value={f.guests} onChange={(e) => setF({ ...f, guests: e.target.value.replace(/[^0-9]/g, '') })} inputMode="numeric" aria-label={t('re.cat.col.guests')} className="ro-mono h-10" />
              </Field>
            </div>
            <Field label={t('re.cat.col.budget')} optional>
              <MoneyInput value={budget} onChange={setBudget} currency={d.currency} label={t('re.cat.col.budget')} />
            </Field>
            <Field label={t('re.pub.wish')}>
              <Textarea value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} minRows={3} aria-label={t('re.pub.wish')} />
            </Field>
            {error !== null && <Notice tone="bad">{error}</Notice>}
            <Button variant="primary" size="lg" busy={busy} disabled={f.name.trim() === '' || (f.phone.trim() === '' && f.email.trim() === '')} onClick={() => void send()}>
              {t('re.pub.send_request')}
            </Button>
          </>
        )}
      </section>
    </Shell>
  );
}
