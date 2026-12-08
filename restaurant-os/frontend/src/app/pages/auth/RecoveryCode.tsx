/**
 * The owner's recovery code, shown once (after Setup, after a recovery, or
 * when a new one is made): the code large in mono, Copy and Download, and
 * the "I saved it" check that lets the person go on.
 */
import { useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import { Button, Checkbox } from '../../components/ui.tsx';
import { copyText, saveText } from '../../lib/api.ts';
import { t } from '../../lib/i18n.ts';

export function RecoveryCode({ code, business, saved, onSaved }: { code: string; business: string; saved: boolean; onSaved: (v: boolean) => void }): React.JSX.Element {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2 rounded-[var(--ro-radius-sm)] border border-[var(--ro-line)] bg-[var(--ro-sunk)] p-3 sm:flex-row sm:items-center">
        <code className="ro-mono ro-wrap min-w-0 flex-1 select-all text-[15px] tracking-[0.06em]" aria-label={t('recovery.code')}>
          {code}
        </code>
        <div className="flex shrink-0 gap-2">
          <Button
            icon={copied ? Check : Copy}
            onClick={() =>
              void copyText(code).then((ok) => {
                setCopied(ok);
                if (ok) onSaved(true);
              })
            }
          >
            {copied ? t('ui.copied') : t('ui.copy')}
          </Button>
          <Button
            icon={Download}
            onClick={() => {
              saveText(`${t('recovery.file_title', { business })}\n\n${code}\n`, 'restaurant-os-recovery-code.txt', 'text/plain');
              onSaved(true);
            }}
          >
            {t('recovery.download')}
          </Button>
        </div>
      </div>
      <Checkbox checked={saved} onChange={onSaved} label={t('recovery.saved')} />
    </div>
  );
}
