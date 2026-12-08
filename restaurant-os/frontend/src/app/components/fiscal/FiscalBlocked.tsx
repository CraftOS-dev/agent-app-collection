/**
 * The register's blocking notice (components/register/RegisterScreen shows
 * it instead of the register): the outlet's rule pack says every sale must
 * be signed by a fiscal device or service and none is connected. The reason
 * comes from the pack with its sources. Two ways out, for people who may
 * change the outlet: connect the provider (Settings, Outlets, Fiscal), or
 * record that a certified till is used alongside (this app then keeps
 * non-fiscal records). Everyone else is told to ask an owner or a manager.
 */
import { useState } from 'react';
import { ExternalLink, Landmark, PlugZap, ShieldAlert } from 'lucide-react';
import { Button, Dialog, Field, Input, Notice, Tag } from '../ui.tsx';
import { op } from '../../lib/api.ts';
import { allowed, useWho } from '../../lib/auth.tsx';
import { t } from '../../lib/i18n.ts';
import { changed } from '../../lib/live.ts';
import { navigate } from '../../lib/router.ts';
import { toast } from '../../lib/toast.ts';
import type { RegisterFiscal } from './types.ts';

export function kindName(kind: string): string {
  return kind === 'tse' || kind === 'myinvois' ? t('fiscal.kind.' + kind) : kind !== '' ? kind.toUpperCase() : t('fiscal.kind.none');
}

/** "A certified till is used alongside" with an optional note and the approval PIN. */
export function ExternalDialog({ outlet, onClose, onDone }: { outlet: string; onClose: () => void; onDone: () => void }): React.JSX.Element {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async (): Promise<void> => {
    setBusy(true);
    try {
      await op('fiscal.external', { outlet, on: true, note: note.trim() }, { pin: { title: t('fiscal.external.pin') } });
      changed('fiscal_outlets');
      toast.success(t('fiscal.external.saved'));
      onDone();
    } catch {
      /* the toast says why */
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('fiscal.external.title')}
      width={480}
      footer={
        <>
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" busy={busy} onClick={() => void save()}>
            {t('fiscal.external.record')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Notice tone="warn">{t('fiscal.external.effect')}</Notice>
        <Field label={t('fiscal.external.note')} optional>
          <Input value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} aria-label={t('fiscal.external.note')} />
        </Field>
      </div>
    </Dialog>
  );
}

export function FiscalBlocked({ outlet, fiscal, onDone }: { outlet: string; fiscal: RegisterFiscal; onDone: () => void }): React.JSX.Element {
  const who = useWho();
  const [external, setExternal] = useState(false);
  const can = allowed(who, 'admin:full');
  return (
    <div className="flex min-h-0 flex-1 items-start justify-center overflow-y-auto px-4 py-8 md:items-center">
      <section className="ro-panel w-full max-w-[560px] p-5" role="alert" data-testid="fiscal-blocked">
        <div className="mb-3 flex items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full border border-[var(--ro-line)] bg-[var(--ro-raised)] text-[var(--ro-warn)]">
            <ShieldAlert size={20} strokeWidth={1.8} aria-hidden />
          </span>
          <h2 className="ro-wrap min-w-0 flex-1 text-[15px] font-semibold">{t('fiscal.blocked.title')}</h2>
          <Tag tone="warn">{kindName(fiscal.kind)}</Tag>
        </div>
        {fiscal.reason !== '' && <p className="ro-wrap mb-3 text-[13px] leading-[1.5] text-[var(--ro-ink)]">{fiscal.reason}</p>}
        {fiscal.sources.length > 0 && (
          <ul className="mb-4 flex flex-col gap-1">
            {fiscal.sources.map((s) => (
              <li key={s.url} className="min-w-0">
                <a href={s.url} target="_blank" rel="noreferrer" className="ro-focus ro-link inline-flex min-w-0 max-w-full items-center gap-1 text-[12px] text-[var(--ro-ink-2)] hover:text-[var(--ro-ink)]">
                  <ExternalLink size={12} aria-hidden className="shrink-0" />
                  <span className="truncate">{s.title}</span>
                </a>
              </li>
            ))}
          </ul>
        )}
        {can ? (
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button variant="primary" icon={PlugZap} onClick={() => navigate(`/settings/outlets/${outlet}`, { tab: 'fiscal' })}>
              {fiscal.providers.length > 0 ? t('fiscal.blocked.connect') : t('fiscal.blocked.settings')}
            </Button>
            <Button icon={Landmark} onClick={() => setExternal(true)}>
              {t('fiscal.blocked.external')}
            </Button>
          </div>
        ) : (
          <Tag tone="neutral">{t('fiscal.blocked.ask')}</Tag>
        )}
      </section>
      {external && (
        <ExternalDialog
          outlet={outlet}
          onClose={() => setExternal(false)}
          onDone={() => {
            setExternal(false);
            onDone();
          }}
        />
      )}
    </div>
  );
}
