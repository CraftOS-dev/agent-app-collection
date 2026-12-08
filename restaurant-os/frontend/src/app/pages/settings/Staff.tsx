/**
 * Settings, Staff and roles.
 *   Staff: everyone who works the floor, the counter and the kitchen, with
 *     their role, outlets and PIN (a new PIN is shown once, never again);
 *     archive keeps their history.
 *   Roles: what each role may do in each module, which devices it may use and
 *     its limits at the point of action (discounts, comps, refunds, voids,
 *     cash, approving others).
 *   Reason codes: the reasons a manager picks when approving (per rule).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Archive, Check, IdCard, KeyRound, Plus, RotateCcw, ShieldCheck, Trash2 } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { Button, Checkbox, DataTable, DecimalInput, Dialog, Disclosure, Empty, Field, IconButton, Input, LoadError, Loading, MoneyInput, Notice, Panel, Picker, Segmented, StatusDot, Tabs, Tag, Toggle, confirmAsk } from '../../components/ui.tsx';
import type { Column } from '../../components/ui.tsx';
import { PhotoEdit, StaffAvatar } from '../../components/team/StaffPhoto.tsx';
import { errMessage, op } from '../../lib/api.ts';
import { can, useModules, useOutlet, useShell, useWho } from '../../lib/auth.tsx';
import { STAFF_COLOURS } from '../../lib/colours.ts';
import type { PageProps } from '../../lib/contract.ts';
import { has, t, tn } from '../../lib/i18n.ts';
import { changed, useOp } from '../../lib/live.ts';
import { setQuery } from '../../lib/router.ts';
import { toast } from '../../lib/toast.ts';
import { DEVICE_KINDS, MODULES } from '../../lib/types.ts';
import type { DeviceKind, Level, Module, RoleLimits } from '../../lib/types.ts';
import { deviceView, placeLabel } from '../../routes.tsx';

export interface Staff {
  id: string;
  name: string;
  display_name: string;
  role: { id?: string | undefined; code: string; name: string } | null;
  outlets: string[];
  phone: string;
  email: string;
  /** One of the 12 staff colours (1 to 12). */
  colour: number;
  /** The stored photo file name ('' or missing: initials). */
  photo?: string | undefined;
  active: boolean;
  pin_set?: boolean | undefined;
  pin_locked?: boolean | undefined;
}

export interface Role {
  id: string;
  code: string;
  name: string;
  levels: Partial<Record<Module, Level>>;
  devices: DeviceKind[];
  limits: RoleLimits;
  lands_on: string;
  system: boolean;
}

const READS = ['staff', 'roles'];

/** Show a new PIN once: big digits, then gone. */
function PinOnce({ name, pin, onClose }: { name: string; pin: string; onClose: () => void }): React.JSX.Element {
  return (
    <Dialog open onClose={onClose} title={t('staff.pin_for', { name })} width={400} footer={<Button variant="primary" icon={Check} onClick={onClose}>{t('ui.done')}</Button>}>
      <div className="flex flex-col items-center gap-3 py-2">
        <div className="ro-mono ro-num select-all text-[40px] font-light tracking-[0.3em]" dir="ltr" aria-label={t('staff.pin')}>
          {pin}
        </div>
        <Tag tone="warn">{t('staff.pin_once')}</Tag>
      </div>
    </Dialog>
  );
}

function ColourPick({ value, onChange, name }: { value: number; onChange: (v: number) => void; name: string }): React.JSX.Element {
  return (
    <div role="radiogroup" aria-label={t('staff.colour')} className="flex flex-wrap gap-1.5">
      {STAFF_COLOURS.map((c, i) => (
        <button key={c.key} type="button" role="radio" aria-checked={value === i + 1} aria-label={c.key} title={c.key} onClick={() => onChange(i + 1)} className={cn('ro-focus ro-tap-sq flex size-8 items-center justify-center rounded-full transition-shadow', value === i + 1 ? 'shadow-[0_0_0_2px_var(--ro-page),0_0_0_4px_var(--ro-ink)]' : 'hover:shadow-[0_0_0_2px_var(--ro-page),0_0_0_4px_var(--ro-line-2)]')} style={{ background: c.hex }}>
          {value === i + 1 && <span className="ro-mono text-[10.5px] font-medium text-white">{name.trim() === '' ? '' : name.trim().charAt(0).toUpperCase()}</span>}
        </button>
      ))}
    </div>
  );
}

