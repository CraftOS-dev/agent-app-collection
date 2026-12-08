/**
 * Home, the frame: what is happening now first, then what needs a person,
 * then how the day is going. From the top:
 *   the setup checklist, leading Home until every step is done;
 *   the pulse (components/home/Pulse.tsx): today's figures in one row, each
 *     a door to its place (sales, covers, tables, kitchen, still to come);
 *   the lead panel (a module widget with slot 'hero'): the live floor, the
 *     whole room in its states, with the Floor's table actions in place;
 *   the panels in packed rows (LAYOUT, pack): Needs you (proposals from your
 *     AI agent, the items waiting for a person, the modules' Inbox sections;
 *     one tap each), Up next, the kitchen, sales by hour beside the briefing
 *     slot (your AI agent, until a module's widget with slot 'briefing' takes
 *     the place), then the rest.
 * A widget whose `useShow` answers false (nothing to show at this outlet) is
 * left out before anything is placed, so it takes no cell and no number, and
 * a row is always full. Panels are numbered 01, 02, 03 in the order they show.
 */
import { useMemo } from 'react';
import type { ComponentType } from 'react';
import { ArrowRight, Check, CheckCheck, ChevronRight } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { AskBox } from '../../components/shell/AgentPanel.tsx';
import type { Question } from '../../components/shell/AgentPanel.tsx';
import { sections, useShellCounts } from '../../components/shell/counts.ts';
import { resolve } from '../../components/shell/Frame.tsx';
import { Pulse } from '../../components/home/Pulse.tsx';
import { AgentMark, Count, PageBody, PageHeader, Panel, Spinner, StatusDot } from '../../components/ui.tsx';
import { allowed, useModules, useShell, useWho } from '../../lib/auth.tsx';
import type { HomeWidget, HomeWidgetProps, InboxItem, PageProps, RouteDef } from '../../lib/contract.ts';
import type { SetupStep } from '../../lib/types.ts';
import { ago } from '../../lib/format.ts';
import { has, t, tn } from '../../lib/i18n.ts';
import { useOp } from '../../lib/live.ts';
import { allRoutes, deviceView, homeWidgets } from '../../routes.tsx';
import { DEVICE_KINDS } from '../../lib/types.ts';
import type { InboxList } from '../inbox/index.tsx';

