import type { Metadata } from 'next';
import { AuthProvider } from '@/lib/auth/auth-context';
import { Toaster } from '@/components/ui/toaster';

export const metadata: Metadata = { title: 'Clinic Admin', robots: { index: false, follow: false } };

export default function AdminRootLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <div className="min-h-screen bg-muted/30">{children}</div>
      <Toaster />
    </AuthProvider>
  );
}
