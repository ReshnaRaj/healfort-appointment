'use client';

import { useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { downloadFile } from '@/lib/api/client';
import { useToast } from '@/hooks/use-toast';
import { money } from '@/lib/utils/datetime';
import { useTableLabels } from '@/lib/columns/column-labels';

export interface ReportColumn { key: string; label: string }
export interface ReportTableData { columns: ReportColumn[]; rows: Record<string, string | number>[] }
export interface ReportData {
  type: string; range: { from: string; to: string }; group: string;
  summary: Record<string, number | string>; tables: Record<string, ReportTableData>;
}

/** Display formatting derived from the column label the API sends (the CSV uses the raw numbers). */
function cell(col: ReportColumn, v: string | number | undefined) {
  if (v === undefined || v === null || v === '') return '—';
  if (typeof v === 'number') {
    if (/INR/.test(col.label)) return money(v);
    if (/%/.test(col.label)) return `${v}%`;
    return v.toLocaleString('en-IN');
  }
  return v;
}

export function ReportTableCard({ title, report, table = 'main', data, query, maxHeight = 'max-h-96' }: {
  title: string; report: string; table?: string; data: ReportTableData; query: Record<string, string | undefined>; maxHeight?: string;
}) {
  const { toast } = useToast();
  // Only the header text is customisable; number formatting below still keys off the built-in label (e.g. "INR", "%").
  const L = useTableLabels(`report-${report}${table === 'main' ? '' : `-${table}`}`, title, data.columns);
  const [busy, setBusy] = useState(false);
  async function exportCsv() {
    setBusy(true);
    try { await downloadFile(`/admin/reports/${report}/export`, { ...query, ...(table === 'main' ? {} : { table }) }, `${report}${table === 'main' ? '' : `-${table}`}.csv`); }
    catch { toast({ variant: 'destructive', title: 'Export failed', description: 'The report could not be exported. Try again.' }); }
    finally { setBusy(false); }
  }
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-base">{title}</CardTitle>
        <Button size="sm" variant="outline" onClick={() => void exportCsv()} disabled={busy || data.rows.length === 0}>{busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Download className="mr-1.5 h-4 w-4" />}Export CSV</Button>
      </CardHeader>
      <CardContent className="p-0">
        {data.rows.length === 0 ? <p className="p-6 text-center text-sm text-muted-foreground">No data for this selection.</p> : (
          <div className={`${maxHeight} overflow-auto`}>
            <Table>
              <TableHeader className="sticky top-0 bg-card"><TableRow>{data.columns.map((c, i) => <TableHead key={c.key} className={i === 0 ? '' : 'text-right'}>{L(c.key)}</TableHead>)}</TableRow></TableHeader>
              <TableBody>{data.rows.map((r, i) => (
                <TableRow key={i}>{data.columns.map((c, j) => <TableCell key={c.key} className={j === 0 ? 'font-medium' : 'text-right tabular-nums'}>{cell(c, r[c.key])}</TableCell>)}</TableRow>))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
