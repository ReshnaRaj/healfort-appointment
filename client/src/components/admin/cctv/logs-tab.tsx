'use client';

import { useState } from 'react';
import { Download } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/admin/page-states';
import { Pagination } from '@/components/admin/pagination';
import { labelize } from '@/components/admin/status-badge';
import { downloadFile } from '@/lib/api/client';
import { useApi } from '@/hooks/use-api';
import { useToast } from '@/hooks/use-toast';
import { fmtDateTime } from '@/lib/utils/datetime';
import type { AccessLogRow, Camera } from './types';
import { useTableLabels } from '@/lib/columns/column-labels';

const ACTIONS = ['CAMERA_LIST_VIEWED', 'LIVE_STREAM_OPENED', 'LIVE_STREAM_CLOSED', 'CAMERA_CREATED', 'CAMERA_UPDATED', 'CAMERA_DELETED', 'CONNECTION_TESTED', 'ACCESS_DENIED'];
const ALL = 'all';

const COLS = [{ key: 'time', label: 'Time' }, { key: 'user', label: 'User' }, { key: 'camera', label: 'Camera' }, { key: 'action', label: 'Action' }, { key: 'outcome', label: 'Outcome' }, { key: 'detail', label: 'Detail' }, { key: 'ip', label: 'IP' }];

export function LogsTab({ cameras }: { cameras?: Camera[] }) {
  const L = useTableLabels('cctv-logs', 'CCTV access log', COLS);
  const { toast } = useToast();
  const [page, setPage] = useState(1);
  const [action, setAction] = useState(ALL);
  const [ok, setOk] = useState(ALL);
  const [cam, setCam] = useState(ALL);
  const query = { action: action === ALL ? undefined : action, success: ok === ALL ? undefined : ok, cameraId: cam === ALL ? undefined : cam };
  const { data, meta, loading, error, reload } = useApi<AccessLogRow[]>('/admin/cctv/logs', { page, limit: 20, ...query });
  const onChange = (set: (v: string) => void) => (v: string) => { set(v); setPage(1); };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Select value={action} onValueChange={onChange(setAction)}><SelectTrigger className="w-52" aria-label="Action"><SelectValue /></SelectTrigger><SelectContent><SelectItem value={ALL}>All actions</SelectItem>{ACTIONS.map((a) => <SelectItem key={a} value={a}>{labelize(a)}</SelectItem>)}</SelectContent></Select>
        <Select value={cam} onValueChange={onChange(setCam)}><SelectTrigger className="w-52" aria-label="Camera"><SelectValue /></SelectTrigger><SelectContent><SelectItem value={ALL}>All cameras</SelectItem>{cameras?.map((c) => <SelectItem key={c.id} value={c.id}>{c.cameraName}</SelectItem>)}</SelectContent></Select>
        <Select value={ok} onValueChange={onChange(setOk)}><SelectTrigger className="w-44" aria-label="Outcome"><SelectValue /></SelectTrigger><SelectContent><SelectItem value={ALL}>Any outcome</SelectItem><SelectItem value="true">Success</SelectItem><SelectItem value="false">Denied / failed</SelectItem></SelectContent></Select>
        <Button variant="outline" className="ml-auto" onClick={() => downloadFile('/admin/cctv/logs/export', query, 'cctv-access-log.csv').catch(() => toast({ variant: 'destructive', title: 'Export failed' }))}><Download className="mr-2 h-4 w-4" />Export CSV</Button>
      </div>
      <Card><CardContent className="p-0">
        {error ? <div className="p-4"><ErrorState message={error} onRetry={reload} /></div>
          : loading && !data ? <div className="p-4"><LoadingSkeleton /></div>
          : !data?.length ? <div className="p-4"><EmptyState title="No log entries" /></div> : (
            <Table>
              <TableHeader><TableRow><TableHead>{L('time')}</TableHead><TableHead>{L('user')}</TableHead><TableHead>{L('camera')}</TableHead><TableHead>{L('action')}</TableHead><TableHead>{L('outcome')}</TableHead><TableHead>{L('detail')}</TableHead><TableHead>{L('ip')}</TableHead></TableRow></TableHeader>
              <TableBody>{data.map((l) => (
                <TableRow key={l.id}>
                  <TableCell className="whitespace-nowrap text-xs">{fmtDateTime(l.createdAt)}</TableCell>
                  <TableCell>{l.userName ?? '—'}</TableCell><TableCell>{l.cameraName ?? '—'}</TableCell>
                  <TableCell className="text-sm">{labelize(l.action)}</TableCell>
                  <TableCell>{l.success ? <Badge variant="outline" className="border-transparent bg-emerald-100 text-emerald-800">Success</Badge> : <Badge variant="outline" className="border-transparent bg-red-100 text-red-800">Denied / failed</Badge>}</TableCell>
                  <TableCell className="max-w-xs truncate text-xs text-muted-foreground" title={l.detail ?? ''}>{l.detail ?? ''}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">{l.ip}</TableCell>
                </TableRow>))}
              </TableBody>
            </Table>)}
      </CardContent></Card>
      {meta && <Pagination page={meta.page} totalPages={meta.totalPages} total={meta.total} onPage={setPage} />}
    </div>
  );
}
