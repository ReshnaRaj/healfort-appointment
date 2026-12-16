'use client';

import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { ImageUploader } from '@/components/admin/image-uploader';
import { ErrorState, LoadingSkeleton } from '@/components/admin/page-states';
import { Field, apiMessage } from '@/components/admin/content/form-bits';
import { api } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/auth-context';
import { useApi } from '@/hooks/use-api';
import { useToast } from '@/hooks/use-toast';

const DAYS = [['mon', 'Monday'], ['tue', 'Tuesday'], ['wed', 'Wednesday'], ['thu', 'Thursday'], ['fri', 'Friday'], ['sat', 'Saturday'], ['sun', 'Sunday']] as const;
const SOCIAL = ['facebook', 'instagram', 'twitter', 'youtube', 'linkedin'] as const;
interface Day { open: string; close: string; closed: boolean; breaks: { start: string; end: string }[] }
interface Settings {
  clinicName: string; tagline?: string | null; description?: string | null; logoUrl?: string | null; faviconUrl?: string | null; address?: string | null; phone?: string | null; whatsapp?: string | null; email?: string | null; websiteUrl?: string | null; mapEmbedUrl?: string | null;
  primaryColor: string; secondaryColor: string; accentColor: string; socialLinks?: Record<string, string> | null; workingHours?: Record<string, Partial<Day>> | null; holidays?: { date: string; name?: string }[] | null;
  notifications?: { newBookingEmail?: boolean; cancellationEmail?: boolean; recipientEmails?: string[] } | null; bookingWindowDays: number;
}
const defaultDay = (closed = false): Day => ({ open: '09:00', close: '17:00', closed, breaks: [] });

