/**
 * Manager approval at the point of action (BUILD_SPEC 3.3.5), in place: when
 * the person at the register may not do something on their own (a void
 * after firing, a bigger discount, a refund, cash in or out), a manager
 * picks their tile, a reason code, and types their PIN on the same screen.
 * The approval is single use; the audit row records the actor, the approver
 * and the reason.
 *
 * Any operation answering 409 needs_approval comes here through op()
 * (lib/api.ts): the rule lives on the server and this is only the door.
 * Mounted once in App (back office and devices alike). A wrong PIN shakes
 * the pad in place; a locked approver says until when.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { setApprovalAsker } from '../../lib/api.ts';
import type { ApprovalAsk, ApprovalGrant } from '../../lib/api.ts';
import { time } from '../../lib/format.ts';
import { has, t } from '../../lib/i18n.ts';
import { Avatar, Button, Dialog, Spinner } from '../ui.tsx';
import { PinPad, usePinPad } from './PinPad.tsx';

/** The heading for a rule ('void_fired' reads "Approve a void after firing"). */
export function ruleTitle(rule: string): string {
  return has(`approve.rule.${rule}`) ? t(`approve.rule.${rule}`) : t('approve.title');
}

function ApprovalDialog({ ask, waiting, onGrant, onCancel }: { ask: ApprovalAsk; waiting: boolean; onGrant: (g: ApprovalGrant) => void; onCancel: () => void }): React.JSX.Element {
  const [approver, setApprover] = useState(ask.failed?.approver ?? (ask.approvers.length === 1 ? (ask.approvers[0]?.id ?? '') : ''));
  const [reason, setReason] = useState(ask.failed?.reason ?? (ask.reasons.length === 1 ? (ask.reasons[0]?.code ?? '') : ''));
  const needReason = ask.reasons.length > 0;
  const ready = approver !== '' && (!needReason || reason !== '');
  const pad = usePinPad(
    async (pin) => {
      onGrant({ approver, approver_pin: pin, reason });
    },
    { disabled: !ready },
  );
  // The last try failed: say why in place and shake.
  const shown = useRef('');
  useEffect(() => {
    const f = ask.failed;
    if (f === undefined) return;
    const key = `${f.approver}|${f.message}|${f.locked_until ?? ''}`;
    if (shown.current === key) return;
    shown.current = key;
    pad.fail(f.locked_until !== undefined && f.locked_until !== '' ? t('device.locked_until', { time: time(f.locked_until) }) : f.message);
  }, [ask.failed, pad]);
  return (
    <Dialog
      open
      onClose={onCancel}
      title={
        <span className="flex items-center gap-2">
          <ShieldCheck size={16} aria-hidden className="shrink-0" />
          {ruleTitle(ask.rule)}
        </span>
      }
      width={460}
      footer={
        <>
          <Button onClick={onCancel}>{t('ui.cancel')}</Button>
          <Button variant="primary" busy={waiting} disabled={!ready || pad.pin.length < 4} onClick={pad.submit}>
            {t('approve.approve')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {ask.approvers.length === 0 ? (
          <p className="text-[13px] text-[var(--ro-bad)]" role="alert">
            {t('approve.nobody')}
          </p>
        ) : (
          ask.approvers.length > 0 && (
            <div role="radiogroup" aria-label={t('approve.who')} className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {ask.approvers.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  role="radio"
                  aria-checked={a.id === approver}
                  onClick={() => {
                    setApprover(a.id);
                    pad.clear();
                  }}
                  className={cn('ro-focus ro-tap flex min-h-[64px] min-w-0 flex-col items-center justify-center gap-1.5 rounded-[var(--ro-radius)] border px-2 py-2 transition-colors', a.id === approver ? 'border-[var(--ro-ink)] bg-[var(--ro-active)]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)] hover:bg-[var(--ro-hover)]')}
                >
                  <Avatar name={a.display_name} colour={a.colour} size={30} />
                  <span className="ro-wrap max-w-full text-center text-[13px] font-medium leading-4">{a.display_name}</span>
                </button>
              ))}
            </div>
          )
        )}
        {needReason && (
          <div role="radiogroup" aria-label={t('approve.reason')} className="flex flex-wrap gap-1.5">
            {ask.reasons.map((r) => (
              <button
                key={r.code}
                type="button"
                role="radio"
                aria-checked={r.code === reason}
                onClick={() => setReason(r.code)}
                className={cn('ro-focus ro-tap h-9 rounded-[var(--ro-radius-sm)] border px-3 text-[13px] font-medium transition-colors', r.code === reason ? 'border-[var(--ro-ink)] bg-[var(--ro-ink)] text-[var(--ro-on-ink)]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)] text-[var(--ro-ink)] hover:bg-[var(--ro-hover)]')}
              >
                {r.label}
              </button>
            ))}
          </div>
        )}
        {ask.approvers.length > 0 && (
          <div className={cn('relative', !ready && 'pointer-events-none opacity-40')} aria-disabled={!ready}>
            <PinPad pad={pad} size="md" />
            {waiting && (
              <span className="absolute inset-0 flex items-center justify-center text-[var(--ro-muted)]">
                <Spinner size={18} />
              </span>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}

/** Mounted once in App: answers op() calls that need a manager's approval. */
export function ApprovalHost(): React.JSX.Element | null {
  const [state, setState] = useState<{ ask: ApprovalAsk; resolve: (g: ApprovalGrant | null) => void; waiting: boolean; n: number } | null>(null);
  const seq = useRef(0);
  const settled = useCallback(() => setState(null), []);
  useEffect(() => {
    setApprovalAsker(
      (ask) =>
        new Promise<ApprovalGrant | null>((resolve) => {
          // A repeat after a wrong PIN keeps the same dialog (same key): the pad shakes in place.
          setState((cur) => ({ ask, resolve, waiting: false, n: cur !== null && ask.failed !== undefined ? cur.n : ++seq.current }));
        }),
      settled,
    );
    return () => setApprovalAsker(null);
  }, [settled]);
  if (state === null) return null;
  return (
    <ApprovalDialog
      key={state.n}
      ask={state.ask}
      waiting={state.waiting}
      onGrant={(g) => {
        state.resolve(g);
        setState({ ...state, waiting: true });
      }}
      onCancel={() => {
        state.resolve(null);
        setState(null);
      }}
    />
  );
}
