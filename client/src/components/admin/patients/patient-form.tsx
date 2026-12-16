'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Loader2 } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { api, ApiError } from '@/lib/api/client';
import { useToast } from '@/hooks/use-toast';
import type { PatientRow } from './types';

const opt = <T extends z.ZodTypeAny>(s: T) => z.union([s, z.literal('')]).optional();
const phone = z.string().trim().regex(/^[0-9+\-\s()]{10,20}$/, 'Enter a valid phone number');
const schema = z.object({
  fullName: z.string().trim().min(2, 'Name is required').max(150),
  phone,
  email: opt(z.string().email('Invalid email')),
  dateOfBirth: opt(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date').refine((d) => d <= new Date().toISOString().slice(0, 10), 'Cannot be in the future')),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER', 'UNDISCLOSED']),
  address: opt(z.string().max(500)),
  emergencyContactName: opt(z.string().max(150)),
  emergencyContactPhone: opt(phone),
});
type Values = z.infer<typeof schema>;

export function PatientForm({ patient, onSaved }: { patient?: PatientRow; onSaved: (p: { id: string }) => void }) {
  const { toast } = useToast();
  const [error, setError] = useState<string | null>(null);
  const [dupId, setDupId] = useState<string | null>(null);
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      fullName: patient?.fullName ?? '', phone: patient?.phone ?? '', email: patient?.email ?? '', dateOfBirth: patient?.dateOfBirth?.slice(0, 10) ?? '',
      gender: (patient?.gender as Values['gender']) ?? 'UNDISCLOSED', address: patient?.address ?? '', emergencyContactName: patient?.emergencyContactName ?? '', emergencyContactPhone: patient?.emergencyContactPhone ?? '',
    },
  });

  async function submit(v: Values, allowDuplicate = false) {
    setError(null); setDupId(null);
    const body = Object.fromEntries(Object.entries(v).filter(([, x]) => x !== ''));
    try {
      const { data } = patient ? await api.patch<{ id: string }>(`/admin/patients/${patient.id}`, body) : await api.post<{ id: string }>('/admin/patients', { ...body, allowDuplicate: allowDuplicate || undefined });
      toast({ title: patient ? 'Patient updated' : 'Patient registered' });
      onSaved(data);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'DUPLICATE_PATIENT') { setError(e.message); setDupId(e.existingId ?? 'dup'); }
      else setError(e instanceof ApiError ? e.message : 'Could not save patient');
    }
  }

  const field = (name: keyof Values, label: string, props: React.ComponentProps<typeof Input> = {}) => (
    <FormField control={form.control} name={name} render={({ field: f }) => (
      <FormItem><FormLabel>{label}</FormLabel><FormControl><Input {...props} {...f} value={f.value ?? ''} /></FormControl><FormMessage /></FormItem>
    )} />
  );

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit((v) => submit(v))} className="space-y-4" noValidate>
        {error && (
          <div role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
            {error}
            {dupId && !patient && <div className="mt-2 flex gap-2"><Button type="button" size="sm" variant="outline" onClick={form.handleSubmit((v) => submit(v, true))}>Register anyway</Button></div>}
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          {field('fullName', 'Full name')}{field('phone', 'Phone', { type: 'tel' })}
          {field('email', 'Email', { type: 'email' })}{field('dateOfBirth', 'Date of birth', { type: 'date', max: new Date().toISOString().slice(0, 10) })}
          <FormField control={form.control} name="gender" render={({ field: f }) => (
            <FormItem><FormLabel>Gender</FormLabel>
              <Select value={f.value} onValueChange={f.onChange}><FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                <SelectContent><SelectItem value="MALE">Male</SelectItem><SelectItem value="FEMALE">Female</SelectItem><SelectItem value="OTHER">Other</SelectItem><SelectItem value="UNDISCLOSED">Prefer not to say</SelectItem></SelectContent></Select><FormMessage />
            </FormItem>
          )} />
        </div>
        <FormField control={form.control} name="address" render={({ field: f }) => <FormItem><FormLabel>Address</FormLabel><FormControl><Textarea rows={2} {...f} value={f.value ?? ''} /></FormControl><FormMessage /></FormItem>} />
        <div className="grid gap-4 sm:grid-cols-2">{field('emergencyContactName', 'Emergency contact name')}{field('emergencyContactPhone', 'Emergency contact phone', { type: 'tel' })}</div>
        <Button type="submit" disabled={form.formState.isSubmitting}>{form.formState.isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{patient ? 'Save changes' : 'Register patient'}</Button>
        {dupId && dupId !== 'dup' && !patient && <p className="text-sm"><Link className="text-primary underline" href={`/admin/patients/${dupId}`}>Open the existing record</Link></p>}
      </form>
    </Form>
  );
}
