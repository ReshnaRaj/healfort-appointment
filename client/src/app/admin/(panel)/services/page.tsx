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
import type { Department } from '@/components/admin/doctors/types';
import { api } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/auth-context';
import { useApi } from '@/hooks/use-api';
import { useDebounce } from '@/hooks/use-debounce';
import { useToast } from '@/hooks/use-toast';
import { money } from '@/lib/utils/datetime';
import { useTableLabels } from '@/lib/columns/column-labels';

interface Svc { id: string; slug: string; name: string; description?: string | null; imageUrl?: string | null; price: string; durationMinutes: number; displayOrder: number; status: 'DRAFT' | 'PUBLISHED'; isActive: boolean; departmentId?: string | null; department?: { id: string; name: string } | null }
const NONE = 'none';
const EMPTY = { name: '', slug: '', departmentId: NONE, description: '', imageUrl: undefined as string | undefined, price: '0', durationMinutes: '30', displayOrder: 0, status: 'PUBLISHED' as 'DRAFT' | 'PUBLISHED', isActive: true };

const COLS = [{ key: 'service', label: 'Service' }, { key: 'department', label: 'Department' }, { key: 'price', label: 'Price' }, { key: 'duration', label: 'Duration' }, { key: 'status', label: 'Status' }, { key: 'active', label: 'Active' }, { key: 'actions', label: 'Actions' }];

