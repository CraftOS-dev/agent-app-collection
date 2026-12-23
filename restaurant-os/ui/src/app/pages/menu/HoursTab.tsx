/**
 * Menus and hours: the menus of this outlet (which categories, on which
 * channels, at which days and times; without menus everything is on sale
 * all day) and the price windows (happy hour: a percent or an amount off at
 * set days and times).
 */
import { useEffect, useState } from 'react';
import { Check, Clock3, Percent, Plus, Trash2, X } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { Button, Checkbox, Dialog, Disclosure, Empty, Field, IconButton, Input, MoneyInput, Panel, PercentInput, Row, Segmented, StatusDot, Tag, Toggle, confirmAsk } from '../../components/ui.tsx';
import { errMessage, op } from '../../lib/api.ts';
import { time } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { changed } from '../../lib/live.ts';
import { formatMoney } from '../../lib/money.ts';
import { toast } from '../../lib/toast.ts';
import { CHANNELS, LEVELS, MENU_READS, dayShort } from './types.ts';
import type { Channel, Level, MenuDef, MenuState, PriceWindow, Window } from './types.ts';

const DAYS = [1, 2, 3, 4, 5, 6, 7];

/** "Mon to Fri 11:00 to 15:00", "Every day", "Sat, Sun 09:00 to 13:00". */
export function daysWords(days: number[]): string {
  if (days.length === 0 || days.length === 7) return t('menu.days.every');
  const s = days.slice().sort();
  const run = s.every((d, i) => i === 0 || d === (s[i - 1] ?? 0) + 1);
  if (run && s.length > 2) return t('menu.days.range', { from: dayShort(s[0] ?? 1), to: dayShort(s[s.length - 1] ?? 7) });
  return s.map(dayShort).join(', ');
}
export function hoursWords(w: { days: number[]; from: string; to: string }): string {
  const times = w.from === '' && w.to === '' ? t('menu.days.all_day') : t('menu.days.times', { from: time(w.from || '00:00'), to: time(w.to || '23:59') });
  return daysWords(w.days) + ' · ' + times;
}

function DayChips({ value, onChange }: { value: number[]; onChange: (v: number[]) => void }): React.JSX.Element {
  return (
    <div role="group" aria-label={t('menu.field.days')} className="flex flex-wrap gap-1">
      {DAYS.map((d) => {
        const on = value.length === 0 || value.includes(d);
        return (
          <button
            key={d}
            type="button"
            aria-pressed={on}
            onClick={() => {
              const cur = value.length === 0 ? DAYS : value;
              const next = on ? cur.filter((x) => x !== d) : [...cur, d].sort();
              onChange(next.length === 7 ? [] : next);
            }}
            className={cn('ro-focus ro-tap-sq h-8 min-w-10 rounded-[var(--ro-radius-sm)] border px-2 text-[12px] transition-colors', on ? 'border-[var(--ro-ink)] bg-[var(--ro-ink)] text-[var(--ro-on-ink)]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)] text-[var(--ro-ink-2)] hover:bg-[var(--ro-hover)]')}
          >
            {dayShort(d)}
          </button>
        );
      })}
    </div>
  );
}

function TimeInput({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }): React.JSX.Element {
  return <Input type="time" value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} className="ro-mono w-32" />;
}

