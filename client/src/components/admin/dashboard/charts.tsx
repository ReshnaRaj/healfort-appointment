'use client';

import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Table2, BarChart3 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { labelize } from '@/components/admin/status-badge';

/* Categorical slots 1–2 of the validated palette (blue, orange), stepped separately for dark.
   Orange is <3:1 on white, so every chart ships a legend, a tooltip and a table view. */
export const VIZ_STYLE = `
.viz{--series-1:#257de0;--series-2:#f47230;--grid:hsl(var(--border));--axis:hsl(var(--muted-foreground))}
.dark .viz{--series-1:#338ced;--series-2:#e76624}
`;
const S1 = 'var(--series-1)', S2 = 'var(--series-2)';

/** "2026-12-12" → "12 Dec", "2026-12" → "Dec 26" */
export function shortLabel(l: string) {
  const d = new Date(l.length === 7 ? `${l}-01T00:00:00Z` : `${l}T00:00:00Z`);
  return l.length === 7 ? d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit', timeZone: 'UTC' }) : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

function TooltipBox({ active, payload, label, fmt }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border bg-popover px-3 py-2 text-xs shadow-md">
      <p className="mb-1 font-medium">{label}</p>
      {payload.map((p: any) => (
        <p key={p.dataKey} className="flex items-center gap-2"><span aria-hidden className="inline-block h-2 w-2 rounded-full" style={{ background: p.color }} />{p.name}: <b>{fmt ? fmt(p.value) : p.value}</b></p>
      ))}
    </div>
  );
}

interface Col { key: string; name: string; color: string }

function ChartCard({ title, description, columns, rows, empty, children, labelOf = (r: any) => r.label, fmt }: {
  title: string; description?: string; columns: Col[]; rows: any[]; empty: boolean; children: React.ReactNode; labelOf?: (r: any) => string; fmt?: (n: number) => string;
}) {
  const [table, setTable] = useState(false);
  return (
    <Card className="viz">
      <CardHeader className="flex-row items-start justify-between space-y-0 pb-2">
        <div><CardTitle className="text-base">{title}</CardTitle>{description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}</div>
        {!empty && <Button variant="ghost" size="sm" className="h-8 gap-1 text-xs" onClick={() => setTable((t) => !t)} aria-pressed={table}>{table ? <BarChart3 className="h-3.5 w-3.5" /> : <Table2 className="h-3.5 w-3.5" />}{table ? 'Chart' : 'Table'}</Button>}
      </CardHeader>
      <CardContent>
        {empty ? <p className="flex h-56 items-center justify-center text-sm text-muted-foreground">No data for this selection.</p>
          : table ? (
            <div className="max-h-56 overflow-auto"><table className="w-full text-sm"><thead className="sticky top-0 bg-card text-left text-xs text-muted-foreground"><tr><th className="py-1 pr-3 font-medium">Period</th>{columns.map((c) => <th key={c.key} className="py-1 text-right font-medium">{c.name}</th>)}</tr></thead>
              <tbody>{rows.map((r, i) => <tr key={i} className="border-t"><td className="py-1 pr-3">{labelOf(r)}</td>{columns.map((c) => <td key={c.key} className="py-1 text-right tabular-nums">{fmt ? fmt(r[c.key]) : r[c.key]}</td>)}</tr>)}</tbody></table></div>
          ) : <div className="h-56 w-full">{children}</div>}
      </CardContent>
    </Card>
  );
}

const axisProps = { tick: { fill: 'var(--axis)', fontSize: 11 }, tickLine: false, axisLine: false } as const;
const grid = <CartesianGrid vertical={false} stroke="var(--grid)" strokeOpacity={0.7} />;
const legend = <Legend verticalAlign="top" align="right" height={28} iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />;

export function AppointmentsOverTime({ series }: { series: { label: string; total: number }[] }) {
  const data = series.map((s) => ({ ...s, name: shortLabel(s.label) }));
  return (
    <ChartCard title="Appointments over time" description="All statuses, by appointment date" columns={[{ key: 'total', name: 'Appointments', color: S1 }]} rows={series.map((s) => ({ ...s, label: shortLabel(s.label) }))} empty={series.every((s) => s.total === 0)}>
      <ResponsiveContainer><LineChart data={data} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>{grid}
        <XAxis dataKey="name" {...axisProps} minTickGap={16} /><YAxis allowDecimals={false} {...axisProps} />
        <Tooltip content={<TooltipBox />} cursor={{ stroke: 'var(--axis)', strokeDasharray: 3 }} />
        <Line type="monotone" dataKey="total" name="Appointments" stroke={S1} strokeWidth={2} dot={data.length <= 31 ? { r: 3, stroke: 'hsl(var(--card))', strokeWidth: 2, fill: S1 } : false} activeDot={{ r: 5 }} />
      </LineChart></ResponsiveContainer>
    </ChartCard>
  );
}

