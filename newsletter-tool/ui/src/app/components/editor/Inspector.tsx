/**
 * The right panel: the selected block's settings, or with nothing selected
 * the issue's own (who gets it, the sender, the web copy, private notes),
 * a template's name, or the welcome email's sender.
 */
import { useEffect, useState } from 'react';
import { ArrowLeftRight, Copy, Plus, Trash2, Users, X } from 'lucide-react';
import { api } from '../../lib/api.ts';
import { useApp } from '../../lib/context.tsx';
import { count } from '../../lib/format.ts';
import type { Audience, Block, Segment } from '../../lib/types.ts';
import { Button, IconButton, Input, Segmented, Select, Skeleton, Textarea, Toggle } from '../ui.tsx';
import { useEditor } from './context.tsx';
import { AlignControl, ColorControl, Group, LinkInput, Slider, Stack, TagPicker } from './controls.tsx';
import { ImageField } from './images.tsx';
import { blockMeta, NETWORK_LABEL, NETWORKS } from './model.ts';

type B<T extends Block['type']> = Extract<Block, { type: T }>;

function isEmail(v: string): boolean {
  return v.trim() === '' || /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(v.trim());
}

function EmailInput({ value, onChange, placeholder, label }: { value: string; onChange: (v: string) => void; placeholder: string; label: string }): React.JSX.Element {
  const bad = !isEmail(value);
  return <Input aria-label={label} aria-invalid={bad} title={bad ? 'Not an email address' : undefined} type="email" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} className={bad ? '!border-[var(--nl-red)]' : undefined} />;
}

/* ------------------------------------------------------- block settings */

