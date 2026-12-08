/**
 * Staff photos: a face for every person, read through staff.photo (a
 * protected file, fetched once with the session or the device and kept as an
 * object URL for the tab, keyed by the stored name, so a new photo loads
 * fresh). StaffAvatar shows the photo in a ring of the person's badge colour
 * (the colour that marks their tables), or their initials in it when there is
 * no photo. PhotoEdit sets or removes one: anyone their own, Team edit
 * anyone's.
 */
import { useEffect, useRef, useState } from 'react';
import { Camera, X } from 'lucide-react';
import { getPbClient } from '../../../kit/index.ts';
import { fetchRetry, op, opForm } from '../../lib/api.ts';
import { can, useWho } from '../../lib/auth.tsx';
import { staffColour } from '../../lib/colours.ts';
import { t } from '../../lib/i18n.ts';
import { changed } from '../../lib/live.ts';
import { shrinkPhoto } from '../menu/photo.ts';
import { Avatar, Button, toast } from '../ui.tsx';

const cache = new Map<string, string | null>();
const waiting = new Map<string, Promise<string | null>>();

function fetchPhoto(staff: string, file: string): Promise<string | null> {
  const key = `${staff}/${file}`;
  if (cache.has(key)) return Promise.resolve(cache.get(key) ?? null);
  let p = waiting.get(key);
  if (p === undefined) {
    const url = new URL(getPbClient().pb.buildURL('/api/ops/staff/photo'));
    url.searchParams.set('staff', staff);
    p = fetchRetry(url.toString())
      .then(async (res) => (res.ok ? URL.createObjectURL(await res.blob()) : res.status === 429 || res.status >= 500 ? undefined : null))
      .catch(() => undefined)
      .then((u) => {
        waiting.delete(key);
        if (u !== undefined) cache.set(key, u);
        return u ?? null;
      });
    waiting.set(key, p);
  }
  return p;
}

/** The photo's object URL, or undefined while loading or when the person has none (file = the stored name). */
export function useStaffPhoto(staff: string, file: string | null | undefined): string | undefined {
  const name = file ?? '';
  const [url, setUrl] = useState<string | undefined>(() => (name !== '' ? (cache.get(`${staff}/${name}`) ?? undefined) : undefined));
  useEffect(() => {
    if (name === '' || staff === '') {
      setUrl(undefined);
      return;
    }
    let live = true;
    void fetchPhoto(staff, name).then((u) => live && setUrl(u ?? undefined));
    return () => {
      live = false;
    };
  }, [staff, name]);
  return url;
}

/** A person: their photo in a ring of their badge colour, or their initials in that colour. */
export function StaffAvatar({ id, name, colour, photo, size = 28 }: { id: string; name: string; colour?: number | string | null | undefined; photo?: string | null | undefined; size?: number | undefined }): React.JSX.Element {
  const url = useStaffPhoto(id, photo);
  if (url === undefined) return <Avatar name={name} colour={colour} size={size} />;
  const ring = colour !== undefined && colour !== null && colour !== '' ? staffColour(colour, name) : 'var(--ro-line-2)';
  return <img src={url} alt="" aria-hidden className="shrink-0 rounded-full object-cover" style={{ width: size, height: size, boxShadow: `0 0 0 ${size >= 40 ? 2.5 : 1.75}px ${ring}` }} draggable={false} />;
}

/** Set or remove a person's photo: a large avatar with Add photo or Change and Remove (their own, or anyone with Team edit). */
export function PhotoEdit({ staff, onChanged }: { staff: { id: string; name: string; display_name?: string | undefined; colour: number; photo?: string | undefined }; onChanged?: (() => void) | undefined }): React.JSX.Element {
  const who = useWho();
  const mine = who.member?.staff === staff.id || who.staff?.id === staff.id;
  const canEdit = mine || can(who, 'team', 'edit');
  const input = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  // The file this sheet knows: the new one at once after a change (the list it came from reloads behind).
  const [file, setFile] = useState(staff.photo ?? '');
  useEffect(() => setFile(staff.photo ?? ''), [staff.photo]);
  const has = file !== '';
  const name = staff.display_name ?? staff.name;
  const done = (): void => {
    changed('staff');
    onChanged?.();
  };
  const choose = async (f: File): Promise<void> => {
    setBusy(true);
    try {
      const r = await opForm<{ photo: string }>('staff.set-photo', { staff: staff.id }, { photo: await shrinkPhoto(f, 600) });
      setFile(r.photo);
      toast.success(t('tm.photo.saved', { name }));
      done();
    } catch {
      /* the operation's own toast says why */
    } finally {
      setBusy(false);
    }
  };
  const remove = async (): Promise<void> => {
    setBusy(true);
    try {
      await op('staff.set-photo', { staff: staff.id, remove: true });
      setFile('');
      done();
    } catch {
      /* the operation's own toast says why */
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex items-center gap-3">
      <button type="button" disabled={!canEdit || busy} onClick={() => input.current?.click()} aria-label={has ? t('tm.photo.change') : t('tm.photo.add')} className="ro-focus group relative shrink-0 cursor-pointer rounded-full disabled:cursor-default">
        <StaffAvatar id={staff.id} name={name} colour={staff.colour} photo={file} size={56} />
        {canEdit && (
          <span aria-hidden className="absolute -bottom-0.5 -end-0.5 flex size-6 items-center justify-center rounded-full border border-[var(--ro-line)] bg-[var(--ro-raised)] text-[var(--ro-ink-2)] shadow-[var(--ro-shadow)] transition-colors group-hover:text-[var(--ro-ink)]">
            <Camera size={13} />
          </span>
        )}
      </button>
      {canEdit && (
        <div className="flex flex-wrap items-center gap-1.5">
          <Button size="sm" icon={Camera} busy={busy} onClick={() => input.current?.click()}>
            {has ? t('tm.photo.change') : t('tm.photo.add')}
          </Button>
          {has && (
            <Button size="sm" variant="ghost" icon={X} disabled={busy} onClick={() => void remove()}>
              {t('tm.photo.remove')}
            </Button>
          )}
        </div>
      )}
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f !== undefined) void choose(f);
        }}
      />
    </div>
  );
}