export function CompletedVsCancelled({ series }: { series: { label: string; completed: number; cancelled: number }[] }) {
  const data = series.map((s) => ({ ...s, name: shortLabel(s.label) }));
  return (
    <ChartCard title="Completed vs cancelled" description="Per period" columns={[{ key: 'completed', name: 'Completed', color: S1 }, { key: 'cancelled', name: 'Cancelled', color: S2 }]} rows={data.map((d) => ({ ...d, label: d.name }))} empty={series.every((s) => s.completed + s.cancelled === 0)}>
      <ResponsiveContainer><BarChart data={data} margin={{ top: 8, right: 8, left: -20, bottom: 0 }} barGap={2}>{grid}
        <XAxis dataKey="name" {...axisProps} minTickGap={16} /><YAxis allowDecimals={false} {...axisProps} />
        <Tooltip content={<TooltipBox />} cursor={{ fill: 'var(--grid)', fillOpacity: 0.3 }} />{legend}
        <Bar dataKey="completed" name="Completed" fill={S1} radius={[4, 4, 0, 0]} maxBarSize={22} />
        <Bar dataKey="cancelled" name="Cancelled" fill={S2} radius={[4, 4, 0, 0]} maxBarSize={22} />
      </BarChart></ResponsiveContainer>
    </ChartCard>
  );
}

/** Status is a nominal split with 7 values: one hue, sorted horizontal bars with the count on the bar, instead of 7 colours. */
export function StatusDistribution({ items }: { items: { status: string; count: number }[] }) {
  const data = [...items].sort((a, b) => b.count - a.count).map((i) => ({ name: labelize(i.status), count: i.count }));
  return (
    <ChartCard title="Status distribution" description="Appointments in the selected range" columns={[{ key: 'count', name: 'Appointments', color: S1 }]} rows={data.map((d) => ({ label: d.name, count: d.count }))} empty={data.length === 0}>
      <ResponsiveContainer><BarChart data={data} layout="vertical" margin={{ top: 4, right: 28, left: 8, bottom: 0 }}>
        <XAxis type="number" hide /><YAxis type="category" dataKey="name" width={104} {...axisProps} />
        <Tooltip content={<TooltipBox />} cursor={{ fill: 'var(--grid)', fillOpacity: 0.3 }} />
        <Bar dataKey="count" name="Appointments" fill={S1} radius={[0, 4, 4, 0]} maxBarSize={18} label={{ position: 'right', fill: 'var(--axis)', fontSize: 11 }} />
      </BarChart></ResponsiveContainer>
    </ChartCard>
  );
}

export function Registrations({ items }: { items: { label: string; count: number }[] }) {
  const data = items.map((i) => ({ ...i, name: shortLabel(i.label) }));
  return (
    <ChartCard title="New patients" description="Registrations, last 6 months" columns={[{ key: 'count', name: 'Patients', color: S1 }]} rows={data.map((d) => ({ label: d.name, count: d.count }))} empty={items.every((i) => i.count === 0)}>
      <ResponsiveContainer><BarChart data={data} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>{grid}
        <XAxis dataKey="name" {...axisProps} /><YAxis allowDecimals={false} {...axisProps} />
        <Tooltip content={<TooltipBox />} cursor={{ fill: 'var(--grid)', fillOpacity: 0.3 }} />
        <Bar dataKey="count" name="Patients" fill={S1} radius={[4, 4, 0, 0]} maxBarSize={32} />
      </BarChart></ResponsiveContainer>
    </ChartCard>
  );
}

const inr = (n: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n);
export function RevenueChart({ series }: { series: { label: string; amount: number }[] }) {
  const data = series.map((s) => ({ ...s, name: shortLabel(s.label) }));
  return (
    <ChartCard title="Revenue" description="Paid payments only, by payment date (refunded and pending excluded)" columns={[{ key: 'amount', name: 'Revenue', color: S1 }]} rows={data.map((d) => ({ label: d.name, amount: d.amount }))} fmt={inr} empty={series.every((s) => s.amount === 0)}>
      <ResponsiveContainer><LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>{grid}
        <XAxis dataKey="name" {...axisProps} minTickGap={16} /><YAxis {...axisProps} tickFormatter={(v) => (v >= 1000 ? `${v / 1000}k` : v)} width={44} />
        <Tooltip content={<TooltipBox fmt={inr} />} cursor={{ stroke: 'var(--axis)', strokeDasharray: 3 }} />
        <Line type="monotone" dataKey="amount" name="Revenue" stroke={S1} strokeWidth={2} dot={data.length <= 31 ? { r: 3, stroke: 'hsl(var(--card))', strokeWidth: 2, fill: S1 } : false} activeDot={{ r: 5 }} />
      </LineChart></ResponsiveContainer>
    </ChartCard>
  );
}
