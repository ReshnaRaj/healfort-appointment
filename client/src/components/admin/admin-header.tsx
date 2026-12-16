'use client';

import Link from 'next/link';
import { useState } from 'react';
import { LogOut, Menu, UserCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { ROLE_LABEL, useAuth } from '@/lib/auth/auth-context';
import { AdminSidebar } from './admin-sidebar';
import { ClinicSwitcher } from './clinic-switcher';
import { ColumnLabelsButton } from './column-labels-dialog';

export function AdminHeader({ title }: { title?: string }) {
  const { user, activeClinic, can, logout } = useAuth();
  const [open, setOpen] = useState(false);
  if (!user) return null;

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b bg-background/95 px-4 backdrop-blur md:px-6">
      <Button variant="ghost" size="icon" className="md:hidden" onClick={() => setOpen(true)} aria-label="Open menu"><Menu className="h-5 w-5" /></Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="w-64 p-0">
          <SheetHeader className="sr-only"><SheetTitle>Navigation</SheetTitle></SheetHeader>
          <AdminSidebar onNavigate={() => setOpen(false)} />
        </SheetContent>
      </Sheet>
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-lg font-semibold">{title}</h1>
        {activeClinic && <p className="truncate text-xs text-muted-foreground">{activeClinic.name}</p>}
      </div>
      <ColumnLabelsButton />
      {user.role === 'SUPER_ADMIN' && can('clinics:manage') && <ClinicSwitcher />}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" className="gap-2"><UserCircle className="h-5 w-5" /><span className="hidden sm:inline">{user.name}</span></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuLabel>
            <div className="truncate text-sm">{user.name}</div>
            <div className="truncate text-xs font-normal text-muted-foreground">{user.email} · {ROLE_LABEL[user.role]}</div>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild><Link href="/admin/account">Account &amp; security</Link></DropdownMenuItem>
          <DropdownMenuItem onClick={() => void logout()}><LogOut className="mr-2 h-4 w-4" />Sign out</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </header>
  );
}