export default function ServicesPage() {
  const L = useTableLabels('services', 'Services', COLS);
  const { can } = useAuth();
  const { toast } = useToast();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('all');
  const q = useDebounce(search, 300);
  const { data, meta, loading, error, reload } = useApi<Svc[]>('/admin/services', { all: true, page, limit: 15, search: q || undefined, departmentId: deptFilter === 'all' ? undefined : deptFilter });
  const depts = useApi<Department[]>('/admin/departments');
  const [edit, setEdit] = useState<{ id?: string; form: typeof EMPTY } | null>(null);
  const [errMsg, setErrMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [del, setDel] = useState<Svc | null>(null);
  const write = can('services:write');

  const open = (s?: Svc) => { setErrMsg(''); setEdit({ id: s?.id, form: s ? { name: s.name, slug: s.slug, departmentId: s.departmentId ?? NONE, description: s.description ?? '', imageUrl: s.imageUrl ?? undefined, price: String(Number(s.price)), durationMinutes: String(s.durationMinutes), displayOrder: s.displayOrder, status: s.status, isActive: s.isActive } : EMPTY }); };
  async function save() {
    if (!edit) return;
    const f = edit.form;
    const price = Number(f.price), dur = Number(f.durationMinutes);
    if (f.name.trim().length < 2) return setErrMsg('Name is required');
    if (!Number.isFinite(price) || price < 0) return setErrMsg('Price must be 0 or more');
    if (!Number.isInteger(dur) || dur < 5 || dur > 480) return setErrMsg('Duration must be 5–480 minutes');
    setBusy(true); setErrMsg('');
    const dep = f.departmentId === NONE ? null : f.departmentId;
    const body = { name: f.name.trim(), description: f.description, price, durationMinutes: dur, displayOrder: Number(f.displayOrder) || 0, status: f.status, isActive: f.isActive, ...(f.slug ? { slug: f.slug.trim() } : {}) };
    try {
      if (edit.id) await api.patch(`/admin/services/${edit.id}`, { ...body, departmentId: dep, imageUrl: f.imageUrl ?? null });
      else await api.post('/admin/services', { ...body, ...(dep ? { departmentId: dep } : {}), ...(f.imageUrl ? { imageUrl: f.imageUrl } : {}) });
      toast({ title: edit.id ? 'Service updated' : 'Service created' }); setEdit(null); reload();
    } catch (e) { setErrMsg(apiMessage(e)); } finally { setBusy(false); }
  }
  async function remove() {
    if (!del) return;
    try { await api.delete(`/admin/services/${del.id}`); toast({ title: 'Service deleted' }); reload(); }
    catch (e) { toast({ variant: 'destructive', title: 'Could not delete', description: apiMessage(e) }); } finally { setDel(null); }
  }
  const set = <K extends keyof typeof EMPTY>(k: K, v: (typeof EMPTY)[K]) => setEdit((s) => s && { ...s, form: { ...s.form, [k]: v } });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-semibold">Services</h1><p className="text-sm text-muted-foreground">Treatments and consultations, with price and duration.</p></div>
        {write && <Button onClick={() => open()}><Plus className="mr-2 h-4 w-4" />New service</Button>}
      </div>
      <div className="flex flex-wrap gap-2">
        <Input placeholder="Search services…" className="max-w-xs" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} aria-label="Search services" />
        <Select value={deptFilter} onValueChange={(v) => { setDeptFilter(v); setPage(1); }}>
          <SelectTrigger className="w-52" aria-label="Department"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="all">All departments</SelectItem>{depts.data?.map((d) => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      <Card><CardContent className="p-0">
        {error ? <div className="p-4"><ErrorState message={error} onRetry={reload} /></div> : loading && !data ? <div className="p-4"><LoadingSkeleton /></div> : !data?.length ? <div className="p-4"><EmptyState title="No services" description="Add services patients can book." /></div> : (
          <Table>
            <TableHeader><TableRow><TableHead>{L('service')}</TableHead><TableHead>{L('department')}</TableHead><TableHead>{L('price')}</TableHead><TableHead>{L('duration')}</TableHead><TableHead>{L('status')}</TableHead><TableHead>{L('active')}</TableHead>{write && <ActionsHead label={L('actions')} />}</TableRow></TableHeader>
            <TableBody>{data.map((s) => (
              <TableRow key={s.id}>
                <TableCell><p className="font-medium">{s.name}</p><p className="text-xs text-muted-foreground">/{s.slug}</p></TableCell>
                <TableCell>{s.department?.name ?? '—'}</TableCell><TableCell className="tabular-nums">{money(s.price)}</TableCell><TableCell>{s.durationMinutes} min</TableCell>
                <TableCell><StatusBadge status={s.status} /></TableCell><TableCell><StatusBadge status={s.isActive ? 'ACTIVE' : 'INACTIVE'} /></TableCell>
                {write && <ActionsCell><Button size="icon" variant="ghost" aria-label={`Edit ${s.name}`} onClick={() => open(s)}><Pencil className="h-4 w-4" /></Button><Button size="icon" variant="ghost" aria-label={`Delete ${s.name}`} onClick={() => setDel(s)}><Trash2 className="h-4 w-4 text-destructive" /></Button></ActionsCell>}
              </TableRow>))}</TableBody>
          </Table>)}
      </CardContent></Card>
      {meta && <Pagination page={meta.page} totalPages={meta.totalPages} total={meta.total} onPage={setPage} />}

      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader><DialogTitle>{edit?.id ? 'Edit service' : 'New service'}</DialogTitle><DialogDescription>Price is in INR.</DialogDescription></DialogHeader>
          {edit && (
            <div className="space-y-4">
              <Field label="Name *"><Input value={edit.form.name} onChange={(e) => set('name', e.target.value)} maxLength={150} /></Field>
              <Field label="Department">
                <Select value={edit.form.departmentId} onValueChange={(v) => set('departmentId', v)}><SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value={NONE}>No department</SelectItem>{depts.data?.map((d) => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}</SelectContent></Select>
              </Field>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Price (₹)"><Input type="number" min={0} step="0.01" value={edit.form.price} onChange={(e) => set('price', e.target.value)} /></Field>
                <Field label="Duration (min)"><Input type="number" min={5} max={480} value={edit.form.durationMinutes} onChange={(e) => set('durationMinutes', e.target.value)} /></Field>
              </div>
              <Field label="URL slug" hint="Leave empty to generate from the name."><Input value={edit.form.slug} onChange={(e) => set('slug', e.target.value.toLowerCase())} /></Field>
              <Field label="Description"><Textarea rows={3} value={edit.form.description} onChange={(e) => set('description', e.target.value)} maxLength={5000} /></Field>
              <Field label="Image"><ImageUploader value={edit.form.imageUrl} onChange={(u) => set('imageUrl', u)} /></Field>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Display order"><Input type="number" min={0} value={edit.form.displayOrder} onChange={(e) => set('displayOrder', Number(e.target.value))} /></Field>
                <Field label="Website status"><Select value={edit.form.status} onValueChange={(v) => set('status', v as 'DRAFT' | 'PUBLISHED')}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="PUBLISHED">Published</SelectItem><SelectItem value="DRAFT">Draft</SelectItem></SelectContent></Select></Field>
              </div>
              <label className="flex items-center gap-2 text-sm"><Switch checked={edit.form.isActive} onCheckedChange={(v) => set('isActive', v)} />Active</label>
              {errMsg && <p role="alert" className="text-sm text-destructive">{errMsg}</p>}
            </div>)}
          <DialogFooter><Button variant="outline" onClick={() => setEdit(null)}>Cancel</Button><Button onClick={() => void save()} disabled={busy}>{busy ? 'Saving…' : 'Save'}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <ConfirmationModal open={!!del} onOpenChange={(o) => !o && setDel(null)} title={`Delete ${del?.name}?`} description="The service is removed from the website and from doctors. Past appointments keep their record." confirmLabel="Delete" destructive onConfirm={remove} />
    </div>
  );
}
