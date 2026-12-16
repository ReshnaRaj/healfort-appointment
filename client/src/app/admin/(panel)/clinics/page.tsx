'use client';

import { useMemo, useState } from 'react';
import { ArrowLeftRight, Eye, Pencil, Plus } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ActionsCell, ActionsHead } from '@/components/admin/table-actions';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/admin/page-states';
import { Pagination } from '@/components/admin/pagination';
import { CreateClinicDialog, EditClinicDialog, StatusPill, ViewClinicDialog } from '@/components/admin/clinics/clinic-dialogs';
import { useSwitchClinic } from '@/components/admin/clinic-switcher';
import type { ClinicRow } from '@/components/admin/clinics/types';
import { useAuth } from '@/lib/auth/auth-context';
import { fmtDate } from '@/lib/utils/datetime';
import { useApi } from '@/hooks/use-api';
import { useTableLabels } from '@/lib/columns/column-labels';

const PAGE_SIZE = 10;

const COLS = [{ key: 'name', label: 'Clinic' }, { key: 'slug', label: 'Slug' }, { key: 'status', label: 'Status' }, { key: 'created', label: 'Created' }, { key: 'actions', label: 'Actions' }];

export default function ClinicsPage() {
  const L = useTableLabels('clinics', 'Clinics', COLS);
  const { user, can, activeClinic, reload: reloadSession } = useAuth();
  const switchTo = useSwitchClinic();
  const allowed = can('clinics:manage');
  // The server enforces this too; skipping the request just avoids a pointless 403 for other roles.
  const { data, loading, error, reload } = useApi<ClinicRow[]>(allowed ? '/admin/clinics' : null);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [createOpen, setCreateOpen] = useState(false);
  const [viewing, setViewing] = useState<ClinicRow | null>(null);
  const [editing, setEditing] = useState<ClinicRow | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data ?? []).filter((c) => !q || c.name.toLowerCase().includes(q) || c.slug.toLowerCase().includes(q));
  }, [data, search]);
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const rows = filtered.slice((Math.min(page, totalPages) - 1) * PAGE_SIZE, Math.min(page, totalPages) * PAGE_SIZE);

  if (!allowed) return <EmptyState title="Access denied" description="Only a Super Admin can manage clinics." />;

  const switchButton = (c: ClinicRow) => {
    const current = c.id === activeClinic?.id;
    return (
      <Button size="sm" variant={current ? 'secondary' : 'outline'} disabled={current || !c.isActive} onClick={() => switchTo({ id: c.id, name: c.name, slug: c.slug })} aria-label={`Switch to ${c.name}`}>
        <ArrowLeftRight className="mr-1 h-4 w-4" /><span className="hidden lg:inline">{current ? 'Viewing' : 'Switch'}</span>
      </Button>
    );
  };

  return (
    <Card>
      <CardContent className="space-y-4 pt-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <Input placeholder="Search by name or slug…" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} className="sm:max-w-xs" aria-label="Search clinics" />
          <Button className="sm:ml-auto" onClick={() => setCreateOpen(true)}><Plus className="mr-2 h-4 w-4" />Add new clinic</Button>
        </div>

        {loading ? <LoadingSkeleton /> : error ? <ErrorState message={error} onRetry={reload} /> : !data?.length ? (
          <EmptyState title="No clinics yet" description="Add the first clinic to get started." action={<Button onClick={() => setCreateOpen(true)}><Plus className="mr-2 h-4 w-4" />Add new clinic</Button>} />
        ) : !filtered.length ? <EmptyState title="No clinics match your search" /> : (
          <>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader><TableRow>
                  <TableHead>{L('name')}</TableHead><TableHead>{L('slug')}</TableHead><TableHead>{L('status')}</TableHead><TableHead className="hidden md:table-cell">{L('created')}</TableHead><ActionsHead label={L('actions')} />
                </TableRow></TableHeader>
                <TableBody>
                  {rows.map((c) => (
                    <TableRow key={c.id}>
                      <TableCell className="font-medium">
                        <div className="flex flex-wrap items-center gap-2">{c.name}
                          {c.id === user?.clinicId && <Badge variant="outline">Your clinic</Badge>}
                          {c.id === activeClinic?.id && c.id !== user?.clinicId && <Badge>Viewing</Badge>}
                        </div>
                      </TableCell>
                      <TableCell className="font-mono text-xs">{c.slug}</TableCell>
                      <TableCell><StatusPill active={c.isActive} /></TableCell>
                      <TableCell className="hidden md:table-cell">{fmtDate(c.createdAt)}</TableCell>
                      <ActionsCell>
                          <Button size="icon" variant="ghost" onClick={() => setViewing(c)} aria-label={`View ${c.name}`}><Eye className="h-4 w-4" /></Button>
                          <Button size="icon" variant="ghost" onClick={() => setEditing(c)} aria-label={`Edit ${c.name}`}><Pencil className="h-4 w-4" /></Button>
                          {switchButton(c)}
                      </ActionsCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <Pagination page={Math.min(page, totalPages)} totalPages={totalPages} total={filtered.length} onPage={setPage} />
          </>
        )}
      </CardContent>

      <CreateClinicDialog open={createOpen} onOpenChange={setCreateOpen} existingSlugs={(data ?? []).map((c) => c.slug)} onDone={reload} />
      {viewing && (
        <ViewClinicDialog clinic={viewing} current={viewing.id === activeClinic?.id} onClose={() => setViewing(null)}
          onEdit={() => { setEditing(viewing); setViewing(null); }}
          onSwitch={() => { switchTo({ id: viewing.id, name: viewing.name, slug: viewing.slug }); setViewing(null); }} />
      )}
      {editing && (
        <EditClinicDialog clinic={editing} isHome={editing.id === user?.clinicId} onClose={() => setEditing(null)}
          onSaved={(u) => {
            reload();
            // Re-reads the session: refreshes the name shown for the active clinic, or drops the switch if that clinic was just deactivated.
            void reloadSession();
            if (!u.isActive && u.id === activeClinic?.id) switchTo(null);
          }} />
      )}
    </Card>
  );
}
