'use client';

import { useState } from 'react';
import Link from 'next/link';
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

const schema = z.object({ email: z.string().trim().email('Enter a valid email address') });

export default function ForgotPasswordPage() {
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const form = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema), defaultValues: { email: '' } });

  async function onSubmit(v: z.infer<typeof schema>) {
    setError(null);
    try { await api.post('/auth/forgot-password', v); setDone(true); }
    catch (e) { setError(e instanceof ApiError ? e.message : 'Something went wrong. Please try again.'); }
  }

  return (
    <AuthCard title="Forgot password" subtitle="We'll email you a reset link">
      {done ? (
        <Alert><AlertDescription>If an account exists for that email, a reset link has been sent. The link is valid for 30 minutes.</AlertDescription></Alert>
      ) : (
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
            {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
            <FormField control={form.control} name="email" render={({ field }) => (
              <FormItem><FormLabel>Email</FormLabel><FormControl><Input type="email" autoComplete="email" {...field} /></FormControl><FormMessage /></FormItem>
            )} />
            <Button type="submit" className="w-full" disabled={form.formState.isSubmitting}>
              {form.formState.isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Send reset link
            </Button>
          </form>
        </Form>
      )}
      <div className="mt-4 text-center text-sm"><Link href="/admin/login" className="text-primary hover:underline">Back to sign in</Link></div>
    </AuthCard>
  );
}
