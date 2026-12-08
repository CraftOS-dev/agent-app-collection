/**
 * Settings, Sign-in and members: who may sign in to the back office (owners,
 * managers), with their role, outlets and approval PIN; invites with a code
 * and a link; sign-ups waiting for an admin; and the sign-up rule (anyone
 * joins at once, the default, or shared-link sign-ups wait for an admin;
 * sign-ups on the restaurant's own computer always join at once).
 */
import { useMemo, useState } from 'react';
import { Ban, Check, Copy, Link2, Mail, MoreHorizontal, Plus, RotateCcw, Trash2, UserCheck, Users } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { Button, DataTable, Dialog, Empty, Field, Input, LoadError, Loading, Menu, MenuItem, MenuLabel, MenuSep, Notice, Panel, Picker, Row, Segmented, StatusDot, confirmAsk } from '../../components/ui.tsx';
import type { Column } from '../../components/ui.tsx';
import { copyText, errMessage, op } from '../../lib/api.ts';
import { can, refreshShell, useShell, useWho } from '../../lib/auth.tsx';
import { ago } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { changed, useOp } from '../../lib/live.ts';
import { toast } from '../../lib/toast.ts';
import type { Settings } from './common.tsx';
import type { Role } from './Staff.tsx';

export interface Member {
  id: string;
  name: string;
  email: string;
  status: 'invited' | 'active' | 'disabled' | 'waiting';
  role: { id?: string | undefined; code: string; name: string } | null;
  outlets: string[];
  has_pin: boolean;
  last_seen: string;
  created: string;
}

const READS = ['members', 'roles', 'settings'];

function inviteLink(email: string, code: string): string {
  const base = window.location.href.split('#')[0] ?? '';
  return `${base}#/invite?email=${encodeURIComponent(email)}&code=${encodeURIComponent(code)}`;
}

function CodeShown({ email, code, onClose }: { email: string; code: string; onClose: () => void }): React.JSX.Element {
  const link = inviteLink(email, code);
  return (
    <Dialog open onClose={onClose} title={t('members.code_title', { email })} width={480} footer={<Button variant="primary" icon={Check} onClick={onClose}>{t('ui.done')}</Button>}>
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-2 rounded-[var(--ro-radius-sm)] border border-[var(--ro-line)] bg-[var(--ro-sunk)] p-3">
          <code className="ro-mono min-w-0 flex-1 select-all text-[15px] tracking-[0.08em]">{code}</code>
          <Button size="sm" icon={Copy} onClick={() => void copyText(code).then((ok) => ok && toast.success(t('ui.copied')))}>
            {t('ui.copy')}
          </Button>
        </div>
        <Button icon={Link2} onClick={() => void copyText(link).then((ok) => ok && toast.success(t('members.link_copied')))}>
          {t('members.copy_link')}
        </Button>
      </div>
    </Dialog>
  );
}

function InviteDialog({ roles, onClose, onCode }: { roles: Role[]; onClose: () => void; onCode: (email: string, code: string) => void }): React.JSX.Element {
  const who = useWho();
  const shell = useShell();
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState(roles.find((r) => r.code === 'manager')?.code ?? roles[0]?.code ?? '');
  const [outlets, setOutlets] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const owner = (who.member?.owner === true || who.member?.role?.code === 'owner');
  const ok = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) && name.trim() !== '' && role !== '';
  const save = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const r = await op<{ code: string }>('members.invite', { email: email.trim(), name: name.trim(), role, outlets: outlets.length > 0 ? outlets : undefined }, { quiet: true });
      changed(...READS);
      onClose();
      onCode(email.trim(), r.code);
    } catch (e) {
      if ((e as { code?: string }).code !== 'aborted') setError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('members.invite')}
      width={520}
      footer={
        <>
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" icon={Mail} busy={busy} disabled={!ok} onClick={() => void save()}>
            {t('members.invite')}
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label={t('auth.email')}>
          <Input value={email} onChange={(e) => setEmail(e.target.value)} type="email" autoFocus aria-label={t('auth.email')} />
        </Field>
        <Field label={t('auth.name')}>
          <Input value={name} onChange={(e) => setName(e.target.value)} aria-label={t('auth.name')} />
        </Field>
        <Field label={t('members.role')}>
          <Picker value={role} onChange={setRole} items={roles.filter((r) => r.code !== 'owner' || owner).map((r) => ({ value: r.code, label: r.name }))} label={t('members.role')} />
        </Field>
        {shell.outlets.length > 1 && (
          <Field label={t('staff.outlets')} className="sm:col-span-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {shell.outlets.map((o) => {
                const on = outlets.includes(o.id);
                return (
                  <button key={o.id} type="button" aria-pressed={on} onClick={() => setOutlets(on ? outlets.filter((x) => x !== o.id) : [...outlets, o.id])} className={cn('ro-focus ro-tap h-7 rounded-[var(--ro-radius-sm)] border px-2.5 text-[13px] transition-colors', on ? 'border-[var(--ro-ink)] bg-[var(--ro-ink)] text-[var(--ro-on-ink)]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)] hover:bg-[var(--ro-hover)]')}>
                    {o.name}
                  </button>
                );
              })}
              {outlets.length === 0 && <span className="text-[12px] text-[var(--ro-muted)]">{t('staff.all_outlets')}</span>}
            </div>
          </Field>
        )}
      </div>
      {error !== null && (
        <Notice tone="bad" className="mt-3">
          {error}
        </Notice>
      )}
    </Dialog>
  );
}

