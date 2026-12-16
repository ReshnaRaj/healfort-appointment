'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { ImageUploader } from '@/components/admin/image-uploader';
import { api, ApiError } from '@/lib/api/client';
import { passwordSchema } from '@/lib/auth/password-schema';
import { useApi } from '@/hooks/use-api';
import { useToast } from '@/hooks/use-toast';
import type { Department, DoctorRow } from './types';

const optional = <T extends z.ZodTypeAny>(s: T) => z.union([s, z.literal('')]).optional();
const base = {
  name: z.string().trim().min(2, 'Name is required').max(150),
  specialty: z.string().trim().min(2, 'Specialty is required').max(150),
  qualifications: z.string().max(500).optional(),
  experienceYears: z.coerce.number().int().min(0).max(80),
  phone: optional(z.string().regex(/^[0-9+\-\s()]{7,20}$/, 'Invalid phone number')),
  email: optional(z.string().email('Invalid email')),
  imageUrl: z.string().optional(),
  consultationFee: z.coerce.number().min(0, 'Cannot be negative').max(1_000_000),
  slotDurationMinutes: z.coerce.number().int().min(5, 'Min 5 minutes').max(240),
  overview: z.string().max(5000).optional(),
  departmentIds: z.array(z.string()),
  isAvailable: z.boolean(),
  showOnWebsite: z.boolean(),
};
const createSchema = z.object({ ...base, loginEmail: optional(z.string().email('Invalid email')), loginPassword: optional(passwordSchema) })
  .refine((v) => !v.loginEmail || !!v.loginPassword, { path: ['loginPassword'], message: 'Password required when a login email is set' });
const editSchema = z.object(base);
type Values = z.infer<typeof createSchema>;

export function DoctorForm({ doctor, onSaved }: { doctor?: DoctorRow; onSaved: (id: string) => void }) {
  const { toast } = useToast();
  const depts = useApi<Department[]>('/admin/departments');
  const [error, setError] = useState<string | null>(null);
  const form = useForm<Values>({
    resolver: zodResolver(doctor ? (editSchema as unknown as typeof createSchema) : createSchema),
    defaultValues: {
      name: doctor?.name ?? '', specialty: doctor?.specialty ?? '', qualifications: doctor?.qualifications ?? '', experienceYears: doctor?.experienceYears ?? 0,
      phone: doctor?.phone ?? '', email: doctor?.email ?? '', imageUrl: doctor?.imageUrl ?? undefined, consultationFee: Number(doctor?.consultationFee ?? 0),
      slotDurationMinutes: doctor?.slotDurationMinutes ?? 15, overview: doctor?.overview ?? '', departmentIds: doctor?.departments.map((d) => d.id) ?? [],
      isAvailable: doctor?.isAvailable ?? true, showOnWebsite: doctor?.showOnWebsite ?? true, loginEmail: '', loginPassword: '',
    },
  });

  async function onSubmit(v: Values) {
    setError(null);
    const clean = Object.fromEntries(Object.entries(v).filter(([, val]) => val !== '' && val !== undefined));
    if (doctor) { delete clean.loginEmail; delete clean.loginPassword; }
    try {
      const { data } = doctor ? await api.patch<{ id: string }>(`/admin/doctors/${doctor.id}`, clean) : await api.post<{ id: string }>('/admin/doctors', clean);
      toast({ title: doctor ? 'Doctor updated' : 'Doctor added' });
      onSaved(data.id);
    } catch (e) { setError(e instanceof ApiError ? e.message : 'Could not save doctor'); }
  }

  const text = (name: keyof Values, label: string, props: React.ComponentProps<typeof Input> = {}) => (
    <FormField control={form.control} name={name as never} render={({ field }) => (
      <FormItem><FormLabel>{label}</FormLabel><FormControl><Input {...props} {...(field as object)} value={(field.value as string | number | undefined) ?? ''} /></FormControl><FormMessage /></FormItem>
    )} />
  );

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6" noValidate>
        {error && <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
        <FormField control={form.control} name="imageUrl" render={({ field }) => (
          <FormItem><FormLabel>Profile image</FormLabel><ImageUploader value={field.value} onChange={field.onChange} /><FormMessage /></FormItem>
        )} />
        <div className="grid gap-4 md:grid-cols-2">
          {text('name', 'Full name')}{text('specialty', 'Specialty')}
          {text('qualifications', 'Qualifications')}{text('experienceYears', 'Experience (years)', { type: 'number', min: 0 })}
          {text('phone', 'Phone', { type: 'tel' })}{text('email', 'Email', { type: 'email' })}
          {text('consultationFee', 'Consultation fee (₹)', { type: 'number', min: 0, step: '0.01' })}
          {text('slotDurationMinutes', 'Appointment duration (minutes)', { type: 'number', min: 5, step: 5 })}
        </div>
        <FormField control={form.control} name="overview" render={({ field }) => (
          <FormItem><FormLabel>Overview</FormLabel><FormControl><Textarea rows={3} {...field} value={field.value ?? ''} /></FormControl><FormMessage /></FormItem>
        )} />
        <FormField control={form.control} name="departmentIds" render={({ field }) => (
          <FormItem>
            <FormLabel>Departments</FormLabel>
            {depts.loading ? <p className="text-sm text-muted-foreground">Loading…</p> : !depts.data?.length ? <FormDescription>No departments yet. They can be assigned after departments are created.</FormDescription> : (
              <div className="grid gap-2 sm:grid-cols-2">
                {depts.data.map((d) => (
                  <label key={d.id} className="flex items-center gap-2 text-sm">
                    <Checkbox checked={field.value.includes(d.id)} onCheckedChange={(c) => field.onChange(c ? [...field.value, d.id] : field.value.filter((x: string) => x !== d.id))} />{d.name}
                  </label>
                ))}
              </div>
            )}
          </FormItem>
        )} />
        <div className="flex flex-wrap gap-8">
          <FormField control={form.control} name="isAvailable" render={({ field }) => (
            <FormItem className="flex items-center gap-2 space-y-0"><FormControl><Switch checked={field.value} onCheckedChange={field.onChange} /></FormControl><FormLabel>Accepting appointments</FormLabel></FormItem>
          )} />
          <FormField control={form.control} name="showOnWebsite" render={({ field }) => (
            <FormItem className="flex items-center gap-2 space-y-0"><FormControl><Switch checked={field.value} onCheckedChange={field.onChange} /></FormControl><FormLabel>Show on public website</FormLabel></FormItem>
          )} />
        </div>
        {!doctor && (
          <fieldset className="space-y-3 rounded-lg border p-4">
            <legend className="px-1 text-sm font-medium">Doctor login (optional)</legend>
            <p className="text-sm text-muted-foreground">Create a sign-in so the doctor can view their own appointments and patients.</p>
            <div className="grid gap-4 md:grid-cols-2">{text('loginEmail', 'Login email', { type: 'email', autoComplete: 'off' })}{text('loginPassword', 'Temporary password', { type: 'password', autoComplete: 'new-password' })}</div>
          </fieldset>
        )}
        <Button type="submit" disabled={form.formState.isSubmitting}>{form.formState.isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{doctor ? 'Save changes' : 'Add doctor'}</Button>
      </form>
    </Form>
  );
}
