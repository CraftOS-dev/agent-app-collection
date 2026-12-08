/**
 * Small pieces of a guest shown everywhere (the list, the profile, the
 * register's guest picker): allergy chips in high-contrast red with words,
 * the read-only auto tags, staff tags, and the channels a guest agreed to.
 */
import type { LucideIcon } from 'lucide-react';
import { AlertTriangle, Crown, Mail, MessageCircle, MessageSquare, Sparkles } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { Tag } from '../ui.tsx';
import { useOp } from '../../lib/live.ts';
import { t } from '../../lib/i18n.ts';
import { allergenList } from '../../lib/allergens.ts';
import type { Channel, Consent } from './types.ts';

export const CHANNELS: Channel[] = ['sms', 'whatsapp', 'email'];
export const CHANNEL_ICON: Record<Channel, LucideIcon> = { sms: MessageSquare, whatsapp: MessageCircle, email: Mail };

export function channelLabel(c: Channel): string {
  return t('gu.channel.' + c);
}

/** Allergen names of the outlet's list, by code (the kernel's allergens.list). */
export function useAllergenNames(outlet?: string | undefined): { names: Record<string, string>; list: { code: string; name: string }[] } {
  const r = useOp<{ allergens: { code: string; name: string }[] }>('allergens.list', outlet !== undefined && outlet !== '' ? { outlet } : {}, [], { name: 'allergens.list' });
  const list = allergenList(r.data?.allergens ?? []);
  const names: Record<string, string> = {};
  for (const a of list) names[a.code] = a.name;
  return { names, list };
}

/** Allergies as red chips with the word (never colour alone). */
export function AllergyChips({ codes, note, names, size = 'md', className }: { codes: string[]; note?: string | undefined; names: Record<string, string>; size?: 'sm' | 'md' | undefined; className?: string | undefined }): React.JSX.Element | null {
  if (codes.length === 0 && (note ?? '') === '') return null;
  const chip = cn('inline-flex max-w-full items-center gap-1 rounded-[3px] border border-[var(--ro-bad)] bg-[var(--ro-bad)] font-semibold text-[var(--ro-page)]', size === 'sm' ? 'h-[18px] px-1.5 text-[11px]' : 'h-6 px-2 text-[12px]');
  return (
    <span className={cn('flex min-w-0 flex-wrap items-center gap-1', className)} aria-label={t('gu.allergies')}>
      {codes.map((c) => (
        <span key={c} className={chip}>
          <AlertTriangle size={size === 'sm' ? 11 : 12} strokeWidth={2.2} aria-hidden />
          <span className="truncate">{names[c] ?? c}</span>
        </span>
      ))}
      {(note ?? '') !== '' && <span className={cn(chip, 'ro-wrap h-auto py-0.5 font-medium')}>{note}</span>}
    </span>
  );
}

/** The read-only auto tags (set by Restaurant OS from visits and feedback). */
export function AutoTags({ tags, className }: { tags: string[]; className?: string | undefined }): React.JSX.Element | null {
  const shown = tags.filter((x) => x !== 'allergy');
  if (shown.length === 0) return null;
  return (
    <span className={cn('flex min-w-0 flex-wrap items-center gap-1', className)}>
      {shown.map((x) => (
        <Tag key={x} tone={x === 'unhappy' || x === 'no_shows' ? 'bad' : x === 'lapsed' ? 'warn' : x === 'happy' || x === 'regular' ? 'good' : x === 'big_spender' ? 'rh' : 'faint'} title={t('gu.auto_hint')}>
          <Sparkles size={10} aria-hidden className="me-1" />
          {t('gu.auto.' + x)}
        </Tag>
      ))}
    </span>
  );
}

export function StaffTags({ tags, className }: { tags: string[]; className?: string | undefined }): React.JSX.Element | null {
  if (tags.length === 0) return null;
  return (
    <span className={cn('flex min-w-0 flex-wrap items-center gap-1', className)}>
      {tags.map((x) => (
        <Tag key={x}>{x}</Tag>
      ))}
    </span>
  );
}

export function VipMark({ className }: { className?: string | undefined }): React.JSX.Element {
  return (
    <Tag tone="warn" className={className}>
      <Crown size={10} aria-hidden className="me-1" />
      {t('gu.vip')}
    </Tag>
  );
}

/** The channels a guest agreed to offers on, as three small icons (granted in ink, others faint). */
export function ConsentIcons({ consent, purpose = 'marketing', className }: { consent: Consent; purpose?: 'marketing' | 'feedback' | undefined; className?: string | undefined }): React.JSX.Element {
  return (
    <span className={cn('inline-flex items-center gap-1.5', className)}>
      {CHANNELS.map((c) => {
        const Icon = CHANNEL_ICON[c];
        const on = consent[c][purpose] === 'granted';
        const label = channelLabel(c) + ': ' + t(on ? 'gu.consent.granted' : consent[c][purpose] === 'revoked' ? 'gu.consent.revoked' : 'gu.consent.none');
        return <Icon key={c} size={14} strokeWidth={on ? 2.2 : 1.6} aria-label={label} className={on ? 'text-[var(--ro-ink)]' : 'text-[var(--ro-line-2)]'} />;
      })}
    </span>
  );
}

/** A score from 1 to 5 as a coloured number chip (good, warn or bad by the low mark). */
export function ScoreChip({ score, lowAt = 3, className }: { score: number; lowAt?: number | undefined; className?: string | undefined }): React.JSX.Element {
  const tone = score <= lowAt ? 'bad' : score >= 4 ? 'good' : 'warn';
  return (
    <Tag tone={tone} className={cn('ro-num', className)}>
      {score}/5
    </Tag>
  );
}