function BlockSettings({ b, onClose }: { b: Block; onClose?: (() => void) | undefined }): React.JSX.Element {
  const ed = useEditor();
  const { design: d } = ed;
  const set = <T extends Block>(fn: (x: T) => T, key?: string): void => ed.setBlock(b.id, (x) => fn(x as T), key === undefined ? undefined : `${b.id}:${key}`);
  const meta = blockMeta(b.type);
  return (
    <div className="flex flex-col">
      <div className="flex h-12 shrink-0 items-center gap-2 border-b border-[var(--nl-hair)] px-4">
        <meta.icon size={15} aria-hidden className="text-[var(--nl-muted)]" />
        <h2 className="min-w-0 flex-1 truncate text-[13.5px] font-semibold">{meta.label}</h2>
        <IconButton
          icon={X}
          label="Done"
          onClick={() => {
            ed.select(null);
            onClose?.();
          }}
        />
      </div>
      {b.type === 'heading' && (
        <Group title="Heading">
          <Stack label="Size">
            <Segmented<string> label="Size" value={String(b.level)} onChange={(v) => set<B<'heading'>>((x) => ({ ...x, level: Number(v) as 1 | 2 | 3 }))} options={[{ value: '1', label: 'Large' }, { value: '2', label: 'Medium' }, { value: '3', label: 'Small' }]} />
          </Stack>
          <Stack label="Alignment">
            <AlignControl value={b.align ?? 'left'} onChange={(a) => set<B<'heading'>>((x) => ({ ...x, align: a }))} />
          </Stack>
        </Group>
      )}
      {b.type === 'text' && (
        <Group title="Text">
          <Stack label="Size">
            <Segmented<B<'text'>['size']> label="Size" value={b.size} onChange={(v) => set<B<'text'>>((x) => ({ ...x, size: v }))} options={[{ value: 'small', label: 'Small' }, { value: 'normal', label: 'Normal' }, { value: 'large', label: 'Large' }]} />
          </Stack>
          <Stack label="Alignment">
            <AlignControl value={b.align ?? 'left'} onChange={(a) => set<B<'text'>>((x) => ({ ...x, align: a }))} />
          </Stack>
        </Group>
      )}
      {b.type === 'quote' && (
        <Group title="Quote">
          <Stack label="Who said it">
            <Input aria-label="Who said it" value={b.cite} onChange={(e) => set<B<'quote'>>((x) => ({ ...x, cite: e.target.value }), 'cite')} />
          </Stack>
        </Group>
      )}
      {b.type === 'list' && (
        <Group title="List">
          <Stack label="Style">
            <Segmented<string> label="List style" value={b.ordered ? 'numbered' : 'bullets'} onChange={(v) => set<B<'list'>>((x) => ({ ...x, ordered: v === 'numbered' }))} options={[{ value: 'bullets', label: 'Bullets' }, { value: 'numbered', label: 'Numbered' }]} />
          </Stack>
        </Group>
      )}
      {b.type === 'image' && (
        <>
          <Group title="Image">
            <ImageField
              label={b.alt || 'Image'}
              src={b.asset !== '' ? ed.assetUrl(b.asset) : b.src}
              onUploaded={ed.addAsset}
              onAsset={(a) => set<B<'image'>>((x) => ({ ...x, asset: a.id, src: '', alt: x.alt || a.alt }))}
              onClear={() => set<B<'image'>>((x) => ({ ...x, asset: '', src: '' }))}
            />
            {b.asset === '' && b.src !== '' && (
              <Stack label="Image address">
                <LinkInput label="Image address" value={b.src} onChange={(v) => set<B<'image'>>((x) => ({ ...x, src: v }), 'src')} />
              </Stack>
            )}
            <Stack label="Description">
              <Input aria-label="Description (alt text)" value={b.alt} placeholder="What the picture shows" onChange={(e) => set<B<'image'>>((x) => ({ ...x, alt: e.target.value }), 'alt')} />
            </Stack>
            <Stack label="Link">
              <LinkInput label="Image link" value={b.link} onChange={(v) => set<B<'image'>>((x) => ({ ...x, link: v }), 'link')} />
            </Stack>
            <Stack label="Caption">
              <Input aria-label="Caption" value={b.caption} onChange={(e) => set<B<'image'>>((x) => ({ ...x, caption: e.target.value }), 'caption')} />
            </Stack>
          </Group>
          <Group title="Layout">
            <Stack label="Width">
              <Segmented<B<'image'>['width']> label="Width" value={b.width} onChange={(v) => set<B<'image'>>((x) => ({ ...x, width: v }))} options={[{ value: 'full', label: 'Full' }, { value: 'wide', label: 'Wide' }, { value: 'half', label: 'Half' }]} />
            </Stack>
            {b.width !== 'full' && (
              <Stack label="Alignment">
                <AlignControl value={b.align} onChange={(a) => set<B<'image'>>((x) => ({ ...x, align: a }))} />
              </Stack>
            )}
          </Group>
        </>
      )}
      {b.type === 'button' && (
        <>
          <Group title="Button">
            <Stack label="Link">
              <LinkInput label="Button link" value={b.url} onChange={(v) => set<B<'button'>>((x) => ({ ...x, url: v }), 'url')} />
            </Stack>
            <div className="flex items-center justify-between gap-3">
              <span className="text-[12px] font-medium text-[var(--nl-ink-2)]">Full width</span>
              <Toggle label="Full width" checked={b.full} onChange={(v) => set<B<'button'>>((x) => ({ ...x, full: v }))} />
            </div>
            {!b.full && (
              <Stack label="Alignment">
                <AlignControl value={b.align} onChange={(a) => set<B<'button'>>((x) => ({ ...x, align: a }))} />
              </Stack>
            )}
          </Group>
          <Group title="Colours">
            <Stack label="Button">
              <ColorControl label="Button colour" value={b.color || d.button} onChange={(c) => set<B<'button'>>((x) => ({ ...x, color: c }), 'color')} onReset={b.color !== '' ? () => set<B<'button'>>((x) => ({ ...x, color: '' })) : undefined} resetLabel="Use the design" />
            </Stack>
            <Stack label="Text">
              <ColorControl label="Button text colour" value={b.text_color || d.button_text} onChange={(c) => set<B<'button'>>((x) => ({ ...x, text_color: c }), 'text_color')} onReset={b.text_color !== '' ? () => set<B<'button'>>((x) => ({ ...x, text_color: '' })) : undefined} resetLabel="Use the design" />
            </Stack>
          </Group>
        </>
      )}
      {b.type === 'columns' && (
        <>
          {(['left', 'right'] as const).map((which) => {
            const c = b[which];
            const setSide = (patch: Partial<B<'columns'>['left']>, key?: string): void => set<B<'columns'>>((x) => ({ ...x, [which]: { ...x[which], ...patch } }), key === undefined ? undefined : `${which}:${key}`);
            return (
              <Group key={which} title={which === 'left' ? 'Left' : 'Right'}>
                <ImageField label={c.alt || 'Image'} src={c.asset !== '' ? ed.assetUrl(c.asset) : c.src} onUploaded={ed.addAsset} onAsset={(a) => setSide({ asset: a.id, src: '', alt: c.alt || a.alt })} onClear={() => setSide({ asset: '', src: '' })} />
                {(c.asset !== '' || c.src !== '') && (
                  <>
                    <Stack label="Description">
                      <Input aria-label={`${which} image description`} value={c.alt} placeholder="What the picture shows" onChange={(e) => setSide({ alt: e.target.value }, 'alt')} />
                    </Stack>
                    <Stack label="Image link">
                      <LinkInput label={`${which} image link`} value={c.link} onChange={(v) => setSide({ link: v }, 'link')} />
                    </Stack>
                  </>
                )}
                <Stack label="Button link">
                  <LinkInput label={`${which} button link`} value={c.button_url} onChange={(v) => setSide({ button_url: v }, 'button_url')} />
                </Stack>
              </Group>
            );
          })}
          <div className="px-4 py-3">
            <Button size="sm" icon={ArrowLeftRight} onClick={() => set<B<'columns'>>((x) => ({ ...x, left: x.right, right: x.left }))}>
              Swap sides
            </Button>
          </div>
        </>
      )}
      {b.type === 'social' && <SocialSettings b={b} />}
      {b.type === 'divider' && (
        <Group title="Divider">
          <Stack label="Style">
            <Segmented<B<'divider'>['style']> label="Style" value={b.style} onChange={(v) => set<B<'divider'>>((x) => ({ ...x, style: v }))} options={[{ value: 'line', label: 'Line' }, { value: 'dots', label: 'Dots' }, { value: 'space', label: 'Space' }]} />
          </Stack>
        </Group>
      )}
      {b.type === 'spacer' && (
        <Group title="Spacer">
          <Stack label="Height">
            <Slider label="Height" min={8} max={96} step={4} unit="px" value={b.height} onChange={(v) => set<B<'spacer'>>((x) => ({ ...x, height: v }), 'height')} />
          </Stack>
        </Group>
      )}
      <div className="flex items-center gap-2 px-4 py-3">
        <Button size="sm" icon={Copy} onClick={() => ed.duplicate(b.id)}>
          Duplicate
        </Button>
        <Button size="sm" variant="danger" icon={Trash2} onClick={() => ed.remove(b.id)}>
          Delete
        </Button>
      </div>
    </div>
  );
}