function MemberActions({ m, roles, onCode }: { m: Member; roles: Role[]; onCode: (email: string, code: string) => void }): React.JSX.Element {
  const who = useWho();
  const me = who.member?.id ?? '';
  const owner = (who.member?.owner === true || who.member?.role?.code === 'owner');
  const run = async (name: 'members.disable' | 'members.enable' | 'members.delete' | 'pin.reset', title: string, ask?: string): Promise<void> => {
    if (ask !== undefined && !(await confirmAsk(ask, title))) return;
    try {
      await op(name, { member: m.id }, { pin: { title } });
      changed(...READS);
    } catch {
      /* the toast says why */
    }
  };
  const setRole = async (code: string): Promise<void> => {
    try {
      await op('members.update', { member: m.id, role: code }, { pin: { title: t('members.change_role') } });
      changed(...READS);
      if (m.id === me) void refreshShell();
    } catch {
      /* the toast says why */
    }
  };
  const reset = async (): Promise<void> => {
    try {
      const r = await op<{ code: string }>('members.reset', { member: m.id }, { pin: { title: t('members.new_code') } });
      changed(...READS);
      onCode(m.email, r.code);
    } catch {
      /* the toast says why */
    }
  };
  return (
    <Menu icon={MoreHorizontal} label={t('ui.more')}>
      {(close) => (
        <>
          <MenuLabel>{t('members.role')}</MenuLabel>
          {roles
            .filter((r) => r.code !== 'owner' || owner)
            .map((r) => (
              <MenuItem key={r.id} selected={m.role?.code === r.code} onClick={() => (close(), void setRole(r.code))}>
                {r.name}
              </MenuItem>
            ))}
          <MenuSep />
          {m.status !== 'disabled' && m.status !== 'waiting' && (
            <MenuItem icon={RotateCcw} onClick={() => (close(), void reset())}>
              {m.status === 'invited' ? t('members.new_code') : t('members.reset_password')}
            </MenuItem>
          )}
          {m.has_pin && m.id !== me && (
            <MenuItem icon={RotateCcw} onClick={() => (close(), void run('pin.reset', t('members.clear_pin'), t('members.clear_pin_q', { name: m.name })))}>
              {t('members.clear_pin')}
            </MenuItem>
          )}
          {m.id !== me &&
            (m.status === 'disabled' ? (
              <MenuItem icon={UserCheck} onClick={() => (close(), void run('members.enable', t('members.enable')))}>
                {t('members.enable')}
              </MenuItem>
            ) : (
              <MenuItem icon={Ban} danger onClick={() => (close(), void run('members.disable', t('members.disable'), t('members.disable_q', { name: m.name })))}>
                {t('members.disable')}
              </MenuItem>
            ))}
          {m.id !== me && (m.status === 'invited' || m.status === 'waiting') && (
            <MenuItem icon={Trash2} danger onClick={() => (close(), void run('members.delete', t('members.delete'), t('members.delete_q', { name: m.name })))}>
              {t('members.delete')}
            </MenuItem>
          )}
        </>
      )}
    </Menu>
  );
}

