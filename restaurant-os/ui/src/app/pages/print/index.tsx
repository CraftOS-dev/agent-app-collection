/**
 * The print frame for '#/print/...' routes (receipts, kitchen chits, X and Z
 * reports, purchase orders, labels): a quiet toolbar (Back, the paper, Open
 * in a new tab, Print) that never prints, then the page on its paper: an 80
 * or 58 mm receipt roll or an A4 sheet. Inside a host frame the browser's
 * print dialog may not open, so "Open in a new tab" comes first there.
 *
 * Module print pages are ordinary routes with frame: 'print' and `paper`
 * (the sizes the page fits, the first the default; a device's receipt-width
 * pref picks between 80 and 58). The page renders its content only, with
 * <PrintHead> and <PrintTable> for a consistent document, and reads the
 * paper with usePaper() to lay itself out.
 */
import { createContext, useContext, useEffect } from 'react';
import type { ReactNode } from 'react';
import { ArrowLeft, ExternalLink, Printer } from 'lucide-react';
import { Button, Segmented } from '../../components/ui.tsx';
import { useSession } from '../../lib/auth.tsx';
import type { Paper, RouteDef } from '../../lib/contract.ts';
import { t } from '../../lib/i18n.ts';
import { useRoute, setQuery } from '../../lib/router.ts';

export const routes: RouteDef[] = [];

const framed = (() => {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
})();

const PaperCtx = createContext<Paper>('a4');
/** The paper the print page is on ('80', '58' or 'a4'). */
export function usePaper(): Paper {
  return useContext(PaperCtx);
}

const WIDTH: Record<Paper, string> = { a4: '210mm', '80': '80mm', '58': '58mm' };
const PAD: Record<Paper, string> = { a4: '16mm 14mm', '80': '4mm 4mm', '58': '3mm 3mm' };
const PAGE_RULE: Record<Paper, string> = { a4: '@page { size: A4; margin: 16mm 14mm; }', '80': '@page { size: 80mm auto; margin: 0; }', '58': '@page { size: 58mm auto; margin: 0; }' };

export function PrintFrame({ children, title, paper }: { children: ReactNode; title: string; paper?: Paper[] | undefined }): React.JSX.Element {
  const route = useRoute();
  const session = useSession();
  const papers = paper !== undefined && paper.length > 0 ? paper : (['a4'] as Paper[]);
  const pref = session.shell?.who.device?.prefs.receipt_width;
  const asked = route.query.get('paper') as Paper | null;
  const fallback = pref !== undefined && papers.includes(String(pref) as Paper) ? (String(pref) as Paper) : (papers[0] ?? 'a4');
  const current: Paper = asked !== null && papers.includes(asked) ? asked : fallback;
  const roll = current !== 'a4';
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-ro-paper', current);
    const style = document.createElement('style');
    style.setAttribute('data-ro-page', '');
    style.textContent = PAGE_RULE[current];
    document.head.appendChild(style);
    document.title = `${title} · ${t('app.name')}`;
    return () => {
      root.removeAttribute('data-ro-paper');
      style.remove();
    };
  }, [current, title]);
  return (
    <PaperCtx.Provider value={current}>
      <div className="min-h-[100dvh] bg-[var(--ro-sunk)] text-[var(--ro-ink)] print:bg-white">
        <div className="ro-no-print sticky top-0 z-10 flex h-12 items-center gap-2 border-b border-[var(--ro-line)] bg-[var(--ro-page)] px-3 md:px-5">
          <Button variant="ghost" icon={ArrowLeft} onClick={() => (window.history.length > 1 ? window.history.back() : (window.location.hash = '#/home'))}>
            <span className="hidden sm:inline">{t('ui.back')}</span>
          </Button>
          <span className="ro-label min-w-0 flex-1 truncate text-center">{title}</span>
          {papers.length > 1 && <Segmented size="sm" value={current} onChange={(v) => setQuery({ paper: v })} label={t('print.paper')} options={papers.map((p) => ({ value: p, label: p === 'a4' ? 'A4' : `${p} mm` }))} />}
          <Button icon={ExternalLink} variant={framed ? 'primary' : 'default'} onClick={() => window.open(window.location.href, '_blank', 'noopener')}>
            <span className="hidden sm:inline">{t('print.new_tab')}</span>
          </Button>
          <Button icon={Printer} variant={framed ? 'default' : 'primary'} onClick={() => window.print()}>
            <span className="hidden sm:inline">{t('print.print')}</span>
          </Button>
        </div>
        <div className="overflow-x-auto px-2 py-4 md:py-8">
          <article
            className="ro-print-page ro-wrap mx-auto rounded-[var(--ro-radius-sm)] border border-[var(--ro-line)] bg-white text-[#111] shadow-[var(--ro-shadow)]"
            style={{ width: WIDTH[current], maxWidth: current === 'a4' ? '100%' : undefined, padding: PAD[current], minHeight: current === 'a4' ? '297mm' : undefined, fontSize: current === 'a4' ? 12 : current === '80' ? 12 : 11, lineHeight: 1.45, colorScheme: 'light', fontFamily: roll ? 'var(--ro-mono)' : undefined }}
          >
            {children}
          </article>
        </div>
      </div>
    </PaperCtx.Provider>
  );
}