function SocialSettings({ b }: { b: B<'social'> }): React.JSX.Element {
  const ed = useEditor();
  const [network, setNetwork] = useState<string>(NETWORKS.find((n) => !b.links.some((l) => l.network === n)) ?? 'website');
  const [url, setUrl] = useState('');
  const set = (links: B<'social'>['links'], key?: string): void => ed.setBlock(b.id, (x) => ({ ...(x as B<'social'>), links }), key);
  const add = (): void => {
    if (url === '') return;
    set([...b.links, { network, url }]);
    setUrl('');
    setNetwork(NETWORKS.find((n) => n !== network && !b.links.some((l) => l.network === n)) ?? 'website');
  };
  return (
    <>
      <Group title="Links">
        {b.links.map((l, i) => (
          <div key={i} className="flex items-center gap-1.5">
            <Select aria-label="Network" value={l.network} onChange={(e) => set(b.links.map((x, k) => (k === i ? { ...x, network: e.target.value } : x)))} className="!w-[108px] shrink-0">
              {NETWORKS.map((n) => (
                <option key={n} value={n}>
                  {NETWORK_LABEL[n]}
                </option>
              ))}
            </Select>
            <LinkInput label={`${NETWORK_LABEL[l.network] ?? 'Link'} address`} value={l.url} onChange={(v) => v !== '' && set(b.links.map((x, k) => (k === i ? { ...x, url: v } : x)), `${b.id}:link${i}`)} />
            <IconButton icon={X} label="Remove" onClick={() => set(b.links.filter((_, k) => k !== i))} />
          </div>
        ))}
        <form
          className="flex items-center gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <Select aria-label="New link's network" value={network} onChange={(e) => setNetwork(e.target.value)} className="!w-[108px] shrink-0">
            {NETWORKS.map((n) => (
              <option key={n} value={n}>
                {NETWORK_LABEL[n]}
              </option>
            ))}
          </Select>
          <LinkInput label="New link's address" value={url} onChange={setUrl} placeholder={network === 'email' ? 'you@example.com' : 'https://…'} />
          <IconButton icon={Plus} label="Add the link" type="submit" disabled={url === ''} />
        </form>
      </Group>
      <Group title="Layout">
        <Stack label="Alignment">
          <AlignControl value={b.align} onChange={(a) => ed.setBlock(b.id, (x) => ({ ...(x as B<'social'>), align: a }))} />
        </Stack>
      </Group>
    </>
  );
}

