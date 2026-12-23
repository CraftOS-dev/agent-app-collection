/**
 * The channel strip (phase5-contract): every active channel of the outlet
 * as a pill with its state and the orders waiting; a tap opens its controls:
 * pause 20 or 40 minutes or the rest of the day, open again, and the delay
 * added to quotes (guests only see a later time). For the register and
 * kitchen top bars (ServiceChannels, which also rings Incoming) and the
 * Channels place.
 *
 *   <ChannelStrip outlet={id} />            pills that wrap
 *   <ChannelStrip outlet={id} compact />    one line that scrolls sideways (a top bar)
 *   <StripPills list={channels} compact />  the pills of a strip read elsewhere
 */
import { useRef, useState } from 'react';
import { Minus, Pause, Play, Plus, Power, Sunset, Timer } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { op } from '../../lib/api.ts';
import { time } from '../../lib/format.ts';
import { t, tn } from '../../lib/i18n.ts';
import { act, patch, useOp } from '../../lib/live.ts';
import { MenuItem, MenuLabel, MenuSep, Popover } from '../ui.tsx';
import type { Strip, StripChannel } from './types.ts';
import { channelState, providerIcon } from './util.tsx';

const READS = ['channels', 'channel_orders'];

function Pill({ c, compact }: { c: StripChannel; compact: boolean }): React.JSX.Element {
  const ref = useRef<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  const s = channelState(c);
  const Icon = providerIcon(c.provider, c.kind);
  const run = (fn: () => Promise<unknown>, fields: Partial<StripChannel>): void => {
    setOpen(false);
    void act([patch(c.id, fields)], fn, READS);
  };
  const paused = c.status !== 'open';
  return (
    <>
      <button
        ref={ref}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="dialog"
        aria-expanded={open}
        title={c.name + ': ' + s.word}
        className={cn(
          'ro-focus inline-flex h-8 min-w-0 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-[12px] transition-colors hover:bg-[var(--ro-hover)]',
          open ? 'border-[var(--ro-ink-2)] bg-[var(--ro-active)]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)]',
          compact && '[.ro-device_&]:h-10',
        )}
      >
        <span aria-hidden className={cn('size-2 shrink-0 rounded-full', s.tone === 'good' ? 'bg-[var(--ro-good)]' : s.tone === 'warn' ? 'bg-[var(--ro-warn)]' : 'bg-[var(--ro-line-2)]')} />
        <Icon size={13} aria-hidden className="shrink-0 text-[var(--ro-muted)]" />
        <span className="max-w-[140px] truncate font-medium">{c.name}</span>
        {!c.open && <span className="ro-mono shrink-0 text-[11px] text-[var(--ro-muted)]">{c.reason === 'paused' && c.until !== '' ? t('ch.state.paused_until', { time: time(c.until) }) : s.word}</span>}
        {c.open && c.delay_min > 0 && <span className="shrink-0 text-[11px] text-[var(--ro-warn)]">{t('ch.strip.delay_n', { n: c.delay_min })}</span>}
        {c.waiting > 0 && <span className="shrink-0 rounded-full bg-[var(--ro-bad)] px-1.5 text-[11px] font-semibold leading-[18px] text-white">{tn('ch.strip.new_n', c.waiting)}</span>}
      </button>
      <Popover anchor={ref} open={open} onClose={() => setOpen(false)} width={248} label={c.name}>
        <MenuLabel>{c.name + ' · ' + s.word}</MenuLabel>
        {!paused && (
          <>
            <MenuItem icon={Pause} onClick={() => run(() => op('channels.pause', { channel: c.id, for: '20' }), { status: 'paused', open: false, reason: 'paused' })}>
              {t('ch.strip.pause_20')}
            </MenuItem>
            <MenuItem icon={Timer} onClick={() => run(() => op('channels.pause', { channel: c.id, for: '40' }), { status: 'paused', open: false, reason: 'paused' })}>
              {t('ch.strip.pause_40')}
            </MenuItem>
            <MenuItem icon={Sunset} onClick={() => run(() => op('channels.pause', { channel: c.id, for: 'day' }), { status: 'paused', open: false, reason: 'paused' })}>
              {t('ch.strip.pause_day')}
            </MenuItem>
            <MenuItem icon={Power} danger onClick={() => run(() => op('channels.close', { channel: c.id }), { status: 'closed', open: false, reason: 'closed' })}>
              {t('ch.strip.close')}
            </MenuItem>
          </>
        )}
        {paused && (
          <MenuItem icon={Play} onClick={() => run(() => op('channels.resume', { channel: c.id }), { status: 'open', reason: '', until: '' })}>
            {t('ch.strip.resume')}
          </MenuItem>
        )}
        <MenuSep />
        <div className="flex items-center gap-2 px-2 py-1.5">
          <span className="min-w-0 flex-1 text-[13px]">{t('ch.strip.delay')}</span>
          <button type="button" aria-label={t('ch.strip.less')} disabled={c.delay_min <= 0} onClick={() => void act([patch(c.id, { delay_min: Math.max(0, c.delay_min - 5) })], () => op('channels.delay', { channel: c.id, add: -5 }), READS)} className="ro-focus ro-tap-sq flex size-8 cursor-pointer items-center justify-center rounded-[var(--ro-radius-sm)] border border-[var(--ro-line)] hover:bg-[var(--ro-hover)] disabled:cursor-default disabled:opacity-40">
            <Minus size={14} aria-hidden />
          </button>
          <span className="ro-mono ro-num w-12 text-center text-[13px]">{t('ch.min', { n: c.delay_min })}</span>
          <button type="button" aria-label={t('ch.strip.more')} disabled={c.delay_min >= 240} onClick={() => void act([patch(c.id, { delay_min: Math.min(240, c.delay_min + 5) })], () => op('channels.delay', { channel: c.id, add: 5 }), READS)} className="ro-focus ro-tap-sq flex size-8 cursor-pointer items-center justify-center rounded-[var(--ro-radius-sm)] border border-[var(--ro-line)] hover:bg-[var(--ro-hover)] disabled:cursor-default disabled:opacity-40">
            <Plus size={14} aria-hidden />
          </button>
        </div>
        <div className="ro-mono px-2 pb-1.5 text-[11px] text-[var(--ro-muted)]">{t('ch.strip.quote', { n: c.quote_min })}</div>
      </Popover>
    </>
  );
}

/** The strip's read (shared by the strip and the service bars). */
export function useStrip(outlet: string): Strip | null {
  const live = useOp<Strip>('channels.strip', { outlet }, READS, { minGap: 2000, keep: true, name: 'channels.strip' });
  return live.data;
}

export function ChannelStrip({ outlet, compact = false, className }: { outlet: string; compact?: boolean | undefined; className?: string | undefined }): React.JSX.Element | null {
  const data = useStrip(outlet);
  return <StripPills list={data?.channels ?? []} compact={compact} className={className} />;
}

export function StripPills({ list, compact = false, className }: { list: StripChannel[]; compact?: boolean | undefined; className?: string | undefined }): React.JSX.Element | null {
  if (list.length === 0) return null;
  return (
    <div role="group" aria-label={t('ch.strip.label')} className={cn('flex min-w-0 items-center gap-1.5', compact ? 'ro-scroll overflow-x-auto [scrollbar-width:none]' : 'flex-wrap', className)}>
      {list.map((c) => (
        <Pill key={c.id} c={c} compact={compact} />
      ))}
    </div>
  );
}
