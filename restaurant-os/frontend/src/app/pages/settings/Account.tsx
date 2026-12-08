/**
 * Settings, Your account: your sign-in (email, password, sign out) and your
 * six-digit approval PIN (set, change; an owner resets a forgotten one with
 * the recovery code, and can make a new recovery code, shown once).
 */
import { useState } from 'react';
import { Check, KeyRound, LogOut, ShieldCheck } from 'lucide-react';
import { Button, Dialog, Field, Input, Notice, Panel, PinBoxes, Row, Tag } from '../../components/ui.tsx';
import { errMessage, op } from '../../lib/api.ts';
import { refreshShell, replaceToken, signOut, useOutlet, useWho } from '../../lib/auth.tsx';
import { LanguageSelect } from '../../components/LanguageSelect.tsx';
import { ago } from '../../lib/format.ts';
import { languageName, languageOf, t } from '../../lib/i18n.ts';
import { changed, useOp } from '../../lib/live.ts';
import { toast } from '../../lib/toast.ts';
import { RecoveryCode } from '../auth/RecoveryCode.tsx';

interface PinStatus {
  has_pin: boolean;
  set_at: string;
  locked: boolean;
  locked_until: string;
}

function PasswordDialog({ onClose }: { onClose: () => void }): React.JSX.Element {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ok = current !== '' && next.length >= 8;
  const save = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const r = await op<{ token?: string }>('auth.change-password', { current, next }, { quiet: true });
      if (r.token !== undefined) replaceToken(r.token);
      toast.success(t('account.password_changed'));
      onClose();
    } catch (e) {
      setError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('account.change_password')}
      width={420}
      footer={
        <>
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" busy={busy} disabled={!ok} onClick={() => void save()}>
            {t('ui.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label={t('account.current_password')}>
          <Input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" autoFocus aria-label={t('account.current_password')} />
        </Field>
        <Field label={t('auth.new_password')} unit={t('auth.password_min')} error={next !== '' && next.length < 8 ? t('auth.password_short') : null}>
          <Input type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" aria-label={t('auth.new_password')} />
        </Field>
        {error !== null && <Notice tone="bad">{error}</Notice>}
      </div>
    </Dialog>
  );
}

type PinMode = 'set' | 'change' | 'recover';

function PinForm({ mode, onClose }: { mode: PinMode; onClose: () => void }): React.JSX.Element {
  const [secret, setSecret] = useState('');
  const [current, setCurrent] = useState('');
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newCode, setNewCode] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const weak = pin.length === 6 && pin.split('').every((d) => d === pin.charAt(0));
  const ok = pin.length === 6 && !weak && pin === pin2 && (mode === 'set' ? secret !== '' : mode === 'change' ? current.length === 6 : secret.trim() !== '');
  const save = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      if (mode === 'set') await op('pin.set', { password: secret, new_pin: pin }, { quiet: true });
      else if (mode === 'change') await op('pin.change', { current_pin: current, new_pin: pin }, { quiet: true });
      else {
        const r = await op<{ recovery_code: string }>('pin.recover', { recovery_code: secret.trim(), new_pin: pin }, { quiet: true });
        setNewCode(r.recovery_code);
      }
      changed('members');
      toast.success(t('account.pin_saved'));
      if (mode !== 'recover') onClose();
    } catch (e) {
      setError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };
  if (newCode !== null)
    return (
      <Dialog open onClose={() => saved && onClose()} title={t('recovery.new_title')} width={480} footer={<Button variant="primary" icon={Check} disabled={!saved} onClick={onClose}>{t('ui.done')}</Button>}>
        <RecoveryCode code={newCode} business="" saved={saved} onSaved={setSaved} />
      </Dialog>
    );
  return (
    <Dialog
      open
      onClose={onClose}
      title={mode === 'set' ? t('account.set_pin') : mode === 'change' ? t('account.change_pin') : t('account.recover_pin')}
      width={420}
      footer={
        <>
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" busy={busy} disabled={!ok} onClick={() => void save()}>
            {t('ui.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {mode === 'set' && (
          <Field label={t('auth.password')}>
            <Input type="password" value={secret} onChange={(e) => setSecret(e.target.value)} autoComplete="current-password" autoFocus aria-label={t('auth.password')} />
          </Field>
        )}
        {mode === 'recover' && (
          <Field label={t('recovery.code')}>
            <Input value={secret} onChange={(e) => setSecret(e.target.value.toUpperCase())} className="ro-mono tracking-[0.06em]" autoFocus aria-label={t('recovery.code')} />
          </Field>
        )}
        {mode === 'change' && (
          <Field label={t('account.current_pin')}>
            <PinBoxes value={current} onChange={setCurrent} label={t('account.current_pin')} autoFocus align="start" />
          </Field>
        )}
        <Field label={t('account.new_pin')} error={weak ? t('setup.pin_weak') : null}>
          <PinBoxes value={pin} onChange={setPin} label={t('account.new_pin')} invalid={weak} align="start" />
        </Field>
        <Field label={t('setup.pin_again')} error={pin2.length === 6 && pin2 !== pin ? t('setup.pin_mismatch') : null}>
          <PinBoxes value={pin2} onChange={setPin2} label={t('setup.pin_again')} invalid={pin2.length === 6 && pin2 !== pin} align="start" />
        </Field>
        {error !== null && <Notice tone="bad">{error}</Notice>}
      </div>
    </Dialog>
  );
}

