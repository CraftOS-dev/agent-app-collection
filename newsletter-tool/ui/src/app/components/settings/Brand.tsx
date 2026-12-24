/**
 * Settings > Brand: the colours, fonts, corners, width, header and logo every
 * issue starts from, beside a sample email drawn the way the server draws
 * one (lib_render.js). Changes save as you make them.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ImageUp, Trash2 } from 'lucide-react';
import { api } from '../../lib/api.ts';
import type { Design, Settings } from '../../lib/types.ts';
import { Button, Panel, Segmented, Spinner } from '../ui.tsx';
import { SavedMark, useAutosave } from './autosave.tsx';
import { FONT_STACK, FONT_WORD, mix } from './look.ts';

const COLOURS: { key: keyof Design; label: string }[] = [
  { key: 'background', label: 'Background' },
  { key: 'content', label: 'Content' },
  { key: 'text', label: 'Text' },
  { key: 'heading', label: 'Headings' },
  { key: 'link', label: 'Links' },
  { key: 'button', label: 'Button' },
  { key: 'button_text', label: 'Button text' },
];

const FONTS: Design['font'][] = ['sans', 'serif', 'mono', 'rounded'];

/** Shrink an image to at most `max` px wide/high in the browser (PNG keeps transparency). */
async function shrink(file: File, max: number): Promise<{ blob: Blob; width: number; height: number; name: string }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('This file is not an image the browser can read.'));
      i.src = url;
    });
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const width = Math.max(1, Math.round(img.naturalWidth * k));
    const height = Math.max(1, Math.round(img.naturalHeight * k));
    if (k === 1 && file.size < 400 * 1024 && /png|jpe?g|gif|webp/i.test(file.type)) return { blob: file, width, height, name: file.name };
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (ctx === null) throw new Error('Could not resize the image.');
    ctx.drawImage(img, 0, 0, width, height);
    const png = /png|gif|webp|svg/i.test(file.type);
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b === null ? reject(new Error('Could not resize the image.')) : resolve(b)), png ? 'image/png' : 'image/jpeg', 0.88));
    const base = file.name.replace(/\.[a-z0-9]+$/i, '') || 'logo';
    return { blob, width, height, name: `${base}.${png ? 'png' : 'jpg'}` };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function Slider({ label, value, min, max, step = 1, unit, onChange }: { label: string; value: number; min: number; max: number; step?: number; unit: string; onChange: (v: number) => void }): React.JSX.Element {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="flex items-baseline justify-between text-[12px] font-medium text-[var(--nl-ink-2)]">
        {label}
        <span className="nl-num font-normal text-[var(--nl-muted)]">
          {value} {unit}
        </span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ '--fill': `${((value - min) / (max - min)) * 100}%` } as React.CSSProperties}
        className="nl-focus h-4 w-full cursor-pointer appearance-none bg-transparent [&::-moz-range-thumb]:size-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border [&::-moz-range-thumb]:border-[var(--nl-line)] [&::-moz-range-thumb]:bg-[var(--nl-page)] [&::-moz-range-track]:h-1 [&::-moz-range-track]:rounded-full [&::-moz-range-track]:bg-[linear-gradient(to_right,var(--nl-ink-2)_var(--fill),var(--nl-active)_var(--fill))] [&::-webkit-slider-runnable-track]:h-1 [&::-webkit-slider-runnable-track]:rounded-full [&::-webkit-slider-runnable-track]:bg-[linear-gradient(to_right,var(--nl-ink-2)_var(--fill),var(--nl-active)_var(--fill))] [&::-webkit-slider-thumb]:-mt-1.5 [&::-webkit-slider-thumb]:size-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border [&::-webkit-slider-thumb]:border-[var(--nl-line)] [&::-webkit-slider-thumb]:bg-[var(--nl-page)] [&::-webkit-slider-thumb]:shadow-[var(--nl-shadow)]"
      />
    </label>
  );
}

