'use client';

import { useState } from 'react';
import { Pencil, Plus, Star, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ActionsCell, ActionsHead } from '@/components/admin/table-actions';
import { Textarea } from '@/components/ui/textarea';
import { ConfirmationModal } from '@/components/admin/confirmation-modal';
import { ImageUploader } from '@/components/admin/image-uploader';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/admin/page-states';
import { Pagination } from '@/components/admin/pagination';
import { StatusBadge } from '@/components/admin/status-badge';
import { Field, apiMessage } from '@/components/admin/content/form-bits';
import { api } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/auth-context';
import { useApi } from '@/hooks/use-api';
import { useTableLabels } from '@/lib/columns/column-labels';
import { useToast } from '@/hooks/use-toast';
import { fmtDate } from '@/lib/utils/datetime';

type Status = 'DRAFT' | 'PUBLISHED';
const StatusSelect = ({ value, onChange }: { value: Status; onChange: (v: Status) => void }) => (
  <Select value={value} onValueChange={(v) => onChange(v as Status)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="PUBLISHED">Published</SelectItem><SelectItem value="DRAFT">Draft</SelectItem></SelectContent></Select>
);

/** Generic list + dialog editor used by testimonials, gallery and blog. */
function ListTab<T extends { id: string; status: Status }>({ base, noun, columns, empty, newForm, toForm, fromForm, validate, renderForm, rowCells }: {
  base: string; noun: string; columns: string[]; empty: Record<string, any>;
  newForm: () => Record<string, any>; toForm: (row: T) => Record<string, any>; fromForm: (f: Record<string, any>, editing: boolean) => Record<string, unknown>;
  validate: (f: Record<string, any>) => string | null;
  renderForm: (f: Record<string, any>, set: (k: string, v: any) => void) => React.ReactNode; rowCells: (row: T) => React.ReactNode[]; 
}) {
  const { can } = useAuth(); const { toast } = useToast(); const write = can('cms:write');
  // Column keys come from the built-in names (stable, code-defined), so a saved custom name stays attached to the same column.
  const colDefs = [...columns.map((c) => ({ key: c.toLowerCase().replace(/[^a-z0-9]+/g, '-'), label: c })), { key: 'status', label: 'Status' }, { key: 'actions', label: 'Actions' }];
  const L = useTableLabels(`cms-${base.split('/').pop()}`, `${noun} list`, colDefs);
  const [page, setPage] = useState(1);
  const { data, meta, loading, error, reload } = useApi<T[]>(base, { page, limit: 12 });
  const [edit, setEdit] = useState<{ id?: string; form: Record<string, any> } | null>(null);
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [del, setDel] = useState<T | null>(null);
  const set = (k: string, v: any) => setEdit((s) => s && { ...s, form: { ...s.form, [k]: v } });

  async function save() {
    if (!edit) return; const v = validate(edit.form); if (v) return setErr(v);
    setBusy(true); setErr('');
    try { const body = fromForm(edit.form, !!edit.id); if (edit.id) await api.patch(`${base}/${edit.id}`, body); else await api.post(base, body); toast({ title: `${noun} saved` }); setEdit(null); reload(); }
    catch (e) { setErr(apiMessage(e)); } finally { setBusy(false); }
  }
  async function toggle(row: T) { try { await api.patch(`${base}/${row.id}`, { status: row.status === 'PUBLISHED' ? 'DRAFT' : 'PUBLISHED' }); reload(); } catch (e) { toast({ variant: 'destructive', title: 'Could not update', description: apiMessage(e) }); } }

  return (
    <div className="space-y-3">
      {write && <div className="flex justify-end"><Button onClick={() => { setErr(''); setEdit({ form: newForm() }); }}><Plus className="mr-2 h-4 w-4" />New {noun.toLowerCase()}</Button></div>}
      <Card><CardContent className="p-0">
        {error ? <div className="p-4"><ErrorState message={error} onRetry={reload} /></div> : loading && !data ? <div className="p-4"><LoadingSkeleton rows={4} /></div> : !data?.length ? <div className="p-4"><EmptyState title={`No ${noun.toLowerCase()} yet`} /></div> : (
          <Table><TableHeader><TableRow>{colDefs.slice(0, -2).map((c) => <TableHead key={c.key}>{L(c.key)}</TableHead>)}<TableHead>{L('status')}</TableHead>{write && <ActionsHead label={L('actions')} />}</TableRow></TableHeader>
            <TableBody>{data.map((row) => (
              <TableRow key={row.id}>{rowCells(row).map((c, i) => <TableCell key={i}>{c}</TableCell>)}<TableCell><StatusBadge status={row.status} /></TableCell>
                {write && <ActionsCell><Button size="sm" variant="ghost" onClick={() => void toggle(row)}>{row.status === 'PUBLISHED' ? 'Unpublish' : 'Publish'}</Button>
                  <Button size="icon" variant="ghost" aria-label="Edit" onClick={() => { setErr(''); setEdit({ id: row.id, form: toForm(row) }); }}><Pencil className="h-4 w-4" /></Button>
                  <Button size="icon" variant="ghost" aria-label="Delete" onClick={() => setDel(row)}><Trash2 className="h-4 w-4 text-destructive" /></Button></ActionsCell>}
              </TableRow>))}</TableBody></Table>)}
      </CardContent></Card>
      {meta && <Pagination page={meta.page} totalPages={meta.totalPages} total={meta.total} onPage={setPage} />}
      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl"><DialogHeader><DialogTitle>{edit?.id ? 'Edit' : 'New'} {noun.toLowerCase()}</DialogTitle></DialogHeader>
          {edit && <div className="space-y-4">{renderForm(edit.form, set)}{err && <p role="alert" className="text-sm text-destructive">{err}</p>}</div>}
          <DialogFooter><Button variant="outline" onClick={() => setEdit(null)}>Cancel</Button><Button onClick={() => void save()} disabled={busy}>{busy ? 'Saving…' : 'Save'}</Button></DialogFooter></DialogContent>
      </Dialog>
      <ConfirmationModal open={!!del} onOpenChange={(o) => !o && setDel(null)} title={`Delete this ${noun.toLowerCase()}?`} description="It is removed from the website." confirmLabel="Delete" destructive
        onConfirm={async () => { const d = del; setDel(null); if (!d) return; try { await api.delete(`${base}/${d.id}`); reload(); } catch (e) { toast({ variant: 'destructive', title: 'Could not delete', description: apiMessage(e) }); } }} />
    </div>
  );
}

interface Testimonial { id: string; authorName: string; authorRole?: string | null; quote: string; rating: number; avatarUrl?: string | null; displayOrder: number; status: Status }
export const TestimonialsTab = () => (
  <ListTab<Testimonial> base="/admin/cms/testimonials" noun="Testimonial" columns={['Author', 'Quote', 'Rating']} empty={{}}
    newForm={() => ({ authorName: '', authorRole: '', quote: '', rating: 5, avatarUrl: undefined, displayOrder: 0, status: 'DRAFT' })}
    toForm={(r) => ({ ...r, authorRole: r.authorRole ?? '', avatarUrl: r.avatarUrl ?? undefined })}
    fromForm={(f, editing) => ({ authorName: f.authorName.trim(), authorRole: f.authorRole || undefined, quote: f.quote.trim(), rating: Number(f.rating), displayOrder: Number(f.displayOrder) || 0, status: f.status, ...(editing ? { avatarUrl: f.avatarUrl ?? null } : f.avatarUrl ? { avatarUrl: f.avatarUrl } : {}) })}
    validate={(f) => (f.authorName.trim().length < 2 ? 'Author name is required' : f.quote.trim().length < 5 ? 'Quote is too short' : null)}
    rowCells={(r) => [<><p className="font-medium">{r.authorName}</p><p className="text-xs text-muted-foreground">{r.authorRole}</p></>, <p className="line-clamp-2 max-w-md text-sm">{r.quote}</p>, <span className="inline-flex items-center gap-1"><Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />{r.rating}</span>]}
    renderForm={(f, set) => (<>
      <Field label="Author name *"><Input value={f.authorName} onChange={(e) => set('authorName', e.target.value)} maxLength={120} /></Field>
      <Field label="Role / label"><Input value={f.authorRole} onChange={(e) => set('authorRole', e.target.value)} placeholder="e.g. Orthopaedics patient" maxLength={120} /></Field>
      <Field label="Quote *"><Textarea rows={4} value={f.quote} onChange={(e) => set('quote', e.target.value)} maxLength={2000} /></Field>
      <div className="grid grid-cols-3 gap-3"><Field label="Rating"><Input type="number" min={1} max={5} value={f.rating} onChange={(e) => set('rating', e.target.value)} /></Field>
        <Field label="Order"><Input type="number" min={0} value={f.displayOrder} onChange={(e) => set('displayOrder', e.target.value)} /></Field>
        <Field label="Status"><StatusSelect value={f.status} onChange={(v) => set('status', v)} /></Field></div>
      <Field label="Photo (optional)"><ImageUploader value={f.avatarUrl} onChange={(u) => set('avatarUrl', u)} /></Field></>)} />
);

interface Img { id: string; imageUrl: string; caption?: string | null; displayOrder: number; status: Status }
export const GalleryTab = () => (
  <ListTab<Img> base="/admin/cms/gallery" noun="Image" columns={['Image', 'Caption']} empty={{}}
    newForm={() => ({ imageUrl: undefined, caption: '', displayOrder: 0, status: 'DRAFT' })} toForm={(r) => ({ ...r, caption: r.caption ?? '' })}
    fromForm={(f) => ({ imageUrl: f.imageUrl, caption: f.caption || undefined, displayOrder: Number(f.displayOrder) || 0, status: f.status })}
    validate={(f) => (f.imageUrl ? null : 'Upload an image')}
    rowCells={(r) => [/* eslint-disable-next-line @next/next/no-img-element */ <img src={r.imageUrl} alt={r.caption ?? ''} className="h-14 w-20 rounded object-cover" />, r.caption ?? '—']}
    renderForm={(f, set) => (<>
      <Field label="Image *"><ImageUploader value={f.imageUrl} onChange={(u) => set('imageUrl', u)} /></Field>
      <Field label="Caption"><Input value={f.caption} onChange={(e) => set('caption', e.target.value)} maxLength={255} /></Field>
      <div className="grid grid-cols-2 gap-3"><Field label="Order"><Input type="number" min={0} value={f.displayOrder} onChange={(e) => set('displayOrder', e.target.value)} /></Field>
        <Field label="Status"><StatusSelect value={f.status} onChange={(v) => set('status', v)} /></Field></div></>)} />
);

interface Post { id: string; slug: string; title: string; excerpt?: string | null; coverImageUrl?: string | null; authorName?: string | null; status: Status; publishedAt?: string | null }
export function BlogTab() {
  const { toast } = useToast();
  return (
    <ListTab<Post> base="/admin/cms/blog" noun="Post" columns={['Title', 'Published']} empty={{}}
      newForm={() => ({ title: '', slug: '', excerpt: '', body: '', coverImageUrl: undefined, authorName: '', seoTitle: '', seoDescription: '', status: 'DRAFT' })}
      toForm={(r) => ({ ...r, slug: r.slug, excerpt: r.excerpt ?? '', body: (r as any).body ?? '', coverImageUrl: r.coverImageUrl ?? undefined, authorName: r.authorName ?? '', seoTitle: '', seoDescription: '', _needsLoad: true })}
      fromForm={(f, editing) => ({ title: f.title.trim(), ...(f.slug ? { slug: f.slug } : {}), excerpt: f.excerpt || undefined, body: f.body, authorName: f.authorName || undefined, seoTitle: f.seoTitle || undefined, seoDescription: f.seoDescription || undefined, status: f.status, ...(editing ? { coverImageUrl: f.coverImageUrl ?? null } : f.coverImageUrl ? { coverImageUrl: f.coverImageUrl } : {}) })}
      validate={(f) => (f.title.trim().length < 2 ? 'Title is required' : !String(f.body).trim() ? 'Body is required' : null)}
      rowCells={(r) => [<><p className="font-medium">{r.title}</p><p className="text-xs text-muted-foreground">/{r.slug}</p></>, r.publishedAt ? fmtDate(r.publishedAt) : '—']}
      renderForm={(f, set) => (<>
        {f._needsLoad && !f._loaded && <BlogLoader id={f.id} onLoad={(p) => { set('body', p.body ?? ''); set('seoTitle', p.seoTitle ?? ''); set('seoDescription', p.seoDescription ?? ''); set('_loaded', true); }} onError={() => toast({ variant: 'destructive', title: 'Could not load post body' })} />}
        <Field label="Title *"><Input value={f.title} onChange={(e) => set('title', e.target.value)} maxLength={250} /></Field>
        <Field label="URL slug" hint="Leave empty to generate."><Input value={f.slug} onChange={(e) => set('slug', e.target.value.toLowerCase())} /></Field>
        <Field label="Excerpt"><Textarea rows={2} value={f.excerpt} onChange={(e) => set('excerpt', e.target.value)} maxLength={500} /></Field>
        <Field label="Body * (plain text; HTML is removed)"><Textarea rows={10} value={f.body} onChange={(e) => set('body', e.target.value)} maxLength={100000} /></Field>
        <Field label="Cover image"><ImageUploader value={f.coverImageUrl} onChange={(u) => set('coverImageUrl', u)} /></Field>
        <div className="grid grid-cols-2 gap-3"><Field label="Author"><Input value={f.authorName} onChange={(e) => set('authorName', e.target.value)} maxLength={120} /></Field>
          <Field label="Status"><StatusSelect value={f.status} onChange={(v) => set('status', v)} /></Field></div>
        <Field label="SEO title"><Input value={f.seoTitle} onChange={(e) => set('seoTitle', e.target.value)} maxLength={200} /></Field>
        <Field label="SEO description"><Input value={f.seoDescription} onChange={(e) => set('seoDescription', e.target.value)} maxLength={320} /></Field></>)} />
  );
}

/** The list endpoint omits the (large) body; fetch it when editing an existing post. */
import { useEffect } from 'react';
function BlogLoader({ id, onLoad, onError }: { id: string; onLoad: (p: { body?: string; seoTitle?: string; seoDescription?: string }) => void; onError: () => void }) {
  useEffect(() => { let on = true; api.get<{ body: string; seoTitle?: string; seoDescription?: string }>(`/admin/cms/blog/${id}`).then((r) => on && onLoad(r.data)).catch(() => on && onError()); return () => { on = false; }; // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  return <p className="text-xs text-muted-foreground">Loading post content…</p>;
}
