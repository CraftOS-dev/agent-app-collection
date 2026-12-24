/**
 * The screens before the app, once the business is set up:
 *   '#/'        the first screen: "Sign in" or "Use as a device" (two big choices)
 *   '#/signin'  email and password; an owner's way back in with the recovery code
 *   '#/signup'  a new member account (joins at once on the restaurant's own
 *               computer; a shared-link sign-up may wait for an admin, and the
 *               waiting screen names the admins)
 *   '#/invite'  accept an invite (the link carries the email and the code)
 *   '#/pair'    use this browser as a device (pages/pair)
 * They have no routes inside the shell; the signed-in member's password and
 * approval PIN live in Settings, Your account (Account.tsx).
 */
import { useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Clock, KeyRound, LogIn, MonitorSmartphone, UserPlus } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { Button, Field, Input, LinkButton, Notice, PersonChip } from '../../components/ui.tsx';
import { errMessage, op, toOpError } from '../../lib/api.ts';
import { signedIn } from '../../lib/auth.tsx';
import type { RouteDef } from '../../lib/contract.ts';
import { t } from '../../lib/i18n.ts';
import { navigate, useRoute } from '../../lib/router.ts';
import { RecoveryCode } from './RecoveryCode.tsx';
import { Welcome, WelcomeTitle } from './Welcome.tsx';

export const routes: RouteDef[] = [];

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function BackLink({ to = '/' }: { to?: string | undefined }): React.JSX.Element {
  return (
    <button type="button" onClick={() => navigate(to)} className="ro-focus ro-tap -ms-1 mb-3 inline-flex h-7 items-center gap-1 rounded-[var(--ro-radius-sm)] px-1 text-[12px] font-medium text-[var(--ro-ink-2)] hover:bg-[var(--ro-hover)] hover:text-[var(--ro-ink)]">
      <ArrowLeft size={13} aria-hidden className="rtl:-scale-x-100" />
      {t('ui.back')}
    </button>
  );
}

/** One of the two big ways in. */
function Way({ icon: Icon, label, onClick, strong }: { icon: typeof LogIn; label: string; onClick: () => void; strong?: boolean | undefined }): React.JSX.Element {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'ro-focus ro-tap group flex min-h-[132px] flex-col items-start justify-between gap-6 rounded-[var(--ro-radius)] border p-4 text-start transition-colors',
        strong === true ? 'border-[var(--ro-ink)] bg-[var(--ro-ink)] text-[var(--ro-on-ink)] hover:brightness-[1.25] dark:hover:brightness-[0.88]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)] text-[var(--ro-ink)] hover:border-[var(--ro-line-2)] hover:bg-[var(--ro-hover)]',
      )}
    >
      <Icon size={22} strokeWidth={1.7} aria-hidden />
      <span className="flex w-full items-center justify-between gap-2 text-[15px] font-semibold">
        {label}
        <ArrowRight size={16} aria-hidden className="shrink-0 opacity-70 transition-transform duration-150 group-hover:translate-x-0.5 rtl:-scale-x-100 rtl:group-hover:-translate-x-0.5" />
      </span>
    </button>
  );
}

function Choose({ notice, business }: { notice: string; business: string }): React.JSX.Element {
  return (
    <Welcome>
      <div className="flex flex-col gap-5">
        <WelcomeTitle>{business !== '' ? business : t('app.name')}</WelcomeTitle>
        {notice !== '' && <Notice tone="warn">{t(`welcome.notice.${notice}`)}</Notice>}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Way icon={LogIn} label={t('welcome.sign_in')} onClick={() => navigate('/signin')} strong />
          <Way icon={MonitorSmartphone} label={t('welcome.device')} onClick={() => navigate('/pair')} />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--ro-hair)] pt-4">
          <LinkButton onClick={() => navigate('/signup')}>{t('welcome.create')}</LinkButton>
          <LinkButton onClick={() => navigate('/invite')}>{t('welcome.have_invite')}</LinkButton>
        </div>
      </div>
    </Welcome>
  );
}

