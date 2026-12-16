'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ActionsCell, ActionsHead } from '@/components/admin/table-actions';
import { ConfirmationModal } from '@/components/admin/confirmation-modal';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/admin/page-states';
import { Pagination } from '@/components/admin/pagination';
import { api, ApiError } from '@/lib/api/client';
import { ROLE_LABEL, useAuth, type Role } from '@/lib/auth/auth-context';
import { passwordSchema } from '@/lib/auth/password-schema';
import { useApi } from '@/hooks/use-api';
import { useDebounce } from '@/hooks/use-debounce';
import { useToast } from '@/hooks/use-toast';
import { useTableLabels } from '@/lib/columns/column-labels';

interface UserRow { id: string; name: string; email: string; role: Role; isActive: boolean; lastLoginAt?: string | null }
interface UserDetail extends UserRow { overrides: { permission: string; granted: boolean }[]; permissions: string[] }

const OVERRIDABLE = [
  { key: 'cctv:view', label: 'View CCTV' }, { key: 'cctv:manage', label: 'Manage cameras' }, { key: 'cctv:logs', label: 'CCTV access logs' },
  { key: 'patients:medical', label: 'View medical details' }, { key: 'reports:read', label: 'View reports' },
];

const createSchema = z.object({
  name: z.string().trim().min(2, 'Name is required'),
  email: z.string().trim().email('Valid email required'),
  role: z.enum(['CLINIC_ADMIN', 'RECEPTIONIST', 'DOCTOR', 'SUPER_ADMIN']),
  password: passwordSchema,
});
type CreateValues = z.infer<typeof createSchema>;

const COLS = [{ key: 'name', label: 'Name' }, { key: 'email', label: 'Email' }, { key: 'role', label: 'Role' }, { key: 'status', label: 'Status' }, { key: 'actions', label: 'Actions' }];

