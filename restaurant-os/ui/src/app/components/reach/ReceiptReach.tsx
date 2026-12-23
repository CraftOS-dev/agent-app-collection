/**
 * The feedback and review links block of a receipt (BUILD_SPEC 7, phase2
 * contract 3): on the printed receipt a QR code to the feedback page and the
 * outlet's public review links as text; on the e-receipt a button to the
 * feedback page and the review links. Every receipt gets the same block:
 * nothing depends on a score.
 */
import { ExternalLink, Star } from 'lucide-react';
import { Qr } from '../device/Qr.tsx';
import { useOp } from '../../lib/live.ts';
import { t } from '../../lib/i18n.ts';
import { platformName } from './Stars.tsx';

interface ReceiptLinks {
  feedback: string;
  links: { platform: string; name: string; url: string }[];
}

/** The guest-facing address of a hash route (the public address when set, else this app's). */
export function publicUrl(base: string, route: string): string {
  const root = base !== '' ? base.replace(/\/+$/, '') + '/' : window.location.origin + window.location.pathname;
  return `${root}#${route}`;
}

export function ReceiptReach({ token, base, variant }: { token: string; base: string; variant: 'print' | 'screen' }): React.JSX.Element | null {
  const r = useOp<ReceiptLinks>('reach.receipt', { token }, [], { skip: token === '', call: { quiet: true } });
  const d = r.data;
  if (d === null || (d.feedback === '' && d.links.length === 0)) return null;
  const fb = d.feedback !== '' ? publicUrl(base, '/p/feedback/' + d.feedback) : '';
  if (variant === 'print')
    return (
      <div className="mt-3 flex flex-col items-center gap-1 border-t border-dashed border-[#999] pt-3 text-center">
        {fb !== '' && (
          <>
            <span className="text-[0.95em] font-semibold">{t('re.rc.how')}</span>
            <Qr value={fb} size={96} label={t('re.rc.how')} />
          </>
        )}
        {d.links.length > 0 && (
          <div className="mt-1 flex w-full flex-col gap-0.5">
            <span className="text-[0.85em] text-[#444]">{t('re.rc.review')}</span>
            {d.links.map((l) => (
              <span key={l.url} className="break-all text-[0.8em]">
                {(l.name !== '' ? l.name : platformName(l.platform)) + ': ' + l.url}
              </span>
            ))}
          </div>
        )}
      </div>
    );
  return (
    <div className="mt-4 flex flex-col gap-2 border-t border-dashed border-[#999] pt-4 font-sans">
      {fb !== '' && (
        <a href={fb} className="flex h-11 items-center justify-center gap-2 rounded-[6px] bg-[#111] px-3 text-[14px] font-medium text-white">
          <Star size={15} aria-hidden />
          {t('re.rc.how')}
        </a>
      )}
      {d.links.length > 0 && (
        <>
          <span className="mt-1 text-center text-[12px] text-[#555]">{t('re.rc.review')}</span>
          {d.links.map((l) => (
            <a key={l.url} href={l.url} target="_blank" rel="noreferrer" className="flex h-10 items-center gap-2 rounded-[6px] border border-[#ccc] px-3 text-[13px] text-[#111]">
              <span className="min-w-0 flex-1 truncate">{l.name !== '' ? l.name : platformName(l.platform)}</span>
              <ExternalLink size={13} aria-hidden />
            </a>
          ))}
        </>
      )}
    </div>
  );
}
