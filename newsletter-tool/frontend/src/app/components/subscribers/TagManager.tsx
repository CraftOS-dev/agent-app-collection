/** Every tag with how many people have it: rename in place, or take it off everyone. */
import { Pencil, Tag, Trash2 } from 'lucide-react';
import { toast } from '../../../kit/index.ts';
import { api } from '../../lib/api.ts';
import { count } from '../../lib/format.ts';
import { Button, Dialog, EditableText, Empty, IconButton, useConfirm } from '../ui.tsx';

export function TagManager({ open, onClose, tags, onRenamed, onRemoved }: { open: boolean; onClose: () => void; tags: { name: string; count: number }[]; onRenamed: (from: string, to: string) => void; onRemoved: (tag: string) => void }): React.JSX.Element | null {
  const [confirmEl, confirm] = useConfirm();
  const remove = async (t: { name: string; count: number }): Promise<void> => {
    const ok = await confirm(`It comes off ${count(t.count, 'person', 'people')}. They stay on the list.`, `Remove the tag “${t.name}”?`, 'Remove');
    if (!ok) return;
    api
      .removeTag(t.name)
      .then((r) => {
        toast.success(`Removed “${t.name}” from ${count(r.changed, 'person', 'people')}`);
        onRemoved(t.name);
      })
      .catch(() => undefined);
  };
  return (
    <Dialog open={open} onClose={onClose} title="Tags" width={480} footer={<Button onClick={onClose}>Done</Button>}>
      {tags.length === 0 ? (
        <Empty icon={Tag} title="No tags yet" />
      ) : (
        <ul className="-mx-1 flex max-h-[50vh] flex-col overflow-y-auto">
          {tags.map((t) => (
            <li key={t.name} className="flex items-center gap-2 px-1 py-1">
              <EditableText
                label={`Rename ${t.name}`}
                value={t.name}
                className="flex-1 border-transparent bg-transparent hover:border-[var(--nl-line)]"
                onSave={(v) => {
                  const to = v.trim();
                  if (to === '' || to === t.name) return;
                  api
                    .renameTag(t.name, to)
                    .then((r) => {
                      toast.success(`Renamed to “${to}” on ${count(r.changed, 'person', 'people')}`);
                      onRenamed(t.name, to);
                    })
                    .catch(() => undefined);
                }}
              />
              <IconButton icon={Pencil} label={`Edit the name of ${t.name}`} onClick={(e) => (e.currentTarget.parentElement?.querySelector('input') as HTMLInputElement | null)?.focus()} />
              <span className="nl-num w-[84px] shrink-0 text-right text-[12.5px] text-[var(--nl-muted)]">{count(t.count, 'person', 'people')}</span>
              <IconButton icon={Trash2} tone="danger" label={`Remove ${t.name}`} onClick={() => void remove(t)} />
            </li>
          ))}
        </ul>
      )}
      {confirmEl}
    </Dialog>
  );
}