export default function SettingsPage() {
  const { can } = useAuth();
  const { toast } = useToast();
  const write = can('settings:write');
  const { data, loading, error, reload } = useApi<Settings>('/admin/settings');
  const [s, setS] = useState<Settings | null>(null);
  const [hours, setHours] = useState<Record<string, Day>>({});
  const [holidays, setHolidays] = useState<{ date: string; name: string }[]>([]);
  const [emails, setEmails] = useState('');
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!data) return;
    setS(data);
    setHours(Object.fromEntries(DAYS.map(([k]) => { const d = data.workingHours?.[k]; return [k, d ? { ...defaultDay(), ...d, closed: !!d.closed, breaks: d.breaks ?? [] } : defaultDay(k === 'sun')]; })));
    setHolidays((data.holidays ?? []).map((h) => ({ date: h.date, name: h.name ?? '' })));
    setEmails((data.notifications?.recipientEmails ?? []).join(', '));
  }, [data]);

  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (loading && !s || !s) return <LoadingSkeleton rows={6} />;
  const up = <K extends keyof Settings>(k: K, v: Settings[K]) => setS((x) => x && { ...x, [k]: v });
  const nn = (v?: string | null) => (v && v.trim() ? v.trim() : null);

  async function save(tab: string, body: Record<string, unknown>) {
    setBusy(tab); setErr((e) => ({ ...e, [tab]: '' }));
    try { await api.patch('/admin/settings', body); toast({ title: 'Settings saved' }); reload(); } catch (e) { setErr((x) => ({ ...x, [tab]: apiMessage(e) })); } finally { setBusy(''); }
  }
  const SaveBar = ({ tab, onSave }: { tab: string; onSave: () => void }) => write ? (
    <div className="flex items-center gap-3 pt-2"><Button onClick={onSave} disabled={busy === tab}>{busy === tab ? 'Saving…' : 'Save changes'}</Button>{err[tab] && <p role="alert" className="text-sm text-destructive">{err[tab]}</p>}</div>
  ) : <p className="pt-2 text-xs text-muted-foreground">You have read-only access to settings.</p>;
  const dis = !write;

  const setDay = (k: string, p: Partial<Day>) => setHours((h) => ({ ...h, [k]: { ...h[k], ...p } }));
  const hoursBody = () => Object.fromEntries(Object.entries(hours).map(([k, d]) => [k, d.closed ? { closed: true } : { open: d.open, close: d.close, breaks: d.breaks }]));

  return (
    <div className="space-y-4">
      <div><h1 className="text-2xl font-semibold">Settings</h1><p className="text-sm text-muted-foreground">Clinic details, opening hours and branding. Hours and holidays directly control which appointment slots can be booked.</p></div>
      <Tabs defaultValue="general">
        <TabsList className="flex-wrap h-auto"><TabsTrigger value="general">General</TabsTrigger><TabsTrigger value="hours">Working hours</TabsTrigger><TabsTrigger value="holidays">Holidays</TabsTrigger><TabsTrigger value="branding">Branding</TabsTrigger><TabsTrigger value="notifications">Notifications</TabsTrigger></TabsList>

        <TabsContent value="general"><Card><CardHeader><CardTitle className="text-base">Clinic information</CardTitle></CardHeader><CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Clinic name *"><Input disabled={dis} value={s.clinicName} onChange={(e) => up('clinicName', e.target.value)} maxLength={150} /></Field>
            <Field label="Tagline"><Input disabled={dis} value={s.tagline ?? ''} onChange={(e) => up('tagline', e.target.value)} maxLength={255} /></Field>
            <Field label="Phone"><Input disabled={dis} value={s.phone ?? ''} onChange={(e) => up('phone', e.target.value)} placeholder="+91 …" /></Field>
            <Field label="WhatsApp"><Input disabled={dis} value={s.whatsapp ?? ''} onChange={(e) => up('whatsapp', e.target.value)} /></Field>
            <Field label="Email"><Input type="email" disabled={dis} value={s.email ?? ''} onChange={(e) => up('email', e.target.value)} /></Field>
            <Field label="Website"><Input disabled={dis} value={s.websiteUrl ?? ''} onChange={(e) => up('websiteUrl', e.target.value)} placeholder="https://…" /></Field>
          </div>
          <Field label="Address"><Textarea rows={2} disabled={dis} value={s.address ?? ''} onChange={(e) => up('address', e.target.value)} maxLength={500} /></Field>
          <Field label="About the clinic"><Textarea rows={4} disabled={dis} value={s.description ?? ''} onChange={(e) => up('description', e.target.value)} maxLength={5000} /></Field>
          <Field label="Map embed URL" hint="Google Maps or OpenStreetMap embed link (https)."><Input disabled={dis} value={s.mapEmbedUrl ?? ''} onChange={(e) => up('mapEmbedUrl', e.target.value)} /></Field>
          <Field label="Online booking window (days ahead)" className="max-w-xs"><Input type="number" min={1} max={365} disabled={dis} value={s.bookingWindowDays} onChange={(e) => up('bookingWindowDays', Number(e.target.value))} /></Field>
          <div><p className="mb-2 text-sm font-medium">Social links</p><div className="grid gap-3 sm:grid-cols-2">{SOCIAL.map((k) => (
            <Input key={k} aria-label={k} disabled={dis} placeholder={`${k[0].toUpperCase()}${k.slice(1)} URL (https)`} value={s.socialLinks?.[k] ?? ''} onChange={(e) => up('socialLinks', { ...(s.socialLinks ?? {}), [k]: e.target.value })} />))}</div></div>
          <SaveBar tab="general" onSave={() => save('general', { clinicName: s.clinicName.trim(), tagline: nn(s.tagline), description: nn(s.description), phone: nn(s.phone), whatsapp: nn(s.whatsapp), email: nn(s.email), websiteUrl: nn(s.websiteUrl), address: nn(s.address), mapEmbedUrl: nn(s.mapEmbedUrl), bookingWindowDays: s.bookingWindowDays, socialLinks: Object.fromEntries(Object.entries(s.socialLinks ?? {}).filter(([, v]) => v && v.trim())) })} />
        </CardContent></Card></TabsContent>

        <TabsContent value="hours"><Card><CardHeader><CardTitle className="text-base">Working hours</CardTitle><CardDescription>Slots outside these hours or inside breaks are not offered to patients. Doctor sessions are still set per doctor.</CardDescription></CardHeader><CardContent className="space-y-3">
          {DAYS.map(([k, label]) => { const d = hours[k]; if (!d) return null; return (
            <div key={k} className="rounded-lg border p-3">
              <div className="flex flex-wrap items-center gap-3">
                <span className="w-24 font-medium">{label}</span>
                <label className="flex items-center gap-2 text-sm"><Switch disabled={dis} checked={!d.closed} onCheckedChange={(v) => setDay(k, { closed: !v })} aria-label={`${label} open`} />{d.closed ? 'Closed' : 'Open'}</label>
                {!d.closed && <><Input type="time" disabled={dis} className="w-32" aria-label={`${label} opens`} value={d.open} onChange={(e) => setDay(k, { open: e.target.value })} /><span>to</span><Input type="time" disabled={dis} className="w-32" aria-label={`${label} closes`} value={d.close} onChange={(e) => setDay(k, { close: e.target.value })} />
                  {write && <Button size="sm" variant="ghost" onClick={() => setDay(k, { breaks: [...d.breaks, { start: '13:00', end: '14:00' }] })}><Plus className="mr-1 h-3.5 w-3.5" />Break</Button>}</>}
              </div>
              {!d.closed && d.breaks.map((b, i) => (
                <div key={i} className="ml-24 mt-2 flex items-center gap-2 text-sm text-muted-foreground">Break
                  <Input type="time" disabled={dis} className="w-32" aria-label="Break start" value={b.start} onChange={(e) => setDay(k, { breaks: d.breaks.map((x, j) => (j === i ? { ...x, start: e.target.value } : x)) })} />–
                  <Input type="time" disabled={dis} className="w-32" aria-label="Break end" value={b.end} onChange={(e) => setDay(k, { breaks: d.breaks.map((x, j) => (j === i ? { ...x, end: e.target.value } : x)) })} />
                  {write && <Button size="icon" variant="ghost" aria-label="Remove break" onClick={() => setDay(k, { breaks: d.breaks.filter((_, j) => j !== i) })}><Trash2 className="h-4 w-4" /></Button>}</div>))}
            </div>); })}
          <SaveBar tab="hours" onSave={() => save('hours', { workingHours: hoursBody() })} />
        </CardContent></Card></TabsContent>

        <TabsContent value="holidays"><Card><CardHeader><CardTitle className="text-base">Holidays</CardTitle><CardDescription>The clinic is closed on these dates; no slots are offered.</CardDescription></CardHeader><CardContent className="space-y-3">
          {holidays.length === 0 && <p className="text-sm text-muted-foreground">No holidays set.</p>}
          {holidays.map((h, i) => (
            <div key={i} className="flex items-center gap-2"><Input type="date" disabled={dis} className="w-44" aria-label="Holiday date" value={h.date} onChange={(e) => setHolidays((x) => x.map((r, j) => (j === i ? { ...r, date: e.target.value } : r)))} />
              <Input disabled={dis} placeholder="Name (e.g. Republic Day)" aria-label="Holiday name" value={h.name} maxLength={120} onChange={(e) => setHolidays((x) => x.map((r, j) => (j === i ? { ...r, name: e.target.value } : r)))} />
              {write && <Button size="icon" variant="ghost" aria-label="Remove holiday" onClick={() => setHolidays((x) => x.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button>}</div>))}
          {write && <Button size="sm" variant="outline" onClick={() => setHolidays((x) => [...x, { date: '', name: '' }])}><Plus className="mr-1.5 h-4 w-4" />Add holiday</Button>}
          <SaveBar tab="holidays" onSave={() => holidays.some((h) => !h.date) ? setErr((e) => ({ ...e, holidays: 'Every holiday needs a date' })) : save('holidays', { holidays })} />
        </CardContent></Card></TabsContent>

        <TabsContent value="branding"><Card><CardHeader><CardTitle className="text-base">Branding</CardTitle></CardHeader><CardContent className="space-y-5">
          <div className="grid gap-6 sm:grid-cols-2"><Field label="Logo"><ImageUploader value={s.logoUrl} onChange={(u) => up('logoUrl', u ?? null)} label="Upload logo" /></Field><Field label="Favicon"><ImageUploader value={s.faviconUrl} onChange={(u) => up('faviconUrl', u ?? null)} label="Upload favicon" /></Field></div>
          <div className="grid gap-4 sm:grid-cols-3">{(['primaryColor', 'secondaryColor', 'accentColor'] as const).map((k) => (
            <Field key={k} label={k.replace('Color', ' colour').replace(/^./, (c) => c.toUpperCase())}><div className="flex items-center gap-2"><input type="color" disabled={dis} aria-label={k} className="h-10 w-12 cursor-pointer rounded border bg-background p-1" value={s[k]} onChange={(e) => up(k, e.target.value)} /><Input disabled={dis} value={s[k]} onChange={(e) => up(k, e.target.value)} maxLength={7} className="font-mono" /></div></Field>))}</div>
          <div className="flex items-center gap-3 rounded-lg border p-4"><span className="font-medium">Preview</span>
            <span className="rounded-md px-3 py-1.5 text-sm text-white" style={{ background: /^#[0-9a-f]{6}$/i.test(s.primaryColor) ? s.primaryColor : '#999' }}>Primary</span>
            <span className="rounded-md px-3 py-1.5 text-sm text-white" style={{ background: /^#[0-9a-f]{6}$/i.test(s.secondaryColor) ? s.secondaryColor : '#999' }}>Secondary</span>
            <span className="rounded-md px-3 py-1.5 text-sm text-white" style={{ background: /^#[0-9a-f]{6}$/i.test(s.accentColor) ? s.accentColor : '#999' }}>Accent</span></div>
          <SaveBar tab="branding" onSave={() => save('branding', { logoUrl: s.logoUrl || null, faviconUrl: s.faviconUrl || null, primaryColor: s.primaryColor, secondaryColor: s.secondaryColor, accentColor: s.accentColor })} />
        </CardContent></Card></TabsContent>

        <TabsContent value="notifications"><Card><CardHeader><CardTitle className="text-base">Email notifications</CardTitle><CardDescription>Choose which events notify staff. Delivery requires SMTP to be configured on the server.</CardDescription></CardHeader><CardContent className="space-y-4">
          <label className="flex items-center gap-3 text-sm"><Switch disabled={dis} checked={!!s.notifications?.newBookingEmail} onCheckedChange={(v) => up('notifications', { ...s.notifications, newBookingEmail: v })} />Email staff when a new appointment is booked</label>
          <label className="flex items-center gap-3 text-sm"><Switch disabled={dis} checked={!!s.notifications?.cancellationEmail} onCheckedChange={(v) => up('notifications', { ...s.notifications, cancellationEmail: v })} />Email staff when an appointment is cancelled</label>
          <Field label="Recipients" hint="Comma-separated, up to 10 addresses."><Input disabled={dis} value={emails} onChange={(e) => setEmails(e.target.value)} placeholder="frontdesk@clinic.com, admin@clinic.com" /></Field>
          <SaveBar tab="notifications" onSave={() => save('notifications', { notifications: { newBookingEmail: !!s.notifications?.newBookingEmail, cancellationEmail: !!s.notifications?.cancellationEmail, recipientEmails: emails.split(',').map((x) => x.trim()).filter(Boolean) } })} />
        </CardContent></Card></TabsContent>
      </Tabs>
    </div>
  );
}
