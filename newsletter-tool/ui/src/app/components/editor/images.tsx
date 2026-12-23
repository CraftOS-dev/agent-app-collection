/**
 * Images: an upload is resized in the browser (at most 1,200 px wide; PNG
 * when it has transparency, else JPEG at 0.86) and stored as an asset; blocks
 * keep the asset's id, never a data: URL. "Your images" picks one already
 * uploaded. Dropping a file on an image block uploads it there.
 */
import { useEffect, useRef, useState } from 'react';
import { ImagePlus, Images, Link2, Trash2, Upload } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { api } from '../../lib/api.ts';
import { bytes } from '../../lib/format.ts';
import type { Asset } from '../../lib/types.ts';
import { Bar, Button, Dialog, Empty, IconButton, Input } from '../ui.tsx';
import { cleanLink } from './model.ts';

const MAX_W = 1200;

async function decode(file: Blob): Promise<{ img: CanvasImageSource; w: number; h: number; close: () => void }> {
  if ('createImageBitmap' in window) {
    const bmp = await createImageBitmap(file);
    return { img: bmp, w: bmp.width, h: bmp.height, close: () => bmp.close() };
  }
  const url = URL.createObjectURL(file);
  const img = new Image();
  await new Promise<void>((ok, bad) => {
    img.onload = () => ok();
    img.onerror = () => bad(new Error('This file is not an image the browser can read.'));
    img.src = url;
  });
  return { img, w: img.naturalWidth, h: img.naturalHeight, close: () => URL.revokeObjectURL(url) };
}

function hasAlpha(ctx: CanvasRenderingContext2D, w: number, h: number): boolean {
  const data = ctx.getImageData(0, 0, w, h).data;
  const step = Math.max(4, Math.floor(data.length / 4 / 40000) * 4);
  for (let i = 3; i < data.length; i += step) if ((data[i] ?? 255) < 250) return true;
  return false;
}

/** The file made ready for email: resized and recompressed. */
export async function prepareImage(file: File): Promise<{ blob: Blob; name: string; width: number; height: number }> {
  if (!/^image\/(png|jpe?g|gif|webp)$/i.test(file.type)) throw new Error('Choose a PNG, JPEG, GIF or WebP image.');
  const src = await decode(file);
  try {
    // A small GIF keeps its animation.
    if (file.type === 'image/gif' && src.w <= MAX_W) return { blob: file, name: file.name, width: src.w, height: src.h };
    const scale = Math.min(1, MAX_W / src.w);
    const w = Math.max(1, Math.round(src.w * scale));
    const h = Math.max(1, Math.round(src.h * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (ctx === null) throw new Error('The browser could not resize this image.');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src.img, 0, 0, w, h);
    const alpha = file.type !== 'image/jpeg' && hasAlpha(ctx, w, h);
    const type = alpha ? 'image/png' : 'image/jpeg';
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, type, alpha ? undefined : 0.86));
    if (blob === null) throw new Error('The browser could not resize this image.');
    const base = file.name.replace(/\.[a-z0-9]+$/i, '') || 'image';
    return { blob, name: `${base}.${alpha ? 'png' : 'jpg'}`, width: w, height: h };
  } finally {
    src.close();
  }
}

export type UploadState = { stage: 'resizing' | 'uploading'; name: string; size: number } | { stage: 'error'; message: string } | null;

/** Upload a file; reports its stages. Resolves to the asset, or null when it failed (the state says why). */
export async function uploadImage(file: File, onState: (s: UploadState) => void): Promise<Asset | null> {
  try {
    onState({ stage: 'resizing', name: file.name, size: file.size });
    const p = await prepareImage(file);
    onState({ stage: 'uploading', name: p.name, size: p.blob.size });
    const r = await api.upload(p.blob, p.name, p.width, p.height);
    onState(null);
    return r.asset;
  } catch (err) {
    onState({ stage: 'error', message: (err as { message?: string }).message ?? 'The upload failed.' });
    return null;
  }
}

