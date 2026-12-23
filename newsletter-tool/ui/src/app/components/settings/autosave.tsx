/** Fields that save themselves a moment after you stop typing, with a quiet "Saved". */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { cn } from '../../../kit/index.ts';

export function useAutosave<T extends object>(
  server: T | null,
  save: (changes: Partial<T>) => Promise<unknown>,
  opts?: { ms?: number; invalid?: (v: T) => Partial<Record<keyof T, string>> },
): { value: T | null; set: (p: Partial<T>) => void; savedAt: number; problems: Partial<Record<keyof T, string>> } {
  const [value, setValue] = useState<T | null>(server);
  const dirty = useRef<Set<keyof T>>(new Set());
  const [savedAt, setSavedAt] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fade = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef<T | null>(server);
  const saveRef = useRef(save);
  saveRef.current = save;
  const invalidRef = useRef(opts?.invalid);
  invalidRef.current = opts?.invalid;
  const ms = opts?.ms ?? 700;

  const sig = JSON.stringify(server);
  useEffect(() => {
    if (server === null) return;
    // Take the server's copy, except for fields being edited here.
    setValue((v) => {
      if (v === null || dirty.current.size === 0) {
        latest.current = server;
        return server;
      }
      const next = { ...server } as T;
      for (const k of dirty.current) (next as Record<keyof T, unknown>)[k] = (v as Record<keyof T, unknown>)[k];
      latest.current = next;
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);

  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
      if (fade.current !== null) clearTimeout(fade.current);
    },
    [],
  );

  const flush = useCallback(() => {
    const v = latest.current;
    if (v === null || dirty.current.size === 0) return;
    const bad: Partial<Record<keyof T, string>> = invalidRef.current?.(v) ?? {};
    const changes: Partial<T> = {};
    for (const k of [...dirty.current]) {
      if (bad[k] !== undefined) continue;
      (changes as Record<keyof T, unknown>)[k] = (v as Record<keyof T, unknown>)[k];
      dirty.current.delete(k);
    }
    if (Object.keys(changes).length === 0) return;
    void saveRef
      .current(changes)
      .then(() => {
        setSavedAt(Date.now());
        if (fade.current !== null) clearTimeout(fade.current);
        fade.current = setTimeout(() => setSavedAt(0), 1800);
      })
      .catch(() => undefined);
  }, []);

  const set = useCallback(
    (p: Partial<T>) => {
      setValue((v) => {
        if (v === null) return v;
        const next = { ...v, ...p };
        latest.current = next;
        return next;
      });
      for (const k of Object.keys(p) as (keyof T)[]) dirty.current.add(k);
      if (timer.current !== null) clearTimeout(timer.current);
      timer.current = setTimeout(flush, ms);
    },
    [flush, ms],
  );

  const problems = value !== null ? (opts?.invalid?.(value) ?? {}) : {};
  return { value, set, savedAt, problems };
}

export function SavedMark({ at, className }: { at: number; className?: string }): React.JSX.Element {
  return (
    <span aria-live="polite" className={cn('flex items-center gap-1 text-[12px] font-normal normal-case tracking-normal text-[var(--nl-muted)] transition-opacity duration-300', at > 0 ? 'opacity-100' : 'opacity-0', className)}>
      <Check size={12} aria-hidden />
      Saved
    </span>
  );
}
