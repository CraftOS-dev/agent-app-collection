/**
 * A QR code of a link (the pairing link of a new device, an e-receipt): drawn
 * from the data by the qrcode library as an image, black on white whatever
 * the theme so every camera reads it.
 */
import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { cn } from '../../../kit/index.ts';
import { Spinner } from '../ui.tsx';

export function Qr({ value, size = 168, label, className }: { value: string; size?: number | undefined; label: string; className?: string | undefined }): React.JSX.Element {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    QRCode.toDataURL(value, { margin: 1, width: size * 2, errorCorrectionLevel: 'M', color: { dark: '#000000', light: '#ffffff' } })
      .then((url) => {
        if (live) setSrc(url);
      })
      .catch(() => {
        if (live) setSrc(null);
      });
    return () => {
      live = false;
    };
  }, [value, size]);
  return (
    <span className={cn('inline-flex shrink-0 items-center justify-center rounded-[var(--ro-radius-sm)] border border-[var(--ro-line)] bg-white p-1.5', className)} style={{ width: size + 14, height: size + 14 }}>
      {src === null ? <Spinner /> : <img src={src} alt={label} width={size} height={size} style={{ imageRendering: 'pixelated' }} />}
    </span>
  );
}