function SignIn(): React.JSX.Element {
  const [mode, setMode] = useState<'password' | 'recover'>('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fresh, setFresh] = useState<{ token: string; code: string } | null>(null);
  const [saved, setSaved] = useState(false);
  const [waiting, setWaiting] = useState<string[] | null>(null);

  const submit = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      if (mode === 'password') {
        const r = await op<{ token: string }>('auth.login', { email: email.trim(), password }, { quiet: true });
        navigate('/home');
        await signedIn(r.token);
      } else {
        const r = await op<{ token: string; recovery_code: string }>('auth.recover', { email: email.trim(), recovery_code: code.trim(), password }, { quiet: true });
        setFresh({ token: r.token, code: r.recovery_code });
      }
    } catch (e) {
      const err = toOpError(e);
      if (err.code === 'waiting_approval') setWaiting(Array.isArray(err.data['admins']) ? (err.data['admins'] as string[]) : []);
      else setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (waiting !== null) return <Waiting admins={waiting} />;
  if (fresh !== null)
    return (
      <Welcome>
        <div className="flex flex-col gap-4">
          <WelcomeTitle>{t('recovery.new_title')}</WelcomeTitle>
          <RecoveryCode code={fresh.code} business="" saved={saved} onSaved={setSaved} />
          <div className="flex justify-end">
            <Button
              variant="primary"
              iconRight={ArrowRight}
              disabled={!saved}
              onClick={() => {
                navigate('/home');
                void signedIn(fresh.token);
              }}
            >
              {t('setup.open_app')}
            </Button>
          </div>
        </div>
      </Welcome>
    );

  const ready = email.trim() !== '' && password !== '' && (mode === 'password' || (code.trim() !== '' && password.length >= 8));
  return (
    <Welcome>
      <BackLink />
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready && !busy) void submit();
        }}
      >
        <WelcomeTitle>{mode === 'password' ? t('signin.title') : t('signin.recover_title')}</WelcomeTitle>
        <Field label={t('auth.email')}>
          <Input value={email} onChange={(e) => setEmail(e.target.value)} type="email" autoComplete="email" autoFocus aria-label={t('auth.email')} />
        </Field>
        {mode === 'recover' && (
          <Field label={t('recovery.code')}>
            <Input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} autoComplete="off" className="ro-mono tracking-[0.06em]" aria-label={t('recovery.code')} />
          </Field>
        )}
        <Field label={mode === 'password' ? t('auth.password') : t('auth.new_password')} unit={mode === 'recover' ? t('auth.password_min') : undefined}>
          <Input value={password} onChange={(e) => setPassword(e.target.value)} type="password" autoComplete={mode === 'password' ? 'current-password' : 'new-password'} aria-label={t('auth.password')} />
        </Field>
        {error !== null && <Notice tone="bad">{error}</Notice>}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <LinkButton
            onClick={() => {
              setMode(mode === 'password' ? 'recover' : 'password');
              setError(null);
            }}
          >
            {mode === 'password' ? t('signin.forgot') : t('signin.back_to_password')}
          </LinkButton>
          <Button type="submit" variant="primary" icon={mode === 'password' ? LogIn : KeyRound} busy={busy} disabled={!ready}>
            {mode === 'password' ? t('signin.submit') : t('signin.recover_submit')}
          </Button>
        </div>
      </form>
    </Welcome>
  );
}

