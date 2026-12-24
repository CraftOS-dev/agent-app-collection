/**
 * A template shown as the email it makes, shrunk to a card: the real render
 * (templates.preview) in a sandboxed frame, loaded when the card scrolls into
 * view. Until then (or if it fails) the block outline stands in.
 */
import { useEffect, useRef, useState } from 'react';
import { cn } from '../../kit/index.ts';
import { api } from '../lib/api.ts';
import type { Template } from '../lib/types.ts';
import { Outline } from './NewIssue.tsx';

const WIDTH = 640;
const cache = new Map<string, string>();

export function EmailThumb({ t, height = 140, className }: { t: Template; height?: number; className?: string }): React.JSX.Element {
  const key = `${t.id}:${t.updated}`;
  const box = useRef<HTMLDivElement | null>(null);
  const [w, setW] = useState(0);
  const [html, setHtml] = useState<string | null>(cache.get(key) ?? null);
  useEffect(() => {
    const el = box.current;
    if (el === null) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    if (cache.has(key)) {
      setHtml(cache.get(key) ?? null);
      return;
    }
    const el = box.current;
    if (el === null) return;
    let gone = false;
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      api
        .templatePreview(t.id)
        .then((r) => {
          cache.set(key, r.html);
          if (!gone) setHtml(r.html);
        })
        .catch(() => undefined);
    });
    io.observe(el);
    return () => {
      gone = true;
      io.disconnect();
    };
  }, [key, t.id]);
  const scale = w > 0 ? w / WIDTH : 0.3;
  return (
    <div ref={box} aria-hidden className={cn('relative overflow-hidden rounded-[var(--nl-radius-sm)] bg-[var(--nl-canvas)]', className)} style={{ height }}>
      {html === null ? (
        <Outline outline={t.outline} className="h-full" />
      ) : (
        <iframe
          title=""
          srcDoc={html}
          sandbox=""
          tabIndex={-1}
          loading="lazy"
          className="nl-in pointer-events-none absolute left-0 top-0 origin-top-left border-0"
          style={{ width: WIDTH, height: height / scale, transform: `scale(${scale})` }}
        />
      )}
    </div>
  );
}
