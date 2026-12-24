/**
 * Shared parts of the Settings sections: the settings shape (settings.get),
 * the draft of a form with its save bar (one primary "Save" while there are
 * changes, Discard beside it), and small readers.
 */
import { useEffect, useRef, useState } from 'react';
import { cn } from '../../../kit/index.ts';
import { Button } from '../../components/ui.tsx';
import { t } from '../../lib/i18n.ts';
import type { ServiceStyle } from '../../lib/types.ts';

export type Autonomy = 'propose' | 'auto';

/** settings.get */
export interface Settings {
  business_name: string;
  reporting_currency: string;
  default_locale: string;
  service_style: ServiceStyle;
  autonomy: Record<string, Autonomy>;
  automation: Record<string, boolean>;
  guards: {
    max_price_change_pct?: number | null | undefined;
    min_margin_pct?: number | null | undefined;
    /** Per outlet: { outlet id: minor units }. */
    po_ceiling_minor?: Record<string, number> | null | undefined;
    recovery_offer_cap_minor?: number | null | undefined;
    campaign_budget_minor_month?: number | null | undefined;
  };
  signup: 'open' | 'approval_shared';
  agent_sees_pay: boolean;
  public_base_url: string;
}

/**
 * A form's draft over the saved value: edits stay local until Save; a new
 * saved value (someone else saved, or this save came back) resets the draft
 * when nothing is being edited.
 */
export function useDraft<T>(saved: T | null): { draft: T | null; set: (next: T) => void; dirty: boolean; reset: () => void } {
  const [draft, setDraft] = useState<T | null>(saved);
  const [dirty, setDirty] = useState(false);
  const last = useRef<string>(JSON.stringify(saved));
  useEffect(() => {
    const key = JSON.stringify(saved);
    if (key === last.current) return;
    last.current = key;
    if (!dirty) setDraft(saved);
  }, [saved, dirty]);
  return {
    draft,
    set: (next: T) => {
      setDraft(next);
      setDirty(JSON.stringify(next) !== last.current);
    },
    dirty,
    reset: () => {
      setDraft(saved);
      setDirty(false);
    },
  };
}

/** The bar at the foot of a form with changes: Discard and the one primary Save. */
export function SaveBar({ dirty, busy, onSave, onDiscard, disabled }: { dirty: boolean; busy: boolean; onSave: () => void; onDiscard: () => void; disabled?: boolean | undefined }): React.JSX.Element | null {
  if (!dirty) return null;
  return (
    <div data-unsaved="true" className={cn('ro-up sticky bottom-[calc(64px+env(safe-area-inset-bottom))] z-20 mt-3 flex items-center justify-end gap-2 rounded-[var(--ro-radius)] border border-[var(--ro-line)] bg-[var(--ro-raised)] p-2 shadow-[var(--ro-shadow-lg)] md:bottom-4')}>
      <span className="ro-label me-auto ps-1.5">{t('settings.unsaved')}</span>
      <Button onClick={onDiscard} disabled={busy}>
        {t('settings.discard')}
      </Button>
      <Button variant="primary" busy={busy} disabled={disabled} onClick={onSave}>
        {t('ui.save')}
      </Button>
    </div>
  );
}

/** A labelled group inside a panel (a hairline under the label). */
export function Group({ label, children, className }: { label: string; children: React.ReactNode; className?: string | undefined }): React.JSX.Element {
  return (
    <section className={cn('flex min-w-0 flex-col gap-3', className)}>
      <div className="ro-label border-b border-[var(--ro-hair)] pb-1.5">{label}</div>
      {children}
    </section>
  );
}