/** The member's own language ('' follows the outlet's), saved at once. */
function LanguageRow({ value }: { value: string }): React.JSX.Element {
  const { outlet } = useOutlet();
  const outletLang = languageOf(outlet.language !== undefined && outlet.language !== '' ? outlet.language : outlet.locale);
  const save = async (v: string): Promise<void> => {
    try {
      await op('auth.update-profile', { prefs: { language: v } });
      await refreshShell();
    } catch {
      /* the toast says why */
    }
  };
  return (
    <Row label={t('account.language')}>
      <LanguageSelect value={value} onChange={(v) => void save(v)} label={t('account.language')} auto={t('account.language_auto', { name: languageName(outletLang) })} className="w-[220px] max-w-full" />
    </Row>
  );
}

export function AccountSection(): React.JSX.Element {
  const who = useWho();
  const member = who.member;
  const owner = member?.owner === true || member?.role?.code === 'owner';
  const status = useOp<PinStatus>('pin.status', {}, ['members'], { name: 'account.pin' });
  const [pw, setPw] = useState(false);
  const [pinMode, setPinMode] = useState<PinMode | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const s = status.data;
  const newRecovery = async (): Promise<void> => {
    try {
      const r = await op<{ recovery_code: string }>('pin.recovery-new', {}, { pin: { title: t('account.new_code') } });
      setSaved(false);
      setCode(r.recovery_code);
    } catch {
      /* the toast says why */
    }
  };
  return (
    <div className="flex flex-col gap-3">
      <Panel index="01" label={t('account.signin')} bodyClass="flex flex-col divide-y divide-[var(--ro-hair)]">
        <Row label={t('auth.email')}>
          <span className="ro-mono ro-wrap text-[13px] text-[var(--ro-ink-2)]">{member?.email ?? ''}</span>
        </Row>
        <Row label={t('auth.password')}>
          <Button size="sm" onClick={() => setPw(true)}>
            {t('account.change_password')}
          </Button>
        </Row>
        <LanguageRow value={member?.language ?? ''} />
        <Row label={t('account.sign_out')}>
          <Button size="sm" icon={LogOut} onClick={() => void signOut()}>
            {t('account.sign_out')}
          </Button>
        </Row>
      </Panel>
      <Panel index="02" label={t('account.pin_title')} aside={s?.has_pin === true ? <Tag tone="good">{t('account.pin_on')}</Tag> : s !== null ? <Tag tone="warn">{t('account.pin_off')}</Tag> : undefined} bodyClass="flex flex-col divide-y divide-[var(--ro-hair)]">
        <Row label={t('account.pin_title')} help={t('account.pin_help')}>
          {s?.has_pin === true && s.set_at !== '' && <span className="ro-label">{ago(s.set_at)}</span>}
          {s?.has_pin === true ? (
            <Button size="sm" icon={KeyRound} onClick={() => setPinMode('change')}>
              {t('account.change_pin')}
            </Button>
          ) : (
            <Button size="sm" variant="primary" icon={KeyRound} onClick={() => setPinMode('set')}>
              {t('account.set_pin')}
            </Button>
          )}
        </Row>
        {s?.locked === true && <Notice tone="warn">{t('account.pin_locked', { when: ago(s.locked_until) })}</Notice>}
        {owner && (
          <>
            <Row label={t('account.forgot_pin')}>
              <Button size="sm" onClick={() => setPinMode('recover')}>
                {t('account.use_code')}
              </Button>
            </Row>
            <Row label={t('recovery.code')}>
              <Button size="sm" icon={ShieldCheck} onClick={() => void newRecovery()}>
                {t('account.new_code')}
              </Button>
            </Row>
          </>
        )}
      </Panel>
      {pw && <PasswordDialog onClose={() => setPw(false)} />}
      {pinMode !== null && <PinForm mode={pinMode} onClose={() => setPinMode(null)} />}
      {code !== null && (
        <Dialog open onClose={() => saved && setCode(null)} title={t('recovery.new_title')} width={480} footer={<Button variant="primary" icon={Check} disabled={!saved} onClick={() => setCode(null)}>{t('ui.done')}</Button>}>
          <RecoveryCode code={code} business="" saved={saved} onSaved={setSaved} />
        </Dialog>
      )}
    </div>
  );
}
