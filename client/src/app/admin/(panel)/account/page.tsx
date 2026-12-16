'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { format } from 'date-fns';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ErrorState, LoadingSkeleton } from '@/components/admin/page-states';
import { api, ApiError } from '@/lib/api/client';
import { passwordSchema } from '@/lib/auth/password-schema';
import { useApi } from '@/hooks/use-api';
import { useToast } from '@/hooks/use-toast';
import { useTableLabels } from '@/lib/columns/column-labels';

const schema = z.object({ currentPassword: z.string().min(1, 'Required'), newPassword: passwordSchema, confirm: z.string() })
  .refine((v) => v.newPassword === v.confirm, { path: ['confirm'], message: 'Passwords do not match' });
type Values = z.infer<typeof schema>;

interface Session { id: string; createdAt: string; expiresAt: string; ip?: string; userAgent?: string }
interface Login { id: string; success: boolean; reason?: string; ip?: string; createdAt: string }

const LOGIN_COLS = [{ key: 'when', label: 'When' }, { key: 'ip', label: 'IP' }, { key: 'result', label: 'Result' }];

export default function AccountPage() {
  const L = useTableLabels('login-history', 'Recent sign-ins', LOGIN_COLS);
  const { toast } = useToast();
  const [error, setError] = useState<string | null>(null);
  const sessions = useApi<Session[]>('/auth/sessions');
  const history = useApi<Login[]>('/auth/login-history');
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { currentPassword: '', newPassword: '', confirm: '' } });

  async function onSubmit(v: Values) {
    setError(null);
    try {
      await api.post('/auth/change-password', { currentPassword: v.currentPassword, newPassword: v.newPassword });
      toast({ title: 'Password changed', description: 'Your other sessions were signed out.' });
      form.reset(); sessions.reload();
    } catch (e) { setError(e instanceof ApiError ? e.message : 'Could not change password'); }
  }
  async function revoke(id: string) {
    try { await api.delete(`/auth/sessions/${id}`); toast({ title: 'Session ended' }); sessions.reload(); }
    catch (e) { toast({ variant: 'destructive', title: 'Failed', description: e instanceof ApiError ? e.message : undefined }); }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader><CardTitle>Change password</CardTitle><CardDescription>At least 10 characters with a letter and a number.</CardDescription></CardHeader>
        <CardContent>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
              {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
              {(['currentPassword', 'newPassword', 'confirm'] as const).map((name) => (
                <FormField key={name} control={form.control} name={name} render={({ field }) => (
                  <FormItem>
                    <FormLabel>{name === 'currentPassword' ? 'Current password' : name === 'newPassword' ? 'New password' : 'Confirm new password'}</FormLabel>
                    <FormControl><Input type="password" autoComplete={name === 'currentPassword' ? 'current-password' : 'new-password'} {...field} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )} />
              ))}
              <Button type="submit" disabled={form.formState.isSubmitting}>{form.formState.isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Update password</Button>
            </form>
          </Form>
        </CardContent>
      </Card>

      <div className="space-y-6">
        <Card>
          <CardHeader><CardTitle>Active sessions</CardTitle></CardHeader>
          <CardContent>
            {sessions.loading ? <LoadingSkeleton rows={2} /> : sessions.error ? <ErrorState message={sessions.error} onRetry={sessions.reload} /> : (
              <ul className="divide-y text-sm">
                {sessions.data?.map((s) => (
                  <li key={s.id} className="flex items-center justify-between gap-3 py-2">
                    <div className="min-w-0"><div className="truncate">{s.userAgent || 'Unknown device'}</div><div className="text-xs text-muted-foreground">{s.ip} · since {format(new Date(s.createdAt), 'dd MMM, HH:mm')}</div></div>
                    <Button size="sm" variant="outline" onClick={() => void revoke(s.id)}>End</Button>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Recent sign-ins</CardTitle></CardHeader>
          <CardContent>
            {history.loading ? <LoadingSkeleton rows={3} /> : history.error ? <ErrorState message={history.error} onRetry={history.reload} /> : (
              <Table>
                <TableHeader><TableRow><TableHead>{L('when')}</TableHead><TableHead>{L('ip')}</TableHead><TableHead>{L('result')}</TableHead></TableRow></TableHeader>
                <TableBody>
                  {history.data?.slice(0, 8).map((h) => (
                    <TableRow key={h.id}><TableCell>{format(new Date(h.createdAt), 'dd MMM, HH:mm')}</TableCell><TableCell>{h.ip}</TableCell>
                      <TableCell><Badge variant={h.success ? 'secondary' : 'destructive'}>{h.success ? 'Success' : (h.reason ?? 'Failed')}</Badge></TableCell></TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
