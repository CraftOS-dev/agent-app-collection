/**
 * Item photos are protected files: fetched once with the session or the
 * device (items.photo) and kept as object URLs for this tab, keyed by the
 * stored file name (a new photo has a new name, so it loads fresh).
 */
import { useEffect, useState } from 'react';
import { getPbClient } from '../../../kit/index.ts';
import { fetchRetry } from '../../lib/api.ts';

const cache = new Map<string, string | null>();
const waiting = new Map<string, Promise<string | null>>();

function fetchPhoto(item: string, file: string): Promise<string | null> {
  const key = `${item}/${file}`;
  if (cache.has(key)) return Promise.resolve(cache.get(key) ?? null);
  let p = waiting.get(key);
  if (p === undefined) {
    const url = new URL(getPbClient().pb.buildURL('/api/ops/items/photo'));
    url.searchParams.set('item', item);
    p = fetchRetry(url.toString())
      .then(async (res) => (res.ok ? URL.createObjectURL(await res.blob()) : res.status === 429 || res.status >= 500 ? undefined : null))
      .catch(() => undefined)
      .then((u) => {
        waiting.delete(key);
        // A busy server is asked again next time; "no photo" is kept.
        if (u !== undefined) cache.set(key, u);
        return u ?? null;
      });
    waiting.set(key, p);
  }
  return p;
}

/** The photo's object URL, or undefined while loading or when the item has none (file = the stored name, '' for none). */
export function useItemPhoto(item: string, file: string | null | undefined): string | undefined {
  const name = file ?? '';
  const [url, setUrl] = useState<string | undefined>(() => (name !== '' ? (cache.get(`${item}/${name}`) ?? undefined) : undefined));
  useEffect(() => {
    if (name === '' || item === '') {
      setUrl(undefined);
      return;
    }
    let live = true;
    void fetchPhoto(item, name).then((u) => live && setUrl(u ?? undefined));
    return () => {
      live = false;
    };
  }, [item, name]);
  return url;
}

/** A photo chosen on this device, made small before upload (at most 900 px, JPEG). */
export async function shrinkPhoto(file: File, max = 900): Promise<File> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    if (scale === 1 && file.size < 600_000) return file;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    const ctx = canvas.getContext('2d');
    if (ctx === null) return file;
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
    if (blob === null) return file;
    return new File([blob], file.name.replace(/\.[a-z0-9]+$/i, '') + '.jpg', { type: 'image/jpeg' });
  } catch {
    return file;
  }
}
