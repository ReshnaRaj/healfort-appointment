'use client';

import { useState } from 'react';
import { KeyRound, Loader2, Pencil, Plus, PlugZap, Trash2, Users } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ActionsCell, ActionsHead } from '@/components/admin/table-actions';
import { ConfirmationModal } from '@/components/admin/confirmation-modal';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/admin/page-states';
import { StatusBadge } from '@/components/admin/status-badge';
import { Field, apiMessage } from '@/components/admin/content/form-bits';
import { api } from '@/lib/api/client';
import { useApi } from '@/hooks/use-api';
import { useToast } from '@/hooks/use-toast';
import { fmtDateTime } from '@/lib/utils/datetime';
import type { Camera } from './types';
import { useTableLabels } from '@/lib/columns/column-labels';

interface Provider { key: string; name: string }
interface UserRow { id: string; name: string; email: string; role: string; isActive: boolean }
const EMPTY = { cameraName: '', cameraIdentifier: '', location: '', providerKey: 'simulated', gatewayStreamName: '', connectionReference: '', privacyMaskNote: '', isEnabled: true };
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);

const COLS = [{ key: 'camera', label: 'Camera' }, { key: 'provider', label: 'Provider' }, { key: 'status', label: 'Status' }, { key: 'access', label: 'Access' }, { key: 'lastChecked', label: 'Last checked' }, { key: 'actions', label: 'Actions' }];

