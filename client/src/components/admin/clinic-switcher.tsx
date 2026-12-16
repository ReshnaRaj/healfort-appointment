'use client';

import Link from 'next/link';
import { useCallback, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Building2, Check, ChevronsUpDown, Undo2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useApi } from '@/hooks/use-api';
import { useToast } from '@/hooks/use-toast';
import { switchDestination } from '@/lib/clinic-scope';
import { useAuth, type ActiveClinic } from '@/lib/auth/auth-context';
import type { ClinicRow } from './clinics/types';

/**
 * Switches clinic context. After the switch the panel remounts (see PanelLayout) so every page refetches with the new
 * X-Clinic-Id, and detail pages that belong to the old clinic fall back to their list.
 */
export function useSwitchClinic() {
  const { switchClinic } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const { toast } = useToast();
  return useCallback((clinic: ActiveClinic | null) => {
    switchClinic(clinic);
    const dest = switchDestination(pathname);
    if (dest !== pathname) router.replace(dest);
    toast({ title: clinic ? `Now viewing ${clinic.name}` : 'Back to your own clinic', description: clinic ? 'Everything you see and change applies to this clinic.' : undefined });
  }, [switchClinic, router, pathname, toast]);
}

/** Header control, Super Admin only (the caller decides; the server enforces regardless). */
export function ClinicSwitcher() {
  const { user, activeClinic, isSwitched } = useAuth();
  const switchTo = useSwitchClinic();
  const [open, setOpen] = useState(false);
  const { data, loading, error, reload } = useApi<ClinicRow[]>('/admin/clinics');

  return (
    <DropdownMenu open={open} onOpenChange={(o) => { setOpen(o); if (o) reload(); }}>
      <DropdownMenuTrigger asChild>
        <Button variant={isSwitched ? 'secondary' : 'outline'} size="sm" className="max-w-[14rem] gap-2" aria-label="Switch clinic">
          <Building2 className="h-4 w-4 shrink-0" />
          <span className="hidden truncate sm:inline">{activeClinic?.name ?? 'Select clinic'}</span>
          <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        <DropdownMenuLabel>Switch clinic</DropdownMenuLabel>
        <div className="max-h-72 overflow-y-auto">
          {loading && !data ? <p className="px-2 py-2 text-sm text-muted-foreground">Loading clinics…</p>
            : error ? <p role="alert" className="px-2 py-2 text-sm text-destructive">Could not load clinics.</p>
            : (data ?? []).map((c) => (
              <DropdownMenuItem key={c.id} disabled={!c.isActive} onSelect={() => { if (c.id !== activeClinic?.id) switchTo(c.id === user?.clinicId ? null : { id: c.id, name: c.name, slug: c.slug }); }}>
                <Check className={`mr-2 h-4 w-4 ${c.id === activeClinic?.id ? '' : 'invisible'}`} />
                <span className="truncate">{c.name}</span>
                {c.id === user?.clinicId && <span className="ml-auto pl-2 text-xs text-muted-foreground">yours</span>}
                {!c.isActive && <span className="ml-auto pl-2 text-xs text-muted-foreground">inactive</span>}
              </DropdownMenuItem>
            ))}
        </div>
        {isSwitched && <>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => switchTo(null)}><Undo2 className="mr-2 h-4 w-4" />Return to my own clinic{user?.clinic ? ` (${user.clinic.name})` : ''}</DropdownMenuItem>
        </>}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild><Link href="/admin/clinics">Manage clinics</Link></DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Persistent reminder under the header so nobody edits another clinic by accident. */
export function ClinicContextBanner() {
  const { user, activeClinic, isSwitched } = useAuth();
  const switchTo = useSwitchClinic();
  if (!isSwitched || !activeClinic) return null;
  return (
    <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-950 md:px-6">
      <span>You are viewing <strong>{activeClinic.name}</strong>. What you see and change applies to this clinic, not {user?.clinic?.name ?? 'your own clinic'}.</span>
      <Button variant="outline" size="sm" className="h-7 border-amber-400 bg-transparent" onClick={() => switchTo(null)}><Undo2 className="mr-1 h-3.5 w-3.5" />Return to my clinic</Button>
    </div>
  );
}