function Waiting({ admins }: { admins: string[] }): React.JSX.Element {
  return (
    <Welcome>
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-2">
          <Clock size={16} aria-hidden className="text-[var(--ro-warn)]" />
          <WelcomeTitle>{t('signup.waiting')}</WelcomeTitle>
        </div>
        {admins.length > 0 && (
          <div>
            <div className="ro-label mb-2">{t('signup.admins')}</div>
            <ul className="flex flex-col gap-2">
              {admins.map((a) => (
                <li key={a}>
                  <PersonChip name={a} size={26} />
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="flex justify-end">
          <Button icon={LogIn} onClick={() => navigate('/signin')}>
            {t('welcome.sign_in')}
          </Button>
        </div>
      </div>
    </Welcome>
  );
}

function SignUp(): React.JSX.Element {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [waiting, setWaiting] = useState<string[] | null>(null);
  const ok = name.trim() !== '' && EMAIL.test(email.trim()) && password.length >= 8;
  const submit = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const r = await op<{ token?: string; status: 'active' | 'waiting'; admins?: string[] }>('auth.signup', { name: name.trim(), email: email.trim(), password }, { quiet: true });
      if (r.status === 'active' && r.token !== undefined) {
        navigate('/home');
        await signedIn(r.token);
      } else setWaiting(r.admins ?? []);
    } catch (e) {
      setError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };
  if (waiting !== null) return <Waiting admins={waiting} />;
  return (
    <Welcome>
      <BackLink />
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (ok && !busy) void submit();
        }}
      >
        <WelcomeTitle>{t('signup.title')}</WelcomeTitle>
        <Field label={t('auth.name')}>
          <Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" autoFocus aria-label={t('auth.name')} />
        </Field>
        <Field label={t('auth.email')} error={email !== '' && !EMAIL.test(email.trim()) ? t('auth.email_bad') : null}>
          <Input value={email} onChange={(e) => setEmail(e.target.value)} type="email" autoComplete="email" aria-label={t('auth.email')} />
        </Field>
        <Field label={t('auth.password')} unit={t('auth.password_min')} error={password !== '' && password.length < 8 ? t('auth.password_short') : null}>
          <Input value={password} onChange={(e) => setPassword(e.target.value)} type="password" autoComplete="new-password" aria-label={t('auth.password')} />
        </Field>
        {error !== null && <Notice tone="bad">{error}</Notice>}
        <div className="flex justify-end pt-1">
          <Button type="submit" variant="primary" icon={UserPlus} busy={busy} disabled={!ok}>
            {t('signup.submit')}
          </Button>
        </div>
      </form>
    </Welcome>
  );
}

/** Accept an invite: '#/invite?email=...&code=...' prefills both. */
function Invite(): React.JSX.Element {
  const { query } = useRoute();
  const [email, setEmail] = useState(query.get('email') ?? '');
  const [code, setCode] = useState((query.get('code') ?? '').toUpperCase());
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready = email.trim() !== '' && code.trim() !== '' && password.length >= 8;
  const submit = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const r = await op<{ token: string }>('auth.accept-invite', { email: email.trim(), code: code.trim(), password, name: name.trim() === '' ? undefined : name.trim() }, { quiet: true });
      navigate('/home');
      await signedIn(r.token);
    } catch (e) {
      setError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Welcome>
      <BackLink />
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready && !busy) void submit();
        }}
      >
        <WelcomeTitle>{t('invite.title')}</WelcomeTitle>
        <Field label={t('auth.email')}>
          <Input value={email} onChange={(e) => setEmail(e.target.value)} type="email" autoComplete="email" autoFocus={email === ''} aria-label={t('auth.email')} />
        </Field>
        <Field label={t('invite.code')}>
          <Input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} autoComplete="one-time-code" className="ro-mono tracking-[0.06em]" aria-label={t('invite.code')} />
        </Field>
        <Field label={t('auth.name')} optional>
          <Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" aria-label={t('auth.name')} />
        </Field>
        <Field label={t('auth.new_password')} unit={t('auth.password_min')} error={password !== '' && password.length < 8 ? t('auth.password_short') : null}>
          <Input value={password} onChange={(e) => setPassword(e.target.value)} type="password" autoComplete="new-password" aria-label={t('auth.new_password')} />
        </Field>
        {error !== null && <Notice tone="bad">{error}</Notice>}
        <div className="flex justify-end pt-1">
          <Button type="submit" variant="primary" icon={Check} busy={busy} disabled={!ready}>
            {t('invite.submit')}
          </Button>
        </div>
      </form>
    </Welcome>
  );
}

/** Before sign-in: the route picks the screen. */
export function WelcomePage({ notice, business }: { notice: string; business: string }): React.JSX.Element {
  const { segments } = useRoute();
  const at = segments[0] ?? '';
  if (at === 'signin') return <SignIn />;
  if (at === 'signup') return <SignUp />;
  if (at === 'invite') return <Invite />;
  return <Choose notice={notice} business={business} />;
}
