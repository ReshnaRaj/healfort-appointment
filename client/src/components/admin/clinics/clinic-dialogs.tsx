'use client';

import { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeftRight, Loader2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { ConfirmationModal } from '@/components/admin/confirmation-modal';
import { api, ApiError } from '@/lib/api/client';
import { slugify } from '@/lib/clinic-scope';
import { fmtDateTime } from '@/lib/utils/datetime';
import { useToast } from '@/hooks/use-toast';
import { createClinicSchema, editClinicSchema, fieldForServerError, type ClinicRow, type CreateClinicValues, type EditClinicValues } from './types';

export function StatusPill({ active }: { active: boolean }) {
  return <Badge variant={active ? 'default' : 'secondary'}>{active ? 'Active' : 'Inactive'}</Badge>;
}

/* ───────────────────────────── Create ───────────────────────────── */

export function CreateClinicDialog({ open, onOpenChange, existingSlugs, onDone }: {
  open: boolean; onOpenChange: (o: boolean) => void; existingSlugs: string[]; onDone: () => void;
}) {
  const { toast } = useToast();
  const [formError, setFormError] = useState<string | null>(null);
  const slugTouched = useRef(false);
  const form = useForm<CreateClinicValues>({
    resolver: zodResolver(createClinicSchema),
    defaultValues: { name: '', slug: '', adminName: '', adminEmail: '', adminPassword: '' },
  });

  function close(o: boolean) {
    if (!o) { form.reset(); slugTouched.current = false; setFormError(null); }
    onOpenChange(o);
  }

  async function onSubmit(v: CreateClinicValues) {
    setFormError(null);
    // Quick local check against the loaded list; the server remains the authority for slugs and emails.
    if (existingSlugs.includes(v.slug)) { form.setError('slug', { message: 'This slug is already used by another clinic' }); return; }
    try {
      await api.post('/admin/clinics', v);
      toast({ title: 'Clinic created', description: `${v.name} and its first admin (${v.adminEmail}) are ready.` });
      close(false);
      onDone();
    } catch (e) {
      const message = e instanceof ApiError ? e.message : 'Could not create the clinic';
      const field = e instanceof ApiError && (e.status === 409 || e.status === 400) ? fieldForServerError(message) : null;
      if (field) form.setError(field, { message }); else setFormError(message);
    }
  }

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add new clinic</DialogTitle>
          <DialogDescription>Creates the clinic, its default settings and its first Clinic Admin together.</DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate autoComplete="off">
            {formError && <p role="alert" className="rounded-md bg-destructive/10 p-2 text-sm text-destructive">{formError}</p>}

            <fieldset className="space-y-3">
              <legend className="text-sm font-semibold">Clinic information</legend>
              <FormField control={form.control} name="name" render={({ field }) => (
                <FormItem><FormLabel>Clinic name</FormLabel>
                  <FormControl>
                    <Input {...field} placeholder="e.g. HealFort Kochi" onChange={(e) => {
                      field.onChange(e);
                      if (!slugTouched.current) form.setValue('slug', slugify(e.target.value), { shouldValidate: form.formState.isSubmitted });
                    }} />
                  </FormControl><FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="slug" render={({ field }) => (
                <FormItem><FormLabel>Unique slug</FormLabel>
                  <FormControl><Input {...field} className="font-mono" placeholder="healfort-kochi" onChange={(e) => { slugTouched.current = true; field.onChange(e); }} /></FormControl>
                  <FormDescription>Used in URLs and to link a website to this clinic. It cannot be changed later.</FormDescription>
                  <FormMessage /></FormItem>
              )} />
            </fieldset>

            <fieldset className="space-y-3">
              <legend className="text-sm font-semibold">First Clinic Admin</legend>
              <FormField control={form.control} name="adminName" render={({ field }) => <FormItem><FormLabel>Admin name</FormLabel><FormControl><Input {...field} autoComplete="off" /></FormControl><FormMessage /></FormItem>} />
              <FormField control={form.control} name="adminEmail" render={({ field }) => <FormItem><FormLabel>Admin email</FormLabel><FormControl><Input type="email" {...field} autoComplete="off" /></FormControl><FormMessage /></FormItem>} />
              <FormField control={form.control} name="adminPassword" render={({ field }) => (
                <FormItem><FormLabel>Admin password</FormLabel>
                  <FormControl><Input type="password" {...field} autoComplete="new-password" /></FormControl>
                  <FormDescription>10–72 characters with at least one letter and one number. The admin can change it after signing in.</FormDescription>
                  <FormMessage /></FormItem>
              )} />
            </fieldset>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => close(false)}>Cancel</Button>
              <Button type="submit" disabled={form.formState.isSubmitting}>{form.formState.isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Create clinic</Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

/* ────────────────────────────── Edit ────────────────────────────── */

export function EditClinicDialog({ clinic, isHome, onClose, onSaved }: {
  clinic: ClinicRow; isHome: boolean; onClose: () => void; onSaved: (updated: ClinicRow) => void;
}) {
  const { toast } = useToast();
  const [formError, setFormError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<EditClinicValues | null>(null);
  const form = useForm<EditClinicValues>({ resolver: zodResolver(editClinicSchema), defaultValues: { name: clinic.name, isActive: clinic.isActive } });

  async function save(v: EditClinicValues) {
    setFormError(null);
    // Send only what changed so nothing else on the clinic can be overwritten.
    const patch: Partial<EditClinicValues> = {};
    if (v.name !== clinic.name) patch.name = v.name;
    if (v.isActive !== clinic.isActive) patch.isActive = v.isActive;
    if (!Object.keys(patch).length) { onClose(); return; }
    try {
      await api.patch(`/admin/clinics/${clinic.id}`, patch);
      toast({ title: 'Clinic updated', description: clinic.name === v.name ? undefined : `Renamed to ${v.name}.` });
      onSaved({ ...clinic, ...v });
      onClose();
    } catch (e) {
      setFormError(e instanceof ApiError ? e.message : 'Could not update the clinic');
    }
  }

  function submit(v: EditClinicValues) {
    // Deactivating signs out everyone in that clinic from new logins, so ask first.
    if (clinic.isActive && !v.isActive) setConfirm(v); else void save(v);
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>Edit clinic</DialogTitle><DialogDescription>Slug <span className="font-mono">{clinic.slug}</span> is fixed after creation.</DialogDescription></DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(submit)} className="space-y-4" noValidate>
            {formError && <p role="alert" className="rounded-md bg-destructive/10 p-2 text-sm text-destructive">{formError}</p>}
            <FormField control={form.control} name="name" render={({ field }) => (
              <FormItem><FormLabel>Clinic name</FormLabel><FormControl><Input {...field} /></FormControl>
                <FormDescription>Name used in this list and the clinic switcher. Website and branding details are edited in that clinic&apos;s Settings.</FormDescription>
                <FormMessage /></FormItem>
            )} />
            <FormField control={form.control} name="isActive" render={({ field }) => (
              <FormItem className="flex items-center justify-between gap-4 rounded-lg border p-3">
                <div><FormLabel>Active</FormLabel>
                  <FormDescription>{isHome ? 'This is your own clinic, so it cannot be deactivated.' : 'Inactive clinics block sign-in for all their users.'}</FormDescription></div>
                <FormControl><Switch checked={field.value} onCheckedChange={field.onChange} disabled={isHome} aria-label="Clinic active" /></FormControl>
              </FormItem>
            )} />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
              <Button type="submit" disabled={form.formState.isSubmitting}>{form.formState.isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save changes</Button>
            </DialogFooter>
          </form>
        </Form>
        <ConfirmationModal open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)} destructive confirmLabel="Deactivate"
          title={`Deactivate ${clinic.name}?`} description="Its users will no longer be able to sign in until you reactivate it. Their data is kept."
          onConfirm={async () => { const v = confirm; setConfirm(null); if (v) await save(v); }} />
      </DialogContent>
    </Dialog>
  );
}

/* ────────────────────────────── View ────────────────────────────── */

export function ViewClinicDialog({ clinic, current, onClose, onSwitch, onEdit }: {
  clinic: ClinicRow; current: boolean; onClose: () => void; onSwitch: () => void; onEdit: () => void;
}) {
  const rows: [string, React.ReactNode][] = [
    ['Name', clinic.name],
    ['Slug', <span key="s" className="font-mono">{clinic.slug}</span>],
    ['Status', <StatusPill key="st" active={clinic.isActive} />],
    ['Created', fmtDateTime(clinic.createdAt)],
    ['Last updated', fmtDateTime(clinic.updatedAt)],
    ['Users', clinic._count.users],
    ['Doctors', clinic._count.doctors],
    ['Patients', clinic._count.patients],
  ];
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>{clinic.name}</DialogTitle><DialogDescription>Clinic details</DialogDescription></DialogHeader>
        <dl className="divide-y text-sm">
          {rows.map(([k, v]) => <div key={k} className="flex items-center justify-between py-2"><dt className="text-muted-foreground">{k}</dt><dd className="font-medium">{v}</dd></div>)}
        </dl>
        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" onClick={onEdit}>Edit</Button>
          <Button onClick={onSwitch} disabled={!clinic.isActive || current}><ArrowLeftRight className="mr-2 h-4 w-4" />{current ? 'Currently viewing' : 'Switch to this clinic'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
