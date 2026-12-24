/**
 * The check: who and where (number, table or name, guests, eat in or take
 * away), seat and course for the next items (table checks), the lines
 * grouped by course with their state (unsent, held, sent, ready, void), the
 * totals, and the action bar: Send, Stay, Hold and Pay, with everything
 * rarer behind one More menu (applies to the chosen line when one is
 * chosen, else to the check). A counter order (eat in or take away) is
 * paid first: Pay is the primary action and paying sends its unsent lines
 * to the kitchen (the server does it at payment); table and tab checks are
 * sent first. A guest's allergy (on a line, a seat or the whole check) shows
 * in red and goes to the kitchen with the food. The Guest button puts a
 * guest on the check (find, or add with what they agree to): their name,
 * visits and VIP mark show in the head, and their allergies become the whole
 * check's mark (for this visit; "Save to guest" keeps a change on them).
 */
import { useMemo, useState } from 'react';
import { ArrowLeftRight, Ban, ListChecks, ChevronLeft, ChevronRight, CircleDollarSign, Combine, Flame, Gift, Hand, Loader2, MoreHorizontal, NotebookPen, Pause, Percent, Play, Printer, Scissors, Send, ShieldAlert, Sparkle, SquarePen, Trash2, Undo2, UserRound, Users, UtensilsCrossed, X } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { Button, Hint, IconButton, Menu, MenuItem, MenuLabel, MenuSep, Money, Segmented, Tag, majorParam, toast } from '../ui.tsx';
import { taxMode } from '../../lib/calc.ts';
import { tableName } from '../../lib/format.ts';
import { navigate } from '../../lib/router.ts';
import { t, tn } from '../../lib/i18n.ts';
import { allergenName } from '../../lib/allergens.ts';
import { AllergyDialog, AmountDialog, ChoiceDialog, DiscountDialog, GuestDialog, NumberDialog, TextDialog } from './Dialogs.tsx';
import { VipMark } from '../guests/parts.tsx';
import { ModifierDialog } from './MenuPanel.tsx';
import type { DiscountPick } from './Dialogs.tsx';
import { useRegister } from './useRegister.tsx';
import type { Pending } from './useRegister.tsx';
import { setRegisterUi } from './store.ts';
import type { Allergy, CheckLine, CheckView } from './types.ts';

type DialogKind = '' | 'mods' | 'guests' | 'guest' | 'name' | 'note' | 'line_note' | 'seat' | 'qty' | 'discount' | 'line_discount' | 'void_line' | 'void_check' | 'comp' | 'transfer' | 'move' | 'merge' | 'course' | 'price' | 'split' | 'allergy_line' | 'allergy_check';

/** The words of a guest allergy: allergen names, then the note. */
export function allergyText(a: Allergy | null | undefined, names: { code: string; name: string }[]): string {
  if (a === null || a === undefined) return '';
  return a.codes
    .map((c) => allergenName(c, names.find((x) => x.code === c)?.name))
    .concat(a.note !== '' ? [a.note] : [])
    .join(', ');
}

/** A guest's allergy on the check: red, with the icon and the words (never colour alone). */
function AllergyTag({ text, className }: { text: string; className?: string | undefined }): React.JSX.Element | null {
  if (text === '') return null;
  return (
    <span className={cn('inline-flex min-w-0 max-w-full items-start gap-1 rounded-[4px] bg-[var(--ro-bad)] px-1.5 py-px text-[12px] font-semibold leading-4 text-[var(--ro-page)]', className)}>
      <ShieldAlert size={12} strokeWidth={2.3} aria-hidden className="mt-[2px] shrink-0" />
      <span className="ro-wrap min-w-0">{t('register.allergy_tag', { list: text })}</span>
    </span>
  );
}

function courseName(courses: { code: string; name: string }[], code: string): string {
  if (code === '') return t('register.no_course');
  return courses.find((c) => c.code === code)?.name ?? code;
}

export function checkTitle(c: { number: number; table_label: string; name: string; mode: string }): string {
  if (c.table_label !== '') return tableName(c.table_label) + (c.name !== '' ? ' · ' + c.name : '');
  if (c.name !== '') return c.name;
  return t('register.order_n', { n: c.number });
}

