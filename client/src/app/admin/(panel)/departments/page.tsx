'use client';

import { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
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
import { useDebounce } from '@/hooks/use-debounce';
import { useToast } from '@/hooks/use-toast';
import { useTableLabels } from '@/lib/columns/column-labels';

interface Dept { id: string; slug: string; name: string; description?: string | null; imageUrl?: string | null; displayOrder: number; status: 'DRAFT' | 'PUBLISHED'; isActive: boolean; _count?: { doctors: number; services: number } }
const EMPTY = { name: '', slug: '', description: '', imageUrl: undefined as string | undefined, displayOrder: 0, status: 'PUBLISHED' as 'DRAFT' | 'PUBLISHED', isActive: true };

const COLS = [{ key: 'name', label: 'Name' }, { key: 'doctors', label: 'Doctors' }, { key: 'services', label: 'Services' }, { key: 'status', label: 'Status' }, { key: 'active', label: 'Active' }, { key: 'actions', label: 'Actions' }];

export default function DepartmentsPage() {
  const L = useTableLabels('departments', 'Departments', COLS);
  const { can } = useAuth();
  const { toast } = useToast();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const q = useDebounce(search, 300);
  const { data, meta, loading, error, reload } = useApi<Dept[]>('/admin/departments', { all: true, page, limit: 15, search: q || undefined, status: status === 'all' ? undefined : status });
  const [edit, setEdit] = useState<{ id?: string; form: typeof EMPTY } | null>(null);
  const [errMsg, setErrMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [del, setDel] = useState<Dept | null>(null);
  const write = can('departments:write');

  const open = (d?: Dept) => { setErrMsg(''); setEdit({ id: d?.id, form: d ? { name: d.name, slug: d.slug, description: d.description ?? '', imageUrl: d.imageUrl ?? undefined, displayOrder: d.displayOrder, status: d.status, isActive: d.isActive } : EMPTY }); };
  async function save() {
    if (!edit) return;
    const f = edit.form;
    if (f.name.trim().length < 2) return setErrMsg('Name is required');
    setBusy(true); setErrMsg('');
    const body = { name: f.name.trim(), description: f.description, imageUrl: f.imageUrl, displayOrder: Number(f.displayOrder) || 0, status: f.status, isActive: f.isActive, ...(f.slug ? { slug: f.slug.trim() } : {}) };
    try {
      if (edit.id) await api.patch(`/admin/departments/${edit.id}`, { ...body, imageUrl: f.imageUrl ?? null }); else await api.post('/admin/departments', body);
      toast({ title: edit.id ? 'Department updated' : 'Department created' }); setEdit(null); reload();
    } catch (e) { setErrMsg(apiMessage(e)); } finally { setBusy(false); }
  }
  async function remove() {
    if (!del) return;
    try { await api.delete(`/admin/departments/${del.id}`); toast({ title: 'Department deleted' }); reload(); }
    catch (e) { toast({ variant: 'destructive', title: 'Could not delete', description: apiMessage(e) }); } finally { setDel(null); }
  }
  const set = <K extends keyof typeof EMPTY>(k: K, v: (typeof EMPTY)[K]) => setEdit((s) => s && { ...s, form: { ...s.form, [k]: v } });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-semibold">Departments</h1><p className="text-sm text-muted-foreground">Shown on the public website when published and active.</p></div>
        {write && <Button onClick={() => open()}><Plus className="mr-2 h-4 w-4" />New department</Button>}
      </div>
      <div className="flex flex-wrap gap-2">
        <Input placeholder="Search departments…" className="max-w-xs" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} aria-label="Search departments" />
        <Select value={status} onValueChange={(v) => { setStatus(v); setPage(1); }}>
          <SelectTrigger className="w-40" aria-label="Status"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="all">All statuses</SelectItem><SelectItem value="PUBLISHED">Published</SelectItem><SelectItem value="DRAFT">Draft</SelectItem></SelectContent>
        </Select>
      </div>
      <Card><CardContent className="p-0">
        {error ? <div className="p-4"><ErrorState message={error} onRetry={reload} /></div> : loading && !data ? <div className="p-4"><LoadingSkeleton /></div> : !data?.length ? <div className="p-4"><EmptyState title="No departments" description="Create a department to organise doctors and services." /></div> : (
          <Table>
            <TableHeader><TableRow><TableHead>{L('name')}</TableHead><TableHead>{L('doctors')}</TableHead><TableHead>{L('services')}</TableHead><TableHead>{L('status')}</TableHead><TableHead>{L('active')}</TableHead>{write && <ActionsHead label={L('actions')} />}</TableRow></TableHeader>
            <TableBody>{data.map((d) => (
              <TableRow key={d.id}>
                <TableCell><p className="font-medium">{d.name}</p><p className="text-xs text-muted-foreground">/{d.slug}</p></TableCell>
                <TableCell>{d._count?.doctors ?? 0}</TableCell><TableCell>{d._count?.services ?? 0}</TableCell>
                <TableCell><StatusBadge status={d.status} /></TableCell>
                <TableCell><StatusBadge status={d.isActive ? 'ACTIVE' : 'INACTIVE'} /></TableCell>
                {write && <ActionsCell><Button size="icon" variant="ghost" aria-label={`Edit ${d.name}`} onClick={() => open(d)}><Pencil className="h-4 w-4" /></Button><Button size="icon" variant="ghost" aria-label={`Delete ${d.name}`} onClick={() => setDel(d)}><Trash2 className="h-4 w-4 text-destructive" /></Button></ActionsCell>}
              </TableRow>))}</TableBody>
          </Table>)}
      </CardContent></Card>
      {meta && <Pagination page={meta.page} totalPages={meta.totalPages} total={meta.total} onPage={setPage} />}

      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader><DialogTitle>{edit?.id ? 'Edit department' : 'New department'}</DialogTitle><DialogDescription>Text is plain; HTML tags are removed.</DialogDescription></DialogHeader>
          {edit && (
            <div className="space-y-4">
              <Field label="Name *"><Input value={edit.form.name} onChange={(e) => set('name', e.target.value)} maxLength={150} /></Field>
              <Field label="URL slug" hint="Leave empty to generate from the name. Changing it changes the public URL."><Input value={edit.form.slug} onChange={(e) => set('slug', e.target.value.toLowerCase())} placeholder="e.g. cardiology" /></Field>
              <Field label="Description"><Textarea rows={4} value={edit.form.description} onChange={(e) => set('description', e.target.value)} maxLength={5000} /></Field>
              <Field label="Image"><ImageUploader value={edit.form.imageUrl} onChange={(u) => set('imageUrl', u)} /></Field>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Display order"><Input type="number" min={0} value={edit.form.displayOrder} onChange={(e) => set('displayOrder', Number(e.target.value))} /></Field>
                <Field label="Website status">
                  <Select value={edit.form.status} onValueChange={(v) => set('status', v as 'DRAFT' | 'PUBLISHED')}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="PUBLISHED">Published</SelectItem><SelectItem value="DRAFT">Draft</SelectItem></SelectContent></Select>
                </Field>
              </div>
              <label className="flex items-center gap-2 text-sm"><Switch checked={edit.form.isActive} onCheckedChange={(v) => set('isActive', v)} />Active</label>
              {errMsg && <p role="alert" className="text-sm text-destructive">{errMsg}</p>}
            </div>)}
          <DialogFooter><Button variant="outline" onClick={() => setEdit(null)}>Cancel</Button><Button onClick={() => void save()} disabled={busy}>{busy ? 'Saving…' : 'Save'}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <ConfirmationModal open={!!del} onOpenChange={(o) => !o && setDel(null)} title={`Delete ${del?.name}?`} description="Services in this department become unassigned. Departments with upcoming appointments cannot be deleted — deactivate them instead." confirmLabel="Delete" destructive onConfirm={remove} />
    </div>
  );
}
