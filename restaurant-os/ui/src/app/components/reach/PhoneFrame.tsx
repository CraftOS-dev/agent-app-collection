/**
 * What a guest sees: the message as it arrives (an SMS or WhatsApp bubble,
 * or an email with its subject) inside a plain phone outline, with the
 * sender's name on top. The words are the server's (messages.preview or the
 * campaign estimate): prefix, sender name and opt-out line included.
 */
import { cn } from '../../../kit/index.ts';
import { t } from '../../lib/i18n.ts';
import type { Channel } from '../guests/types.ts';

export function PhoneFrame({ channel, text, subject, sender, className }: { channel: Channel; text: string; subject?: string | undefined; sender: string; className?: string | undefined }): React.JSX.Element {
  const lines = text.split('\n');
  return (
    <div className={cn('mx-auto w-full max-w-[300px] rounded-[28px] border-[6px] border-[var(--ro-ink)] bg-[var(--ro-ink)] p-0.5 shadow-[var(--ro-shadow-lg)]', className)} aria-label={t('re.preview')}>
      <div className="flex min-h-[360px] flex-col overflow-hidden rounded-[22px] bg-[var(--ro-page)]">
        <div className="flex justify-center pt-2">
          <span aria-hidden className="h-1.5 w-16 rounded-full bg-[var(--ro-line)]" />
        </div>
        <div className="border-b border-[var(--ro-hair)] px-4 pb-2 pt-2 text-center">
          <div className="ro-wrap text-[13px] font-semibold">{sender}</div>
          <div className="ro-label mt-0.5">{t('gu.channel.' + channel)}</div>
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-2 px-3 py-3">
          {channel === 'email' ? (
            <div className="rounded-[10px] border border-[var(--ro-line)] bg-[var(--ro-raised)] p-3">
              <div className="ro-wrap text-[13px] font-semibold">{subject !== undefined && subject !== '' ? subject : sender}</div>
              <div className="mt-2 flex flex-col gap-1.5 text-[12.5px] leading-[18px]">
                {lines.map((l, i) => (
                  <p key={i} className="ro-wrap min-h-[1px]">
                    {l}
                  </p>
                ))}
              </div>
            </div>
          ) : text.trim() === '' ? (
            <div className="h-10 w-3/4 rounded-[14px] rounded-es-[4px] bg-[var(--ro-sunk)]" aria-hidden />
          ) : (
            <div className="ro-wrap max-w-[88%] whitespace-pre-line rounded-[14px] rounded-es-[4px] bg-[var(--ro-sunk)] px-3 py-2 text-[13px] leading-[18px]">{text}</div>
          )}
        </div>
      </div>
    </div>
  );
}
