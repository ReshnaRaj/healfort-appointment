'use client';

import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Eye, Plus, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { ConfirmationModal } from '@/components/admin/confirmation-modal';
import { ImageUploader } from '@/components/admin/image-uploader';
import { ErrorState, LoadingSkeleton } from '@/components/admin/page-states';
import { StatusBadge } from '@/components/admin/status-badge';
import { Field, apiMessage } from '@/components/admin/content/form-bits';
import { api } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/auth-context';
import { useApi } from '@/hooks/use-api';
import { useToast } from '@/hooks/use-toast';
import { fmtDateTime } from '@/lib/utils/datetime';

interface Block { heading: string; text: string; imageUrl?: string }
interface PageRow { id: string; key: string; title: string; status: 'DRAFT' | 'PUBLISHED'; hasUnpublishedChanges: boolean; publishedAt?: string | null; updatedAt: string }
interface PageFull extends PageRow { draft: { blocks?: Block[] }; seoTitle?: string | null; seoDescription?: string | null }
const SUGGESTED = ['home', 'about', 'contact', 'departments'];
const KEY_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

function Preview({ title, blocks, seoTitle }: { title: string; blocks: Block[]; seoTitle?: string }) {
  return (
    <article className="space-y-6">
      <p className="rounded bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800">Draft preview — not visible to the public until you publish.</p>
      <h1 className="text-3xl font-bold">{title}</h1>
      {seoTitle && <p className="text-xs text-muted-foreground">Search title: {seoTitle}</p>}
      {blocks.map((b, i) => (
        <section key={i} className="space-y-2">
          {b.heading && <h2 className="text-xl font-semibold">{b.heading}</h2>}
          {b.imageUrl && /* eslint-disable-next-line @next/next/no-img-element */ <img src={b.imageUrl} alt="" className="max-h-64 rounded-lg object-cover" />}
          <p className="whitespace-pre-line text-sm leading-relaxed">{b.text}</p>
        </section>))}
    </article>
  );
}

function Editor({ pageKey, onClose, onChanged }: { pageKey: string; onClose: () => void; onChanged: () => void }) {
  const { can } = useAuth();
  const { toast } = useToast();
  const write = can('cms:write');
  const { data, loading, error, reload } = useApi<PageFull>(`/admin/cms/pages/${pageKey}`);
  const [title, setTitle] = useState('');
  const [seoTitle, setSeoTitle] = useState('');
  const [seoDesc, setSeoDesc] = useState('');
  const [blocks, setBlocks] = useState<Block[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [preview, setPreview] = useState(false);
  const [confirm, setConfirm] = useState<'unpublish' | 'delete' | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (data) { setTitle(data.title); setSeoTitle(data.seoTitle ?? ''); setSeoDesc(data.seoDescription ?? ''); setBlocks(data.draft?.blocks ?? []); setDirty(false); }
  }, [data]);
  useEffect(() => { if (error && /not found/i.test(error)) { setIsNew(true); setTitle(pageKey.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase())); setBlocks([{ heading: '', text: '' }]); } }, [error, pageKey]);

  const edit = (fn: () => void) => { fn(); setDirty(true); };
  const move = (i: number, d: number) => edit(() => setBlocks((b) => { const n = [...b]; const j = i + d; if (j < 0 || j >= n.length) return b; [n[i], n[j]] = [n[j], n[i]]; return n; }));
  const patchBlock = (i: number, p: Partial<Block>) => edit(() => setBlocks((b) => b.map((x, k) => (k === i ? { ...x, ...p } : x))));

  async function run(label: string, fn: () => Promise<unknown>, after?: () => void) {
    setBusy(true); setErr('');
    try { await fn(); toast({ title: label }); onChanged(); after ? after() : reload(); } catch (e) { setErr(apiMessage(e)); } finally { setBusy(false); }
  }
  const body = () => ({ title: title.trim(), seoTitle: seoTitle || undefined, seoDescription: seoDesc || undefined, content: { blocks: blocks.filter((b) => b.heading || b.text || b.imageUrl).map((b) => ({ heading: b.heading, text: b.text, ...(b.imageUrl ? { imageUrl: b.imageUrl } : {}) })) } });
  const save = () => title.trim().length < 2 ? setErr('Title is required') : run('Draft saved', () => api.put(`/admin/cms/pages/${pageKey}`, body()), () => { setIsNew(false); reload(); });
  const publish = async () => {
    if (title.trim().length < 2) return setErr('Title is required');
    await run('Page published', async () => { await api.put(`/admin/cms/pages/${pageKey}`, body()); await api.post(`/admin/cms/pages/${pageKey}/publish`); }, () => { setIsNew(false); reload(); });
  };

  if (loading && !data && !isNew) return <LoadingSkeleton rows={4} />;
  if (error && !isNew) return <ErrorState message={error} onRetry={reload} />;
  const status = isNew ? 'DRAFT' : data?.status ?? 'DRAFT';
  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0">
        <div className="flex items-center gap-2"><CardTitle className="text-base">/{pageKey}</CardTitle><StatusBadge status={status} />
          {data?.hasUnpublishedChanges && status === 'PUBLISHED' && <Badge variant="outline" className="border-amber-300 text-amber-700">Unpublished changes</Badge>}
          {dirty && <Badge variant="outline">Unsaved</Badge>}</div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => setPreview(true)}><Eye className="mr-1.5 h-4 w-4" />Preview</Button>
          {write && <><Button size="sm" variant="outline" disabled={busy} onClick={() => void save()}>Save draft</Button>
            <Button size="sm" disabled={busy} onClick={() => void publish()}>{status === 'PUBLISHED' ? 'Publish changes' : 'Publish'}</Button>
            {status === 'PUBLISHED' && <Button size="sm" variant="outline" disabled={busy} onClick={() => setConfirm('unpublish')}>Unpublish</Button>}
            {!isNew && <Button size="icon" variant="ghost" aria-label="Delete page" onClick={() => setConfirm('delete')}><Trash2 className="h-4 w-4 text-destructive" /></Button>}</>}
          <Button size="sm" variant="ghost" onClick={onClose}>Close</Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {data?.publishedAt && <p className="text-xs text-muted-foreground">Last published {fmtDateTime(data.publishedAt)}</p>}
        <Field label="Page title *"><Input value={title} disabled={!write} onChange={(e) => edit(() => setTitle(e.target.value))} maxLength={200} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="SEO title"><Input value={seoTitle} disabled={!write} onChange={(e) => edit(() => setSeoTitle(e.target.value))} maxLength={200} /></Field>
          <Field label="SEO description"><Input value={seoDesc} disabled={!write} onChange={(e) => edit(() => setSeoDesc(e.target.value))} maxLength={320} /></Field>
        </div>
        <div className="space-y-3">
          <p className="text-sm font-medium">Content sections</p>
          {blocks.map((b, i) => (
            <div key={i} className="space-y-2 rounded-lg border p-3">
              <div className="flex items-center gap-2">
                <Input placeholder="Heading" value={b.heading} disabled={!write} onChange={(e) => patchBlock(i, { heading: e.target.value })} maxLength={200} />
                {write && <><Button size="icon" variant="ghost" aria-label="Move up" onClick={() => move(i, -1)} disabled={i === 0}><ArrowUp className="h-4 w-4" /></Button>
                  <Button size="icon" variant="ghost" aria-label="Move down" onClick={() => move(i, 1)} disabled={i === blocks.length - 1}><ArrowDown className="h-4 w-4" /></Button>
                  <Button size="icon" variant="ghost" aria-label="Remove section" onClick={() => edit(() => setBlocks((x) => x.filter((_, k) => k !== i)))}><Trash2 className="h-4 w-4 text-destructive" /></Button></>}
              </div>
              <Textarea rows={4} placeholder="Text (plain text; HTML is removed)" value={b.text} disabled={!write} onChange={(e) => patchBlock(i, { text: e.target.value })} maxLength={20000} />
              {write && <ImageUploader value={b.imageUrl} onChange={(u) => patchBlock(i, { imageUrl: u })} label="Add image" />}
            </div>))}
          {write && blocks.length < 40 && <Button size="sm" variant="outline" onClick={() => edit(() => setBlocks((x) => [...x, { heading: '', text: '' }]))}><Plus className="mr-1.5 h-4 w-4" />Add section</Button>}
        </div>
        {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
      </CardContent>
      <Dialog open={preview} onOpenChange={setPreview}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl"><DialogHeader><DialogTitle>Preview</DialogTitle><DialogDescription>Shows your current edits, saved or not.</DialogDescription></DialogHeader>
          <Preview title={title} blocks={blocks} seoTitle={seoTitle} /></DialogContent>
      </Dialog>
      <ConfirmationModal open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}
        title={confirm === 'delete' ? 'Delete this page?' : 'Unpublish this page?'}
        description={confirm === 'delete' ? 'The draft and published copies are permanently removed.' : 'The page stops being served publicly; the draft is kept. The website falls back to its built-in content.'}
        confirmLabel={confirm === 'delete' ? 'Delete' : 'Unpublish'} destructive={confirm === 'delete'}
        onConfirm={async () => { const c = confirm; setConfirm(null); if (c === 'delete') await run('Page deleted', () => api.delete(`/admin/cms/pages/${pageKey}`), onClose); else await run('Page unpublished', () => api.post(`/admin/cms/pages/${pageKey}/unpublish`)); }} />
    </Card>
  );
}