export function UploadProgress({ state, className }: { state: UploadState; className?: string }): React.JSX.Element | null {
  if (state === null) return null;
  if (state.stage === 'error') return <div className={cn('text-[12.5px] text-[var(--nl-red)]', className)}>{state.message}</div>;
  return (
    <div className={cn('flex w-full max-w-[280px] flex-col gap-1.5', className)}>
      <div className="flex items-center justify-between gap-2 text-[12px] text-[var(--nl-ink-2)]">
        <span className="truncate">{state.stage === 'resizing' ? `Resizing ${state.name}` : `Uploading ${state.name}`}</span>
        <span className="nl-num shrink-0 text-[var(--nl-muted)]">{bytes(state.size)}</span>
      </div>
      <Bar value={state.stage === 'resizing' ? 30 : 75} total={100} moving />
    </div>
  );
}

/** Pick a file from disk. */
export function pickFile(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/png,image/jpeg,image/gif,image/webp';
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.click();
  });
}

/** Your uploaded images as a grid of thumbnails; a click picks one. */
export function ImageLibrary({ open, onClose, onPick, onUploaded }: { open: boolean; onClose: () => void; onPick: (a: Asset) => void; onUploaded: (a: Asset) => void }): React.JSX.Element | null {
  const [list, setList] = useState<Asset[] | null>(null);
  const [state, setState] = useState<UploadState>(null);
  useEffect(() => {
    if (!open) return;
    setList(null);
    api
      .assets()
      .then((r) => setList(r.assets))
      .catch(() => setList([]));
  }, [open]);
  const upload = async (): Promise<void> => {
    const f = await pickFile();
    if (f === null) return;
    const a = await uploadImage(f, setState);
    if (a !== null) {
      onUploaded(a);
      onPick(a);
    }
  };
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Your images"
      width={720}
      footer={
        list !== null && list.length === 0 && state === null ? undefined : (
          <>
            <UploadProgress state={state} className="mr-auto" />
            <Button icon={Upload} onClick={() => void upload()} busy={state !== null && state.stage !== 'error'}>
              Upload
            </Button>
          </>
        )
      }
    >
      {list === null ? (
        <div className="grid grid-cols-4 gap-2 max-sm:grid-cols-2">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="nl-skeleton aspect-[4/3]" />
          ))}
        </div>
      ) : list.length === 0 ? (
        <Empty icon={Images} title="No images yet" action={<Button icon={Upload} onClick={() => void upload()}>Upload</Button>} />
      ) : (
        <div className="nl-scroll grid max-h-[56vh] grid-cols-4 gap-2 overflow-y-auto max-sm:grid-cols-2">
          {list.map((a) => (
            <button
              key={a.id}
              type="button"
              title={a.alt || a.name}
              onClick={() => onPick(a)}
              className="nl-focus group flex flex-col gap-1 rounded-[var(--nl-radius-sm)] border border-[var(--nl-hair)] p-1 text-left transition-colors hover:border-[var(--nl-ink-2)]"
            >
              <span className="flex aspect-[4/3] items-center justify-center overflow-hidden rounded-[calc(var(--nl-radius-sm)-2px)] bg-[var(--nl-canvas)]">
                <img src={a.url} alt={a.alt} loading="lazy" className="max-h-full max-w-full object-contain" />
              </span>
              <span className="truncate px-0.5 text-[11.5px] text-[var(--nl-ink-2)]">{a.name}</span>
              <span className="nl-num truncate px-0.5 text-[11px] text-[var(--nl-muted)]">
                {a.width} × {a.height} px · {bytes(a.bytes)}
              </span>
            </button>
          ))}
        </div>
      )}
    </Dialog>
  );
}

/**
 * An image block with no picture yet: drop a file, upload, pick from your
 * images, or paste a link.
 */
