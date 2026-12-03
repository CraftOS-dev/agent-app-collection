/**
 * A kitchen chit on a receipt roll (BUILD_SPEC 10): the order number big,
 * the table or name, order type, server and time, then every item in large
 * type with its modifiers, notes, the guest's allergy boxed (the dish's own
 * allergens only when the outlet shows them), paced start times and
 * VOID. Two modes: text (crisp, for printers with the menu's fonts) and
 * image (the chit drawn on a canvas at the roll's dot width, for printers
 * without the fonts of the script, such as Chinese, Japanese or Korean).
 * With auto=1 (a kitchen screen printing a new ticket) it prints once
 * drawn and tells the screen it is done. Boxes are outlines and rules are
 * dashes because the print sheet greys every border.
 */
import { useEffect, useRef, useState } from 'react';
import { FileImage, FileText } from 'lucide-react';
import { LoadError, Loading, Segmented } from '../../../components/ui.tsx';
import { allergyWords, modeLook } from '../../../components/kitchen/look.tsx';
import type { KItem, KTicket, TicketRead } from '../../../components/kitchen/types.ts';
import type { PageProps } from '../../../lib/contract.ts';
import { ms, time } from '../../../lib/format.ts';
import { t } from '../../../lib/i18n.ts';
import { allergenName } from '../../../lib/allergens.ts';
import { useOp } from '../../../lib/live.ts';
import { setQuery } from '../../../lib/router.ts';
import { usePaper } from '../index.tsx';

/** One printed line of the chit. */
interface Line {
  text: string;
  size: number;
  bold?: boolean | undefined;
  italic?: boolean | undefined;
  center?: boolean | undefined;
  indent?: number | undefined;
  strike?: boolean | undefined;
  boxed?: boolean | undefined;
  rule?: boolean | undefined;
  gap?: number | undefined;
}

function itemLines(it: KItem, names: Record<string, string>, now: number, dish: boolean): Line[] {
  const out: Line[] = [];
  const gone = it.state === 'void';
  out.push({ text: `${it.qty} x ${it.name}${it.seat > 0 ? '  ' + t('kitchen.seat', { n: it.seat }) : ''}${gone ? '  ' + t('kitchen.void') : ''}`, size: 22, bold: true, strike: gone, gap: 6 });
  for (const m of it.mods) out.push({ text: (m.qty > 1 ? `${m.qty} x ` : '') + m.label, size: 17, indent: 1, strike: gone });
  if (it.note !== '') out.push({ text: it.note, size: 16, italic: true, indent: 1, strike: gone });
  const allergy = allergyWords(it.allergy, names);
  if (allergy !== '' && !gone) out.push({ text: t('kitchen.chit_allergy', { list: allergy }), size: 16, bold: true, boxed: true, indent: 1 });
  if (dish && it.allergens.length > 0 && !gone) out.push({ text: t('kitchen.contains', { list: it.allergens.map((c) => allergenName(c, names[c])).join(', ') }), size: 13, indent: 1 });
  const at = ms(it.paced_until);
  if (at > now && !gone) out.push({ text: t('kitchen.chit_start', { time: time(it.paced_until) }), size: 15, italic: true, indent: 1 });
  return out;
}