export function HoursTab({ state, edit, adding }: { state: MenuState; edit: boolean; adding: number }): React.JSX.Element {
  const [menu, setMenu] = useState<MenuDef | 'new' | null>(null);
  const [win, setWin] = useState<PriceWindow | 'new' | null>(null);
  useEffect(() => {
    if (adding > 0) setMenu('new');
  }, [adding]);
  const catName = (id: string): string => state.categories.find((c) => c.id === id)?.name ?? '';

  return (
    <div className="flex flex-col gap-4">
      <Panel index="01" label={t('menu.menus')} flush>
        {state.menus.length === 0 ? (
          <Empty icon={Clock3} title={t('menu.no_menus')} />
        ) : (
          <ul className="px-1.5 pb-1.5">
            {state.menus.map((m) => (
              <li key={m.id}>
                <button type="button" onClick={() => edit && setMenu(m)} className="ro-focus ro-tap flex min-h-12 w-full flex-col gap-1 rounded-[var(--ro-radius-sm)] px-2 py-2 text-start transition-colors hover:bg-[var(--ro-hover)] sm:flex-row sm:items-center sm:gap-3">
                  <span className="flex min-w-0 items-center gap-2 sm:w-52 sm:shrink-0">
                    <StatusDot tone={m.active && m.open === true ? 'good' : 'faint'} />
                    <span className={cn('ro-wrap min-w-0 text-[13px] font-medium', !m.active && 'text-[var(--ro-muted)] line-through')}>{m.name}</span>
                  </span>
                  <span className="ro-wrap min-w-0 flex-1 text-[12px] text-[var(--ro-ink-2)]">{m.windows.length === 0 ? t('menu.days.always') : m.windows.map(hoursWords).join('; ')}</span>
                  <span className="ro-wrap min-w-0 text-[12px] text-[var(--ro-muted)] sm:max-w-[40%]">{[m.channels.length === 0 ? t('menu.channels_all') : m.channels.map((c) => t('menu.channel.' + c)).join(', '), m.categories.length === 0 ? t('menu.categories_all') : m.categories.map(catName).filter((x) => x !== '').join(', ')].join(' · ')}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel index="02" label={t('menu.windows')} aside={edit ? <Button size="sm" icon={Percent} onClick={() => setWin('new')}>{t('menu.add_window')}</Button> : undefined} flush>
        {state.windows.length === 0 ? (
          <Empty icon={Percent} title={t('menu.no_windows')} />
        ) : (
          <ul className="px-1.5 pb-1.5">
            {state.windows.map((w) => (
              <li key={w.id}>
                <button type="button" onClick={() => edit && setWin(w)} className="ro-focus ro-tap flex min-h-12 w-full flex-col gap-1 rounded-[var(--ro-radius-sm)] px-2 py-2 text-start transition-colors hover:bg-[var(--ro-hover)] sm:flex-row sm:items-center sm:gap-3">
                  <span className="flex min-w-0 items-center gap-2 sm:w-52 sm:shrink-0">
                    <StatusDot tone={w.active && w.open === true ? 'good' : 'faint'} />
                    <span className={cn('ro-wrap min-w-0 text-[13px] font-medium', !w.active && 'text-[var(--ro-muted)] line-through')}>{w.name}</span>
                  </span>
                  <span className="ro-num shrink-0 text-[13px]">{t('menu.win.off', { v: w.kind === 'pct' ? w.value / 100 + '%' : formatMoney(w.value, state.currency) })}</span>
                  <span className="ro-wrap min-w-0 flex-1 text-[12px] text-[var(--ro-ink-2)]">{hoursWords(w)}</span>
                  <span className="ro-wrap min-w-0 text-[12px] text-[var(--ro-muted)]">{w.scope.categories.length === 0 && w.scope.items.length === 0 ? t('menu.everything') : w.scope.categories.map(catName).concat(w.scope.items.map((id) => state.items.find((x) => x.id === id)?.name ?? '')).filter((x) => x !== '').join(', ')}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      {menu !== null && <MenuDialog state={state} menu={menu === 'new' ? null : menu} onClose={() => setMenu(null)} />}
      {win !== null && <WindowDialog state={state} win={win === 'new' ? null : win} onClose={() => setWin(null)} />}
    </div>
  );
}

function ChannelChips({ value, onChange }: { value: Channel[]; onChange: (v: Channel[]) => void }): React.JSX.Element {
  return (
    <div role="group" aria-label={t('menu.field.channels')} className="flex flex-wrap gap-1.5">
      {CHANNELS.map((c) => {
        const on = value.length === 0 || value.includes(c);
        return (
          <button
            key={c}
            type="button"
            aria-pressed={on}
            onClick={() => {
              const cur = value.length === 0 ? CHANNELS : value;
              const next = on ? cur.filter((x) => x !== c) : [...cur, c];
              onChange(next.length === CHANNELS.length ? [] : next);
            }}
            className={cn('ro-focus ro-tap h-7 rounded-full border px-2.5 text-[12px] transition-colors', on ? 'border-[var(--ro-ink)] bg-[var(--ro-ink)] text-[var(--ro-on-ink)]' : 'border-[var(--ro-line)] bg-[var(--ro-raised)] text-[var(--ro-ink-2)] hover:bg-[var(--ro-hover)]')}
          >
            {t('menu.channel.' + c)}
          </button>
        );
      })}
    </div>
  );
}

function CategoryChecks({ state, value, onChange }: { state: MenuState; value: string[]; onChange: (v: string[]) => void }): React.JSX.Element {
  const all = value.length === 0;
  return (
    <div className="flex flex-col gap-1">
      <Checkbox checked={all} onChange={(v) => onChange(v ? [] : state.categories.map((c) => c.id))} label={t('menu.categories_all')} />
      {!all && (
        <div className="grid grid-cols-1 gap-x-3 ps-6 sm:grid-cols-2">
          {state.categories.map((c) => (
            <Checkbox key={c.id} checked={value.includes(c.id)} onChange={(v) => onChange(v ? [...value, c.id] : value.filter((x) => x !== c.id))} label={c.name} />
          ))}
        </div>
      )}
    </div>
  );
}

export function MenuDialog({ state, menu, onClose }: { state: MenuState; menu: MenuDef | null; onClose: () => void }): React.JSX.Element {
  const [name, setName] = useState(menu?.name ?? '');
  const [channels, setChannels] = useState<Channel[]>(menu?.channels ?? []);
  const [windows, setWindows] = useState<Window[]>(menu?.windows ?? [{ days: [], from: '11:00', to: '15:00' }]);
  const [cats, setCats] = useState<string[]>(menu?.categories ?? []);
  const [active, setActive] = useState(menu?.active ?? true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valid = name.trim() !== '' && windows.every((w) => (w.from === '') === (w.to === ''));
  const setW = (i: number, patch: Partial<Window>): void => setWindows((list) => list.map((w, j) => (j === i ? { ...w, ...patch } : w)));

  const save = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    const fields = { name: name.trim(), channels, windows, categories: cats, active };
    try {
      if (menu === null) await op('menus.add', { ...fields, outlet: state.outlet.id }, { quiet: true });
      else await op('menus.update', { menu: menu.id, ...fields }, { quiet: true });
      changed(...MENU_READS);
      toast.success(t('ui.saved'));
      onClose();
    } catch (e) {
      setError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const remove = async (): Promise<void> => {
    if (menu === null || !(await confirmAsk(t('menu.menu.delete_q', { name: menu.name }), t('menu.delete')))) return;
    try {
      await op('menus.delete', { menu: menu.id });
      changed(...MENU_READS);
      onClose();
    } catch {
      /* the toast says why */
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={menu === null ? t('menu.new_menu') : menu.name}
      width={600}
      footer={
        <>
          {menu !== null && (
            <Button variant="danger" icon={Trash2} onClick={() => void remove()} className="me-auto">
              {t('menu.delete')}
            </Button>
          )}
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" icon={menu === null ? Plus : Check} busy={busy} disabled={!valid} onClick={() => void save()}>
            {menu === null ? t('menu.new_menu') : t('ui.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label={t('menu.field.name')}>
          <Input value={name} onChange={(e) => setName(e.target.value)} autoFocus={menu === null} placeholder={t('menu.menu.name_example')} aria-label={t('menu.field.name')} maxLength={80} />
        </Field>
        <Field label={t('menu.field.hours')}>
          <div className="flex flex-col gap-2">
            {windows.map((w, i) => (
              <div key={i} className="flex flex-col gap-2 rounded-[var(--ro-radius-sm)] border border-[var(--ro-line)] bg-[var(--ro-raised)] p-2">
                <div className="flex flex-wrap items-center gap-2">
                  <DayChips value={w.days} onChange={(v) => setW(i, { days: v })} />
                  <IconButton icon={X} size={28} label={t('menu.remove_hours')} onClick={() => setWindows((list) => list.filter((_, j) => j !== i))} className="ms-auto" />
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[12px] text-[var(--ro-muted)]">
                  <TimeInput value={w.from} onChange={(v) => setW(i, { from: v })} label={t('menu.field.from')} />
                  <span>{t('menu.to')}</span>
                  <TimeInput value={w.to} onChange={(v) => setW(i, { to: v })} label={t('menu.field.to')} />
                </div>
              </div>
            ))}
            {windows.length === 0 && <Tag tone="faint">{t('menu.days.always')}</Tag>}
            <Button variant="ghost" icon={Plus} onClick={() => setWindows((list) => [...list, { days: [], from: '', to: '' }])} className="self-start">
              {t('menu.add_hours')}
            </Button>
          </div>
        </Field>
        <Field label={t('menu.field.channels')}>
          <ChannelChips value={channels} onChange={setChannels} />
        </Field>
        <Field label={t('menu.categories')}>
          <CategoryChecks state={state} value={cats} onChange={setCats} />
        </Field>
        {menu !== null && (
          <div className="ro-panel px-3">
            <Row label={t('menu.field.menu_on')}>
              <Toggle checked={active} onChange={setActive} label={t('menu.field.menu_on')} />
            </Row>
          </div>
        )}
        {error !== null && (
          <span className="text-[12px] text-[var(--ro-bad)]" role="alert">
            {error}
          </span>
        )}
      </div>
    </Dialog>
  );
}

export function WindowDialog({ state, win, onClose }: { state: MenuState; win: PriceWindow | null; onClose: () => void }): React.JSX.Element {
  const cur = state.currency;
  const exp = new Intl.NumberFormat('en', { style: 'currency', currency: cur }).resolvedOptions().maximumFractionDigits ?? 2;
  const [name, setName] = useState(win?.name ?? '');
  const [kind, setKind] = useState<'pct' | 'amount'>(win?.kind ?? 'pct');
  const [pct, setPct] = useState<number | null>(win !== null && win.kind === 'pct' ? win.value : 2000);
  const [amount, setAmount] = useState<number | null>(win !== null && win.kind === 'amount' ? win.value : null);
  const [days, setDays] = useState<number[]>(win?.days ?? []);
  const [from, setFrom] = useState(win?.from ?? '17:00');
  const [to, setTo] = useState(win?.to ?? '19:00');
  const [cats, setCats] = useState<string[]>(win?.scope.categories ?? []);
  const [levels, setLevels] = useState<Level[]>(win?.levels ?? ['default']);
  const [active, setActive] = useState(win?.active ?? true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valid = name.trim() !== '' && (kind === 'pct' ? pct !== null && pct > 0 && pct <= 10000 : amount !== null && amount > 0);
  const major = (minor: number): string => {
    const s = String(minor).padStart(exp + 1, '0');
    return exp === 0 ? s : `${s.slice(0, -exp)}.${s.slice(-exp)}`;
  };

  const save = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    const fields: Record<string, unknown> = { name: name.trim(), days, from, to, categories: cats, levels, active, ...(kind === 'pct' ? { pct: (pct ?? 0) / 100 } : { amount: major(amount ?? 0) }) };
    try {
      if (win === null) await op('price-windows.add', { ...fields, outlet: state.outlet.id }, { quiet: true });
      else await op('price-windows.update', { window: win.id, ...fields }, { quiet: true });
      changed(...MENU_READS);
      toast.success(t('ui.saved'));
      onClose();
    } catch (e) {
      setError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const remove = async (): Promise<void> => {
    if (win === null || !(await confirmAsk(t('menu.window.delete_q', { name: win.name }), t('menu.delete')))) return;
    try {
      await op('price-windows.delete', { window: win.id });
      changed(...MENU_READS);
      onClose();
    } catch {
      /* the toast says why */
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={win === null ? t('menu.add_window') : win.name}
      width={560}
      footer={
        <>
          {win !== null && (
            <Button variant="danger" icon={Trash2} onClick={() => void remove()} className="me-auto">
              {t('menu.delete')}
            </Button>
          )}
          <Button onClick={onClose}>{t('ui.cancel')}</Button>
          <Button variant="primary" icon={win === null ? Plus : Check} busy={busy} disabled={!valid} onClick={() => void save()}>
            {win === null ? t('menu.add_window') : t('ui.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label={t('menu.field.name')}>
          <Input value={name} onChange={(e) => setName(e.target.value)} autoFocus={win === null} placeholder={t('menu.window.name_example')} aria-label={t('menu.field.name')} maxLength={80} />
        </Field>
        <Field label={t('menu.field.discount')}>
          <div className="flex flex-wrap items-center gap-2">
            <Segmented<'pct' | 'amount'> size="sm" value={kind} onChange={setKind} label={t('menu.field.discount')} options={[{ value: 'pct', label: '%' }, { value: 'amount', label: cur }]} />
            {kind === 'pct' ? <PercentInput value={pct} onChange={setPct} label={t('menu.field.discount')} className="w-32" /> : <MoneyInput value={amount} onChange={setAmount} currency={cur} label={t('menu.field.discount')} className="w-40" />}
          </div>
        </Field>
        <Field label={t('menu.field.days')}>
          <DayChips value={days} onChange={setDays} />
        </Field>
        <div className="flex flex-wrap items-center gap-2 text-[12px] text-[var(--ro-muted)]">
          <TimeInput value={from} onChange={setFrom} label={t('menu.field.from')} />
          <span>{t('menu.to')}</span>
          <TimeInput value={to} onChange={setTo} label={t('menu.field.to')} />
        </div>
        <Field label={t('menu.field.applies')}>
          <CategoryChecks state={state} value={cats} onChange={setCats} />
        </Field>
        <Disclosure>
          <div className="flex flex-col gap-3">
            <Field label={t('menu.field.levels')} help={t('menu.help.levels')}>
              <div className="flex flex-wrap gap-x-4">
                {LEVELS.map((l) => (
                  <Checkbox key={l} checked={levels.length === 0 || levels.includes(l)} onChange={(v) => setLevels((cur0) => (v ? [...(cur0.length === 0 ? LEVELS : cur0), l].filter((x, i, a) => a.indexOf(x) === i) : (cur0.length === 0 ? LEVELS : cur0).filter((x) => x !== l)))} label={t('menu.level.' + l)} />
                ))}
              </div>
            </Field>
            {win !== null && (
              <Row label={t('menu.field.window_on')}>
                <Toggle checked={active} onChange={setActive} label={t('menu.field.window_on')} />
              </Row>
            )}
          </div>
        </Disclosure>
        {error !== null && (
          <span className="text-[12px] text-[var(--ro-bad)]" role="alert">
            {error}
          </span>
        )}
      </div>
    </Dialog>
  );
}
