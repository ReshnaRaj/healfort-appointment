'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { AuthCard } from '@/components/admin/auth-card';
import { api, ApiError } from '@/lib/api/client';
import { passwordSchema } from '@/lib/auth/password-schema';
import { useToast } from '@/hooks/use-toast';

const schema = z.object({ newPassword: passwordSchema, confirm: z.string() })
  .refine((v) => v.newPassword === v.confirm, { path: ['confirm'], message: 'Passwords do not match' });
type Values = z.infer<typeof schema>;

function ResetForm() {
  const params = useSearchParams();
  const router = useRouter();
  const { toast } = useToast();
  const token = params.get('token');
  const [error, setError] = useState<string | null>(null);
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { newPassword: '', confirm: '' } });

  async function onSubmit(v: Values) {
    setError(null);
    try {
      await api.post('/auth/reset-password', { token, newPassword: v.newPassword });
      toast({ title: 'Password reset', description: 'You can now sign in with your new password.' });
      router.replace('/admin/login');
    } catch (e) { setError(e instanceof ApiError ? e.message : 'Something went wrong.'); }
  }

  if (!token) return <AuthCard title="Invalid link"><Alert variant="destructive"><AlertDescription>This reset link is missing its token. Request a new one.</AlertDescription></Alert><div className="mt-4 text-center text-sm"><Link href="/admin/forgot-password" className="text-primary hover:underline">Request a new link</Link></div></AuthCard>;

  return (
    <AuthCard title="Choose a new password">
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
          {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
          <FormField control={form.control} name="newPassword" render={({ field }) => (
            <FormItem><FormLabel>New password</FormLabel><FormControl><Input type="password" autoComplete="new-password" {...field} /></FormControl><FormMessage /></FormItem>
          )} />
          <FormField control={form.control} name="confirm" render={({ field }) => (
            <FormItem><FormLabel>Confirm password</FormLabel><FormControl><Input type="password" autoComplete="new-password" {...field} /></FormControl><FormMessage /></FormItem>
          )} />
          <Button type="submit" className="w-full" disabled={form.formState.isSubmitting}>
            {form.formState.isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Reset password
          </Button>
        </form>
      </Form>
    </AuthCard>
  );
}

export default function ResetPasswordPage() { return <Suspense><ResetForm /></Suspense>; }
