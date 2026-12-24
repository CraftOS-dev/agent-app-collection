/** The email look the server draws (pb/pb_hooks/lib_render.js), for previews drawn in the browser. */
import type { Design } from '../../lib/types.ts';

export const FONT_STACK: Record<Design['font'], string> = {
  sans: "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif",
  serif: "Georgia,'Times New Roman',Times,serif",
  mono: "'SFMono-Regular',Menlo,Consolas,'Liberation Mono',monospace",
  rounded: "'Trebuchet MS','Segoe UI',Helvetica,Arial,sans-serif",
};

export const FONT_WORD: Record<Design['font'], string> = {
  sans: 'Sans',
  serif: 'Serif',
  mono: 'Mono',
  rounded: 'Rounded',
};

/** a over b by t (0..1), as the renderer mixes the footer grey. */
export function mix(a: string, b: string, t: number): string {
  const parse = (c: string): number[] => {
    const h = /^#[0-9a-f]{6}$/i.test(c) ? c : '#888888';
    return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  };
  const pa = parse(a);
  const pb = parse(b);
  return `#${pa.map((x, i) => Math.round((pb[i] ?? 0) + (x - (pb[i] ?? 0)) * t).toString(16).padStart(2, '0')).join('')}`;
}

export const DEFAULT_DESIGN: Design = {
  background: '#f4f4f5',
  content: '#ffffff',
  text: '#27272a',
  heading: '#18181b',
  link: '#ff4f18',
  button: '#ff4f18',
  button_text: '#ffffff',
  font: 'sans',
  heading_font: 'sans',
  width: 600,
  radius: 8,
  logo: '',
  logo_width: 120,
  header: 'none',
};