/** The head of a printed document: who issues it (plain text), the document's name, a mono line of its number and day. */
export function PrintHead({ issuer, address, title, meta }: { issuer: string; address?: string | undefined; title: string; meta?: ReactNode }): React.JSX.Element {
  const paper = usePaper();
  if (paper !== 'a4')
    return (
      <header className="mb-3 border-b border-dashed border-[#999] pb-2 text-center">
        <div className="text-[13px] font-semibold">{issuer}</div>
        {address !== undefined && address !== '' && <div className="whitespace-pre-line text-[10.5px] text-[#444]">{address}</div>}
        <div className="mt-1 text-[12px] font-semibold uppercase tracking-[0.06em]">{title}</div>
        {meta !== undefined && <div className="text-[10.5px] text-[#444]">{meta}</div>}
      </header>
    );
  return (
    <header className="mb-6 flex items-start justify-between gap-6 border-b border-[#bbb] pb-4">
      <div className="min-w-0">
        <div className="text-[15px] font-semibold">{issuer}</div>
        {address !== undefined && address !== '' && <div className="mt-0.5 whitespace-pre-line text-[12px] text-[#555]">{address}</div>}
      </div>
      <div className="text-end">
        <div className="text-[15px] font-semibold">{title}</div>
        {meta !== undefined && <div className="ro-mono mt-0.5 text-[10.5px] uppercase tracking-[0.08em] text-[#555]">{meta}</div>}
      </div>
    </header>
  );
}

/** A document table: hairlines, mono figures at the end. Every column keeps its heading, on a receipt roll too (smaller there), so no figure prints bare. */
export function PrintTable({ head, rows, foot }: { head: { label: string; end?: boolean | undefined }[]; rows: ReactNode[][]; foot?: ReactNode[] | undefined }): React.JSX.Element {
  const paper = usePaper();
  const roll = paper !== 'a4';
  return (
    <table className="w-full table-fixed border-collapse">
      <thead>
        <tr>
          {head.map((h, i) => (
            <th key={i} className={`ro-mono border-b border-[#999] font-medium uppercase text-[#555] ${roll ? 'py-1 text-[8.5px] tracking-[0.04em]' : 'py-1.5 text-[10.5px] tracking-[0.08em]'} ${h.end === true ? 'text-end' : 'text-start'}`}>
              {h.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>
            {r.map((c, j) => (
              <td key={j} className={`py-1 align-top ${roll ? '' : 'border-b border-[#e3e3e3] py-1.5'} ${head[j]?.end === true ? 'ro-mono ro-num whitespace-nowrap text-end' : ''}`}>
                {c}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
      {foot !== undefined && (
        <tfoot>
          <tr>
            {foot.map((c, j) => (
              <td key={j} className={`border-t ${roll ? 'border-dashed' : ''} border-[#999] py-1.5 font-semibold ${head[j]?.end === true ? 'ro-mono ro-num text-end' : ''}`}>
                {c}
              </td>
            ))}
          </tr>
        </tfoot>
      )}
    </table>
  );
}
