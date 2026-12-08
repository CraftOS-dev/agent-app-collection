/**
 * Printing a chit from a kitchen screen without leaving it: the chit's
 * print view (#/print/kitchen/ticket/<id>) loads in a hidden frame, prints
 * itself (auto=1) and tells this page it is done. A browser started for
 * kiosk printing prints without a dialog; otherwise the print dialog opens.
 */

const FRAME_TTL_MS = 90_000;

export function chitHref(ticket: string, paper: '58' | '80', image: boolean, auto: boolean): string {
  const q = new URLSearchParams({ paper });
  if (image) q.set('mode', 'image');
  if (auto) q.set('auto', '1');
  return `#/print/kitchen/ticket/${ticket}?${q.toString()}`;
}

export function printChit(ticket: string, paper: '58' | '80', image: boolean): void {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  frame.style.cssText = 'position:fixed;inset-inline-end:0;bottom:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none;';
  const done = (e: MessageEvent): void => {
    if (e.source !== frame.contentWindow || e.data !== 'ro-chit-printed') return;
    cleanup();
  };
  const cleanup = (): void => {
    window.removeEventListener('message', done);
    window.setTimeout(() => frame.remove(), 1000);
  };
  window.addEventListener('message', done);
  window.setTimeout(cleanup, FRAME_TTL_MS);
  frame.src = window.location.pathname + window.location.search + chitHref(ticket, paper, image, true);
  document.body.appendChild(frame);
}