export function ImageDrop({ onAsset, onLink, onUploaded, compact }: { onAsset: (a: Asset) => void; onLink: (url: string) => void; onUploaded: (a: Asset) => void; compact?: boolean }): React.JSX.Element {
  const [state, setState] = useState<UploadState>(null);
  const [library, setLibrary] = useState(false);
  const [linking, setLinking] = useState(false);
  const [url, setUrl] = useState('');
  const [over, setOver] = useState(false);
  const busy = state !== null && state.stage !== 'error';
  const take = async (f: File | null): Promise<void> => {
    if (f === null) return;
    const a = await uploadImage(f, setState);
    if (a !== null) {
      onUploaded(a);
      onAsset(a);
    }
  };
  const linkOk = /^https?:\/\/\S+$/i.test(cleanLink(url));
  return (
    <div
      onDragOver={(e) => {
        if (!Array.from(e.dataTransfer.types).includes('Files')) return;
        e.preventDefault();
        e.stopPropagation();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        if (e.dataTransfer.files.length === 0) return;
        e.preventDefault();
        e.stopPropagation();
        setOver(false);
        void take(e.dataTransfer.files[0] ?? null);
      }}
      className={cn(
        'flex flex-col items-center justify-center gap-2.5 rounded-[6px] border border-dashed px-4 text-center font-[Inter_Variable,sans-serif] transition-colors',
        compact === true ? 'py-4' : 'py-7',
        over ? 'border-[var(--nl-accent)] bg-[color-mix(in_srgb,var(--nl-accent),transparent_92%)]' : 'border-[color-mix(in_srgb,currentColor,transparent_70%)] bg-[color-mix(in_srgb,currentColor,transparent_96%)]',
      )}
    >
      {busy || state?.stage === 'error' ? (
        <UploadProgress state={state} />
      ) : (
        <>
          <ImagePlus size={compact === true ? 18 : 22} strokeWidth={1.6} aria-hidden className="opacity-50" />
          <div className="text-[13px] font-medium opacity-80">Drop an image or choose one</div>
        </>
      )}
      {linking ? (
        <form
          className="flex w-full max-w-[340px] items-center gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            if (!linkOk) return;
            onLink(cleanLink(url));
            setLinking(false);
          }}
        >
          <Input autoFocus value={url} placeholder="https://…" aria-label="Image link" onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setLinking(false)} />
          <Button type="submit" variant="primary" size="sm" disabled={!linkOk}>
            Use
          </Button>
        </form>
      ) : (
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          <Button size="sm" icon={Upload} disabled={busy} onClick={() => void pickFile().then(take)}>
            Upload
          </Button>
          <Button size="sm" icon={Images} disabled={busy} onClick={() => setLibrary(true)}>
            Your images
          </Button>
          {/* The email's own text colour: the canvas stays light in dark mode. */}
          <Button size="sm" variant="ghost" icon={Link2} disabled={busy} onClick={() => setLinking(true)} className="!text-current opacity-80 hover:opacity-100">

            Paste a link
          </Button>
        </div>
      )}
      <ImageLibrary
        open={library}
        onClose={() => setLibrary(false)}
        onUploaded={onUploaded}
        onPick={(a) => {
          setLibrary(false);
          onAsset(a);
        }}
      />
    </div>
  );
}

/** A compact control for the right panel: the current image with Replace and Remove. */
export function ImageField({ src, onAsset, onClear, onUploaded, label }: { src: string; onAsset: (a: Asset) => void; onClear: () => void; onUploaded: (a: Asset) => void; label: string }): React.JSX.Element {
  const [library, setLibrary] = useState(false);
  const [state, setState] = useState<UploadState>(null);
  const busy = state !== null && state.stage !== 'error';
  const ref = useRef<HTMLDivElement | null>(null);
  return (
    <div ref={ref} className="flex flex-col gap-2">
      {src !== '' ? (
        <div className="flex h-24 items-center justify-center overflow-hidden rounded-[var(--nl-radius-sm)] border border-[var(--nl-hair)] bg-[var(--nl-canvas)]">
          <img src={src} alt={label} className="max-h-full max-w-full object-contain" />
        </div>
      ) : null}
      <UploadProgress state={state} />
      <div className="flex items-center gap-1.5">
        <Button
          size="sm"
          icon={Upload}
          disabled={busy}
          onClick={() =>
            void pickFile().then(async (f) => {
              if (f === null) return;
              const a = await uploadImage(f, setState);
              if (a !== null) {
                onUploaded(a);
                onAsset(a);
              }
            })
          }
        >
          Upload
        </Button>
        <Button size="sm" icon={Images} disabled={busy} onClick={() => setLibrary(true)}>
          Your images
        </Button>
        {src !== '' && <IconButton icon={Trash2} label="Remove the image" tone="danger" onClick={onClear} />}
      </div>
      <ImageLibrary
        open={library}
        onClose={() => setLibrary(false)}
        onUploaded={onUploaded}
        onPick={(a) => {
          setLibrary(false);
          onAsset(a);
        }}
      />
    </div>
  );
}