/* ------------------------------------------------------- issue settings */

function AudienceSettings({ count: people }: { count: number | null }): React.JSX.Element {
  const ed = useEditor();
  const a = ed.doc.audience;
  const [tags, setTags] = useState<{ name: string; count: number }[] | null>(null);
  const [segments, setSegments] = useState<Segment[] | null>(null);
  useEffect(() => {
    api
      .tags()
      .then((r) => setTags(r.tags))
      .catch(() => setTags([]));
    api
      .segments()
      .then((r) => setSegments(r.segments))
      .catch(() => setSegments([]));
  }, []);
  const set = (next: Audience): void => ed.change((x) => ({ ...x, audience: next }));
  const clean = (x: Audience): Audience => {
    const out: Audience = { mode: x.mode };
    if (x.mode === 'tags') out.tags = x.tags ?? [];
    if (x.mode === 'segment') out.segment = x.segment ?? '';
    if ((x.exclude_tags ?? []).length > 0) out.exclude_tags = x.exclude_tags ?? [];
    return out;
  };
  return (
    <Group
      title="Audience"
      aside={
        people !== null && (
          <span className="nl-num inline-flex items-center gap-1 text-[12px] font-medium text-[var(--nl-ink-2)]">
            <Users size={12} aria-hidden className="text-[var(--nl-muted)]" />
            {count(people, 'person', 'people')}
          </span>
        )
      }
    >
      <Segmented<Audience['mode']>
        label="Who gets it"
        value={a.mode}
        onChange={(m) => set(clean({ ...a, mode: m, segment: m === 'segment' ? a.segment || segments?.[0]?.id || '' : a.segment ?? '' }))}
        options={[
          { value: 'all', label: 'Everyone' },
          { value: 'tags', label: 'Tags' },
          { value: 'segment', label: 'Segment' },
        ]}
      />
      {tags === null ? (
        <Skeleton rows={1} />
      ) : (
        <>
          {a.mode === 'tags' && (
            <Stack label="People with any of these tags">
              <TagPicker label="Tags" placeholder="Choose tags" tags={tags} value={a.tags ?? []} onChange={(v) => set(clean({ ...a, tags: v }))} />
            </Stack>
          )}
          {a.mode === 'segment' && (
            <Stack label="Segment">
              {segments !== null && segments.length === 0 ? (
                <a href="#/subscribers" className="text-[12.5px] font-medium text-[var(--nl-ink-2)] underline">
                  Make a segment in Subscribers
                </a>
              ) : (
                <Select aria-label="Segment" value={a.segment ?? ''} onChange={(e) => set(clean({ ...a, segment: e.target.value }))}>
                  <option value="" disabled>
                    Choose a segment
                  </option>
                  {(segments ?? []).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                      {s.subscribed !== undefined ? ` (${count(s.subscribed, 'person', 'people')})` : ''}
                    </option>
                  ))}
                </Select>
              )}
            </Stack>
          )}
          <Stack label="Leave out people tagged">
            <TagPicker label="Leave out tags" placeholder="Nobody left out" tags={tags} value={a.exclude_tags ?? []} onChange={(v) => set(clean({ ...a, exclude_tags: v }))} />
          </Stack>
        </>
      )}
    </Group>
  );
}