export function ManageTab({ cameras, loading, error, reload }: { cameras?: Camera[]; loading: boolean; error?: string; reload: () => void }) {
  const L = useTableLabels('cctv-cameras', 'CCTV cameras', COLS);
  const { toast } = useToast();
  const providers = useApi<Provider[]>('/admin/cctv/providers');
  const [edit, setEdit] = useState<{ id?: string; form: typeof EMPTY } | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [del, setDel] = useState<Camera | null>(null);
  const [testing, setTesting] = useState<string | null>(null);
  const [accessFor, setAccessFor] = useState<Camera | null>(null);
  const simulated = edit?.form.providerKey === 'simulated';
  const set = <K extends keyof typeof EMPTY>(k: K, v: (typeof EMPTY)[K]) => setEdit((s) => s && { ...s, form: { ...s.form, [k]: v } });

  const open = (c?: Camera) => {
    setErr('');
    setEdit({ id: c?.id, form: c ? { cameraName: c.cameraName, cameraIdentifier: c.cameraIdentifier, location: c.location, providerKey: c.provider.key, gatewayStreamName: c.gatewayStreamName ?? '', connectionReference: c.connectionReference ?? '', privacyMaskNote: c.privacyMaskNote ?? '', isEnabled: c.isEnabled } : EMPTY });
  };

  async function save() {
    if (!edit) return;
    const f = edit.form;
    if (f.cameraName.trim().length < 2 || f.location.trim().length < 2) return setErr('Name and location are required');
    if (!edit.id && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(f.cameraIdentifier)) return setErr('Identifier: lowercase letters, numbers and hyphens only');
    if (f.connectionReference && !/^env:[A-Z][A-Z0-9_]{0,59}$/.test(f.connectionReference)) return setErr('Connection reference must look like env:CCTV_CAM_ENTRANCE. Never paste a camera URL or password here.');
    setBusy(true); setErr('');
    try {
      if (edit.id) {
        await api.patch(`/admin/cctv/cameras/${edit.id}`, {
          cameraName: f.cameraName.trim(), location: f.location.trim(), isEnabled: f.isEnabled, privacyMaskNote: f.privacyMaskNote || null,
          ...(simulated ? {} : { gatewayStreamName: f.gatewayStreamName || null, connectionReference: f.connectionReference || null }),
        });
      } else {
        await api.post('/admin/cctv/cameras', {
          cameraName: f.cameraName.trim(), cameraIdentifier: f.cameraIdentifier, location: f.location.trim(), providerKey: f.providerKey, isEnabled: f.isEnabled,
          ...(f.privacyMaskNote ? { privacyMaskNote: f.privacyMaskNote } : {}),
          ...(simulated ? {} : { ...(f.gatewayStreamName ? { gatewayStreamName: f.gatewayStreamName } : {}), ...(f.connectionReference ? { connectionReference: f.connectionReference } : {}) }),
        });
      }
      toast({ title: 'Camera saved' }); setEdit(null); reload();
    } catch (e) { setErr(apiMessage(e)); } finally { setBusy(false); }
  }

  async function test(c: Camera) {
    setTesting(c.id);
    try {
      const { data } = await api.post<{ ok: boolean; message: string }>(`/admin/cctv/cameras/${c.id}/test`);
      toast({ variant: data.ok ? 'default' : 'destructive', title: data.ok ? 'Connection OK' : 'Connection failed', description: data.message });
      reload();
    } catch (e) { toast({ variant: 'destructive', title: 'Test failed', description: apiMessage(e) }); } finally { setTesting(null); }
  }

  async function remove() {
    const c = del; setDel(null); if (!c) return;
    try { await api.delete(`/admin/cctv/cameras/${c.id}`); toast({ title: 'Camera deleted' }); reload(); }
    catch (e) { toast({ variant: 'destructive', title: 'Could not delete', description: apiMessage(e) }); }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm text-muted-foreground"><KeyRound className="h-4 w-4" />Camera passwords are never entered here. Keep them on the server and reference them as <code>env:NAME</code>.</p>
        <Button onClick={() => open()}><Plus className="mr-2 h-4 w-4" />Add camera</Button>
      </div>
      <Card><CardContent className="p-0">
        {error ? <div className="p-4"><ErrorState message={error} onRetry={reload} /></div>
          : loading && !cameras ? <div className="p-4"><LoadingSkeleton /></div>
          : !cameras?.length ? <div className="p-4"><EmptyState title="No cameras" description="Add a simulated camera to try the module, or connect a real one through the streaming gateway." /></div> : (
            <Table>
              <TableHeader><TableRow><TableHead>{L('camera')}</TableHead><TableHead>{L('provider')}</TableHead><TableHead>{L('status')}</TableHead><TableHead>{L('access')}</TableHead><TableHead>{L('lastChecked')}</TableHead><ActionsHead label={L('actions')} /></TableRow></TableHeader>
              <TableBody>{cameras.map((c) => (
                <TableRow key={c.id}>
                  <TableCell>
                    <p className="font-medium">{c.cameraName}{c.isSimulated && <Badge className="ml-2 bg-amber-500 text-black hover:bg-amber-500">SIMULATED</Badge>}{!c.isEnabled && <Badge variant="outline" className="ml-2">Disabled</Badge>}</p>
                    <p className="text-xs text-muted-foreground">{c.location} · {c.cameraIdentifier}</p>
                  </TableCell>
                  <TableCell className="text-sm">{c.provider.name}</TableCell>
                  <TableCell><StatusBadge status={c.status} />{c.lastError && <p className="mt-1 max-w-48 text-xs text-muted-foreground">{c.lastError}</p>}</TableCell>
                  <TableCell className="text-sm">{c.restricted ? `${c.accessUserIds?.length ?? 0} user(s)` : 'All viewers'}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">{fmtDateTime(c.lastStatusAt)}</TableCell>
                  <ActionsCell>
                    <Button size="icon" variant="ghost" aria-label={`Test ${c.cameraName}`} disabled={testing === c.id} onClick={() => void test(c)}>{testing === c.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <PlugZap className="h-4 w-4" />}</Button>
                    <Button size="icon" variant="ghost" aria-label={`Who can view ${c.cameraName}`} onClick={() => setAccessFor(c)}><Users className="h-4 w-4" /></Button>
                    <Button size="icon" variant="ghost" aria-label={`Edit ${c.cameraName}`} onClick={() => open(c)}><Pencil className="h-4 w-4" /></Button>
                    <Button size="icon" variant="ghost" aria-label={`Delete ${c.cameraName}`} onClick={() => setDel(c)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                  </ActionsCell>
                </TableRow>))}
              </TableBody>
            </Table>)}
      </CardContent></Card>

      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader><DialogTitle>{edit?.id ? 'Edit camera' : 'Add camera'}</DialogTitle><DialogDescription>Place cameras in public areas only. Do not monitor consulting or treatment rooms.</DialogDescription></DialogHeader>
          {edit && (
            <div className="space-y-4">
              <Field label="Provider">
                <Select value={edit.form.providerKey} disabled={!!edit.id} onValueChange={(v) => set('providerKey', v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{(providers.data ?? [{ key: 'simulated', name: 'Simulated' }]).map((p) => <SelectItem key={p.key} value={p.key}>{p.name}</SelectItem>)}</SelectContent>
                </Select>
              </Field>
              <Field label="Camera name *"><Input value={edit.form.cameraName} maxLength={120} onChange={(e) => { set('cameraName', e.target.value); if (!edit.id) set('cameraIdentifier', slug(e.target.value)); }} /></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Identifier *" hint="Unique; cannot be changed."><Input value={edit.form.cameraIdentifier} disabled={!!edit.id} onChange={(e) => set('cameraIdentifier', e.target.value.toLowerCase())} /></Field>
                <Field label="Location *"><Input value={edit.form.location} maxLength={120} onChange={(e) => set('location', e.target.value)} /></Field>
              </div>
              {!simulated && (
                <>
                  <Field label="Gateway stream name" hint="The stream name configured in the streaming gateway."><Input value={edit.form.gatewayStreamName} onChange={(e) => set('gatewayStreamName', e.target.value)} placeholder="e.g. entrance" /></Field>
                  <Field label="Connection reference" hint="Server environment variable that holds the RTSP address, e.g. env:CCTV_CAM_ENTRANCE. Not a URL."><Input value={edit.form.connectionReference} onChange={(e) => set('connectionReference', e.target.value)} placeholder="env:CCTV_CAM_ENTRANCE" autoComplete="off" /></Field>
                </>
              )}
              <Field label="Privacy note" hint="e.g. masked region or retention policy."><Input value={edit.form.privacyMaskNote} maxLength={255} onChange={(e) => set('privacyMaskNote', e.target.value)} /></Field>
              <label className="flex items-center gap-2 text-sm"><Switch checked={edit.form.isEnabled} onCheckedChange={(v) => set('isEnabled', v)} />Enabled (turning this off ends live viewing immediately)</label>
              {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
            </div>
          )}
          <DialogFooter><Button variant="outline" onClick={() => setEdit(null)}>Cancel</Button><Button onClick={() => void save()} disabled={busy}>{busy ? 'Saving…' : 'Save'}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <AccessDialog camera={accessFor} onClose={() => setAccessFor(null)} onSaved={reload} />
      <ConfirmationModal open={!!del} onOpenChange={(o) => !o && setDel(null)} title={`Delete ${del?.cameraName}?`} description="Live viewing of this camera ends immediately. Past access-log entries are kept." confirmLabel="Delete" destructive onConfirm={remove} />
    </div>
  );
}

function AccessDialog({ camera, onClose, onSaved }: { camera: Camera | null; onClose: () => void; onSaved: () => void }) {
  const { toast } = useToast();
  const users = useApi<UserRow[]>(camera ? '/admin/users' : null, { limit: 100 });
  const [picked, setPicked] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const selected = picked ?? camera?.accessUserIds ?? [];
  const toggle = (id: string) => setPicked(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  const close = () => { setPicked(null); onClose(); };

  async function save() {
    if (!camera) return;
    setBusy(true);
    try { await api.put(`/admin/cctv/cameras/${camera.id}/access`, { userIds: selected }); toast({ title: 'Camera access updated' }); onSaved(); close(); }
    catch (e) { toast({ variant: 'destructive', title: 'Could not update', description: apiMessage(e) }); } finally { setBusy(false); }
  }

  return (
    <Dialog open={!!camera} onOpenChange={(o) => !o && close()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Who can view {camera?.cameraName}?</DialogTitle>
          <DialogDescription>Leave everyone unticked to let every user with the “View CCTV” permission watch it. Tick users to restrict it to them (admins can always view). Staff also need that permission.</DialogDescription>
        </DialogHeader>
        <div className="max-h-72 space-y-1 overflow-y-auto">
          {users.loading && !users.data ? <LoadingSkeleton rows={3} /> : users.data?.filter((u) => u.isActive).map((u) => (
            <label key={u.id} className="flex cursor-pointer items-center gap-3 rounded px-2 py-1.5 hover:bg-muted">
              <Checkbox checked={selected.includes(u.id)} onCheckedChange={() => toggle(u.id)} />
              <span className="text-sm">{u.name}<span className="ml-2 text-xs text-muted-foreground">{u.email}</span></span>
            </label>
          ))}
        </div>
        <DialogFooter><Button variant="outline" onClick={close}>Cancel</Button><Button onClick={() => void save()} disabled={busy}>{busy ? 'Saving…' : selected.length ? `Restrict to ${selected.length} user(s)` : 'Allow all viewers'}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
