'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Eye, Plus, Trash2 } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ActionsCell, ActionsHead } from '@/components/admin/table-actions';
import { ConfirmationModal } from '@/components/admin/confirmation-modal';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/admin/page-states';
import { Pagination } from '@/components/admin/pagination';
import { StatusBadge } from '@/components/admin/status-badge';
import type { Department, DoctorRow } from '@/components/admin/doctors/types';
import { api, ApiError } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/auth-context';
import { useApi } from '@/hooks/use-api';
import { useDebounce } from '@/hooks/use-debounce';
import { useToast } from '@/hooks/use-toast';
import { useTableLabels } from '@/lib/columns/column-labels';

const COLS = [{ key: 'doctor', label: 'Doctor' }, { key: 'specialty', label: 'Specialty' }, { key: 'experience', label: 'Experience' }, { key: 'contact', label: 'Contact' }, { key: 'department', label: 'Department' }, { key: 'availability', label: 'Availability' }, { key: 'account', label: 'Account' }, { key: 'actions', label: 'Actions' }];

export default function DoctorsPage() {
  const L = useTableLabels('doctors', 'Doctors', COLS);
  const { can } = useAuth();
  const { toast } = useToast();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [dept, setDept] = useState('all');
  const [active, setActive] = useState('all');
  const [deleting, setDeleting] = useState<DoctorRow | null>(null);
  const q = useDebounce(search);
  const depts = useApi<Department[]>('/admin/departments');
  const { data, meta, loading, error, reload } = useApi<DoctorRow[]>('/admin/doctors', {
    page, limit: 15, search: q || undefined, departmentId: dept === 'all' ? undefined : dept, isActive: active === 'all' ? undefined : active,
  });
  const canWrite = can('doctors:write');

  async function toggle(d: DoctorRow) {
    try { await api.patch(`/admin/doctors/${d.id}`, { isActive: !d.isActive }); toast({ title: d.isActive ? 'Doctor deactivated' : 'Doctor activated' }); reload(); }
    catch (e) { toast({ variant: 'destructive', title: 'Update failed', description: e instanceof ApiError ? e.message : undefined }); }
  }
  async function confirmDelete() {
    if (!deleting) return;
    try { await api.delete(`/admin/doctors/${deleting.id}`); toast({ title: 'Doctor removed' }); reload(); }
    catch (e) { toast({ variant: 'destructive', title: 'Cannot delete', description: e instanceof ApiError ? e.message : undefined }); }
    setDeleting(null);
  }
  const availability = (d: DoctorRow) => !d.isActive || !d.isAvailable ? 'UNAVAILABLE' : d.onLeaveNow ? 'ON_LEAVE' : 'AVAILABLE';

  return (
    <Card>
      <CardContent className="space-y-4 pt-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <Input placeholder="Search name, specialty, phone…" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} className="sm:max-w-xs" aria-label="Search doctors" />
          <Select value={dept} onValueChange={(v) => { setDept(v); setPage(1); }}>
            <SelectTrigger className="sm:w-52" aria-label="Department"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="all">All departments</SelectItem>{depts.data?.map((d) => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}</SelectContent>
          </Select>
          <Select value={active} onValueChange={(v) => { setActive(v); setPage(1); }}>
            <SelectTrigger className="sm:w-40" aria-label="Status"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="all">Any status</SelectItem><SelectItem value="true">Active</SelectItem><SelectItem value="false">Inactive</SelectItem></SelectContent>
          </Select>
          {canWrite && <Button asChild className="sm:ml-auto"><Link href="/admin/doctors/create"><Plus className="mr-2 h-4 w-4" />Add doctor</Link></Button>}
        </div>
        {loading ? <LoadingSkeleton /> : error ? <ErrorState message={error} onRetry={reload} /> : !data?.length ? (
          <EmptyState title="No doctors found" description="Try changing the filters, or add a doctor." />
        ) : (
          <>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader><TableRow>
                  <TableHead>{L('doctor')}</TableHead><TableHead>{L('specialty')}</TableHead><TableHead>{L('experience')}</TableHead><TableHead>{L('contact')}</TableHead><TableHead>{L('department')}</TableHead><TableHead>{L('availability')}</TableHead><TableHead>{L('account')}</TableHead><ActionsHead label={L('actions')} />
                </TableRow></TableHeader>
                <TableBody>
                  {data.map((d) => (
                    <TableRow key={d.id}>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <Avatar><AvatarImage src={d.imageUrl ?? undefined} alt="" /><AvatarFallback>{d.name.replace(/^Dr\.?\s+/i, '').slice(0, 2).toUpperCase()}</AvatarFallback></Avatar>
                          <div><div className="font-medium">{d.name}</div><div className="max-w-[14rem] truncate text-xs text-muted-foreground">{d.qualifications}</div></div>
                        </div>
                      </TableCell>
                      <TableCell>{d.specialty}</TableCell>
                      <TableCell>{d.experienceYears} yrs</TableCell>
                      <TableCell><div className="text-sm">{d.phone ?? '—'}</div><div className="text-xs text-muted-foreground">{d.email}</div></TableCell>
                      <TableCell>{d.departments.map((x) => x.name).join(', ') || '—'}</TableCell>
                      <TableCell><StatusBadge status={availability(d)} /></TableCell>
                      <TableCell>
                        <Switch checked={d.isActive} disabled={!canWrite} onCheckedChange={() => void toggle(d)} aria-label={`Toggle ${d.name} active`} />
                      </TableCell>
                      <ActionsCell>
                        <Button asChild size="icon" variant="ghost"><Link href={`/admin/doctors/${d.id}`} aria-label={`View ${d.name}`}><Eye className="h-4 w-4" /></Link></Button>
                        {canWrite && <Button size="icon" variant="ghost" onClick={() => setDeleting(d)} aria-label={`Delete ${d.name}`}><Trash2 className="h-4 w-4 text-destructive" /></Button>}
                      </ActionsCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            {meta && <Pagination page={meta.page} totalPages={meta.totalPages} total={meta.total} onPage={setPage} />}
          </>
        )}
      </CardContent>
      <ConfirmationModal open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)} destructive confirmLabel="Delete" title="Delete this doctor?"
        description={`${deleting?.name ?? 'This doctor'} will be removed from the clinic and the public website. Doctors with upcoming appointments cannot be deleted — deactivate them instead.`} onConfirm={confirmDelete} />
    </Card>
  );
}