function LineRow({ line, currency, selected, onSelect, showSeat, allergens }: { line: CheckLine; currency: string; selected: boolean; onSelect: () => void; showSeat: boolean; allergens: { code: string; name: string }[] }): React.JSX.Element {
  const void_ = line.state === 'void';
  const held = line.state === 'held';
  const amount = line.totals !== null ? line.totals.net : line.unit_minor * line.qty;
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={cn(
        'ro-focus ro-row group flex w-full min-w-0 items-start gap-2 rounded-[var(--ro-radius-sm)] border px-2.5 py-2 text-start transition-colors',
        selected ? 'border-[var(--ro-ink-2)] bg-[var(--ro-active)]' : held && line.hold ? 'border-dashed border-[var(--ro-line-2)] bg-transparent hover:bg-[var(--ro-hover)]' : 'border-transparent hover:bg-[var(--ro-hover)]',
      )}
    >
      <span className={cn('ro-mono ro-num w-7 shrink-0 pt-px text-[14px]', void_ && 'text-[var(--ro-muted)] line-through')}>{line.qty}</span>
      <span className="min-w-0 flex-1">
        <span className={cn('ro-wrap block text-[14px] font-medium leading-5', void_ && 'text-[var(--ro-muted)] line-through', held && line.hold && 'italic')}>{line.name}</span>
        {line.mods.length > 0 && <span className="ro-wrap block text-[12px] leading-4 text-[var(--ro-ink-2)]">{line.mods.map((m) => m.name).join(', ')}</span>}
        {line.note !== '' && <span className="ro-wrap block text-[12px] italic leading-4 text-[var(--ro-ink-2)]">{line.note}</span>}
        {!void_ && <AllergyTag text={allergyText(line.allergy, allergens)} className="mt-0.5" />}
        <span className="mt-0.5 flex flex-wrap items-center gap-1">
          {showSeat && line.seat > 0 && <Tag tone="faint">{t('register.seat_short', { n: line.seat })}</Tag>}
          {held && line.hold && <Tag tone="warn">{t('register.state_hold')}</Tag>}
          {line.state === 'fired' && <Tag tone="faint">{t('register.state_sent')}</Tag>}
          {(line.state === 'ready' || line.state === 'served') && <Tag tone="good">{t('register.state_ready')}</Tag>}
          {void_ && <Tag tone="bad">{t('register.state_void')}</Tag>}
          {line.comp && <Tag>{t('register.comp')}</Tag>}
          {line.discount !== null && !line.comp && <Tag>{line.discount.name ?? t('register.discount')}</Tag>}
          {line.added_kind === 'agent' && (
            <Tag tone="agent">
              <Sparkle size={10} aria-hidden className="me-1" />
              {t('register.agent_short')}
            </Tag>
          )}
        </span>
      </span>
      <span className={cn('shrink-0 pt-px text-[14px]', void_ && 'text-[var(--ro-muted)] line-through')}>
        <Money minor={void_ ? line.unit_minor * line.qty : amount} currency={currency} />
      </span>
    </button>
  );
}

function PendingRow({ p, currency }: { p: Pending; currency: string }): React.JSX.Element {
  return (
    <div className="flex w-full min-w-0 items-start gap-2 rounded-[var(--ro-radius-sm)] border border-transparent px-2.5 py-2 opacity-60">
      <span className="ro-mono ro-num w-7 shrink-0 text-[14px]">{p.qty}</span>
      <span className="min-w-0 flex-1">
        <span className="ro-wrap block text-[14px] font-medium leading-5">{p.name}</span>
        {p.mods.length > 0 && <span className="ro-wrap block text-[12px] text-[var(--ro-ink-2)]">{p.mods.map((m) => m.name).join(', ')}</span>}
      </span>
      <Loader2 size={13} aria-hidden className="mt-1 shrink-0 animate-spin text-[var(--ro-muted)]" />
      <Money minor={p.unit_minor * p.qty} currency={currency} className="shrink-0 text-[14px]" />
    </div>
  );
}

function TotalRow({ label, minor, currency, strong, negative }: { label: string; minor: number; currency: string; strong?: boolean | undefined; negative?: boolean | undefined }): React.JSX.Element {
  return (
    <div className={cn('flex items-baseline justify-between gap-3', strong === true ? 'pt-1 text-[15px] font-semibold' : 'text-[13px] text-[var(--ro-ink-2)]')}>
      <span className="min-w-0 truncate">{label}</span>
      <Money minor={negative === true ? -minor : minor} currency={currency} className={strong === true ? 'text-[26px] font-light' : ''} />
    </div>
  );
}

