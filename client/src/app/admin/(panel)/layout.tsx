'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { AdminSidebar } from '@/components/admin/admin-sidebar';
import { AdminHeader } from '@/components/admin/admin-header';
import { ClinicContextBanner } from '@/components/admin/clinic-switcher';
import { NAV_ITEMS } from '@/components/admin/nav';
import { ColumnLabelsProvider } from '@/lib/columns/column-labels';
import { useAuth } from '@/lib/auth/auth-context';

export default function PanelLayout({ children }: { children: React.ReactNode }) {
  const { user, activeClinic, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (!loading && !user) router.replace(`/admin/login?next=${encodeURIComponent(pathname)}`);
  }, [loading, user, router, pathname]);

  if (loading || !user) {
    return <div className="flex min-h-screen items-center justify-center" role="status" aria-label="Loading"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;
  }
  const current = NAV_ITEMS.find((i) => pathname === i.href || pathname.startsWith(i.href + '/'));
  const title = current?.label ?? (pathname.startsWith('/admin/account') ? 'Account & security' : 'Admin');

  return (
    <ColumnLabelsProvider scopeKey={activeClinic?.id}>
    <div className="flex min-h-screen">
      <div className="sticky top-0 hidden h-screen md:block"><AdminSidebar /></div>
      <div className="flex min-w-0 flex-1 flex-col">
        <AdminHeader title={title} />
        <ClinicContextBanner />
        {/* Keyed by clinic: switching remounts every page so nothing keeps the previous clinic's data or open dialogs. */}
        <main key={activeClinic?.id} className="flex-1 p-4 md:p-6">{children}</main>
      </div>
    </div>
    </ColumnLabelsProvider>
  );
}
