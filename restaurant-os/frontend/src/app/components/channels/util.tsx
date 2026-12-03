/**
 * Shared pieces of the channel screens: provider icons and names, status
 * words and tones, the state of a channel in a word, the incoming chime.
 */
import type { LucideIcon } from 'lucide-react';
import { Bike, Globe, PlugZap, QrCode, Tablet, Webhook } from 'lucide-react';
import { StatusDot, Tag } from '../ui.tsx';
import type { Tone } from '../ui.tsx';
import { time } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import type { Channel, ChannelKind, OrderStatus, Provider, StripChannel } from './types.ts';

export function providerIcon(provider: Provider | '', kind: ChannelKind | ''): LucideIcon {
  if (provider === 'own') return kind === 'qr' ? QrCode : Globe;
  if (provider === 'webhook') return Webhook;
  if (provider === 'manual') return Tablet;
  if (provider === 'deliverect' || provider === 'otter' || provider === 'urbanpiper') return PlugZap;
  return Bike;
}

export function providerName(provider: Provider | ''): string {
  return provider === '' ? '' : t('ch.provider.' + provider);
}

export const STATUS_TONE: Record<OrderStatus, Tone> = {
  new: 'warn',
  accepted: 'rh',
  preparing: 'rh',
  ready: 'good',
  picked_up: 'faint',
  delivered: 'faint',
  rejected: 'faint',
  cancelled: 'bad',
};

export function statusWord(s: OrderStatus, kind?: ChannelKind | ''): string {
  if (kind === 'qr' && (s === 'delivered' || s === 'picked_up')) return t('ch.status.served');
  return t('ch.status.' + s);
}

export function StatusChip({ status, kind }: { status: OrderStatus; kind?: ChannelKind | '' | undefined }): React.JSX.Element {
  return (
    <Tag tone={STATUS_TONE[status]} className={status === 'rejected' ? 'line-through' : undefined}>
      {statusWord(status, kind)}
    </Tag>
  );
}

type State = { tone: Tone; word: string };

/** A channel's state in a word: open, paused until a time, busy, closed for the hours, off. */
export function channelState(c: Channel | StripChannel): State {
  if (c.open) return { tone: 'good', word: c.delay_min > 0 ? t('ch.state.open_delay', { n: c.delay_min }) : t('ch.state.open') };
  if (c.reason === 'paused') return { tone: 'warn', word: c.until !== '' ? t('ch.state.paused_until', { time: time(c.until) }) : t('ch.state.paused') };
  if (c.reason === 'busy') return { tone: 'warn', word: t('ch.state.busy') };
  if (c.reason === 'hours') return { tone: 'faint', word: c.until !== '' ? t('ch.state.opens', { time: time(c.until) }) : t('ch.state.hours') };
  if (c.reason === 'closed') return { tone: 'faint', word: t('ch.state.closed') };
  return { tone: 'faint', word: t('ch.state.off') };
}

export function ChannelStateDot({ c, className }: { c: Channel | StripChannel; className?: string | undefined }): React.JSX.Element {
  const s = channelState(c);
  return <StatusDot tone={s.tone} label={s.word} className={className} />;
}

/** Minutes and seconds since an order came in, short ("3 min", "1 h 05"). */
export function age(sec: number): string {
  const m = Math.floor(sec / 60);
  if (m < 1) return t('ch.age.now');
  if (m < 60) return t('ch.age.min', { n: m });
  const h = Math.floor(m / 60);
  return t('ch.age.hours', { h, m: String(m % 60).padStart(2, '0') });
}

/** A short rising chime for new orders (Web Audio; silent until the page was touched once). */
let audio: AudioContext | null = null;
export function chime(): void {
  try {
    if (audio === null) {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctx === undefined) return;
      audio = new Ctx();
    }
    const a = audio;
    if (a.state === 'suspended') void a.resume();
    const now = a.currentTime;
    [660, 880, 1100].forEach((f, i) => {
      const o = a.createOscillator();
      const g = a.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, now + i * 0.16);
      g.gain.exponentialRampToValueAtTime(0.25, now + i * 0.16 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.16 + 0.28);
      o.connect(g).connect(a.destination);
      o.start(now + i * 0.16);
      o.stop(now + i * 0.16 + 0.3);
    });
  } catch {
    /* sound is a courtesy */
  }
}

/** The person's items in one line ("2 x Satay, Beer"). */
export function itemsLine(items: { name: string; qty: number }[]): string {
  return items.map((x) => (x.qty > 1 ? `${x.qty} x ${x.name}` : x.name)).join(', ');
}