function OutletChips({ value, onChange, disabled }: { value: string[]; onChange: (v: string[]) => void; disabled?: boolean | undefined }): React.JSX.Element | null {
  const shell = useShell();
  if (shell.outlets.length < 2) return null;
  return (
    <Field label={t('staff.outlets')}>
      <div className="flex flex-wrap items-center gap-1.5">
        {shell.outlets.map((o) => {
          const on = value.includes(o.id);
          return (
            <button key={o.id} type="button" disabled={disabled} aria-pressed={on} onClick={() => onChange(on ? value.filter((x) => x !== o.id) : [...value, o.id])} className={cn('ro-focus ro-tap h-7 rounded-[var(--ro-radius-sm)] border px-2.5 text-[13px] transition-colors', on ? 'border-[var(--ro-ink)] bg-[var(--ro-ink)] text-[var(--ro-on-ink)]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)] hover:bg-[var(--ro-hover)]')}>
              {o.name}
            </button>
          );
        })}
        {value.length === 0 && <span className="text-[12px] text-[var(--ro-muted)]">{t('staff.all_outlets')}</span>}
      </div>
    </Field>
  );
}

function StaffDialog({ person, roles, onClose, onPin }: { person: Staff | null; roles: Role[]; onClose: () => void; onPin: (name: string, pin: string) => void }): React.JSX.Element {
  const who = useWho();
  const edit = can(who, 'admin', 'edit');
  const [name, setName] = useState(person?.name ?? '');
  const [display, setDisplay] = useState(person?.display_name ?? '');
  const [role, setRole] = useState(person?.role?.code ?? roles.find((r) => r.code === 'server')?.code ?? roles[0]?.code ?? '');
  const [outlets, setOutlets] = useState<string[]>(person?.outlets ?? []);
  const [colour, setColour] = useState(person?.colour ?? 1 + Math.floor(Math.random() * STAFF_COLOURS.length));
  const [phone, setPhone] = useState(person?.phone ?? '');
  const [email, setEmail] = useState(person?.email ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ok = name.trim() !== '' && role !== '';
  const save = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    const fields = { name: name.trim(), display_name: display.trim() === '' ? undefined : display.trim(), role, outlets, colour, phone: phone.trim(), email: email.trim() };
    try {
      if (person === null) {
        const r = await op<Staff & { pin_once?: string }>('staff.add', fields, { quiet: true });
        changed(...READS);
        onClose();
        if (r.pin_once !== undefined && r.pin_once !== '') onPin(r.display_name !== '' ? r.display_name : r.name, r.pin_once);
      } else {
        await op('staff.update', { staff: person.id, ...fields }, { quiet: true });
        changed(...READS);
        onClose();
        toast.success(t('ui.saved'));
      }
    } catch (e) {
      setError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const resetPin = async (): Promise<void> => {
    if (person === null) return;
    if (!(await confirmAsk(t('staff.reset_pin_q', { name: person.name }), t('staff.reset_pin'), 'primary'))) return;
    try {
      const r = await op<{ pin_once?: string }>('staff.set-pin', { staff: person.id });
      changed(...READS);
      onClose();
      if (r.pin_once !== undefined) onPin(person.display_name !== '' ? person.display_name : person.name, r.pin_once);
    } catch {
      /* the toast says why */
    }
  };
  const archive = async (): Promise<void> => {
    if (person === null) return;
    if (person.active && !(await confirmAsk(t('staff.archive_q', { name: person.name }), t('staff.archive')))) return;
    try {
      await op(person.active ? 'staff.archive' : 'staff.restore', { staff: person.id });
      changed(...READS);
      onClose();
    } catch {
      /* the toast says why */
    }
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={person === null ? t('staff.add') : person.name}
      width={540}
      footer={
        edit ? (
          <>
            {person !== null && (
              <span className="me-auto flex flex-wrap gap-2">
                <Button icon={KeyRound} onClick={() => void resetPin()} disabled={!person.active}>
                  {t('staff.reset_pin')}
                </Button>
                <Button icon={person.active ? Archive : RotateCcw} variant={person.active ? 'danger' : 'default'} onClick={() => void archive()}>
                  {person.active ? t('staff.archive') : t('staff.restore')}
                </Button>
              </span>
            )}
            <Button onClick={onClose}>{t('ui.cancel')}</Button>
            <Button variant="primary" icon={person === null ? Plus : Check} busy={busy} disabled={!ok} onClick={() => void save()}>
              {person === null ? t('staff.add') : t('ui.save')}
            </Button>
          </>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-4">
        {person !== null && <PhotoEdit staff={person} />}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label={t('staff.name')}>
            <Input value={name} disabled={!edit} onChange={(e) => setName(e.target.value)} autoFocus={person === null} aria-label={t('staff.name')} />
          </Field>
          <Field label={t('staff.display_name')} help={t('staff.display_name_help')}>
            <Input value={display} disabled={!edit} onChange={(e) => setDisplay(e.target.value)} placeholder={name.trim().split(/\s+/)[0] ?? ''} aria-label={t('staff.display_name')} />
          </Field>
          <Field label={t('staff.role')}>
            <Picker value={role} onChange={setRole} disabled={!edit} items={roles.map((r) => ({ value: r.code, label: r.name }))} label={t('staff.role')} />
          </Field>
        </div>
        <OutletChips value={outlets} onChange={setOutlets} disabled={!edit} />
        <Field label={t('staff.colour')}>
          <ColourPick value={colour} onChange={(v) => edit && setColour(v)} name={display !== '' ? display : name} />
        </Field>
        <Disclosure className="border-t border-[var(--ro-hair)] pt-2">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label={t('staff.phone')} optional>
              <Input value={phone} disabled={!edit} onChange={(e) => setPhone(e.target.value)} inputMode="tel" aria-label={t('staff.phone')} />
            </Field>
            <Field label={t('staff.email')} optional>
              <Input value={email} disabled={!edit} onChange={(e) => setEmail(e.target.value)} type="email" aria-label={t('staff.email')} />
            </Field>
          </div>
        </Disclosure>
        {error !== null && <Notice tone="bad">{error}</Notice>}
      </div>
    </Dialog>
  );
}

/** The staff list; openId (from a link to '#/settings/staff/<id>') opens that person once the list is in. */
function StaffTab({ openId }: { openId: string }): React.JSX.Element {
  const who = useWho();
  const shell = useShell();
  const edit = can(who, 'admin', 'edit');
  const [show, setShow] = useState<'active' | 'archived'>('active');
  const live = useOp<Staff[]>('staff.list', { active: show === 'active' }, READS, { name: 'settings.staff', keep: true });
  const roles = useOp<Role[]>('roles.list', {}, READS, { name: 'settings.roles' });
  const [open, setOpen] = useState<Staff | 'new' | null>(null);
  const [pinShown, setPinShown] = useState<{ name: string; pin: string } | null>(null);
  const opened = useRef('');
  useEffect(() => {
    if (openId === '' || opened.current === openId || live.data === null) return;
    const s = live.data.find((x) => x.id === openId);
    if (s !== undefined) {
      opened.current = openId;
      setOpen(s);
    }
  }, [openId, live.data]);
  const outletName = useMemo(() => new Map(shell.outlets.map((o) => [o.id, o.name])), [shell.outlets]);
  const columns: Column<Staff>[] = useMemo(
    () => [
      {
        key: 'name',
        label: t('staff.name'),
        width: 'minmax(200px,2fr)',
        phone: 'title',
        sort: (s) => s.name,
        render: (s) => (
          <span className="flex min-w-0 items-center gap-2.5">
            <StaffAvatar id={s.id} name={s.display_name !== '' ? s.display_name : s.name} colour={s.colour} photo={s.photo} size={26} />
            <span className="ro-wrap min-w-0 font-medium">{s.name}</span>
          </span>
        ),
      },
      { key: 'role', label: t('staff.role'), width: 'minmax(120px,1fr)', sort: (s) => s.role?.name ?? '', render: (s) => s.role?.name ?? '' },
      ...(shell.outlets.length > 1 ? [{ key: 'outlets', label: t('staff.outlets'), width: 'minmax(140px,1fr)', hideBelow: 'lg' as const, render: (s: Staff) => (s.outlets.length === 0 ? t('staff.all_outlets') : s.outlets.map((o) => outletName.get(o) ?? o).join(', ')) }] : []),
      { key: 'pin', label: t('staff.pin'), width: '96px', phone: 'end', render: (s) => (s.pin_locked === true ? <StatusDot tone="bad" label={t('staff.pin_locked')} /> : s.pin_set === false ? <StatusDot tone="warn" label={t('staff.pin_none')} /> : <StatusDot tone="good" label={t('staff.pin_set')} />) },
    ],
    [shell.outlets, outletName],
  );
  const roleList = roles.data ?? [];
  return (
    <>
      <Panel
        index="01"
        label={t('settings.staff_list')}
        flush
        aside={
          <>
            <Segmented size="sm" value={show} onChange={setShow} label={t('staff.show')} options={[{ value: 'active', label: t('staff.active') }, { value: 'archived', label: t('staff.archived') }]} />
            {edit && (
              <Button size="sm" variant="primary" icon={Plus} onClick={() => setOpen('new')} disabled={roleList.length === 0}>
                {t('staff.add')}
              </Button>
            )}
          </>
        }
      >
        {live.data === null ? (
          live.error !== null ? <LoadError message={live.error} onRetry={live.reload} /> : <Loading />
        ) : (
          <DataTable columns={columns} rows={live.data} rowKey={(s) => s.id} onRowClick={(s) => setOpen(s)} label={t('settings.staff_list')} empty={<Empty icon={IdCard} title={show === 'active' ? t('staff.none') : t('staff.none_archived')} action={edit && show === 'active' ? <Button icon={Plus} onClick={() => setOpen('new')}>{t('staff.add')}</Button> : undefined} />} />
        )}
      </Panel>
      {open !== null && <StaffDialog person={open === 'new' ? null : open} roles={roleList} onClose={() => setOpen(null)} onPin={(name, pin) => setPinShown({ name, pin })} />}
      {pinShown !== null && <PinOnce name={pinShown.name} pin={pinShown.pin} onClose={() => setPinShown(null)} />}
    </>
  );
}

/* ------------------------------------------------------------------ roles */

const LEVELS: Level[] = ['none', 'view', 'edit', 'full'];

function RoleDialog({ role, onClose }: { role: Role | null; onClose: () => void }): React.JSX.Element {
  const who = useWho();
  const shipped = useModules();
  const { outlet } = useOutlet();
  const full = can(who, 'admin', 'full') && role?.code !== 'owner';
  const [name, setName] = useState(role?.name ?? '');
  const [levels, setLevels] = useState<Partial<Record<Module, Level>>>(role?.levels ?? {});
  const [devices, setDevices] = useState<DeviceKind[]>(role?.devices ?? []);
  const [limits, setLimits] = useState<RoleLimits>(role?.limits ?? {});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Only modules that ship (and administration) have levels worth setting; only kinds a shipped module serves.
  const modules = MODULES.filter((m) => m === 'admin' || shipped.has(m));
  const kinds = DEVICE_KINDS.filter((k) => deviceView(k, shipped) !== null);
  const sells = shipped.has('register');
  const save = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const fields = { name: name.trim(), levels, devices, limits };
      if (role === null) await op('roles.add', fields, { quiet: true });
      else await op('roles.update', { role: role.id, ...fields }, { quiet: true });
      changed(...READS);
      onClose();
      toast.success(t('ui.saved'));
    } catch (e) {
      setError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const remove = async (): Promise<void> => {
    if (role === null) return;
    if (!(await confirmAsk(t('roles.delete_q', { name: role.name }), t('roles.delete')))) return;
    try {
      await op('roles.delete', { role: role.id });
      changed(...READS);
      onClose();
    } catch {
      /* the toast says why */
    }
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={role === null ? t('roles.add') : role.name}
      width={620}
      footer={
        full ? (
          <>
            {role !== null && !role.system && (
              <Button variant="danger" icon={Trash2} onClick={() => void remove()} className="me-auto">
                {t('roles.delete')}
              </Button>
            )}
            <Button onClick={onClose}>{t('ui.cancel')}</Button>
            <Button variant="primary" busy={busy} disabled={name.trim() === ''} onClick={() => void save()}>
              {role === null ? t('roles.add') : t('ui.save')}
            </Button>
          </>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-5">
        <Field label={t('roles.name')}>
          <Input value={name} disabled={!full} onChange={(e) => setName(e.target.value)} autoFocus={role === null} aria-label={t('roles.name')} className="sm:max-w-[320px]" />
        </Field>
        <section className="flex flex-col gap-1">
          <div className="ro-label border-b border-[var(--ro-hair)] pb-1.5">{t('roles.levels')}</div>
          {modules.map((m) => (
            <div key={m} className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-[var(--ro-hair)] py-1.5 last:border-b-0">
              <span className="text-[13px]">{m === 'admin' ? t('roles.module.admin') : has(`roles.module.${m}`) ? t(`roles.module.${m}`) : placeLabel(m)}</span>
              <Segmented size="sm" value={levels[m] ?? 'none'} onChange={(v) => full && setLevels({ ...levels, [m]: v })} label={m} options={LEVELS.map((l) => ({ value: l, label: t(`level.${l}`) }))} />
            </div>
          ))}
        </section>
        {kinds.length > 0 && (
          <section className="flex flex-col gap-2">
            <div className="ro-label border-b border-[var(--ro-hair)] pb-1.5">{t('roles.devices')}</div>
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              {kinds.map((k) => (
                <Checkbox key={k} checked={devices.includes(k)} disabled={!full} onChange={(v) => setDevices(v ? [...devices, k] : devices.filter((x) => x !== k))} label={t(`kind.${k}`)} />
              ))}
            </div>
          </section>
        )}
        {sells && (
          <section className="flex flex-col gap-1">
            <div className="ro-label border-b border-[var(--ro-hair)] pb-1.5">{t('roles.limits')}</div>
            <div className="grid grid-cols-1 gap-3 py-2 sm:grid-cols-2">
              <Field label={t('roles.discount_max')} unit="%">
                <DecimalInput value={limits.discount_pct_max ?? null} disabled={!full} onChange={(v) => setLimits({ ...limits, discount_pct_max: v })} decimals={2} max={100} className="w-[96px]" label={t('roles.discount_max')} />
              </Field>
              <Field label={t('roles.comp_max')}>
                <MoneyInput value={limits.comp_minor_max ?? null} onChange={(v) => full && setLimits({ ...limits, comp_minor_max: v })} currency={outlet.currency} label={t('roles.comp_max')} className="sm:max-w-[200px]" />
              </Field>
            </div>
            {(['refund', 'void_after_fire', 'cash', 'drawer_x', 'approve'] as const).map((k) => (
              <div key={k} className="flex min-h-11 items-center justify-between gap-3 border-t border-[var(--ro-hair)] py-1.5">
                <span className="text-[13px]">{t(`roles.limit.${k}`)}</span>
                <Toggle checked={limits[k] === true} disabled={!full} onChange={(v) => setLimits({ ...limits, [k]: v })} label={t(`roles.limit.${k}`)} />
              </div>
            ))}
          </section>
        )}
        {error !== null && <Notice tone="bad">{error}</Notice>}
      </div>
    </Dialog>
  );
}

function RolesTab(): React.JSX.Element {
  const who = useWho();
  const full = can(who, 'admin', 'full');
  const roles = useOp<Role[]>('roles.list', {}, READS, { name: 'settings.roles' });
  const [open, setOpen] = useState<Role | 'new' | null>(null);
  return (
    <>
      <Panel
        index="02"
        label={t('settings.roles')}
        flush
        aside={
          full ? (
            <Button size="sm" variant="primary" icon={Plus} onClick={() => setOpen('new')}>
              {t('roles.add')}
            </Button>
          ) : undefined
        }
      >
        {roles.data === null ? (
          roles.error !== null ? <LoadError message={roles.error} onRetry={roles.reload} /> : <Loading />
        ) : (
          <ul className="divide-y divide-[var(--ro-hair)] border-t border-[var(--ro-hair)]">
            {roles.data.map((r) => {
              const lv = Object.entries(r.levels).filter(([, l]) => l !== 'none').length;
              return (
                <li key={r.id}>
                  <button type="button" onClick={() => setOpen(r)} className="ro-focus ro-tap group flex min-h-12 w-full items-center gap-3 px-3.5 py-2 text-start transition-colors hover:bg-[var(--ro-hover)]">
                    <ShieldCheck size={15} aria-hidden className="shrink-0 text-[var(--ro-muted)]" />
                    <span className="ro-wrap min-w-0 flex-1 text-[13px] font-medium">{r.name}</span>
                    {r.system && <Tag tone="faint">{t('roles.built_in')}</Tag>}
                    {r.limits.approve === true && <Tag>{t('roles.approver')}</Tag>}
                    <span className="ro-label w-16 text-end">{r.code === 'owner' ? t('roles.all') : tn('roles.n_modules', lv)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
      {open !== null && <RoleDialog role={open === 'new' ? null : open} onClose={() => setOpen(null)} />}
    </>
  );
}

/* ---------------------------------------------------------- reason codes */

const RULES = ['void_fired', 'discount_over', 'comp_over', 'refund', 'cash_move', 'reopen_check', 'no_sale', 'price_override', 'deposit_waive'] as const;

interface Reason {
  rule: string;
  code: string;
  label: string;
}

function ReasonsDialog({ rule, reasons, onClose }: { rule: string; reasons: Reason[]; onClose: () => void }): React.JSX.Element {
  const [rows, setRows] = useState(reasons.map((r) => ({ code: r.code, label: r.label })));
  const [busy, setBusy] = useState(false);
  const ok = rows.every((r) => r.label.trim() !== '');
  const save = async (): Promise<void> => {
    setBusy(true);
    try {
      const list = rows.map((r, i) => ({ code: r.code !== '' ? r.code : r.label.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 32) || `reason_${i + 1}`, label: r.label.trim() }));
      await op('approve.reasons-save', { rule, reasons: list });
      changed('approve_reasons', 'settings');
      onClose();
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
      title={t(`approve.rule.${rule}`)}
      width={460}
      footer={
        <>
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" busy={busy} disabled={!ok} onClick={() => void save()}>
            {t('ui.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-2">
        {rows.map((r, i) => (
          <div key={i} className="flex items-center gap-2">
            <Input value={r.label} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} aria-label={t('reasons.label')} autoFocus={i === rows.length - 1 && r.label === ''} />
            <IconButton icon={Trash2} label={t('reasons.remove')} tone="danger" onClick={() => setRows(rows.filter((_, j) => j !== i))} />
          </div>
        ))}
        <div className="pt-1">
          <Button size="sm" icon={Plus} onClick={() => setRows([...rows, { code: '', label: '' }])}>
            {t('reasons.add')}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

function ReasonsTab(): React.JSX.Element {
  const who = useWho();
  const full = can(who, 'admin', 'full');
  const live = useOp<Reason[]>('approve.reasons', {}, ['approve_reasons', 'settings'], { name: 'settings.reasons' });
  const [open, setOpen] = useState<string | null>(null);
  const list = live.data ?? [];
  return (
    <>
      <Panel index="03" label={t('settings.reasons')} flush>
        {live.data === null ? (
          live.error !== null ? <LoadError message={live.error} onRetry={live.reload} /> : <Loading />
        ) : (
          <ul className="divide-y divide-[var(--ro-hair)] border-t border-[var(--ro-hair)]">
            {RULES.map((rule) => {
              const mine = list.filter((r) => r.rule === rule);
              return (
                <li key={rule}>
                  <button type="button" disabled={!full} onClick={() => setOpen(rule)} className="ro-focus ro-tap flex min-h-12 w-full flex-wrap items-center gap-x-3 gap-y-1.5 px-3.5 py-2 text-start transition-colors enabled:hover:bg-[var(--ro-hover)] disabled:cursor-default">
                    <span className="min-w-[180px] flex-1 text-[13px] font-medium">{t(`approve.rule.${rule}`)}</span>
                    <span className="flex flex-wrap gap-1">
                      {mine.length === 0 ? <span className="text-[12px] text-[var(--ro-muted)]">{t('ui.none')}</span> : mine.map((r) => <Tag key={r.code}>{r.label}</Tag>)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
      {open !== null && <ReasonsDialog rule={open} reasons={list.filter((r) => r.rule === open)} onClose={() => setOpen(null)} />}
    </>
  );
}

type StaffView = 'staff' | 'roles' | 'reasons';

export function StaffSection({ query, params }: PageProps): React.JSX.Element {
  const shipped = useModules();
  // Reason codes matter once a module asks for approvals at the point of action.
  const approvals = shipped.has('register') || shipped.has('bookings');
  const tabs: { value: StaffView; label: string }[] = [
    { value: 'staff', label: t('settings.staff_list') },
    { value: 'roles', label: t('settings.roles') },
    ...(approvals ? [{ value: 'reasons' as const, label: t('settings.reasons') }] : []),
  ];
  const view = tabs.find((x) => x.value === query.get('view'))?.value ?? 'staff';
  return (
    <div className="flex flex-col gap-3">
      <Tabs value={view} onChange={(v) => setQuery({ view: v === 'staff' ? undefined : v })} tabs={tabs} label={t('settings.staff')} />
      {view === 'staff' ? <StaffTab openId={params['id'] ?? ''} /> : view === 'roles' ? <RolesTab /> : <ReasonsTab />}
    </div>
  );
}