export default function UsersPage() {
  const L = useTableLabels('users', 'Users', COLS);
  const { user: me } = useAuth();
  const { toast } = useToast();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('all');
  const q = useDebounce(search);
  const { data, meta, loading, error, reload } = useApi<UserRow[]>('/admin/users', { page, limit: 15, search: q || undefined, role: role === 'all' ? undefined : role, sortBy: 'name', sortOrder: 'asc' });
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<UserRow | null>(null);
  const [deleting, setDeleting] = useState<UserRow | null>(null);
  const isSuper = me?.role === 'SUPER_ADMIN';
  const canWrite = !!me?.permissions.includes('users:write');

  async function toggleActive(u: UserRow) {
    try { await api.patch(`/admin/users/${u.id}`, { isActive: !u.isActive }); toast({ title: u.isActive ? 'User deactivated' : 'User activated' }); reload(); }
    catch (e) { toast({ variant: 'destructive', title: 'Update failed', description: e instanceof ApiError ? e.message : undefined }); }
  }
  async function confirmDelete() {
    if (!deleting) return;
    try { await api.delete(`/admin/users/${deleting.id}`); toast({ title: 'User deleted' }); setDeleting(null); reload(); }
    catch (e) { toast({ variant: 'destructive', title: 'Delete failed', description: e instanceof ApiError ? e.message : undefined }); setDeleting(null); }
  }

  return (
    <Card>
      <CardContent className="space-y-4 pt-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <Input placeholder="Search name or email…" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} className="sm:max-w-xs" aria-label="Search users" />
          <Select value={role} onValueChange={(v) => { setRole(v); setPage(1); }}>
            <SelectTrigger className="sm:w-48" aria-label="Role"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="all">All roles</SelectItem>{(Object.keys(ROLE_LABEL) as Role[]).map((r) => <SelectItem key={r} value={r}>{ROLE_LABEL[r]}</SelectItem>)}</SelectContent>
          </Select>
          {canWrite && <Button className="sm:ml-auto" onClick={() => setCreateOpen(true)}><Plus className="mr-2 h-4 w-4" />Add user</Button>}
        </div>

        {loading ? <LoadingSkeleton /> : error ? <ErrorState message={error} onRetry={reload} /> : !data?.length ? <EmptyState title="No users found" /> : (
          <>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader><TableRow><TableHead>{L('name')}</TableHead><TableHead>{L('email')}</TableHead><TableHead>{L('role')}</TableHead><TableHead>{L('status')}</TableHead><ActionsHead label={L('actions')} /></TableRow></TableHeader>
                <TableBody>
                  {data.map((u) => (
                    <TableRow key={u.id}>
                      <TableCell className="font-medium">{u.name}</TableCell>
                      <TableCell>{u.email}</TableCell>
                      <TableCell><Badge variant="outline">{ROLE_LABEL[u.role]}</Badge></TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <Switch checked={u.isActive} disabled={!canWrite || u.id === me?.id || (u.role === 'SUPER_ADMIN' && !isSuper)} onCheckedChange={() => void toggleActive(u)} aria-label={`Toggle ${u.name} active`} />
                          <span className="text-xs text-muted-foreground">{u.isActive ? 'Active' : 'Inactive'}</span>
                        </div>
                      </TableCell>
                      <ActionsCell>
                        {canWrite && (u.role !== 'SUPER_ADMIN' || isSuper) && <>
                          <Button size="icon" variant="ghost" onClick={() => setEditing(u)} aria-label={`Edit ${u.name}`}><Pencil className="h-4 w-4" /></Button>
                          {u.id !== me?.id && <Button size="icon" variant="ghost" onClick={() => setDeleting(u)} aria-label={`Delete ${u.name}`}><Trash2 className="h-4 w-4 text-destructive" /></Button>}
                        </>}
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

      <CreateUserDialog open={createOpen} onOpenChange={setCreateOpen} isSuper={isSuper} onDone={reload} />
      {editing && <EditUserDialog user={editing} isSuper={isSuper} onClose={() => setEditing(null)} onDone={reload} />}
      <ConfirmationModal open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)} destructive confirmLabel="Delete" title="Delete this user?" description={`${deleting?.name ?? 'This user'} will lose access immediately. This cannot be undone.`} onConfirm={confirmDelete} />
    </Card>
  );
}

function CreateUserDialog({ open, onOpenChange, isSuper, onDone }: { open: boolean; onOpenChange: (o: boolean) => void; isSuper: boolean; onDone: () => void }) {
  const { toast } = useToast();
  const [error, setError] = useState<string | null>(null);
  const form = useForm<CreateValues>({ resolver: zodResolver(createSchema), defaultValues: { name: '', email: '', role: 'RECEPTIONIST', password: '' } });
  async function onSubmit(v: CreateValues) {
    setError(null);
    try { await api.post('/admin/users', v); toast({ title: 'User created' }); form.reset(); onOpenChange(false); onDone(); }
    catch (e) { setError(e instanceof ApiError ? e.message : 'Could not create user'); }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>Add user</DialogTitle><DialogDescription>They can change the password after first sign-in.</DialogDescription></DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-3" noValidate>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <FormField control={form.control} name="name" render={({ field }) => <FormItem><FormLabel>Name</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>} />
            <FormField control={form.control} name="email" render={({ field }) => <FormItem><FormLabel>Email</FormLabel><FormControl><Input type="email" {...field} /></FormControl><FormMessage /></FormItem>} />
            <FormField control={form.control} name="role" render={({ field }) => (
              <FormItem><FormLabel>Role</FormLabel>
                <Select value={field.value} onValueChange={field.onChange}>
                  <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                  <SelectContent>{(Object.keys(ROLE_LABEL) as Role[]).filter((r) => isSuper || r !== 'SUPER_ADMIN').map((r) => <SelectItem key={r} value={r}>{ROLE_LABEL[r]}</SelectItem>)}</SelectContent>
                </Select><FormMessage />
              </FormItem>
            )} />
            <FormField control={form.control} name="password" render={({ field }) => <FormItem><FormLabel>Temporary password</FormLabel><FormControl><Input type="password" autoComplete="new-password" {...field} /></FormControl><FormMessage /></FormItem>} />
            <DialogFooter><Button type="submit" disabled={form.formState.isSubmitting}>{form.formState.isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Create user</Button></DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

function EditUserDialog({ user, isSuper, onClose, onDone }: { user: UserRow; isSuper: boolean; onClose: () => void; onDone: () => void }) {
  const { toast } = useToast();
  const detail = useApi<UserDetail>(`/admin/users/${user.id}`);
  const [name, setName] = useState(user.name);
  const [role, setRole] = useState<Role>(user.role);
  const [overrides, setOverrides] = useState<Record<string, boolean> | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const current = overrides ?? Object.fromEntries((detail.data?.overrides ?? []).map((o) => [o.permission, o.granted]));
  const isGranted = (key: string) => (key in current ? current[key] : !!detail.data?.permissions.includes(key));

  async function save() {
    setSaving(true); setError(null);
    try {
      await api.patch(`/admin/users/${user.id}`, { name, role });
      if (isSuper && overrides) await api.put(`/admin/users/${user.id}/permissions`, { overrides: Object.entries(overrides).map(([permission, granted]) => ({ permission, granted })) });
      toast({ title: 'User updated' }); onDone(); onClose();
    } catch (e) { setError(e instanceof ApiError ? e.message : 'Update failed'); } finally { setSaving(false); }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Edit {user.name}</DialogTitle><DialogDescription>{user.email}</DialogDescription></DialogHeader>
        <div className="space-y-4">
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="space-y-1"><label className="text-sm font-medium" htmlFor="eu-name">Name</label><Input id="eu-name" value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div className="space-y-1"><label className="text-sm font-medium">Role</label>
            <Select value={role} onValueChange={(v) => setRole(v as Role)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{(Object.keys(ROLE_LABEL) as Role[]).filter((r) => isSuper || r !== 'SUPER_ADMIN').map((r) => <SelectItem key={r} value={r}>{ROLE_LABEL[r]}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          {isSuper && (
            <div className="space-y-2 rounded-lg border p-3">
              <p className="text-sm font-medium">Additional permissions <span className="font-normal text-muted-foreground">(overrides role defaults)</span></p>
              {detail.loading ? <LoadingSkeleton rows={2} /> : OVERRIDABLE.map((p) => (
                <label key={p.key} className="flex items-center gap-2 text-sm">
                  <Checkbox checked={isGranted(p.key)} onCheckedChange={(c) => setOverrides({ ...current, [p.key]: c === true })} />{p.label}
                </label>
              ))}
            </div>
          )}
        </div>
        <DialogFooter><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={() => void save()} disabled={saving}>{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