export function PagesTab() {
  const { can } = useAuth();
  const { data, loading, error, reload } = useApi<PageRow[]>('/admin/cms/pages');
  const [open, setOpen] = useState<string | null>(null);
  const [newKey, setNewKey] = useState('');
  const keys = Array.from(new Set([...SUGGESTED, ...(data?.map((p) => p.key) ?? [])]));
  const byKey = new Map(data?.map((p) => [p.key, p]));
  const keyOk = !newKey || KEY_RE.test(newKey);

  return (
    <div className="space-y-4">
      {error ? <ErrorState message={error} onRetry={reload} /> : loading && !data ? <LoadingSkeleton rows={3} /> : (
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {keys.map((k) => { const p = byKey.get(k); return (
            <button key={k} onClick={() => setOpen(k)} className={`rounded-lg border p-3 text-left transition hover:bg-muted ${open === k ? 'border-primary ring-1 ring-primary' : ''}`}>
              <p className="font-medium">/{k}</p>
              <div className="mt-1 flex items-center gap-2"><StatusBadge status={p ? p.status : 'DRAFT'} />{!p && <span className="text-xs text-muted-foreground">Not created</span>}{p?.hasUnpublishedChanges && p.status === 'PUBLISHED' && <span className="text-xs text-amber-700">Unpublished changes</span>}</div>
            </button>); })}
        </div>)}
      {can('cms:write') && (
        <div className="flex items-start gap-2"><div><Input className="w-56" placeholder="new-page-key" value={newKey} onChange={(e) => setNewKey(e.target.value.toLowerCase())} aria-label="New page key" />{!keyOk && <p className="mt-1 text-xs text-destructive">Lowercase letters, numbers and hyphens only</p>}</div>
          <Button variant="outline" disabled={!newKey || !keyOk} onClick={() => { setOpen(newKey); setNewKey(''); }}>Create page</Button></div>)}
      {open && <Editor key={open} pageKey={open} onClose={() => setOpen(null)} onChanged={reload} />}
    </div>
  );
}