function Swatch({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }): React.JSX.Element {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return (
    <div className="flex items-center gap-2.5">
      <label className="relative size-8 shrink-0 overflow-hidden rounded-[var(--nl-radius-sm)] ring-1 ring-[var(--nl-line)] shadow-[inset_0_0_0_1px_rgb(255_255_255/0.35)]" style={{ background: value }}>
        <input type="color" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 size-full cursor-pointer opacity-0" />
      </label>
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="text-[12px] text-[var(--nl-ink-2)]">{label}</span>
        <input
          aria-label={`${label} hex`}
          value={text}
          spellCheck={false}
          onChange={(e) => {
            const v = e.target.value.trim();
            setText(v);
            if (/^#[0-9a-f]{6}$/i.test(v)) onChange(v.toLowerCase());
          }}
          onBlur={() => setText(value)}
          className="w-full bg-transparent font-mono text-[12px] uppercase text-[var(--nl-muted)] outline-none focus:text-[var(--nl-ink)]"
        />
      </div>
    </div>
  );
}

export function BrandTab({ settings, onSaved }: { settings: Settings; onSaved: () => void }): React.JSX.Element {
  const auto = useAutosave<Design>(settings.brand, (changes) => api.saveSettings({ brand: changes }).then(onSaved), { ms: 400 });
  const d = auto.value ?? settings.brand;
  const [logoUrl, setLogoUrl] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const fileInput = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (d.logo === '') {
      setLogoUrl('');
      return;
    }
    let stale = false;
    void api
      .assets()
      .then((r) => {
        const a = r.assets.find((x) => x.id === d.logo);
        if (!stale) setLogoUrl(a?.url ?? '');
      })
      .catch(() => undefined);
    return () => {
      stale = true;
    };
  }, [d.logo]);

  const upload = (f: File): void => {
    setUploading(true);
    setUploadError('');
    shrink(f, 600)
      .then((s) => api.upload(s.blob, s.name, s.width, s.height, `${settings.newsletter_name || 'Newsletter'} logo`))
      .then((r) => {
        setLogoUrl(r.asset.url);
        auto.set({ logo: r.asset.id, ...(d.header === 'none' || d.header === 'name' ? { header: d.header === 'name' ? 'logo_name' : 'logo' } : {}) });
      })
      .catch((e: unknown) => {
        // The server's refusals already show as a toast.
        if ((e as { status?: number }).status === undefined) setUploadError((e as { message?: string }).message ?? 'Could not upload the image.');
      })
      .finally(() => setUploading(false));
  };

  return (
    <div className="grid grid-cols-[minmax(0,380px)_minmax(0,1fr)] items-start gap-5 max-lg:grid-cols-1">
      <Panel title="Brand" action={<SavedMark at={auto.savedAt} />}>
        <div className="flex flex-col gap-5">
          <section className="flex flex-col gap-2.5">
            <h3 className="text-[12px] font-medium text-[var(--nl-ink-2)]">Colours</h3>
            <div className="grid grid-cols-2 gap-x-3 gap-y-2.5">
              {COLOURS.map((c) => (
                <Swatch key={c.key} label={c.label} value={String(d[c.key])} onChange={(v) => auto.set({ [c.key]: v } as Partial<Design>)} />
              ))}
            </div>
          </section>

          <section className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <span className="text-[12px] font-medium text-[var(--nl-ink-2)]">Body font</span>
              <Segmented label="Body font" value={d.font} onChange={(v) => auto.set({ font: v })} options={FONTS.map((f) => ({ value: f, label: <span style={{ fontFamily: FONT_STACK[f] }}>{FONT_WORD[f]}</span> }))} />
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-[12px] font-medium text-[var(--nl-ink-2)]">Heading font</span>
              <Segmented label="Heading font" value={d.heading_font} onChange={(v) => auto.set({ heading_font: v })} options={FONTS.map((f) => ({ value: f, label: <span style={{ fontFamily: FONT_STACK[f] }}>{FONT_WORD[f]}</span> }))} />
            </div>
          </section>

          <section className="flex flex-col gap-3">
            <Slider label="Corners" value={d.radius} min={0} max={24} unit="px" onChange={(v) => auto.set({ radius: v })} />
            <Slider label="Content width" value={d.width} min={480} max={720} step={10} unit="px" onChange={(v) => auto.set({ width: v })} />
          </section>

          <section className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <span className="text-[12px] font-medium text-[var(--nl-ink-2)]">Header</span>
              <Segmented
                label="Header"
                value={d.header}
                onChange={(v) => auto.set({ header: v })}
                options={[
                  { value: 'none', label: 'None' },
                  { value: 'logo', label: 'Logo' },
                  { value: 'name', label: 'Name' },
                  { value: 'logo_name', label: 'Logo and name' },
                ]}
              />
            </div>
            <div className="flex items-center gap-3">
              <div className="flex h-14 w-24 shrink-0 items-center justify-center overflow-hidden rounded-[var(--nl-radius-sm)] ring-1 ring-inset ring-[var(--nl-hair)]" style={{ background: logoUrl !== '' ? d.content : 'var(--nl-sunken)' }}>
                {uploading ? <Spinner /> : logoUrl !== '' ? <img src={logoUrl} alt="Logo" className="max-h-12 max-w-[88px] object-contain" /> : <ImageUp size={18} aria-hidden className="text-[var(--nl-faint)]" />}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" icon={ImageUp} busy={uploading} onClick={() => fileInput.current?.click()}>
                  {d.logo !== '' ? 'Replace logo' : 'Upload logo'}
                </Button>
                {d.logo !== '' && (
                  <Button size="sm" variant="ghost" icon={Trash2} onClick={() => auto.set({ logo: '' })}>
                    Remove
                  </Button>
                )}
              </div>
              <input
                ref={fileInput}
                type="file"
                accept="image/png,image/jpeg,image/gif,image/webp"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f !== undefined) upload(f);
                }}
              />
            </div>
            {uploadError !== '' && <div className="text-[12.5px] text-[var(--nl-red)]">{uploadError}</div>}
            {d.logo !== '' && <Slider label="Logo width" value={d.logo_width} min={40} max={300} step={5} unit="px" onChange={(v) => auto.set({ logo_width: v })} />}
          </section>
        </div>
      </Panel>
      <div className="sticky top-4 max-lg:static">
        <EmailSample d={d} logoUrl={logoUrl} settings={settings} />
      </div>
    </div>
  );
}

