/** Add one person: email, names, tags, custom fields and how they agreed. */
import { useEffect, useState } from 'react';
import { CircleAlert, UserPlus } from 'lucide-react';
import { toast } from '../../../kit/index.ts';
import { api } from '../../lib/api.ts';
import { Button, Dialog, Field, Input, Notice } from '../ui.tsx';
import { FieldsEditor, TagField } from './shared.tsx';

export function AddDialog({ open, onClose, tags, fieldNames, onOpenPerson }: { open: boolean; onClose: () => void; tags: { name: string; count: number }[]; fieldNames: string[]; onOpenPerson: (id: string) => void }): React.JSX.Element | null {
  const [email, setEmail] = useState('');
  const [first, setFirst] = useState('');
  const [last, setLast] = useState('');
  const [tagList, setTagList] = useState<string[]>([]);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [consent, setConsent] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; id: string } | null>(null);
  useEffect(() => {
    if (!open) return;
    setEmail('');
    setFirst('');
    setLast('');
    setTagList([]);
    setFields({});
    setConsent('');
    setNote(null);
    setTouched(false);
  }, [open]);
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const [touched, setTouched] = useState(false);
  const submit = (): void => {
    if (!valid || busy) return;
    setBusy(true);
    api
      .addSubscriber({ email: email.trim(), first_name: first.trim(), last_name: last.trim(), tags: tagList, fields, ...(consent.trim() !== '' ? { consent: consent.trim() } : {}) })
      .then((r) => {
        if (r.note !== '') {
          setNote({ text: r.note, id: r.subscriber.id });
          return;
        }
        toast.success(`${r.created ? 'Added' : 'Updated'} ${r.subscriber.email}`);
        onClose();
      })
      .catch(() => undefined)
      .finally(() => setBusy(false));
  };
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Add subscriber"
      width={500}
      footer={
        note !== null ? (
          <>
            <Button onClick={onClose}>Close</Button>
            <Button variant="primary" onClick={() => onOpenPerson(note.id)}>
              Open their profile
            </Button>
          </>
        ) : (
          <>
            <Button onClick={onClose}>Cancel</Button>
            <Button variant="primary" icon={UserPlus} disabled={email.trim() === ''} busy={busy} onClick={() => (valid ? submit() : setTouched(true))}>
              Add subscriber
            </Button>
          </>
        )
      }
    >
      <form
        className="flex flex-col gap-3.5"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        {note !== null && (
          <Notice tone="amber" icon={CircleAlert}>
            {note.text}
          </Notice>
        )}
        <Field label="Email" hint={touched && email.trim() !== '' && !valid ? 'Not an email address' : undefined}>
          <Input type="email" autoFocus value={email} placeholder="ada@example.com" onChange={(e) => setEmail(e.target.value)} onBlur={() => setTouched(true)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="First name">
            <Input value={first} onChange={(e) => setFirst(e.target.value)} />
          </Field>
          <Field label="Last name">
            <Input value={last} onChange={(e) => setLast(e.target.value)} />
          </Field>
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-[12px] font-medium text-[var(--nl-ink-2)]">Tags</span>
          <TagField value={tagList} onChange={setTagList} suggestions={tags} label="Tags" placeholder="Type a tag, press Enter" />
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-[12px] font-medium text-[var(--nl-ink-2)]">Custom fields</span>
          <FieldsEditor value={fields} onCommit={setFields} live names={fieldNames} />
        </div>
        <Field label="How did they agree?">
          <Input value={consent} placeholder="Optional" onChange={(e) => setConsent(e.target.value)} />
        </Field>
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}
