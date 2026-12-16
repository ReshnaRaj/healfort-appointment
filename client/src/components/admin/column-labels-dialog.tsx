'use client';

import { useEffect, useMemo, useState } from 'react';
import { RotateCcw, Columns3 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useAuth } from '@/lib/auth/auth-context';
import { MAX_LABEL_LENGTH, cleanLabel, useColumnLabels } from '@/lib/columns/column-labels';
import { useToast } from '@/hooks/use-toast';

const message = (e: unknown) => {
  const err = e as { message?: string; details?: string[] };
  return err?.details?.length ? err.details.join('. ') : err?.message ?? 'Something went wrong';
};

/** Header button + dialog for renaming the columns of the table(s) on the current page. Only for users who may change settings. */
export function ColumnLabelsButton() {
  const { can } = useAuth();
  const ctx = useColumnLabels();
  const [open, setOpen] = useState(false);
  if (!ctx || !can('settings:write') || Object.keys(ctx.tables).length === 0) return null;
  return (
    <>
      <Button variant="ghost" size="icon" onClick={() => setOpen(true)} aria-label="Customize column names" title="Customize column names">
        <Columns3 className="h-5 w-5" />
      </Button>
      {open && <ColumnLabelsDialog onClose={() => setOpen(false)} />}
    </>
  );
}

function ColumnLabelsDialog({ onClose }: { onClose: () => void }) {
  const ctx = useColumnLabels()!;
  const { toast } = useToast();
  const keys = Object.keys(ctx.tables);
  const [tableKey, setTableKey] = useState(keys[0]);
  // Draft custom names per table; '' means "use the built-in name".
  const [drafts, setDrafts] = useState<Record<string, Record<string, string>>>(() => Object.fromEntries(keys.map((k) => [k, { ...(ctx.labels[k] ?? {}) }])));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // The page may register/unregister tables (tabs) while the dialog is open; keep the selection valid.
  useEffect(() => { if (!ctx.tables[tableKey] && keys[0]) setTableKey(keys[0]); }, [ctx.tables, tableKey, keys]);
  const table = ctx.tables[tableKey];

  const changes = useMemo(() => {
    const out: Record<string, Record<string, string | null>> = {};
    for (const k of keys) {
      const t = ctx.tables[k]; if (!t) continue;
      for (const c of t.columns) {
        const saved = ctx.labels[k]?.[c.key] ?? '';
        let want = cleanLabel(drafts[k]?.[c.key] ?? '');
        if (want === c.label) want = ''; // typing the built-in name is the same as no override
        if (want !== saved) (out[k] ??= {})[c.key] = want || null;
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drafts, ctx.labels, ctx.tables]);
  const dirty = Object.keys(changes).length > 0;

  if (!table) return null;
  const setDraft = (col: string, v: string) => setDrafts((d) => ({ ...d, [tableKey]: { ...d[tableKey], [col]: v } }));

  async function save() {
    setBusy(true); setError('');
    try {
      for (const [k, c] of Object.entries(changes)) await ctx.save(k, c);
      toast({ title: 'Column names saved' });
      onClose();
    } catch (e) { setError(message(e)); } finally { setBusy(false); }
  }
  async function resetTable() {
    setBusy(true); setError('');
    try {
      await ctx.resetTable(tableKey);
      setDrafts((d) => ({ ...d, [tableKey]: {} }));
      toast({ title: 'Column names reset', description: `${table.title} is back to the default names.` });
    } catch (e) { setError(message(e)); } finally { setBusy(false); }
  }

  const hasSaved = Object.keys(ctx.labels[tableKey] ?? {}).length > 0;
  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Customize column names</DialogTitle>
          <DialogDescription>Rename the table headers for this clinic. Everyone in the clinic sees the new names. Leave a field empty to keep the default.</DialogDescription>
        </DialogHeader>
        {keys.length > 1 && (
          <Select value={tableKey} onValueChange={setTableKey}>
            <SelectTrigger aria-label="Table"><SelectValue /></SelectTrigger>
            <SelectContent>{keys.map((k) => <SelectItem key={k} value={k}>{ctx.tables[k]?.title ?? k}</SelectItem>)}</SelectContent>
          </Select>
        )}
        <div className="max-h-[50vh] space-y-3 overflow-y-auto pr-1">
          {table.columns.map((c) => {
            const v = drafts[tableKey]?.[c.key] ?? '';
            return (
              <div key={c.key} className="grid grid-cols-[8rem_1fr_auto] items-center gap-2">
                <span className="truncate text-sm text-muted-foreground" title={c.label}>{c.label}</span>
                <Input value={v} maxLength={MAX_LABEL_LENGTH} placeholder={c.label} aria-label={`Name for ${c.label}`} onChange={(e) => setDraft(c.key, e.target.value)} />
                <Button type="button" variant="ghost" size="icon" disabled={!v} aria-label={`Reset ${c.label}`} title="Reset to default" onClick={() => setDraft(c.key, '')}><RotateCcw className="h-4 w-4" /></Button>
              </div>
            );
          })}
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter className="gap-2 sm:justify-between">
          <Button type="button" variant="outline" onClick={() => void resetTable()} disabled={busy || !hasSaved}>Reset table to defaults</Button>
          <div className="flex gap-2">
            <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
            <Button type="button" onClick={() => void save()} disabled={busy || !dirty}>{busy ? 'Saving…' : 'Save'}</Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
