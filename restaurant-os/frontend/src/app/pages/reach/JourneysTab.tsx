/**
 * Journeys: the messages Restaurant OS sends by itself once switched on
 * (all start off): after a visit, after a first visit, before a fourth
 * visit, before a birthday, when a guest has not come back, after a missed
 * booking, when a shift looks slow. Each card: the switch, the channel, the
 * timing, the message (and what the guest sees).
 */
import { useEffect, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { CalendarX, Cake, Hourglass, MessageSquareHeart, Repeat, Sparkles, TrendingDown } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { Button, Field, Input, LoadError, Loading, Notice, Segmented, Tag, Textarea, Toggle, toast } from '../../components/ui.tsx';
import { CHANNEL_ICON, channelLabel } from '../../components/guests/parts.tsx';
import type { Channel } from '../../components/guests/types.ts';
import { BudgetBar } from './CampaignsTab.tsx';
import type { Budget, Journey } from '../../components/reach/types.ts';
import { errMessage, op } from '../../lib/api.ts';
import { can, useWho } from '../../lib/auth.tsx';
import { t } from '../../lib/i18n.ts';
import { changed, useOp } from '../../lib/live.ts';
import { href } from '../../lib/router.ts';

const READS = ['journeys', 'messages', 'settings'];
const ICON: Record<Journey['key'], LucideIcon> = { post_visit: MessageSquareHeart, first_visit: Sparkles, fourth_visit: Repeat, birthday: Cake, lapsed: Hourglass, rebook: CalendarX, slow_shift: TrendingDown };
/** The timing setting each journey shows on its card (the rest stay as set). */
const TIMING: Record<Journey['key'], { key: string; unit: string }> = {
  post_visit: { key: 'delay_min', unit: 're.minutes_after' },
  first_visit: { key: 'delay_min', unit: 're.minutes_after' },
  fourth_visit: { key: 'delay_days', unit: 're.days_after' },
  birthday: { key: 'days_before', unit: 're.days_before' },
  lapsed: { key: 'days', unit: 're.days_away' },
  rebook: { key: 'delay_days', unit: 're.days_after' },
  slow_shift: { key: 'gap_days', unit: 're.days_between' },
};

export function JourneysTab(): React.JSX.Element {
  const who = useWho();
  const full = can(who, 'reach', 'full');
  const list = useOp<{ journeys: Journey[]; public_base_url: string; budget: Budget }>('journeys.list', {}, READS, { name: 'journeys.list' });
  const d = list.data;
  if (d === null) return list.error !== null ? <LoadError message={list.error} onRetry={list.reload} /> : <Loading />;
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="ro-panel px-3.5 py-3">
        <BudgetBar b={d.budget} />
      </div>
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        {d.journeys.map((j) => (
          <JourneyCard key={j.key} j={j} full={full} hasUrl={d.public_base_url !== ''} />
        ))}
      </div>
    </div>
  );
}

function JourneyCard({ j, full, hasUrl }: { j: Journey; full: boolean; hasUrl: boolean }): React.JSX.Element {
  const Icon = ICON[j.key];
  const timing = TIMING[j.key];
  // Empty words send the default ones in each outlet's language; they show here until someone writes their own.
  const own = j.template !== '';
  const jt = own ? j.template : j.default_template;
  const js = own ? j.subject : j.default_subject;
  const [channel, setChannel] = useState<Channel>(j.channel);
  const [template, setTemplate] = useState(jt);
  const [subject, setSubject] = useState(js);
  const [when, setWhen] = useState(String(j.settings[timing.key] ?? ''));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setChannel(j.channel);
    setTemplate(jt);
    setSubject(js);
    setWhen(String(j.settings[timing.key] ?? ''));
  }, [j.channel, jt, js, j.settings, timing.key]);
  const dirty = channel !== j.channel || template !== jt || subject !== js || when !== String(j.settings[timing.key] ?? '');
  const words = own || template !== jt || subject !== js ? { template, subject } : {};
  const blocked = j.needs_link && !hasUrl;
  const save = async (extra: Record<string, unknown> = {}): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await op('journeys.save', { key: j.key, channel, ...words, settings: { [timing.key]: Number(when || 0) }, ...extra }, { quiet: true });
      changed('journeys');
      toast.success(t('ui.saved'));
    } catch (err) {
      setError(errMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className={cn('ro-panel flex min-w-0 flex-col gap-3 px-3.5 py-3', j.active && 'border-[var(--ro-ink-2)]')}>
      <header className="flex min-w-0 items-center gap-2.5">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-[var(--ro-line)] bg-[var(--ro-sunk)]">
          <Icon size={15} aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="ro-wrap block text-[14px] font-semibold">{t('re.j.' + j.key)}</span>
          <span className="flex flex-wrap items-center gap-1.5">
            <Tag tone={j.purpose === 'marketing' ? 'neutral' : 'lh'}>{t('re.purpose.' + j.purpose)}</Tag>
            {j.sent_30d > 0 && <span className="text-[12px] text-[var(--ro-muted)]">{t('re.j.sent', { n: j.sent_30d })}</span>}
          </span>
        </span>
        <Toggle checked={j.active} disabled={!full || busy || (blocked && !j.active)} onChange={(v) => void save({ active: v })} label={t('re.j.' + j.key)} />
      </header>
      {blocked && (
        <Notice tone="warn" action={<a className="ro-link shrink-0 text-[12px]" href={href('/settings/business')}>{t('re.j.set_url')}</a>}>
          {t('re.j.needs_url')}
        </Notice>
      )}
      <div className="flex min-w-0 flex-wrap items-end gap-3">
        <Field label={t('re.camp.channel')}>
          <Segmented value={channel} onChange={(v) => full && setChannel(v)} size="sm" label={t('re.camp.channel')} options={(['sms', 'whatsapp', 'email'] as Channel[]).map((c) => ({ value: c, label: channelLabel(c), icon: CHANNEL_ICON[c] }))} />
        </Field>
        <Field label={t('re.j.timing')} unit={t(timing.unit)}>
          <Input value={when} onChange={(e) => setWhen(e.target.value.replace(/[^0-9]/g, ''))} disabled={!full} inputMode="numeric" aria-label={t('re.j.timing')} className="ro-mono w-[96px]" />
        </Field>
      </div>
      {channel === 'email' && (
        <Field label={t('re.camp.subject')}>
          <Input value={subject} onChange={(e) => setSubject(e.target.value)} disabled={!full} aria-label={t('re.camp.subject')} />
        </Field>
      )}
      <Field label={t('re.camp.message')}>
        <Textarea value={template} onChange={(e) => setTemplate(e.target.value)} disabled={!full} minRows={2} aria-label={t('re.camp.message')} />
      </Field>
      {error !== null && <Notice tone="bad">{error}</Notice>}
      {full && dirty && (
        <div className="flex justify-end gap-2">
          <Button
            size="sm"
            onClick={() => {
              setChannel(j.channel);
              setTemplate(jt);
              setSubject(js);
              setWhen(String(j.settings[timing.key] ?? ''));
            }}
          >
            {t('re.discard')}
          </Button>
          <Button size="sm" variant="primary" busy={busy} disabled={template.trim() === ''} onClick={() => void save()}>
            {t('ui.save')}
          </Button>
        </div>
      )}
    </section>
  );
}