function DocSettings({ audienceCount }: { audienceCount: number | null }): React.JSX.Element {
  const ed = useEditor();
  const { status } = useApp();
  const { doc, settings, kind } = ed;
  if (kind === 'template') {
    return (
      <Group title="Template">
        <Stack label="About">
          <Input aria-label="About this template" value={doc.about} onChange={(e) => ed.change((x) => ({ ...x, about: e.target.value }), 'about')} />
        </Stack>
      </Group>
    );
  }
  return (
    <>
      {kind === 'issue' && <AudienceSettings count={audienceCount} />}
      <Group title="Sender">
        <Stack label="From name">
          <Input aria-label="From name" value={doc.from_name} placeholder={settings?.sender_name || 'Your name'} onChange={(e) => ed.change((x) => ({ ...x, from_name: e.target.value }), 'from_name')} />
        </Stack>
        {status?.channel.kind === 'api' && (
          <Stack label="From address">
            <EmailInput label="From address" value={doc.from_email} placeholder={settings?.sender_email || 'you@yourdomain.com'} onChange={(v) => ed.change((x) => ({ ...x, from_email: v }), 'from_email')} />
          </Stack>
        )}
        <Stack label="Replies go to">
          <EmailInput label="Reply-to address" value={doc.reply_to} placeholder={settings?.reply_to || settings?.sender_email || 'you@example.com'} onChange={(v) => ed.change((x) => ({ ...x, reply_to: v }), 'reply_to')} />
        </Stack>
      </Group>
      {kind === 'issue' && status?.public_ok === true && status.public_temporary !== true && (
        <Group title="Web copy">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[12.5px] text-[var(--nl-ink)]">Publish on the web when sent</span>
            <Toggle label="Publish a web copy when sent" checked={doc.web} onChange={(v) => ed.change((x) => ({ ...x, web: v }))} />
          </div>
        </Group>
      )}
      <Group title="Notes">
        <Textarea aria-label="Private notes" value={doc.notes} minRows={3} placeholder="Notes" onChange={(e) => ed.change((x) => ({ ...x, notes: e.target.value }), 'notes')} />
      </Group>
    </>
  );
}

export function Inspector({ audienceCount, onClose }: { audienceCount: number | null; onClose?: () => void }): React.JSX.Element {
  const ed = useEditor();
  const block = ed.selected === null ? undefined : ed.doc.blocks.find((b) => b.id === ed.selected);
  return (
    <div className="flex flex-col">
      {block !== undefined ? (
        <BlockSettings key={block.id} b={block} onClose={onClose} />
      ) : (
        <>
          {onClose !== undefined && (
            <div className="flex h-12 shrink-0 items-center gap-2 border-b border-[var(--nl-hair)] px-4">
              <h2 className="min-w-0 flex-1 truncate text-[13.5px] font-semibold">{ed.kind === 'template' ? 'Template' : ed.kind === 'welcome' ? 'Welcome email' : 'This issue'}</h2>
              <IconButton icon={X} label="Close" onClick={onClose} />
            </div>
          )}
          <DocSettings audienceCount={audienceCount} />
        </>
      )}
    </div>
  );
}

export { isEmail };