/** The chit as lines, the same for text and image. */
function chitLines(r: TicketRead): Line[] {
  const tk: KTicket = r.ticket;
  const now = Date.now();
  const out: Line[] = [];
  out.push({ text: [r.outlet.name, tk.station_name].filter((x) => x !== '').join(' . '), size: 14, center: true });
  out.push({ text: String(tk.number), size: 46, bold: true, center: true, gap: 2 });
  const label = tk.table_label !== '' ? tk.table_label : tk.name;
  if (label !== '') out.push({ text: label, size: 24, bold: true, center: true });
  out.push({ text: [modeLook(tk.mode).label, tk.staff_name, time(tk.fired_at)].filter((x) => x !== '').join(' . '), size: 15, center: true });
  if (tk.rush) out.push({ text: t('kitchen.chit_rush'), size: 20, bold: true, center: true, boxed: true, gap: 4 });
  if (tk.recalled_at !== '') out.push({ text: t('kitchen.recalled'), size: 15, bold: true, center: true });
  out.push({ text: '', size: 8, rule: true });
  if (tk.note !== '') out.push({ text: tk.note, size: 17, italic: true, gap: 4 });
  const order = (c: string): number => r.courses[c]?.sort ?? 999;
  const items = [...tk.items].sort((a, b) => order(a.course) - order(b.course));
  const mixed = new Set(items.map((i) => i.course)).size > 1;
  let last: string | null = null;
  for (const it of items) {
    if (mixed && it.course !== last) out.push({ text: (r.courses[it.course]?.name ?? it.course).toUpperCase(), size: 14, bold: true, gap: 8 });
    last = it.course;
    out.push(...itemLines(it, r.allergens, now, r.show_dish_allergens === true));
  }
  out.push({ text: '', size: 8, rule: true, gap: 6 });
  out.push({ text: t('kitchen.chit_printed', { time: time(new Date().toISOString()) }), size: 12, center: true });
  return out;
}

function TextChit({ lines }: { lines: Line[] }): React.JSX.Element {
  return (
    <div className="ro-wrap" style={{ fontFamily: 'var(--ro-mono)' }}>
      {lines.map((l, i) =>
        l.rule === true ? (
          <div key={i} aria-hidden className="overflow-hidden whitespace-nowrap font-bold leading-none" style={{ marginTop: (l.gap ?? 0) + 4, marginBottom: 4 }}>
            {'- '.repeat(60)}
          </div>
        ) : (
          <div
            key={i}
            style={{
              fontSize: l.size * 0.62 + 'pt',
              fontWeight: l.bold === true ? 700 : 400,
              fontStyle: l.italic === true ? 'italic' : undefined,
              textAlign: l.center === true ? 'center' : undefined,
              paddingInlineStart: (l.indent ?? 0) * 12,
              textDecoration: l.strike === true ? 'line-through' : undefined,
              outline: l.boxed === true ? '2px solid #111' : undefined,
              outlineOffset: l.boxed === true ? -2 : undefined,
              padding: l.boxed === true ? '2px 6px' : undefined,
              marginTop: l.gap ?? 0,
              lineHeight: 1.25,
            }}
          >
            {l.text}
          </div>
        ),
      )}
    </div>
  );
}

/** Wrap text to a width on a canvas: by words, and by characters for scripts without spaces. */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const out: string[] = [];
  let line = '';
  const push = (piece: string): void => {
    const next = line + piece;
    if (ctx.measureText(next).width <= width || line === '') {
      if (ctx.measureText(next).width > width && line === '') {
        // One piece wider than the roll: break it by characters.
        let part = '';
        for (const ch of Array.from(piece)) {
          if (ctx.measureText(part + ch).width > width && part !== '') {
            out.push(part);
            part = ch;
          } else part += ch;
        }
        line = part;
        return;
      }
      line = next;
      return;
    }
    out.push(line.trimEnd());
    line = piece.trimStart();
  };
  for (const piece of text.split(/(\s+)/)) if (piece !== '') push(piece);
  if (line !== '') out.push(line);
  return out.length > 0 ? out : [''];
}

const FONT = 'system-ui, "Segoe UI", Roboto, "Microsoft YaHei", "PingFang SC", "Hiragino Sans", "Malgun Gothic", "Noto Sans CJK SC", sans-serif';