export function MembersSection(): React.JSX.Element {
  const who = useWho();
  const shell = useShell();
  const me = who.member?.id ?? '';
  const edit = can(who, 'admin', 'edit');
  const full = can(who, 'admin', 'full');
  const live = useOp<{ members: Member[] }>('members.list', { limit: 500 }, READS, { name: 'settings.members' });
  const roles = useOp<Role[]>('roles.list', {}, READS, { name: 'settings.roles' });
  const settings = useOp<Settings>('settings.get', {}, ['settings'], { name: 'settings.get' });
  const [inviting, setInviting] = useState(false);
  const [shown, setShown] = useState<{ email: string; code: string } | null>(null);
  const roleList = roles.data ?? [];
  const outletName = useMemo(() => new Map(shell.outlets.map((o) => [o.id, o.name])), [shell.outlets]);
  const all = live.data?.members ?? null;
  const waiting = (all ?? []).filter((m) => m.status === 'waiting');
  const members = (all ?? []).filter((m) => m.status !== 'waiting');
  const approve = async (m: Member): Promise<void> => {
    try {
      await op('members.approve', { member: m.id });
      changed(...READS);
      toast.success(t('members.approved', { name: m.name }));
    } catch {
      /* the toast says why */
    }
  };
  const setSignup = (v: Settings['signup']): void => {
    void op('settings.update', { signup: v })
      .then(() => changed('settings'))
      .catch(() => undefined);
  };
  const columns: Column<Member>[] = useMemo(
    () => [
      {
        key: 'name',
        label: t('auth.name'),
        width: 'minmax(220px,2fr)',
        sort: (m) => m.name,
        phone: 'title',
        render: (m) => (
          <span className="flex min-w-0 flex-col leading-tight">
            <span className="ro-wrap text-[13px] font-medium">
              {m.name} {m.id === me && <span className="font-normal text-[var(--ro-muted)]">{t('members.you')}</span>}
            </span>
            <span className="truncate text-[12px] text-[var(--ro-muted)]">{m.email}</span>
          </span>
        ),
      },
      { key: 'role', label: t('members.role'), width: 'minmax(120px,1fr)', sort: (m) => m.role?.name ?? '', render: (m) => m.role?.name ?? '' },
      ...(shell.outlets.length > 1 ? [{ key: 'outlets', label: t('staff.outlets'), width: 'minmax(130px,1fr)', hideBelow: 'lg' as const, render: (m: Member) => (m.outlets.length === 0 ? t('staff.all_outlets') : m.outlets.map((o) => outletName.get(o) ?? o).join(', ')) }] : []),
      { key: 'pin', label: t('members.pin'), width: '80px', hideBelow: 'xl', render: (m) => (m.has_pin ? <StatusDot tone="good" label={t('members.pin_on')} /> : <StatusDot tone="faint" label={t('members.pin_off')} />) },
      { key: 'seen', label: t('members.last_seen'), width: '110px', hideBelow: 'xl', sort: (m) => m.last_seen, render: (m) => (m.last_seen !== '' ? ago(m.last_seen) : '') },
      { key: 'status', label: t('members.status'), width: '100px', phone: 'end', sort: (m) => m.status, render: (m) => <StatusDot tone={m.status === 'active' ? 'good' : m.status === 'invited' ? 'warn' : 'faint'} label={t(`members.status.${m.status}`)} /> },
      ...(edit ? [{ key: 'actions', label: '', width: '64px', align: 'right' as const, phone: 'hide' as const, render: (m: Member) => <span onClick={(e) => e.stopPropagation()}><MemberActions m={m} roles={roleList} onCode={(email, code) => setShown({ email, code })} /></span> }] : []),
    ],
    [me, edit, roleList, shell.outlets, outletName],
  );
  return (
    <div className="flex flex-col gap-3">
      {settings.data !== null && (
        <Panel index="01" label={t('members.signups')} bodyClass="flex flex-col">
          <Row label={t('members.signup_rule')} help={t('members.signup_help')}>
            <Segmented size="sm" value={settings.data.signup} onChange={(v) => full && setSignup(v)} label={t('members.signup_rule')} options={[{ value: 'open', label: t('members.signup.open') }, { value: 'approval_shared', label: t('members.signup.approval') }]} />
          </Row>
        </Panel>
      )}
      {waiting.length > 0 && (
        <Panel index="02" label={t('members.waiting')} aside={<span className="ro-label">{waiting.length}</span>} flush>
          <ul className="divide-y divide-[var(--ro-hair)] border-t border-[var(--ro-hair)]">
            {waiting.map((m) => (
              <li key={m.id} className="flex min-h-14 flex-wrap items-center gap-3 px-3.5 py-2">
                <span className="flex min-w-0 flex-1 flex-col leading-tight">
                  <span className="ro-wrap text-[13px] font-medium">{m.name}</span>
                  <span className="truncate text-[12px] text-[var(--ro-muted)]">{m.email}</span>
                </span>
                <span className="ro-label">{ago(m.created)}</span>
                {edit && (
                  <>
                    <Button size="sm" variant="ghost" icon={Trash2} onClick={() => void confirmAsk(t('members.delete_q', { name: m.name }), t('members.delete')).then((ok) => ok && void op('members.delete', { member: m.id }).then(() => changed(...READS)).catch(() => undefined))}>
                      {t('members.decline')}
                    </Button>
                    <Button size="sm" icon={Check} onClick={() => void approve(m)}>
                      {t('members.approve')}
                    </Button>
                  </>
                )}
              </li>
            ))}
          </ul>
        </Panel>
      )}
      <Panel
        index={waiting.length > 0 ? '03' : '02'}
        label={t('settings.members')}
        flush
        aside={
          edit ? (
            <Button size="sm" variant="primary" icon={Plus} onClick={() => setInviting(true)} disabled={roleList.length === 0}>
              {t('members.invite')}
            </Button>
          ) : undefined
        }
      >
        {all === null ? (
          live.error !== null ? <LoadError message={live.error} onRetry={live.reload} /> : <Loading />
        ) : (
          <DataTable columns={columns} rows={members} rowKey={(m) => m.id} label={t('settings.members')} empty={<Empty icon={Users} title={t('members.none')} />} />
        )}
      </Panel>
      {inviting && <InviteDialog roles={roleList} onClose={() => setInviting(false)} onCode={(email, code) => setShown({ email, code })} />}
      {shown !== null && <CodeShown email={shown.email} code={shown.code} onClose={() => setShown(null)} />}
    </div>
  );
}
