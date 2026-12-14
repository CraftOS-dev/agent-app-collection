/** Copy text to the clipboard with a short "Copied" tick. */
import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { toast } from '../../../kit/index.ts';
import { Button, IconButton } from '../ui.tsx';

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older browsers and some embedded views: a hidden textarea.
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

export function CopyButton({ text, label = 'Copy', icon }: { text: string; label?: string; icon?: boolean }): React.JSX.Element {
  const [done, setDone] = useState(false);
  const go = (): void => {
    void copyText(text).then((ok) => {
      if (!ok) {
        toast.error('Could not copy. Select the text and copy it yourself.');
        return;
      }
      setDone(true);
      setTimeout(() => setDone(false), 1400);
    });
  };
  if (icon === true) return <IconButton icon={done ? Check : Copy} label={done ? 'Copied' : label} onClick={go} className={done ? '!text-[var(--nl-green)]' : ''} />;
  return (
    <Button size="sm" icon={done ? Check : Copy} onClick={go} className={done ? '!text-[var(--nl-green)]' : ''}>
      {done ? 'Copied' : label}
    </Button>
  );
}