/** The chit drawn on a canvas at the roll's printable dots (576 on 80 mm, 384 on 58 mm at 203 dpi). */
function drawChit(lines: Line[], paper: '80' | '58'): string {
  const W = paper === '58' ? 384 : 576;
  const scale = W / 576;
  const pad = 6;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (ctx === null) return '';
  const fontOf = (l: Line): string => `${l.italic === true ? 'italic ' : 'normal '}${l.bold === true ? '700' : '400'} ${Math.round(l.size * 1.45 * scale)}px ${FONT}`;
  type Op = { y: number; h: number; l: Line; rows: string[]; lh: number };
  const ops: Op[] = [];
  let y = pad;
  for (const l of lines) {
    y += Math.round((l.gap ?? 0) * 1.4 * scale);
    if (l.rule === true) {
      ops.push({ y, h: 10, l, rows: [], lh: 0 });
      y += 14;
      continue;
    }
    ctx.font = fontOf(l);
    const indent = Math.round((l.indent ?? 0) * 22 * scale);
    const box = l.boxed === true ? 8 : 0;
    const rows = wrap(ctx, l.text, W - pad * 2 - indent - box * 2);
    const lh = Math.round(l.size * 1.45 * scale * 1.22);
    const h = rows.length * lh + box * 2;
    ops.push({ y, h, l, rows, lh });
    y += h + (l.boxed === true ? 6 : 2);
  }
  canvas.width = W;
  canvas.height = y + pad;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.textBaseline = 'top';
  for (const o of ops) {
    const l = o.l;
    if (l.rule === true) {
      ctx.fillStyle = '#000';
      for (let x = pad; x < W - pad; x += 14) ctx.fillRect(x, o.y + 4, 8, 3);
      continue;
    }
    ctx.font = fontOf(l);
    const indent = Math.round((l.indent ?? 0) * 22 * scale);
    const box = l.boxed === true ? 8 : 0;
    if (l.boxed === true) {
      ctx.fillStyle = '#000';
      ctx.fillRect(pad + indent, o.y, W - pad * 2 - indent, o.h);
    }
    ctx.fillStyle = l.boxed === true ? '#fff' : '#000';
    o.rows.forEach((row, i) => {
      const w = ctx.measureText(row).width;
      const x = l.center === true ? (W - w) / 2 : pad + indent + box;
      const ry = o.y + box + i * o.lh;
      ctx.fillText(row, x, ry);
      if (l.strike === true) ctx.fillRect(x, ry + o.lh * 0.45, w, Math.max(2, Math.round(3 * scale)));
    });
  }
  return canvas.toDataURL('image/png');
}

export function ChitPrint({ params, query }: PageProps): React.JSX.Element {
  const id = params['id'] ?? '';
  const paper = usePaper();
  const roll: '80' | '58' = paper === '58' ? '58' : '80';
  const image = query.get('mode') === 'image';
  const auto = query.get('auto') === '1';
  const live = useOp<TicketRead>('kitchen.ticket', { ticket: id }, [], { skip: id === '' });
  const [src, setSrc] = useState('');
  const printed = useRef(false);
  const data = live.data;

  useEffect(() => {
    if (data === null || !image) return;
    let alive = true;
    void document.fonts.ready.then(() => {
      if (alive) setSrc(drawChit(chitLines(data), roll));
    });
    return () => {
      alive = false;
    };
  }, [data, image, roll]);

  const ready = data !== null && (!image || src !== '');
  useEffect(() => {
    if (!auto || !ready || printed.current) return;
    printed.current = true;
    void document.fonts.ready.then(() => {
      window.setTimeout(() => {
        window.print();
        try {
          window.parent.postMessage('ro-chit-printed', '*');
        } catch {
          /* printed outside a frame */
        }
      }, 120);
    });
  }, [auto, ready]);

  if (data === null) return live.error !== null ? <LoadError message={live.error} onRetry={live.reload} /> : <Loading />;
  const lines = chitLines(data);
  return (
    <>
      <div className="ro-no-print mb-3 flex justify-center">
        <Segmented
          size="sm"
          value={image ? 'image' : 'text'}
          onChange={(v) => setQuery({ mode: v === 'image' ? 'image' : null })}
          label={t('kitchen.chits')}
          options={[
            { value: 'text', label: t('kitchen.chits_text'), icon: FileText },
            { value: 'image', label: t('kitchen.chits_image'), icon: FileImage },
          ]}
        />
      </div>
      {image ? src !== '' ? <img src={src} alt={t('kitchen.ticket_label', { n: data.ticket.number })} className="block w-full" /> : <Loading /> : <TextChit lines={lines} />}
    </>
  );
}
