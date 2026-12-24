/**
 * The left rail: the block types as tiles (a click adds one after the
 * selected block, or drag one onto the email) and this email's design: its
 * own colours, fonts, corners, width and header over the brand, each with a
 * way back to the brand.
 */
import { useRef } from 'react';
import { cn } from '../../../kit/index.ts';
import type { Design } from '../../lib/types.ts';
import { Select, Tabs } from '../ui.tsx';
import { useEditor } from './context.tsx';
import { ColorControl, Group, ResetButton, Slider, Stack } from './controls.tsx';
import { ImageField } from './images.tsx';
import { BLOCKS, COLOR_KEYS, FONT_WORD, FONTS } from './model.ts';
import type { ColorKey } from './model.ts';

export type RailTab = 'blocks' | 'design';

const COLOR_WORD: Record<ColorKey, string> = {
  background: 'Background',
  content: 'Email',
  text: 'Text',
  heading: 'Headings',
  link: 'Links',
  button: 'Buttons',
  button_text: 'Button text',
};

function Tiles(): React.JSX.Element {
  const ed = useEditor();
  const at = (): number => {
    const i = ed.selected === null ? -1 : ed.doc.blocks.findIndex((b) => b.id === ed.selected);
    return i < 0 ? ed.doc.blocks.length : i + 1;
  };
  return (
    <div className="grid grid-cols-2 gap-1.5 p-3">
      {BLOCKS.map((b) => (
        <button
          key={b.type}
          type="button"
          draggable
          onDragStart={(e) => {
            e.dataTransfer.setData('application/x-nl-block', b.type);
            e.dataTransfer.effectAllowed = 'copy';
          }}
          onClick={() => ed.insert(b.type, at())}
          className="nl-focus group flex h-[62px] flex-col items-center justify-center gap-1.5 rounded-[var(--nl-radius-sm)] border border-[var(--nl-hair)] bg-[var(--nl-page)] text-[12px] font-medium text-[var(--nl-ink-2)] transition-[border-color,box-shadow,color] hover:border-[var(--nl-line)] hover:text-[var(--nl-ink)] hover:shadow-[var(--nl-shadow)] active:cursor-grabbing"
        >
          <b.icon size={17} strokeWidth={1.7} aria-hidden className="text-[var(--nl-muted)] group-hover:text-[var(--nl-ink)]" />
          {b.label}
        </button>
      ))}
    </div>
  );
}

function DesignTab(): React.JSX.Element {
  const ed = useEditor();
  const { design: d, doc, brand } = ed;
  const own = (k: keyof Design): boolean => doc.design[k] !== undefined;
  const set = (k: keyof Design, v: string | number, key?: string): void => ed.change((x) => ({ ...x, design: { ...x.design, [k]: v } }), key);
  const reset = (...keys: (keyof Design)[]): void =>
    ed.change((x) => {
      const next = { ...x.design };
      for (const k of keys) delete next[k];
      return { ...x, design: next };
    });
  const anyOwn = Object.keys(doc.design).length > 0;
  const resetFor = (k: keyof Design): React.JSX.Element | undefined => (own(k) && brand !== null ? <ResetButton onClick={() => reset(k)} /> : undefined);
  const logoUrl = d.logo !== '' ? ed.assetUrl(d.logo) : '';
  return (
    <div className="flex flex-col">
      <Group title="Colours" aside={anyOwn ? <ResetButton label="Use the brand for all" onClick={() => reset(...(Object.keys(doc.design) as (keyof Design)[]))} /> : undefined}>
        {COLOR_KEYS.map((k) => (
          <div key={k} className="grid grid-cols-[84px_minmax(0,1fr)] items-center gap-2">
            <span className={cn('flex min-w-0 items-center gap-1.5 text-[12px] font-medium', own(k) ? 'text-[var(--nl-ink)]' : 'text-[var(--nl-ink-2)]')}>
              <span className="truncate">{COLOR_WORD[k]}</span>
              {own(k) && <span aria-label="Differs from the brand" title="Differs from the brand" className="size-1.5 shrink-0 rounded-full bg-[var(--nl-accent)]" />}
            </span>
            <ColorControl label={COLOR_WORD[k]} value={d[k]} onChange={(c) => set(k, c, `design:${k}`)} onReset={own(k) && brand !== null ? () => reset(k) : undefined} />
          </div>
        ))}
      </Group>
      <Group title="Text">
        <Stack label="Body font" aside={resetFor('font')}>
          <Select aria-label="Body font" value={d.font} onChange={(e) => set('font', e.target.value)}>
            {FONTS.map((f) => (
              <option key={f} value={f}>
                {FONT_WORD[f]}
              </option>
            ))}
          </Select>
        </Stack>
        <Stack label="Heading font" aside={resetFor('heading_font')}>
          <Select aria-label="Heading font" value={d.heading_font} onChange={(e) => set('heading_font', e.target.value)}>
            {FONTS.map((f) => (
              <option key={f} value={f}>
                {FONT_WORD[f]}
              </option>
            ))}
          </Select>
        </Stack>
      </Group>
      <Group title="Shape">
        <Stack label="Corners" aside={resetFor('radius')}>
          <Slider label="Corner radius" min={0} max={24} step={1} unit="px" value={d.radius} onChange={(v) => set('radius', v, 'design:radius')} />
        </Stack>
        <Stack label="Email width" aside={resetFor('width')}>
          <Slider label="Email width" min={480} max={720} step={10} unit="px" value={d.width} onChange={(v) => set('width', v, 'design:width')} />
        </Stack>
      </Group>
      <Group title="Header">
        <Stack label="Show" aside={resetFor('header')}>
          <Select aria-label="Header" value={d.header} onChange={(e) => set('header', e.target.value)}>
            <option value="none">Nothing</option>
            <option value="logo">Logo</option>
            <option value="name">Newsletter name</option>
            <option value="logo_name">Logo and name</option>
          </Select>
        </Stack>
        {(d.header === 'logo' || d.header === 'logo_name') && (
          <>
            <Stack label="Logo" aside={resetFor('logo')}>
              <ImageField label="Logo" src={logoUrl} onUploaded={ed.addAsset} onAsset={(a) => set('logo', a.id)} onClear={() => set('logo', '')} />
            </Stack>
            {d.logo !== '' && (
              <Stack label="Logo width" aside={resetFor('logo_width')}>
                <Slider label="Logo width" min={40} max={300} step={4} unit="px" value={d.logo_width} onChange={(v) => set('logo_width', v, 'design:logo_width')} />
              </Stack>
            )}
          </>
        )}
      </Group>
    </div>
  );
}

export function Rail({ tab, onTab }: { tab: RailTab; onTab: (t: RailTab) => void }): React.JSX.Element {
  const scroller = useRef<HTMLDivElement | null>(null);
  return (
    <div className="flex h-full min-h-0 flex-col">
      <Tabs<RailTab>
        className="px-4"
        value={tab}
        onChange={(t) => {
          onTab(t);
          scroller.current?.scrollTo({ top: 0 });
        }}
        options={[
          { value: 'blocks', label: 'Blocks' },
          { value: 'design', label: 'Design' },
        ]}
      />
      <div ref={scroller} className="nl-scroll min-h-0 flex-1 overflow-y-auto">
        {tab === 'blocks' ? <Tiles /> : <DesignTab />}
      </div>
    </div>
  );
}