/** A sample email with these brand values, drawn like lib_render.js draws one. */
export function EmailSample({ d, logoUrl, settings }: { d: Design; logoUrl: string; settings: Settings }): React.JSX.Element {
  const box = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const el = box.current;
    if (el === null) return;
    const fit = (): void => setScale(Math.min(1, (el.clientWidth - 2) / (d.width + 24)));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [d.width]);
  const font = FONT_STACK[d.font];
  const hfont = FONT_STACK[d.heading_font];
  const name = settings.newsletter_name || settings.sender_name;
  const muted = mix(d.text, d.background, 0.62);
  const footer = settings.footer_note.replace(/\{newsletter\}/g, name || 'your newsletter');
  const who = [settings.org_name, settings.org_address].filter((x) => x.trim() !== '').join(' · ');
  return (
    <div ref={box} className="overflow-hidden rounded-[var(--nl-radius)] border border-[var(--nl-hair)]" style={{ background: d.background }} aria-label="Sample email">
      <div style={{ zoom: scale, padding: '24px 12px', fontFamily: font, transition: 'background-color .2s' }}>
        <div style={{ width: d.width, maxWidth: '100%', margin: '0 auto', background: d.content, borderRadius: d.radius, transition: 'border-radius .15s, width .15s' }}>
          {d.header !== 'none' && ((d.header !== 'name' && logoUrl !== '') || (d.header !== 'logo' && name !== '')) && (
            <div style={{ padding: '28px 32px 8px', textAlign: 'center' }}>
              {(d.header === 'logo' || d.header === 'logo_name') && logoUrl !== '' && <img src={logoUrl} alt="" style={{ display: 'inline-block', width: d.logo_width, maxWidth: '100%', height: 'auto' }} />}
              {(d.header === 'name' || d.header === 'logo_name') && name !== '' && <div style={{ fontFamily: hfont, fontSize: 20, lineHeight: '26px', fontWeight: 700, color: d.heading, paddingTop: d.header === 'logo_name' && logoUrl !== '' ? 10 : 0 }}>{name}</div>}
            </div>
          )}
          <div style={{ height: 28 }} />
          <div style={{ padding: '0 32px 20px' }}>
            <div style={{ fontFamily: hfont, fontSize: 28, lineHeight: '35px', fontWeight: 700, color: d.heading }}>This week in the garden</div>
          </div>
          <div style={{ padding: '0 32px 20px', fontSize: 16, lineHeight: '26px', color: d.text }}>
            Thanks for reading. Here is what grew, what did not, and one small thing to try before the weekend.{' '}
            <span style={{ color: d.link, textDecoration: 'underline' }}>Read the full guide</span>.
          </div>
          <div style={{ padding: '0 32px 20px', fontSize: 16, lineHeight: '26px', color: d.text }}>See you next week.</div>
          <div style={{ padding: '0 32px 32px', textAlign: 'center' }}>
            <span style={{ display: 'inline-block', padding: '13px 26px', borderRadius: Math.min(d.radius, 24), background: d.button, color: d.button_text, fontWeight: 600, fontSize: 16, lineHeight: '20px' }}>Read more</span>
          </div>
        </div>
        <div style={{ width: d.width, maxWidth: '100%', margin: '0 auto', padding: '20px 32px 8px', fontSize: 12, lineHeight: '19px', color: muted, textAlign: 'center' }}>
          {footer !== '' && <div>{footer}</div>}
          {who !== '' && <div>{who}</div>}
          <div>
            <span style={{ textDecoration: 'underline' }}>Unsubscribe</span>
          </div>
        </div>
      </div>
    </div>
  );
}
