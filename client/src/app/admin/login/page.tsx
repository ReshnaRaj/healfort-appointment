'use client';

import { Suspense, useEffect, useState } from 'react';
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
import { useAuth } from '@/lib/auth/auth-context';
import { ApiError } from '@/lib/api/client';

const schema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});
type Values = z.infer<typeof schema>;

function safeNext(next: string | null) {
  return next && next.startsWith('/admin') && !next.startsWith('//') ? next : '/admin/dashboard';
}

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const { user, loading, login } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { email: '', password: '' } });

  useEffect(() => { if (!loading && user) router.replace(safeNext(params.get('next'))); }, [loading, user, router, params]);

  async function onSubmit(v: Values) {
    setError(null);
    try {
      await login(v.email, v.password);
    } catch (e) {
      setError(e instanceof ApiError ? (e.status === 429 ? 'Too many attempts. Please wait a minute and try again.' : e.message) : 'Unable to reach the server. Please try again.');
    }
  }

  return (
    <AuthCard title="Admin sign in" subtitle="Authorised clinic staff only">
      {params.get('expired') && <Alert className="mb-4"><AlertDescription>Your session expired. Please sign in again.</AlertDescription></Alert>}
      {error && <Alert variant="destructive" className="mb-4" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <FormField control={form.control} name="email" render={({ field }) => (
            <FormItem><FormLabel>Email</FormLabel><FormControl><Input type="email" autoComplete="username" autoFocus {...field} /></FormControl><FormMessage /></FormItem>
          )} />
          <FormField control={form.control} name="password" render={({ field }) => (
            <FormItem><FormLabel>Password</FormLabel><FormControl><Input type="password" autoComplete="current-password" {...field} /></FormControl><FormMessage /></FormItem>
          )} />
          <Button type="submit" className="w-full" disabled={form.formState.isSubmitting}>
            {form.formState.isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Sign in
          </Button>
          <div className="text-center text-sm"><Link href="/admin/forgot-password" className="text-primary hover:underline">Forgot password?</Link></div>
        </form>
      </Form>
    </AuthCard>
  );
}

export default function LoginPage() { return <Suspense><LoginForm /></Suspense>; }
