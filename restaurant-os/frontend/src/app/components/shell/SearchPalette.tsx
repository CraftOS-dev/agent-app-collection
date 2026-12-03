/**
 * Search everything at once (Ctrl K): what the modules register with the
 * server's search (search.query: staff, outlets, devices, menu items, guests,
 * checks...), the app's places, and "Ask your AI agent" with what was typed.
 * Arrow keys move, Enter opens.
 */
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type { LucideIcon } from 'lucide-react';
import { Armchair, ArrowRight, FileText, LayoutGrid, MonitorSmartphone, Receipt, ReceiptText, Search, Sparkle, Store, User, Utensils } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { op } from '../../lib/api.ts';
import { allowed, useModules, useWho } from '../../lib/auth.tsx';
import { has, t } from '../../lib/i18n.ts';
import { humanize } from '../../lib/format.ts';
import { useRoute } from '../../lib/router.ts';
import { places } from '../../routes.tsx';
import { Kbd, Spinner } from '../ui.tsx';
import { askAgent } from './AgentPanel.tsx';

/** One search result (search.query). `to` is a hash route. */
export interface SearchHit {
  kind: string;
  id: string;
  label: string;
  sub: string;
  to: string;
}

/** An icon for every kind the modules register (search_<module>.js); FileText only for a kind added later without one. */
const KIND_ICON: Record<string, LucideIcon> = { staff: User, member: User, members: User, outlet: Store, outlets: Store, device: MonitorSmartphone, devices: MonitorSmartphone, item: Utensils, category: LayoutGrid, check: Receipt, sale: ReceiptText, table: Armchair };

let opener: (() => void) | null = null;
export function openSearch(): void {
  opener?.();
}

interface Row {
  key: string;
  group: string;
  icon: LucideIcon;
  title: string;
  sub: string;
  run: () => void;
  agent?: boolean | undefined;
}

function groupLabel(kind: string): string {
  return has(`search.kind.${kind}`) ? t(`search.kind.${kind}`) : humanize(kind);
}

export function SearchPalette(): React.JSX.Element | null {
  const who = useWho();
  const shipped = useModules();
  const { path } = useRoute();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [at, setAt] = useState(0);
  useEffect(() => {
    opener = () => setOpen(true);
    const k = (e: KeyboardEvent): void => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', k);
    return () => {
      opener = null;
      window.removeEventListener('keydown', k);
    };
  }, []);
  useEffect(() => {
    if (!open) {
      setQ('');
      setHits(null);
      return;
    }
    if (q.trim().length < 2) {
      setHits(null);
      return;
    }
    const ctrl = new AbortController();
    setLoading(true);
    const timer = setTimeout(() => {
      op<SearchHit[]>('search.query', { q: q.trim() }, { signal: ctrl.signal, quiet: true })
        .then((r) => {
          setHits(Array.isArray(r) ? r : []);
          setAt(0);
        })
        .catch(() => setHits([]))
        .finally(() => setLoading(false));
    }, 150);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [q, open]);

  const rows = useMemo<Row[]>(() => {
    const n = q.trim().toLowerCase();
    const go = (link: string) => (): void => {
      window.location.hash = link.startsWith('#') ? link.slice(1) : link;
      setOpen(false);
    };
    const pageRows: Row[] = [...places(shipped), { module: 'settings', label: t('nav.settings'), icon: FileText, to: '/settings', perm: 'signed' }]
      .filter((p) => allowed(who, p.perm) && (n === '' || p.label.toLowerCase().includes(n)))
      .map((p) => ({ key: 'p' + p.module, group: t('search.pages'), icon: p.icon, title: p.label, sub: '', run: go(p.to) }));
    const found: Row[] = (hits ?? []).map((h) => ({ key: h.kind + h.id, group: groupLabel(h.kind), icon: KIND_ICON[h.kind] ?? FileText, title: h.label, sub: h.sub, run: go(h.to) }));
    const ask: Row[] =
      n.length >= 3
        ? [
            {
              key: 'ask',
              group: t('agent.name'),
              icon: Sparkle,
              title: t('search.ask', { q: q.trim() }),
              sub: '',
              agent: true,
              run: () => {
                void askAgent(q, path);
                setOpen(false);
              },
            },
          ]
        : [];
    return [...found, ...(n === '' ? pageRows : pageRows.slice(0, 4)), ...ask];
  }, [hits, q, who, path, shipped]);

  if (!open) return null;
  let lastGroup = '';
  return createPortal(
    <div className="ro-scrim fixed inset-0 z-[85] flex justify-center p-3 pt-[10vh] sm:p-4 sm:pt-[12vh]" onPointerDown={(e) => e.target === e.currentTarget && setOpen(false)}>
      <div role="dialog" aria-modal="true" aria-label={t('search.open')} className="ro-dialog flex h-fit max-h-[72vh] w-[min(96vw,620px)] flex-col overflow-hidden rounded-[calc(var(--ro-radius)*1.5)] border border-[var(--ro-line)] bg-[var(--ro-raised)] text-[var(--ro-ink)] shadow-[var(--ro-shadow-lg)]">
        <div className="flex items-center gap-3 border-b border-[var(--ro-line)] px-4">
          {loading ? <Spinner size={16} className="text-[var(--ro-muted)]" /> : <Search size={16} className="text-[var(--ro-muted)]" aria-hidden />}
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setOpen(false);
              else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setAt((i) => Math.min(rows.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setAt((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter') rows[at]?.run();
            }}
            placeholder={t('search.placeholder')}
            aria-label={t('search.open')}
            className="h-12 min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-[var(--ro-muted)]"
          />
          <Kbd>Esc</Kbd>
        </div>
        <div className="ro-scroll min-h-0 overflow-y-auto p-1.5">
          {q.trim().length >= 2 && hits !== null && hits.length === 0 && !loading && <p className="px-3 py-3 text-[12px] text-[var(--ro-muted)]">{t('search.nothing', { q: q.trim() })}</p>}
          {rows.map((r, i) => {
            const head = r.group !== lastGroup;
            lastGroup = r.group;
            const Icon = r.icon;
            return (
              <div key={r.key}>
                {head && <div className="ro-label px-2.5 pb-1 pt-2.5">{r.group}</div>}
                <button type="button" onMouseEnter={() => setAt(i)} onClick={r.run} className={cn('ro-focus flex w-full items-center gap-3 rounded-[var(--ro-radius-sm)] px-2.5 py-1.5 text-start', i === at ? 'bg-[var(--ro-hover)]' : '')}>
                  <span className={cn('flex size-[26px] shrink-0 items-center justify-center rounded-[6px]', r.agent === true ? 'bg-[var(--ro-agent)] text-[var(--ro-agent-ink)]' : 'border border-[var(--ro-line)] bg-[var(--ro-sunk)] text-[var(--ro-ink-2)]')}>
                    <Icon size={14} aria-hidden />
                  </span>
                  <span className="flex min-w-0 flex-1 items-baseline gap-2">
                    <span className="ro-wrap min-w-0 text-[13px]">{r.title}</span>
                    {r.sub !== '' && <span className="min-w-0 truncate text-[12px] text-[var(--ro-muted)]">{r.sub}</span>}
                  </span>
                  {i === at && <ArrowRight size={14} aria-hidden className="shrink-0 text-[var(--ro-muted)] rtl:-scale-x-100" />}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>,
    document.body,
  );
}