export function CheckPanel({ compact, actions = true }: { compact?: boolean | undefined; actions?: boolean | undefined }): React.JSX.Element {
  const r = useRegister();
  const { st, check, pending, totals, ui, currency, selected } = r;
  const [dialog, setDialog] = useState<DialogKind>('');
  const close = (): void => setDialog('');
  const lines = check?.lines ?? [];
  const line = lines.find((l) => l.id === selected) ?? null;
  const isTable = check !== null && check.table !== '';
  const courses = st.courses;
  const unsent = lines.filter((l) => l.state === 'held' && !l.hold);
  const heldBack = lines.filter((l) => l.state === 'held' && l.hold);
  const canSend = unsent.length > 0 || pending.length > 0;
  const limits = st.me.limits;
  // Quick service: a counter order is paid first and goes to the kitchen at payment.
  const counter = check === null ? ui.mode === 'counter' : check.mode === 'counter' || check.mode === 'takeaway';
  const allergies = check?.allergies ?? {};
  const wholeAllergy = allergyText(allergies['all'] ?? null, st.allergens);
  const seatHasAllergy = (n: number): boolean => n > 0 && (allergies[String(n)] ?? null) !== null;

  // Lines grouped by course in the menu's order (one group when the check has no courses).
  const groups = useMemo(() => {
    const order = new Map(courses.map((c, i) => [c.code, i]));
    const codes = [...new Set(lines.map((l) => l.course))];
    codes.sort((a, b) => (order.get(a) ?? 999) - (order.get(b) ?? 999));
    return codes.map((code) => ({ code, lines: lines.filter((l) => l.course === code) }));
  }, [lines, courses]);
  const showCourses = isTable && (groups.length > 1 || (groups.length === 1 && groups[0]?.code !== ''));

  const send = async (stay: boolean): Promise<void> => {
    if (check === null && pending.length === 0) return;
    await r.settle();
    const v = await r.write('checks.fire', {});
    if (v === null) return;
    const n = (v as CheckView & { fired?: string[] }).fired?.length ?? 0;
    if (n > 0) toast.success(tn('register.sent_n', n));
    if (!stay) r.leave();
  };

  const hold = async (): Promise<void> => {
    if (check === null) return;
    if (line !== null && line.state === 'held') {
      await r.write('checks.hold', { lines: [line.id], hold: !line.hold });
      return;
    }
    if (unsent.length > 0) await r.write('checks.hold', { lines: unsent.map((l) => l.id), hold: true });
    else if (heldBack.length > 0) await r.write('checks.hold', { lines: heldBack.map((l) => l.id), hold: false });
  };

  const pay = async (): Promise<void> => {
    await r.settle();
    setRegisterUi({ pane: 'pay' });
  };

  const markAllergy = async (a: Allergy, target: { line?: string | undefined; seat?: number | undefined }, saveToGuest = false): Promise<void> => {
    close();
    const v = await r.write('checks.allergy', { ...(target.line !== undefined ? { line: target.line } : {}), ...(target.seat !== undefined && target.seat > 0 ? { seat: target.seat } : {}), codes: a.codes, note: a.note, ...(saveToGuest ? { save_to_guest: true } : {}) });
    if (v !== null) toast.success(saveToGuest ? t('register.allergy_saved_guest', { name: check?.guest_profile?.name ?? '' }) : a.codes.length === 0 && a.note === '' ? t('register.allergy_removed') : t('register.allergy_marked'));
  };

  const fireCourse = async (code: string): Promise<void> => {
    const v = await r.write('checks.fire', { course: code });
    if (v !== null) toast.success(t('register.course_fired', { course: courseName(courses, code) }));
  };

  const voidLine = async (reason: string): Promise<void> => {
    if (line === null) return;
    close();
    const v = await r.write('checks.void-line', { line: line.id, ...(reason !== '' ? { void_reason: reason } : {}) });
    if (v !== null) r.select('');
  };

  const discount = async (d: DiscountPick, onLine: boolean): Promise<void> => {
    close();
    const base = onLine && line !== null ? { line: line.id } : {};
    const p = 'preset' in d ? { preset: d.preset } : d.kind === 'pct' ? { kind: 'pct', value: d.value } : { kind: 'amount', amount: majorParam(d.amount_minor, currency) };
    await r.write('checks.discount', { ...base, ...p });
  };

  const comp = async (reason: string): Promise<void> => {
    if (line === null) return;
    close();
    await r.write('checks.comp', { line: line.id, ...(reason !== '' ? { comp_reason: reason } : {}) });
  };

  const startVoidLine = (): void => {
    if (line === null) return;
    if (limits.void_after_fire === true) setDialog('void_line');
    else void voidLine('');
  };
  const startComp = (): void => {
    if (line === null) return;
    const amount = line.unit_minor * line.qty;
    const cap = limits.comp_minor_max;
    if (cap === null || (typeof cap === 'number' && amount <= cap)) setDialog('comp');
    else void comp('');
  };
  const startVoidCheck = (): void => {
    if (check === null) return;
    const sent = lines.some((l) => l.state !== 'held' && l.state !== 'void');
    if (!sent || limits.void_after_fire === true) {
      if (sent) setDialog('void_check');
      else void voidCheck('');
    } else void voidCheck('');
  };
  const voidCheck = async (reason: string): Promise<void> => {
    close();
    const v = await r.write('checks.void', reason !== '' ? { void_reason: reason } : {});
    if (v !== null) {
      toast.success(t('register.check_voided'));
      r.leave();
    }
  };

  const seats = Math.max(check?.covers ?? 0, ...lines.map((l) => l.seat), 1);
  const moneyState = check?.money;
  const paidSoFar = moneyState !== undefined && moneyState.paid > 0;

  return (
    <section className="flex h-full min-h-0 flex-col" aria-label={t('register.check')}>
      {/* Who and where */}
      <header className="flex min-h-14 shrink-0 flex-wrap items-center gap-2 border-b border-[var(--ro-line)] px-3 py-2">
        {check !== null ? (
          <>
            {(check.table_label !== '' || check.name !== '') && <span className="ro-mono ro-num text-[13px] text-[var(--ro-muted)]">#{check.number}</span>}
            <h2 className="ro-wrap min-w-0 flex-1 text-[15px] font-semibold leading-5">{checkTitle(check)}</h2>
            {check.agent_draft && (
              <Tag tone="agent">
                <Sparkle size={10} aria-hidden className="me-1" />
                {t('register.from_agent')}
              </Tag>
            )}
            {check.training && <Tag tone="warn">{t('register.training')}</Tag>}
            {(check.guest_profile === null || check.guest_profile === undefined) && (
              <Button size="sm" variant="ghost" icon={UserRound} onClick={() => setDialog('guest')}>
                {t('register.guest')}
              </Button>
            )}
            {(isTable || check.covers > 0) && (
              <Button size="sm" variant="ghost" icon={Users} onClick={() => setDialog('guests')} aria-label={t('register.guests')}>
                <span>{tn('service.covers_n', check.covers)}</span>
              </Button>
            )}
            <IconButton icon={X} label={t('register.close_check')} onClick={r.leave} />
          </>
        ) : (
          <>
            <h2 className="min-w-0 flex-1 text-[15px] font-semibold">{ui.mode === 'tabs' ? t('register.new_tab') : t('register.new_order')}</h2>
          </>
        )}
        {(check === null ? ui.mode === 'counter' : check.mode === 'counter' || check.mode === 'takeaway') && (
          <Segmented
            size="sm"
            label={t('register.eat_in_or_away')}
            value={check !== null ? (check.mode === 'takeaway' ? 'away' : 'in') : ui.away ? 'away' : 'in'}
            onChange={(v) => {
              if (check === null) setRegisterUi({ away: v === 'away' });
              else void r.write('checks.update', { mode: v === 'away' ? 'takeaway' : 'counter' });
            }}
            options={[
              { value: 'in', label: t('register.eat_in') },
              { value: 'away', label: t('register.take_away') },
            ]}
          />
        )}
        {/* Its own row: the guest (name, VIP, visits; a tap changes or takes them off) and the whole check's allergy in red */}
        {check !== null && ((check.guest_profile !== null && check.guest_profile !== undefined) || wholeAllergy !== '') && (
          <div className="flex min-w-0 basis-full flex-wrap items-center gap-1.5">
            {check.guest_profile !== null && check.guest_profile !== undefined && (
              <button type="button" onClick={() => setDialog('guest')} data-guest={check.guest_profile.id} className="ro-focus ro-tap flex min-w-0 max-w-full items-center gap-1.5 rounded-[var(--ro-radius-sm)] border border-[var(--ro-line)] bg-[var(--ro-raised)] px-2 py-1 text-start transition-colors hover:border-[var(--ro-line-2)] hover:bg-[var(--ro-hover)]">
                <UserRound size={14} aria-hidden className="shrink-0 text-[var(--ro-muted)]" />
                <span className="ro-wrap min-w-0 text-[13px] font-medium">{check.guest_profile.name}</span>
                {check.guest_profile.vip && <VipMark />}
                <span className="ro-mono shrink-0 whitespace-nowrap text-[12px] text-[var(--ro-muted)]">{tn('register.visits_n', check.guest_profile.visits)}</span>
              </button>
            )}
            {wholeAllergy !== '' && (
              <button type="button" onClick={() => setDialog('allergy_check')} className="ro-focus min-w-0 max-w-full rounded-[4px] text-start">
                <AllergyTag text={wholeAllergy} />
              </button>
            )}
          </div>
        )}
      </header>

      {/* Seat and course for the next items */}
      {isTable && (
        <div className="ro-strip flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-[var(--ro-hair)] px-3 py-1.5">
          <IconButton icon={ChevronLeft} label={t('register.prev_seat')} onClick={() => setRegisterUi({ seat: ui.seat <= 0 ? seats : ui.seat - 1 })} />
          <button type="button" onClick={() => setRegisterUi({ seat: ui.seat === 0 ? 1 : 0 })} className={cn('ro-focus ro-tap inline-flex min-w-[84px] shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-[var(--ro-radius-sm)] border bg-[var(--ro-raised)] px-2 py-1 text-center text-[13px] font-medium hover:bg-[var(--ro-hover)]', seatHasAllergy(ui.seat) ? 'border-[var(--ro-bad)]' : 'border-[var(--ro-line)]')}>
            {seatHasAllergy(ui.seat) && <ShieldAlert size={13} strokeWidth={2.3} aria-label={t('register.allergy')} className="text-[var(--ro-bad)]" />}
            {ui.seat === 0 ? t('register.shared') : t('register.seat_n', { n: ui.seat })}
          </button>
          <IconButton icon={ChevronRight} label={t('register.next_seat')} onClick={() => setRegisterUi({ seat: ui.seat >= seats ? 0 : ui.seat + 1 })} />
          <IconButton icon={ShieldAlert} label={ui.seat > 0 ? t('register.allergy_seat', { n: ui.seat }) : t('register.allergy_whole')} onClick={() => setDialog('allergy_check')} className={seatHasAllergy(ui.seat) || (ui.seat === 0 && wholeAllergy !== '') ? 'text-[var(--ro-bad)]' : ''} />
          <span className="mx-1 h-6 w-px shrink-0 bg-[var(--ro-hair)]" aria-hidden />
          {[{ code: '', name: t('register.course_auto') }, ...courses].map((c) => (
            <button
              key={c.code || 'auto'}
              type="button"
              aria-pressed={ui.course === c.code}
              onClick={() => setRegisterUi({ course: c.code })}
              className={cn('ro-focus ro-tap shrink-0 rounded-full border px-3 py-1 text-[12px] font-medium transition-colors', ui.course === c.code ? 'border-[var(--ro-ink)] bg-[var(--ro-ink)] text-[var(--ro-on-ink)]' : 'border-[var(--ro-line)] text-[var(--ro-ink-2)] hover:bg-[var(--ro-hover)]')}
            >
              {c.name}
            </button>
          ))}
        </div>
      )}

      {/* Lines */}
      <div className={cn('ro-scroll min-h-0 flex-1 overflow-y-auto px-2 py-2', compact === true && 'min-h-[96px]')}>
        {lines.length === 0 && pending.length === 0 ? (
          <div className="flex h-full min-h-24 items-center justify-center text-[13px] text-[var(--ro-muted)]">
            <UtensilsCrossed size={16} aria-hidden className="me-2" />
            {t('register.tap_items')}
          </div>
        ) : (
          <div className="flex flex-col gap-0.5">
            {groups.map((g) => {
              const heldIn = g.lines.filter((l) => l.state === 'held');
              return (
                <div key={g.code || 'none'} className="flex flex-col gap-0.5">
                  {showCourses && (
                    <div className="flex min-h-9 items-center gap-2 px-2.5 pt-1.5">
                      <span className="ro-label flex-1">{courseName(courses, g.code)}</span>
                      {heldIn.length > 0 && check !== null && (
                        <Button size="sm" icon={Flame} onClick={() => void fireCourse(g.code)}>
                          {t('register.fire')}
                        </Button>
                      )}
                    </div>
                  )}
                  {g.lines.map((l) => (
                    <LineRow key={l.id} line={l} currency={currency} showSeat={isTable} allergens={st.allergens} selected={l.id === selected} onSelect={() => r.select(l.id === selected ? '' : l.id)} />
                  ))}
                </div>
              );
            })}
            {pending.map((p) => (
              <PendingRow key={p.key} p={p} currency={currency} />
            ))}
          </div>
        )}
      </div>

      {/* The chosen line: quantity and the common moves */}
      {line !== null && line.state !== 'void' && (
        <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-t border-[var(--ro-hair)] bg-[var(--ro-sunk)] px-3 py-1.5">
          <span className="ro-wrap min-w-0 flex-1 text-[13px] font-medium">{line.name}</span>
          {line.state === 'held' ? (
            <>
              <Button size="sm" onClick={() => (line.qty > 1 ? void r.write('checks.update-line', { line: line.id, qty: line.qty - 1 }) : void r.write('checks.remove-line', { line: line.id }).then((v) => v !== null && r.select('')))} aria-label={t('register.less')}>
                −
              </Button>
              <button type="button" onClick={() => setDialog('qty')} className="ro-focus ro-tap ro-mono min-w-10 rounded-[var(--ro-radius-sm)] px-2 text-[15px] hover:bg-[var(--ro-hover)]">
                {line.qty}
              </button>
              <Button size="sm" onClick={() => void r.write('checks.update-line', { line: line.id, qty: line.qty + 1 })} aria-label={t('register.more_qty')}>
                +
              </Button>
              <Button size="sm" variant="danger" icon={Trash2} onClick={() => void r.write('checks.remove-line', { line: line.id }).then((v) => v !== null && r.select(''))}>
                {t('register.remove')}
              </Button>
            </>
          ) : (
            <Button size="sm" variant="danger" icon={Ban} onClick={startVoidLine}>
              {t('register.void')}
            </Button>
          )}
          <IconButton icon={ShieldAlert} label={t('register.allergy_on', { name: line.name })} onClick={() => setDialog('allergy_line')} className={line.allergy !== null ? 'text-[var(--ro-bad)]' : ''} />
        </div>
      )}

      {/* Totals */}
      <div className="shrink-0 border-t border-[var(--ro-line)] px-4 py-2">
        {compact !== true && <TotalRow label={t('register.subtotal')} minor={totals.subtotal_minor} currency={currency} />}
        {compact !== true && totals.comps_minor > 0 && <TotalRow label={t('register.comps')} minor={totals.comps_minor} currency={currency} negative />}
        {compact !== true && totals.discounts_minor > 0 && <TotalRow label={t('register.discounts')} minor={totals.discounts_minor} currency={currency} negative />}
        {compact !== true && totals.service_minor > 0 && <TotalRow label={totals.service_label || t('register.service')} minor={totals.service_minor} currency={currency} />}
        {compact !== true && check !== null && taxMode(check.mode) === 'dine_in' && st.outlet.service_charge.blocked && (
          <div className="flex items-center gap-1.5 text-[12px] text-[var(--ro-muted)]">
            <span>{t('packs.service_off')}</span>
            <Hint text={st.outlet.service_charge.blocked.reason} />
          </div>
        )}
        {compact !== true && totals.tax_added_minor > 0 && <TotalRow label={t('register.tax')} minor={totals.tax_added_minor} currency={currency} />}
        {compact !== true && totals.tax_included_minor > 0 && <TotalRow label={t('register.tax_included')} minor={totals.tax_included_minor} currency={currency} />}
        {paidSoFar && moneyState !== undefined && <TotalRow label={t('register.paid')} minor={moneyState.paid} currency={currency} negative />}
        <TotalRow label={paidSoFar ? t('register.balance') : t('register.total')} minor={paidSoFar && moneyState !== undefined ? moneyState.balance : totals.total_minor} currency={currency} strong />
      </div>

      {/* The action bar */}
      <div className={cn('shrink-0 grid-cols-[1fr_1fr_1fr_1.3fr_auto] gap-1.5 border-t border-[var(--ro-line)] p-2', actions ? 'grid' : 'hidden')}>
        <Button size="lg" variant={canSend && !counter ? 'primary' : 'default'} icon={Send} disabled={!canSend || r.busy} onClick={() => void send(false)}>
          {t('register.send')}
        </Button>
        <Button size="lg" icon={Play} disabled={!canSend || r.busy} onClick={() => void send(true)}>
          {t('register.stay')}
        </Button>
        <Button size="lg" icon={Pause} disabled={check === null || (unsent.length === 0 && heldBack.length === 0) || r.busy} onClick={() => void hold()}>
          {line !== null && line.state === 'held' && line.hold ? t('register.release') : heldBack.length > 0 && unsent.length === 0 ? t('register.release') : t('register.hold')}
        </Button>
        <Button size="lg" variant={canSend && !counter ? 'default' : 'primary'} icon={CircleDollarSign} disabled={(check === null && pending.length === 0) || r.busy} onClick={() => void pay()}>
          {t('register.pay')}
        </Button>
        <Menu icon={MoreHorizontal} label={t('register.more_actions')} width={250} align="end">
          {(done) => (
            <>
              {line !== null && line.state !== 'void' && (
                <>
                  <MenuLabel>{line.name}</MenuLabel>
                  {line.state === 'held' && (st.menu.items.find((x) => x.id === line.item)?.groups ?? []).length > 0 && (
                    <MenuItem icon={ListChecks} onClick={() => (done(), setDialog('mods'))}>
                      {t('register.choices')}
                    </MenuItem>
                  )}
                  {line.state === 'held' && (
                    <MenuItem icon={NotebookPen} onClick={() => (done(), setDialog('line_note'))}>
                      {t('register.kitchen_note')}
                    </MenuItem>
                  )}
                  <MenuItem icon={ShieldAlert} onClick={() => (done(), setDialog('allergy_line'))}>
                    {t('register.allergy')}
                  </MenuItem>
                  {isTable && (
                    <MenuItem icon={Users} onClick={() => (done(), setDialog('seat'))}>
                      {t('register.move_to_seat')}
                    </MenuItem>
                  )}
                  {line.state === 'held' && courses.length > 0 && (
                    <MenuItem icon={Hand} onClick={() => (done(), setDialog('course'))}>
                      {t('register.change_course')}
                    </MenuItem>
                  )}
                  {line.state === 'held' && (
                    <MenuItem icon={SquarePen} onClick={() => (done(), setDialog('price'))}>
                      {t('register.change_price')}
                    </MenuItem>
                  )}
                  {line.discount !== null ? (
                    <MenuItem icon={Undo2} onClick={() => (done(), void r.write('checks.discount', { line: line.id, remove: true }))}>
                      {t('register.remove_discount')}
                    </MenuItem>
                  ) : (
                    <MenuItem icon={Percent} onClick={() => (done(), setDialog('line_discount'))}>
                      {t('register.discount_item')}
                    </MenuItem>
                  )}
                  {line.comp ? (
                    <MenuItem icon={Undo2} onClick={() => (done(), void r.write('checks.comp', { line: line.id, remove: true }))}>
                      {t('register.remove_comp')}
                    </MenuItem>
                  ) : (
                    <MenuItem icon={Gift} onClick={() => (done(), startComp())}>
                      {t('register.comp_item')}
                    </MenuItem>
                  )}
                  {line.state === 'held' ? (
                    <MenuItem icon={Trash2} danger onClick={() => (done(), void r.write('checks.remove-line', { line: line.id }).then(() => r.select('')))}>
                      {t('register.remove')}
                    </MenuItem>
                  ) : (
                    <MenuItem icon={Ban} danger onClick={() => (done(), startVoidLine())}>
                      {t('register.void_item')}
                    </MenuItem>
                  )}
                  <MenuSep />
                </>
              )}
              <MenuLabel>{t('register.check')}</MenuLabel>
              <MenuItem icon={Users} disabled={check === null} onClick={() => (done(), setDialog('guests'))}>
                {t('register.guests')}
              </MenuItem>
              <MenuItem icon={UserRound} disabled={check === null} onClick={() => (done(), setDialog('guest'))}>
                {t('register.guest')}
              </MenuItem>
              <MenuItem icon={SquarePen} disabled={check === null} onClick={() => (done(), setDialog('name'))}>
                {t('register.name')}
              </MenuItem>
              <MenuItem icon={NotebookPen} disabled={check === null} onClick={() => (done(), setDialog('note'))}>
                {t('register.check_note')}
              </MenuItem>
              <MenuItem icon={ShieldAlert} disabled={check === null} onClick={() => (done(), setDialog('allergy_check'))}>
                {isTable && ui.seat > 0 ? t('register.allergy_seat', { n: ui.seat }) : t('register.allergy_whole')}
              </MenuItem>
              {check !== null && check.discounts.length > 0 ? (
                <MenuItem icon={Undo2} onClick={() => (done(), void r.write('checks.discount', { remove: true }))}>
                  {t('register.remove_check_discount')}
                </MenuItem>
              ) : (
                <MenuItem icon={Percent} disabled={check === null} onClick={() => (done(), setDialog('discount'))}>
                  {t('register.discount_check')}
                </MenuItem>
              )}
              <MenuItem icon={Scissors} disabled={check === null || lines.length === 0} onClick={() => (done(), setDialog('split'))}>
                {t('register.split')}
              </MenuItem>
              <MenuItem icon={ArrowLeftRight} disabled={check === null} onClick={() => (done(), setDialog('transfer'))}>
                {t('register.transfer')}
              </MenuItem>
              {isTable && (
                <MenuItem icon={ArrowLeftRight} onClick={() => (done(), setDialog('move'))}>
                  {t('register.move_table')}
                </MenuItem>
              )}
              <MenuItem icon={Combine} disabled={check === null || r.open.filter((c) => c.id !== check.id).length === 0} onClick={() => (done(), setDialog('merge'))}>
                {t('register.merge')}
              </MenuItem>
              <MenuItem
                icon={Printer}
                disabled={check === null}
                onClick={() => {
                  done();
                  if (check !== null) void r.write('checks.print', {}).then((v) => v !== null && navigate(`/print/register/check/${check.id}`));
                }}
              >
                {t('register.print_check')}
              </MenuItem>
              {check !== null && totals.service_minor > 0 && (
                <MenuItem icon={Ban} onClick={() => (done(), void r.write('checks.update', { service: 'waive' }))}>
                  {t('register.waive_service')}
                </MenuItem>
              )}
              {check !== null && check.service_charge.waived === true && (
                <MenuItem icon={Undo2} onClick={() => (done(), void r.write('checks.update', { service: 'apply' }))}>
                  {t('register.apply_service')}
                </MenuItem>
              )}
              <MenuSep />
              <MenuItem icon={Ban} danger disabled={check === null || (moneyState?.paid ?? 0) > 0} onClick={() => (done(), startVoidCheck())}>
                {t('register.void_check')}
              </MenuItem>
            </>
          )}
        </Menu>
      </div>

      {/* Dialogs */}
      <ModifierDialog
        item={dialog === 'mods' && line !== null ? (st.menu.items.find((x) => x.id === line.item) ?? null) : null}
        groups={st.menu.groups}
        options={st.menu.options}
        currency={currency}
        mode={check?.mode ?? 'counter'}
        initial={line?.mods.map((m) => ({ group: m.group, option: m.option, name: m.name, delta_minor: m.delta_minor })) ?? []}
        ok={t('ui.save')}
        onClose={close}
        onDone={(mods) => {
          close();
          if (line !== null) void r.write('checks.update-line', { line: line.id, mods: mods.map((m) => ({ group: m.group, option: m.option })) });
        }}
      />
      <NumberDialog open={dialog === 'guests'} title={t('register.guests')} initial={check?.covers ?? 2} quick={[1, 2, 3, 4, 5, 6, 7, 8]} min={0} max={500} ok={t('ui.save')} onClose={close} onDone={(n) => (close(), void r.write('checks.update', { covers: n }))} />
      <NumberDialog open={dialog === 'qty'} title={t('register.quantity')} initial={line?.qty ?? 1} min={1} max={999} ok={t('ui.save')} onClose={close} onDone={(n) => (close(), line !== null && void r.write('checks.update-line', { line: line.id, qty: n }))} />
      <NumberDialog open={dialog === 'seat'} title={t('register.move_to_seat')} initial={line?.seat ?? 1} quick={Array.from({ length: Math.min(8, seats) }, (_, i) => i + 1)} min={0} max={99} ok={t('register.move')} onClose={close} onDone={(n) => (close(), line !== null && void r.write('checks.update-line', { line: line.id, seat: n }))} />
      <TextDialog open={dialog === 'name'} title={t('register.name')} label={t('register.name')} initial={check?.name ?? ''} ok={t('ui.save')} onClose={close} onDone={(v) => (close(), void r.write('checks.update', { name: v }))} />
      <TextDialog open={dialog === 'note'} title={t('register.check_note')} label={t('register.note')} initial={check?.note ?? ''} multiline ok={t('ui.save')} onClose={close} onDone={(v) => (close(), void r.write('checks.update', { note: v }))} />
      <TextDialog open={dialog === 'line_note'} title={t('register.kitchen_note')} label={t('register.note')} initial={line?.note ?? ''} multiline ok={t('ui.save')} onClose={close} onDone={(v) => (close(), line !== null && void r.write('checks.update-line', { line: line.id, note: v }))} />
      <AmountDialog open={dialog === 'price'} title={t('register.change_price')} initial={line?.unit_minor ?? 0} currency={currency} ok={t('ui.save')} onClose={close} onDone={(v) => (close(), line !== null && void r.write('checks.update-line', { line: line.id, unit: majorParam(v, currency) }))} />
      <AllergyDialog open={dialog === 'allergy_line' && line !== null} title={t('register.allergy_on', { name: line?.name ?? '' })} allergens={st.allergens} initial={line?.allergy ?? null} onClose={close} onDone={(a) => line !== null && void markAllergy(a, { line: line.id })} />
      <AllergyDialog
        open={dialog === 'allergy_check' && check !== null}
        title={isTable && ui.seat > 0 ? t('register.allergy_seat', { n: ui.seat }) : t('register.allergy_whole')}
        allergens={st.allergens}
        initial={(isTable && ui.seat > 0 ? allergies[String(ui.seat)] : allergies['all']) ?? null}
        guestName={!(isTable && ui.seat > 0) ? (check?.guest_profile?.name ?? '') : ''}
        onClose={close}
        onDone={(a, toGuest) => void markAllergy(a, { seat: isTable && ui.seat > 0 ? ui.seat : undefined }, toGuest === true)}
      />
      <GuestDialog open={dialog === 'guest' && check !== null} check={check} outlet={st.outlet.id} onClose={close} onDone={(v) => (close(), r.setCheck(v))} />
      <ChoiceDialog open={dialog === 'course'} title={t('register.change_course')} choices={courses.map((c) => ({ value: c.code, label: c.name }))} onClose={close} onPick={(v) => (close(), line !== null && void r.write('checks.update-line', { line: line.id, course: v }))} />
      <DiscountDialog open={dialog === 'discount'} title={t('register.discount_check')} presets={st.presets} currency={currency} scope="check" onClose={close} onDone={(d) => void discount(d, false)} />
      <DiscountDialog open={dialog === 'line_discount'} title={t('register.discount_item')} presets={st.presets} currency={currency} scope="line" onClose={close} onDone={(d) => void discount(d, true)} />
      <ChoiceDialog open={dialog === 'void_line'} title={t('register.why_void')} choices={st.reasons.void_fired.map((x) => ({ value: x.code, label: x.label }))} onClose={close} onPick={(v) => void voidLine(v)} />
      <ChoiceDialog open={dialog === 'void_check'} title={t('register.why_void')} choices={st.reasons.void_fired.map((x) => ({ value: x.code, label: x.label }))} onClose={close} onPick={(v) => void voidCheck(v)} />
      <ChoiceDialog open={dialog === 'comp'} title={t('register.why_comp')} choices={st.reasons.comp_over.map((x) => ({ value: x.code, label: x.label }))} onClose={close} onPick={(v) => void comp(v)} />
      <ChoiceDialog
        open={dialog === 'transfer'}
        title={t('register.transfer_to')}
        columns={2}
        choices={st.staff.filter((s) => s.id !== check?.staff).map((s) => ({ value: s.id, label: s.name, sub: s.role }))}
        onClose={close}
        onPick={(v) => (close(), void r.write('checks.transfer', { to_staff: v }).then((x) => x !== null && toast.success(t('register.transferred'))))}
      />
      <ChoiceDialog
        open={dialog === 'move'}
        title={t('register.move_table')}
        columns={3}
        choices={st.tables.filter((tb) => tb.id !== check?.table).map((tb) => ({ value: tb.id, label: tb.label, sub: tb.area_name, disabled: r.open.some((c) => c.table === tb.id) }))}
        onClose={close}
        onPick={(v) => (close(), void r.write('checks.move', { table: v }))}
      />
      <ChoiceDialog
        open={dialog === 'merge'}
        title={t('register.merge_into_this')}
        choices={r.open.filter((c) => c.id !== check?.id && c.paid_minor === 0).map((c) => ({ value: c.id, label: checkTitle(c), sub: [t('money.check_n', { n: c.number }), c.staff_name !== '' ? t('money.served_by', { name: c.staff_name }) : ''].filter((x) => x !== '').join(' · ') }))}
        onClose={close}
        onPick={(v) => (close(), void r.write('checks.merge', { from: v }))}
      />
      <ChoiceDialog
        open={dialog === 'split'}
        title={t('register.split')}
        choices={[
          ...(isTable ? [{ value: 'seat', label: t('register.split_by_seat') }] : []),
          { value: 'pay_even', label: t('register.split_evenly') },
          { value: 'pay_item', label: t('register.split_by_item') },
        ]}
        onClose={close}
        onPick={(v) => {
          close();
          if (v === 'seat') void r.write('checks.split', { by: 'seat' }).then((x) => x !== null && toast.success(t('register.split_done')));
          else setRegisterUi({ pane: 'pay', split: v === 'pay_even' ? 'even' : 'item' });
        }}
      />
    </section>
  );
}
