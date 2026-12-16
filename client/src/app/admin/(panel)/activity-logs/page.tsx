'use client';

import { useState } from 'react';
import { Download, Eye } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/admin/page-states';
import { Pagination } from '@/components/admin/pagination';
import { downloadFile } from '@/lib/api/client';
import { useApi } from '@/hooks/use-api';
import { useDebounce } from '@/hooks/use-debounce';
import { useToast } from '@/hooks/use-toast';
import { fmtDateTime } from '@/lib/utils/datetime';
import { useTableLabels } from '@/lib/columns/column-labels';

interface Log { id: string; createdAt: string; userName?: string | null; userId?: string | null; action: string; module: string; summary?: string | null; entityId?: string | null; ip?: string | null; changes?: Record<string, unknown> | null }
interface UserRow { id: string; name: string }
const ALL = 'all';
/** Clinic-local day bounds as ISO instants (the clinic runs on IST, UTC+05:30). */
const dayStart = (d: string) => `${d}T00:00:00+05:30`;
const dayEnd = (d: string) => `${d}T23:59:59.999+05:30`;

const COLS = [{ key: 'time', label: 'Time' }, { key: 'user', label: 'User' }, { key: 'module', label: 'Module' }, { key: 'action', label: 'Action' }, { key: 'summary', label: 'Summary' }];

export default function ActivityLogsPage() {
  const L = useTableLabels('activity-logs', 'Activity logs', COLS);
  const { toast } = useToast();
  const [page, setPage] = useState(1);
  const [module, setModule] = useState(ALL);
  const [userId, setUserId] = useState(ALL);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [search, setSearch] = useState('');
  const [detail, setDetail] = useState<Log | null>(null);
  const q = useDebounce(search);
  const rangeOk = !from || !to || from <= to;
  const query = {
    module: module === ALL ? undefined : module, userId: userId === ALL ? undefined : userId, search: q || undefined,
    from: from ? dayStart(from) : undefined, to: to ? dayEnd(to) : undefined,
  };
  const { data, meta, loading, error, reload } = useApi<Log[]>(rangeOk ? '/admin/activity-logs' : null, { page, limit: 20, ...query });
  const modules = useApi<string[]>('/admin/activity-logs/modules');
  const users = useApi<UserRow[]>('/admin/users', { limit: 100 });
  const reset = (set: (v: string) => void) => (v: string) => { set(v); setPage(1); };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-2xl font-semibold">Activity log</h1><p className="text-sm text-muted-foreground">A read-only record of who did what. Entries cannot be edited or deleted, and never contain passwords or clinical notes.</p></div>
        <Button variant="outline" disabled={!rangeOk} onClick={() => downloadFile('/admin/activity-logs/export', query, 'activity-log.csv').catch(() => toast({ variant: 'destructive', title: 'Export failed' }))}><Download className="mr-2 h-4 w-4" />Export CSV</Button>
      </div>
      <Card>
        <CardContent className="space-y-4 pt-6">
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filters">
            <Input placeholder="Search activity…" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} className="w-60" aria-label="Search activity" />
            <Select value={module} onValueChange={reset(setModule)}>
              <SelectTrigger className="w-44" aria-label="Module"><SelectValue placeholder="Module" /></SelectTrigger>
              <SelectContent><SelectItem value={ALL}>All modules</SelectItem>{modules.data?.map((m) => <SelectItem key={m} value={m} className="capitalize">{m}</SelectItem>)}</SelectContent>
            </Select>
            <Select value={userId} onValueChange={reset(setUserId)}>
              <SelectTrigger className="w-48" aria-label="User"><SelectValue placeholder="User" /></SelectTrigger>
              <SelectContent><SelectItem value={ALL}>All users</SelectItem>{users.data?.map((u) => <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>)}</SelectContent>
            </Select>
            <div className="flex items-center gap-2">
              <Input type="date" aria-label="From date" className="h-9 w-40" value={from} max={to || undefined} onChange={(e) => { setFrom(e.target.value); setPage(1); }} />
              <span className="text-muted-foreground">to</span>
              <Input type="date" aria-label="To date" className="h-9 w-40" value={to} min={from || undefined} onChange={(e) => { setTo(e.target.value); setPage(1); }} />
              {(from || to) && <Button variant="ghost" size="sm" onClick={() => { setFrom(''); setTo(''); setPage(1); }}>Clear dates</Button>}
            </div>
            {!rangeOk && <p role="alert" className="text-sm text-destructive">“From” must not be after “To”.</p>}
          </div>

          {error ? <ErrorState message={error} onRetry={reload} /> : loading && !data ? <LoadingSkeleton /> : !data?.length ? <EmptyState title="No activity found" description="Try widening the filters. Actions taken in the panel appear here." /> : (
            <>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader><TableRow><TableHead>{L('time')}</TableHead><TableHead>{L('user')}</TableHead><TableHead>{L('module')}</TableHead><TableHead>{L('action')}</TableHead><TableHead>{L('summary')}</TableHead><TableHead className="w-12"><span className="sr-only">Details</span></TableHead></TableRow></TableHeader>
                  <TableBody>
                    {data.map((l) => (
                      <TableRow key={l.id}>
                        <TableCell className="whitespace-nowrap text-sm">{fmtDateTime(l.createdAt)}</TableCell>
                        <TableCell>{l.userName ?? 'System'}</TableCell>
                        <TableCell className="capitalize">{l.module}</TableCell>
                        <TableCell><code className="text-xs">{l.action}</code></TableCell>
                        <TableCell className="max-w-xs truncate" title={l.summary ?? ''}>{l.summary ?? ''}</TableCell>
                        <TableCell><Button size="icon" variant="ghost" aria-label="View details" onClick={() => setDetail(l)}><Eye className="h-4 w-4" /></Button></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              {meta && <Pagination page={meta.page} totalPages={meta.totalPages} total={meta.total} onPage={setPage} />}
            </>
          )}
        </CardContent>
      </Card>

      <Dialog open={!!detail} onOpenChange={(o) => !o && setDetail(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader><DialogTitle>Activity details</DialogTitle><DialogDescription>{detail && fmtDateTime(detail.createdAt)}</DialogDescription></DialogHeader>
          {detail && (
            <dl className="grid grid-cols-[7rem_1fr] gap-x-3 gap-y-2 text-sm">
              <dt className="text-muted-foreground">User</dt><dd>{detail.userName ?? 'System'}</dd>
              <dt className="text-muted-foreground">Module</dt><dd className="capitalize">{detail.module}</dd>
              <dt className="text-muted-foreground">Action</dt><dd><code className="text-xs">{detail.action}</code></dd>
              <dt className="text-muted-foreground">Summary</dt><dd>{detail.summary ?? '—'}</dd>
              {detail.entityId && <><dt className="text-muted-foreground">Record</dt><dd className="break-all font-mono text-xs">{detail.entityId}</dd></>}
              {detail.ip && <><dt className="text-muted-foreground">IP address</dt><dd>{detail.ip}</dd></>}
              {detail.changes && Object.keys(detail.changes).length > 0 && (
                <><dt className="text-muted-foreground">Changes</dt><dd><pre className="overflow-auto rounded bg-muted p-2 text-xs">{JSON.stringify(detail.changes, null, 2)}</pre></dd></>
              )}
            </dl>
          )}
          <Badge variant="outline" className="w-fit">Read-only audit entry</Badge>
        </DialogContent>
      </Dialog>
    </div>
  );
}