/** A hash link as a route ('#/settings/devices' to '/settings/devices'). */
function route(to: string): string {
  return to.replace(/^#/, '');
}

/** The setup steps this person can act on: the steps whose page exists and that they may open. */
function useSetupSteps(): SetupStep[] {
  const shell = useShell();
  const who = useWho();
  const shipped = useModules();
  const routes = useMemo(() => allRoutes(), []);
  // A device can be paired only once a module brings a device's job.
  const pairable = DEVICE_KINDS.some((k) => deviceView(k, shipped) !== null);
  return shell.business.setup.steps.filter((s) => {
    if (s.key === 'devices' && !pairable) return false;
    const found = resolve(route(s.to).split('?')[0] ?? '', routes);
    return found !== null && allowed(who, found.route.perm);
  });
}

function useSetupShown(): boolean {
  return useSetupSteps().length > 0;
}

/** The setup checklist: the steps whose page exists, done ones checked; the first open one is where to go. */
function SetupChecklist({ index }: HomeWidgetProps): React.JSX.Element | null {
  const steps = useSetupSteps();
  if (steps.length === 0) return null;
  const done = steps.filter((s) => s.done).length;
  const next = steps.find((s) => !s.done);
  return (
    <Panel index={index} label={t('home.setup')} aside={<span className="ro-label ro-num">{t('home.setup_n', { done, total: steps.length })}</span>} flush>
      <div className="mx-3.5 mb-1 h-[3px] overflow-hidden rounded-full bg-[var(--ro-line)]" aria-hidden>
        <div className="h-full rounded-full bg-[var(--ro-ink)] transition-[width] duration-200" style={{ width: `${(done / steps.length) * 100}%` }} />
      </div>
      <ol className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[repeat(auto-fit,minmax(180px,1fr))]">
        {steps.map((s, i) => {
          const current = next !== undefined && s.key === next.key;
          return (
            <li key={s.key} className="min-w-0 border-t border-[var(--ro-hair)] sm:[&:nth-child(-n+2)]:border-t-0 lg:border-t-0 lg:border-s lg:first:border-s-0">
              <a href={'#' + route(s.to)} className={cn('ro-focus ro-tap group flex h-full min-h-14 items-center gap-3 px-3.5 py-3 transition-colors hover:bg-[var(--ro-hover)]', current && 'bg-[var(--ro-sunk)]')}>
                <span className={cn('ro-mono flex size-6 shrink-0 items-center justify-center rounded-full border text-[10.5px]', s.done ? 'border-[var(--ro-good)] bg-[var(--ro-good)] text-[var(--ro-page)]' : current ? 'border-[var(--ro-ink)] text-[var(--ro-ink)]' : 'border-[var(--ro-line-2)] text-[var(--ro-muted)]')}>
                  {s.done ? <Check size={12} strokeWidth={3} aria-hidden /> : i + 1}
                </span>
                <span className={cn('ro-wrap min-w-0 flex-1 text-[13px]', s.done ? 'text-[var(--ro-muted)] line-through decoration-[var(--ro-line-2)]' : 'font-medium')}>{has(`home.step.${s.key}`) ? t(`home.step.${s.key}`) : s.label}</span>
                {!s.done && <ChevronRight size={14} aria-hidden className="shrink-0 text-[var(--ro-muted)] transition-colors group-hover:text-[var(--ro-ink)] rtl:-scale-x-100" />}
              </a>
            </li>
          );
        })}
      </ol>
    </Panel>
  );
}

interface NeedRow {
  key: string;
  title: string;
  to: string;
  count?: number | undefined;
  agent?: boolean | undefined;
  when?: string | undefined;
}

/** What waits for a person, one tap each (the Inbox in short). */
function NeedsYou({ index }: HomeWidgetProps): React.JSX.Element {
  const who = useWho();
  const counts = useShellCounts();
  const forYou = useOp<InboxList>('inbox.list', { view: 'for_you' }, ['proposals', 'agent_questions', 'notifications', 'alerts', 'inbox'], { name: 'inbox.list.for_you' });
  const rows: NeedRow[] = [];
  if (counts.proposals > 0) rows.push({ key: 'proposals', title: tn('home.proposals', counts.proposals), to: '/inbox', count: counts.proposals, agent: true });
  // Proposals count as one row above; the other items one row each.
  for (const s of forYou.data?.sections ?? []) for (const e of s.items) if (e.kind !== 'proposal') rows.push({ key: 'e' + e.id, title: e.title, to: e.to !== '' ? e.to.replace(/^#/, '') : '/inbox', when: e.when });
  const mod: InboxItem[] = [];
  for (const s of sections()) if (allowed(who, s.perm)) mod.push(...(counts.items[s.key] ?? []));
  for (const it of mod) rows.push({ key: 'm' + it.id, title: it.title, to: (it.link ?? '#/inbox').replace(/^#/, '') });
  if (counts.alerts > 0) rows.push({ key: 'alerts', title: tn('home.alerts', counts.alerts), to: '/inbox?view=alerts', count: counts.alerts });
  const shown = rows.slice(0, 7);
  return (
    <Panel index={index} label={t('home.needs')} aside={rows.length > 0 ? <a href="#/inbox" className="ro-focus ro-label ro-link hit rounded-[3px] hover:!text-[var(--ro-ink)]">{t('home.all_n', { n: rows.length })}</a> : undefined} flush className="h-full">
      {forYou.data === null && forYou.error === null ? (
        <div className="flex h-24 items-center justify-center text-[var(--ro-muted)]">
          <Spinner />
        </div>
      ) : shown.length === 0 ? (
        <div className="flex min-h-[132px] flex-col items-center justify-center gap-2 px-4 py-6 text-[var(--ro-muted)]">
          <CheckCheck size={18} aria-hidden />
          <span className="text-[13px] font-medium text-[var(--ro-ink-2)]">{t('home.all_clear')}</span>
        </div>
      ) : (
        <ul className="border-t border-[var(--ro-hair)]">
          {shown.map((r) => (
            <li key={r.key} className="border-b border-[var(--ro-hair)] last:border-b-0">
              <a href={'#' + r.to} className="ro-focus ro-tap group flex min-h-12 items-center gap-3 px-3.5 py-2 transition-colors hover:bg-[var(--ro-hover)]">
                {r.agent === true ? <AgentMark size={20} /> : <span aria-hidden className="mx-[7px] size-1.5 shrink-0 rounded-full bg-[var(--ro-ink-2)]" />}
                <span className="ro-wrap min-w-0 flex-1 text-[13px]">{r.title}</span>
                {r.count !== undefined && <Count n={r.count} tone={r.agent === true ? 'agent' : 'neutral'} />}
                {r.when !== undefined && r.when !== '' && <span className="ro-label shrink-0">{ago(r.when)}</span>}
                <ArrowRight size={13} aria-hidden className="shrink-0 text-[var(--ro-muted)] transition-colors group-hover:text-[var(--ro-ink)] rtl:-scale-x-100" />
              </a>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/** The briefing slot as the kernel fills it: your AI agent, ready to be asked, with its latest answer. */
function AgentBriefing({ index }: HomeWidgetProps): React.JSX.Element {
  const shell = useShell();
  const latest = useOp<{ questions: Question[] }>('questions.list', { limit: 1, status: 'answered' }, ['agent_questions'], { name: 'home.latest_answer' });
  const answer = latest.data?.questions[0] ?? null;
  return (
    <Panel index={index} label={t('home.briefing')} className="h-full" bodyClass="flex flex-col gap-3">
      <div className="flex items-center gap-2.5">
        <AgentMark size={28} working={shell.agent.open_asks > 0 ? true : undefined} />
        <div className="min-w-0 flex-1 leading-tight">
          <div className="text-[13px] font-semibold">{t('agent.name')}</div>
          <StatusDot tone={shell.agent.connected ? 'neutral' : 'faint'} label={shell.agent.connected ? (shell.agent.open_asks > 0 ? t('agent.working', { n: shell.agent.open_asks }) : t('agent.ready')) : t('agent.not_connected')} />
        </div>
      </div>
      {answer !== null && answer.answer !== '' && (
        <figure className="min-w-0">
          <figcaption className="ro-wrap text-[12px] text-[var(--ro-muted)]">{answer.question}</figcaption>
          <blockquote className="ro-wrap mt-1 line-clamp-5 text-[13px] leading-5 text-[var(--ro-ink-2)]">{answer.answer}</blockquote>
        </figure>
      )}
      <AskBox className="mt-auto" />
    </Panel>
  );
}

interface Place {
  key: string;
  order: number;
  span: number;
  component: ComponentType<HomeWidgetProps>;
  useShow?: (() => boolean) | undefined;
}

/**
 * Where Home puts a panel: its place in the reading order and its share of a
 * 12-column row. What needs a person and what comes next lead (Needs you, Up
 * next, the kitchen), then how the day is going (sales by hour beside the
 * briefing, the outlets, the week's bookings, labour), then the rest in
 * thirds and halves. A widget Home does not know keeps its own order and size.
 */
const LAYOUT: Record<string, { order: number; span: number }> = {
  my_shifts: { order: 8, span: 6 },
  needs: { order: 10, span: 4 },
  up_next: { order: 12, span: 4 },
  kitchen_now: { order: 14, span: 4 },
  incoming: { order: 16, span: 6 },
  'sales-by-hour': { order: 20, span: 8 },
  briefing: { order: 22, span: 4 },
  outlets: { order: 24, span: 12 },
  bookings: { order: 30, span: 12 },
  labour: { order: 32, span: 12 },
  safety_today: { order: 40, span: 4 },
  'channel-mix': { order: 42, span: 4 },
  'top-items': { order: 44, span: 4 },
  food_cost: { order: 50, span: 6 },
  price_movers: { order: 52, span: 6 },
  tenders: { order: 60, span: 6 },
  feedback: { order: 62, span: 6 },
};
const SIZE_SPAN: Record<HomeWidget['size'], number> = { wide: 12, narrow: 6, third: 4 };
/** Twelve columns from 1280 px (beside the sidebar that leaves about a thousand). */
const XL: Record<number, string> = {
  1: 'xl:col-span-1',
  2: 'xl:col-span-2',
  3: 'xl:col-span-3',
  4: 'xl:col-span-4',
  5: 'xl:col-span-5',
  6: 'xl:col-span-6',
  7: 'xl:col-span-7',
  8: 'xl:col-span-8',
  9: 'xl:col-span-9',
  10: 'xl:col-span-10',
  11: 'xl:col-span-11',
  12: 'xl:col-span-12',
};
/** Two columns on a tablet (768 to 1279 px): a half or less takes one, a wider panel both. */
const MD: Record<number, string> = { 1: 'md:col-span-1', 2: 'md:col-span-2' };

/**
 * The panels in rows of `cols` columns, in order, with no hole: a row that one
 * more panel would overflow is closed, and the room left in it is shared out
 * among its panels in proportion (a lone half takes the row, two thirds
 * become halves, a third and a half become five and seven).
 */
function pack(spans: number[], cols: number): number[] {
  const out: number[] = [];
  let row: number[] = [];
  const close = (): void => {
    if (row.length === 0) return;
    const sum = row.reduce((a, b) => a + b, 0);
    const scaled = row.map((x) => Math.max(1, Math.round((x * cols) / sum)));
    scaled[scaled.length - 1] = cols - scaled.slice(0, -1).reduce((a, b) => a + b, 0);
    out.push(...scaled);
    row = [];
  };
  for (const sp of spans) {
    const x = Math.min(cols, Math.max(1, sp));
    if (row.reduce((a, b) => a + b, 0) + x > cols) close();
    row.push(x);
  }
  close();
  return out;
}

/**
 * Home's body: the setup checklist while setup lasts, the pulse, the lead
 * panel (the floor) and the panels in packed rows, numbered in the order they
 * show. Every place's useShow runs here first, in the same order on every
 * render: HomePage keys this body by its places, so another list mounts anew.
 */
function Body({ lead, hero, places }: { lead: Place[]; hero: Place | null; places: Place[] }): React.JSX.Element {
  const leadShown = lead.filter((p) => (p.useShow === undefined ? true : p.useShow()));
  const heroShown = hero !== null && (hero.useShow === undefined ? true : hero.useShow());
  const shown = places.filter((p) => (p.useShow === undefined ? true : p.useShow()));
  const wide = pack(shown.map((p) => p.span), 12);
  const halves = pack(shown.map((p) => (p.span > 6 ? 2 : 1)), 2);
  let n = 0;
  const num = (): string => String(++n).padStart(2, '0');
  const Hero = hero?.component;
  return (
    <div className="flex flex-col gap-3">
      {leadShown.map((p) => {
        const W = p.component;
        return <W key={p.key} index={num()} />;
      })}
      <Pulse />
      {heroShown && Hero !== undefined && <Hero index={num()} />}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-12">
        {shown.map((p, i) => {
          const W = p.component;
          // The panel fills its cell, so the panels of a row end on one line.
          return (
            <div key={p.key} className={cn('flex min-w-0 flex-col [&>*]:flex-1', MD[halves[i] ?? 2], XL[wide[i] ?? 12])}>
              <W index={num()} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

function HomePage(_props: PageProps): React.JSX.Element {
  const who = useWho();
  const shell = useShell();
  const shipped = useModules();
  const widgets = useMemo(() => homeWidgets(shipped).filter((w) => allowed(who, w.perm)), [shipped, who]);
  const briefing = widgets.find((w) => w.slot === 'briefing');
  const heroW = widgets.find((w) => w.slot === 'hero');
  const lead: Place[] = [];
  if (!shell.business.setup.done) lead.push({ key: 'setup', order: 0, span: 12, component: SetupChecklist, useShow: useSetupShown });
  const hero: Place | null = heroW !== undefined ? { key: 'w.' + heroW.key, order: 0, span: 12, component: heroW.component, useShow: heroW.useShow } : null;
  const at = (key: string, order: number, size: HomeWidget['size']): { order: number; span: number } => LAYOUT[key] ?? { order: 100 + order, span: SIZE_SPAN[size] };
  const places: Place[] = [];
  for (const w of widgets) if (w.slot === undefined) places.push({ key: 'w.' + w.key, ...at(w.key, w.order ?? 100, w.size), component: w.component, useShow: w.useShow });
  places.push({ key: 'needs', ...at('needs', 30, 'narrow'), component: NeedsYou });
  places.push({ key: 'briefing', ...at('briefing', 40, briefing?.size ?? 'narrow'), component: briefing?.component ?? AgentBriefing, useShow: briefing?.useShow });
  places.sort((a, b) => a.order - b.order);
  const signature = [...lead, ...(hero !== null ? [hero] : []), ...places].map((p) => p.key).join('|');
  return (
    <>
      <PageHeader title={t('home.title')} />
      <PageBody>
        <Body key={signature} lead={lead} hero={hero} places={places} />
      </PageBody>
    </>
  );
}

export const routes: RouteDef[] = [{ path: '/home', page: HomePage, get title() { return t('home.title'); } }];

